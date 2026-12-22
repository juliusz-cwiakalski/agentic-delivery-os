/**
 * The production runtime edge (GH-174 D1, TDR-0004 §2/§6).
 *
 * The only module in the state tier that touches runtime APIs: filesystem,
 * permissions (POSIX bits or the Windows ACL branch), the injected clock, and
 * the runtime-provided SQLite binding. Tests inject their own edge.
 */
import { execFileSync } from "node:child_process";
import { createHash, createHmac, randomBytes } from "node:crypto";
import {
  chmodSync,
  closeSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  renameSync,
  rmSync,
  statSync,
  truncateSync,
  writeFileSync,
  writeSync,
} from "node:fs";
import { createRequire } from "node:module";
import { RETRO_APPEND_TIMEOUT_MS, RETRO_READ_TIMEOUT_MS, type RetroSidecarIo } from "#contracts";
import type {
  StateEdgeFaultPoint,
  StateIndexRow,
  StatePathKind,
  StatePlatform,
  StateRuntimeEdge,
} from "../edge.js";
import {
  isStorageExhaustion,
  storageExhaustionFailure,
  storageFailureCode,
} from "./../storage-error.js";

const require = createRequire(import.meta.url);

type SqliteStatement = {
  run(...parameters: readonly unknown[]): unknown;
  all(...parameters: readonly unknown[]): readonly unknown[];
};

type SqliteDatabase = {
  exec(sql: string): void;
  prepare(sql: string): SqliteStatement;
  close(): void;
};

type SqliteModule = {
  Database?: new (path: string) => SqliteDatabase;
  DatabaseSync?: new (path: string) => SqliteDatabase;
};

const INDEX_TABLE =
  "CREATE TABLE IF NOT EXISTS records (sequence INTEGER PRIMARY KEY, " +
  "key TEXT NOT NULL, kind TEXT NOT NULL, checksum TEXT NOT NULL, payload TEXT NOT NULL)";

/** The index's one-row self-description table (GH-486 DEC-03). */
const INDEX_META_TABLE =
  "CREATE TABLE IF NOT EXISTS index_meta (id INTEGER PRIMARY KEY CHECK (id = 0), " +
  "ledger_bytes INTEGER NOT NULL, schema_version TEXT NOT NULL, record_count INTEGER NOT NULL)";

/**
 * The disposable key index (GH-486 AC-02, API-2): key and key-prefix reads are
 * served from a BINARY range over `key`, so their cost is O(result) instead of
 * a scan of every row. A rebuild recreates it; no migration exists.
 */
const INDEX_KEY_INDEX = "CREATE INDEX IF NOT EXISTS records_key ON records(key)";

/**
 * The exclusive upper bound of a BINARY prefix range over Unicode code points.
 * UTF-8 preserves code-point order, so `key >= prefix AND key < bound` selects
 * exactly the keys that start with `prefix`. `undefined` means no finite bound
 * (an empty or all-maximum prefix), which the caller reads as an open range.
 */
const prefixUpperBound = (prefix: string): string | undefined => {
  const points = Array.from(prefix);
  for (let index = points.length - 1; index >= 0; index -= 1) {
    const point = points[index]?.codePointAt(0);
    if (point === undefined) continue;
    if (point >= 0x10ffff) continue;
    let next = point + 1;
    // Surrogates are not valid scalar values; skip the block.
    if (next >= 0xd800 && next <= 0xdfff) next = 0xe000;
    return `${points.slice(0, index).join("")}${String.fromCodePoint(next)}`;
  }
  return undefined;
};

const INDEX_SELECT = "SELECT sequence, key, kind, checksum, payload FROM records";

/** Map one raw database row to the projected index row shape. */
const toIndexRow = (row: unknown): StateIndexRow => {
  const candidate = row as Partial<Record<keyof StateIndexRow, unknown>>;
  return {
    sequence: Number(candidate.sequence),
    key: String(candidate.key),
    kind: String(candidate.kind),
    checksum: String(candidate.checksum),
    payload: String(candidate.payload),
  };
};

const toIndexRows = (rows: readonly unknown[]): readonly StateIndexRow[] =>
  rows.map((row) => toIndexRow(row));

const loadSqlite = (): SqliteModule | undefined => {
  // TDR-0004: prefer Bun's built-in, fall back to Node's built-in. A runtime
  // without either is declared unsupported for the `sqlite` kind only.
  try {
    return require("bun:sqlite") as SqliteModule;
  } catch {
    try {
      return require("node:sqlite") as SqliteModule;
    } catch {
      return undefined;
    }
  }
};

const sqlite = loadSqlite();

const openDatabase = (path: string): SqliteDatabase | undefined => {
  if (sqlite === undefined) return undefined;
  if (sqlite.Database !== undefined) return new sqlite.Database(path);
  if (sqlite.DatabaseSync !== undefined) return new sqlite.DatabaseSync(path);
  return undefined;
};

const currentWindowsUser = (): string => process.env.USERNAME ?? process.env.USER ?? "";

const platform: StatePlatform = process.platform === "win32" ? "win32" : "posix";

const ensureMode = (path: string, kind: StatePathKind): void => {
  if (platform === "win32") {
    // Documented Windows platform contract (OQ-2): current-user-only ACL,
    // applied at creation and verified on open. Owner-environment verification.
    const user = currentWindowsUser();
    if (user.length === 0) throw new Error("cannot resolve the current Windows user");
    execFileSync("icacls", [path, "/inheritance:r", "/grant:r", `${user}:F`], {
      stdio: "ignore",
    });
    return;
  }
  chmodSync(path, kind === "directory" ? 0o700 : 0o600);
};

/**
 * Whether an `icacls` listing names a principal other than the current user
 * (AC-F8-2 fail-closed verification). Pure so the matcher is testable without
 * a Windows host; the regex needs one literal backslash for `BUILTIN\Users`.
 */
export const hasForeignAclGrant = (output: string): boolean =>
  /Everyone|BUILTIN\\Users|Authenticated Users/i.test(output);

const verifyMode = (path: string, kind: StatePathKind): boolean => {
  if (!existsSync(path)) return true;
  if (platform === "win32") {
    const user = currentWindowsUser();
    if (user.length === 0) return false;
    const output = execFileSync("icacls", [path], { encoding: "utf8" });
    return !hasForeignAclGrant(output) && output.includes(user);
  }
  const expected = kind === "directory" ? 0o700 : 0o600;
  return (statSync(path).mode & 0o777) === expected;
};

/**
 * Run one storage write and re-raise an ENOSPC-family failure in the
 * distinguishable exhaustion form, so the facade can classify it as
 * `state.storage.exhausted` instead of `state.write.failed` (GH-222 F-5).
 */
const writeGuarded = <T>(write: () => T): T => {
  try {
    return write();
  } catch (error) {
    const code = storageFailureCode(error);
    if (code !== undefined && isStorageExhaustion(error)) {
      throw storageExhaustionFailure(code);
    }
    throw error;
  }
};

/**
 * Optional non-port test seam on the factory: observes a store path right
 * after its OS create step and before the post-create `ensureMode`. Kept
 * non-exported so the runtime edge's exported surface is unchanged.
 */
type NodeStateEdgeOptions = {
  readonly onFileCreated?: (path: string) => void;
};

/** The production edge: real filesystem, real clock, real SQLite binding. */
export const createNodeStateEdge = (options: NodeStateEdgeOptions = {}): StateRuntimeEdge => {
  const onFileCreated = options.onFileCreated;
  const notifyCreated = (path: string): void => {
    if (onFileCreated !== undefined) onFileCreated(path);
  };
  const sleepCell = new Int32Array(new SharedArrayBuffer(4));
  const nodeSleep = (milliseconds: number): void => {
    if (milliseconds <= 0) return;
    Atomics.wait(sleepCell, 0, 0, milliseconds);
  };
  return {
    platform,
    now: () => Date.now(),
    exists: (path) => existsSync(path),
    readText: (path) => readFileSync(path, "utf8"),
    readTail: (path, maxBytes) => {
      if (maxBytes <= 0 || !existsSync(path)) return "";
      const size = statSync(path).size;
      if (size <= maxBytes) return readFileSync(path, "utf8");
      const descriptor = openSync(path, "r");
      try {
        const buffer = Buffer.alloc(maxBytes);
        let offset = 0;
        while (offset < maxBytes) {
          const read = readSync(
            descriptor,
            buffer,
            offset,
            maxBytes - offset,
            size - maxBytes + offset,
          );
          if (read <= 0) break;
          offset += read;
        }
        return buffer.subarray(0, offset).toString("utf8");
      } finally {
        closeSync(descriptor);
      }
    },
    byteSize: (path) => (existsSync(path) ? statSync(path).size : 0),
    statSignature: (path) => {
      if (!existsSync(path)) return undefined;
      const stat = statSync(path, { bigint: true });
      return `${String(stat.size)}:${String(stat.mtimeNs)}:${String(stat.ctimeNs)}:${String(stat.ino)}`;
    },
    sleep: nodeSleep,
    waitForFenceRelease(path, milliseconds) {
      if (milliseconds <= 0) return;
      if (this.sleep !== nodeSleep) {
        this.sleep(milliseconds);
        return;
      }
      const deadline = Date.now() + milliseconds;
      let sliceMs = 5;
      while (existsSync(path)) {
        const remainingMs = deadline - Date.now();
        if (remainingMs <= 0) return;
        nodeSleep(Math.min(remainingMs, sliceMs));
        sliceMs = Math.min(80, sliceMs * 2);
      }
    },
    writeFile: (path, text) => {
      const created = !existsSync(path);
      writeGuarded(() => writeFileSync(path, text, { mode: 0o600 }));
      if (created) notifyCreated(path);
      ensureMode(path, "file");
    },
    appendFile: (path, text) => {
      const created = !existsSync(path);
      writeGuarded(() => {
        const descriptor = openSync(path, "a", 0o600);
        try {
          writeSync(descriptor, text);
          fsyncSync(descriptor);
        } finally {
          closeSync(descriptor);
        }
      });
      if (created) notifyCreated(path);
      ensureMode(path, "file");
    },
    createExclusiveFile: (path, text) => {
      let descriptor: number;
      try {
        descriptor = openSync(path, "wx", 0o600);
      } catch (error) {
        if ((error as { code?: string }).code === "EEXIST") return false;
        throw error;
      }
      try {
        writeSync(descriptor, text);
        fsyncSync(descriptor);
      } finally {
        closeSync(descriptor);
      }
      notifyCreated(path);
      ensureMode(path, "file");
      return true;
    },
    removeFile: (path) => rmSync(path, { force: true }),
    truncateFile: (path, length) => writeGuarded(() => truncateSync(path, length)),
    ensureDirectory: (path) => {
      mkdirSync(path, { recursive: true, mode: 0o700 });
      ensureMode(path, "directory");
    },
    removeDirectory: (path) => rmSync(path, { recursive: true, force: true }),
    listDirectory: (path) => (existsSync(path) ? readdirSync(path) : []),
    applyPermissions: (path, kind) => ensureMode(path, kind),
    verifyPermissions: (path, kind) => verifyMode(path, kind),
    writeTemporaryFile: (path, content) => {
      const created = !existsSync(path);
      writeGuarded(() => {
        writeFileSync(path, content, { mode: 0o600 });
        if (created) notifyCreated(path);
        ensureMode(path, "file");
        const descriptor = openSync(path, "r");
        try {
          fsyncSync(descriptor);
        } finally {
          closeSync(descriptor);
        }
      });
    },
    renameFile: (from, to) =>
      writeGuarded(() => {
        renameSync(from, to);
        notifyCreated(to);
        ensureMode(to, "file");
      }),
    raiseFault: (_point: StateEdgeFaultPoint) => {
      // Production never injects faults.
    },
    randomHex: (bytes) => randomBytes(bytes).toString("hex"),
    digestSha256: (text) => createHash("sha256").update(text, "utf8").digest("hex"),
    indexAvailable: () => sqlite !== undefined,
    indexRead: (path) => {
      if (!existsSync(path)) return undefined;
      const database = openDatabase(path);
      if (database === undefined) return undefined;
      try {
        const rows = database.prepare(`${INDEX_SELECT} ORDER BY sequence`).all();
        return toIndexRows(rows);
      } catch {
        return undefined;
      } finally {
        database.close();
      }
    },
    indexMetadataRead: (path) => {
      if (!existsSync(path)) return undefined;
      const database = openDatabase(path);
      if (database === undefined) return undefined;
      try {
        const rows = database
          .prepare("SELECT ledger_bytes, schema_version, record_count FROM index_meta WHERE id = 0")
          .all();
        const first = rows[0];
        if (first === undefined) return undefined;
        const candidate = first as Partial<{
          ledger_bytes: unknown;
          schema_version: unknown;
          record_count: unknown;
        }>;
        return {
          ledgerBytes: Number(candidate.ledger_bytes),
          schemaVersion: String(candidate.schema_version),
          recordCount: Number(candidate.record_count),
        };
      } catch {
        return undefined;
      } finally {
        database.close();
      }
    },
    indexReadKeys: (path, keys) => {
      if (keys.length === 0) return [];
      if (!existsSync(path)) return undefined;
      const database = openDatabase(path);
      if (database === undefined) return undefined;
      try {
        const placeholders = keys.map(() => "?").join(", ");
        const rows = database
          .prepare(`${INDEX_SELECT} WHERE key IN (${placeholders}) ORDER BY sequence`)
          .all(...keys);
        return toIndexRows(rows);
      } catch {
        return undefined;
      } finally {
        database.close();
      }
    },
    indexReadPrefix: (path, prefix) => {
      if (!existsSync(path)) return undefined;
      const database = openDatabase(path);
      if (database === undefined) return undefined;
      try {
        const bound = prefixUpperBound(prefix);
        const rows =
          bound === undefined
            ? database.prepare(`${INDEX_SELECT} WHERE key >= ? ORDER BY sequence`).all(prefix)
            : database
                .prepare(`${INDEX_SELECT} WHERE key >= ? AND key < ? ORDER BY sequence`)
                .all(prefix, bound);
        return toIndexRows(rows);
      } catch {
        return undefined;
      } finally {
        database.close();
      }
    },
    indexWrite: (path, rows, metadata) =>
      writeGuarded(() => {
        const temporary = `${path}.tmp`;
        rmSync(temporary, { force: true });
        writeFileSync(temporary, "", { mode: 0o600 });
        notifyCreated(temporary);
        const database = openDatabase(temporary);
        if (database === undefined) throw new Error("no sqlite binding");
        try {
          database.exec(INDEX_TABLE);
          database.exec(INDEX_META_TABLE);
          database.exec(INDEX_KEY_INDEX);
          database.exec("BEGIN");
          database
            .prepare(
              "INSERT INTO index_meta (id, ledger_bytes, schema_version, record_count) VALUES (0, ?, ?, ?)",
            )
            .run(metadata.ledgerBytes, metadata.schemaVersion, metadata.recordCount);
          const insert = database.prepare(
            "INSERT INTO records (sequence, key, kind, checksum, payload) VALUES (?, ?, ?, ?, ?)",
          );
          for (const row of rows) {
            insert.run(row.sequence, row.key, row.kind, row.checksum, row.payload);
          }
          database.exec("COMMIT");
        } finally {
          database.close();
        }
        ensureMode(temporary, "file");
        renameSync(temporary, path);
        notifyCreated(path);
        ensureMode(path, "file");
      }),
    indexAppend: (path, row, metadata) =>
      writeGuarded(() => {
        if (!existsSync(path)) {
          writeFileSync(path, "", { mode: 0o600 });
          notifyCreated(path);
        }
        const database = openDatabase(path);
        if (database === undefined) throw new Error("no sqlite binding");
        try {
          database.exec(INDEX_TABLE);
          database.exec(INDEX_META_TABLE);
          database.exec(INDEX_KEY_INDEX);
          database.exec("BEGIN");
          database
            .prepare(
              "INSERT OR REPLACE INTO records (sequence, key, kind, checksum, payload) VALUES (?, ?, ?, ?, ?)",
            )
            .run(row.sequence, row.key, row.kind, row.checksum, row.payload);
          database
            .prepare(
              "INSERT OR REPLACE INTO index_meta (id, ledger_bytes, schema_version, record_count) VALUES (0, ?, ?, ?)",
            )
            .run(metadata.ledgerBytes, metadata.schemaVersion, metadata.recordCount);
          database.exec("COMMIT");
        } catch (error) {
          try {
            database.exec("ROLLBACK");
          } catch {
            // Best effort: a failed rollback leaves the index stale, never truth.
          }
          throw error;
        } finally {
          database.close();
        }
        ensureMode(path, "file");
      }),
    indexRemove: (path) => rmSync(path, { force: true }),
  };
};

/**
 * The retro sidecar's runtime edge (GH-232 PIN-1..PIN-3, TDR-0009 C-7).
 *
 * The only new runtime-API surface of the change: filesystem primitives,
 * permission checks, cryptographic randomness, and the HMAC-SHA-256 keyed hash.
 * It lives beside the state driver edge and is composed by the CLI edge.
 */
export const createNodeRetroSidecarIo = (options: {
  readonly stateDirectory: string;
  readonly workspaceId: string;
  readonly readTimeoutMs?: number;
  readonly appendTimeoutMs?: number;
}): RetroSidecarIo => {
  const edge = createNodeStateEdge();
  return {
    stateDirectory: options.stateDirectory,
    workspaceId: options.workspaceId,
    readTimeoutMs: options.readTimeoutMs ?? RETRO_READ_TIMEOUT_MS,
    appendTimeoutMs: options.appendTimeoutMs ?? RETRO_APPEND_TIMEOUT_MS,
    exists: (path) => edge.exists(path),
    readText: (path) => edge.readText(path),
    createExclusive: (path, text) => edge.createExclusiveFile(path, text),
    writeText: (path, text) => edge.writeFile(path, text),
    appendText: (path, text) => edge.appendFile(path, text),
    removeFile: (path) => edge.removeFile(path),
    ensureDirectory: (path) => edge.ensureDirectory(path),
    verifyPermissions: (path, kind) => edge.verifyPermissions(path, kind),
    applyPermissions: (path, kind) => edge.applyPermissions(path, kind),
    randomHex: (bytes) => edge.randomHex(bytes),
    keyedHash: (keyHex, previousLink, content) =>
      createHmac("sha256", Buffer.from(keyHex, "hex"))
        .update(previousLink)
        .update("\u0000")
        .update(content)
        .digest("hex"),
  };
};

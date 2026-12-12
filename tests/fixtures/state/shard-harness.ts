/**
 * GH-487 acceptance support — shared, behaviour-level helpers for the
 * acceptance suites that pin the `security` and `data` edges of state sharding.
 *
 * Nothing here invents a production interface: the helpers open the delivered
 * store, read and write the contract-declared shard layout
 * (`<root>/changes/<canonicalRef>/`, the group store at `<root>`), and drive the
 * delivered `state` command over an injected store or the production composer.
 * A helper that reaches a not-yet-delivered behaviour returns what it observes,
 * and the calling test fails on its own assertion rather than on a fixture
 * error.
 */
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import {
  createStateCommandDefinition,
  type StateCommandRuntime,
} from "../../../packages/cli/src/commands/state";
import { runEntrypoint } from "../../../packages/cli/src/entrypoint";
import { runCli } from "../../../packages/cli/src/index";
import { createProductionComposer } from "../../../packages/cli/src/production";
import {
  STATE_SCHEMA_VERSION,
  type StateAppendOutcome,
  type StateAppendRequest,
  type StateFenceHandle,
  type StateJsonValue,
  type StateResult,
  type StateStoreIdentity,
  type StateStorePort,
} from "../../../packages/core/src/contracts/index";
import { createNodeStateEdge, createStateStore } from "../../../packages/core/src/state/index";
import { buildRecord, serializeRecord } from "../../../packages/core/src/state/ledger";
import { bufferSink, SYNTHETIC_BRAND } from "../../golden/helpers";

/** One append carrying the additive canonical work-item ref. */
export type ShardAppend = StateAppendRequest & { readonly workItemRef?: string };

export const makeRoot = (label: string): string => mkdtempSync(join(tmpdir(), `gh487-${label}-`));

export const removeRoot = (root: string): void => rmSync(root, { recursive: true, force: true });

export const identityFor = (
  root: string,
  workspaceId = "default",
  fenceNamespace = "cli",
): StateStoreIdentity => ({
  level: "local",
  workspaceId,
  fenceNamespace,
  schemaVersion: STATE_SCHEMA_VERSION,
  stateDirectory: root,
});

export const groupLedgerPath = (root: string, workspaceId = "default"): string =>
  join(root, `ledger.${encodeURIComponent(workspaceId)}.jsonl`);

export const openStore = (root: string, workspaceId = "default"): StateStorePort =>
  createStateStore(identityFor(root, workspaceId), {
    driver: "jsonl",
    edge: createNodeStateEdge(),
  });

/** Acquire the store's fence, failing loudly: a refused fence is a fixture error. */
export const acquire = (store: StateStorePort, token: string): StateFenceHandle => {
  const acquired = store.acquireFence(token);
  if (!acquired.ok) throw new Error(`fixture fence refused: ${acquired.error.code}`);
  return acquired.value.handle;
};

export const append = (
  store: StateStorePort,
  handle: StateFenceHandle,
  request: ShardAppend,
): StateResult<StateAppendOutcome> => store.append(handle, request as StateAppendRequest);

export const shardDirectory = (root: string, ref: string): string => join(root, "changes", ref);

export const shardExists = (root: string, ref: string): boolean =>
  existsSync(shardDirectory(root, ref));

const firstMatching = (directory: string, pattern: RegExp): string | undefined => {
  if (!existsSync(directory)) return undefined;
  return readdirSync(directory)
    .filter((name) => pattern.test(name))
    .sort()[0];
};

/** The one ledger file inside a store directory, if any. */
export const ledgerIn = (directory: string): string | undefined => {
  const name = firstMatching(directory, /^ledger\..+\.jsonl$/u);
  return name === undefined ? undefined : join(directory, name);
};

/** The one documents directory inside a store directory, if any. */
export const documentsIn = (directory: string): string | undefined => {
  const name = firstMatching(directory, /^documents\..+$/u);
  return name === undefined ? undefined : join(directory, name);
};

export const archiveDirectory = (shard: string): string => join(shard, "archive");

/** Every sealed segment in one shard, ordered by name. */
export const archiveSegments = (shard: string): string[] => {
  const directory = archiveDirectory(shard);
  if (!existsSync(directory)) return [];
  return readdirSync(directory)
    .filter((name) => /\.jsonl$/u.test(name))
    .sort()
    .map((name) => join(directory, name));
};

/** Every archived manifest in one shard (any JSON beside a segment). */
export const manifestFiles = (shard: string): string[] => {
  const directory = archiveDirectory(shard);
  if (!existsSync(directory)) return [];
  return readdirSync(directory)
    .filter((name) => /\.json$/u.test(name))
    .sort()
    .map((name) => join(directory, name));
};

/** The parsed archive manifest, when the shard holds one. */
export const archiveManifest = (shard: string): Record<string, unknown> | undefined => {
  for (const path of manifestFiles(shard)) {
    try {
      const parsed = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
      if (JSON.stringify(parsed).includes("delivery.state.archive.v1")) return parsed;
    } catch {
      // A non-JSON member is not the manifest.
    }
  }
  return undefined;
};

export const readRecords = (path: string): readonly Record<string, unknown>[] => {
  const text = readFileSync(path, "utf8");
  return text
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line) as Record<string, unknown>);
};

export const sequencesOf = (path: string): number[] =>
  readRecords(path).map((record) => record.sequence as number);

export const recordsText = (records: readonly ReturnType<typeof buildRecord>[]): string =>
  records.map(serializeRecord).join("");

/** Write a ledger file with the private mode a store file must carry. */
export const writeLedger = (
  path: string,
  records: readonly ReturnType<typeof buildRecord>[],
): void => writeFileSync(path, recordsText(records), { mode: 0o600 });

/** Build a source ledger whose records are re-sequenced from 1. */
export const renumber = (
  records: readonly {
    readonly kind: string;
    readonly key: string;
    readonly payload: StateJsonValue;
  }[],
): ReturnType<typeof buildRecord>[] =>
  records.map((record, index) => buildRecord(record.kind, record.key, index + 1, record.payload));

export const modeOf = (path: string): number => statSync(path).mode & 0o777;

export const sha256File = (path: string): string =>
  createHash("sha256").update(readFileSync(path)).digest("hex");

export const sha256Text = (text: string): string =>
  createHash("sha256").update(text, "utf8").digest("hex");

/** A deep search for a string value equal to `needle` (manifest digest evidence). */
export const containsString = (value: unknown, needle: string): boolean => {
  if (typeof value === "string") return value === needle;
  if (Array.isArray(value)) return value.some((item) => containsString(item, needle));
  if (typeof value === "object" && value !== null) {
    return Object.values(value as Record<string, unknown>).some((item) =>
      containsString(item, needle),
    );
  }
  return false;
};

/**
 * The closure flag a verify reply reports, found by key name: a `closed`-like
 * boolean, or a `closed`/`open` string. `undefined` means the reply does not
 * report closure at all.
 */
export const closureVerdict = (value: unknown): boolean | undefined => {
  let found: boolean | undefined;
  const visit = (node: unknown, key: string | undefined): void => {
    if (found !== undefined) return;
    if (key !== undefined && /clos/iu.test(key)) {
      if (typeof node === "boolean") {
        found = node;
        return;
      }
      if (typeof node === "string") {
        if (/^(closed|sealed)$/iu.test(node)) found = true;
        if (/^(open|reopened|unclosed|not-closed)$/iu.test(node)) found = false;
        if (found !== undefined) return;
      }
    }
    if (Array.isArray(node)) {
      for (const item of node) visit(item, key);
      return;
    }
    if (typeof node === "object" && node !== null) {
      for (const [childKey, child] of Object.entries(node as Record<string, unknown>)) {
        visit(child, childKey);
      }
    }
  };
  visit(value);
  return found;
};

/** Flip one character of a checksum in a ledger line, preserving the byte size. */
export const tamperChecksumAt = (path: string, position: number): void => {
  const lines = readFileSync(path, "utf8").split("\n");
  const index = position - 1;
  const record = JSON.parse(lines[index] as string) as { checksum: string };
  const last = record.checksum.slice(-1);
  record.checksum = `${record.checksum.slice(0, -1)}${last === "0" ? "1" : "0"}`;
  lines[index] = JSON.stringify(record);
  writeFileSync(path, lines.join("\n"), { mode: 0o600 });
};

/** Flip one character of the first 64-hex digest found in a JSON file. */
export const tamperDigestInJson = (path: string): void => {
  const parsed = JSON.parse(readFileSync(path, "utf8")) as unknown;
  let flipped = false;
  const visit = (node: unknown): void => {
    if (flipped) return;
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }
    if (typeof node === "object" && node !== null) {
      const record = node as Record<string, unknown>;
      for (const [key, value] of Object.entries(record)) {
        if (!flipped && typeof value === "string" && /^[0-9a-f]{64}$/u.test(value)) {
          record[key] = `${value[0] === "0" ? "1" : "0"}${value.slice(1)}`;
          flipped = true;
          return;
        }
        visit(value);
      }
    }
  };
  visit(parsed);
  if (!flipped) throw new Error(`fixture manifest ${path} carries no 64-hex digest`);
  writeFileSync(path, `${JSON.stringify(parsed, null, 2)}\n`, { mode: 0o600 });
};

export type CliRun = {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly envelope?: Record<string, unknown>;
};

const envelopeOf = (text: string): Record<string, unknown> | undefined => {
  const trimmed = text.trim();
  if (!trimmed.startsWith("{")) return undefined;
  try {
    return JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    return undefined;
  }
};

/** Drive the delivered `state` command over an injected store. */
export const runState = async (argv: readonly string[], store: StateStorePort): Promise<CliRun> => {
  const runtime: StateCommandRuntime = {
    repairedBy: "acceptance-author",
    readFile: () => undefined,
    committedBlob: () => undefined,
    decode: () => undefined,
    writeFile: () => undefined,
    commit: async () => ({ ok: false as const, code: "acceptance.unused", detail: "unused" }),
    store,
  };
  const stdout = bufferSink();
  const stderr = bufferSink();
  const exitCode = await runCli(
    ["--json", "state", ...argv],
    { stdout, stderr },
    {
      brand: SYNTHETIC_BRAND,
      clock: { now: () => 1 },
      newRunId: () => "run-gh487-acceptance",
      secrets: [],
      program: { commands: { state: createStateCommandDefinition(runtime) } },
    },
  );
  return {
    exitCode,
    stdout: stdout.value,
    stderr: stderr.value,
    envelope: envelopeOf(stdout.value),
  };
};

/** Drive the production composition (the same path the operator runs). */
export const runComposed = async (base: string, argv: readonly string[]): Promise<CliRun> => {
  const composer = createProductionComposer({
    harnessVersionProbe: async () => ({ status: "answered" as const, stdout: "opencode v2.3.2" }),
    environment: { HOME: base, PATH: "/usr/bin" },
    cwd: base,
    homeDirectory: base,
    workingName: SYNTHETIC_BRAND.binaryName,
  });
  const stdout = bufferSink();
  const stderr = bufferSink();
  const exitCode = await runEntrypoint(argv, {
    streams: { stdout, stderr },
    environment: { HOME: base },
    configuredWorkingName: SYNTHETIC_BRAND.binaryName,
    composeProgram: composer,
    clock: { now: () => 1 },
    newRunId: () => "run-gh487-acceptance",
  });
  return {
    exitCode,
    stdout: stdout.value,
    stderr: stderr.value,
    envelope: envelopeOf(stdout.value),
  };
};

/** The project state root the production composition resolves for one temp base. */
export const stateRootOf = async (base: string): Promise<string> => {
  const run = await runComposed(base, ["state", "verify", "--json"]);
  const data = run.envelope?.data as { readonly store?: unknown } | undefined;
  if (typeof data?.store !== "string") {
    throw new Error(`fixture: no state root was reported (exit ${String(run.exitCode)})`);
  }
  return dirname(data.store);
};

/** Seed a valid header at a store root without leaving a record behind. */
export const ensureHeader = (root: string): void => {
  const store = openStore(root);
  const handle = acquire(store, "seed-header");
  const seeded = store.append(handle, {
    kind: "queue.park",
    recordKey: "seed:header",
    payload: {},
  });
  if (!seeded.ok) throw new Error(`fixture: header seed refused ${seeded.error.code}`);
  store.releaseFence(handle);
  rmSync(groupLedgerPath(root), { force: true });
  for (const name of readdirSync(root)) {
    if (name.startsWith("index.") || name.startsWith("fence.")) {
      rmSync(join(root, name), { force: true });
    }
  }
};

/** Copy the audit chaining key beside a source ledger (the chain stays verifiable). */
export const copyAuditChainKey = (fromRoot: string, toRoot: string): void => {
  copyFileSync(join(fromRoot, "chain-key.default.json"), join(toRoot, "chain-key.default.json"));
};

export const basenameOf = (path: string): string => basename(path);

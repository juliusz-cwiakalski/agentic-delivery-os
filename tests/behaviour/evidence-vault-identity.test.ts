/**
 * TC-10 (GH-438 AC-10) — the evidence vault is host-level, keyed by a stable
 * identity with branch/ref as metadata only, survives rename/rebase/deleted
 * worktree, enforces tool-only put and PM/CEO keep, reports a missing body as
 * absent, and refuses a concurrent writer with state.lock.busy.
 */
import { describe, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { evidenceQualifiedChangeId, evidenceVaultRules } from "@delivery-os/core";
import {
  EVIDENCE_PACKAGE_SCHEMA_ID,
  type EvidenceIdentity,
  type EvidenceRecord,
} from "@delivery-os/core/contracts";
import {
  createNodeEvidenceVaultStore,
  type EvidenceVaultLockScheduler,
} from "../../packages/adapters/src/host/evidence-vault";
import {
  createEvidenceCommandDefinition,
  type EvidenceCommandRuntime,
} from "../../packages/cli/src/commands/evidence";

const TMP = join(process.cwd(), "tmp", "tmpdir");
const NOW = Date.parse("2026-12-15T10:00:00.000Z");
const COMMIT = "1".repeat(40);
const TREE = "2".repeat(40);

type Facts = {
  readonly worktreeRoot: string;
  readonly stateRoot: string;
  readonly repositoryId: string;
  readonly changeRef: string;
  branch: string;
  ref: string;
  commit: string;
  tree: string;
  attemptId: string;
  nowMs: number;
  closeoutAt?: string;
  lock?: EvidenceVaultLockScheduler;
};

type Scratch = {
  readonly root: string;
  readonly facts: Facts;
  readonly runtime: () => EvidenceCommandRuntime;
  readonly bodyFile: (name: string, body: string) => string;
  readonly bytesFile: (name: string, body: Uint8Array) => string;
  readonly scratchPath: (name: string) => string;
  readonly dispose: () => void;
};

const scratch = (): Scratch => {
  mkdirSync(TMP, { recursive: true });
  const root = mkdtempSync(join(TMP, "gh438-evidence-identity-"));
  const worktreeRoot = join(root, "worktree");
  const stateRoot = join(root, "state");
  const scratchRoot = join(root, "scratch");
  mkdirSync(worktreeRoot, { recursive: true });
  mkdirSync(stateRoot, { recursive: true });
  mkdirSync(scratchRoot, { recursive: true });
  const facts: Facts = {
    worktreeRoot,
    stateRoot,
    repositoryId: "repo-1",
    changeRef: "GH-438",
    branch: "feat/GH-438/verification-evidence",
    ref: "refs/heads/feat/GH-438/verification-evidence",
    commit: COMMIT,
    tree: TREE,
    attemptId: "run-1",
    nowMs: NOW,
  };
  const runtime = (): EvidenceCommandRuntime => {
    const vault = createNodeEvidenceVaultStore({
      stateRoot: facts.stateRoot,
      rules: evidenceVaultRules,
      ...(facts.lock === undefined ? {} : { lock: facts.lock }),
    });
    return {
      repositoryId: facts.repositoryId,
      environmentFingerprint: "env-fingerprint-1",
      toolVersion: "0.1.0",
      attemptId: facts.attemptId,
      nowMs: () => facts.nowMs,
      nowIso: () => new Date(facts.nowMs).toISOString(),
      readChange: () => ({
        ok: true,
        commit: facts.commit,
        tree: facts.tree,
        branch: facts.branch,
        ref: facts.ref,
        ...(facts.closeoutAt === undefined ? {} : { closeoutAt: facts.closeoutAt }),
      }),
      readBodyFile: (path) => {
        try {
          return { ok: true, bytes: readFileSync(path) };
        } catch {
          return { ok: false, code: "change.ref.unresolved", summary: `body ${path} is missing` };
        }
      },
      vault,
    };
  };
  return {
    root,
    facts,
    runtime,
    bodyFile: (name, body) => {
      const path = join(scratchRoot, name);
      writeFileSync(path, body, "utf8");
      return path;
    },
    bytesFile: (name, body) => {
      const path = join(scratchRoot, name);
      writeFileSync(path, body);
      return path;
    },
    scratchPath: (name) => join(scratchRoot, name),
    dispose: () => rmSync(root, { recursive: true, force: true }),
  };
};

type Result = Record<string, unknown>;

const call = async (
  runtime: EvidenceCommandRuntime,
  argv: readonly string[],
  flags: Record<string, string | true> = {},
): Promise<Result> => {
  const definition = createEvidenceCommandDefinition(runtime);
  return (await definition.handler({
    command: "evidence",
    flags,
    argv: [],
    positionals: [...argv],
    brand: { binaryName: "jaiship", workingName: "jaiship" } as never,
  })) as Result;
};

const dataOf = (result: Result): Record<string, unknown> =>
  (result.data ?? {}) as Record<string, unknown>;

const errorOf = (
  result: Result,
): { readonly code?: string; readonly summary?: string } | undefined =>
  result.error as { readonly code?: string; readonly summary?: string } | undefined;

const recordOf = (data: Record<string, unknown>): EvidenceRecord => data.record as EvidenceRecord;

const put = async (
  runtime: EvidenceCommandRuntime,
  bodyPath: string,
  options: { readonly role?: string; readonly trust?: string; readonly summary?: string } = {},
): Promise<Result> => {
  const flags: Record<string, string> = {
    "--kind": "test-execution",
    "--summary": options.summary ?? "the identity body",
    "--file": bodyPath,
    "--trust": options.trust ?? "tool-observed",
  };
  if (options.role !== undefined) flags["--role"] = options.role;
  return call(runtime, ["put", "GH-438"], flags);
};

describe("TC-10 host-level evidence vault identity and command roles", () => {
  test("the vault sits under the configured state root outside a worktree, keeps its identity tuple and survives rename, rebase and a deleted worktree", async () => {
    const facts = scratch();
    try {
      const body = "the identity evidence body\n";
      const bodyPath = facts.bodyFile("body.txt", body);
      const runtime = facts.runtime();
      const putResult = await put(runtime, bodyPath, { role: "tool" });
      expect(errorOf(putResult)).toBeUndefined();
      const data = dataOf(putResult);
      const ref = String(data.ref ?? "");
      expect(ref).toMatch(/^[a-f0-9]{64}$/u);

      const vault = join(facts.facts.stateRoot, "evidence");
      expect(existsSync(vault)).toBe(true);
      expect(vault.startsWith(facts.facts.stateRoot)).toBe(true);
      expect(facts.facts.worktreeRoot.startsWith(facts.facts.stateRoot)).toBe(false);
      expect(vault.includes(facts.facts.worktreeRoot)).toBe(false);

      const record = recordOf(data);
      const identity = record.identity as EvidenceIdentity;
      expect(record.schemaVersion).toBe("delivery.evidence.record.v1");
      expect(identity.repositoryId).toBe("repo-1");
      expect(identity.changeId).toBe(evidenceQualifiedChangeId("repo-1", "GH-438"));
      expect(identity.attemptId).toBe("run-1");
      expect(identity.contentHash).toBe(ref);
      expect(record.branch).toBe("feat/GH-438/verification-evidence");
      expect(record.ref).toBe("refs/heads/feat/GH-438/verification-evidence");

      const list = await call(runtime, ["list", "GH-438"]);
      expect(errorOf(list)).toBeUndefined();
      expect(JSON.stringify(dataOf(list))).toContain("GH-438");
      expect((dataOf(list).records as unknown[]).length).toBe(1);

      const shown = await call(runtime, ["show", "GH-438", ref]);
      expect(errorOf(shown)).toBeUndefined();
      expect(recordOf(dataOf(shown)).identity.contentHash).toBe(ref);

      const fetched = await call(runtime, ["get", "GH-438", ref]);
      expect(errorOf(fetched)).toBeUndefined();
      expect(dataOf(fetched).body).toBe(body);

      // Branch rename and a rebase change branch/ref/commit/tree metadata only.
      facts.facts.branch = "feat/GH-438/renamed";
      facts.facts.ref = "refs/heads/feat/GH-438/renamed";
      facts.facts.commit = "3".repeat(40);
      facts.facts.tree = "4".repeat(40);
      facts.facts.attemptId = "run-2";
      const afterRename = await call(facts.runtime(), ["get", "GH-438", ref]);
      expect(errorOf(afterRename)).toBeUndefined();
      expect(dataOf(afterRename).body).toBe(body);
      const shownAfterRename = await call(facts.runtime(), ["show", "GH-438", ref]);
      expect(recordOf(dataOf(shownAfterRename)).branch).toBe("feat/GH-438/verification-evidence");

      // A deleted worktree leaves the host-level record intact.
      rmSync(facts.facts.worktreeRoot, { recursive: true, force: true });
      const afterDelete = await call(facts.runtime(), ["get", "GH-438", ref]);
      expect(errorOf(afterDelete)).toBeUndefined();
      expect(dataOf(afterDelete).body).toBe(body);
    } finally {
      facts.dispose();
    }
  });

  test("put refuses a non-tool role, keep refuses non-PM/CEO and a missing body is reported absent", async () => {
    const facts = scratch();
    try {
      const body = "the role evidence body\n";
      const bodyPath = facts.bodyFile("role.txt", body);
      const runtime = facts.runtime();
      const coderPut = await put(runtime, bodyPath, { role: "coder" });
      expect(errorOf(coderPut)?.code).toBe("change.command.not-allowed");
      expect(existsSync(join(facts.facts.stateRoot, "evidence"))).toBe(false);

      const putResult = await put(runtime, bodyPath, { role: "tool" });
      expect(errorOf(putResult)).toBeUndefined();
      const ref = String(dataOf(putResult).ref ?? "");

      const coderKeep = await call(runtime, ["keep", "GH-438", ref], { "--role": "coder" });
      expect(errorOf(coderKeep)?.code).toBe("change.command.not-allowed");
      const absentRoleKeep = await call(runtime, ["keep", "GH-438", ref]);
      expect(errorOf(absentRoleKeep)?.code).toBe("change.command.not-allowed");
      const pmKeep = await call(runtime, ["keep", "GH-438", ref], { "--role": "pm" });
      expect(errorOf(pmKeep)).toBeUndefined();
      expect(dataOf(pmKeep).kept).toBe(true);
      expect(dataOf(pmKeep).keptBy).toBe("pm");
      const ceoKeep = await call(runtime, ["keep", "GH-438", ref], { "--role": "ceo" });
      expect(errorOf(ceoKeep)).toBeUndefined();
      expect(dataOf(ceoKeep).keptBy).toBe("ceo");

      // Delete the stored body; get reports absent and never returns a body.
      const bodyFile = join(facts.facts.stateRoot, "evidence", "repo-1", "GH-438", "bodies", ref);
      expect(existsSync(bodyFile)).toBe(true);
      rmSync(bodyFile, { force: true });
      const missingGet = await call(runtime, ["get", "GH-438", ref]);
      expect(errorOf(missingGet)).toBeDefined();
      expect(String(errorOf(missingGet)?.summary ?? "").toLowerCase()).toMatch(
        /absent|missing|not found|unavailable/u,
      );
      expect(dataOf(missingGet).body).toBeUndefined();
      const missingShow = await call(runtime, ["show", "GH-438", ref]);
      expect(dataOf(missingShow).bodyStatus).toBe("missing");
      expect(dataOf(missingShow).availability).not.toBe("available");
    } finally {
      facts.dispose();
    }
  });

  test("a held vault lock refuses a concurrent writer with state.lock.busy and the retry lands", async () => {
    const facts = scratch();
    try {
      const body = "the locked evidence body\n";
      const bodyPath = facts.bodyFile("locked.txt", body);
      facts.facts.lock = { sleep: () => undefined, maxAttempts: 1, retryMs: 1 };
      const vault = join(facts.facts.stateRoot, "evidence");
      mkdirSync(vault, { recursive: true });
      const lockFile = join(vault, ".lock");
      writeFileSync(lockFile, "lock\n", "utf8");
      const refused = await put(facts.runtime(), bodyPath);
      expect(errorOf(refused)?.code).toBe("state.lock.busy");
      expect(existsSync(join(vault, "repo-1", "GH-438", "bodies"))).toBe(false);

      rmSync(lockFile, { force: true });
      const retried = await put(facts.runtime(), bodyPath);
      expect(errorOf(retried)).toBeUndefined();
      const ref = String(dataOf(retried).ref ?? "");
      const fetched = await call(facts.runtime(), ["get", "GH-438", ref]);
      expect(dataOf(fetched).body).toBe(body);
    } finally {
      facts.dispose();
    }
  });

  test("TC-01 evidence archive writes a deterministic delivery.evidence.package.v1 package sorted by ref with exact metadata and base64 bodies and no absolute host path", async () => {
    const facts = scratch();
    try {
      const runtime = facts.runtime();
      const textBody = "the archive text body\n";
      const textPath = facts.bodyFile("archive-text.txt", textBody);
      const textPut = await put(runtime, textPath, { summary: "the text record" });
      expect(errorOf(textPut)).toBeUndefined();
      const textRecord = recordOf(dataOf(textPut));
      const textRef = textRecord.identity.contentHash;

      const binaryBytes = Uint8Array.from([0, 1, 2, 250, 255, 13, 10, 128]);
      const binaryPath = facts.bytesFile("archive-binary.bin", binaryBytes);
      const binaryPut = await put(runtime, binaryPath, { summary: "the binary record" });
      expect(errorOf(binaryPut)).toBeUndefined();
      const binaryRecord = recordOf(dataOf(binaryPut));
      const binaryRef = binaryRecord.identity.contentHash;

      const outA = facts.scratchPath("archive-a.evidence-package.json");
      const archiveA = await call(runtime, ["archive", "GH-438"], { "--out": outA });
      expect(errorOf(archiveA)).toBeUndefined();
      const archiveAData = dataOf(archiveA);
      expect(archiveAData.verb).toBe("archive");
      expect(archiveAData.packagePath).toBe(outA);
      expect(archiveAData.entries).toBe(2);
      expect(existsSync(outA)).toBe(true);

      const pkgText = readFileSync(outA, "utf8");
      const pkg = JSON.parse(pkgText) as {
        readonly schemaVersion: string;
        readonly repositoryId: string;
        readonly changeRef: string;
        readonly entries: readonly {
          readonly ref: string;
          readonly record: EvidenceRecord;
          readonly bodyBytes: number;
          readonly bodySha256: string;
          readonly bodyBase64: string;
        }[];
      };
      expect(pkg.schemaVersion).toBe(EVIDENCE_PACKAGE_SCHEMA_ID);
      expect(pkg.repositoryId).toBe("repo-1");
      expect(pkg.changeRef).toBe("GH-438");
      const refs = pkg.entries.map((entry) => entry.ref);
      expect(refs).toEqual([...refs].sort());
      expect(refs).toEqual([textRef, binaryRef].sort());

      const textEntry = pkg.entries.find((entry) => entry.ref === textRef);
      const binaryEntry = pkg.entries.find((entry) => entry.ref === binaryRef);
      expect(textEntry).toBeDefined();
      expect(binaryEntry).toBeDefined();
      if (textEntry !== undefined) {
        expect(textEntry.record).toEqual(textRecord);
        expect(textEntry.bodyBytes).toBe(Buffer.byteLength(textBody));
        expect(textEntry.bodySha256).toBe(textRef);
        expect(Buffer.from(textEntry.bodyBase64, "base64").toString("utf8")).toBe(textBody);
      }
      if (binaryEntry !== undefined) {
        expect(binaryEntry.record).toEqual(binaryRecord);
        expect(binaryEntry.bodyBytes).toBe(binaryBytes.byteLength);
        expect(binaryEntry.bodySha256).toBe(binaryRef);
        expect(Buffer.from(binaryEntry.bodyBase64, "base64")).toEqual(Buffer.from(binaryBytes));
      }
      expect(archiveAData.bodyBytes).toBe(Buffer.byteLength(textBody) + binaryBytes.byteLength);
      expect(archiveAData.packageBytes).toBe(Buffer.byteLength(pkgText));
      expect(archiveAData.packageSha256).toMatch(/^[a-f0-9]{64}$/u);

      // Repeated archive of unchanged state writes identical bytes.
      const outB = facts.scratchPath("archive-b.evidence-package.json");
      const archiveB = await call(runtime, ["archive", "GH-438"], { "--out": outB });
      expect(errorOf(archiveB)).toBeUndefined();
      expect(readFileSync(outB)).toEqual(readFileSync(outA));

      // No absolute host path, state root, worktree or destination is persisted.
      expect(pkgText).not.toContain(facts.facts.stateRoot);
      expect(pkgText).not.toContain(facts.facts.worktreeRoot);
      expect(pkgText).not.toContain(outA);
      const recordDirectory = join(
        facts.facts.stateRoot,
        "evidence",
        "repo-1",
        "GH-438",
        "records",
      );
      for (const name of readdirSync(recordDirectory)) {
        const metadata = readFileSync(join(recordDirectory, name), "utf8");
        expect(metadata).not.toContain(facts.facts.stateRoot);
        expect(metadata).not.toContain(facts.facts.worktreeRoot);
      }
      const bodyDirectory = join(facts.facts.stateRoot, "evidence", "repo-1", "GH-438", "bodies");
      for (const name of readdirSync(bodyDirectory)) {
        const bodyPath = join(bodyDirectory, name);
        expect(
          bodyPath.startsWith(
            join(facts.facts.stateRoot, "evidence", "repo-1", "GH-438", "bodies"),
          ),
        ).toBe(true);
      }

      // A change with zero records archives a valid empty package.
      const emptyOut = facts.scratchPath("archive-empty.evidence-package.json");
      const emptyArchive = await call(runtime, ["archive", "GH-439"], { "--out": emptyOut });
      expect(errorOf(emptyArchive)).toBeUndefined();
      expect(dataOf(emptyArchive).entries).toBe(0);
      const emptyPkg = JSON.parse(readFileSync(emptyOut, "utf8")) as {
        readonly schemaVersion: string;
        readonly entries: readonly unknown[];
      };
      expect(emptyPkg.schemaVersion).toBe(EVIDENCE_PACKAGE_SCHEMA_ID);
      expect(emptyPkg.entries).toEqual([]);
    } finally {
      facts.dispose();
    }
  });

  test("TC-01 evidence archive refuses an existing destination, missing or expired or tampered bodies and corrupt record metadata with zero partial package", async () => {
    const facts = scratch();
    try {
      const runtime = facts.runtime();
      const body = "the refusal archive body\n";
      const bodyPath = facts.bodyFile("refusal-archive.txt", body);
      const putResult = await put(runtime, bodyPath, { summary: "the refusal record" });
      expect(errorOf(putResult)).toBeUndefined();
      const ref = String(dataOf(putResult).ref ?? "");

      // Existing destination is refused state.write.failed with bytes unchanged.
      const existing = facts.scratchPath("existing-package.json");
      writeFileSync(existing, "sentinel bytes\n", "utf8");
      const refusedExisting = await call(runtime, ["archive", "GH-438"], { "--out": existing });
      expect(errorOf(refusedExisting)?.code).toBe("state.write.failed");
      expect(readFileSync(existing, "utf8")).toBe("sentinel bytes\n");

      // A destination resolving inside the configured vault root is refused change.schema.invalid with zero writes.
      const archiveInside = join(
        facts.facts.stateRoot,
        "evidence",
        "repo-1",
        "GH-438",
        "archive-inside.evidence-package.json",
      );
      const refusedInside = await call(runtime, ["archive", "GH-438"], { "--out": archiveInside });
      expect(errorOf(refusedInside)?.code).toBe("change.schema.invalid");
      expect(existsSync(archiveInside)).toBe(false);

      // A first segment starting with `..` is still inside the vault root and writes nothing.
      const archiveDotDotInside = join(
        facts.facts.stateRoot,
        "evidence",
        "..foo",
        "archive-inside-dotdot.evidence-package.json",
      );
      const refusedDotDotInside = await call(runtime, ["archive", "GH-438"], {
        "--out": archiveDotDotInside,
      });
      expect(errorOf(refusedDotDotInside)?.code).toBe("change.schema.invalid");
      expect(existsSync(archiveDotDotInside)).toBe(false);
      expect(existsSync(join(facts.facts.stateRoot, "evidence", "..foo"))).toBe(false);

      // Missing body is refused change.ref.unresolved naming the reference with no partial file.
      const storedBody = join(facts.facts.stateRoot, "evidence", "repo-1", "GH-438", "bodies", ref);
      const storedBodyBytes = readFileSync(storedBody);
      rmSync(storedBody, { force: true });
      const missingOut = facts.scratchPath("missing-body-package.json");
      const missingArchive = await call(runtime, ["archive", "GH-438"], { "--out": missingOut });
      expect(errorOf(missingArchive)?.code).toBe("change.ref.unresolved");
      expect(String(errorOf(missingArchive)?.summary ?? "")).toContain(ref);
      expect(existsSync(missingOut)).toBe(false);

      // Expired body is refused change.ref.unresolved naming the reference.
      writeFileSync(storedBody, storedBodyBytes);
      facts.facts.closeoutAt = "2026-08-01T00:00:00.000Z";
      const expiredOut = facts.scratchPath("expired-body-package.json");
      const expiredArchive = await call(runtime, ["archive", "GH-438"], { "--out": expiredOut });
      expect(errorOf(expiredArchive)?.code).toBe("change.ref.unresolved");
      expect(String(errorOf(expiredArchive)?.summary ?? "")).toContain(ref);
      expect(existsSync(expiredOut)).toBe(false);
      facts.facts.closeoutAt = undefined;

      // Tampered body is refused state.store.torn naming the reference.
      writeFileSync(storedBody, "tampered bytes", "utf8");
      const tamperedOut = facts.scratchPath("tampered-body-package.json");
      const tamperedArchive = await call(runtime, ["archive", "GH-438"], { "--out": tamperedOut });
      expect(errorOf(tamperedArchive)?.code).toBe("state.store.torn");
      expect(String(errorOf(tamperedArchive)?.summary ?? "")).toContain(ref);
      expect(existsSync(tamperedOut)).toBe(false);

      // Corrupt record metadata is refused state.store.torn naming the reference.
      writeFileSync(storedBody, storedBodyBytes);
      const recordFile = join(
        facts.facts.stateRoot,
        "evidence",
        "repo-1",
        "GH-438",
        "records",
        `${ref}.json`,
      );
      writeFileSync(recordFile, "{not valid json", "utf8");
      const corruptOut = facts.scratchPath("corrupt-record-package.json");
      const corruptArchive = await call(runtime, ["archive", "GH-438"], { "--out": corruptOut });
      expect(errorOf(corruptArchive)?.code).toBe("state.store.torn");
      expect(String(errorOf(corruptArchive)?.summary ?? "")).toContain(ref);
      expect(existsSync(corruptOut)).toBe(false);
    } finally {
      facts.dispose();
    }
  });

  test("TC-02 evidence export writes identical package bytes to a file or existing directory with 0600/0700 modes, leaves the source vault unchanged and refuses overwrite and vault-internal destinations", async () => {
    const facts = scratch();
    try {
      const runtime = facts.runtime();
      const body = "the export body\n";
      const bodyPath = facts.bodyFile("export-body.txt", body);
      const putResult = await put(runtime, bodyPath, { summary: "the export record" });
      expect(errorOf(putResult)).toBeUndefined();

      const archiveOut = facts.scratchPath("export-archive.json");
      const archived = await call(runtime, ["archive", "GH-438"], { "--out": archiveOut });
      expect(errorOf(archived)).toBeUndefined();
      const archiveBytes = readFileSync(archiveOut);

      const snapshotVault = (): readonly string[] => {
        const base = join(facts.facts.stateRoot, "evidence", "repo-1", "GH-438");
        const snapshot: string[] = [];
        for (const directory of ["records", "bodies"]) {
          for (const name of readdirSync(join(base, directory)).sort()) {
            snapshot.push(
              `${directory}/${name}:${readFileSync(join(base, directory, name)).toString("base64")}`,
            );
          }
        }
        return snapshot;
      };
      const vaultBefore = snapshotVault();

      // Export to a file path creates 0700 parent directories and a 0600 package.
      const fileOut = join(facts.scratchPath("fresh"), "nested", "exported.json");
      const toFile = await call(runtime, ["export", "GH-438"], { "--to": fileOut });
      expect(errorOf(toFile)).toBeUndefined();
      expect(dataOf(toFile).packagePath).toBe(fileOut);
      expect(readFileSync(fileOut)).toEqual(archiveBytes);
      expect(statSync(fileOut).mode & 0o777).toBe(0o600);
      expect(statSync(join(facts.scratchPath("fresh"))).mode & 0o777).toBe(0o700);
      expect(statSync(join(facts.scratchPath("fresh"), "nested")).mode & 0o777).toBe(0o700);
      expect(readFileSync(fileOut, "utf8")).not.toContain(facts.facts.stateRoot);
      expect(readFileSync(fileOut, "utf8")).not.toContain(facts.facts.worktreeRoot);

      // Export to an existing directory resolves <dir>/<changeRef>.evidence-package.json.
      const existingDirectory = join(facts.scratchPath("exports-dir"));
      mkdirSync(existingDirectory, { recursive: true, mode: 0o700 });
      const toDirectory = await call(runtime, ["export", "GH-438"], {
        "--to": existingDirectory,
      });
      expect(errorOf(toDirectory)).toBeUndefined();
      const expectedInDirectory = join(existingDirectory, "GH-438.evidence-package.json");
      expect(dataOf(toDirectory).packagePath).toBe(expectedInDirectory);
      expect(readFileSync(expectedInDirectory)).toEqual(archiveBytes);
      expect(statSync(expectedInDirectory).mode & 0o777).toBe(0o600);

      // Source vault files remain byte-identical.
      expect(snapshotVault()).toEqual(vaultBefore);

      // Existing destination is refused state.write.failed with its bytes unchanged.
      writeFileSync(fileOut, "keep these bytes\n", "utf8");
      const overwrite = await call(runtime, ["export", "GH-438"], { "--to": fileOut });
      expect(errorOf(overwrite)?.code).toBe("state.write.failed");
      expect(readFileSync(fileOut, "utf8")).toBe("keep these bytes\n");

      // A destination resolving inside the configured vault root is refused change.schema.invalid with zero writes.
      const vaultInside = join(
        facts.facts.stateRoot,
        "evidence",
        "repo-1",
        "GH-438",
        "export-inside.evidence-package.json",
      );
      const inside = await call(runtime, ["export", "GH-438"], { "--to": vaultInside });
      expect(errorOf(inside)?.code).toBe("change.schema.invalid");
      expect(existsSync(vaultInside)).toBe(false);

      // A first segment starting with `..` is still inside the vault root and writes nothing.
      const exportDotDotInside = join(
        facts.facts.stateRoot,
        "evidence",
        "..foo",
        "export-inside-dotdot.evidence-package.json",
      );
      const dotDotInside = await call(runtime, ["export", "GH-438"], {
        "--to": exportDotDotInside,
      });
      expect(errorOf(dotDotInside)?.code).toBe("change.schema.invalid");
      expect(existsSync(exportDotDotInside)).toBe(false);
      expect(existsSync(join(facts.facts.stateRoot, "evidence", "..foo"))).toBe(false);
      expect(snapshotVault()).toEqual(vaultBefore);
    } finally {
      facts.dispose();
    }
  });
});

/**
 * TC-10 (GH-438 AC-10) — the evidence vault is host-level, keyed by a stable
 * identity with branch/ref as metadata only, survives rename/rebase/deleted
 * worktree, enforces tool-only put and PM/CEO keep, reports a missing body as
 * absent, and refuses a concurrent writer with state.lock.busy.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { evidenceQualifiedChangeId, evidenceVaultRules } from "@delivery-os/core";
import type { EvidenceIdentity, EvidenceRecord } from "@delivery-os/core/contracts";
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

const errorOf = (result: Result): { readonly code?: string; readonly summary?: string } | undefined =>
  result.error as { readonly code?: string; readonly summary?: string } | undefined;

const recordOf = (data: Record<string, unknown>): EvidenceRecord =>
  data.record as EvidenceRecord;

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
      expect(recordOf(dataOf(shownAfterRename)).branch).toBe(
        "feat/GH-438/verification-evidence",
      );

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
      const bodyFile = join(
        facts.facts.stateRoot,
        "evidence",
        "repo-1",
        "GH-438",
        "bodies",
        ref,
      );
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
});

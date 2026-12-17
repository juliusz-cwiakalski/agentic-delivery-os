/**
 * TC-12 (GH-438 AC-12) — every record carries producer role/command/tool
 * version, commit, tree, environment fingerprint and a closed trust level; a
 * content-hash mismatch is an integrity failure (never a truth upgrade); a
 * claimed record with a body stays claimed; metadata carries no absolute host
 * path and the vault leaves capsule audit facts to the change capsule.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  evidenceEnvironmentFingerprint,
  evidenceIntegrityMatches,
  evidenceVaultRules,
  parseEvidenceRecord,
} from "@delivery-os/core";
import { EVIDENCE_TRUST_LEVELS, type EvidenceRecord } from "@delivery-os/core/contracts";
import { createNodeEvidenceVaultStore } from "../../packages/adapters/src/host/evidence-vault";
import {
  createEvidenceCommandDefinition,
  type EvidenceCommandRuntime,
} from "../../packages/cli/src/commands/evidence";

const TMP = join(process.cwd(), "tmp", "tmpdir");
const NOW = Date.parse("2026-12-15T10:00:00.000Z");
const COMMIT = "a".repeat(40);
const TREE = "b".repeat(40);
const ENV_FP = evidenceEnvironmentFingerprint({
  platform: "linux",
  arch: "x64",
  bunVersion: "1.4.4",
  pnpmVersion: "10.0.0",
  nodeVersion: "22.0.0",
});

type Scratch = {
  readonly root: string;
  readonly stateRoot: string;
  readonly worktreeRoot: string;
  readonly eventsFile: string;
  readonly runtime: () => EvidenceCommandRuntime;
  readonly bodyFile: (body: string) => string;
  readonly dispose: () => void;
};

const scratch = (): Scratch => {
  mkdirSync(TMP, { recursive: true });
  const root = mkdtempSync(join(TMP, "gh438-evidence-provenance-"));
  const stateRoot = join(root, "state");
  const worktreeRoot = join(root, "worktree");
  const scratchRoot = join(root, "scratch");
  const changeFolder = join(worktreeRoot, "change");
  mkdirSync(stateRoot, { recursive: true });
  mkdirSync(changeFolder, { recursive: true });
  mkdirSync(scratchRoot, { recursive: true });
  const eventsFile = join(changeFolder, "events.jsonl");
  writeFileSync(eventsFile, '{"kind":"capsule.opened"}\n', "utf8");
  const runtime = (): EvidenceCommandRuntime => {
    const vault = createNodeEvidenceVaultStore({ stateRoot, rules: evidenceVaultRules });
    return {
      repositoryId: "repo-1",
      environmentFingerprint: ENV_FP,
      toolVersion: "0.1.0",
      attemptId: "run-provenance",
      nowMs: () => NOW,
      nowIso: () => new Date(NOW).toISOString(),
      readChange: () => ({
        ok: true,
        commit: COMMIT,
        tree: TREE,
        branch: "feat/GH-438/verification-evidence",
        ref: "refs/heads/feat/GH-438/verification-evidence",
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
    stateRoot,
    worktreeRoot,
    eventsFile,
    runtime,
    bodyFile: (body) => {
      const path = join(scratchRoot, "body.txt");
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

const errorOf = (
  result: Result,
): { readonly code?: string; readonly summary?: string } | undefined =>
  result.error as { readonly code?: string; readonly summary?: string } | undefined;

const put = async (
  runtime: EvidenceCommandRuntime,
  bodyPath: string,
  trust: string,
): Promise<Result> =>
  call(runtime, ["put", "GH-438"], {
    "--kind": "test-execution",
    "--summary": "the provenance body",
    "--file": bodyPath,
    "--trust": trust,
  });

describe("TC-12 evidence provenance, trust levels and content-hash integrity", () => {
  test("every record names producer, commit, tree, environment fingerprint and a closed trust level; a claimed record with a body stays claimed", async () => {
    const facts = scratch();
    try {
      const body = "the provenance body";
      const bodyPath = facts.bodyFile(body);
      const eventsBefore = readFileSync(facts.eventsFile, "utf8");
      const runtime = facts.runtime();
      const putResult = await put(runtime, bodyPath, "claimed");
      expect(errorOf(putResult)).toBeUndefined();
      const ref = String(dataOf(putResult).ref ?? "");
      expect(ref).toMatch(/^[a-f0-9]{64}$/u);

      const shown = await call(runtime, ["show", "GH-438", ref]);
      expect(errorOf(shown)).toBeUndefined();
      const shownData = dataOf(shown);
      const record = shownData.record as EvidenceRecord;
      expect(record.trustLevel).toBe("claimed");
      expect(record.producer).toEqual({
        role: "tool",
        command: "evidence put",
        toolVersion: "0.1.0",
      });
      expect(record.commit).toBe(COMMIT);
      expect(record.tree).toBe(TREE);
      expect(record.environmentFingerprint).toBe(ENV_FP);
      expect(EVIDENCE_TRUST_LEVELS).toContain(record.trustLevel);
      const shownText = JSON.stringify(shownData);
      expect(shownText).toContain(COMMIT);
      expect(shownText).toContain("producer");
      expect(shownText).toContain("command");
      expect(shownText).toContain("toolVersion");
      expect(shownText).toContain("environmentFingerprint");
      expect(shownText).toContain("tree");
      expect(shownText).toContain("claimed");
      expect(shownText).not.toContain("tool-observed");
      expect(shownText).not.toContain("independently-verified");

      const fetched = await call(runtime, ["get", "GH-438", ref]);
      expect(errorOf(fetched)).toBeUndefined();
      expect(dataOf(fetched).body).toBe(body);
      const shownAfterGet = await call(runtime, ["show", "GH-438", ref]);
      expect((dataOf(shownAfterGet).record as EvidenceRecord).trustLevel).toBe("claimed");

      const listed = await call(runtime, ["show", "GH-438"]);
      expect(errorOf(listed)).toBeUndefined();
      expect(JSON.stringify(dataOf(listed))).toContain("claimed");

      // The vault metadata carries no absolute host path and leaves capsule events alone.
      const metadataPath = join(
        facts.stateRoot,
        "evidence",
        "repo-1",
        "GH-438",
        "records",
        `${ref}.json`,
      );
      const metadataText = readFileSync(metadataPath, "utf8");
      expect(metadataText).not.toContain(facts.stateRoot);
      expect(metadataText).not.toContain(facts.worktreeRoot);
      expect(readFileSync(facts.eventsFile, "utf8")).toBe(eventsBefore);

      // A tool-observed record keeps its own trust level.
      const observedPath = facts.bodyFile("the observed body");
      const observed = await put(runtime, observedPath, "tool-observed");
      expect(errorOf(observed)).toBeUndefined();
      const observedRef = String(dataOf(observed).ref ?? "");
      const observedShow = await call(runtime, ["show", "GH-438", observedRef]);
      expect((dataOf(observedShow).record as EvidenceRecord).trustLevel).toBe("tool-observed");
    } finally {
      facts.dispose();
    }
  });

  test("a tampered body fails its content hash as an integrity failure and never returns the tampered bytes", async () => {
    const facts = scratch();
    try {
      const body = "the provenance body";
      const bodyPath = facts.bodyFile(body);
      const runtime = facts.runtime();
      const putResult = await put(runtime, bodyPath, "claimed");
      expect(errorOf(putResult)).toBeUndefined();
      const ref = String(dataOf(putResult).ref ?? "");
      const storedBody = join(facts.stateRoot, "evidence", "repo-1", "GH-438", "bodies", ref);
      expect(existsSync(storedBody)).toBe(true);
      writeFileSync(storedBody, "tampered body", "utf8");

      const tampered = await call(runtime, ["get", "GH-438", ref]);
      expect(errorOf(tampered)).toBeDefined();
      const text = JSON.stringify(tampered.error ?? {}).toLowerCase();
      expect(text).toMatch(/integrity|hash|mismatch|corrupt|absent/u);
      expect(text).toContain("integrity");
      expect(dataOf(tampered).body).toBeUndefined();
      const shown = await call(runtime, ["show", "GH-438", ref]);
      expect(dataOf(shown).availability).toBe("integrity-failure");
      expect(dataOf(shown).bodyStatus).toBe("integrity-failure");
    } finally {
      facts.dispose();
    }
  });

  test("the pure record parser refuses missing provenance and the environment fingerprint is deterministic", () => {
    const fingerprint = evidenceEnvironmentFingerprint({
      platform: "linux",
      arch: "x64",
      bunVersion: "1.4.4",
      pnpmVersion: "10.0.0",
      nodeVersion: "22.0.0",
    });
    expect(fingerprint).toBe(ENV_FP);
    expect(fingerprint).toMatch(/^[a-f0-9]{64}$/u);
    expect(
      evidenceEnvironmentFingerprint({
        platform: "linux",
        arch: "x64",
        bunVersion: "1.4.5",
        pnpmVersion: "10.0.0",
        nodeVersion: "22.0.0",
      }),
    ).not.toBe(fingerprint);
    expect(evidenceIntegrityMatches("a".repeat(64), "a".repeat(64))).toBe(true);
    expect(evidenceIntegrityMatches("a".repeat(64), "b".repeat(64))).toBe(false);

    const base = {
      schemaVersion: "delivery.evidence.record.v1",
      identity: {
        repositoryId: "repo-1",
        changeId: "repo-1:GH-438",
        attemptId: "run-1",
        contentHash: "c".repeat(64),
      },
      changeRef: "GH-438",
      kind: "test-execution",
      summary: "the body",
      bodyBytes: 8,
      producer: { role: "tool", command: "evidence put", toolVersion: "0.1.0" },
      commit: COMMIT,
      tree: TREE,
      environmentFingerprint: ENV_FP,
      trustLevel: "claimed",
      createdAt: "2026-12-15T10:00:00.000Z",
    };
    expect(parseEvidenceRecord(base)).toBeDefined();
    expect(parseEvidenceRecord({ ...base, trustLevel: "unbelievable" })).toBeUndefined();
    expect(
      parseEvidenceRecord({ ...base, producer: { role: "tool", command: "evidence put" } }),
    ).toBeUndefined();
    expect(parseEvidenceRecord({ ...base, environmentFingerprint: "" })).toBeUndefined();
  });

  test("the vault accepts a 502-char producer command while missing producer fields stay refused", () => {
    const facts = scratch();
    try {
      const longCommand = [
        "bun",
        "test",
        "tests/checks/contract-schema-examples.test.ts",
        "tests/checks/contract-error-table.test.ts",
        "tests/checks/contract-prompt-inventory.test.ts",
        "tests/behaviour/contract-cli-entrypoint.test.ts",
        "tests/behaviour/capsule-verify-producer.test.ts",
        "tests/structure/capsule-contract.test.ts",
        "tests/structure/content-inventory.test.ts",
        "tests/behaviour/definition-of-done-findings.test.ts",
        "tests/behaviour/verify-gates-lifecycle.test.ts",
        "tests/behaviour/obligation-mutate.test.ts",
        "tests/behaviour/preflight-pass.test.ts",
      ].join(" ");
      expect(longCommand.length).toBe(502);

      const vault = createNodeEvidenceVaultStore({
        stateRoot: facts.stateRoot,
        rules: evidenceVaultRules,
      });
      const context = {
        repositoryId: "repo-1",
        changeRef: "GH-438",
        changeId: "repo-1:GH-438",
        branch: "feat/GH-438/verification-evidence",
        ref: "refs/heads/feat/GH-438/verification-evidence",
        commit: COMMIT,
        tree: TREE,
        environmentFingerprint: ENV_FP,
        attemptId: "run-provenance",
        nowMs: NOW,
        nowIso: new Date(NOW).toISOString(),
      };
      const body = new TextEncoder().encode("the long producer command body");
      const accepted = vault.put({
        context,
        kind: "test-execution",
        summary: "the long producer command",
        body,
        trustLevel: "tool-observed",
        producer: { role: "tool", command: longCommand, toolVersion: "0.1.0" },
      });
      expect(accepted.ok).toBe(true);
      if (accepted.ok) {
        const shown = vault.show({ context, ref: accepted.ref });
        expect(shown.ok).toBe(true);
        if (shown.ok) expect(shown.record.producer.command).toBe(longCommand);
      }

      for (const [label, producer] of [
        ["role", { role: "", command: longCommand, toolVersion: "0.1.0" }],
        ["command", { role: "tool", command: "", toolVersion: "0.1.0" }],
        ["toolVersion", { role: "tool", command: longCommand, toolVersion: "" }],
      ] as const) {
        const refused = vault.put({
          context,
          kind: "test-execution",
          summary: `missing ${label}`,
          body,
          trustLevel: "tool-observed",
          producer,
        });
        expect(refused.ok, label).toBe(false);
        if (!refused.ok) {
          expect(refused.code, label).toBe("change.schema.invalid");
          expect(refused.detail, label).toContain(
            "the evidence producer must name role, command and tool version",
          );
        }
      }
    } finally {
      facts.dispose();
    }
  });
});

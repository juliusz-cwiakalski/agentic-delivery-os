/**
 * TC-12 (GH-438 AC-12) — every record carries producer role/command/tool
 * version, commit, tree, environment fingerprint and a closed trust level; a
 * content-hash mismatch is an integrity failure (never a truth upgrade); a
 * claimed record with a body stays claimed; metadata carries no absolute host
 * path and the vault leaves capsule audit facts to the change capsule.
 */
import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import {
  evidenceEnvironmentFingerprint,
  evidenceIntegrityMatches,
  evidenceVaultRules,
  parseEvidenceRecord,
} from "@delivery-os/core";
import {
  EVIDENCE_BODY_MAX_BYTES,
  EVIDENCE_CHANGE_MAX_BYTES,
  EVIDENCE_DEFAULT_KIND,
  EVIDENCE_KINDS,
  EVIDENCE_TRUST_LEVELS,
  type EvidenceRecord,
} from "@delivery-os/core/contracts";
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
  readonly runtimeFor: (stateRoot: string, repositoryId?: string) => EvidenceCommandRuntime;
  readonly bodyFile: (body: string) => string;
  readonly bytesFile: (name: string, body: Uint8Array) => string;
  readonly scratchPath: (name: string) => string;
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
  const runtimeFor = (stateRootPath: string, repositoryId = "repo-1"): EvidenceCommandRuntime => {
    const vault = createNodeEvidenceVaultStore({
      stateRoot: stateRootPath,
      rules: evidenceVaultRules,
    });
    return {
      repositoryId,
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
  const runtime = (): EvidenceCommandRuntime => runtimeFor(stateRoot);
  return {
    root,
    stateRoot,
    worktreeRoot,
    eventsFile,
    runtime,
    runtimeFor,
    bodyFile: (body) => {
      const path = join(scratchRoot, "body.txt");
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

  test("TC-03 evidence kinds are exactly evidence, test-execution and video with default evidence and put refuses an unknown kind naming the accepted kinds", async () => {
    expect([...EVIDENCE_KINDS]).toEqual(["evidence", "test-execution", "video"]);
    expect(EVIDENCE_DEFAULT_KIND).toBe("evidence");
    const facts = scratch();
    try {
      const runtime = facts.runtime();
      const bodyPath = facts.bytesFile("unknown-kind.bin", Uint8Array.from([1, 2, 3]));
      const refused = await call(runtime, ["put", "GH-438"], {
        "--kind": "audio",
        "--summary": "the unknown kind",
        "--file": bodyPath,
        "--trust": "tool-observed",
      });
      expect(errorOf(refused)?.code).toBe("change.schema.invalid");
      const summary = String(errorOf(refused)?.summary ?? "");
      expect(summary).toContain("audio");
      for (const accepted of EVIDENCE_KINDS) expect(summary).toContain(accepted);
      expect(existsSync(join(facts.stateRoot, "evidence"))).toBe(false);
    } finally {
      facts.dispose();
    }
  });

  test("TC-03 video is a first-class kind preserved through put, show, list, archive, export and unpack, and get --out round-trips raw bytes while refusing existing and vault-internal destinations", async () => {
    const facts = scratch();
    try {
      const runtime = facts.runtime();
      const videoBytes = Uint8Array.from([0, 255, 1, 254, 137, 80, 78, 71, 13, 10, 0, 128, 42]);
      const bodyPath = facts.bytesFile("clip.bin", videoBytes);
      const putResult = await call(runtime, ["put", "GH-438"], {
        "--kind": "video",
        "--summary": "the video clip",
        "--file": bodyPath,
        "--trust": "tool-observed",
      });
      expect(errorOf(putResult)).toBeUndefined();
      const putData = dataOf(putResult);
      const ref = String(putData.ref ?? "");
      const record = putData.record as EvidenceRecord;
      expect(record.kind).toBe("video");
      expect(record.bodyBytes).toBe(videoBytes.byteLength);

      const shown = await call(runtime, ["show", "GH-438", ref]);
      expect(errorOf(shown)).toBeUndefined();
      expect((dataOf(shown).record as EvidenceRecord).kind).toBe("video");
      const listed = await call(runtime, ["list", "GH-438"]);
      expect(errorOf(listed)).toBeUndefined();
      expect(JSON.stringify(dataOf(listed))).toContain('"kind":"video"');

      const archiveOut = facts.scratchPath("video-package.json");
      const archived = await call(runtime, ["archive", "GH-438"], { "--out": archiveOut });
      expect(errorOf(archived)).toBeUndefined();
      const archiveText = readFileSync(archiveOut, "utf8");
      const archiveDoc = JSON.parse(archiveText) as {
        readonly entries: readonly {
          readonly ref: string;
          readonly record: EvidenceRecord;
          readonly bodyBase64: string;
        }[];
      };
      const archiveEntry = archiveDoc.entries.find((entry) => entry.ref === ref);
      expect(archiveEntry).toBeDefined();
      expect(archiveEntry?.record.kind).toBe("video");
      expect(archiveEntry?.bodyBase64).toBe(Buffer.from(videoBytes).toString("base64"));

      const exportOut = facts.scratchPath("video-export.json");
      const exported = await call(runtime, ["export", "GH-438"], { "--to": exportOut });
      expect(errorOf(exported)).toBeUndefined();
      expect(readFileSync(exportOut)).toEqual(readFileSync(archiveOut));

      // get --out retrieves the raw verified bytes; default get stays compatible.
      const defaultGet = await call(runtime, ["get", "GH-438", ref]);
      expect(errorOf(defaultGet)).toBeUndefined();
      expect(dataOf(defaultGet).bodyBytes).toBe(videoBytes.byteLength);
      expect(typeof dataOf(defaultGet).body).toBe("string");
      const outPath = facts.scratchPath("clip-out.bin");
      const outGet = await call(runtime, ["get", "GH-438", ref], { "--out": outPath });
      expect(errorOf(outGet)).toBeUndefined();
      expect(dataOf(outGet).outPath).toBe(outPath);
      expect(readFileSync(outPath)).toEqual(Buffer.from(videoBytes));

      // Existing get --out destination is refused state.write.failed without overwriting.
      const existingOut = facts.scratchPath("existing-out.bin");
      writeFileSync(existingOut, "sentinel out\n", "utf8");
      const refusedExisting = await call(runtime, ["get", "GH-438", ref], {
        "--out": existingOut,
      });
      expect(errorOf(refusedExisting)?.code).toBe("state.write.failed");
      expect(readFileSync(existingOut, "utf8")).toBe("sentinel out\n");

      // A get --out destination inside the vault root is refused change.schema.invalid with zero writes.
      const vaultInsideOut = join(
        facts.stateRoot,
        "evidence",
        "repo-1",
        "GH-438",
        "bodies",
        "inside-out.bin",
      );
      const refusedInside = await call(runtime, ["get", "GH-438", ref], {
        "--out": vaultInsideOut,
      });
      expect(errorOf(refusedInside)?.code).toBe("change.schema.invalid");
      expect(existsSync(vaultInsideOut)).toBe(false);

      // A first segment starting with `..` is still inside the vault root and writes nothing.
      const vaultInsideDotDotOut = join(
        facts.stateRoot,
        "evidence",
        "..foo",
        "inside-out-dotdot.bin",
      );
      const refusedDotDotInside = await call(runtime, ["get", "GH-438", ref], {
        "--out": vaultInsideDotDotOut,
      });
      expect(errorOf(refusedDotDotInside)?.code).toBe("change.schema.invalid");
      expect(existsSync(vaultInsideDotDotOut)).toBe(false);
      expect(existsSync(join(facts.stateRoot, "evidence", "..foo"))).toBe(false);
      expect(
        readFileSync(join(facts.stateRoot, "evidence", "repo-1", "GH-438", "bodies", ref)),
      ).toEqual(Buffer.from(videoBytes));

      // Unpack into a fresh same-repository target vault preserves video metadata and bytes.
      const targetState = join(facts.root, "target-video-state");
      const targetRuntime = facts.runtimeFor(targetState);
      const unpacked = await call(targetRuntime, ["unpack", "GH-438"], {
        "--from": exportOut,
      });
      expect(errorOf(unpacked)).toBeUndefined();
      expect(dataOf(unpacked).restored).toBe(1);
      const targetShow = await call(targetRuntime, ["show", "GH-438", ref]);
      expect(errorOf(targetShow)).toBeUndefined();
      expect((dataOf(targetShow).record as EvidenceRecord).kind).toBe("video");
      const targetOut = facts.scratchPath("clip-target-out.bin");
      const targetGet = await call(targetRuntime, ["get", "GH-438", ref], {
        "--out": targetOut,
      });
      expect(errorOf(targetGet)).toBeUndefined();
      expect(readFileSync(targetOut)).toEqual(Buffer.from(videoBytes));
    } finally {
      facts.dispose();
    }
  });

  test("TC-03 a legacy stored record with a non-vocabulary single-line kind remains readable, listable, archivable and un-packable unchanged", async () => {
    const facts = scratch();
    try {
      const runtime = facts.runtime();
      const body = "the legacy kind body\n";
      const bodyPath = facts.bodyFile(body);
      const putResult = await put(runtime, bodyPath, "tool-observed");
      expect(errorOf(putResult)).toBeUndefined();
      const ref = String(dataOf(putResult).ref ?? "");
      const recordPath = join(
        facts.stateRoot,
        "evidence",
        "repo-1",
        "GH-438",
        "records",
        `${ref}.json`,
      );
      const stored = JSON.parse(readFileSync(recordPath, "utf8")) as Record<string, unknown>;
      stored.kind = "legacy-screenshot";
      writeFileSync(recordPath, `${JSON.stringify(stored)}\n`, "utf8");

      const shown = await call(runtime, ["show", "GH-438", ref]);
      expect(errorOf(shown)).toBeUndefined();
      expect((dataOf(shown).record as EvidenceRecord).kind).toBe("legacy-screenshot");
      const listed = await call(runtime, ["list", "GH-438"]);
      expect(errorOf(listed)).toBeUndefined();
      expect(JSON.stringify(dataOf(listed))).toContain("legacy-screenshot");

      const archiveOut = facts.scratchPath("legacy-package.json");
      const archived = await call(runtime, ["archive", "GH-438"], { "--out": archiveOut });
      expect(errorOf(archived)).toBeUndefined();
      const archiveDoc = JSON.parse(readFileSync(archiveOut, "utf8")) as {
        readonly entries: readonly { readonly record: EvidenceRecord }[];
      };
      expect(archiveDoc.entries[0]?.record.kind).toBe("legacy-screenshot");

      const targetState = join(facts.root, "target-legacy-state");
      const targetRuntime = facts.runtimeFor(targetState);
      const unpacked = await call(targetRuntime, ["unpack", "GH-438"], { "--from": archiveOut });
      expect(errorOf(unpacked)).toBeUndefined();
      const targetShow = await call(targetRuntime, ["show", "GH-438", ref]);
      expect((dataOf(targetShow).record as EvidenceRecord).kind).toBe("legacy-screenshot");
      const targetGet = await call(targetRuntime, ["get", "GH-438", ref]);
      expect(dataOf(targetGet).body).toBe(body);
    } finally {
      facts.dispose();
    }
  });

  type PackageEntryDoc = {
    ref: string;
    record: Record<string, unknown>;
    bodyBytes: number;
    bodySha256: string;
    bodyBase64: string;
  };
  type PackageDoc = {
    schemaVersion: string;
    repositoryId: string;
    changeRef: string;
    entries: PackageEntryDoc[];
  };

  const packageOf = (path: string): PackageDoc =>
    JSON.parse(readFileSync(path, "utf8")) as PackageDoc;

  test("TC-04 evidence unpack restores 100 percent of archived metadata fields and text/video body bytes into a fresh same-repository target vault, is idempotent and preserves kept fields", async () => {
    const facts = scratch();
    try {
      const runtime = facts.runtime();
      const textBody = "the unpack text body\n";
      const textPath = facts.bodyFile(textBody);
      const textPut = await call(runtime, ["put", "GH-438"], {
        "--kind": "test-execution",
        "--summary": "the unpack text record",
        "--file": textPath,
        "--trust": "tool-observed",
      });
      expect(errorOf(textPut)).toBeUndefined();
      const textRef = String(dataOf(textPut).ref ?? "");
      const kept = await call(runtime, ["keep", "GH-438", textRef], { "--role": "pm" });
      expect(errorOf(kept)).toBeUndefined();

      const videoBytes = Uint8Array.from([0, 250, 255, 1, 2, 3, 4, 5, 128, 13, 10]);
      const videoPath = facts.bytesFile("unpack-video.bin", videoBytes);
      const videoPut = await call(runtime, ["put", "GH-438"], {
        "--kind": "video",
        "--summary": "the unpack video record",
        "--file": videoPath,
        "--trust": "claimed",
      });
      expect(errorOf(videoPut)).toBeUndefined();
      const videoRef = String(dataOf(videoPut).ref ?? "");

      const sourceTextRecord = (dataOf(await call(runtime, ["show", "GH-438", textRef])).record ??
        {}) as EvidenceRecord;
      const sourceVideoRecord = (dataOf(await call(runtime, ["show", "GH-438", videoRef])).record ??
        {}) as EvidenceRecord;
      expect(sourceTextRecord.kept).toBe(true);
      expect(sourceTextRecord.keptBy).toBe("pm");

      const packagePath = facts.scratchPath("unpack-source-package.json");
      const exported = await call(runtime, ["export", "GH-438"], { "--to": packagePath });
      expect(errorOf(exported)).toBeUndefined();
      expect(dataOf(exported).entries).toBe(2);

      const targetState = join(facts.root, "target-unpack-state");
      const targetRuntime = facts.runtimeFor(targetState);
      const unpacked = await call(targetRuntime, ["unpack", "GH-438"], { "--from": packagePath });
      expect(errorOf(unpacked)).toBeUndefined();
      expect(dataOf(unpacked).restored).toBe(2);
      expect(dataOf(unpacked).bodyBytes).toBe(Buffer.byteLength(textBody) + videoBytes.byteLength);

      // Every metadata field is restored byte-for-value and every body retrieves identically.
      const targetTextShow = await call(targetRuntime, ["show", "GH-438", textRef]);
      expect(errorOf(targetTextShow)).toBeUndefined();
      expect(dataOf(targetTextShow).record).toEqual(sourceTextRecord);
      const targetVideoShow = await call(targetRuntime, ["show", "GH-438", videoRef]);
      expect(errorOf(targetVideoShow)).toBeUndefined();
      expect(dataOf(targetVideoShow).record).toEqual(sourceVideoRecord);
      const targetTextGet = await call(targetRuntime, ["get", "GH-438", textRef]);
      expect(errorOf(targetTextGet)).toBeUndefined();
      expect(dataOf(targetTextGet).body).toBe(textBody);
      expect(dataOf(targetTextGet).bodyBytes).toBe(sourceTextRecord.bodyBytes);
      expect((dataOf(targetTextGet).record as EvidenceRecord).identity.contentHash).toBe(textRef);

      const sourceVideoOut = facts.scratchPath("unpack-source-video.bin");
      const targetVideoOut = facts.scratchPath("unpack-target-video.bin");
      expect(
        errorOf(await call(runtime, ["get", "GH-438", videoRef], { "--out": sourceVideoOut })),
      ).toBeUndefined();
      expect(
        errorOf(
          await call(targetRuntime, ["get", "GH-438", videoRef], { "--out": targetVideoOut }),
        ),
      ).toBeUndefined();
      expect(readFileSync(targetVideoOut)).toEqual(Buffer.from(videoBytes));
      expect(readFileSync(targetVideoOut)).toEqual(readFileSync(sourceVideoOut));

      // Repeated unpack is idempotent: same counts and byte-identical target vault files.
      const snapshotTarget = (): readonly string[] => {
        const base = join(targetState, "evidence", "repo-1", "GH-438");
        const out: string[] = [];
        for (const directory of ["records", "bodies"]) {
          for (const name of readdirSync(join(base, directory)).sort()) {
            out.push(
              `${directory}/${name}:${readFileSync(join(base, directory, name)).toString("base64")}`,
            );
          }
        }
        return out;
      };
      const before = snapshotTarget();
      const repeated = await call(targetRuntime, ["unpack", "GH-438"], { "--from": packagePath });
      expect(errorOf(repeated)).toBeUndefined();
      expect(dataOf(repeated).restored).toBe(2);
      expect(snapshotTarget()).toEqual(before);
    } finally {
      facts.dispose();
    }
  });

  test("TC-04 evidence unpack refuses malformed, mismatched, invalid, duplicate, length, checksum and over-cap packages with zero target writes", async () => {
    const facts = scratch();
    try {
      const runtime = facts.runtime();
      const bodyPath = facts.bodyFile("the refusal unpack body\n");
      const putResult = await put(runtime, bodyPath, "tool-observed");
      expect(errorOf(putResult)).toBeUndefined();
      const ref = String(dataOf(putResult).ref ?? "");
      const packagePath = facts.scratchPath("refusal-unpack-package.json");
      const exported = await call(runtime, ["export", "GH-438"], { "--to": packagePath });
      expect(errorOf(exported)).toBeUndefined();
      const validDoc = packageOf(packagePath);
      const originalEntry = validDoc.entries[0];
      expect(originalEntry).toBeDefined();
      if (originalEntry === undefined) return;

      let counter = 0;
      const freshTarget = (): {
        readonly stateRoot: string;
        readonly runtime: EvidenceCommandRuntime;
      } => {
        counter += 1;
        const stateRoot = join(facts.root, `refusal-target-${String(counter)}`);
        return { stateRoot, runtime: facts.runtimeFor(stateRoot) };
      };
      const writePackage = (name: string, doc: unknown): string => {
        const path = facts.scratchPath(name);
        writeFileSync(path, typeof doc === "string" ? doc : JSON.stringify(doc), "utf8");
        return path;
      };
      const expectRefusedNoWrites = async (
        label: string,
        doc: unknown,
        code: string,
      ): Promise<void> => {
        const target = freshTarget();
        const path = writePackage(`${label}.json`, doc);
        const result = await call(target.runtime, ["unpack", "GH-438"], { "--from": path });
        expect(errorOf(result)?.code, label).toBe(code);
        expect(existsSync(join(target.stateRoot, "evidence")), label).toBe(false);
      };

      // Missing package file.
      const missingTarget = freshTarget();
      const missing = await call(missingTarget.runtime, ["unpack", "GH-438"], {
        "--from": facts.scratchPath("does-not-exist.json"),
      });
      expect(errorOf(missing)?.code).toBe("change.ref.unresolved");
      expect(existsSync(join(missingTarget.stateRoot, "evidence"))).toBe(false);

      // Malformed JSON.
      await expectRefusedNoWrites("malformed", "{not json", "change.schema.invalid");

      // Wrong schemaVersion.
      await expectRefusedNoWrites(
        "wrong-schema",
        { ...validDoc, schemaVersion: "delivery.evidence.package.v0" },
        "change.schema.invalid",
      );

      // Mismatched repositoryId (valid package for another repository).
      await expectRefusedNoWrites(
        "mismatched-repo",
        {
          ...validDoc,
          repositoryId: "repo-2",
          entries: [
            {
              ...originalEntry,
              record: {
                ...originalEntry.record,
                identity: {
                  ...(originalEntry.record.identity as Record<string, unknown>),
                  repositoryId: "repo-2",
                  changeId: "repo-2:GH-438",
                },
              },
            },
          ],
        },
        "change.schema.invalid",
      );

      // Mismatched changeRef (valid package for another change).
      await expectRefusedNoWrites(
        "mismatched-change",
        {
          ...validDoc,
          changeRef: "GH-439",
          entries: [
            {
              ...originalEntry,
              record: {
                ...originalEntry.record,
                changeRef: "GH-439",
                identity: {
                  ...(originalEntry.record.identity as Record<string, unknown>),
                  changeId: "repo-1:GH-439",
                },
              },
            },
          ],
        },
        "change.schema.invalid",
      );

      // Invalid record metadata.
      await expectRefusedNoWrites(
        "invalid-record",
        {
          ...validDoc,
          entries: [
            { ...originalEntry, record: { ...originalEntry.record, trustLevel: "unbelievable" } },
          ],
        },
        "change.schema.invalid",
      );

      // Duplicate ref.
      await expectRefusedNoWrites(
        "duplicate-ref",
        { ...validDoc, entries: [originalEntry, originalEntry] },
        "change.schema.invalid",
      );

      // Body length mismatch.
      await expectRefusedNoWrites(
        "length-mismatch",
        {
          ...validDoc,
          entries: [{ ...originalEntry, bodyBytes: originalEntry.bodyBytes + 1 }],
        },
        "change.schema.invalid",
      );

      // Checksum / ref mismatch: same length body with different bytes.
      const decodedLength = Buffer.from(originalEntry.bodyBase64, "base64").byteLength;
      const tamperedBytes = Buffer.alloc(decodedLength, 0);
      if (tamperedBytes.equals(Buffer.from(originalEntry.bodyBase64, "base64"))) {
        tamperedBytes[0] = (tamperedBytes[0] ?? 0) ^ 1;
      }
      await expectRefusedNoWrites(
        "checksum-mismatch",
        {
          ...validDoc,
          entries: [
            {
              ...originalEntry,
              bodyBase64: tamperedBytes.toString("base64"),
            },
          ],
        },
        "state.store.torn",
      );

      // Per-body over-cap package: the decoded body exceeds the 10485760-byte cap.
      const largeBody = new Uint8Array(EVIDENCE_BODY_MAX_BYTES + 1);
      const largeHash = createHash("sha256").update(largeBody).digest("hex");
      const largeEntry: PackageEntryDoc = {
        ref: largeHash,
        record: {
          schemaVersion: "delivery.evidence.record.v1",
          identity: {
            repositoryId: "repo-1",
            changeId: "repo-1:GH-438",
            attemptId: "run-large",
            contentHash: largeHash,
          },
          changeRef: "GH-438",
          kind: "evidence",
          summary: "the oversized body",
          bodyBytes: largeBody.byteLength,
          producer: { role: "tool", command: "evidence put", toolVersion: "0.1.0" },
          commit: COMMIT,
          tree: TREE,
          environmentFingerprint: ENV_FP,
          trustLevel: "claimed",
          createdAt: "2026-12-15T10:00:00.000Z",
        },
        bodyBytes: largeBody.byteLength,
        bodySha256: largeHash,
        bodyBase64: Buffer.from(largeBody).toString("base64"),
      };
      await expectRefusedNoWrites(
        "per-body-cap",
        {
          schemaVersion: validDoc.schemaVersion,
          repositoryId: "repo-1",
          changeRef: "GH-438",
          entries: [largeEntry],
        },
        "change.schema.invalid",
      );

      // Target over-cap: existing target records plus decoded new bodies exceed the per-change cap.
      const capTarget = freshTarget();
      const capRecords = join(capTarget.stateRoot, "evidence", "repo-1", "GH-438", "records");
      mkdirSync(capRecords, { recursive: true, mode: 0o700 });
      const existingHash = "f".repeat(64);
      const largeRecord = {
        schemaVersion: "delivery.evidence.record.v1",
        identity: {
          repositoryId: "repo-1",
          changeId: "repo-1:GH-438",
          attemptId: "run-existing",
          contentHash: existingHash,
        },
        changeRef: "GH-438",
        kind: "evidence",
        summary: "the existing cap record",
        bodyBytes: EVIDENCE_CHANGE_MAX_BYTES,
        producer: { role: "tool", command: "evidence put", toolVersion: "0.1.0" },
        commit: COMMIT,
        tree: TREE,
        environmentFingerprint: ENV_FP,
        trustLevel: "claimed",
        createdAt: "2026-12-15T10:00:00.000Z",
      };
      writeFileSync(
        join(capRecords, `${existingHash}.json`),
        `${JSON.stringify(largeRecord)}\n`,
        "utf8",
      );
      const capSnapshot = (): readonly string[] => readdirSync(capRecords).sort();
      const beforeCap = capSnapshot();
      const capResult = await call(capTarget.runtime, ["unpack", "GH-438"], {
        "--from": packagePath,
      });
      expect(errorOf(capResult)?.code).toBe("change.schema.invalid");
      expect(capSnapshot()).toEqual(beforeCap);
      expect(existsSync(join(capTarget.stateRoot, "evidence", "repo-1", "GH-438", "bodies"))).toBe(
        false,
      );
      expect(ref).toMatch(/^[a-f0-9]{64}$/u);
    } finally {
      facts.dispose();
    }
  });
});

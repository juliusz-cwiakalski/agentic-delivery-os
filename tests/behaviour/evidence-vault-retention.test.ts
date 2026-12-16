/**
 * TC-11 (GH-438 AC-11) — the evidence vault enforces the 10 MB per-body and
 * 200 MB per-change caps with explicit refusals and existing bodies intact,
 * keeps bodies 90 days after closeout by default, pins a kept reference with
 * no expiry or release surface, and reports an expired or missing body absent.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { evidenceVaultRules } from "@delivery-os/core";
import {
  EVIDENCE_BODY_MAX_BYTES,
  EVIDENCE_CHANGE_MAX_BYTES,
  EVIDENCE_RETENTION_MS,
} from "@delivery-os/core/contracts";
import { createNodeEvidenceVaultStore } from "../../packages/adapters/src/host/evidence-vault";
import {
  createEvidenceCommandDefinition,
  type EvidenceCommandRuntime,
} from "../../packages/cli/src/commands/evidence";

const TMP = join(process.cwd(), "tmp", "tmpdir");
const SEED_TIME = "2026-12-15T10:00:00.000Z";
const SEED_MS = Date.parse(SEED_TIME);

type Facts = {
  readonly stateRoot: string;
  closeoutAt?: string;
  nowMs: number;
};

type Scratch = {
  readonly facts: Facts;
  readonly runtime: () => EvidenceCommandRuntime;
  readonly scratchRoot: string;
  readonly dispose: () => void;
};

const scratch = (nowMs = SEED_MS): Scratch => {
  mkdirSync(TMP, { recursive: true });
  const root = mkdtempSync(join(TMP, "gh438-evidence-retention-"));
  const stateRoot = join(root, "state");
  const scratchRoot = join(root, "scratch");
  mkdirSync(stateRoot, { recursive: true });
  mkdirSync(scratchRoot, { recursive: true });
  const facts: Facts = { stateRoot, nowMs };
  const runtime = (): EvidenceCommandRuntime => {
    const vault = createNodeEvidenceVaultStore({
      stateRoot: facts.stateRoot,
      rules: evidenceVaultRules,
    });
    return {
      repositoryId: "repo-1",
      environmentFingerprint: "env-fingerprint-1",
      toolVersion: "0.1.0",
      attemptId: "run-retention",
      nowMs: () => facts.nowMs,
      nowIso: () => new Date(facts.nowMs).toISOString(),
      readChange: () => ({
        ok: true,
        commit: "1".repeat(40),
        tree: "2".repeat(40),
        branch: "feat/GH-438/verification-evidence",
        ref: "refs/heads/feat/GH-438/verification-evidence",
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
    facts,
    runtime,
    scratchRoot,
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

const errorText = (result: Result): string => JSON.stringify(result.error ?? result);

const put = async (
  runtime: EvidenceCommandRuntime,
  bodyPath: string,
  summary = "retention body",
): Promise<Result> =>
  call(runtime, ["put", "GH-438"], {
    "--kind": "test-execution",
    "--summary": summary,
    "--file": bodyPath,
    "--trust": "tool-observed",
  });

describe("TC-11 evidence vault retention, caps and keep pins", () => {
  test("a body one byte over 10 MB is refused naming size and cap and stores no partial body", async () => {
    const facts = scratch();
    try {
      const oversized = join(facts.scratchRoot, "oversized.bin");
      writeFileSync(oversized, Buffer.alloc(EVIDENCE_BODY_MAX_BYTES + 1, 0x61));
      const refused = await put(facts.runtime(), oversized, "oversized");
      expect(errorOf(refused)).toBeDefined();
      const text = errorText(refused).toLowerCase();
      expect(text).toContain("10485760");
      expect(text).toMatch(/size|cap|limit/u);
      const vault = join(facts.facts.stateRoot, "evidence");
      expect(existsSync(vault)).toBe(false);
    } finally {
      facts.dispose();
    }
  }, 120_000);

  test("twenty bodies at the per-body cap fill 200 MB; the next byte is refused with the change total and cap and existing bodies intact", async () => {
    const facts = scratch();
    try {
      const maxPath = join(facts.scratchRoot, "max.bin");
      const maxBody = Buffer.alloc(EVIDENCE_BODY_MAX_BYTES, 0x62);
      let firstRef = "";
      for (let index = 0; index < 20; index += 1) {
        maxBody[0] = 0x61 + (index % 26);
        writeFileSync(maxPath, maxBody);
        const result = await put(facts.runtime(), maxPath, `cap body ${String(index + 1)}`);
        expect(errorOf(result)).toBeUndefined();
        if (index === 0) firstRef = String(dataOf(result).ref ?? "");
      }
      expect(firstRef).toMatch(/^[a-f0-9]{64}$/u);
      const totalBytes = 20 * EVIDENCE_BODY_MAX_BYTES;
      expect(totalBytes).toBe(EVIDENCE_CHANGE_MAX_BYTES);

      const oneByte = join(facts.scratchRoot, "one-byte.bin");
      writeFileSync(oneByte, Buffer.from("x", "utf8"));
      const refused = await put(facts.runtime(), oneByte, "one byte over cap");
      expect(errorOf(refused)).toBeDefined();
      const text = errorText(refused).toLowerCase();
      expect(text).toContain("209715200");
      expect(text).toMatch(/total|change|cap|size/u);

      const intact = await call(facts.runtime(), ["get", "GH-438", firstRef]);
      expect(errorOf(intact)).toBeUndefined();
      const body = String(dataOf(intact).body ?? "");
      expect(body.length).toBe(EVIDENCE_BODY_MAX_BYTES);
      expect(body.charCodeAt(0)).toBe(0x61);
      expect(body.charCodeAt(1)).toBe(0x62);
    } finally {
      facts.dispose();
    }
  }, 240_000);

  test("90 days after closeout an unkept body is absent, a kept reference stays readable, and no release or keep-expiry surface exists", async () => {
    const facts = scratch();
    try {
      const ttlBody = "the unpinned body that expires";
      const keptBody = "the pinned body that outlives closeout";
      const ttlPath = join(facts.scratchRoot, "ttl.txt");
      const keptPath = join(facts.scratchRoot, "kept.txt");
      writeFileSync(ttlPath, ttlBody, "utf8");
      writeFileSync(keptPath, keptBody, "utf8");
      const ttlPut = await put(facts.runtime(), ttlPath, "unpinned body");
      expect(errorOf(ttlPut)).toBeUndefined();
      const ttlRef = String(dataOf(ttlPut).ref ?? "");
      const keptPut = await put(facts.runtime(), keptPath, "pinned body");
      expect(errorOf(keptPut)).toBeUndefined();
      const keptRef = String(dataOf(keptPut).ref ?? "");

      facts.facts.closeoutAt = SEED_TIME;
      const pinned = await call(facts.runtime(), ["keep", "GH-438", keptRef], { "--role": "pm" });
      expect(errorOf(pinned)).toBeUndefined();

      facts.facts.nowMs = SEED_MS + EVIDENCE_RETENTION_MS + 5 * 24 * 60 * 60 * 1000;
      const expiredGet = await call(facts.runtime(), ["get", "GH-438", ttlRef]);
      expect(errorOf(expiredGet)).toBeDefined();
      expect(String(errorOf(expiredGet)?.summary ?? "").toLowerCase()).toMatch(
        /absent|missing|expired|unavailable/u,
      );
      expect(dataOf(expiredGet).body).toBeUndefined();
      const expiredShow = await call(facts.runtime(), ["show", "GH-438", ttlRef]);
      expect(dataOf(expiredShow).bodyStatus).toBe("expired");
      expect(dataOf(expiredShow).availability).not.toBe("available");

      const keptGet = await call(facts.runtime(), ["get", "GH-438", keptRef]);
      expect(errorOf(keptGet)).toBeUndefined();
      expect(dataOf(keptGet).body).toBe(keptBody);

      const release = await call(facts.runtime(), ["release", "GH-438", keptRef], {
        "--role": "pm",
      });
      expect(errorOf(release)).toBeDefined();
      const keepExpires = await call(facts.runtime(), ["keep", "GH-438", keptRef], {
        "--role": "pm",
        "--expires": "2027-01-01",
      });
      expect(errorOf(keepExpires)?.code).toBe("change.command.not-allowed");
      expect(errorText(keepExpires).toLowerCase()).toMatch(/expiry|expires|release/u);
    } finally {
      facts.dispose();
    }
  });
});

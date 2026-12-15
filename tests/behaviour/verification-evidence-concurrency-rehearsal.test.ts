/**
 * TC-16 (GH-438 AC-11/AC-12, data flag) — executed concurrency rehearsal.
 *
 * Two evidence put writers and two gate.run capsule appenders act over one
 * change. A writer behind a held vault lock is refused state.lock.busy and
 * lands whole on retry; both bodies are content-hash-intact. Behind the capsule
 * fence a concurrent gate.run append is refused state.lock.busy and lands whole
 * on retry; every event stays one JSON line and the fold counts both gate.run
 * events in their declared order.
 */
import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { evidenceVaultRules } from "@delivery-os/core";
import type {
  CapsuleAppendRequest,
  CapsuleAppendResult,
  CapsuleEvent,
  CapsuleFileSystemFacts,
  CapsuleLockScheduler,
  EvidenceProducer,
  EvidenceVaultContext,
} from "../../packages/core/src/contracts/index";
import { createCapsuleFileRuntime } from "../../packages/adapters/src/file/capsule";
import { createNodeEvidenceVaultStore } from "../../packages/adapters/src/host/evidence-vault";
import { parseCapsuleEvents } from "../../packages/core/src/domain/capsule";
import { readCapsuleFoldInputs } from "../../packages/core/src/domain/capsule-fold";
import {
  CAPSULE_FOLDER,
  CAPSULE_MONTH,
  CAPSULE_NOW,
  CAPSULE_REF,
  capsuleRules,
  makeMemoryFs,
} from "../fixtures/capsule/harness";

const TMP = join(process.cwd(), "tmp", "tmpdir");
const CHANGES = "/changes";
const FOLDER = `${CHANGES}/${CAPSULE_MONTH}/${CAPSULE_FOLDER}`;
const EVENTS = `${FOLDER}/events.jsonl`;
const LOCK = `${EVENTS}.lock`;
const NOW_MS = Date.parse(CAPSULE_NOW);
const REPOSITORY_ID = "repo-1";
const CANDIDATE = "c".repeat(40);
const TREE_A = "a".repeat(64);
const TREE_B = "b".repeat(64);
const ENVIRONMENT = "e".repeat(64);
const EVIDENCE_A = "1".repeat(64);
const EVIDENCE_B = "2".repeat(64);

const patientLock: CapsuleLockScheduler = { sleep: () => undefined, maxAttempts: 8, retryMs: 1 };
const oneShotLock: CapsuleLockScheduler = { sleep: () => undefined, maxAttempts: 1, retryMs: 1 };

const flowPayload = (
  tree: string,
  evidence: string,
  label: string,
): CapsuleAppendRequest["payload"] => ({
  subject: "PROOF-01",
  leg: "candidate",
  tree,
  candidate: CANDIDATE,
  command: ["bun", "test", "tests/acceptance/probe.test.ts"],
  status: "PASS",
  counts: { selected: 1, executed: 1, passed: 1, failed: 0, skipped: 0 },
  durationMs: 12,
  environment: ENVIRONMENT,
  evidence,
  origin: "tool",
  result: `exit 0: ${label}`,
  decisionId: "decision-1",
});

describe("TC-16 verification evidence concurrency rehearsal over one change", () => {
  test("two evidence writers keep every body content-hash-intact and two gate.run appenders keep every event whole behind the fence", () => {
    mkdirSync(TMP, { recursive: true });
    const root = mkdtempSync(join(TMP, "gh438-concurrency-rehearsal-"));
    try {
      // --- Evidence vault: one refused writer behind the held lock, then both
      // writers land their bodies content-hash-intact over one change. ---
      const stateRoot = join(root, "state");
      mkdirSync(stateRoot, { recursive: true });
      const vaultRoot = join(stateRoot, "evidence");
      const writerA = createNodeEvidenceVaultStore({
        stateRoot,
        rules: evidenceVaultRules,
        lock: { sleep: () => undefined, maxAttempts: 5, retryMs: 1 },
      });
      const writerB = createNodeEvidenceVaultStore({
        stateRoot,
        rules: evidenceVaultRules,
        lock: { sleep: () => undefined, maxAttempts: 1, retryMs: 1 },
      });
      const producer: EvidenceProducer = {
        role: "tool",
        command: "obligation run",
        toolVersion: "0.1.0",
      };
      const baseContext: EvidenceVaultContext = {
        repositoryId: REPOSITORY_ID,
        changeRef: CAPSULE_REF,
        changeId: `${REPOSITORY_ID}:${CAPSULE_REF}`,
        commit: CANDIDATE,
        tree: TREE_A,
        environmentFingerprint: ENVIRONMENT,
        attemptId: "run-a",
        nowMs: NOW_MS,
        nowIso: CAPSULE_NOW,
      };
      const bodyA = new TextEncoder().encode("the first concurrent evidence body\n");
      const bodyB = new TextEncoder().encode("the second concurrent evidence body\n");
      const putA = {
        context: baseContext,
        kind: "test-execution",
        summary: "writer A body",
        body: bodyA,
        trustLevel: "tool-observed" as const,
        producer,
      };
      const putB = {
        context: { ...baseContext, attemptId: "run-b" },
        kind: "test-execution",
        summary: "writer B body",
        body: bodyB,
        trustLevel: "tool-observed" as const,
        producer,
      };

      mkdirSync(vaultRoot, { recursive: true });
      const vaultLock = join(vaultRoot, ".lock");
      writeFileSync(vaultLock, "lock\n", "utf8");
      const refusedPut = writerB.put(putB);
      expect(refusedPut.ok).toBe(false);
      if (!refusedPut.ok) {
        expect(refusedPut.code).toBe("state.lock.busy");
        expect(refusedPut.retryable).toBe(true);
      }
      expect(existsSync(join(vaultRoot, REPOSITORY_ID, CAPSULE_REF))).toBe(false);

      rmSync(vaultLock, { force: true });
      const landedA = writerA.put(putA);
      const retriedB = writerB.put(putB);
      expect(landedA.ok).toBe(true);
      expect(retriedB.ok).toBe(true);
      const refA = createHash("sha256").update(bodyA).digest("hex");
      const refB = createHash("sha256").update(bodyB).digest("hex");
      if (landedA.ok) expect(landedA.ref).toBe(refA);
      if (retriedB.ok) expect(retriedB.ref).toBe(refB);

      for (const [ref, expectedBody, expectedText, attemptId] of [
        [refA, bodyA, "the first concurrent evidence body\n", "run-a"],
        [refB, bodyB, "the second concurrent evidence body\n", "run-b"],
      ] as const) {
        const storedBody = join(vaultRoot, REPOSITORY_ID, CAPSULE_REF, "bodies", ref);
        expect(existsSync(storedBody)).toBe(true);
        const bytes = readFileSync(storedBody);
        expect(bytes.equals(Buffer.from(expectedBody))).toBe(true);
        expect(createHash("sha256").update(bytes).digest("hex")).toBe(ref);

        const fetched = writerA.get({
          context: { ...baseContext, attemptId },
          ref,
        });
        expect(fetched.ok).toBe(true);
        if (fetched.ok) {
          expect(fetched.body).toBe(expectedText);
          expect(createHash("sha256").update(fetched.body).digest("hex")).toBe(ref);
        }
      }
      const listed = writerA.list({ context: baseContext });
      expect(listed.ok).toBe(true);
      if (listed.ok) {
        expect(listed.entries.map((entry) => entry.ref).sort()).toEqual([refA, refB].sort());
      }

      // --- Capsule: one reentrant gate.run append is refused behind the fence
      // while writer A holds it, then lands whole on retry; the fold counts both. ---
      const memory = makeMemoryFs({
        directories: [CHANGES, `${CHANGES}/${CAPSULE_MONTH}`, FOLDER],
      });
      const baseFs = memory.fs;
      let lockHeldAtRefusal = false;
      let onAppend: (() => void) | undefined;
      const contention: { value?: CapsuleAppendResult } = {};
      const reentrant: CapsuleFileSystemFacts = {
        ...baseFs,
        appendFile: (path, text) => {
          const hook = onAppend;
          onAppend = undefined;
          hook?.();
          baseFs.appendFile(path, text);
        },
      };
      const capsuleA = createCapsuleFileRuntime({
        changesDirectory: CHANGES,
        fs: reentrant,
        nowIso: () => CAPSULE_NOW,
        lock: patientLock,
        rules: capsuleRules,
      });
      const capsuleB = createCapsuleFileRuntime({
        changesDirectory: CHANGES,
        fs: baseFs,
        nowIso: () => CAPSULE_NOW,
        lock: oneShotLock,
        rules: capsuleRules,
      });
      const requestA: CapsuleAppendRequest = {
        changeRef: CAPSULE_REF,
        workspaceChangesDirectory: CHANGES,
        writer: "verify",
        kind: "gate.run",
        eventKey: "gate-run-a",
        payload: flowPayload(TREE_A, EVIDENCE_A, "writer A"),
        runId: "run-a",
      };
      const requestB: CapsuleAppendRequest = {
        changeRef: CAPSULE_REF,
        workspaceChangesDirectory: CHANGES,
        writer: "verify",
        kind: "gate.run",
        eventKey: "gate-run-b",
        payload: flowPayload(TREE_B, EVIDENCE_B, "writer B"),
        runId: "run-b",
      };

      onAppend = () => {
        lockHeldAtRefusal = memory.files.has(LOCK);
        contention.value = capsuleB.append(requestB);
      };

      const appendedA = capsuleA.append(requestA);
      expect(appendedA.ok).toBe(true);
      if (appendedA.ok) {
        expect(appendedA.appended).toBe(true);
        expect(appendedA.sequence).toBe(2);
      }
      expect(lockHeldAtRefusal).toBe(true);
      const refusedCapsule = contention.value;
      expect(refusedCapsule).toBeDefined();
      if (refusedCapsule !== undefined && !refusedCapsule.ok) {
        expect(refusedCapsule.code).toBe("state.lock.busy");
        expect(refusedCapsule.retryable).toBe(true);
      } else {
        throw new Error("writer B gate.run append was expected to be refused behind the fence");
      }
      expect(memory.files.get(LOCK)).toBeUndefined();

      const retried = capsuleB.append(requestB);
      expect(retried.ok).toBe(true);
      if (retried.ok) {
        expect(retried.appended).toBe(true);
        expect(retried.sequence).toBe(3);
      }

      // Every event is one whole LF-terminated JSON line in declared order.
      const text = memory.files.get(EVENTS) ?? "";
      const lines = text.split("\n").filter((line) => line.length > 0);
      expect(lines).toHaveLength(3);
      for (const line of lines) {
        expect(() => JSON.parse(line)).not.toThrow();
      }
      const parsed = parseCapsuleEvents(text);
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) return;
      const events: readonly CapsuleEvent[] = parsed.events;
      expect(events.map((event) => event.kind)).toEqual([
        "capsule.opened",
        "gate.run",
        "gate.run",
      ]);
      expect(events.map((event) => event.sequence)).toEqual([1, 2, 3]);
      expect(events.slice(1).map((event) => event.eventKey)).toEqual([
        "gate-run-a",
        "gate-run-b",
      ]);
      expect(events.every((event) => event.schemaId === "delivery.capsule.event.v4")).toBe(true);
      expect(events[1]?.writer).toBe("verify");
      expect(events[2]?.writer).toBe("verify");
      expect(events[1]?.payload.evidence).toBe(EVIDENCE_A);
      expect(events[2]?.payload.evidence).toBe(EVIDENCE_B);
      const violations = events.flatMap((event) =>
        event.kind === "gate.run" ? capsuleRules.payloadFieldViolations("gate.run", event.payload) : [],
      );
      expect(violations).toEqual([]);

      // The fold shows both gate.run events in one declared order and count.
      const fold = readCapsuleFoldInputs(events);
      const gateRunInput = fold.inputs.find((input) => input.input === "gate-run");
      expect(gateRunInput).toMatchObject({ present: true, count: 2, verifiedEmpty: false });
      expect(fold.presentKinds).toEqual(["capsule.opened", "gate-run"]);
      expect(fold.presentKinds.indexOf("gate-run")).toBeGreaterThan(
        fold.presentKinds.indexOf("capsule.opened"),
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});


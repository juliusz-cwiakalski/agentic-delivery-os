/**
 * GH-493 TC-09 — the merge ledger verifies its own landed record by sequence and
 * payload identity, never by a global record count, so a concurrent foreign lane
 * append cannot report a correct own append as `state.store.torn`; a genuinely
 * absent own record still refuses.
 */
import { describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type {
  MergeGateVerificationRecord,
  StateStorePort,
} from "../../packages/core/src/contracts/index";
import {
  appendMergeGateVerification,
  appendPhaseTransition,
  readAllMergeHeldLandings,
  readMergeTransactions,
  readMergeWaivers,
} from "../../packages/core/src/state/index";
import {
  createMergeHarness,
  MERGE_CLOCK_ISO,
  MERGE_HEAD,
  MERGE_REF,
  verificationRecord,
} from "../fixtures/merge/harness";
import {
  createMergeProductionHarness,
  MERGE_PROD_REF,
  type MergeProductionHarness,
  type MergeProviderReply,
} from "../fixtures/merge/production-composition";
import {
  createVerifyGatesProductionHarness,
  type VerifyGatesProductionHarness,
  VG_PROD_JOBS,
  VG_PROD_REF,
} from "../fixtures/verify-gates/production-composition";

const FOREIGN_REF = "GH-494";
const FOREIGN_HEAD = "f".repeat(40);

const interleavingStore = (
  base: StateStorePort,
  foreign: MergeGateVerificationRecord,
): StateStorePort => {
  let interleaved = false;
  return {
    ...base,
    readRecords: (prefix?: string) => {
      const snapshot = base.readRecords(prefix);
      if (!interleaved) {
        interleaved = true;
        const appended = appendMergeGateVerification(base, {
          record: foreign,
          fenceToken: "concurrency-foreign-lane",
        });
        if (!appended.ok) throw new Error(`foreign append refused: ${appended.error.code}`);
      }
      return snapshot;
    },
  };
};

const withholdingStore = (base: StateStorePort): StateStorePort => ({
  ...base,
  append: () => ({
    ok: true,
    value: { sequence: 9_999, checksum: "0".repeat(64), path: "concurrency-absent-record" },
  }),
});

describe("TC-09 a concurrent foreign append is accepted, an absent own record still refuses", () => {
  test("a foreign append between the pre-read and the fence does not report the own append as torn", () => {
    const harness = createMergeHarness();
    try {
      const own = verificationRecord({
        changeRef: MERGE_REF,
        headSha: MERGE_HEAD,
        verifiedAt: MERGE_CLOCK_ISO,
      });
      const foreign = verificationRecord({
        changeRef: FOREIGN_REF,
        headSha: FOREIGN_HEAD,
        verifiedAt: "2026-11-06T12:05:00Z",
      });
      const result = appendMergeGateVerification(interleavingStore(harness.store, foreign), {
        record: own,
        fenceToken: "concurrency-own-lane",
      });
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error(`own append refused: ${result.error.code}`);
      expect(result.value.appended).toBe(true);
      expect(Number.isInteger(result.value.sequence)).toBe(true);

      const read = harness.store.readRecords("merge.gate-verification:");
      if (!read.ok) throw new Error(`ledger read failed: ${read.error.code}`);
      const refs = read.value.records
        .map((record) => {
          const payload = record.payload;
          return typeof payload === "object" && payload !== null && !Array.isArray(payload)
            ? (payload as Record<string, unknown>).changeRef
            : undefined;
        })
        .filter((ref): ref is string => typeof ref === "string");
      expect(refs).toContain(MERGE_REF);
      expect(refs).toContain(FOREIGN_REF);
    } finally {
      harness.cleanup();
    }
  }, 30_000);

  test("a genuinely absent own record still refuses state.store.torn", () => {
    const harness = createMergeHarness();
    try {
      const own = verificationRecord({
        changeRef: MERGE_REF,
        headSha: MERGE_HEAD,
        verifiedAt: MERGE_CLOCK_ISO,
      });
      const result = appendMergeGateVerification(withholdingStore(harness.store), {
        record: own,
        fenceToken: "concurrency-absent-lane",
      });
      expect(result.ok).toBe(false);
      if (result.ok) throw new Error("a withheld own append was accepted");
      expect(result.error.code).toBe("state.store.torn");
    } finally {
      harness.cleanup();
    }
  }, 30_000);
});

const seedCiFailureVerification = (harness: MergeProductionHarness): void => {
  const base = verificationRecord();
  const record = {
    ...base,
    changeRef: MERGE_PROD_REF,
    headSha: harness.headSha,
    verifiedAt: "2026-11-18T09:59:00.000Z",
    gates: base.gates.map((gate) =>
      gate.id === "ci-green"
        ? {
            ...gate,
            verdict: "fail" as const,
            reason: "ci-failed",
            citation: {
              ...gate.citation,
              identity: { changeRef: MERGE_PROD_REF, headSha: harness.headSha },
              names: [{ kind: "failed-jobs" as const, values: ["CI / test"], omitted: 0 }],
              reasons: ["ci-failed" as const],
            },
          }
        : gate,
    ),
  };
  const appended = appendMergeGateVerification(harness.store, {
    record: record as never,
    fenceToken: "concurrency-ci-waiver-seed",
  });
  if (!appended.ok) throw new Error(`ci failure seed refused: ${appended.error.code}`);
};

describe("GH-568 TC-14 concurrent authorized CI waiver runs serialize listing, record and landing", () => {
  test("two concurrent runs for one failing check and fix ticket yield one listing comment, one waiver record and one landing", async () => {
    const harness = createMergeProductionHarness({
      label: "gh568-tc14-ci-waiver",
    });
    try {
      seedCiFailureVerification(harness);
      harness.setReply((url): MergeProviderReply => {
        if (url.includes("/issues/900/comments")) {
          return { status: 201, body: { id: 501, body: "listing" } };
        }
        if (url.includes("/actions/runs")) {
          return { status: 200, body: { total_count: 0, workflow_runs: [] } };
        }
        if (url.includes("/check-runs")) {
          return {
            status: 200,
            body: {
              check_runs: [
                { id: 7101, name: "CI / test", status: "completed", conclusion: "failure" },
                { id: 7102, name: "CI / lint", status: "completed", conclusion: "success" },
              ],
            },
          };
        }
        return harness.defaultReply(url);
      });
      harness.setClock(() => "2026-11-18T10:00:00.000Z");
      const args = [
        "merge",
        MERGE_PROD_REF,
        "--waive",
        "ci-green",
        "--waived-by",
        "reviewer-principal",
        "--waive-reason",
        "systemic CI failure",
        "--waive-fix-ticket",
        "GH-900",
        "--json",
      ];
      const [first, second] = await Promise.all([harness.run(args), harness.run(args)]);
      expect(first.exitCode).toBeDefined();
      expect(second.exitCode).toBeDefined();

      const comments = harness.transportRequests.filter((request) =>
        request.url.includes("/issues/900/comments"),
      );
      expect(comments).toHaveLength(1);
      expect(comments[0]?.method).toBe("POST");
      expect(String(comments[0]?.body ?? "")).toContain(MERGE_PROD_REF);
      expect(String(comments[0]?.body ?? "")).toContain("GH-900");

      const landings = harness.transportRequests.filter(
        (request) =>
          request.url.endsWith("/merge") && String(request.method).toUpperCase() === "PUT",
      );
      expect(landings).toHaveLength(1);

      const waivers = readMergeWaivers(harness.store, MERGE_PROD_REF);
      expect(waivers.ok).toBe(true);
      if (!waivers.ok) return;
      expect(waivers.records).toHaveLength(1);
      expect(waivers.records[0]).toMatchObject({
        gateId: "ci-green",
        gateClass: "ci-failure",
        authorizer: "reviewer-principal",
        failureClass: "systemic",
        fixTicket: "GH-900",
      });
      const transactions = readMergeTransactions(harness.store, MERGE_PROD_REF);
      expect(transactions.ok).toBe(true);
      if (!transactions.ok) return;
      expect(transactions.records).toHaveLength(1);
      expect(transactions.records[0]?.result).toBe("merged");

      const rawWaivers = harness.store.readRecords("merge.waiver:");
      expect(rawWaivers.ok).toBe(true);
      if (rawWaivers.ok) expect(rawWaivers.value.records).toHaveLength(1);
      const rawTransactions = harness.store.readRecords("merge.transaction:");
      expect(rawTransactions.ok).toBe(true);
      if (rawTransactions.ok) expect(rawTransactions.value.records).toHaveLength(1);
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

const seedPrTransitions = (harness: VerifyGatesProductionHarness, baseMs: number): void => {
  const states = [
    "intake",
    "contract",
    "preflight",
    "pre_code_read",
    "delivery",
    "review",
    "gates",
    "dod",
    "pr",
  ] as const;
  for (const [index, phaseId] of states.entries()) {
    const appended = appendPhaseTransition(harness.store as never, {
      changeRef: VG_PROD_REF,
      phaseId,
      operation: "complete",
      timestamp: new Date(baseMs - 60_000 + index * 1_000).toISOString(),
      outcome: "landed",
    });
    if (!appended.ok) throw new Error(`held concurrency seed refused: ${appended.error.code}`);
  }
};

const writeHeldFixtureContract = (harness: VerifyGatesProductionHarness): void => {
  const folder = join(
    harness.checkout,
    "doc/changes/2026-11/2026-11-23--GH-388--verify-gates-persistence",
  );
  mkdirSync(folder, { recursive: true });
  writeFileSync(
    join(folder, `chg-${VG_PROD_REF}-contract.yaml`),
    [
      'schemaVersion: "change.contract.v1"',
      `changeRef: "${VG_PROD_REF}"`,
      "revision: 1",
      'generatedBy: "contract set@0.1.0"',
      'title: "Held concurrency fixture"',
      'kind: "feature"',
      "milestone: none",
      "goal:",
      '  statement: "Held concurrency fixture over production composition."',
      "  docs: none",
      "  scope:",
      "    in:",
      '      - "One held concurrency fixture."',
      "    interfaces: []",
      "  nonGoals: []",
      "criteria:",
      '  - { id: "AC-01", type: "property", statement: "The fixture parses." }',
      "facts: []",
      "decisions:",
      "  taken: []",
      "  openQuestions: []",
      "proofs:",
      "  obligations: []",
      "  tests: []",
      "work:",
      "  phases:",
      '    - id: "PH-01"',
      '      title: "Fixture phase"',
      '      goal: "One fixture phase."',
      '      criteria: ["AC-01"]',
      "      paths:",
      '        - "tests/fixtures/contract/valid/minimal.yaml"',
      "      steps:",
      '        - id: "PH-01-S01"',
      '          action: "Assert the fixture parses."',
      '          verify: [{ gate: "bun test" }]',
      '      verify: [{ gate: "bun test" }]',
      "      dependsOn: []",
      "      handover:",
      "        required: false",
      "        nextInputs: []",
      "flags:",
      "  active: []",
      "  removed: []",
      "  risks: []",
      "notes:",
      '  - { name: "reader", readBy: ["coder"], text: "Held concurrency fixture note." }',
      "",
    ].join("\n"),
    "utf8",
  );
};

const heldConcurrencyReply = (
  harness: VerifyGatesProductionHarness,
  headSha: string,
): ((url: string) => { readonly status: number; readonly body: unknown }) => {
  const fallback = harness.defaultReply;
  return (url) => {
    if (url.includes("/actions/runs")) {
      return { status: 200, body: { total_count: 0, workflow_runs: [] } };
    }
    if (url.includes("/check-runs")) {
      return {
        status: 200,
        body: {
          check_runs: [
            { id: 7101, name: "CI / test", status: "completed", conclusion: "failure" },
            { id: 7102, name: VG_PROD_JOBS[1], status: "completed", conclusion: "success" },
          ],
        },
      };
    }
    if (url.includes("/commits/") && !url.includes("/check-runs")) {
      return { status: 200, body: { sha: "b".repeat(40) } };
    }
    if (url.includes("/git/ref") || url.includes("/branches/")) {
      return {
        status: 200,
        body: { ref: "refs/heads/main-tools", object: { sha: "b".repeat(40) } },
      };
    }
    return fallback(url);
  };
};

describe("GH-568 TC-14 concurrent held-landing evaluations and wake appends serialize", () => {
  test("two concurrent evaluations at the zero budget yield one held record and one wake question", async () => {
    const harness = createVerifyGatesProductionHarness({
      label: "gh568-tc14-held-wake",
      configYaml: "merge:\n  held-landing-budget: 0\n",
    });
    try {
      const t0 = Date.parse("2026-12-16T10:00:00.000Z");
      writeHeldFixtureContract(harness);
      seedPrTransitions(harness, t0);
      harness.setReply(heldConcurrencyReply(harness, harness.headSha));
      harness.setClock(() => new Date(t0 + 1_800_000).toISOString());
      const [first, second] = await Promise.all([
        harness.run(["verify", "gates", VG_PROD_REF, "--json"]),
        harness.run(["verify", "gates", VG_PROD_REF, "--json"]),
      ]);
      expect(first.exitCode).toBeDefined();
      expect(second.exitCode).toBeDefined();

      const heldRead = readAllMergeHeldLandings(harness.store);
      expect(heldRead.ok).toBe(true);
      if (!heldRead.ok) return;
      const episode = heldRead.records.filter(
        (record) => record.changeRef === VG_PROD_REF && record.headSha === harness.headSha,
      );
      expect(episode).toHaveLength(1);
      expect(episode[0]?.status).toBe("held");
      expect(episode[0]?.wake).toEqual({
        questionId: `q-held-${VG_PROD_REF}-${harness.headSha.slice(0, 12)}`,
        wokenAt: new Date(t0 + 1_800_000).toISOString(),
      });

      const questions = harness.store.readRecords("blockers.questions:");
      expect(questions.ok).toBe(true);
      if (!questions.ok) return;
      const wakeQuestions = questions.value.records.filter((record) => {
        const payload = record.payload as Record<string, unknown>;
        return payload.id === `q-held-${VG_PROD_REF}-${harness.headSha.slice(0, 12)}`;
      });
      expect(wakeQuestions).toHaveLength(1);
      const payload = wakeQuestions[0]?.payload as Record<string, unknown>;
      expect(payload.type).toBe("decision-needed");
      expect(payload.audience).toBe("owner");

      // No torn or partial store read for either family.
      expect(harness.store.readRecords("merge.held-landing:").ok).toBe(true);
      expect(harness.store.readRecords("blockers.").ok).toBe(true);
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

// ---------------------------------------------------------------------------
// GH-565 AC-12 — concurrent landing passes for one change and head serialize
// to one decision record, one wake question and at most one landing call.
// ---------------------------------------------------------------------------

import { evaluateMergeLanding } from "../../packages/core/src/app/merge-landing-decision";

describe("GH-565 AC-12 concurrent landing passes serialize per change", () => {
  const HEAD = "e".repeat(40);
  const NOW = "2026-12-20T13:00:00.000Z";
  const GATE_SET = {
    schemaVersion: "delivery.merge.gates.v1",
    ids: [
      "lifecycle-finalization",
      "ci-green",
      "push-parity",
      "owner-gate",
      "squash-preflight",
      "tracker-freshness",
    ],
  };
  const basePorts = (
    records: Record<string, unknown>[],
    action: (input: Record<string, unknown>) => Record<string, unknown>,
  ) => {
    let actionCalls = 0;
    const performAction = async (input: Record<string, unknown>) => {
      actionCalls += 1;
      await new Promise((resolve) => setTimeout(resolve, 10));
      return action(input);
    };
    return {
      actionCalls: () => actionCalls,
      ports: {
        readWorkflowState: () => "pr",
        readConfig: () => ({ ok: true as const, engineOwned: true, gateSet: GATE_SET }),
        readHead: () => ({ ok: true as const, headSha: HEAD }),
        readVerdict: () => ({
          ok: true as const,
          ready: true,
          result: "verified",
          verifiedAt: NOW,
          headSha: HEAD,
          gateSet: GATE_SET,
        }),
        readCi: () => ({ ok: true as const, green: true }),
        readFindings: () => ({ ok: true as const, findings: [] }),
        readOwnerGates: () => ({
          ok: true,
          openItemsOwnerGate: false,
          activeFlags: [],
          signedFlags: [],
          touchesMap: false,
          trackerLabels: [],
        }),
        readLandingDecisions: () => ({ ok: true as const, records: records as never }),
        appendLandingDecision: (record: unknown) => {
          records.push(record as Record<string, unknown>);
          return { ok: true as const };
        },
        performAction,
      },
    };
  };

  test("two concurrent ready passes yield one decision, one landing action and one transaction reference", async () => {
    const records: Record<string, unknown>[] = [];
    const { ports, actionCalls } = basePorts(records, () => ({
      applied: true,
      engineOwned: true,
      landing: { transactionKey: "merge.transaction:GH-565", squashSha: "f".repeat(40) },
    }));
    const [first, second] = await Promise.all([
      evaluateMergeLanding(
        { changeRef: "GH-565", nowMs: Date.parse(NOW), nowIso: NOW },
        ports as never,
      ),
      evaluateMergeLanding(
        { changeRef: "GH-565", nowMs: Date.parse(NOW), nowIso: NOW },
        ports as never,
      ),
    ]);
    expect(first.outcome).toBe("recorded");
    expect(second.outcome).toBe("unchanged");
    expect(actionCalls()).toBe(1);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      class: "ready",
      action: "land",
      applied: true,
      engineOwned: true,
    });
  }, 30_000);

  test("two concurrent gate passes yield one decision and one wake action", async () => {
    const records: Record<string, unknown>[] = [];
    const wake = {
      questionId: `q-landing-GH-565-${HEAD.slice(0, 12)}`,
      wokenAt: NOW,
      brief: "GH-565 gate open",
      verification: `head=${HEAD.slice(0, 12)} owner-gate=open-items`,
    };
    const { ports, actionCalls } = basePorts(records, () => ({
      applied: false,
      engineOwned: true,
      wake,
    }));
    ports.readOwnerGates = () => ({
      ok: true,
      openItemsOwnerGate: true,
      activeFlags: [],
      signedFlags: [],
      touchesMap: false,
      trackerLabels: [],
    });
    const [first, second] = await Promise.all([
      evaluateMergeLanding(
        { changeRef: "GH-565", nowMs: Date.parse(NOW), nowIso: NOW },
        ports as never,
      ),
      evaluateMergeLanding(
        { changeRef: "GH-565", nowMs: Date.parse(NOW), nowIso: NOW },
        ports as never,
      ),
    ]);
    expect(first.outcome).toBe("recorded");
    expect(second.outcome).toBe("unchanged");
    expect(actionCalls()).toBe(1);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ class: "gate", action: "wake", wake });
    expect(records[0]).not.toHaveProperty("landing");
  }, 30_000);
});

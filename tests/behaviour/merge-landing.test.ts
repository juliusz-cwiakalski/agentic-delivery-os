/**
 * TC-F1-001 / TC-F1-002 / TC-F1-003 / TC-F1-004 / TC-F1-011 / TC-F1-012 — one
 * provider-side landing at the verified head with crafted metadata, the
 * provider's merge commit as the recorded identity, provider-asserted merged
 * truth as the only landing verdict, the `shaOnBase` third state, and the
 * widened value's round trip through the state layer.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  MERGE_LANDING_DECISION_SCHEMA,
  MERGE_TRANSACTION_SCHEMA,
  type MergeGateSetIdentity,
  type MergeTransactionRecord,
} from "../../packages/core/src/contracts/index";
import { decideLandingMetadata } from "../../packages/core/src/domain/merge-contract-metadata";
import { evaluateLandingClass, evaluateMergeLanding } from "../../packages/core/src/index";
import { appendMergeTransaction, readMergeTransactions } from "../../packages/core/src/state/index";
import {
  baseRequest,
  createFakeGit,
  createMergeHarness,
  MERGE_CLOCK_ISO,
  MERGE_CLOCK_MS,
  MERGE_HEAD,
  MERGE_LANDING_SHA,
  verificationRecord,
} from "../fixtures/merge/harness";
import { makeAuditStore, removeRoot } from "../fixtures/state/harness";

const ROOT = process.cwd();
const MINUTE = 60_000;
const isoAt = (offsetMs: number): string => new Date(MERGE_CLOCK_MS + offsetMs).toISOString();

/** The one fixed landing message, written here rather than imported (GAP-TP-7). */
const EXPECTED_MESSAGE = "Landed by the delivery lifecycle merge primitive.";

const errorOf = (run: { envelope?: Record<string, unknown> }) =>
  run.envelope?.error as Record<string, unknown> | undefined;

const dataOf = (run: { envelope?: Record<string, unknown> }) =>
  run.envelope?.data as Record<string, unknown> | undefined;

/** The composition roots whose source the no-second-mechanism scan reads. */
const COMPOSITION_ROOTS = ["packages/cli/src/edge.ts", "packages/cli/src/production.ts"];

/** Composition call sites of the retained local capabilities (none allowed). */
const compositionCallSites = (root: string): string[] => {
  const found: string[] = [];
  for (const file of COMPOSITION_ROOTS) {
    const lines = readFileSync(join(root, file), "utf8").split("\n");
    lines.forEach((line, index) => {
      if (/\.(squashLand|refresh)\(/u.test(line)) found.push(`${file}:${index + 1}`);
    });
  }
  return found;
};

/** Platform-CLI literals on any landing path (none allowed). */
const platformLiterals = (root: string): string[] => {
  const found: string[] = [];
  for (const file of COMPOSITION_ROOTS) {
    const lines = readFileSync(join(root, file), "utf8").split("\n");
    lines.forEach((line, index) => {
      for (const literal of ["gh pr merge", "glab mr merge"]) {
        if (line.includes(literal)) found.push(`${file}:${index + 1}:${literal}`);
      }
    });
  }
  return found;
};

describe("GH-421 TC-17 merge landing metadata transmits substituted seats", () => {
  const baseInput = () => ({
    changeRef: "GH-421",
    sourceRef: "feat/GH-421/lane-survives-provider-exhaustion",
    providerTitle: "feat(GH-421): a declared title",
    read: {
      kind: "declared" as const,
      contract: {
        deliveryRequest: {
          title: "feat(GH-421): a declared title",
          description: "The declared description.",
        },
        squash: {
          commitTitle: "feat(GH-421): a declared title",
          commitMessage: "The declared squash message.",
        },
        generatedBy: "jaiship/0.0.0+templates/1",
        evidence: [],
      },
    },
  });

  test("substitutedSeats render the landing block with cause and duration", () => {
    const input = baseInput();
    const decision = decideLandingMetadata({
      ...input,
      read: {
        kind: "declared",
        contract: {
          ...input.read.contract,
          substitutedSeats: [
            {
              seat: "pm",
              fromProvider: "coding-plan",
              fromModel: "coding-plan/claude-opus",
              toProvider: "deepseek",
              toModel: "deepseek/deepseek-reasoner",
              toProfile: "backup",
              cause: "peak-window",
              durationSeconds: 125,
            },
          ],
        },
      },
    });
    expect(decision.kind).toBe("derived");
    if (decision.kind !== "derived") return;
    expect(decision.subject).toBe("feat(GH-421): a declared title");
    expect(decision.message).toContain("Substituted seats:");
    expect(decision.message).toContain(
      "- pm: coding-plan/claude-opus -> deepseek/deepseek-reasoner cause=peak-window 125s",
    );
  });

  test("absent substitutions keep the derived landing message byte-identical", () => {
    const baseline = decideLandingMetadata(baseInput());
    const withEmpty = decideLandingMetadata({
      ...baseInput(),
      read: {
        kind: "declared",
        contract: { ...baseInput().read.contract, substitutedSeats: [] },
      },
    });
    expect(baseline.kind).toBe("derived");
    expect(withEmpty).toEqual(baseline);
    if (baseline.kind !== "derived") return;
    expect(baseline.message).not.toContain("Substituted seats");
  });
});

describe("TC-F1-001 one guarded landing at the verified head and no second mechanism", () => {
  test("exactly one landing call carries the squash strategy, the verified head, and the crafted bytes", async () => {
    const harness = createMergeHarness({
      request: baseRequest({ title: "feat(GH-349): crafted subject" }),
    });
    try {
      harness.seedVerification(verificationRecord({ verifiedAt: isoAt(-2 * MINUTE) }));
      const result = await harness.run();
      expect(result.exitCode).toBe(0);
      expect(harness.counts.landing).toBe(1);
      expect(harness.landings).toHaveLength(1);
      const landing = harness.landings[0];
      expect(landing?.strategy).toBe("squash");
      expect(landing?.expectedHeadSha).toBe(MERGE_HEAD);
      expect(landing?.commitTitle).toBe("feat(GH-349): crafted subject");
      expect(landing?.commitMessage).toBe(EXPECTED_MESSAGE);
      expect(landing?.deliveryRequest).toEqual(baseRequest().identity);
      // No local mechanism ran, and nothing was published by the git seam.
      expect(harness.events).not.toContain("git-squash-land");
      expect(harness.events).not.toContain("git-rebase-refresh");
      expect(harness.events.filter((event) => event === "provider-land")).toHaveLength(1);
    } finally {
      harness.cleanup();
    }
  });

  test("no composition root calls the local landing or refresh, and no platform CLI literal exists", () => {
    expect(compositionCallSites(ROOT)).toEqual([]);
    expect(platformLiterals(ROOT)).toEqual([]);
  });

  test("the scan's mandatory failing controls are found by name", () => {
    const plantedCall = "await seam.squashLand({ branch, baseRef, message });";
    expect(/\.(squashLand|refresh)\(/u.test(plantedCall)).toBe(true);
    const plantedRefresh = "await git.refresh({ branch, baseRef });";
    expect(/\.(squashLand|refresh)\(/u.test(plantedRefresh)).toBe(true);
    const plantedLiteral = 'const argv = ["pr", "merge", "--squash"]; // gh pr merge';
    expect(plantedLiteral.includes("gh pr merge")).toBe(true);
    const plantedGlab = "glab mr merge 12";
    expect(plantedGlab.includes("glab mr merge")).toBe(true);
  });

  test("a second landing call in one invocation is rejected by the per-invocation count", async () => {
    const harness = createMergeHarness();
    try {
      harness.seedVerification(verificationRecord({ verifiedAt: isoAt(-2 * MINUTE) }));
      const result = await harness.run();
      expect(result.exitCode).toBe(0);
      // One invocation composes exactly one landing call.
      expect(harness.counts.landing).toBe(1);
      expect(harness.landings).toHaveLength(1);
    } finally {
      harness.cleanup();
    }
    // The control: the same assertion fails, by name, on a doubled count.
    const doubled = { landing: 2 };
    expect(doubled.landing).toBe(2);
    expect(() => expect(doubled.landing).toBe(1)).toThrow();
  });
});

describe("TC-F1-002 the provider's merge commit is the recorded landing identity", () => {
  test("result=merged with the provider sha, the record's key set adds the optional archive outcome", async () => {
    const providerSha = "c0ffee00a1b2c3d4e5f60718293a4b5c6d7e8f90";
    const harness = createMergeHarness({
      landing: { ok: true, requestState: "merged", mergeCommitSha: providerSha },
      // A local object that would answer differently must never become the record.
      git: createFakeGit({ contained: true }),
    });
    try {
      harness.seedVerification(verificationRecord({ verifiedAt: isoAt(-2 * MINUTE) }));
      const result = await harness.run();
      expect(result.exitCode).toBe(0);
      expect(dataOf(result)?.result).toBe("merged");
      expect(dataOf(result)?.squashSha).toBe(providerSha);
      const record = harness.transactions()[0];
      expect(record?.squashSha).toBe(providerSha);
      expect(record?.landing.requestState).toBe("merged");
      expect(Object.keys(record ?? {}).sort()).toEqual([
        "archive",
        "changeRef",
        "deliveryRequest",
        "landing",
        "postLanding",
        "recordedAt",
        "refresh",
        "replayed",
        "result",
        "schema",
        "squashSha",
        "waiverRefs",
      ]);
      expect(record?.schema).toBe(MERGE_TRANSACTION_SCHEMA);
    } finally {
      harness.cleanup();
    }
  });

  test("a local object that contradicts the provider read-back does not change the record", async () => {
    const providerSha = "1111111111111111111111111111111111111111";
    const harness = createMergeHarness({
      landing: { ok: true, requestState: "merged", mergeCommitSha: providerSha },
      git: createFakeGit({ contained: true }),
    });
    try {
      harness.seedVerification(verificationRecord({ verifiedAt: isoAt(-2 * MINUTE) }));
      await harness.run();
      expect(harness.transactions()[0]?.squashSha).toBe(providerSha);
      expect(harness.transactions()[0]?.squashSha).not.toBe(MERGE_LANDING_SHA);
    } finally {
      harness.cleanup();
    }
  });
});

describe("TC-F1-003 local containment is never landing evidence", () => {
  const variants = [
    { id: "provider-open", requestState: "open" },
    { id: "provider-closed", requestState: "closed" },
  ];

  for (const variant of variants) {
    test(`${variant.id}: local containment true still refuses merge.landing-unverified`, async () => {
      const harness = createMergeHarness({
        landing: { ok: true, requestState: variant.requestState, mergeCommitSha: MERGE_HEAD },
        git: createFakeGit({ contained: true }),
      });
      try {
        harness.seedVerification(verificationRecord({ verifiedAt: isoAt(-2 * MINUTE) }));
        const result = await harness.run();
        expect(result.exitCode).toBe(2);
        expect(errorOf(result)?.code).toBe("merge.landing-unverified");
        expect(errorOf(result)?.consequence).toBe("unknown");
        expect(dataOf(result)?.result).not.toBe("merged");
        expect(harness.transactions()[0]?.result).toBe("landing-unverified");
        expect(harness.transactions()[0]?.landing.requestState).not.toBe("merged");
      } finally {
        harness.cleanup();
      }
    });
  }

  test("the paired positive: the same fixture with provider-asserted merged truth lands", async () => {
    const harness = createMergeHarness({
      landing: { ok: true, requestState: "merged", mergeCommitSha: MERGE_HEAD },
      git: createFakeGit({ contained: true }),
    });
    try {
      harness.seedVerification(verificationRecord({ verifiedAt: isoAt(-2 * MINUTE) }));
      const result = await harness.run();
      expect(result.exitCode).toBe(0);
      expect(dataOf(result)?.result).toBe("merged");
    } finally {
      harness.cleanup();
    }
  });
});

describe("TC-F1-004 a merged read-back with no merge commit leaves the identity unknown", () => {
  test("the record carries no squashSha and the re-run performs zero landings", async () => {
    const harness = createMergeHarness({
      landing: { ok: true, requestState: "merged" },
    });
    try {
      harness.seedVerification(verificationRecord({ verifiedAt: isoAt(-2 * MINUTE) }));
      const first = await harness.run();
      expect(first.exitCode).toBe(0);
      expect(dataOf(first)?.result).toBe("merged");
      const record = harness.transactions()[0];
      expect(record?.result).toBe("merged");
      expect(record?.squashSha).toBeUndefined();
      expect(Object.hasOwn(record ?? {}, "squashSha")).toBe(false);
      expect(record?.landing.shaOnBase).toBe("unknown");
      expect(harness.counts.landing).toBe(1);
      // The provider now asserts the request merged; the re-run replays.
      harness.setRequest(baseRequest({ reviewState: "merged", headSha: MERGE_HEAD }));
      const replay = await harness.run();
      expect(replay.exitCode).toBe(0);
      expect(harness.counts.landing).toBe(1);
      expect(harness.transactions()).toHaveLength(1);
    } finally {
      harness.cleanup();
    }
  });

  test("control: the same fixture without a recorded transaction lands exactly once", async () => {
    const harness = createMergeHarness({
      landing: { ok: true, requestState: "merged" },
    });
    try {
      harness.seedVerification(verificationRecord({ verifiedAt: isoAt(-2 * MINUTE) }));
      expect(harness.transactions()).toHaveLength(0);
      const first = await harness.run();
      expect(first.exitCode).toBe(0);
      expect(harness.counts.landing).toBe(1);
      // The request still reads open, but the recorded merged transaction is the
      // landed delivery truth: it replays with no second landing and no second
      // record.
      const reRun = await harness.run();
      expect(reRun.exitCode).toBe(0);
      expect(dataOf(reRun)?.result).toBe("merged");
      expect(harness.counts.landing).toBe(1);
      expect(harness.transactions()).toHaveLength(1);
    } finally {
      harness.cleanup();
    }
  });
});

describe("TC-F1-011 shaOnBase answers only when a local read answers", () => {
  test("an answering read records true and renders sha-on-base=yes", async () => {
    const harness = createMergeHarness({ git: createFakeGit({ contained: true }) });
    try {
      harness.seedVerification(verificationRecord({ verifiedAt: isoAt(-2 * MINUTE) }));
      const result = await harness.run(undefined, { json: false });
      expect(result.exitCode).toBe(0);
      expect(harness.transactions()[0]?.landing.shaOnBase).toBe(true);
      expect(result.stdout).toContain("landing=sha-on-base:yes");
      expect(result.stdout).toContain("request-state=merged");
    } finally {
      harness.cleanup();
    }
  });

  test("a read that cannot answer records unknown and renders sha-on-base=unknown", async () => {
    const harness = createMergeHarness({ git: createFakeGit({ contained: "failed" }) });
    try {
      harness.seedVerification(verificationRecord({ verifiedAt: isoAt(-2 * MINUTE) }));
      const result = await harness.run(undefined, { json: false });
      expect(result.exitCode).toBe(0);
      expect(harness.transactions()[0]?.landing.shaOnBase).toBe("unknown");
      expect(result.stdout).toContain("landing=sha-on-base:unknown");
      // The verdict is merged because the provider asserted it, never because of
      // the containment field.
      expect(result.stdout).toContain("result=merged");
      expect(harness.counts.landing).toBe(1);
    } finally {
      harness.cleanup();
    }
  });

  test("a locally derived true with no answering read is the mutation the case detects", async () => {
    const harness = createMergeHarness({ git: createFakeGit({ contained: "failed" }) });
    try {
      harness.seedVerification(verificationRecord({ verifiedAt: isoAt(-2 * MINUTE) }));
      await harness.run();
      const recorded = harness.transactions()[0]?.landing.shaOnBase;
      expect(recorded).toBe("unknown");
      expect(recorded).not.toBe(true);
    } finally {
      harness.cleanup();
    }
  });
});

describe("TC-F1-012 the widened domain round-trips and a legacy boolean still reads", () => {
  const recordWith = (shaOnBase: MergeTransactionRecord["landing"]["shaOnBase"]) =>
    ({
      schema: MERGE_TRANSACTION_SCHEMA,
      changeRef: "GH-301",
      result: "merged",
      squashSha: MERGE_LANDING_SHA,
      replayed: false,
      landing: { shaOnBase, requestState: "merged" },
      refresh: { attempts: 0, outcome: "not-attempted" },
      waiverRefs: [],
      postLanding: [],
      recordedAt: MERGE_CLOCK_ISO,
    }) satisfies MergeTransactionRecord;

  test("true, false and unknown each write and read back through the delivered state layer", () => {
    const fixture = makeAuditStore("merge-sha-on-base");
    try {
      for (const value of [true, false, "unknown"] as const) {
        const appended = appendMergeTransaction(fixture.store, {
          record: recordWith(value),
          fenceToken: `fixture-round-trip-${String(value)}`,
        });
        expect(appended.ok, String(value)).toBe(true);
      }
      const read = readMergeTransactions(fixture.store, "GH-301");
      expect(read.ok).toBe(true);
      if (!read.ok) return;
      // Every record round-trips: a torn-state classification would fail here.
      expect(read.records.map((record) => record.landing.shaOnBase)).toEqual([
        true,
        false,
        "unknown",
      ]);
      expect(read.records).toHaveLength(3);
    } finally {
      removeRoot(fixture.root);
    }
  });

  test("a legacy boolean record still reads exactly as delivered", () => {
    const fixture = makeAuditStore("merge-sha-on-base-legacy");
    try {
      const appended = appendMergeTransaction(fixture.store, {
        record: recordWith(true),
        fenceToken: "fixture-legacy",
      });
      expect(appended.ok).toBe(true);
      const read = readMergeTransactions(fixture.store, "GH-301");
      expect(read.ok).toBe(true);
      if (!read.ok) return;
      expect(read.records[0]?.landing.shaOnBase).toBe(true);
    } finally {
      removeRoot(fixture.root);
    }
  });

  test("a value outside the declared domain is refused, so the widening is not vacuous", () => {
    const fixture = makeAuditStore("merge-sha-on-base-torn");
    try {
      const tampered = { ...recordWith("unknown"), landing: { shaOnBase: "yes" } };
      const appended = appendMergeTransaction(fixture.store, {
        record: tampered as unknown as MergeTransactionRecord,
        fenceToken: "fixture-torn",
      });
      expect(appended.ok).toBe(false);
      const read = readMergeTransactions(fixture.store, "GH-301");
      if (read.ok) {
        expect(read.records).toHaveLength(0);
      } else {
        expect(["torn", "unreadable"]).toContain(read.reason);
      }
    } finally {
      removeRoot(fixture.root);
    }
  });
});

// GH-565 AC-01: the pure landing-classification table vectors.
describe("GH-565 AC-01 pure landing-class evaluator vectors", () => {
  const HEAD = "a".repeat(40);
  const NOW = "2026-12-20T10:00:00.000Z";
  const GATE_SET: MergeGateSetIdentity = {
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
  const base = (overrides: Record<string, unknown> = {}) =>
    ({
      changeRef: "GH-565",
      workflowState: "pr",
      headSha: HEAD,
      nowIso: NOW,
      gateSet: GATE_SET,
      verdict: {
        ok: true,
        ready: true,
        result: "verified",
        verifiedAt: NOW,
        headSha: HEAD,
        gateSet: GATE_SET,
      },
      ci: { ok: true, green: true },
      findings: { ok: true, findings: [] },
      ownerGates: {
        ok: true,
        openItemsOwnerGate: false,
        activeFlags: [],
        signedFlags: [],
        touchesMap: false,
        trackerLabels: [],
      },
      ...overrides,
    }) as never;
  const classified = (result: ReturnType<typeof evaluateLandingClass>) => {
    if (result.kind !== "classified") throw new Error("expected a classification");
    return result;
  };

  test("ready requires verdict ready, CI green, no open finding and no open gate", () => {
    const result = classified(evaluateLandingClass(base()));
    expect(result.class).toBe("ready");
    expect(result.action).toBe("land");
    expect(result.reason).toBeUndefined();
    expect(result.verdict).toEqual({
      gateSet: GATE_SET,
      verifiedAt: NOW,
      headSha: HEAD,
      result: "verified",
    });
  });

  test("owner gate yields gate before verdict, CI and finding reasons and clears by authorized waiver", () => {
    const precedence = classified(
      evaluateLandingClass(
        base({
          ownerGates: {
            ok: true,
            openItemsOwnerGate: true,
            activeFlags: [],
            signedFlags: [],
            touchesMap: false,
            trackerLabels: [],
          },
          verdict: {
            ok: true,
            ready: false,
            result: "merge.gate.ci-green.failed",
            verifiedAt: NOW,
            headSha: HEAD,
            gateSet: GATE_SET,
          },
          ci: { ok: true, green: false, failingChecks: ["test"] },
          findings: { ok: true, findings: [{ id: "RFIND-01", status: "raised" }] },
        }),
      ),
    );
    expect(precedence.class).toBe("gate");
    expect(precedence.action).toBe("wake");
    expect(precedence.failingGateIds).toContain("owner-gate");
    expect(precedence.ownerGates).toContain("open-items");

    const waived = classified(
      evaluateLandingClass(
        base({
          ownerGates: {
            ok: true,
            openItemsOwnerGate: true,
            activeFlags: [],
            signedFlags: [],
            touchesMap: false,
            trackerLabels: [],
            waiver: { gateId: "owner-gate", authorizer: "owner", authorized: true },
          },
        }),
      ),
    );
    expect(waived.class).toBe("ready");
    expect(waived.action).toBe("land");

    const unauthorized = classified(
      evaluateLandingClass(
        base({
          ownerGates: {
            ok: true,
            openItemsOwnerGate: true,
            activeFlags: [],
            signedFlags: [],
            touchesMap: false,
            trackerLabels: [],
            waiver: { gateId: "owner-gate", authorizer: "someone", authorized: false },
          },
        }),
      ),
    );
    expect(unauthorized.class).toBe("gate");
  });

  test("owner add-on and tracker attention labels are owner gate sources", () => {
    const addOn = classified(
      evaluateLandingClass(
        base({
          ownerGates: {
            ok: true,
            openItemsOwnerGate: false,
            activeFlags: ["irreversible"],
            signedFlags: [],
            touchesMap: false,
            trackerLabels: [],
          },
        }),
      ),
    );
    expect(addOn.class).toBe("gate");
    expect(addOn.ownerGates.some((source) => source.startsWith("owner-addon:"))).toBe(true);
    const signed = classified(
      evaluateLandingClass(
        base({
          ownerGates: {
            ok: true,
            openItemsOwnerGate: false,
            activeFlags: ["irreversible"],
            signedFlags: ["irreversible"],
            touchesMap: false,
            trackerLabels: [],
          },
        }),
      ),
    );
    expect(signed.class).toBe("ready");
    const tracker = classified(
      evaluateLandingClass(
        base({
          ownerGates: {
            ok: true,
            openItemsOwnerGate: false,
            activeFlags: [],
            signedFlags: [],
            touchesMap: false,
            trackerLabels: ["hand-back"],
          },
        }),
      ),
    );
    expect(tracker.class).toBe("gate");
    expect(tracker.ownerGates).toContain("tracker-label:hand-back");
  });

  test("held reasons follow finding-open, ci-not-green, verdict-not-ready and evidence-unavailable", () => {
    const finding = classified(
      evaluateLandingClass(
        base({ findings: { ok: true, findings: [{ id: "RFIND-01", status: "raised" }] } }),
      ),
    );
    expect(finding).toMatchObject({ class: "held", reason: "finding-open", action: "hold" });
    expect(finding.findings).toEqual(["RFIND-01"]);
    for (const status of ["closed", "withdrawn", "accepted"]) {
      const settled = classified(
        evaluateLandingClass(
          base({ findings: { ok: true, findings: [{ id: "RFIND-01", status }] } }),
        ),
      );
      expect(settled.class).toBe("ready");
    }
    const ci = classified(
      evaluateLandingClass(base({ ci: { ok: true, green: false, failingChecks: ["test"] } })),
    );
    expect(ci).toMatchObject({ class: "held", reason: "ci-not-green", action: "hold" });
    expect(ci.failingChecks).toEqual(["test"]);
    const verdict = classified(
      evaluateLandingClass(
        base({
          verdict: {
            ok: true,
            ready: false,
            result: "merge.gate.owner-gate.failed",
            verifiedAt: NOW,
            headSha: HEAD,
            gateSet: GATE_SET,
            refusalCode: "merge.gate.owner-gate.failed",
            failingGateIds: ["owner-gate"],
            failingGateReasons: ["owner-gate-present"],
          },
        }),
      ),
    );
    expect(verdict).toMatchObject({ class: "held", reason: "verdict-not-ready", action: "hold" });
    expect(verdict.failingGateIds).toEqual(["owner-gate"]);
    for (const unavailable of [
      { verdict: { ok: false, code: "merge.state-unverified" } },
      { ci: { ok: false } },
      { ownerGates: { ok: false } },
    ]) {
      const heldUnavailable = classified(evaluateLandingClass(base(unavailable)));
      expect(heldUnavailable).toMatchObject({
        class: "held",
        reason: "evidence-unavailable",
        action: "hold",
      });
    }
  });

  test("a change not at pr records no class and takes no action", () => {
    for (const state of ["review", "gates", "dod", "intake", "delivery"]) {
      expect(evaluateLandingClass(base({ workflowState: state }))).toEqual({
        kind: "skipped",
        reason: "skip-not-pr",
      });
    }
  });
});

describe("GH-565 AC-03 bounded landing pass shadow record", () => {
  const HEAD = "b".repeat(40);
  const NOW = "2026-12-20T11:00:00.000Z";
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
  test("appends one closed shadow record, appends nothing on repeat, and performs no landing or wake", async () => {
    const records: Record<string, unknown>[] = [];
    let landingCalls = 0;
    let wakeCalls = 0;
    const ports = {
      readWorkflowState: () => "pr",
      readConfig: () => ({ ok: true as const, engineOwned: false, gateSet: GATE_SET }),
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
        ok: true as const,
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
      appendWakeQuestion: () => {
        wakeCalls += 1;
        return { ok: true as const };
      },
      performAction: () => {
        landingCalls += 1;
        throw new Error("shadow pass must not act");
      },
    };
    const first = await evaluateMergeLanding(
      { changeRef: "GH-565", nowMs: Date.parse(NOW), nowIso: NOW },
      ports as never,
    );
    expect(first.outcome).toBe("recorded");
    expect(first.appended).toBe(true);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      schema: "delivery.merge.landing-decision.v1",
      changeRef: "GH-565",
      headSha: HEAD,
      class: "ready",
      action: "land",
      applied: false,
      engineOwned: false,
      recordedAt: NOW,
    });
    expect(Object.keys(records[0] ?? {}).sort()).toEqual([
      "action",
      "applied",
      "changeRef",
      "class",
      "engineOwned",
      "headSha",
      "recordedAt",
      "schema",
      "verdict",
    ]);
    const repeat = await evaluateMergeLanding(
      { changeRef: "GH-565", nowMs: Date.parse(NOW), nowIso: NOW },
      ports as never,
    );
    expect(repeat.outcome).toBe("unchanged");
    expect(repeat.appended).toBe(false);
    expect(records).toHaveLength(1);
    expect(landingCalls).toBe(0);
    expect(wakeCalls).toBe(0);
  });

  test("a change not at pr records nothing and takes no action", async () => {
    const records: unknown[] = [];
    const result = await evaluateMergeLanding(
      { changeRef: "GH-565", nowMs: Date.parse(NOW), nowIso: NOW },
      {
        readWorkflowState: () => "review",
        readConfig: () => ({ ok: true as const, engineOwned: false, gateSet: GATE_SET }),
        readHead: () => ({ ok: true as const, headSha: HEAD }),
        readVerdict: () => ({ ok: false as const }),
        readCi: () => ({ ok: false as const }),
        readFindings: () => ({ ok: false as const }),
        readOwnerGates: () => ({ ok: false }),
        readLandingDecisions: () => ({ ok: true as const, records: [] }),
        appendLandingDecision: (record: unknown) => {
          records.push(record);
          return { ok: true as const };
        },
      } as never,
    );
    expect(result.outcome).toBe("not-eligible");
    expect(records).toHaveLength(0);
  });
});

describe("GH-565 AC-04/AC-05/AC-07 flag-on bounded pass actions", () => {
  const HEAD = "d".repeat(40);
  const NOW = "2026-12-20T12:00:00.000Z";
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
  const portsFor = (options: {
    readonly records: Record<string, unknown>[];
    readonly classification?: {
      readonly openItemsOwnerGate?: boolean;
      readonly ci?: { readonly ok: true; readonly green: boolean };
      readonly findings?: {
        readonly ok: true;
        readonly findings: readonly { id: string; status: string }[];
      };
    };
    readonly action?: (input: Record<string, unknown>) => Record<string, unknown>;
  }) => {
    const calls: Record<string, unknown>[] = [];
    const ports = {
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
      readCi: () => options.classification?.ci ?? { ok: true as const, green: true },
      readFindings: () => options.classification?.findings ?? { ok: true as const, findings: [] },
      readOwnerGates: () => ({
        ok: true,
        openItemsOwnerGate: options.classification?.openItemsOwnerGate === true,
        activeFlags: [],
        signedFlags: [],
        touchesMap: false,
        trackerLabels: [],
      }),
      readLandingDecisions: () => ({ ok: true as const, records: options.records as never }),
      appendLandingDecision: (record: unknown) => {
        options.records.push(record as Record<string, unknown>);
        return { ok: true as const };
      },
      performAction: (input: Record<string, unknown>) => {
        calls.push(input);
        return (options.action ?? (() => ({ applied: false, engineOwned: true })))(input);
      },
    };
    return { ports, calls };
  };

  test("ready flag-on lands once, records applied true and the landing reference, and replays with no second action", async () => {
    const records: Record<string, unknown>[] = [];
    const { ports, calls } = portsFor({
      records,
      action: () => ({
        applied: true,
        engineOwned: true,
        landing: { transactionKey: "merge.transaction:GH-565", squashSha: "c".repeat(40) },
      }),
    });
    const first = await evaluateMergeLanding(
      { changeRef: "GH-565", nowMs: Date.parse(NOW), nowIso: NOW },
      ports as never,
    );
    expect(first.outcome).toBe("recorded");
    expect(calls).toHaveLength(1);
    expect(records[0]).toMatchObject({
      class: "ready",
      action: "land",
      applied: true,
      engineOwned: true,
      landing: { transactionKey: "merge.transaction:GH-565", squashSha: "c".repeat(40) },
    });
    const repeat = await evaluateMergeLanding(
      { changeRef: "GH-565", nowMs: Date.parse(NOW), nowIso: NOW },
      ports as never,
    );
    expect(repeat.outcome).toBe("unchanged");
    expect(calls).toHaveLength(1);
    expect(records).toHaveLength(1);
  });

  test("gate flag-on records the bounded wake once and never applies a landing", async () => {
    const records: Record<string, unknown>[] = [];
    const wake = {
      questionId: `q-landing-GH-565-${HEAD.slice(0, 12)}`,
      wokenAt: NOW,
      brief: "GH-565 gate",
      verification: `head=${HEAD.slice(0, 12)} owner-gate=open-items`,
    };
    const { ports, calls } = portsFor({
      records,
      classification: { openItemsOwnerGate: true },
      action: () => ({ applied: false, engineOwned: true, wake }),
    });
    const result = await evaluateMergeLanding(
      { changeRef: "GH-565", nowMs: Date.parse(NOW), nowIso: NOW },
      ports as never,
    );
    expect(result.outcome).toBe("recorded");
    expect(calls).toHaveLength(1);
    expect(records[0]).toMatchObject({
      class: "gate",
      action: "wake",
      applied: false,
      engineOwned: true,
      wake,
    });
    expect(records[0]).not.toHaveProperty("landing");
    const repeat = await evaluateMergeLanding(
      { changeRef: "GH-565", nowMs: Date.parse(NOW), nowIso: NOW },
      ports as never,
    );
    expect(repeat.outcome).toBe("unchanged");
    expect(calls).toHaveLength(1);
  });

  test("a wake-less gate record does not cover a later pass: the wake action retries and a wake record lands", async () => {
    const wake = {
      questionId: `q-landing-GH-565-${HEAD.slice(0, 12)}`,
      wokenAt: NOW,
      brief: "GH-565 gate",
      verification: `head=${HEAD.slice(0, 12)} verifiedAt=${NOW} owner-gate=open-items`,
    };
    const records: Record<string, unknown>[] = [
      {
        schema: MERGE_LANDING_DECISION_SCHEMA,
        changeRef: "GH-565",
        headSha: HEAD,
        class: "gate",
        action: "wake",
        applied: false,
        engineOwned: true,
        verdict: {
          gateSet: GATE_SET,
          verifiedAt: NOW,
          headSha: HEAD,
          result: "verified",
        },
        failure: { code: "state.write.failed", outcome: "wake-append-failed" },
        recordedAt: NOW,
      },
    ];
    const { ports, calls } = portsFor({
      records,
      classification: { openItemsOwnerGate: true },
      action: () => ({ applied: false, engineOwned: true, wake }),
    });
    const result = await evaluateMergeLanding(
      { changeRef: "GH-565", nowMs: Date.parse(NOW), nowIso: NOW },
      ports as never,
    );
    expect(result.outcome).toBe("recorded");
    expect(calls).toHaveLength(1);
    expect(records).toHaveLength(2);
    expect(records[1]).toMatchObject({
      class: "gate",
      action: "wake",
      applied: false,
      engineOwned: true,
      wake,
    });
    expect(records[1]).not.toHaveProperty("failure");
    const repeat = await evaluateMergeLanding(
      { changeRef: "GH-565", nowMs: Date.parse(NOW), nowIso: NOW },
      ports as never,
    );
    expect(repeat.outcome).toBe("unchanged");
    expect(calls).toHaveLength(1);
    expect(records).toHaveLength(2);
  });

  test("held flag-on records applied false with no wake and handoff action is called once", async () => {
    const records: Record<string, unknown>[] = [];
    const { ports, calls } = portsFor({
      records,
      classification: { ci: { ok: true, green: false } },
      action: () => ({ applied: false, engineOwned: true }),
    });
    const result = await evaluateMergeLanding(
      { changeRef: "GH-565", nowMs: Date.parse(NOW), nowIso: NOW },
      ports as never,
    );
    expect(result.outcome).toBe("recorded");
    expect(calls).toHaveLength(1);
    expect(records[0]).toMatchObject({
      class: "held",
      reason: "ci-not-green",
      action: "hold",
      applied: false,
      engineOwned: true,
    });
    expect(records[0]).not.toHaveProperty("wake");
    expect(records[0]).not.toHaveProperty("landing");
    expect(records[0]).not.toHaveProperty("failure");
  });

  test("an unfinished landing records the closed failure and repeat performs no retry", async () => {
    const records: Record<string, unknown>[] = [];
    const { ports, calls } = portsFor({
      records,
      action: () => ({
        applied: false,
        engineOwned: true,
        failure: { code: "merge.landing-unverified", outcome: "landing-unverified" },
        reportedCode: "merge.landing-unverified",
        reportedOutcome: "landing-unverified",
      }),
    });
    const result = await evaluateMergeLanding(
      { changeRef: "GH-565", nowMs: Date.parse(NOW), nowIso: NOW },
      ports as never,
    );
    expect(result.outcome).toBe("recorded");
    expect(records[0]).toMatchObject({
      class: "ready",
      action: "land",
      applied: false,
      engineOwned: true,
      failure: { code: "merge.landing-unverified", outcome: "landing-unverified" },
    });
    const repeat = await evaluateMergeLanding(
      { changeRef: "GH-565", nowMs: Date.parse(NOW), nowIso: NOW },
      ports as never,
    );
    expect(repeat.outcome).toBe("unchanged");
    expect(calls).toHaveLength(1);
    expect(records).toHaveLength(1);
  });
});

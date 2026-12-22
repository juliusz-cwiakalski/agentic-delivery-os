/**
 * TC-VERIFY-001..005 — variant-aware classification, the partial identity split,
 * and declaration/registry overlay precedence at the pure seam (Phase 2). The
 * command-level halves land with the command in Phase 3.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  createReviewCommandDefinition,
  type ReviewCommandRuntime,
} from "../../packages/cli/src/commands/review";
import { createVerifyCommandDefinition } from "../../packages/cli/src/commands/verify";
import { type CliDependencies, runCli } from "../../packages/cli/src/index";
import {
  createProductionReviewSeatReader,
  type ProductionReviewSeatReader,
} from "../../packages/cli/src/production";
import { bufferSink, SYNTHETIC_BRAND } from "../golden/helpers";
import {
  CANONICAL_PHASE_IDS,
  ERROR_TABLE,
  LITE_REQUIRED_PHASES,
  type PhaseTransitionRecord,
  type WorkflowShape,
} from "../../packages/core/src/contracts/index";
import type { ReviewSeatRecord } from "../../packages/core/src/index";
import {
  classifyVerifyChange,
  classifyVerifyDocument,
  EvaluateVerifyChange,
  formatVerifySummary,
  type VerifyChangeVerdict,
  type VerifyDocumentClassification,
  type VerifyLedgerEvaluation,
  type VerifyRegistryEvidence,
} from "../../packages/core/src/domain/index";
import {
  appendLanding,
  createVerifyState,
  fullBase,
  fullReversed,
  liteCompleteAbsent,
  liteCompleteNull,
  liteWrongTyped,
  partialA,
  partialB,
  partialC,
  withCompletedPhase,
  withOpenPhase,
  withoutPhaseKey,
} from "./verify-support";

const REF = "GH-177";
const CANARY = "planted-payload-verify-";

const emptyRegistry = (): VerifyRegistryEvidence => ({
  ok: true,
  present: false,
  verifiedEmpty: true,
  transitions: [],
  recordCount: 0,
});

const otherRefRegistry = (): VerifyRegistryEvidence => ({
  ok: true,
  present: false,
  verifiedEmpty: false,
  transitions: [],
  recordCount: 1,
});

const landed = (
  phaseId: string,
  operation: "complete" | "reopen",
  timestamp: string,
): PhaseTransitionRecord => ({
  changeRef: REF,
  phaseId,
  operation,
  timestamp,
  outcome: "landed",
  ...(operation === "reopen" ? { reason: "fixture reopen" } : {}),
});

const registryWith = (transitions: readonly PhaseTransitionRecord[]): VerifyRegistryEvidence => ({
  ok: true,
  present: transitions.length > 0,
  verifiedEmpty: transitions.length === 0,
  transitions,
  recordCount: transitions.length,
});

const classify = (
  document: unknown,
  registry: VerifyRegistryEvidence = emptyRegistry(),
): VerifyChangeVerdict => {
  const classified = classifyVerifyDocument({ ok: true, value: document });
  if (!classified.ok) return classified;
  return classifyVerifyChange({ changeRef: REF, document: classified, registry });
};

const expectFailure = (verdict: VerifyChangeVerdict, code: string, summary: string): void => {
  expect(verdict.ok).toBe(false);
  if (verdict.ok) throw new Error("expected a failure verdict");
  expect(verdict.code).toBe(code);
  expect(verdict.summary).toBe(summary);
  expect(JSON.stringify(verdict)).not.toContain(CANARY);
};

const expectFinished = (verdict: VerifyChangeVerdict): void => {
  expect(verdict.ok).toBe(true);
  if (!verdict.ok) throw new Error(`expected finished, got ${verdict.code}`);
  expect(verdict.data.result).toBe("finished");
  expect(verdict.data.missingPhases).toEqual([]);
};

const expectDataShape = (verdict: VerifyChangeVerdict, variant: "full" | "lite"): void => {
  expectFinished(verdict);
  if (!verdict.ok) return;
  const data = verdict.data;
  expect(Object.keys(data).sort()).toEqual([
    "changeRef",
    "completedPhases",
    "evidence",
    "missingPhases",
    "requiredPhases",
    "result",
    "target",
    "variant",
  ]);
  expect(data.changeRef).toBe(REF);
  expect(data.target).toBe("change");
  expect(data.variant).toBe(variant);
  expect(Object.keys(data.evidence).sort()).toEqual(["declaration", "registry"]);
  expect(Object.keys(data.evidence.declaration).sort()).toEqual([
    "completedCount",
    "requiredCount",
  ]);
  expect(Object.keys(data.evidence.registry).sort()).toEqual([
    "overlaidPhases",
    "present",
    "recordCount",
    "transitionCount",
    "verifiedEmpty",
  ]);
};

describe("TC-VERIFY-001 full incomplete ledger names each missing phase (pure)", () => {
  test("each single missing phase names exactly that phase in required-set order", () => {
    for (const phaseId of CANONICAL_PHASE_IDS) {
      const verdict = classify(withOpenPhase(phaseId));
      expectFailure(
        verdict,
        "verify.ledger.incomplete",
        `result=partial; variant=full; missing=${phaseId}`,
      );
    }
  });

  test("the multi-missing fixture names ids in canonical order", () => {
    const document = withOpenPhase("quality_gates");
    const phases = document.phases as Record<string, unknown>;
    phases.test_planning = { ...(phases.test_planning as object), completed: null };
    phases.dor_check = { ...(phases.dor_check as object), completed: null };
    const verdict = classify(document);
    expectFailure(
      verdict,
      "verify.ledger.incomplete",
      "result=partial; variant=full; missing=test_planning,dor_check,quality_gates",
    );
  });

  test("restored and complete controls are finished", () => {
    for (const phaseId of CANONICAL_PHASE_IDS) {
      const restored = withCompletedPhase(phaseId, withOpenPhase(phaseId));
      expectFinished(classify(restored));
    }
    expectFinished(classify(fullBase()));
    expectFinished(classify(fullReversed()));
  });

  test("no negative is a sibling identity and no canary leaks", () => {
    for (const phaseId of CANONICAL_PHASE_IDS.slice(0, 4)) {
      const verdict = classify(withOpenPhase(phaseId));
      if (verdict.ok) throw new Error("expected failure");
      expect(verdict.code).not.toBe("lint.phases.incomplete");
      expect(verdict.code).not.toBe("state.keys.missing");
      expect(verdict.code).not.toBe("fallback.internal");
      expect(JSON.stringify(verdict)).not.toContain(CANARY);
    }
  });
});

describe("TC-VERIFY-002 complete full ledger is a verified success (pure)", () => {
  test("the three registry evidence states all finish with the same tuple", () => {
    for (const registry of [emptyRegistry(), otherRefRegistry()]) {
      const verdict = classify(fullBase(), registry);
      expectDataShape(verdict, "full");
      if (verdict.ok) {
        expect(verdict.data.requiredPhases).toEqual([...CANONICAL_PHASE_IDS]);
        expect(verdict.data.completedPhases).toEqual([...CANONICAL_PHASE_IDS]);
        expect(verdict.data.evidence.declaration).toEqual({
          completedCount: 11,
          requiredCount: 11,
        });
        expect(verdict.data.evidence.registry.transitionCount).toBe(0);
        expect(verdict.data.evidence.registry.overlaidPhases).toEqual([]);
        expect(Number.isInteger(verdict.data.evidence.registry.recordCount)).toBe(true);
        expect(verdict.data.evidence.registry.recordCount).toBeGreaterThanOrEqual(0);
      }
    }
  });

  test("an absent per-change record is no evidence, never state.keys.missing", () => {
    const verdict = classify(fullBase(), otherRefRegistry());
    expectFinished(verdict);
    if (verdict.ok) {
      expect(verdict.data.evidence.registry.present).toBe(false);
      expect(verdict.data.evidence.registry.verifiedEmpty).toBe(false);
    }
  });

  test("reversed declaration key order yields deep-equal data", () => {
    expect(classify(fullReversed())).toEqual(classify(fullBase()));
  });
});

describe("TC-VERIFY-003 LITE required six, never the other five (pure)", () => {
  const nonLite = [
    "test_planning",
    "delivery_planning",
    "dor_check",
    "system_spec_update",
    "review_fix",
  ];

  test("each LITE omission names exactly that phase and no non-LITE phase", () => {
    for (const phaseId of LITE_REQUIRED_PHASES) {
      const verdict = classify(withOpenPhase(phaseId, liteCompleteAbsent()));
      expectFailure(
        verdict,
        "verify.ledger.incomplete",
        `result=partial; variant=lite; missing=${phaseId}`,
      );
      for (const ignored of nonLite) {
        if (verdict.ok) throw new Error("expected failure");
        expect(verdict.summary).not.toContain(ignored);
      }
    }
  });

  test("complete LITE controls (absent and null non-LITE phases) finish", () => {
    for (const document of [liteCompleteAbsent(), liteCompleteNull()]) {
      const verdict = classify(document);
      expectDataShape(verdict, "lite");
      if (verdict.ok) {
        expect(verdict.data.requiredPhases).toEqual([...LITE_REQUIRED_PHASES]);
        expect(verdict.data.completedPhases).toEqual([...LITE_REQUIRED_PHASES]);
      }
    }
    expectFinished(classify(liteWrongTyped()));
  });

  test("the full variant still enforces dor_check (variant-gating control)", () => {
    const verdict = classify(withOpenPhase("dor_check", fullBase()));
    expectFailure(
      verdict,
      "verify.ledger.incomplete",
      "result=partial; variant=full; missing=dor_check",
    );
  });

  test("restoring each LITE omission finishes", () => {
    for (const phaseId of LITE_REQUIRED_PHASES) {
      const open = withOpenPhase(phaseId, liteCompleteAbsent());
      expectFinished(classify(withCompletedPhase(phaseId, open)));
    }
  });
});

describe("TC-VERIFY-004 partial identity split (pure)", () => {
  test("A declared-incomplete is verify.ledger.incomplete", () => {
    expectFailure(
      classify(partialA()),
      "verify.ledger.incomplete",
      "result=partial; variant=full; missing=dor_check",
    );
  });

  test("B key-absent is lint.phases.incomplete", () => {
    expectFailure(
      classify(partialB()),
      "lint.phases.incomplete",
      "result=partial; variant=full; missing=dor_check",
    );
  });

  test("C mixed uses absence precedence and names the full missing set", () => {
    expectFailure(
      classify(partialC()),
      "lint.phases.incomplete",
      "result=partial; variant=full; missing=dor_check,quality_gates",
    );
  });

  test("neither identity is a key-set failure; controls classify", () => {
    for (const document of [partialA(), partialB(), partialC()]) {
      const verdict = classify(document);
      if (verdict.ok) throw new Error("expected failure");
      expect(verdict.code).not.toBe("lint.keys.missing");
      expect(verdict.code).not.toBe("state.keys.missing");
    }
    const restoredB = partialB();
    const restoredPhases = restoredB.phases as Record<string, unknown>;
    restoredPhases.dor_check = {
      started: "2026-10-31T00:30:00Z",
      completed: null,
    };
    expectFailure(
      classify(restoredB),
      "verify.ledger.incomplete",
      "result=partial; variant=full; missing=dor_check",
    );
    expectFinished(
      classify(withCompletedPhase("quality_gates", withCompletedPhase("dor_check", partialC()))),
    );
  });

  test("a non-required opaque key never changes the verdict", () => {
    const document = partialA();
    document.opaque_extra = { text: "ignored" };
    expectFailure(
      classify(document),
      "verify.ledger.incomplete",
      "result=partial; variant=full; missing=dor_check",
    );
  });
});

describe("TC-VERIFY-005 overlay precedence and presence-tolerant evidence (pure)", () => {
  test("O1 declaration-completed plus registry reopen is partial", () => {
    const verdict = classify(
      fullBase(),
      registryWith([
        landed("delivery", "complete", "2026-10-31T05:00:00Z"),
        landed("delivery", "reopen", "2026-10-31T05:05:00Z"),
      ]),
    );
    expectFailure(
      verdict,
      "verify.ledger.incomplete",
      "result=partial; variant=full; missing=delivery",
    );
  });

  test("O2 declaration-incomplete plus registry complete is finished", () => {
    const verdict = classify(
      withOpenPhase("delivery"),
      registryWith([landed("delivery", "complete", "2026-10-31T05:00:00Z")]),
    );
    expectDataShape(verdict, "full");
    if (verdict.ok) {
      expect(verdict.data.completedPhases).toContain("delivery");
      expect(verdict.data.evidence.registry.overlaidPhases).toEqual(["delivery"]);
    }
  });

  test("O3 declaration-key-absent plus registry complete is finished", () => {
    const verdict = classify(
      withoutPhaseKey("review_fix"),
      registryWith([landed("review_fix", "complete", "2026-10-31T05:00:00Z")]),
    );
    expectDataShape(verdict, "full");
    if (verdict.ok) {
      expect(verdict.data.evidence.registry.overlaidPhases).toEqual(["review_fix"]);
    }
  });

  test("O4 declaration-match control is finished and overlaid", () => {
    const verdict = classify(
      fullBase(),
      registryWith([landed("quality_gates", "complete", "2026-10-31T05:00:00Z")]),
    );
    expectDataShape(verdict, "full");
    if (verdict.ok) {
      expect(verdict.data.evidence.registry.overlaidPhases).toEqual(["quality_gates"]);
    }
  });

  test("O5 declaration-open plus registry reopen is partial", () => {
    const verdict = classify(
      withOpenPhase("dor_check"),
      registryWith([
        landed("dor_check", "complete", "2026-10-31T05:00:00Z"),
        landed("dor_check", "reopen", "2026-10-31T05:05:00Z"),
      ]),
    );
    expectFailure(
      verdict,
      "verify.ledger.incomplete",
      "result=partial; variant=full; missing=dor_check",
    );
  });

  test("O6/O7/O8 absent per-change records are no evidence", () => {
    expectFinished(classify(fullBase(), otherRefRegistry()));
    expectFailure(
      classify(withOpenPhase("dor_check"), otherRefRegistry()),
      "verify.ledger.incomplete",
      "result=partial; variant=full; missing=dor_check",
    );
    expectFailure(
      classify(withOpenPhase("dor_check"), otherRefRegistry()),
      "verify.ledger.incomplete",
      "result=partial; variant=full; missing=dor_check",
    );
  });

  test("O9 no store decides from the declaration", () => {
    expectFinished(classify(fullBase(), emptyRegistry()));
    expectFailure(
      classify(withOpenPhase("dor_check"), emptyRegistry()),
      "verify.ledger.incomplete",
      "result=partial; variant=full; missing=dor_check",
    );
  });

  test("P1/P2 the projection is not evidence at the pure seam", () => {
    const p1 = classify(
      fullBase(),
      registryWith([
        landed("delivery", "complete", "2026-10-31T05:00:00Z"),
        landed("delivery", "reopen", "2026-10-31T05:05:00Z"),
      ]),
    );
    expectFailure(p1, "verify.ledger.incomplete", "result=partial; variant=full; missing=delivery");
    const p2 = classify(withOpenPhase("dor_check"), emptyRegistry());
    expectFailure(
      p2,
      "verify.ledger.incomplete",
      "result=partial; variant=full; missing=dor_check",
    );
  });

  test("directional controls: declaration-only and registry-required answers differ", () => {
    // Declaration-only would finish O1; registry-required would fail O6/O8.
    expectFinished(classify(fullBase()));
    expectFailure(
      classify(withOpenPhase("delivery"), registryWith([])),
      "verify.ledger.incomplete",
      "result=partial; variant=full; missing=delivery",
    );
    expectFinished(classify(fullBase(), otherRefRegistry()));
  });

  test("real appendPhaseTransition histories drive the same overlay", () => {
    const state = createVerifyState();
    try {
      appendLanding(state, "delivery", "complete", "2026-10-31T05:00:00Z");
      appendLanding(state, "delivery", "reopen", "2026-10-31T05:05:00Z");
      const read = state.store.read({ requiredKeys: [] });
      expect(read.ok).toBe(true);
      const transitions: PhaseTransitionRecord[] = [
        landed("delivery", "complete", "2026-10-31T05:00:00Z"),
        landed("delivery", "reopen", "2026-10-31T05:05:00Z"),
      ];
      const verdict = classify(fullBase(), registryWith(transitions));
      expectFailure(
        verdict,
        "verify.ledger.incomplete",
        "result=partial; variant=full; missing=delivery",
      );
    } finally {
      state.cleanup();
    }
  });
});

import { parse, stringify } from "yaml";
import { parseContractDocument } from "../../packages/core/src/domain/contract-document";
import { readChangeTransitions } from "../../packages/core/src/state/index";
import { assertEnvelopeContract } from "../../packages/testkit/src/result-conformance";
import {
  appendLandingForRef,
  createVerifyHarness,
  type VerifyHarness,
  type VerifyRun,
  type VerifyState,
  writeProjectionDocument,
} from "./verify-support";

const envelopeOf = (run: VerifyRun): Record<string, unknown> => {
  if (run.envelope === undefined) throw new Error("expected one envelope");
  return run.envelope;
};

const errorOf = (run: VerifyRun): Record<string, unknown> => {
  const error = envelopeOf(run).error;
  if (typeof error !== "object" || error === null || Array.isArray(error)) {
    throw new Error("expected an error envelope");
  }
  return error as Record<string, unknown>;
};

const expectErrorEnvelope = (run: VerifyRun, code: string, summary: string): void => {
  expect(run.exitCode).toBe(1);
  expect(assertEnvelopeContract(run.envelope)).toEqual([]);
  const envelope = envelopeOf(run);
  expect(Object.hasOwn(envelope, "data")).toBe(false);
  const error = errorOf(run);
  expect(error.code).toBe(code);
  expect(error.category).toBe("user");
  expect(error.retryable).toBe(false);
  expect(error.consequence).toBe("not_landed");
  expect(error.summary).toBe(summary);
  expect(run.stdout).not.toContain(CANARY);
  expect(run.stderr).not.toContain(CANARY);
};

const expectSuccessEnvelope = (run: VerifyRun): Record<string, unknown> => {
  expect(run.exitCode).toBe(0);
  expect(assertEnvelopeContract(run.envelope)).toEqual([]);
  const envelope = envelopeOf(run);
  expect(Object.hasOwn(envelope, "error")).toBe(false);
  expect(Object.keys(envelope).sort()).toEqual([
    "data",
    "exitCode",
    "runId",
    "schemaVersion",
    "timing",
  ]);
  const data = envelope.data;
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    throw new Error("expected success data");
  }
  return data as Record<string, unknown>;
};

type HarnessBody = (harness: VerifyHarness) => Promise<void>;

const withHarness = async (
  document: unknown,
  setup: (state: VerifyState) => void,
  body: HarnessBody,
  options: {
    readonly omitTarget?: boolean;
    readonly state?: VerifyState;
    /** The contract shape the runtime reports (AC-16). */
    readonly shape?: WorkflowShape;
  } = {},
): Promise<void> => {
  const state = options.state ?? createVerifyState();
  const ownsState = options.state === undefined;
  try {
    setup(state);
    const harness = createVerifyHarness({
      ...(options.omitTarget === true ? { omitTarget: true } : { targetText: stringify(document) }),
      ...(options.shape === undefined ? {} : { shape: options.shape }),
      state,
    });
    try {
      await body(harness);
    } finally {
      harness.cleanup();
    }
  } finally {
    if (ownsState) state.cleanup();
  }
};

const runOnce = async (harness: VerifyHarness): Promise<VerifyRun> => harness.run(["change", REF]);

describe("TC-VERIFY-001 full incomplete ledger names each missing phase (command)", () => {
  test("every single-missing fixture is a verify.ledger.incomplete error envelope", async () => {
    for (const phaseId of CANONICAL_PHASE_IDS) {
      await withHarness(
        withOpenPhase(phaseId),
        () => {},
        async (harness) => {
          const run = await runOnce(harness);
          expectErrorEnvelope(
            run,
            "verify.ledger.incomplete",
            `result=partial; variant=full; missing=${phaseId}`,
          );
          expect(harness.recorder.calls).toContain("readPmNotes");
          expect(harness.recorder.calls).toContain("readRegistry");
        },
      );
    }
  });

  test("the multi-missing envelope uses canonical order", async () => {
    const document = withOpenPhase("quality_gates");
    const phases = document.phases as Record<string, unknown>;
    phases.test_planning = { ...(phases.test_planning as object), completed: null };
    phases.dor_check = { ...(phases.dor_check as object), completed: null };
    await withHarness(
      document,
      () => {},
      async (harness) => {
        const run = await runOnce(harness);
        expectErrorEnvelope(
          run,
          "verify.ledger.incomplete",
          "result=partial; variant=full; missing=test_planning,dor_check,quality_gates",
        );
      },
    );
  });

  test("complete and restored controls finish with exit 0", async () => {
    await withHarness(
      fullBase(),
      () => {},
      async (harness) => {
        const data = expectSuccessEnvelope(await runOnce(harness));
        expect(data.result).toBe("finished");
        expect(data.missingPhases).toEqual([]);
      },
    );
    for (const phaseId of CANONICAL_PHASE_IDS.slice(0, 3)) {
      const restored = withCompletedPhase(phaseId, withOpenPhase(phaseId));
      await withHarness(
        restored,
        () => {},
        async (harness) => {
          expectSuccessEnvelope(await runOnce(harness));
        },
      );
    }
  });
});

describe("TC-VERIFY-002 complete full ledger success and registry states (command)", () => {
  test("no store, verified-empty store, and other-ref-only store all finish", async () => {
    for (const variant of ["absent", "empty", "other-ref"] as const) {
      const state =
        variant === "absent" ? createVerifyState({ omitStore: true }) : createVerifyState();
      try {
        await withHarness(
          fullBase(),
          (target) => {
            if (variant === "other-ref") {
              appendLandingForRef(target, "GH-999", "delivery", "complete", "2026-10-31T05:00:00Z");
            }
          },
          async (harness) => {
            const run = await runOnce(harness);
            const data = expectSuccessEnvelope(run);
            expect(data.changeRef).toBe(REF);
            expect(data.target).toBe("change");
            expect(data.result).toBe("finished");
            expect(data.variant).toBe("full");
            expect(data.requiredPhases).toEqual([...CANONICAL_PHASE_IDS]);
            expect(data.completedPhases).toEqual([...CANONICAL_PHASE_IDS]);
            expect(data.missingPhases).toEqual([]);
            const evidence = data.evidence as Record<string, Record<string, unknown>>;
            expect(evidence.declaration).toEqual({ completedCount: 11, requiredCount: 11 });
            expect(evidence.registry.present).toBe(false);
            expect(evidence.registry.transitionCount).toBe(0);
            expect(evidence.registry.overlaidPhases).toEqual([]);
            const recordCount = evidence.registry.recordCount;
            expect(typeof recordCount).toBe("number");
            expect(Number(recordCount)).toBeGreaterThanOrEqual(0);
            if (variant === "other-ref") {
              expect(evidence.registry.verifiedEmpty).toBe(false);
              expect(JSON.stringify(run)).not.toContain("state.keys.missing");
            } else {
              expect(evidence.registry.verifiedEmpty).toBe(true);
            }
          },
          { state },
        );
      } finally {
        state.cleanup();
      }
    }
  });

  test("replay is byte-identical under the fixed run id and clock", async () => {
    const state = createVerifyState();
    try {
      const first = createVerifyHarness({ targetText: stringify(fullBase()), state });
      const a = await runOnce(first);
      const b = await runOnce(first);
      first.cleanup();
      expect(a.stdout).toBe(b.stdout);
    } finally {
      state.cleanup();
    }
  });
});

describe("TC-VERIFY-003 LITE required six (command)", () => {
  test("each LITE omission names only the LITE phase", async () => {
    for (const phaseId of LITE_REQUIRED_PHASES) {
      await withHarness(
        withOpenPhase(phaseId, liteCompleteAbsent()),
        () => {},
        async (harness) => {
          const run = await runOnce(harness);
          expectErrorEnvelope(
            run,
            "verify.ledger.incomplete",
            `result=partial; variant=lite; missing=${phaseId}`,
          );
          const summary = String(errorOf(run).summary);
          for (const ignored of [
            "test_planning",
            "delivery_planning",
            "dor_check",
            "system_spec_update",
            "review_fix",
          ]) {
            expect(summary).not.toContain(ignored);
          }
        },
      );
    }
  });

  test("an absent variant reads the contract shape's set", async () => {
    const declared = liteCompleteAbsent();
    const undeclared: Record<string, unknown> = { ...declared };
    delete undeclared.variant;
    await withHarness(
      undeclared,
      () => {},
      async (harness) => {
        const data = expectSuccessEnvelope(await runOnce(harness));
        expect(data.variant).toBe("lite");
        expect(data.requiredPhases).toEqual([...LITE_REQUIRED_PHASES]);
      },
      { shape: "light" },
    );
    await withHarness(
      undeclared,
      () => {},
      async (harness) => {
        // No shape: the delivered full fallback names the phases LITE omits.
        expectErrorEnvelope(
          await runOnce(harness),
          "lint.phases.incomplete",
          "result=partial; variant=full; missing=test_planning,delivery_planning,dor_check,system_spec_update,review_fix",
        );
      },
    );
  });

  test("complete LITE controls finish and the full dor_check control names dor_check", async () => {
    for (const document of [liteCompleteAbsent(), liteCompleteNull(), liteWrongTyped()]) {
      await withHarness(
        document,
        () => {},
        async (harness) => {
          const data = expectSuccessEnvelope(await runOnce(harness));
          expect(data.variant).toBe("lite");
          expect(data.requiredPhases).toEqual([...LITE_REQUIRED_PHASES]);
          expect(data.completedPhases).toEqual([...LITE_REQUIRED_PHASES]);
        },
      );
    }
    await withHarness(
      withOpenPhase("dor_check", fullBase()),
      () => {},
      async (harness) => {
        expectErrorEnvelope(
          await runOnce(harness),
          "verify.ledger.incomplete",
          "result=partial; variant=full; missing=dor_check",
        );
      },
    );
  });
});

describe("TC-VERIFY-004 partial identity split (command)", () => {
  test("A is verify.ledger.incomplete, B is lint.phases.incomplete, C uses absence precedence", async () => {
    await withHarness(
      partialA(),
      () => {},
      async (harness) => {
        expectErrorEnvelope(
          await runOnce(harness),
          "verify.ledger.incomplete",
          "result=partial; variant=full; missing=dor_check",
        );
      },
    );
    await withHarness(
      partialB(),
      () => {},
      async (harness) => {
        expectErrorEnvelope(
          await runOnce(harness),
          "lint.phases.incomplete",
          "result=partial; variant=full; missing=dor_check",
        );
      },
    );
    await withHarness(
      partialC(),
      () => {},
      async (harness) => {
        expectErrorEnvelope(
          await runOnce(harness),
          "lint.phases.incomplete",
          "result=partial; variant=full; missing=dor_check,quality_gates",
        );
      },
    );
  });

  test("restored B and completed C controls classify", async () => {
    const restoredB = partialB();
    const phases = restoredB.phases as Record<string, unknown>;
    phases.dor_check = { started: "2026-10-31T00:30:00Z", completed: null };
    await withHarness(
      restoredB,
      () => {},
      async (harness) => {
        expectErrorEnvelope(
          await runOnce(harness),
          "verify.ledger.incomplete",
          "result=partial; variant=full; missing=dor_check",
        );
      },
    );
    await withHarness(
      withCompletedPhase("quality_gates", withCompletedPhase("dor_check", partialC())),
      () => {},
      async (harness) => {
        expectSuccessEnvelope(await runOnce(harness));
      },
    );
  });
});

describe("TC-VERIFY-005 overlay precedence and presence tolerance (command)", () => {
  test("O1..O5 apply the registry over the declaration in both directions", async () => {
    await withHarness(
      fullBase(),
      (state) => {
        appendLanding(state, "delivery", "complete", "2026-10-31T05:00:00Z");
        appendLanding(state, "delivery", "reopen", "2026-10-31T05:05:00Z");
      },
      async (harness) => {
        expectErrorEnvelope(
          await runOnce(harness),
          "verify.ledger.incomplete",
          "result=partial; variant=full; missing=delivery",
        );
      },
    );

    for (const [phaseId, document] of [
      ["delivery", withOpenPhase("delivery")],
      ["review_fix", withoutPhaseKey("review_fix")],
      ["quality_gates", fullBase()],
    ] as const) {
      await withHarness(
        document,
        (state) => {
          appendLanding(state, phaseId, "complete", "2026-10-31T05:00:00Z");
        },
        async (harness) => {
          const data = expectSuccessEnvelope(await runOnce(harness));
          const evidence = data.evidence as Record<string, Record<string, unknown>>;
          expect(evidence.registry.overlaidPhases).toEqual([phaseId]);
        },
      );
    }

    await withHarness(
      withOpenPhase("dor_check"),
      (state) => {
        appendLanding(state, "dor_check", "complete", "2026-10-31T05:00:00Z");
        appendLanding(state, "dor_check", "reopen", "2026-10-31T05:05:00Z");
      },
      async (harness) => {
        expectErrorEnvelope(
          await runOnce(harness),
          "verify.ledger.incomplete",
          "result=partial; variant=full; missing=dor_check",
        );
      },
    );
  });

  test("O6..O9 absent records and absent stores are no evidence", async () => {
    for (const variant of ["other-ref", "absent-store"] as const) {
      const state =
        variant === "absent-store" ? createVerifyState({ omitStore: true }) : createVerifyState();
      try {
        await withHarness(
          fullBase(),
          (target) => {
            if (variant === "other-ref") {
              appendLandingForRef(target, "GH-999", "delivery", "complete", "2026-10-31T05:00:00Z");
            }
          },
          async (harness) => {
            const data = expectSuccessEnvelope(await runOnce(harness));
            const evidence = data.evidence as Record<string, Record<string, unknown>>;
            expect(evidence.registry.present).toBe(false);
            expect(JSON.stringify(harness.recorder.calls)).not.toContain("state.keys.missing");
          },
          { state },
        );

        await withHarness(
          withOpenPhase("dor_check"),
          (target) => {
            if (variant === "other-ref") {
              appendLandingForRef(target, "GH-999", "delivery", "complete", "2026-10-31T05:00:00Z");
            }
          },
          async (harness) => {
            expectErrorEnvelope(
              await runOnce(harness),
              "verify.ledger.incomplete",
              "result=partial; variant=full; missing=dor_check",
            );
          },
          { state },
        );
      } finally {
        state.cleanup();
      }
    }
  });

  test("P1/P2 the derived projection is not evidence", async () => {
    await withHarness(
      fullBase(),
      (state) => {
        appendLanding(state, "delivery", "complete", "2026-10-31T05:00:00Z");
        appendLanding(state, "delivery", "reopen", "2026-10-31T05:05:00Z");
        writeProjectionDocument(
          state,
          REF,
          Object.fromEntries(
            CANONICAL_PHASE_IDS.map((phaseId) => [
              phaseId,
              { started: "2026-10-31T05:00:00Z", completed: "2026-10-31T05:00:00Z" },
            ]),
          ),
        );
      },
      async (harness) => {
        expectErrorEnvelope(
          await runOnce(harness),
          "verify.ledger.incomplete",
          "result=partial; variant=full; missing=delivery",
        );
      },
    );

    await withHarness(
      withOpenPhase("dor_check"),
      (state) => {
        writeProjectionDocument(
          state,
          REF,
          Object.fromEntries(
            CANONICAL_PHASE_IDS.map((phaseId) => [
              phaseId,
              { started: "2026-10-31T05:00:00Z", completed: "2026-10-31T05:00:00Z" },
            ]),
          ),
        );
      },
      async (harness) => {
        expectErrorEnvelope(
          await runOnce(harness),
          "verify.ledger.incomplete",
          "result=partial; variant=full; missing=dor_check",
        );
      },
    );
  });

  test("directional controls: declaration-only, registry-required, projection-reading all differ", async () => {
    // Declaration-only would answer finished for O1.
    expectFinished(classify(fullBase()));
    const state = createVerifyState();
    try {
      appendLanding(state, "delivery", "complete", "2026-10-31T05:00:00Z");
      appendLanding(state, "delivery", "reopen", "2026-10-31T05:05:00Z");
      const nonTolerant = readChangeTransitions(state.store, REF);
      expect(nonTolerant.ok).toBe(true);
      writeProjectionDocument(state, REF, {
        delivery: { started: "2026-10-31T05:00:00Z", completed: "2026-10-31T05:00:00Z" },
      });
      const harness = createVerifyHarness({ targetText: stringify(fullBase()), state });
      try {
        expectErrorEnvelope(
          await runOnce(harness),
          "verify.ledger.incomplete",
          "result=partial; variant=full; missing=delivery",
        );
      } finally {
        harness.cleanup();
      }
    } finally {
      state.cleanup();
    }

    // Registry-required would answer state.keys.missing for the other-ref store.
    const other = createVerifyState();
    try {
      appendLandingForRef(other, "GH-999", "delivery", "complete", "2026-10-31T05:00:00Z");
      const nonTolerant = readChangeTransitions(other.store, REF);
      expect(nonTolerant.ok).toBe(false);
      if (!nonTolerant.ok) expect(nonTolerant.error.code).toBe("state.keys.missing");
      const harness = createVerifyHarness({ targetText: stringify(fullBase()), state: other });
      try {
        expectSuccessEnvelope(await runOnce(harness));
      } finally {
        harness.cleanup();
      }
    } finally {
      other.cleanup();
    }
  });
});

describe("TC-VGATES-013/015/062 structured EvaluateVerifyChange (DM-15)", () => {
  const documentOf = (value: unknown): VerifyDocumentClassification =>
    classifyVerifyDocument({ ok: true, value });

  const evaluate = (
    document: VerifyDocumentClassification,
    registry?: VerifyRegistryEvidence,
  ): VerifyLedgerEvaluation =>
    registry === undefined
      ? EvaluateVerifyChange({ changeRef: REF, document })
      : EvaluateVerifyChange({ changeRef: REF, document, registry });

  const expectTerminalFailure = (evaluation: VerifyLedgerEvaluation, code: string): void => {
    expect(evaluation.variant).toBe("unknown");
    expect(evaluation.outcome).toBe("failed");
    expect(evaluation.requiredPhases).toEqual([]);
    expect(evaluation.completedPhases).toEqual([]);
    expect(evaluation.missingPhases).toEqual([]);
    expect(evaluation.declaration).toEqual({ requiredCount: 0, completedCount: 0 });
    expect(evaluation.registry).toEqual({
      present: false,
      verifiedEmpty: false,
      recordCount: 0,
      transitionCount: 0,
      overlaidPhases: [],
    });
    expect(evaluation.kind).toBe("lint");
    expect(evaluation.code).toBe(code);
  };

  test("a malformed document is a terminal DM-15 failure even with registry evidence", () => {
    const malformed = classifyVerifyDocument({
      ok: false,
      parseFailure: { class: "syntax", location: "line 1" },
    });
    expect(malformed.ok).toBe(false);
    const evaluation = EvaluateVerifyChange({
      changeRef: REF,
      document: malformed,
      registry: registryWith([landed("delivery", "complete", "2026-10-31T05:00:00Z")]),
    });
    expectTerminalFailure(evaluation, "lint.notes.malformed");
  });

  test("a missing pm-notes target is a terminal DM-15 failure", () => {
    const missingTarget: VerifyDocumentClassification = {
      ok: false,
      kind: "lint",
      code: "lint.target.missing",
      summary: formatVerifySummary("failed", "unknown", []),
    };
    const evaluation = EvaluateVerifyChange({
      changeRef: REF,
      document: missingTarget,
      registry: registryWith([]),
    });
    expectTerminalFailure(evaluation, "lint.target.missing");
  });

  test("a full incomplete ledger carries ordered arrays and declaration-derived counts", () => {
    const document = documentOf(withOpenPhase("quality_gates"));
    const evaluation = evaluate(document, registryWith([]));
    expect(evaluation.variant).toBe("full");
    expect(evaluation.outcome).toBe("partial");
    expect(evaluation.requiredPhases).toEqual([...CANONICAL_PHASE_IDS]);
    expect(evaluation.missingPhases).toEqual(["quality_gates"]);
    expect(evaluation.completedPhases).toEqual(
      CANONICAL_PHASE_IDS.filter((phaseId) => phaseId !== "quality_gates"),
    );
    expect(evaluation.declaration).toEqual({ requiredCount: 11, completedCount: 10 });
    expect(evaluation.registry.present).toBe(false);
    expect(evaluation.kind).toBe("verify");
    expect(evaluation.code).toBe("verify.ledger.incomplete");
  });

  test("a LITE incomplete ledger uses only the LITE required set", () => {
    const document = documentOf(withOpenPhase("delivery", liteCompleteAbsent()));
    const evaluation = evaluate(document, registryWith([]));
    expect(evaluation.variant).toBe("lite");
    expect(evaluation.outcome).toBe("partial");
    expect(evaluation.requiredPhases).toEqual([...LITE_REQUIRED_PHASES]);
    expect(evaluation.missingPhases).toEqual(["delivery"]);
    expect(evaluation.declaration).toEqual({ requiredCount: 6, completedCount: 5 });
  });

  test("missing phases retain the required-set order", () => {
    const document = withOpenPhase("quality_gates");
    const phases = document.phases as Record<string, unknown>;
    phases.test_planning = { ...(phases.test_planning as object), completed: null };
    phases.dor_check = { ...(phases.dor_check as object), completed: null };
    const evaluation = evaluate(documentOf(document), registryWith([]));
    expect(evaluation.missingPhases).toEqual(["test_planning", "dor_check", "quality_gates"]);
    expect(evaluation.declaration.completedCount).toBe(8);
  });

  test("the absent-registry branch is state-unverified and keeps declaration evidence", () => {
    const evaluation = evaluate(documentOf(fullBase()));
    expect(evaluation.variant).toBe("full");
    expect(evaluation.outcome).toBe("state-unverified");
    expect(evaluation.requiredPhases).toEqual([...CANONICAL_PHASE_IDS]);
    expect(evaluation.completedPhases).toEqual([...CANONICAL_PHASE_IDS]);
    expect(evaluation.missingPhases).toEqual([]);
    expect(evaluation.declaration).toEqual({ requiredCount: 11, completedCount: 11 });
    expect(evaluation.registry).toEqual({
      present: false,
      verifiedEmpty: false,
      recordCount: 0,
      transitionCount: 0,
      overlaidPhases: [],
    });
    expect(evaluation.kind).toBe("state");
    expect(evaluation.code).toBe("state.store.torn");
  });

  test("platform and user state failures keep their own identity category", () => {
    const cases = [
      ["state.store.torn", "state-unverified", "platform"],
      ["state.permission.denied", "failed", "user"],
    ] as const;
    for (const [code, token, category] of cases) {
      const document = documentOf(fullBase());
      const registryError: VerifyRegistryEvidence = {
        ok: false,
        error: { kind: "state", code, summary: "state failure" },
      };
      const evaluation = EvaluateVerifyChange({
        changeRef: REF,
        document,
        registry: registryError,
      });
      expect(evaluation.outcome).toBe("state-unverified");
      expect(evaluation.variant).toBe("full");
      expect(evaluation.requiredPhases).toEqual([...CANONICAL_PHASE_IDS]);
      expect(evaluation.declaration).toEqual({ requiredCount: 11, completedCount: 11 });
      expect(evaluation.registry.present).toBe(false);
      expect(evaluation.kind).toBe("state");
      expect(evaluation.code).toBe(code);
      const verdict = classifyVerifyChange({ changeRef: REF, document, registry: registryError });
      expect(verdict.ok).toBe(false);
      if (verdict.ok) throw new Error("expected a failure verdict");
      expect(verdict.kind).toBe("state");
      expect(verdict.code).toBe(code);
      const row = ERROR_TABLE.find((entry) => entry.code === code);
      expect(row?.category).toBe(category);
      expect(verdict.summary).toBe(
        row?.summary === undefined
          ? formatVerifySummary(token, "full", [])
          : formatVerifySummary(token, "full", [], row.summary),
      );
    }
  });

  test("the classifyVerifyChange wrapper preserves the evaluator's shape and bytes", () => {
    const finishedDocument = documentOf(fullBase());
    if (!finishedDocument.ok) throw new Error("expected a ready document");
    const finishedEvaluation = evaluate(finishedDocument, registryWith([]));
    const finishedVerdict = classifyVerifyChange({
      changeRef: REF,
      document: finishedDocument,
      registry: registryWith([]),
    });
    expect(finishedEvaluation.outcome).toBe("finished");
    expect(finishedVerdict.ok).toBe(true);
    if (!finishedVerdict.ok) throw new Error("expected finished");
    expect(finishedVerdict.data.requiredPhases).toEqual(finishedEvaluation.requiredPhases);
    expect(finishedVerdict.data.completedPhases).toEqual(finishedEvaluation.completedPhases);
    expect(finishedVerdict.data.missingPhases).toEqual(finishedEvaluation.missingPhases);
    expect(finishedVerdict.data.evidence).toEqual({
      declaration: finishedEvaluation.declaration,
      registry: finishedEvaluation.registry,
    });

    const partialDocument = documentOf(withOpenPhase("dor_check"));
    if (!partialDocument.ok) throw new Error("expected a ready document");
    const partialRegistry = registryWith([]);
    const partialEvaluation = evaluate(partialDocument, partialRegistry);
    const partialVerdict = classifyVerifyChange({
      changeRef: REF,
      document: partialDocument,
      registry: partialRegistry,
    });
    expect(partialEvaluation.outcome).toBe("partial");
    expect(partialVerdict.ok).toBe(false);
    if (partialVerdict.ok) throw new Error("expected partial");
    expect(partialVerdict.code).toBe(partialEvaluation.code);
    expect(partialVerdict.summary).toBe(
      formatVerifySummary("partial", "full", partialEvaluation.missingPhases),
    );
    expect(Object.keys(partialVerdict).sort()).toEqual(["code", "kind", "ok", "summary"]);
  });
});

/* ------------------------------ GH-599 review seat reporting ------------------------------ */

const GH599_REPLACED_SEAT = {
  profile: "primary",
  seat: "reviewer",
  provider: "parked",
  model: "parked-model",
} as const;

const parseSeatYaml = (
  text: string,
): { readonly ok: true; readonly value: unknown } | { readonly ok: false } => {
  try {
    return { ok: true, value: parse(text) };
  } catch {
    return { ok: false };
  }
};

const seatReaderForArtifacts = (
  artifacts: readonly { readonly name: string; readonly text: string; readonly readable: boolean }[],
): ProductionReviewSeatReader =>
  createProductionReviewSeatReader({
    listReviewArtifacts: () => ({ ok: true, artifacts }),
    parseYaml: parseSeatYaml,
  });

const produceSeatArtifact = async (input: {
  readonly role: string;
  readonly record: ReviewSeatRecord;
  readonly round?: number;
}): Promise<string> => {
  const round = input.round ?? 1;
  const folder = "/changes/2026-12/fixture";
  const files = new Map<string, string>();
  const contract = parseContractDocument(
    readFileSync("tests/fixtures/contract/valid/minimal.yaml", "utf8"),
    {
      parse: (text) => {
        try {
          return { ok: true as const, value: parse(text) };
        } catch {
          return { ok: false as const, reason: "parse" as const };
        }
      },
    },
    { milestone: { required: false } },
  );
  if (!contract.ok) throw new Error("fixture contract did not parse");
  let sequence = 0;
  const runtime: ReviewCommandRuntime = {
    read: () => ({ ok: true, ref: "GH-999", document: contract.document }),
    events: () => ({
      ok: true,
      events: [],
      folder,
      file: `${folder}/events.jsonl`,
    }),
    append: () => {
      sequence += 1;
      return { ok: true, appended: true, sequence, eventKey: "seat-fixture-event" };
    },
    commit: async () => ({ ok: true, sha: "seat-fixture-sha" }),
    nowIso: () => "2026-12-22T00:00:00.000Z",
    runId: "review-seat-fixture",
    readTextFile: (path) => files.get(path),
    writeTextFile: (path, text) => {
      files.set(path, text);
      return true;
    },
    parseYaml: parseSeatYaml,
    resolveReviewerSeat: () => ({
      ok: true,
      resolution: input.record,
      resolvedModel: `${input.record.provider}/${input.record.model}`,
    }),
  };
  const definition = createReviewCommandDefinition(runtime);
  const invoke = async (positionals: readonly string[], flags: Readonly<Record<string, string>>) =>
    (await definition.handler({
      command: "review",
      flags: { ...flags },
      argv: [],
      positionals: [...positionals],
      brand: { binaryName: "jaiship", workingName: "jaiship" } as never,
    })) as Record<string, unknown>;
  const started = await invoke(["round-start", "GH-999"], {
    "--round": String(round),
    "--role": input.role,
  });
  if (started.error !== undefined) {
    throw new Error(`round-start failed: ${JSON.stringify(started.error)}`);
  }
  const verdict = await invoke(["verdict", "GH-999"], {
    "--reader": "reviewer",
    "--round": String(round),
    "--verdict": "pass",
  });
  if (verdict.error !== undefined) {
    throw new Error(`verdict failed: ${JSON.stringify(verdict.error)}`);
  }
  const artifact = files.get(`${folder}/code-review/review-iter-${round}.yaml`);
  if (artifact === undefined) throw new Error("the review artifact was not written");
  return artifact;
};

const runVerifyWithSeats = async (
  reader: ProductionReviewSeatReader,
): Promise<{
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly envelope: Record<string, unknown>;
  readonly calls: readonly string[];
}> => {
  const base = createVerifyHarness({ targetText: stringify(fullBase()) });
  try {
    const definition = createVerifyCommandDefinition({
      ...base.runtime,
      readReviewSeats: reader,
    });
    const stdout = bufferSink();
    const stderr = bufferSink();
    const deps: CliDependencies = {
      brand: SYNTHETIC_BRAND,
      clock: { now: () => 100 },
      newRunId: () => "run-verify-seat",
      secrets: [],
      program: { commands: { verify: definition } },
    };
    const exitCode = await runCli(
      ["--json", "verify", "change", REF],
      { stdout, stderr },
      deps,
    );
    const text = stdout.value.trim();
    return {
      exitCode,
      stdout: stdout.value,
      stderr: stderr.value,
      envelope: text.length === 0 ? {} : (JSON.parse(text) as Record<string, unknown>),
      calls: [...base.recorder.calls],
    };
  } finally {
    base.cleanup();
  }
};

describe("GH-599 TC-06 verify change reports substituted review rounds through the shared reader", () => {
  test("a producer-written non-reviewer round is reported as a non-independent substitution", async () => {
    const record: ReviewSeatRecord = {
      seat: "coder",
      role: "coder",
      provider: "b",
      model: "secondary-model",
      profile: "secondary",
      substituted: true,
      replacedSeat: GH599_REPLACED_SEAT,
    };
    const artifact = await produceSeatArtifact({ role: "coder", record });
    const run = await runVerifyWithSeats(
      seatReaderForArtifacts([{ name: "review-iter-1.yaml", text: artifact, readable: true }]),
    );
    expect(run.exitCode).toBe(0);
    expect(run.stderr).toBe("");
    const data = run.envelope.data as Record<string, unknown>;
    expect(data.result).toBe("finished");
    expect(data.missingPhases).toEqual([]);
    const substitutions = data.reviewSubstitutions as readonly Record<string, unknown>[];
    expect(substitutions).toHaveLength(1);
    expect(substitutions[0]).toMatchObject({
      round: 1,
      role: "coder",
      seat: "coder",
      profile: "secondary",
      provider: "b",
      model: "secondary-model",
      substituted: true,
      independent: false,
      nonIndependent: true,
      independentReview: "unsatisfied",
      replacedSeat: GH599_REPLACED_SEAT,
    });
    expect(run.calls).toContain("readPmNotes");
    expect(run.calls).toContain("readRegistry");
    for (const forbidden of [
      "append",
      "replaceDocument",
      "acquireFence",
      "releaseFence",
      "recoverFence",
      "repairTornTail",
      "salvage",
    ]) {
      expect(run.calls).not.toContain(forbidden);
    }
  });

  test("a later-profile reviewer-seat substitution stays independent", async () => {
    const record: ReviewSeatRecord = {
      seat: "reviewer",
      role: "reviewer",
      provider: "b",
      model: "secondary-model",
      profile: "secondary",
      substituted: true,
      replacedSeat: GH599_REPLACED_SEAT,
    };
    const artifact = await produceSeatArtifact({ role: "reviewer", record });
    const run = await runVerifyWithSeats(
      seatReaderForArtifacts([{ name: "review-iter-1.yaml", text: artifact, readable: true }]),
    );
    expect(run.exitCode).toBe(0);
    const data = run.envelope.data as Record<string, unknown>;
    const substitutions = data.reviewSubstitutions as readonly Record<string, unknown>[];
    expect(substitutions).toHaveLength(1);
    expect(substitutions[0]).toMatchObject({
      round: 1,
      role: "reviewer",
      seat: "reviewer",
      profile: "secondary",
      substituted: true,
      independent: true,
      nonIndependent: false,
      independentReview: "satisfied",
      replacedSeat: GH599_REPLACED_SEAT,
    });
  });

  test("a legacy round without a seat block reports no substitution and keeps its verdict", async () => {
    const legacy = "version: 1\niteration: 1\nstatus: PASS\n";
    const run = await runVerifyWithSeats(
      seatReaderForArtifacts([{ name: "review-iter-1.yaml", text: legacy, readable: true }]),
    );
    expect(run.exitCode).toBe(0);
    const data = run.envelope.data as Record<string, unknown>;
    expect(data.result).toBe("finished");
    expect(data.missingPhases).toEqual([]);
    expect(data).not.toHaveProperty("reviewSubstitutions");
  });
});

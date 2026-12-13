/**
 * TC-COMPOSE-458 — a change-arm commit refusal keeps its declared commit code
 * (GH-458 AC-03, PROOF-04).
 *
 * The change arm's `apply` is the only stubbed seam: it answers the exact
 * `commit.*` refusal the primitive raises. The blockers handler must return that
 * code with the declared commit kind, so the classification never contains the
 * refusal as `fallback.internal` with the "the primitive refused" summary.
 */
import { describe, expect, test } from "bun:test";
import {
  type BlockersCommandRuntime,
  type ChangeArmRuntime,
  createBlockersCommandDefinition,
} from "../../packages/cli/src/commands/blockers";
import { type CliDependencies, runCli } from "../../packages/cli/src/index";
import { FALLBACK_INTERNAL_CODE } from "../../packages/core/src/contracts/index";
import { emptyOpenItemsDocument } from "../../packages/core/src/domain/change-open-items";
import { createBlockersHarness } from "../fixtures/blockers/harness";
import { bufferSink } from "../golden/helpers";

const REF = "GH-458";
/** The placeholder summary the contained classification produced. */
const PRIMITIVE_REFUSAL_SUMMARY = "the primitive refused";
const PUBLISH_TEXT = "confirm the release window before the next phase";

type RefusalCase = { readonly code: string; readonly detail: string };

const CASES: readonly RefusalCase[] = [
  { code: "commit.staging-blocked-untracked", detail: "nothing staged" },
  { code: "commit.commitlint-failed", detail: "the subject is not a header" },
];

const runPublishWithRefusal = async (
  refusal: RefusalCase,
): Promise<{
  readonly exitCode: number;
  readonly envelope: Record<string, unknown>;
  readonly error: Record<string, unknown>;
}> => {
  const harness = createBlockersHarness();
  try {
    const changeArm: ChangeArmRuntime = {
      clockIso: () => "2026-12-13T10:00:00Z",
      read: () => ({ ok: true, document: emptyOpenItemsDocument(REF, "test@0.1.0") }),
      apply: async () => ({ ok: false, code: refusal.code, detail: refusal.detail }),
    };
    const runtime: BlockersCommandRuntime = { ...harness.runtime, change: changeArm };
    const definition = createBlockersCommandDefinition(runtime);
    const stdout = bufferSink();
    const stderr = bufferSink();
    let tick = 0;
    const deps: CliDependencies = {
      brand: harness.runtime.brand,
      clock: { now: () => (tick++ === 0 ? 100 : 110) },
      newRunId: () => "run-blockers-change-arm-refusal",
      secrets: [],
      program: { commands: { blockers: definition } },
    };
    const exitCode = await runCli(
      [
        "--json",
        "blockers",
        "publish",
        "owner-gate",
        REF,
        PUBLISH_TEXT,
        "--owner",
        "owner",
        "--no-default",
      ],
      { stdout, stderr },
      deps,
    );
    const envelope = JSON.parse(stdout.value) as Record<string, unknown>;
    const error = envelope.error as Record<string, unknown>;
    return { exitCode, envelope, error };
  } finally {
    harness.cleanup();
  }
};

describe("TC-COMPOSE-458 a change-arm commit refusal names its declared commit code", () => {
  for (const refusal of CASES) {
    test(`${refusal.code} reaches the envelope with the commit row, never fallback.internal`, async () => {
      const run = await runPublishWithRefusal(refusal);
      // The declared commit row projects as user-validation (exit 1); the
      // containment projected as platform-provider (exit 2), so the exit moves
      // with the code and the old containment is gone.
      expect(run.exitCode).toBe(1);
      expect(run.exitCode).not.toBe(2);
      expect(run.error.code).toBe(refusal.code);
      expect(run.error.code).not.toBe(FALLBACK_INTERNAL_CODE);
      // The commit row's own category, not the containment's platform category.
      expect(run.error.category).toBe("user");
      expect(run.error.consequence).toBe("not_landed");
      expect(run.error.summary).toBe(refusal.detail);
      expect(run.error.summary).not.toBe(PRIMITIVE_REFUSAL_SUMMARY);
      expect(run.envelope.data).toBeUndefined();
    });
  }
});

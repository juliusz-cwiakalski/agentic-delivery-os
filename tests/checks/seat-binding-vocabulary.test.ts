/**
 * GH-422 F-4, AC-F4-2 (TC-SEATB-ADMIT-003).
 *
 * The refusal keeps the delivered vocabulary and envelope: the
 * `provider.profile.invalid` row is unchanged, the closed harness code set
 * keeps its length, and the refusal carries no `detail` member — its facts ride
 * the bounded summary.
 */
import { describe, expect, test } from "bun:test";
import { runDispatch } from "../../packages/core/src/app/dispatch";
import { ERROR_TABLE, HARNESS_FAILURE_CODES } from "../../packages/core/src/contracts/index";
import { readsFrom } from "../fixtures/dispatch/golden/harness";
import { createDispatchState } from "../fixtures/dispatch/harness";
import { createPropagationHarness } from "../fixtures/harness/propagation-harness";

const DELIVERED_ROW = {
  code: "provider.profile.invalid",
  domainKind: "provider",
  category: "user",
  retryable: false,
  consequence: "not_landed",
  remediationHint:
    "Correct the named profile, tier, seat, chain entry, or pacing value and retry; the profile configuration is validated fail-closed.",
  projectionClass: "user-validation",
  summary: "The provider profile configuration is invalid.",
};

describe("TC-SEATB-ADMIT-003 the vocabulary is unchanged", () => {
  test("the provider.profile.invalid row is verbatim and the table has its delivered size", () => {
    const row = ERROR_TABLE.find((entry) => entry.code === "provider.profile.invalid");
    expect(row).toEqual(DELIVERED_ROW);
    expect(ERROR_TABLE).toHaveLength(230);
  }, 30_000);

  test("the closed harness code set keeps its length and gains no row", () => {
    expect(HARNESS_FAILURE_CODES).toHaveLength(13);
    expect(HARNESS_FAILURE_CODES).not.toContain("provider.profile.invalid");
  }, 30_000);

  test("the refusal carries no detail member and keeps the delivered envelope members", async () => {
    const state = createDispatchState("gh422-vocabulary");
    const harness = createPropagationHarness({ versionVerdict: "inside" });
    const result = await runDispatch({
      store: state.store,
      fenceToken: state.fenceToken,
      harness: harness.port,
      harnessKind: "opencode",
      descriptor: { kind: "host", workDirectory: state.root, environment: [] },
      prompt: "synthetic",
      ref: "GH-422",
      evidenceClass: "production",
      repository: "github.com/owner/repo",
      handoverState: "authoritative",
      nowIso: () => "2026-12-01T00:00:00.000Z",
      newAttemptId: () => "attempt-1",
      newDivergenceId: () => "DIV-1",
      readTruth: async () => readsFrom(),
      nominate: () => ({ ok: true, profile: "delivery" }),
      seatBindingCoverage: () => ({
        ok: false,
        summary: "profile delivery does not bind seat editor (24/25 seats bound; unbound: editor)",
      }),
      claimLease: () => ({ ok: true, leaseId: "lease-1" }),
      releaseLease: () => true,
      phaseLedger: { completed: 0, total: 9, variant: "full" },
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(Object.keys(result.error).sort()).toEqual(["code", "kind", "summary"]);
    expect(result.error).not.toHaveProperty("detail");
    expect(result.error).not.toHaveProperty("eligibility");
  }, 30_000);
});

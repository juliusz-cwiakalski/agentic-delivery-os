/**
 * TC-HARNESS-008 — the declared unsupported mode refuses naming the requested
 * and supported modes before any session; supported modes are admitted
 * (GH-555 AC-05).
 */
import { describe, expect, test } from "bun:test";
import { harnessRefusalDetail, runDispatch } from "../../packages/core/src/app/dispatch";
import { readDispatchAttempts } from "../../packages/core/src/app/dispatch-ledger";
import {
  HARNESS_MODES,
  SUPPORTED_HARNESS_MODES,
} from "../../packages/core/src/contracts/index";
import { readsFrom } from "../fixtures/dispatch/golden/harness";
import { createDispatchState } from "../fixtures/dispatch/harness";
import { createPropagationHarness } from "../fixtures/harness/propagation-harness";

const UNSUPPORTED_MODE = "running-server-client";
const SUPPORTED_CONTROLS = SUPPORTED_HARNESS_MODES;

describe("TC-HARNESS-008 an unavailable mode", () => {
  test("running-server-client refuses with the closed identity naming requested and supported modes", async () => {
    expect(HARNESS_MODES as readonly string[]).toContain(UNSUPPORTED_MODE);
    const harness = createPropagationHarness({ versionVerdict: "inside", mode: UNSUPPORTED_MODE });
    const result = await harness.port.spawn({
      workItemRef: "GH-335",
      prompt: "synthetic",
      descriptor: { kind: "host", workDirectory: "/synthetic", environment: [] },
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("harness.mode.unavailable");
    expect(result.error.summary ?? "").toContain("running-server-client");
    expect(result.error.summary ?? "").toContain("managed-background-service");
    expect(result.error.summary ?? "").toContain("per-invocation-private-server");
    expect(harness.invocations).toHaveLength(0);
  }, 30_000);

  test("the disclosed four-member detail names the requested running-server-client mode", () => {
    const requested = UNSUPPORTED_MODE;
    const detail = harnessRefusalDetail("harness.mode.unavailable", {
      kind: "opencode",
      observedVersion: "2.3.2",
      versionVerdict: "inside",
      mode: requested,
    });
    expect(detail).toEqual({
      kind: "opencode",
      observedVersion: "2.3.2",
      versionVerdict: "inside",
      mode: requested,
    });
    expect(Object.keys(detail ?? {}).sort()).toEqual([
      "kind",
      "mode",
      "observedVersion",
      "versionVerdict",
    ]);
  }, 30_000);

  test("supported managed and per-invocation modes spawn with one invocation", async () => {
    for (const mode of SUPPORTED_CONTROLS) {
      const harness = createPropagationHarness({ versionVerdict: "inside", mode });
      const result = await harness.port.spawn({
        workItemRef: "GH-335",
        prompt: "synthetic",
        descriptor: { kind: "host", workDirectory: "/synthetic", environment: [] },
      });
      expect(result.ok, mode).toBe(true);
      expect(harness.invocations, mode).toHaveLength(1);
    }
  }, 30_000);

  test("an admission refusal claims no lease, starts no child, and appends no record", async () => {
    const state = createDispatchState("mode-refusal");
    let claims = 0;
    const requested = UNSUPPORTED_MODE;
    const result = await runDispatch({
      store: state.store,
      fenceToken: state.fenceToken,
      harness: createPropagationHarness({ versionVerdict: "inside", mode: requested }).port,
      harnessKind: "opencode",
      descriptor: { kind: "host", workDirectory: state.root, environment: [] },
      prompt: "synthetic",
      ref: "GH-335",
      evidenceClass: "production",
      repository: "github.com/owner/repo",
      handoverState: "authoritative",
      nowIso: () => "2026-11-18T10:00:00.000Z",
      newAttemptId: () => "attempt-1",
      newDivergenceId: () => "DIV-1",
      readTruth: async () => readsFrom(),
      claimLease: () => {
        claims += 1;
        return { ok: true, leaseId: "lease-1" };
      },
      releaseLease: () => true,
      phaseLedger: { completed: 0, total: 9, variant: "full" },
      harnessFacts: () => ({
        kind: "opencode",
        observedVersion: "2.3.2",
        versionVerdict: "inside",
        mode: requested,
      }),
      harnessAdmission: async () => ({
        ok: false,
        error: {
          kind: "harness",
          code: "harness.mode.unavailable",
          summary: `requested mode ${requested} is unavailable; supported modes are ${SUPPORTED_HARNESS_MODES.join(", ")}`,
          harness: harnessRefusalDetail("harness.mode.unavailable", {
            kind: "opencode",
            observedVersion: "2.3.2",
            versionVerdict: "inside",
            mode: requested,
          }),
        },
      }),
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("harness.mode.unavailable");
    expect(result.error.harness?.mode).toBe(requested);
    expect(claims).toBe(0);
    expect(readDispatchAttempts(state.store).records).toHaveLength(0);
  }, 30_000);
});

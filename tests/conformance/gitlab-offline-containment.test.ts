/**
 * TC-GLB-CONF-006, TC-GLB-CONF-010 — offline containment, determinism and full
 * capability exercise for the GitLab mock tier.
 */
import { describe, expect, test } from "bun:test";
import { ADAPTER_OPERATIONS } from "@delivery-os/core/contracts";
import {
  CONFORMANCE_ADAPTERS,
  createMockTenantTransport,
  runConformance,
  type ConformanceReport,
} from "@delivery-os/testkit";
import { createCanaryCredentialPort, loadMockTenant } from "./support/fixtures";
import { installChildProcessGuard, installThrowingFetchGuard } from "./support/fixtures";

const gitlab = CONFORMANCE_ADAPTERS.find((entry) => entry.provider === "gitlab");
if (gitlab === undefined) throw new Error("the GitLab registration is missing");

const tenant = loadMockTenant("gitlab");

const runOnce = (runId: string): Promise<ConformanceReport> =>
  runConformance({
    adapters: [gitlab],
    tenants: { gitlab: tenant },
    credentials: createCanaryCredentialPort(),
    transportFactory: () => createMockTenantTransport(tenant),
    nowIso: "2026-12-04T00:00:00Z",
    runId,
    tier: "mock",
  });

describe("TC-GLB-CONF-006 offline containment and determinism", () => {
  test("zero network, zero child and two identical replays", async () => {
    const network = installThrowingFetchGuard();
    const child = installChildProcessGuard();
    try {
      const first = await runOnce("gitlab-offline-containment");
      const second = await runOnce("gitlab-offline-containment");
      expect(network.calls).toEqual([]);
      expect(child.calls).toEqual([]);
      expect(JSON.parse(JSON.stringify(second))).toEqual(JSON.parse(JSON.stringify(first)));
      expect(first.status).toBe("passed");
    } finally {
      child.restore();
      network.restore();
    }
  });
});

describe("TC-GLB-CONF-010 every declared capability exercised offline", () => {
  test("five supported operations execute and five gaps skip with their exact reasons", async () => {
    const report = await runOnce("gitlab-capability-exercise");
    const supported = new Set(gitlab.contract.capabilities.supportedOperations);
    const gaps = new Set(gitlab.contract.capabilities.declaredGaps.map((gap) => gap.operation));
    const byOperation = (operation: string) =>
      report.steps.filter((step) => step.operation === operation);
    for (const operation of ADAPTER_OPERATIONS) {
      if (supported.has(operation)) {
        const executed = byOperation(operation);
        expect(executed.length).toBeGreaterThan(0);
        for (const step of executed) expect(step.status).toBe("executed");
      } else {
        expect(gaps.has(operation)).toBe(true);
        for (const step of byOperation(operation)) {
          expect(step.status).toBe("skipped");
          expect(step.skipKind).toBe("declared-gap");
          expect(step.skipReason).toBe("plan-restriction");
        }
      }
    }
    expect(report.steps.filter((step) => step.status === "failed")).toEqual([]);
    expect(supported.size).toBe(5);
    expect(gaps.size).toBe(5);
  });
});

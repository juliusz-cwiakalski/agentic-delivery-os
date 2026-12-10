/**
 * GH-410 — a 401/403 on a status source keeps the adapter-local `failureClass`
 * (TC-09): status still exits 0, the affected sources carry
 * `failureClass: provider.payload.invalid`, and no failureClass is an error-table
 * identity such as `provider.auth.rejected`, because `get`/`send` are unchanged.
 */
import { describe, expect, test } from "bun:test";
import type { StatusDigest } from "../../packages/core/src/contracts/index";
import { createAdmissionHarness } from "../fixtures/dispatch/admission";

const runStatus = async (status: number) => {
  const harness = createAdmissionHarness({
    label: `gh410-status-${status}-`,
    credential: "resolved",
    transport: { send: async () => ({ status, body: {} }) },
  });
  try {
    const observed = await harness.run(["status", "--json"]);
    return observed.envelope?.data as StatusDigest;
  } finally {
    harness.dispose();
  }
};

describe("TC-09 a status source that answers 401/403 keeps the adapter-local class", () => {
  for (const status of [401, 403]) {
    test(`status exits 0 with failureClass provider.payload.invalid for a ${status} source`, async () => {
      const digest = await runStatus(status);
      expect(digest.schemaVersion).toBe("delivery.status.v1");
      expect(digest.sections).toHaveLength(9);

      const sources = digest.sections.flatMap((section) => section.evidence.sources);
      for (const source of sources) {
        if (source.failureClass !== undefined) {
          expect(source.failureClass).toBe("provider.payload.invalid");
        }
      }
      // The failed tracker/CI reads carry the adapter-local class.
      expect(sources.some((source) => source.failureClass === "provider.payload.invalid")).toBe(
        true,
      );
      // No failureClass is an error-table identity.
      expect(JSON.stringify(digest)).not.toContain("provider.auth.rejected");
    });
  }
});

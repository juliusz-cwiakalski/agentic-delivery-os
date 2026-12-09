/**
 * GH-410 — queue reconcile classifies a tracker credential failure at its
 * declared domain kind (config.credential.missing / provider.auth.rejected) and
 * exits 1 with a source-named refusal, never the adapter-local payload identity
 * at exit 2. Nothing is removed on the failed sweep.
 */
import { describe, expect, test } from "bun:test";
import { RECONCILE_REFS } from "../fixtures/queue/reconcile/cases";
import { createReconcileHarness } from "../fixtures/queue/reconcile/harness";

const errorOf = (text: string): Record<string, unknown> =>
  (JSON.parse(text) as { error: Record<string, unknown> }).error;

const runFailing = async (failureCode: string) => {
  const harness = createReconcileHarness(`gh410-reconcile-${failureCode}`);
  harness.seedEntry({ ref: RECONCILE_REFS.done, priority: 1 });
  harness.program(RECONCILE_REFS.done, { failureCode });
  const run = await harness.run(["queue", "reconcile", "--json"]);
  return { harness, run };
};

describe("GH-410 queue reconcile credential classification", () => {
  test("config.credential.missing exits 1 with the config identity and the source-named refusal", async () => {
    const { harness, run } = await runFailing("config.credential.missing");
    expect(run.exitCode).toBe(1);
    const error = errorOf(run.stdout);
    expect(error.code).toBe("config.credential.missing");
    // The trusted refusal names the operation; the source is absent only because
    // the injected port carries none.
    expect(typeof error.summary).toBe("string");
    expect(String(error.summary)).toContain("queue reconcile");
    expect(String(error.summary)).toContain("credential");
    // Nothing is removed and no record is appended.
    expect(harness.removalRecords()).toHaveLength(0);
    const list = await harness.run(["queue", "list", "--json"]);
    expect(list.stdout).toContain(RECONCILE_REFS.done);
  });

  test("provider.auth.rejected exits 1 with the provider identity", async () => {
    const { harness, run } = await runFailing("provider.auth.rejected");
    expect(run.exitCode).toBe(1);
    const error = errorOf(run.stdout);
    expect(error.code).toBe("provider.auth.rejected");
    expect(String(error.summary)).toContain("queue reconcile");
    expect(harness.removalRecords()).toHaveLength(0);
  });

  test("a non-credential provider failure keeps its delivered exit", async () => {
    const { run } = await runFailing("provider.outage");
    expect(run.exitCode).toBe(2);
    expect(errorOf(run.stdout).code).toBe("provider.outage");
  });
});

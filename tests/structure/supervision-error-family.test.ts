/**
 * TC-SUP-070 — exactly two `supervise` identities are appended and no delivered
 * row changes (GH-295 F-8, AC-F8-1, DEC-6, RSK-6).
 *
 * The snapshot fixture is the delivered table captured before the change; the
 * case proves every pre-existing row byte-identical and in place.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { classifyThrown, resolveAppErrorCode } from "../../packages/cli/src/classify";
import { projectExitCode } from "../../packages/cli/src/projection";
import {
  DOMAIN_KINDS,
  ERROR_TABLE,
  type ErrorTableEntry,
} from "../../packages/core/src/contracts/index";

const ROOT = process.cwd();
const BASELINE = join(ROOT, "tests/fixtures/supervise/error-table-baseline.json");

type BaselineRow = readonly [string, string, string, boolean, string, string, string, string];

const baseline = JSON.parse(readFileSync(BASELINE, "utf8")) as {
  readonly rows: readonly BaselineRow[];
};

const tupleOf = (entry: ErrorTableEntry): BaselineRow => [
  entry.code,
  entry.domainKind,
  entry.category,
  entry.retryable,
  entry.consequence,
  entry.remediationHint,
  entry.projectionClass,
  entry.summary ?? "",
];

const entries = ERROR_TABLE as readonly ErrorTableEntry[];
const superviseRows = entries.filter((entry) => entry.domainKind === "supervise");

describe("TC-SUP-070 the supervise kind declares exactly two rows", () => {
  test("DOMAIN_KINDS gains supervise once", () => {
    expect(DOMAIN_KINDS.filter((kind) => kind === "supervise")).toHaveLength(1);
    // GH-299's `metrics`, GH-346's `install`, GH-434's `change` and GH-521's
    // `message` mount after `supervise`, in that order.
    expect(DOMAIN_KINDS.at(-5)).toBe("supervise");
    expect(DOMAIN_KINDS.at(-4)).toBe("metrics");
    expect(DOMAIN_KINDS.at(-3)).toBe("install");
    expect(DOMAIN_KINDS.at(-2)).toBe("change");
    expect(DOMAIN_KINDS.at(-1)).toBe("message");
  });

  test("exactly two rows carry the declared identity, category, consequence, and projection", () => {
    expect(superviseRows.map((entry) => entry.code).sort()).toEqual([
      "supervise.duplicate-supervision",
      "supervise.evidence-absent",
    ]);
    const duplicate = superviseRows.find(
      (entry) => entry.code === "supervise.duplicate-supervision",
    );
    expect(duplicate).toMatchObject({
      category: "user",
      retryable: true,
      consequence: "not_landed",
      projectionClass: "user-validation",
    });
    const absent = superviseRows.find((entry) => entry.code === "supervise.evidence-absent");
    expect(absent).toMatchObject({
      category: "platform",
      retryable: true,
      consequence: "not_landed",
      projectionClass: "platform-provider",
    });
    for (const row of superviseRows) {
      expect(row.remediationHint.length).toBeGreaterThan(0);
      expect((row.summary ?? "").length).toBeGreaterThan(0);
    }
  });

  test("every delivered row is byte-identical to the captured baseline and in place", () => {
    expect(baseline.rows).toHaveLength(150);
    // The captured baseline includes GH-335's four harness rows; it predates
    // GH-299's `metrics` row, the two supervise rows, GH-346's ten install
    // rows, GH-349's three additive rows (the two `merge` rows and the one
    // `lint` row), and GH-350's three provider rows inserted INSIDE the provider
    // block. The comparison excludes those additive identities and compares the
    // remaining rows positionally, so every baseline row must still be present,
    // byte-identical, and in its delivered relative order.
    const NEW_PROVIDER_CODES = new Set([
      "provider.peak.zone-unknown",
      "provider.budget.exceeded",
      "provider.migrate.refused",
    ]);
    const NEW_GH349_CODES = new Set([
      "lint.phases.divergent",
      "merge.mergeability-unknown",
      "merge.sync-required",
    ]);
    // GH-366 adds the three refusal-identity rows (excluded like the other
    // additive sets, so the positional comparison stays against the capture).
    const NEW_GH366_CODES = new Set([
      "merge.branch-unresolved",
      "merge.request-unresolved",
      "merge.work-item-unresolved",
    ]);
    // GH-413 adds the one owner-authorised dispatch pre-session refusal row.
    const NEW_GH413_CODES = new Set(["dispatch.resume-parked"]);
    // GH-412 adds the three admission/refusal rows; the captured baseline is
    // never edited for an additive row.
    const NEW_GH412_CODES = new Set([
      "queue.budget-unmet",
      "queue.sync-budget-exhausted",
      "dispatch.multi-repository-unsupported",
    ]);
    // GH-445 adds the landing-subject refusal row; it is excluded like the
    // other additive sets so the positional comparison stays against the
    // pre-change capture.
    const NEW_GH445_CODES = new Set(["merge.landing-subject-unusable"]);
    // GH-426 adds the one not-observed resume refusal row; it is excluded like
    // the other additive sets so the positional comparison stays against the
    // pre-change capture (review F-2).
    const NEW_GH426_CODES = new Set(["dispatch.resume-not-started"]);
    // GH-496 adds the two delivery-metadata refusal rows; excluded like the
    // other additive sets so the positional comparison stays against the
    // pre-change capture.
    const NEW_GH496_CODES = new Set([
      "merge.landing-metadata-divergent",
      "merge.delivery-metadata-unreadable",
    ]);
    // GH-489 adds the two state-service refusal rows; they are excluded like
    // the other additive sets so the positional comparison stays against the
    // pre-change capture.
    const NEW_GH489_CODES = new Set(["state.service.unavailable", "state.service.at-seq"]);
    // GH-490 appends the async-outbox bound row; it is excluded like the other
    // additive sets so the positional comparison stays against the pre-change
    // capture.
    const NEW_GH490_CODES = new Set(["state.outbox.full"]);
    // GH-439 appends the hard-locked commit path refusal row; it is excluded
    // like the other additive sets so the positional comparison stays against
    // the pre-change capture.
    const NEW_GH439_CODES = new Set(["commit.path.hard-locked"]);
    const baselineCodes = new Set(baseline.rows.map((row) => row[0]));
    const live = entries.filter(
      (entry) =>
        entry.domainKind !== "supervise" &&
        entry.domainKind !== "metrics" &&
        entry.domainKind !== "install" &&
        entry.domainKind !== "change" &&
        entry.domainKind !== "message" &&
        !NEW_PROVIDER_CODES.has(entry.code) &&
        !NEW_GH349_CODES.has(entry.code) &&
        !NEW_GH366_CODES.has(entry.code) &&
        !NEW_GH413_CODES.has(entry.code) &&
        !NEW_GH412_CODES.has(entry.code) &&
        !NEW_GH445_CODES.has(entry.code) &&
        !NEW_GH426_CODES.has(entry.code) &&
        !NEW_GH496_CODES.has(entry.code) &&
        !NEW_GH489_CODES.has(entry.code) &&
        !NEW_GH490_CODES.has(entry.code) &&
        !NEW_GH439_CODES.has(entry.code),
    );
    expect(live).toHaveLength(150);
    expect(live.map(tupleOf)).toEqual(baseline.rows.map((row) => [...row]));
    for (const row of baseline.rows) {
      const found = entries.find((entry) => entry.code === row[0]);
      expect(found, row[0]).toBeDefined();
      if (found !== undefined) expect(tupleOf(found), row[0]).toEqual([...row]);
    }
    expect(entries.map((entry) => entry.code).filter((code) => baselineCodes.has(code))).toEqual(
      baseline.rows.map((row) => row[0]),
    );
    expect(
      entries.filter((entry) => NEW_PROVIDER_CODES.has(entry.code)).map((entry) => entry.code),
    ).toEqual([...NEW_PROVIDER_CODES]);
    expect(
      entries
        .filter((entry) => NEW_GH349_CODES.has(entry.code))
        .map((entry) => entry.code)
        .sort(),
    ).toEqual([...NEW_GH349_CODES].sort());
    // The tail keeps its delivered order: the two supervise rows, the one
    // metrics row, the ten install rows, the change kind's twenty-seven rows
    // (GH-434's nine, GH-435's sixteen, GH-436's one time-refusal row and
    // GH-544's one impact-refusal row), and the message kind's twenty rows.
    expect(entries.slice(-60).map((entry) => entry.domainKind)).toEqual([
      "supervise",
      "supervise",
      "metrics",
      ...new Array(10).fill("install"),
      ...new Array(27).fill("change"),
      ...new Array(20).fill("message"),
    ]);
  });

  test("the identity is exact — no family or prefix widening", () => {
    for (const code of [
      "supervise.duplicate",
      "supervise.evidence",
      "supervise.duplicate-supervisions",
      "supervise.evidence-absent.extra",
      "supervise.a.b",
    ]) {
      expect(resolveAppErrorCode(code).ok, code).toBe(false);
      expect(classifyThrown({ kind: "supervise", code }).code, code).toBe("fallback.internal");
    }
    expect(resolveAppErrorCode("supervise.duplicate-supervision").ok).toBe(true);
    expect(resolveAppErrorCode("supervise.evidence-absent").ok).toBe(true);
    expect(() => classifyThrown({ kind: "supervise" })).not.toThrow();
  });

  test("the exit projection is the declared one", () => {
    const duplicate = resolveAppErrorCode("supervise.duplicate-supervision");
    const absent = resolveAppErrorCode("supervise.evidence-absent");
    if (!duplicate.ok || !absent.ok) throw new Error("supervise identities must resolve");
    expect(projectExitCode(duplicate.entry.projectionClass)).toBe(1);
    expect(projectExitCode(absent.entry.projectionClass)).toBe(2);
    expect(duplicate.entry.retryable).toBe(true);
    expect(absent.entry.retryable).toBe(true);
  });
});

describe("TC-SUP-072 (structure half) the reuse outcomes contribute no supervise identity", () => {
  test("containment, state, and single-flight identities resolve outside the supervise kind", () => {
    for (const code of ["fallback.invocation", "state.store.torn", "queue.single-flight"]) {
      const resolution = resolveAppErrorCode(code);
      expect(resolution.ok, code).toBe(true);
      if (!resolution.ok) continue;
      expect(resolution.entry.domainKind, code).not.toBe("supervise");
    }
  });

  test("the supervise kind declares exactly the two identities (no reuse member)", () => {
    expect(
      (ERROR_TABLE as readonly ErrorTableEntry[])
        .filter((entry) => entry.domainKind === "supervise")
        .map((entry) => entry.code)
        .sort(),
    ).toEqual(["supervise.duplicate-supervision", "supervise.evidence-absent"]);
  });
});

/* ------------------------- GH-375 TC-MIG-036 ------------------------------ */

describe("GH-375 TC-MIG-036 the migration identity and exit carrier are closed", () => {
  const migrationRow = (ERROR_TABLE as readonly ErrorTableEntry[]).find(
    (entry) => entry.code === "provider.migrate.refused",
  );

  test("the identity row keeps its category, retryability, consequence, projection, summary and hint", () => {
    expect(migrationRow).toMatchObject({
      domainKind: "provider",
      category: "user",
      retryable: false,
      consequence: "not_landed",
      projectionClass: "user-validation",
    });
    expect(migrationRow?.summary?.length ?? 0).toBeGreaterThan(0);
    expect(migrationRow?.remediationHint).toContain("Read the named reason, file, and line");
  });

  test("the projection classes are the delivered carrier and no exit literal enters the migrate path", () => {
    expect(projectExitCode("user-validation")).toBe(1);
    expect(projectExitCode("success")).toBe(0);
    const command = readFileSync(join(ROOT, "packages/cli/src/commands/provider.ts"), "utf8");
    expect(command).not.toMatch(/return\s+[012]\b/u);
    const edge = readFileSync(join(ROOT, "packages/cli/src/edge.ts"), "utf8");
    const start = edge.indexOf("migrate: async");
    const end = edge.indexOf("simulate: async", start);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    expect(edge.slice(start, end)).not.toMatch(/return\s+[012]\b/u);
  });
});

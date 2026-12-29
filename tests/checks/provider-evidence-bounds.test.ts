/**
 * TC-PROV-049/040 — bounded, closed-allowlist evidence and no unbounded field.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  ANNOUNCEMENT_EVIDENCE_FIELDS,
  type AnnouncementCode,
  PARK_EVIDENCE_FIELDS,
  PROVIDER_EVIDENCE_MAX_BYTES,
  PROVIDER_EVIDENCE_MAX_FIELDS,
  type ProviderAnnouncementEvidence,
  type ProviderParkEvidence,
} from "../../packages/core/src/contracts/index";
import { evaluateBudgets } from "../../packages/core/src/provider/budgets";
import {
  announcementEvidence,
  createParkRecord,
  projectParkEvidence,
} from "../../packages/core/src/provider/parks";

const ROOT = process.cwd();
const fixture = (name: string): unknown =>
  JSON.parse(readFileSync(join(ROOT, "tests/fixtures/provider/evidence", name), "utf8")) as unknown;

/** Validate one evidence object against a closed allowlist and the bounds. */
export const evidenceFailures = (
  evidence: Readonly<Record<string, unknown>>,
  allowlist: readonly string[],
): string[] => {
  const failures: string[] = [];
  const keys = Object.keys(evidence);
  if (keys.length > PROVIDER_EVIDENCE_MAX_FIELDS) failures.push(`too many fields: ${keys.length}`);
  if (Buffer.byteLength(JSON.stringify(evidence), "utf8") > PROVIDER_EVIDENCE_MAX_BYTES) {
    failures.push("serialized evidence exceeds 1024 bytes");
  }
  for (const key of keys) {
    if (!allowlist.includes(key)) failures.push(`unknown evidence key ${key}`);
  }
  return failures;
};

const parkAllowlist = (fixture("park-allowlist.json") as { fields: string[] }).fields;
const announcementAllowlist = (fixture("announcement-allowlist.json") as { fields: string[] })
  .fields;

describe("TC-PROV-049 evidence bounds and closed allowlists", () => {
  test("maximum evidence is inside both bounds", () => {
    const max = fixture("max-evidence.json") as {
      readonly park: Record<string, unknown>;
      readonly announcement: Record<string, unknown>;
    };
    expect(evidenceFailures(max.park, parkAllowlist)).toEqual([]);
    expect(evidenceFailures(max.announcement, announcementAllowlist)).toEqual([]);
    expect(Object.keys(max.park)).toHaveLength(17);
    expect(Object.keys(max.announcement)).toHaveLength(20);
    expect(PROVIDER_EVIDENCE_MAX_BYTES).toBe(1024);
    expect(PROVIDER_EVIDENCE_MAX_FIELDS).toBe(20);
  });

  test("one byte/field over and an unknown key are rejected by name", () => {
    const over = evidenceFailures(
      fixture("over-bound-evidence.json") as Record<string, unknown>,
      announcementAllowlist,
    );
    expect(over.join("\n")).toContain("exceeds 1024 bytes");
    const unknown = evidenceFailures(
      fixture("unknown-key-evidence.json") as Record<string, unknown>,
      announcementAllowlist,
    );
    expect(unknown.join("\n")).toContain("unknown evidence key rawBody");
  });

  test("the two allowlists are the closed seventeen and twenty fields", () => {
    expect(PARK_EVIDENCE_FIELDS).toEqual(parkAllowlist);
    expect(ANNOUNCEMENT_EVIDENCE_FIELDS).toEqual(announcementAllowlist);
    expect(PARK_EVIDENCE_FIELDS).toHaveLength(17);
    expect(ANNOUNCEMENT_EVIDENCE_FIELDS).toHaveLength(20);
  });

  test("announcement evidence filters unknown keys and the bounds still reject", () => {
    const raw = {
      providerName: "zai-coding-plan",
      announcementCode: "provider.peak.parked",
      rawBody: "CANARY-RAW-BODY",
      authorization: "Bearer CANARY",
    } as unknown as ProviderAnnouncementEvidence;
    const projected = announcementEvidence(raw);
    expect(Object.keys(projected).sort()).toEqual(["announcementCode", "providerName"]);
    expect(JSON.stringify(projected)).not.toContain("CANARY");
    expect(evidenceFailures(projected, announcementAllowlist)).toEqual([]);

    const overBound = {
      providerName: "zai-coding-plan",
      rawBody: "CANARY-RAW-BODY",
      failureClass: "x".repeat(1100),
    } as unknown as ProviderAnnouncementEvidence;
    const bounded = announcementEvidence(overBound);
    expect(Object.hasOwn(bounded, "rawBody")).toBe(false);
    expect(evidenceFailures(bounded, announcementAllowlist).join("\n")).toContain(
      "exceeds 1024 bytes",
    );
  });

  test("no unbounded array or object is admitted by the field contract", () => {
    const park: ProviderParkEvidence = { conditionKinds: ["peak-window"] };
    const announcement: ProviderAnnouncementEvidence = {
      ...park,
      announcementCode: "provider.peak.parked" as AnnouncementCode,
    };
    expect(Object.keys(park).every((key) => parkAllowlist.includes(key))).toBe(true);
    expect(Object.keys(announcement).every((key) => announcementAllowlist.includes(key))).toBe(
      true,
    );
  });
});

const allowlistFixture = (name: string): string[] => (fixture(name) as { fields: string[] }).fields;

describe("GH-350 TC-BUD-015 the five budget fields and the stated arithmetic", () => {
  test("the allowlist constants and the stated arithmetic are exactly 17 and 20", () => {
    const park = allowlistFixture("park-allowlist.json");
    const announcement = allowlistFixture("announcement-allowlist.json");
    expect(park).toEqual(PARK_EVIDENCE_FIELDS);
    expect(announcement).toEqual(ANNOUNCEMENT_EVIDENCE_FIELDS);
    // Eight delivered base fields + timezone + the five budget fields + days + two limit fields.
    expect(PARK_EVIDENCE_FIELDS).toHaveLength(8 + 1 + 5 + 1 + 2);
    // The announcement list spreads the park list and adds three.
    expect(ANNOUNCEMENT_EVIDENCE_FIELDS).toHaveLength(8 + 1 + 5 + 1 + 2 + 3);
    expect(PARK_EVIDENCE_FIELDS.filter((field) => field.startsWith("budget"))).toEqual([
      "budgetName",
      "budgetScope",
      "budgetBasis",
      "budgetMeasured",
      "budgetCeiling",
    ]);
  });

  test("a crossing's evidence is the five fields within both bounds, with the declared types", () => {
    const now = Date.UTC(2026, 0, 1, 12, 0, 0);
    const evaluation = evaluateBudgets({
      budgets: {
        "daily-spend-with-a-long-but-bounded-name": {
          enabled: true,
          scope: "window",
          basis: "cost",
          ceiling: 40.5,
          windowSeconds: 86_400,
        },
      },
      read: {
        status: "measured",
        totals: [
          {
            scopeKey: "daily-spend-with-a-long-but-bounded-name",
            cost: 40.5,
            tokens: 1_000_000,
            newestAtMs: now - 3_600_000,
            sparse: true,
          },
        ],
      },
      nowMs: now,
    });
    const outcome = evaluation.outcomes["daily-spend-with-a-long-but-bounded-name"];
    expect(outcome?.status).toBe("parked");
    if (outcome === undefined) return;
    expect(evidenceFailures(outcome.evidence, parkAllowlist)).toEqual([]);
    expect(outcome.evidence).toMatchObject({
      budgetName: "daily-spend-with-a-long-but-bounded-name",
      budgetScope: "window",
      budgetBasis: "cost",
      budgetMeasured: 40.5,
      budgetCeiling: 40.5,
    });
    const announcement = announcementEvidence({
      ...outcome.evidence,
      announcementCode: "provider.budget.parked",
    });
    expect(evidenceFailures(announcement, announcementAllowlist)).toEqual([]);
    expect(announcement.announcementCode).toBe("provider.budget.parked");
  });
});

describe("GH-350 TC-CONFORM-004 the maximal object is constructed, never inferred", () => {
  const MAX = (): {
    readonly park: Record<string, unknown>;
    readonly announcement: Record<string, unknown>;
  } =>
    fixture("max-evidence.json") as {
      readonly park: Record<string, unknown>;
      readonly announcement: Record<string, unknown>;
    };

  test("the constructed maximal park is 17 fields and the maximal announcement 20", () => {
    const max = MAX();
    expect(Object.keys(max.park).sort()).toEqual([...PARK_EVIDENCE_FIELDS].sort());
    expect(Object.keys(max.announcement).sort()).toEqual([...ANNOUNCEMENT_EVIDENCE_FIELDS].sort());
    expect(evidenceFailures(max.park, PARK_EVIDENCE_FIELDS)).toEqual([]);
    expect(evidenceFailures(max.announcement, ANNOUNCEMENT_EVIDENCE_FIELDS)).toEqual([]);
    // Every field beyond the eight delivered base fields is one of the six additions.
    const base = [
      "providerName",
      "chainName",
      "conditionKinds",
      "waitSeconds",
      "resetEpochMs",
      "httpStatus",
      "failureClass",
      "credentialRefName",
    ];
    const additions = Object.keys(max.park).filter((key) => !base.includes(key));
    expect(additions).toEqual([
      "timezone",
      "budgetName",
      "budgetScope",
      "budgetBasis",
      "budgetMeasured",
      "budgetCeiling",
      "days",
      "limitType",
      "limitPercentage",
    ]);
  });

  test("a standalone budget park is not the maximal fixture: no timezone, within thirteen", () => {
    const now = Date.UTC(2026, 0, 1, 12, 0, 0);
    const evaluation = evaluateBudgets({
      budgets: {
        daily: { enabled: true, scope: "window", basis: "cost", ceiling: 40, windowSeconds: 3600 },
      },
      read: {
        status: "measured",
        totals: [{ scopeKey: "daily", cost: 40, tokens: 0, newestAtMs: now - 60_000 }],
      },
      nowMs: now,
    });
    const outcome = evaluation.outcomes.daily;
    if (outcome === undefined || outcome.status !== "parked") throw new Error("expected a park");
    const emitted = createParkRecord({
      subjectKind: "provider",
      subjectName: "zai-coding-plan",
      cause: "budget-exhausted",
      conditions: ["budget-exhausted"],
      createdAtMs: now,
      expiresAtMs: outcome.expiresAtMs,
      evidence: outcome.evidence,
    });
    const evidence = projectParkEvidence(emitted.evidence);
    expect(Object.hasOwn(evidence, "timezone")).toBe(false);
    const thirteen = PARK_EVIDENCE_FIELDS.filter((field) => field !== "timezone");
    expect(Object.keys(evidence).every((key) => thirteen.includes(key))).toBe(true);
    expect(Object.keys(evidence).length).toBeLessThanOrEqual(13);
    for (const field of [
      "budgetName",
      "budgetScope",
      "budgetBasis",
      "budgetMeasured",
      "budgetCeiling",
    ]) {
      expect(evidence).toHaveProperty(field);
    }
  });

  test("a peak park carries no budget field and does not reach the maximal set", () => {
    const peak = {
      providerName: "zai-coding-plan",
      conditionKinds: ["peak-window"],
      waitSeconds: 3599,
      timezone: "Europe/Berlin",
    };
    expect(evidenceFailures(peak, PARK_EVIDENCE_FIELDS)).toEqual([]);
    expect(Object.keys(peak).length).toBeLessThan(14);
    expect(Object.keys(peak).some((key) => key.startsWith("budget"))).toBe(false);
  });

  test("a 1025-byte and a 21-field evidence each fail by name", () => {
    const max = MAX();
    const overBytes = { ...max.announcement, failureClass: "x".repeat(1100) };
    expect(evidenceFailures(overBytes, ANNOUNCEMENT_EVIDENCE_FIELDS).join("\n")).toContain(
      "exceeds 1024 bytes",
    );
    const manyFields: Record<string, string> = {};
    for (let index = 0; index < 21; index += 1) manyFields[`field${index}`] = "x";
    expect(evidenceFailures(manyFields, ANNOUNCEMENT_EVIDENCE_FIELDS).join("\n")).toContain(
      "too many fields: 21",
    );
    expect(PARK_EVIDENCE_FIELDS).toHaveLength(17);
    expect(PARK_EVIDENCE_FIELDS).not.toHaveLength(16);
    expect(ANNOUNCEMENT_EVIDENCE_FIELDS).toHaveLength(20);
    expect(ANNOUNCEMENT_EVIDENCE_FIELDS).not.toHaveLength(18);
  });
});

/**
 * GH-350 m4 (review remediation) — the bounded readers stat the path before
 * reading it. An oversized file is refused from its size and its text is never
 * allocated; the post-read check remains as defence in depth for facts that
 * cannot supply a size.
 */
describe("GH-350 m4 the bounded readers size-check before reading", () => {
  test("an oversized simulate fixture is refused without a read", async () => {
    const { readProviderSimulateFixture } = await import(
      "../../packages/adapters/src/file/provider-simulate-fixture"
    );
    const { PROVIDER_SIMULATE_FIXTURE_MAX_BYTES } = await import(
      "../../packages/core/src/contracts/index"
    );
    let reads = 0;
    const result = readProviderSimulateFixture({
      path: "/bounded/fixture.json",
      fs: {
        exists: () => true,
        size: () => PROVIDER_SIMULATE_FIXTURE_MAX_BYTES + 1,
        readText: () => {
          reads += 1;
          throw new Error("an oversized fixture must not be read");
        },
      },
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.field).toBe("size");
      expect(result.summary).toContain(String(PROVIDER_SIMULATE_FIXTURE_MAX_BYTES));
    }
    expect(reads).toBe(0);
  });

  test("an oversized migration source is a skip without a read, and the post-read check still guards", async () => {
    const { readProviderMigrateSources } = await import(
      "../../packages/adapters/src/file/provider-migrate-source"
    );
    const { PROVIDER_MIGRATE_SOURCE_MAX_BYTES } = await import(
      "../../packages/core/src/contracts/index"
    );
    let reads = 0;
    const sized = readProviderMigrateSources({
      homeDirectory: "/bounded/home",
      profilesDir: "/bounded/profiles",
      fs: {
        exists: () => true,
        readDirectory: () => ["zai.sh"],
        size: () => PROVIDER_MIGRATE_SOURCE_MAX_BYTES + 1,
        readText: () => {
          reads += 1;
          throw new Error("an oversized source must not be read");
        },
      },
    });
    expect(sized.ok).toBe(true);
    if (sized.ok) {
      expect(sized.states).toEqual([
        {
          kind: "profiles",
          path: "/bounded/profiles/zai.sh",
          state: "skipped",
          reason: "oversized-source",
        },
        {
          kind: "hook",
          path: "(no prior identity declared)",
          state: "absent",
        },
      ]);
      expect(sized.skips[0]?.reason).toBe("oversized-source");
      expect(sized.skips[0]?.summary).toContain(String(PROVIDER_MIGRATE_SOURCE_MAX_BYTES));
    }
    expect(reads).toBe(0);

    const unsized = readProviderMigrateSources({
      homeDirectory: "/bounded/home",
      profilesDir: "/bounded/profiles",
      fs: {
        exists: () => true,
        readDirectory: () => ["zai.sh"],
        readText: () => "A".repeat(PROVIDER_MIGRATE_SOURCE_MAX_BYTES + 1),
      },
    });
    expect(unsized.ok).toBe(true);
    if (unsized.ok) expect(unsized.skips[0]?.reason).toBe("oversized-source");
  });
});

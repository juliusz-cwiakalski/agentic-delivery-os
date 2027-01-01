/**
 * GH-442 conflict-audit suites: the vocabulary closure, the pure audit fold
 * (declared-path drift, false-parallel classification, the design-pack rate
 * arithmetic with the zero-denominator absence, falseSerialize outside the
 * rate) and the counted-omission bounds, moved verbatim from the coder's
 * contract-scope-bridge additions when the cross-lane hard lock moved the
 * suite onto this new file (remediation for the commit.path.hard-locked
 * refusal; content unchanged beyond the file move).
 */
import { describe, expect, test } from "bun:test";
import {
  RETRO_CONFLICT_AUDIT_ABSENCE_REASONS,
  RETRO_CONFLICT_AUDIT_MAX_DIFF_PATHS,
  RETRO_CONFLICT_AUDIT_ROW_OUTCOMES,
  RETRO_CONFLICT_AUDIT_SCHEMA_VERSION,
} from "../../packages/core/src/contracts/index";
import {
  compileContractScope,
  evaluateContractConflict,
  retroConflictAuditFold,
  type RetroConflictAuditAuditedChange,
  type RetroConflictAuditPayload,
  type RetroConflictAuditPeerChange,
  type RetroConflictAuditPeerRow,
  type RetroConflictAuditVerdictRow,
} from "../../packages/core/src/domain/index";

describe("GH-442 conflict-audit vocabulary closure", () => {
  test("the schema identity, the diff cap and the two closed sets are declared", () => {
    expect(RETRO_CONFLICT_AUDIT_SCHEMA_VERSION).toBe("delivery.retro.conflict-audit.v1");
    expect(RETRO_CONFLICT_AUDIT_MAX_DIFF_PATHS).toBe(500);
    expect([...RETRO_CONFLICT_AUDIT_ABSENCE_REASONS]).toEqual([
      "contract-unreadable",
      "diff-unavailable",
      "landed-head-unavailable",
      "store-unreadable",
    ]);
    expect([...RETRO_CONFLICT_AUDIT_ROW_OUTCOMES]).toEqual([
      "confirmed",
      "mispredicted",
      "absence",
    ]);
  }, 30_000);

  test("the payload and row types accept complete, drift and absence shapes", () => {
    const payload = {
      schemaVersion: RETRO_CONFLICT_AUDIT_SCHEMA_VERSION,
      audited: { ref: "GH-442", base: "main-tools", landedHead: "a1b2c3d", contractRevision: 6 },
      declaredPathAudit: {
        undeclared: ["packages/core/src/domain/new-module.ts"],
        unmodifiedDeclared: [],
      },
      rows: [
        {
          outcome: "absence" as const,
          ref: "GH-443",
          absenceReason: "contract-unreadable" as const,
        },
      ],
      coverage: { discovered: 2, carriers: 0, withoutVerdict: 1, absenceRows: 1, truncated: 0 },
      falseSerialize: 0,
      diffPathsOmitted: 0,
      mispredictionRate: 1,
      mispredicted: true,
      learningSignal: { collisionPaths: [], falseParallelPairs: [] },
    } satisfies RetroConflictAuditPayload;
    expect(payload.audited.landedHead).toBe("a1b2c3d");
    expect(payload.coverage.discovered).toBe(2);
    const mispredictedRow: RetroConflictAuditPeerRow = {
      outcome: "mispredicted",
      ref: "GH-444",
      prediction: {
        verdict: "parallel",
        conflictClass: "disjoint",
        lockClass: "none",
        reason: "no-overlap",
      },
      actualSharedPaths: ["packages/core/src/domain/new-module.ts"],
    };
    expect(mispredictedRow.outcome).toBe("mispredicted");
    const confirmedRow: RetroConflictAuditPeerRow = {
      outcome: "confirmed",
      ref: "GH-445",
      prediction: {
        verdict: "serialize",
        conflictClass: "write-overlap",
        lockClass: "hard",
        reason: "hard-lock",
      },
      actualSharedPaths: ["pnpm-lock.yaml"],
    };
    expect(confirmedRow.prediction.verdict).toBe("serialize");
  }, 30_000);
});

describe("GH-442 pure conflict-audit fold", () => {
  const REPO = "github.com/example/audit";

  const audited: RetroConflictAuditAuditedChange = {
    ref: "GH-442",
    base: "main-tools",
    landedHead: "a1b2c3d",
    revision: 6,
    work: {
      phases: [
        {
          paths: [
            {
              path: "packages/core/src/contracts/retro-conflict-audit.ts",
              access: "write",
              edit: "add",
            },
            { path: "packages/core/src/contracts/index.ts", access: "write", edit: "modify" },
            { path: "tests/structure/inventory.json", access: "write", edit: "modify" },
          ],
        },
      ],
    },
    changedPaths: [
      "packages/core/src/contracts/retro-conflict-audit.ts",
      "packages/core/src/contracts/index.ts",
      "packages/core/src/domain/undeclared-new.ts",
    ],
  };

  const driftFreeAudited: RetroConflictAuditAuditedChange = {
    ...audited,
    changedPaths: [
      "packages/core/src/contracts/retro-conflict-audit.ts",
      "packages/core/src/contracts/index.ts",
    ],
  };

  const confirmedPeer = (ref: string, storedWriteAt: string): RetroConflictAuditPeerChange => ({
    ref,
    storedWriteAt,
    work: {
      phases: [
        {
          paths: [
            { path: `packages/adapters/src/git/peer-${ref}.ts`, access: "write", edit: "add" },
          ],
        },
      ],
    },
    landedHead: `head-${ref}`,
    changedPaths: [`packages/adapters/src/git/peer-${ref}.ts`],
  });

  const completeRowOf = (
    rows: readonly RetroConflictAuditPeerRow[],
    ref: string,
  ): RetroConflictAuditVerdictRow => {
    const row = rows.find((entry) => entry.ref === ref);
    if (row === undefined || row.outcome === "absence") {
      throw new Error(`expected a complete verdict row for ${ref}`);
    }
    return row;
  };

  test("TC-03 drift: undeclared and unmodifiedDeclared, mispredicted from drift alone, learning fields carried", () => {
    const payload = retroConflictAuditFold({ audited, peers: [] });
    expect(payload.schemaVersion).toBe("delivery.retro.conflict-audit.v1");
    expect(payload.audited).toEqual({
      ref: "GH-442",
      base: "main-tools",
      landedHead: "a1b2c3d",
      contractRevision: 6,
    });
    expect(payload.declaredPathAudit).toEqual({
      undeclared: ["packages/core/src/domain/undeclared-new.ts"],
      unmodifiedDeclared: ["tests/structure/inventory.json"],
    });
    expect(payload.rows).toEqual([]);
    expect(payload.mispredicted).toBe(true);
    expect(payload.mispredictionRate).toBe(1);
    expect(payload.coverage).toEqual({
      discovered: 1,
      carriers: 1,
      withoutVerdict: 0,
      absenceRows: 0,
      truncated: 0,
    });
    expect(payload.falseSerialize).toBe(0);
    expect(payload.diffPathsOmitted).toBe(0);
    expect(payload.learningSignal).toEqual({
      collisionPaths: ["packages/core/src/domain/undeclared-new.ts"],
      falseParallelPairs: [],
    });
    expect(retroConflictAuditFold({ audited, peers: [] })).toEqual(payload);
  }, 30_000);

  test("TC-03 false parallel: prediction byte-equal to the delivered evaluator, rate and pairs name the shared path", () => {
    const peer: RetroConflictAuditPeerChange = {
      ref: "GH-443",
      storedWriteAt: "2026-12-31T10:00:00Z",
      work: {
        phases: [
          {
            paths: [
              { path: "packages/adapters/src/git/landed-diff.ts", access: "write", edit: "add" },
            ],
          },
        ],
      },
      landedHead: "b2c3d4e",
      changedPaths: [
        "packages/adapters/src/git/landed-diff.ts",
        "packages/core/src/contracts/index.ts",
      ],
    };
    const payload = retroConflictAuditFold({
      audited: driftFreeAudited,
      peers: [peer],
      repository: REPO,
    });
    const prediction = evaluateContractConflict(
      compileContractScope({
        ref: "GH-442",
        revision: 6,
        work: driftFreeAudited.work,
        repository: REPO,
      }),
      compileContractScope({
        ref: "GH-443",
        work: peer.work,
        repository: REPO,
        storedWriteAt: "2026-12-31T10:00:00Z",
      }),
    );
    expect(prediction).toMatchObject({
      verdict: "parallel",
      conflictClass: "disjoint",
      reason: "no-overlap",
    });
    const row = completeRowOf(payload.rows, "GH-443");
    expect(row.outcome).toBe("mispredicted");
    expect(row.prediction).toEqual({
      verdict: prediction.verdict,
      conflictClass: prediction.conflictClass,
      lockClass: prediction.lockClass,
      reason: prediction.reason,
    });
    expect(row.actualSharedPaths).toEqual(["packages/core/src/contracts/index.ts"]);
    expect(payload.mispredictionRate).toBe(0.5);
    expect(payload.mispredicted).toBe(true);
    expect(payload.falseSerialize).toBe(0);
    expect(payload.learningSignal.falseParallelPairs).toEqual([
      { peer: "GH-443", sharedPaths: ["packages/core/src/contracts/index.ts"] },
    ]);
    expect(payload.learningSignal.collisionPaths).toEqual(["packages/core/src/contracts/index.ts"]);
    expect(payload.coverage).toEqual({
      discovered: 2,
      carriers: 2,
      withoutVerdict: 0,
      absenceRows: 0,
      truncated: 0,
    });
  }, 30_000);

  test("TC-05 rate: exact 4-decimal share, drift-only above zero, zero-denominator null, falseSerialize outside the rate, counted omission", () => {
    const rounded = retroConflictAuditFold({
      audited,
      peers: [
        confirmedPeer("GH-450", "2026-12-30T10:00:00Z"),
        confirmedPeer("GH-451", "2026-12-30T11:00:00Z"),
        confirmedPeer("GH-452", "2026-12-30T12:00:00Z"),
        confirmedPeer("GH-453", "2026-12-30T13:00:00Z"),
        {
          ref: "GH-454",
          storedWriteAt: "2026-12-30T14:00:00Z",
          work: {
            phases: [
              {
                paths: [
                  {
                    path: "packages/adapters/src/git/landed-diff.ts",
                    access: "write",
                    edit: "add",
                  },
                ],
              },
            ],
          },
          landedHead: "head-GH-454",
          changedPaths: [
            "packages/adapters/src/git/landed-diff.ts",
            "packages/core/src/contracts/index.ts",
          ],
        },
      ],
      repository: REPO,
    });
    expect(rounded.mispredictionRate).toBe(0.3333);
    expect(rounded.mispredicted).toBe(true);

    const driftOnly = retroConflictAuditFold({
      audited,
      peers: [confirmedPeer("GH-460", "2026-12-30T15:00:00Z")],
      repository: REPO,
    });
    expect(driftOnly.mispredictionRate).toBe(0.5);
    expect(driftOnly.mispredicted).toBe(true);

    const auditedNoDiff: RetroConflictAuditAuditedChange = {
      ref: audited.ref,
      base: audited.base,
      landedHead: audited.landedHead,
      revision: audited.revision,
      work: audited.work,
    };
    const noData = retroConflictAuditFold({ audited: auditedNoDiff, peers: [] });
    expect(noData.declaredPathAudit).toBeUndefined();
    expect(noData.auditedAbsenceReason).toBe("diff-unavailable");
    expect(noData.mispredictionRate).toBeNull();
    expect(noData.mispredicted).toBe(false);

    const serializePeer: RetroConflictAuditPeerChange = {
      ref: "GH-470",
      storedWriteAt: "2026-12-30T16:00:00Z",
      work: {
        phases: [
          {
            paths: [{ path: "tests/structure/inventory.json", access: "write", edit: "modify" }],
          },
        ],
      },
      landedHead: "head-GH-470",
      changedPaths: ["tests/fixtures/other/only-peer-touches.ts"],
    };
    const falseSerializeCase = retroConflictAuditFold({
      audited: driftFreeAudited,
      peers: [serializePeer],
      repository: REPO,
    });
    const serializeRow = completeRowOf(falseSerializeCase.rows, "GH-470");
    expect(serializeRow.outcome).toBe("mispredicted");
    expect(serializeRow.prediction.verdict).toBe("serialize");
    expect(serializeRow.actualSharedPaths).toEqual([]);
    expect(falseSerializeCase.falseSerialize).toBe(1);
    expect(falseSerializeCase.mispredictionRate).toBe(0);
    expect(falseSerializeCase.mispredicted).toBe(false);

    const cappedPaths = Array.from(
      { length: RETRO_CONFLICT_AUDIT_MAX_DIFF_PATHS },
      (_, index) => `generated/path-${index}.ts`,
    );
    const capped = retroConflictAuditFold({
      audited: { ...driftFreeAudited, changedPaths: cappedPaths, diffPathsOmitted: 1 },
      peers: [{ ...confirmedPeer("GH-480", "2026-12-30T17:00:00Z"), diffPathsOmitted: 2 }],
      repository: REPO,
    });
    expect(capped.diffPathsOmitted).toBe(3);
    expect(capped.declaredPathAudit?.undeclared).toHaveLength(RETRO_CONFLICT_AUDIT_MAX_DIFF_PATHS);
  }, 30_000);

  test("absence: unreadable inputs classify in the fixed order and never fabricate data", () => {
    const onePath = {
      phases: [
        {
          paths: [
            {
              path: "packages/adapters/src/git/one.ts",
              access: "write" as const,
              edit: "add" as const,
            },
          ],
        },
      ],
    };
    const peers: RetroConflictAuditPeerChange[] = [
      { ref: "GH-490", storeUnreadable: true },
      { ref: "GH-491" },
      { ref: "GH-492", work: { phases: [] } },
      { ref: "GH-493", work: onePath, landedHead: "head-GH-493" },
      { ref: "GH-494", work: onePath },
    ];
    const payload = retroConflictAuditFold({ audited, peers, repository: REPO });
    expect(payload.rows).toHaveLength(4);
    expect(payload.rows[0]).toMatchObject({
      ref: "GH-490",
      outcome: "absence",
      absenceReason: "store-unreadable",
    });
    expect(payload.rows[1]).toMatchObject({
      ref: "GH-491",
      outcome: "absence",
      absenceReason: "contract-unreadable",
    });
    expect(payload.rows[2]).toMatchObject({
      ref: "GH-493",
      outcome: "absence",
      absenceReason: "diff-unavailable",
    });
    expect(payload.rows[3]).toMatchObject({
      ref: "GH-494",
      outcome: "absence",
      absenceReason: "landed-head-unavailable",
    });
    expect(payload.coverage).toEqual({
      discovered: 6,
      carriers: 3,
      withoutVerdict: 1,
      absenceRows: 4,
      truncated: 0,
    });
    expect(payload.mispredictionRate).toBe(1);
    expect(payload.mispredicted).toBe(true);
    expect(payload.learningSignal.falseParallelPairs).toEqual([]);
    expect(payload.learningSignal.collisionPaths).toEqual([
      "packages/core/src/domain/undeclared-new.ts",
    ]);

    const zeroDeclared = retroConflictAuditFold({
      audited: {
        ref: "GH-442",
        base: "main-tools",
        landedHead: "a1b2c3d",
        work: { phases: [{ paths: [] }] },
        changedPaths: ["packages/core/src/domain/undeclared-new.ts"],
      },
      peers: [],
    });
    expect(zeroDeclared.rows).toEqual([]);
    expect(zeroDeclared.coverage).toEqual({
      discovered: 1,
      carriers: 0,
      withoutVerdict: 1,
      absenceRows: 0,
      truncated: 0,
    });
    expect(zeroDeclared.declaredPathAudit?.undeclared).toEqual([
      "packages/core/src/domain/undeclared-new.ts",
    ]);
    expect(zeroDeclared.mispredicted).toBe(true);
  }, 30_000);

  test("rows follow the fixed evaluation order regardless of input order", () => {
    const early = confirmedPeer("GH-495", "2026-12-29T00:00:00Z");
    const late = confirmedPeer("GH-496", "2026-12-31T00:00:00Z");
    const noTime: RetroConflictAuditPeerChange = {
      ref: "GH-497",
      work: {
        phases: [
          {
            paths: [
              { path: "packages/adapters/src/git/peer-GH-497.ts", access: "write", edit: "add" },
            ],
          },
        ],
      },
      landedHead: "head-GH-497",
      changedPaths: ["packages/adapters/src/git/peer-GH-497.ts"],
    };
    const first = retroConflictAuditFold({
      audited: driftFreeAudited,
      peers: [noTime, late, early],
      repository: REPO,
    });
    const second = retroConflictAuditFold({
      audited: driftFreeAudited,
      peers: [early, noTime, late],
      repository: REPO,
    });
    expect(first.rows.map((row) => row.ref)).toEqual(["GH-495", "GH-496", "GH-497"]);
    expect(second).toEqual(first);
    expect(first.mispredictionRate).toBe(0);
    expect(first.mispredicted).toBe(false);
  }, 30_000);
});

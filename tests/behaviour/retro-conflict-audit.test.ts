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
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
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
import {
  commitFile,
  createRepository,
  git,
  removeDirectory,
} from "../fixtures/projects/temp-repos";
import { APPROVED_BASE } from "../fixtures/projects/state-scope";
import { makeRetroDir } from "../fixtures/retro/harness";

describe("GH-442 conflict-audit vocabulary closure", () => {
  test("the schema identity, the diff cap and the two closed sets are declared", () => {
    expect(RETRO_CONFLICT_AUDIT_SCHEMA_VERSION).toBe("delivery.retro.conflict-audit.v1");
    expect(RETRO_CONFLICT_AUDIT_MAX_DIFF_PATHS).toBe(500);
    expect([...RETRO_CONFLICT_AUDIT_ABSENCE_REASONS]).toEqual([
      "contract-unreadable",
      "diff-unavailable",
      "empty-diff",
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
    // A peer without a resolvable landed head reports landed-head-unavailable
    // before contract readability (RFIND-10): a headless record never
    // masquerades as an unreadable contract.
    expect(payload.rows[1]).toMatchObject({
      ref: "GH-491",
      outcome: "absence",
      absenceReason: "landed-head-unavailable",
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
      carriers: 4,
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

  test("TC-03 empty-diff: a resolvable read with no changed paths is absence on either side, never zero", () => {
    // The audited unit's read resolved but yielded no paths: the empty-diff
    // absence, no declared-path audit, rate null (absence, never zero).
    const emptyAudited = retroConflictAuditFold({
      audited: { ...audited, changedPaths: [] },
      peers: [confirmedPeer("GH-501", "2027-01-01T00:00:01Z")],
      repository: REPO,
    });
    expect(emptyAudited.auditedAbsenceReason).toBe("empty-diff");
    expect(emptyAudited.declaredPathAudit).toBeUndefined();
    expect(emptyAudited.rows).toHaveLength(1);
    expect(emptyAudited.rows[0]).toMatchObject({
      ref: "GH-501",
      outcome: "absence",
      absenceReason: "empty-diff",
    });
    expect(emptyAudited.falseSerialize).toBe(0);
    expect(emptyAudited.mispredictionRate).toBeNull();
    expect(emptyAudited.mispredicted).toBe(false);
    expect(emptyAudited.learningSignal.collisionPaths).toEqual([]);
    // A peer whose own read resolved empty is the empty-diff absence row even
    // beside a fully populated audited unit.
    const emptyPeer = retroConflictAuditFold({
      audited,
      peers: [{ ...confirmedPeer("GH-502", "2027-01-01T00:00:02Z"), changedPaths: [] }],
      repository: REPO,
    });
    expect(emptyPeer.rows).toHaveLength(1);
    expect(emptyPeer.rows[0]).toMatchObject({
      ref: "GH-502",
      outcome: "absence",
      absenceReason: "empty-diff",
    });
    expect(emptyPeer.mispredictionRate).toBe(1);
    expect(emptyPeer.mispredicted).toBe(true);
  }, 30_000);

  test("TC-10 the audited change's own change folder never counts as undeclared drift while a shared path outside it still counts", () => {
    const ownFolder =
      "doc/changes/2026-12/2026-12-31--GH-442--audit-conflict-predictions/chg-GH-442-contract.yaml";
    const ownFolderAudited: RetroConflictAuditAuditedChange = {
      ...audited,
      changedPaths: [
        ownFolder,
        "doc/changes/2026-12/2026-12-31--GH-442--audit-conflict-predictions/notes.md",
        "packages/core/src/domain/undeclared-new.ts",
      ],
    };
    const exempted = retroConflictAuditFold({
      audited: ownFolderAudited,
      peers: [confirmedPeer("GH-503", "2027-01-01T00:00:03Z")],
      repository: REPO,
    });
    expect(exempted.declaredPathAudit?.undeclared).toEqual([
      "packages/core/src/domain/undeclared-new.ts",
    ]);
    expect(exempted.declaredPathAudit?.undeclared).not.toContain(ownFolder);
    expect(exempted.learningSignal.collisionPaths).toEqual([
      "packages/core/src/domain/undeclared-new.ts",
    ]);
    // The exemption never touches the shared-path computation: a peer that
    // modifies a path inside the audited change's own folder still collides.
    const folderPeer: RetroConflictAuditPeerChange = {
      ...confirmedPeer("GH-504", "2027-01-01T00:00:04Z"),
      changedPaths: [
        "doc/changes/2026-12/2026-12-31--GH-442--audit-conflict-predictions/notes.md",
      ],
    };
    const shared = retroConflictAuditFold({
      audited: ownFolderAudited,
      peers: [folderPeer],
      repository: REPO,
    });
    const row = completeRowOf(shared.rows, "GH-504");
    expect(row.actualSharedPaths).toEqual([
      "doc/changes/2026-12/2026-12-31--GH-442--audit-conflict-predictions/notes.md",
    ]);
    expect(row.outcome).toBe("mispredicted");
    expect(shared.learningSignal.falseParallelPairs).toContainEqual({
      peer: "GH-504",
      sharedPaths: [
        "doc/changes/2026-12/2026-12-31--GH-442--audit-conflict-predictions/notes.md",
      ],
    });
  }, 30_000);

  test("TC-02 ref-less records count in the coverage block and never classify into a row", () => {
    const payload = retroConflictAuditFold({
      audited,
      peers: [],
      refLessRecords: 2,
      repository: REPO,
    });
    expect(payload.coverage.discovered).toBe(3);
    expect(payload.coverage.refLessRecords).toBe(2);
    expect(payload.coverage.carriers).toBe(1);
    expect(payload.coverage.absenceRows).toBe(0);
    expect(payload.rows).toEqual([]);
  }, 30_000);
});

/* ----------------------------------------------------------------------- */
/* GH-442 TC-10: the composed runtime derives the audited range and the      */
/* peer window from the audited landed record's own base facts, with the    */
/* invocation --base as the documented fallback (DEC-03, DEC-04, DEC-05).   */
/* ----------------------------------------------------------------------- */

const fixtureContractYaml = (changeRef: string, declaredPaths: readonly string[]): string =>
  [
    'schemaVersion: "change.contract.v1"',
    `changeRef: "${changeRef}"`,
    "revision: 1",
    'generatedBy: "fixture@0.0.0"',
    'title: "Fixture audit contract"',
    'kind: "fix"',
    "milestone: none",
    "goal:",
    '  statement: "The fixture audit contract."',
    "  docs: none",
    "  scope:",
    "    in:",
    '      - "The fixture paths."',
    "    interfaces: []",
    "  nonGoals: []",
    "criteria:",
    '  - {id: "AC-01", type: "example", statement: "The fixture criterion is satisfied."}',
    "facts: []",
    "decisions:",
    "  taken: []",
    "  openQuestions: []",
    "proofs:",
    "  obligations:",
    '    - {id: "PROOF-01", criterion: "AC-01", establishes: "The fixture is established.", observable: "The fixture test result.", predicate: "The fixture test passes.", method: "test", notProven: "An unrun fixture test.", test: "TC-10", expectedOnBase: "green", requiredForMerge: false}',
    "  tests:",
    '    - {id: "TC-10", path: "tests/behaviour/retro-conflict-audit.test.ts", case: "the fixture case"}',
    "work:",
    "  phases:",
    '    - id: "PH-01"',
    '      title: "Fixture phase"',
    '      goal: "The fixture phase."',
    '      criteria: ["AC-01"]',
    "      paths:",
    ...(declaredPaths.length === 0
      ? ["        []"]
      : declaredPaths.map((path) => `        - "${path}"`)),
    "      steps:",
    '        - id: "PH-01-S01"',
    '          action: "The fixture step."',
    '          verify: [{gate: "bun test"}]',
    '      verify: [{gate: "bun test"}]',
    "      dependsOn: []",
    "      handover:",
    "        required: false",
    "        nextInputs: []",
    "flags:",
    "  active: []",
    "  removed: []",
    "  risks: []",
    "",
  ].join("\n");

const commitFixtureContract = (
  root: string,
  changeRef: string,
  declaredPaths: readonly string[],
): string => {
  const folder = `doc/changes/2027-01/2027-01-01--${changeRef}--fixture-audit`;
  const target = join(root, folder, `chg-${changeRef}-contract.yaml`);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, fixtureContractYaml(changeRef, declaredPaths));
  git(root, ["add", "doc/changes"]);
  git(root, ["commit", "-m", `fixture: ${changeRef} stored contract`]);
  return git(root, ["rev-parse", "HEAD"]).trim();
};

describe("GH-442 TC-10 the composed base-facts range and window", () => {
  const runConflicts = async (
    argv: readonly string[],
    root: string,
    items: readonly Record<string, unknown>[],
  ): Promise<{ readonly exitCode: number; readonly stdout: string }> => {
    const [{ createRetroCommandRuntime }, { createRetroCommandDefinition }, { runCli }, helpers] =
      await Promise.all([
        import("../../packages/cli/src/edge"),
        import("../../packages/cli/src/commands/retro"),
        import("../../packages/cli/src/index"),
        import("../golden/helpers"),
      ]);
    const deps = {
      landedRequestsSince: async () => ({ ok: true as const, items, truncated: false }),
      readStoredContractAt: async (input: { readonly headSha: string; readonly changeRef: string }) => {
        const listing = git(root, [
          "ls-tree",
          "-r",
          "--name-only",
          input.headSha,
          "doc/changes",
        ]);
        const suffix = `chg-${input.changeRef}-contract.yaml`;
        const path = listing
          .split("\n")
          .map((entry) => entry.trim())
          .find((entry) => entry.endsWith(suffix) && entry.includes(`--${input.changeRef}--`));
        if (path === undefined) return { ok: false as const, reason: "record-missing" as const };
        try {
          return {
            ok: true as const,
            text: git(root, ["cat-file", "blob", `${input.headSha}:${path}`]),
          };
        } catch {
          return { ok: false as const, reason: "read-failed" as const, detail: "cat-file failed" };
        }
      },
      readLandedDiff: (
        await import("../../packages/adapters/src/git/landed-diff")
      ).createGitLandedDiffReadPort({ cwd: root, timeoutMs: 10_000 }).readLandedDiff,
      resolveCommitDate: (refValue: string) => {
        const trimmed = refValue.trim();
        if (trimmed.length === 0 || trimmed.startsWith("-")) return undefined;
        try {
          const parsed = Date.parse(git(root, ["show", "-s", "--format=%cI", trimmed]).trim());
          return Number.isNaN(parsed) ? undefined : new Date(parsed).toISOString();
        } catch {
          return undefined;
        }
      },
      repository: "fixture-repo",
    };
    const fixture = makeRetroDir("tc10-base-facts");
    try {
      const runtime = createRetroCommandRuntime({
        store: fixture.store,
        stateDirectory: fixture.stateDirectory,
        workspaceId: fixture.workspaceId,
        changesDirectory: "/work/doc/changes",
        fs: { exists: () => false, readText: () => "" },
        clock: { nowMs: () => 0, nowIso: () => "2027-01-01T00:00:00Z" },
        newRunId: () => "run-tc10",
        newTraceId: () => "ev-tc10",
        newFenceToken: () => "fence-tc10",
        conflicts: deps,
      });
      const stdout = helpers.bufferSink();
      const stderr = helpers.bufferSink();
      const exitCode = await runCli(
        argv,
        { stdout, stderr },
        {
          brand: helpers.SYNTHETIC_BRAND,
          clock: { now: () => 1000 },
          newRunId: () => "run-tc10-cli",
          secrets: [],
          program: { commands: { retro: createRetroCommandDefinition(runtime) } },
        },
      );
      return { exitCode, stdout: stdout.value };
    } finally {
      fixture.cleanup?.();
    }
  };

  const makeBaseFactsRepo = (parent: string, name: string) => {
    const root = createRepository(parent, name);
    const base0 = git(root, ["rev-parse", "HEAD"]).trim();
    const baseDate = Date.parse(git(root, ["show", "-s", "--format=%cI", base0]).trim());
    const at = (offsetMs: number): string => new Date(baseDate + offsetMs).toISOString();
    // The audited older landing: branched from base0, landed at T0+1s.
    git(root, ["checkout", "-b", "change-gh-950"]);
    commitFile(root, "src/early.ts", "export const early = 1;\n", "fixture: early");
    commitFile(root, "src/undeclared-early.ts", "export const u = 1;\n", "fixture: undeclared");
    const head950 = commitFixtureContract(root, "GH-950", ["src/early.ts"]);
    // The peer: branched from base0 too, landed at T0+5s — inside the
    // recorded-facts window, outside a --base window that opens later.
    git(root, ["checkout", "-b", "change-gh-951", base0]);
    commitFile(root, "src/peer.ts", "export const peer = 1;\n", "fixture: peer");
    const head951 = commitFixtureContract(root, "GH-951", ["src/peer.ts"]);
    // main advances past both: the --base argument points here.
    git(root, ["checkout", "main"]);
    commitFile(root, "src/mid.ts", "export const mid = 1;\n", "fixture: mid");
    const base2 = git(root, ["rev-parse", "HEAD"]).trim();
    // A later landing without recorded base facts: branched from base2.
    git(root, ["checkout", "-b", "change-gh-952"]);
    commitFile(root, "src/late.ts", "export const late = 1;\n", "fixture: late");
    const head952 = commitFixtureContract(root, "GH-952", ["src/late.ts"]);
    git(root, ["checkout", "main"]);
    return { root, base0, base2, head950, head951, head952, at };
  };

  test("an older landing audits over its own recorded range and window without a false refusal", async () => {
    const parent = (() => {
      mkdirSync(APPROVED_BASE, { recursive: true });
      return APPROVED_BASE;
    })();
    const work = await import("node:fs");
    const dir = work.mkdtempSync(join(parent, "tc10-"));
    try {
      const { root, base0, base2, head950, head951, at } = makeBaseFactsRepo(dir, "range-window");
      const result = await runConflicts(
        ["retro", "conflicts", "GH-950", "--base", base2, "--json"],
        root,
        [
          { changeRef: "GH-950", mergedHeadSha: head950, baseSha: base0, mergedAt: at(1_000) },
          { changeRef: "GH-951", mergedHeadSha: head951, baseSha: base0, mergedAt: at(5_000) },
        ],
      );
      expect(result.exitCode).toBe(0);
      const envelope = JSON.parse(result.stdout.trim()) as { data?: RetroConflictAuditPayload };
      const data = envelope.data;
      // The audited range is the recorded base facts, not the --base ref.
      expect(data?.audited.base).toBe(base0);
      expect(data?.audited.landedHead).toBe(head950);
      expect(data?.declaredPathAudit?.undeclared).toEqual(["src/undeclared-early.ts"]);
      expect(
        data?.declaredPathAudit?.undeclared.some((path) => path.startsWith("doc/changes/")),
      ).toBe(false);
      // The peer window opens at the recorded base date: the T0+5s peer is in.
      expect(data?.rows.map((row) => row.ref)).toContain("GH-951");
    } finally {
      removeDirectory(dir);
    }
  }, 30_000);

  test("a record without recorded base facts falls back to --base for range and window", async () => {
    const parent = APPROVED_BASE;
    mkdirSync(parent, { recursive: true });
    const work = await import("node:fs");
    const dir = work.mkdtempSync(join(parent, "tc10-fallback-"));
    try {
      const { root, base2, head951, head952 } = makeBaseFactsRepo(dir, "fallback-base");
      // The peer record predates the --base commit date deterministically, so
      // the fallback window (which opens at the --base date) excludes it.
      const base2Date = Date.parse(git(root, ["show", "-s", "--format=%cI", base2]).trim());
      const before2 = new Date(base2Date - 5_000).toISOString();
      const result = await runConflicts(
        ["retro", "conflicts", "GH-952", "--base", base2, "--json"],
        root,
        [
          { changeRef: "GH-951", mergedHeadSha: head951, baseSha: base2, mergedAt: before2 },
          { changeRef: "GH-952", mergedHeadSha: head952, mergedAt: new Date(base2Date + 5_000).toISOString() },
        ],
      );
      expect(result.exitCode).toBe(0);
      const envelope = JSON.parse(result.stdout.trim()) as { data?: RetroConflictAuditPayload };
      const data = envelope.data;
      // The audited diff reads over the --base fallback.
      expect(data?.audited.base).toBe(base2);
      expect(data?.declaredPathAudit?.undeclared).toEqual([]);
      // The window opens at the --base date: the T0+5s peer stays outside.
      expect(data?.rows.map((row) => row.ref)).not.toContain("GH-951");
    } finally {
      removeDirectory(dir);
    }
  }, 30_000);

  test("an unresolvable range after the fallback classifies as absence at exit 0", async () => {
    const parent = APPROVED_BASE;
    mkdirSync(parent, { recursive: true });
    const work = await import("node:fs");
    const dir = work.mkdtempSync(join(parent, "tc10-absence-"));
    try {
      const { root, head952, at } = makeBaseFactsRepo(dir, "absence-range");
      const result = await runConflicts(
        ["retro", "conflicts", "GH-952", "--base", "no-such-base-ref-anywhere", "--json"],
        root,
        [{ changeRef: "GH-952", mergedHeadSha: head952, mergedAt: at(20_000) }],
      );
      expect(result.exitCode).toBe(0);
      const envelope = JSON.parse(result.stdout.trim()) as { data?: RetroConflictAuditPayload };
      const data = envelope.data;
      expect(data?.auditedAbsenceReason).toBe("diff-unavailable");
      expect(data?.declaredPathAudit).toBeUndefined();
      expect(data?.mispredictionRate).toBeNull();
      expect(data?.mispredicted).toBe(false);
    } finally {
      removeDirectory(dir);
    }
  }, 30_000);

  test("a missing --base rides the recorded base facts when they resolve and refuses only without them", async () => {
    const parent = APPROVED_BASE;
    mkdirSync(parent, { recursive: true });
    const work = await import("node:fs");
    const dir = work.mkdtempSync(join(parent, "tc10-missing-"));
    try {
      const { root, base0, head950, head952, at } = makeBaseFactsRepo(dir, "missing-base");
      const withFacts = await runConflicts(["retro", "conflicts", "GH-950", "--json"], root, [
        { changeRef: "GH-950", mergedHeadSha: head950, baseSha: base0, mergedAt: at(1_000) },
      ]);
      expect(withFacts.exitCode).toBe(0);
      const okEnvelope = JSON.parse(withFacts.stdout.trim()) as { data?: RetroConflictAuditPayload };
      expect(okEnvelope.data?.audited.base).toBe(base0);
      expect(okEnvelope.data?.declaredPathAudit?.undeclared).toEqual(["src/undeclared-early.ts"]);

      const withoutFacts = await runConflicts(["retro", "conflicts", "GH-952", "--json"], root, [
        { changeRef: "GH-952", mergedHeadSha: head952, mergedAt: at(20_000) },
      ]);
      expect(withoutFacts.exitCode).toBe(1);
      const errorEnvelope = JSON.parse(withoutFacts.stdout.trim()) as {
        error?: { readonly code?: string };
      };
      expect(errorEnvelope.error?.code).toBe("input.value.rejected");
    } finally {
      removeDirectory(dir);
    }
  }, 30_000);
});

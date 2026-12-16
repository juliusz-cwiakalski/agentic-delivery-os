/**
 * TC-05 (GH-438 AC-05, DEC-06) — the obligation watchlist is computed from the
 * test file, its relative imports, test configuration and CI workflow; a
 * touching diff reaches the reviewer with affected obligations and a CI/test
 * configuration touch opens a no-default owner gate through blockers sync.
 */
import { describe, expect, test } from "bun:test";
import {
  type BlockersCommandRuntime,
  type ChangeArmRuntime,
  type ChangeArmWrite,
  createBlockersCommandDefinition,
} from "../../packages/cli/src/commands/blockers";
import {
  type ContextCommandRuntime,
  createContextCommandDefinition,
} from "../../packages/cli/src/commands/context";
import {
  createReviewCommandDefinition,
  type ReviewCommandRuntime,
} from "../../packages/cli/src/commands/review";
import type {
  CapsuleEvent,
  ChangeOpenItemsDocument,
  ContractDocument,
} from "../../packages/core/src/contracts/index";
import { buildContextBundle } from "../../packages/core/src/domain/context-bundle";
import { emptyOpenItemsDocument } from "../../packages/core/src/domain/change-open-items";
import {
  computeObligationWatchlist,
  obligationWatchlistReport,
  watchlistOwnerGatesOf,
} from "../../packages/core/src/domain/obligation-watchlist";

const REF = "GH-438";
const TEST_PATH = "tests/acceptance/probe.acceptance.test.ts";
const HELPER_PATH = "tests/acceptance/helper.ts";
const CI_PATH = ".github/workflows/ci.yml";

const BRAND = {
  productName: "Jaiship",
  binaryName: "jaiship",
  packageScope: "@delivery-os",
  environmentPrefix: "JAISHIP_",
  configDirectoryName: ".jaiship",
  stateDirectoryName: "state",
  mcpToolPrefix: "jaiship_",
} as never;

const document: ContractDocument = {
  schemaVersion: "change.contract.v1",
  changeRef: REF,
  revision: 1,
  generatedBy: "test",
  title: "Watchlist fixture",
  kind: "feature",
  goal: {
    statement: "The watchlist is computed.",
    docs: "none",
    scope: { in: ["one fixture"], interfaces: [] },
    nonGoals: [],
  },
  criteria: [{ id: "AC-01", type: "example", statement: "The watchlist is computed." }],
  facts: [],
  decisions: { taken: [], openQuestions: [] },
  proofs: {
    obligations: [
      {
        id: "PROOF-01",
        criterion: "AC-01",
        establishes: "The probe runs.",
        observable: "The probe output.",
        predicate: "The probe exits zero.",
        method: "test",
        notProven: "That the probe covers every branch.",
        test: "TC-01",
        expectedOnBase: "red",
        requiredForMerge: true,
      },
    ],
    tests: [{ id: "TC-01", path: TEST_PATH, case: "the probe runs" }],
  },
  work: {
    phases: [
      {
        id: "PH-01",
        title: "Deliver the probe",
        goal: "The probe lands.",
        criteria: ["AC-01"],
        paths: [{ path: "src/value.ts", access: "write", edit: "modify" }],
        steps: [],
        verify: [],
        dependsOn: [],
        handsOver: { required: false, nextInputs: [] },
      },
    ],
  },
  flags: { active: [], removed: [], risks: [] },
};

const files: Record<string, string> = {
  [TEST_PATH]: [
    'import { expect, test } from "bun:test";',
    'import { helper } from "./helper";',
    'test("helper", () => { expect(helper()).toBe(2); });',
    "",
  ].join("\n"),
  [HELPER_PATH]: "export const helper = () => 2;\n",
  "package.json": "{}\n",
  [CI_PATH]: "jobs: {}\n",
};

describe("TC-05 obligation watchlist computation and reviewer report", () => {
  test("the watchlist includes the test file, relative imports, test configuration and CI workflow", () => {
    const watchlist = computeObligationWatchlist({ document, files });
    expect(watchlist.entries).toHaveLength(1);
    const entry = watchlist.entries[0];
    expect(entry?.obligationId).toBe("PROOF-01");
    expect(entry?.testFile).toBe(TEST_PATH);
    const byPath = new Map(entry?.paths.map((item) => [item.path, item.category]));
    expect(byPath.get(TEST_PATH)).toBe("test");
    expect(byPath.get(HELPER_PATH)).toBe("import");
    expect(byPath.get("package.json")).toBe("test-config");
    expect(byPath.get(CI_PATH)).toBe("ci-workflow");
  });

  test("a touching diff names each affected obligation with the path; CI/config touches require an owner gate", () => {
    const helperReport = obligationWatchlistReport({
      document,
      files,
      changedPaths: [HELPER_PATH],
    });
    expect(helperReport.touches).toEqual([
      { path: HELPER_PATH, category: "import", obligationIds: ["PROOF-01"] },
    ]);
    expect(helperReport.ownerGateRequired).toBe(false);

    const ciReport = obligationWatchlistReport({
      document,
      files,
      changedPaths: [CI_PATH],
    });
    expect(ciReport.touches).toEqual([
      { path: CI_PATH, category: "ci-workflow", obligationIds: ["PROOF-01"] },
    ]);
    expect(ciReport.ownerGateRequired).toBe(true);
    expect(ciReport.ownerGatePaths).toEqual([CI_PATH]);
    const gates = watchlistOwnerGatesOf(ciReport);
    expect(gates).toHaveLength(1);
    expect(gates[0]?.path).toBe(CI_PATH);
    expect(gates[0]?.owner).toBe("owner");
    expect(gates[0]?.text).toContain(CI_PATH);
    expect(gates[0]?.text.toLowerCase()).toContain("owner");

    const configReport = obligationWatchlistReport({
      document,
      files,
      changedPaths: ["package.json"],
    });
    expect(configReport.ownerGateRequired).toBe(true);
    expect(configReport.ownerGatePaths).toEqual(["package.json"]);
  });

  test("the reviewer context bundle carries the watchlist touches and affected obligations", () => {
    const report = obligationWatchlistReport({ document, files, changedPaths: [HELPER_PATH] });
    const bundle = buildContextBundle({
      document,
      role: "reviewer",
      state: "review",
      flags: document.flags.active,
      watchlist: {
        touches: report.touches,
        ownerGateRequired: report.ownerGateRequired,
        ownerGatePaths: report.ownerGatePaths,
      },
    });
    expect(bundle.watchlist?.touches[0]?.path).toBe(HELPER_PATH);
    expect(bundle.watchlist?.touches[0]?.obligationIds).toContain("PROOF-01");
    const text = JSON.stringify(bundle);
    expect(text).toContain("PROOF-01");
    expect(text).toContain(HELPER_PATH);

    const without = buildContextBundle({
      document,
      role: "reviewer",
      state: "review",
      flags: document.flags.active,
    });
    expect(without.watchlist).toBeUndefined();
  });

  test("context bundle --for reviewer passes the watchlist seam into the reviewer bundle", async () => {
    const report = obligationWatchlistReport({ document, files, changedPaths: [HELPER_PATH] });
    const runtime: ContextCommandRuntime = {
      read: () => ({
        ok: true,
        ref: REF,
        folder: "doc/changes/2026-12/test",
        file: "doc/changes/2026-12/test/contract.yaml",
        text: "",
        document,
      }),
      watchlist: (_ref, watched) => {
        expect(watched.changeRef).toBe(REF);
        return {
          touches: report.touches,
          ownerGateRequired: report.ownerGateRequired,
          ownerGatePaths: report.ownerGatePaths,
        };
      },
      nowIso: () => "2026-12-15T10:00:00.000Z",
    };
    const definition = createContextCommandDefinition(runtime);
    const reviewer = (await definition.handler?.({
      positionals: ["bundle", REF],
      flags: { "--for": "reviewer", "--ref": REF },
    } as never)) as { data?: { bundle?: { watchlist?: unknown } } };
    const watchlistText = JSON.stringify(reviewer.data?.bundle?.watchlist);
    expect(watchlistText).toContain(HELPER_PATH);
    expect(watchlistText).toContain("PROOF-01");

    const coder = (await definition.handler?.({
      positionals: ["bundle", REF],
      flags: { "--for": "coder", "--ref": REF },
    } as never)) as { data?: { bundle?: { watchlist?: unknown } } };
    expect(coder.data?.bundle?.watchlist).toBeUndefined();
  });

  test("review finding list reports watchlist hits and projects a recorded waiver without PASS", async () => {
    const report = obligationWatchlistReport({
      document,
      files,
      changedPaths: [HELPER_PATH],
    });
    const waiverEvent = {
      schemaId: "delivery.capsule.event.v4",
      sequence: 1,
      eventKey: "waiver-1",
      workItemRef: REF,
      runId: "test",
      kind: "gate.run",
      writer: "verify",
      occurredAt: "2026-12-15T10:00:00.000Z",
      payload: {
        subject: "PROOF-01",
        leg: "candidate",
        tree: "waiver",
        candidate: "waiver",
        command: [],
        status: "WAIVED",
        counts: { selected: 0, executed: 0, passed: 0, failed: 0, skipped: 0 },
        durationMs: 0,
        environment: "waiver",
        evidence: `waiver:${REF}:PROOF-01:2026-12-30`,
        waiverReason: "accepted risk for the probe",
        waiverExpiresAt: "2026-12-30",
        waiverApprovedBy: "owner",
      },
    } as unknown as CapsuleEvent;
    const runtime: ReviewCommandRuntime = {
      read: () => ({ ok: true, ref: REF, document }),
      events: () => ({ ok: true, events: [waiverEvent], folder: "folder", file: "events.jsonl" }),
      append: () => ({ ok: false, code: "capsule.write-failed", detail: "not used" }),
      commit: async () => ({ ok: true, sha: "sha" }),
      nowIso: () => "2026-12-15T10:00:00.000Z",
      runId: "test",
      watchlist: () => report,
    };
    const definition = createReviewCommandDefinition(runtime);
    const outcome = (await definition.handler?.({
      positionals: ["finding", "list", REF],
      flags: {},
    } as never)) as { data?: Record<string, unknown> };
    const data = outcome.data ?? {};
    expect(JSON.stringify(data.watchlist)).toContain(HELPER_PATH);
    expect(JSON.stringify(data.watchlist)).toContain("PROOF-01");
    const text = JSON.stringify(data);
    expect(text.toLowerCase()).toContain("waiv");
    expect(text).toContain("accepted risk for the probe");
    expect(text).toContain("2026-12-30");
    expect(text).toContain("owner");
    expect(text).not.toMatch(/"status"\s*:\s*"PASS"/u);
  });
});

describe("TC-05 watchlist owner gate through blockers sync", () => {
  test("sync stores a no-default owner gate naming the touched path and owner; answer records the signature event", async () => {
    const report = obligationWatchlistReport({ document, files, changedPaths: [CI_PATH] });
    const initial = emptyOpenItemsDocument(REF, "test");
    let current: ChangeOpenItemsDocument = initial;
    const writes: ChangeArmWrite[] = [];
    const arm: ChangeArmRuntime = {
      clockIso: () => "2026-12-15T10:00:00.000Z",
      read: () => ({ ok: true, document: current }),
      readOwnerAddOns: () => ({ addOns: [], missing: [], ownerGatesCleared: true }),
      readWatchlistOwnerGates: () => watchlistOwnerGatesOf(report),
      apply: async (request) => {
        writes.push(request);
        current = request.mutate(current);
        return {
          ok: true,
          lock: { ok: true, path: "/lock", attempts: 1 },
          document: current,
          report: {
            changeRef: REF,
            file: "f",
            commitSha: "sha",
            revisionBefore: initial.revision,
            revisionAfter: current.revision,
            generationBefore: "gen-0",
            generationAfter: "gen-1",
            idempotencyKey: request.idempotencyKey,
            lintVerdict: "clean",
            replayed: false,
          },
        };
      },
    };
    const runtime: BlockersCommandRuntime = {
      brand: BRAND,
      clock: { nowMs: () => 0, nowIso: () => "2026-12-15T10:00:00.000Z" },
      newFenceToken: () => "fence",
      readBlockers: () => ({
        ok: true,
        value: { questions: [], answers: [], present: false, verifiedEmpty: true, recordCount: 0 },
      }),
      appendQuestion: () => ({ ok: false, error: { kind: "state", code: "state.unavailable" } }),
      appendAnswer: () => ({ ok: false, error: { kind: "state", code: "state.unavailable" } }),
      delegationPolicy: {} as never,
      secrets: [],
      change: arm,
    };
    const definition = createBlockersCommandDefinition(runtime);
    const synced = (await definition.handler?.({
      positionals: ["sync", REF],
      flags: {},
    } as never)) as { error?: unknown; data?: Record<string, unknown> };
    expect(synced.error).toBeUndefined();
    expect(synced.data?.added).toEqual([1]);
    const gate = current.questions[0];
    expect(gate?.owner).toBe("owner");
    expect(gate?.default).toBeUndefined();
    expect(gate?.expires).toBeUndefined();
    expect(gate?.text).toContain(CI_PATH);
    expect(gate?.text.toLowerCase()).toContain("owner");

    const answered = (await definition.handler?.({
      positionals: ["answer", REF, "1"],
      flags: { "--text": "owner signed the CI watchlist gate" },
    } as never)) as { error?: unknown; data?: Record<string, unknown> };
    expect(answered.error).toBeUndefined();
    expect(current.questions).toEqual([]);
    const answerWrite = writes[writes.length - 1];
    expect(answerWrite?.stateEvent?.kind).toBe("change.classified");
    expect(answerWrite?.stateEvent?.payload.reason).toContain("owner signed the CI watchlist gate");
    expect(current.receipt?.key).toBeDefined();
  });
});

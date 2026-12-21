/**
 * GH-412 TC-MULTIREPO-001/002/003 — the multi-repository refusal: one bounded
 * plan read precedes the claim; a parsed plan declaring two or more distinct
 * member repository keys refuses `dispatch.multi-repository-unsupported` with
 * no claim, spawn, resume, worktree, or record; an absent/unreadable/
 * unparseable/member-less plan leaves the delivered path byte-identical; and a
 * member ref keeps the delivered grammar refusal.
 */
import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { nodePmNotesFileSystemFacts } from "../../packages/adapters/src/file/index";
import { createPlanCommandRuntime } from "../../packages/cli/src/edge";
import {
  dispatchMultiRepositoryRefusalFrom,
  planMemberReader,
} from "../../packages/cli/src/production";
import { runDispatch } from "../../packages/core/src/app/dispatch";
import {
  readDispatchAttempts,
  readDispatchLanes,
} from "../../packages/core/src/app/dispatch-ledger";
import { parsePlanMembers } from "../../packages/core/src/domain/plan-members";
import { createCommandScenario, readsFrom } from "../fixtures/dispatch/golden/harness";
import {
  COMPLETED_EVIDENCE,
  createDispatchState,
  createScriptedHarness,
} from "../fixtures/dispatch/harness";
import { APPROVED_BASE } from "../fixtures/projects/state-scope";

const ROOT = process.cwd();

const PLAN_MEMBERS = (keys: readonly string[]): string =>
  [
    "version: 1",
    "members:",
    ...keys.flatMap((key) => [
      `  - repoKey: ${key}`,
      "    slice: packages/api",
      "    branch: feat/GH-301/api",
      "    gates:",
      "      - verify",
    ]),
    "",
  ].join("\n");

/**
 * Plant one of the four unchanged plan states behind a real change folder and
 * compose the PRODUCTION detection over the delivered plan runtime. The reader
 * is `planMemberReader`, not a test-local resolver.
 */
const plantedPlan = (
  state: "absent" | "unreadable" | "unparseable" | "member-less" | "one-member" | "two-member",
): {
  readonly refusal: (
    ref: string,
  ) => { readonly code: string; readonly summary: string } | undefined;
  readonly dispose: () => void;
} => {
  const root = mkdtempSync(join(APPROVED_BASE, `gh412-multirepo-${state}-`));
  const changesDirectory = join(root, "doc", "changes");
  const folder = join(changesDirectory, "2026-11", "2026-11-27--GH-301--multi-repository");
  mkdirSync(folder, { recursive: true });
  const planPath = join(folder, "chg-GH-301-plan.yaml");
  switch (state) {
    case "absent":
      break;
    case "unreadable":
      mkdirSync(planPath);
      break;
    case "unparseable":
      writeFileSync(planPath, "{not: [yaml\n", "utf8");
      break;
    case "member-less":
      writeFileSync(planPath, "version: 1\n", "utf8");
      break;
    case "one-member":
      writeFileSync(planPath, PLAN_MEMBERS(["api-service-1a2b3c4d"]), "utf8");
      break;
    case "two-member":
      writeFileSync(planPath, PLAN_MEMBERS(["api-service-1a2b3c4d", "web-ui-5e6f7a8b"]), "utf8");
      break;
  }
  const plan = createPlanCommandRuntime({
    changesDirectory,
    fs: nodePmNotesFileSystemFacts(),
  });
  const readPlanMembers = planMemberReader(plan);
  return {
    refusal: (ref: string) => dispatchMultiRepositoryRefusalFrom(readPlanMembers, ref),
    dispose: () => rmSync(root, { recursive: true, force: true }),
  };
};
const baseline = JSON.parse(
  readFileSync(join(ROOT, "tests/fixtures/dispatch/multi-repository-baseline.json"), "utf8"),
) as {
  readonly json: { readonly exit: number; readonly stdout: string; readonly stderr: string };
  readonly text: { readonly exit: number; readonly stdout: string; readonly stderr: string };
};

const portsFor = (
  state: ReturnType<typeof createDispatchState>,
  scripted: ReturnType<typeof createScriptedHarness>,
  extra: {
    readonly multiRepositoryRefusal?: () =>
      | { readonly code: string; readonly summary?: string }
      | undefined;
    readonly onClaim?: () => void;
  } = {},
) => ({
  store: state.store,
  fenceToken: state.fenceToken,
  harness: scripted.port,
  harnessKind: "opencode" as const,
  descriptor: { kind: "host" as const, workDirectory: state.root, environment: [] },
  prompt: "deliver GH-301",
  ref: "GH-301",
  evidenceClass: "pilot" as const,
  repository: "github.com/owner/repo",
  handoverState: "dual-run" as const,
  nowIso: () => "2026-11-08T10:00:00.000Z",
  newAttemptId: () => "attempt-multirepo",
  newDivergenceId: () => "DIV-MULTIREPO",
  readTruth: async () => readsFrom(),
  claimLease: () => {
    extra.onClaim?.();
    return { ok: true as const, leaseId: "lease", heartbeatAt: "2026-11-08T10:00:00.000Z" };
  },
  releaseLease: () => true,
  phaseLedger: { completed: 3, total: 9, variant: "full" as const },
  ...(extra.multiRepositoryRefusal === undefined
    ? {}
    : { multiRepositoryRefusal: extra.multiRepositoryRefusal }),
});

describe("TC-MULTIREPO-001 a two-member plan refuses before the claim", () => {
  test("the refusal is a dispatch identity with zero claim, spawn, and records", async () => {
    const state = createDispatchState("multirepo-refusal");
    const plan = plantedPlan("two-member");
    try {
      const scripted = createScriptedHarness({ evidence: COMPLETED_EVIDENCE });
      let claimed = 0;
      const result = await runDispatch(
        portsFor(state, scripted, {
          onClaim: () => {
            claimed += 1;
          },
          // The production detection over the delivered plan runtime, not a
          // test-local refusal stub (F-4/R61).
          multiRepositoryRefusal: () => plan.refusal("GH-301"),
        }),
      );
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.kind).toBe("dispatch");
      expect(result.error.code).toBe("dispatch.multi-repository-unsupported");
      expect(result.error.summary).toContain("api-service-1a2b3c4d");
      expect(result.error.summary).toContain("web-ui-5e6f7a8b");
      expect(claimed).toBe(0);
      expect(scripted.calls).toEqual([]);
      const attempts = readDispatchAttempts(state.store);
      const lanes = readDispatchLanes(state.store);
      if (attempts.ok) expect(attempts.records).toHaveLength(0);
      if (lanes.ok) expect(lanes.records).toHaveLength(0);
    } finally {
      plan.dispose();
      state.dispose();
    }
  }, 30_000);

  test("without a refusal the claim is reached", async () => {
    const state = createDispatchState("multirepo-control");
    try {
      const scripted = createScriptedHarness({ evidence: COMPLETED_EVIDENCE });
      let claimed = 0;
      const result = await runDispatch(
        portsFor(state, scripted, {
          onClaim: () => {
            claimed += 1;
          },
        }),
      );
      expect(claimed).toBe(1);
      expect(result.ok).toBe(true);
    } finally {
      state.dispose();
    }
  }, 30_000);
});

describe("TC-MULTIREPO-002 the four unchanged-path arms are byte-identical", () => {
  // The committed baseline captures the one unchanged path the four plan states
  // share: absent, unreadable, unparseable, and member-less. The detection
  // fires only on a parsed plan with two or more distinct member keys, so each
  // arm must produce the delivered output byte for byte.
  for (const arm of ["absent", "unreadable", "unparseable", "member-less"] as const) {
    test(`arm ${arm}: the delivered dispatch text and envelope are unchanged`, async () => {
      // Each arm plants its own plan state behind a real change folder, so the
      // four arms are genuinely distinct rather than one scenario repeated.
      const plan = plantedPlan(arm);
      const scenario = createCommandScenario({
        label: `multirepo-baseline-${arm}`,
        evidence: COMPLETED_EVIDENCE,
        multiRepositoryRefusal: (ref) => plan.refusal(ref),
      });
      try {
        const json = await scenario.invoke(["dispatch", "GH-301", "--json"]);
        expect(json.exit).toBe(baseline.json.exit);
        expect(json.stdout).toBe(baseline.json.stdout);
        expect(json.stderr).toBe(baseline.json.stderr);
        const text = await scenario.invoke(["dispatch", "GH-301"]);
        expect(text.exit).toBe(baseline.text.exit);
        expect(text.stdout).toBe(baseline.text.stdout);
        expect(text.stderr).toBe(baseline.text.stderr);
        // The production detection ran over the planted plan and refused nothing.
        expect(plan.refusal("GH-301")).toBeUndefined();
      } finally {
        scenario.dispose();
        plan.dispose();
      }
    }, 30_000);
  }

  test("the four plan states map to no refusal", () => {
    // absent/unreadable/unparseable: the reader yields no members.
    expect(parsePlanMembers(undefined, "GH-301").members).toBeUndefined();
    // member-less: a parsed plan with no members[] yields zero keys.
    expect(parsePlanMembers([], "GH-301").members).toHaveLength(0);
  }, 30_000);
});

describe("TC-MULTIREPO-003 the grammar and the one-member boundary", () => {
  test("a member ref keeps the delivered input-grammar refusal", async () => {
    const scenario = createCommandScenario({ label: "multirepo-member-ref" });
    try {
      const run = await scenario.invoke(["dispatch", "GH-301@acme", "--json"]);
      expect(run.exit).toBe(1);
      expect(run.envelope?.error?.code).toBe("input.value.rejected");
      expect(scenario.calls.claims).toHaveLength(0);
    } finally {
      scenario.dispose();
    }
  }, 30_000);

  test("a one-member plan is not multi-repository", () => {
    const parsed = parsePlanMembers(
      [
        {
          repoKey: "api-service-1a2b3c4d",
          slice: "packages/api",
          branch: "feat/GH-301/api",
          gates: ["verify"],
        },
      ],
      "GH-301",
    );
    expect(parsed.errors).toEqual([]);
    expect(parsed.members).toHaveLength(1);
    expect(new Set(parsed.members?.map((member) => member.cloneKey)).size).toBe(1);
  }, 30_000);

  test("the production detection refuses a two-member plan and admits one member", () => {
    const two = plantedPlan("two-member");
    const one = plantedPlan("one-member");
    try {
      const refusal = two.refusal("GH-301");
      expect(refusal?.code).toBe("dispatch.multi-repository-unsupported");
      expect(refusal?.summary).toContain("GH-301");
      expect(refusal?.summary).toContain("api-service-1a2b3c4d");
      expect(refusal?.summary).toContain("web-ui-5e6f7a8b");
      expect(one.refusal("GH-301")).toBeUndefined();
    } finally {
      two.dispose();
      one.dispose();
    }
  }, 30_000);

  test("a two-member plan yields two distinct keys and no errors", () => {
    const parsed = parsePlanMembers(
      [
        {
          repoKey: "api-service-1a2b3c4d",
          slice: "packages/api",
          branch: "feat/GH-301/api",
          gates: ["verify"],
        },
        {
          repoKey: "web-ui-5e6f7a8b",
          slice: "packages/web",
          branch: "feat/GH-301/web",
          gates: ["verify"],
        },
      ],
      "GH-301",
    );
    expect(parsed.errors).toEqual([]);
    expect(new Set(parsed.members?.map((member) => member.cloneKey)).size).toBe(2);
  }, 30_000);
});

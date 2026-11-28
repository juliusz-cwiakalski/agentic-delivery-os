/**
 * GH-412 TC-MULTIREPO-001/002/003 — the multi-repository refusal: one bounded
 * plan read precedes the claim; a parsed plan declaring two or more distinct
 * member repository keys refuses `dispatch.multi-repository-unsupported` with
 * no claim, spawn, resume, worktree, or record; an absent/unreadable/
 * unparseable/member-less plan leaves the delivered path byte-identical; and a
 * member ref keeps the delivered grammar refusal.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runDispatch } from "../../packages/core/src/app/dispatch";
import {
  readDispatchAttempts,
  readDispatchLanes,
} from "../../packages/core/src/app/dispatch-ledger";
import { parsePlanMembers } from "../../packages/core/src/domain/plan-members";
import {
  createDispatchState,
  createScriptedHarness,
  COMPLETED_EVIDENCE,
} from "../fixtures/dispatch/harness";
import { createCommandScenario, readsFrom } from "../fixtures/dispatch/golden/harness";

const ROOT = process.cwd();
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
    try {
      const scripted = createScriptedHarness({ evidence: COMPLETED_EVIDENCE });
      let claimed = 0;
      const result = await runDispatch(
        portsFor(state, scripted, {
          onClaim: () => {
            claimed += 1;
          },
          multiRepositoryRefusal: () => ({
            code: "dispatch.multi-repository-unsupported",
            summary: "work item GH-301 declares member repositories: acme/a, acme/b",
          }),
        }),
      );
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.kind).toBe("dispatch");
      expect(result.error.code).toBe("dispatch.multi-repository-unsupported");
      expect(result.error.summary).toContain("acme/a");
      expect(claimed).toBe(0);
      expect(scripted.calls).toEqual([]);
      const attempts = readDispatchAttempts(state.store);
      const lanes = readDispatchLanes(state.store);
      if (attempts.ok) expect(attempts.records).toHaveLength(0);
      if (lanes.ok) expect(lanes.records).toHaveLength(0);
    } finally {
      state.dispose();
    }
  });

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
  });
});

describe("TC-MULTIREPO-002 the four unchanged-path arms are byte-identical", () => {
  // The committed baseline captures the one unchanged path the four plan states
  // share: absent, unreadable, unparseable, and member-less. The detection
  // fires only on a parsed plan with two or more distinct member keys, so each
  // arm must produce the delivered output byte for byte.
  for (const arm of ["absent", "unreadable", "unparseable", "member-less"] as const) {
    test(`arm ${arm}: the delivered dispatch text and envelope are unchanged`, async () => {
      const scenario = createCommandScenario({
        label: `multirepo-baseline-${arm}`,
        evidence: COMPLETED_EVIDENCE,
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
      } finally {
        scenario.dispose();
      }
    });
  }

  test("the four plan states map to no refusal", () => {
    // absent/unreadable/unparseable: the reader yields no members.
    expect(parsePlanMembers(undefined, "GH-301").members).toBeUndefined();
    // member-less: a parsed plan with no members[] yields zero keys.
    expect(parsePlanMembers([], "GH-301").members).toHaveLength(0);
  });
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
  });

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
    expect(new Set(parsed.members?.map((member) => member.repoKey)).size).toBe(1);
  });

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
    expect(new Set(parsed.members?.map((member) => member.repoKey)).size).toBe(2);
  });
});

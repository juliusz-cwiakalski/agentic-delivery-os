/**
 * TC-PEAK-034 — a stop with another cause or a missing end is the grammar
 * refusal `input.value.rejected` before any lane read (GH-413 F-9, AC-F9-3,
 * NFR-8, DEC-21).
 *
 * GH-557 extends the grammar to the closed three-cause set: `peak-window`
 * keeps its delivered accepted form, `owner-hold` is admitted with no
 * declared end and refuses one, `maintenance` requires the declared end, an
 * unknown cause is refused before any lane read, and `--all` is mutually
 * exclusive with a `<ref>` positional.
 */
import { describe, expect, test } from "bun:test";
import { createCommandScenario, readsFrom } from "../fixtures/dispatch/golden/harness";
import { COMPLETED_EVIDENCE } from "../fixtures/dispatch/harness";

const scenarioWithStop = (calls: string[]) =>
  createCommandScenario({
    label: "gh413-stop-grammar",
    evidence: COMPLETED_EVIDENCE,
    reads: readsFrom(),
    nowIso: () => "2026-11-12T06:30:00.000Z",
    stop: {
      stop: async ({ ref, cause, until }) => {
        calls.push(`${ref}:${cause}:${until}`);
        return {
          ok: true,
          data: {
            query: "stop",
            ref,
            cause,
            until,
            episodeId: "episode-1",
            preservation: "preserved",
          },
        };
      },
    },
  });

const errorCodeOf = (run: Awaited<ReturnType<ReturnType<typeof scenarioWithStop>["invoke"]>>) =>
  run.envelope?.error?.code ?? run.envelope?.data?.error?.code;

describe("TC-PEAK-034 the stop grammar refuses another cause or a missing end", () => {
  for (const cause of ["owner-hold", "liveness-stall", "provider-window"] as const) {
    test(`cause ${cause} is refused input.value.rejected before any lane read`, async () => {
      const calls: string[] = [];
      const scenario = scenarioWithStop(calls);
      try {
        const run = await scenario.invoke([
          "dispatch",
          "stop",
          "GH-413",
          "--cause",
          cause,
          "--until",
          "2026-11-12T10:00:00.000Z",
          "--json",
        ]);
        expect(run.exit).toBe(1);
        expect(errorCodeOf(run)).toBe("input.value.rejected");
        expect(calls).toHaveLength(0);
        expect(scenario.calls.claims).toHaveLength(0);
      } finally {
        scenario.dispose();
      }
    }, 30_000);
  }

  test("a missing end is input.value.rejected with the until-required reason", async () => {
    const calls: string[] = [];
    const scenario = scenarioWithStop(calls);
    try {
      const run = await scenario.invoke([
        "dispatch",
        "stop",
        "GH-413",
        "--cause",
        "peak-window",
        "--json",
      ]);
      expect(run.exit).toBe(1);
      expect(errorCodeOf(run)).toBe("input.value.rejected");
      const summary =
        (run.envelope?.error as { readonly summary?: string } | undefined)?.summary ??
        run.envelope?.data?.error?.summary;
      expect(summary).toContain("until-required");
      expect(calls).toHaveLength(0);
    } finally {
      scenario.dispose();
    }
  }, 30_000);
});

/**
 * GH-557 TC-01 — the closed three-cause grammar: each admitted cause with its
 * declared `--until` rule, the unknown-cause typed refusal before any lane
 * read, and the `--all`/`<ref>` mutual exclusion at the same boundary.
 */
describe("GH-557 the stop grammar admits the closed cause set and refuses the rest", () => {
  test("peak-window keeps its delivered accepted form and reaches the runtime once", async () => {
    const calls: string[] = [];
    const scenario = scenarioWithStop(calls);
    try {
      const run = await scenario.invoke([
        "dispatch",
        "stop",
        "GH-413",
        "--cause",
        "peak-window",
        "--until",
        "2026-11-12T10:00:00.000Z",
        "--json",
      ]);
      expect(run.exit).toBe(0);
      expect(calls).toEqual(["GH-413:peak-window:2026-11-12T10:00:00.000Z"]);
    } finally {
      scenario.dispose();
    }
  }, 30_000);

  test("owner-hold is admitted with no declared end and refuses one", async () => {
    const calls: string[] = [];
    const scenario = scenarioWithStop(calls);
    try {
      const accepted = await scenario.invoke([
        "dispatch",
        "stop",
        "GH-413",
        "--cause",
        "owner-hold",
        "--json",
      ]);
      expect(accepted.exit).toBe(0);
      expect(calls).toEqual(["GH-413:owner-hold:undefined"]);

      const withEnd = await scenario.invoke([
        "dispatch",
        "stop",
        "GH-413",
        "--cause",
        "owner-hold",
        "--until",
        "2026-11-12T10:00:00.000Z",
        "--json",
      ]);
      expect(withEnd.exit).toBe(1);
      expect(errorCodeOf(withEnd)).toBe("input.value.rejected");
      const summary =
        (withEnd.envelope?.error as { readonly summary?: string } | undefined)?.summary ??
        withEnd.envelope?.data?.error?.summary;
      expect(summary).toContain("until-unsupported");
      expect(calls).toHaveLength(1);
    } finally {
      scenario.dispose();
    }
  }, 30_000);

  test("maintenance is admitted with its required declared end and refuses its absence", async () => {
    const calls: string[] = [];
    const scenario = scenarioWithStop(calls);
    try {
      const accepted = await scenario.invoke([
        "dispatch",
        "stop",
        "GH-413",
        "--cause",
        "maintenance",
        "--until",
        "2026-11-12T10:00:00.000Z",
        "--json",
      ]);
      expect(accepted.exit).toBe(0);
      expect(calls).toEqual(["GH-413:maintenance:2026-11-12T10:00:00.000Z"]);

      const withoutEnd = await scenario.invoke([
        "dispatch",
        "stop",
        "GH-413",
        "--cause",
        "maintenance",
        "--json",
      ]);
      expect(withoutEnd.exit).toBe(1);
      expect(errorCodeOf(withoutEnd)).toBe("input.value.rejected");
      const summary =
        (withoutEnd.envelope?.error as { readonly summary?: string } | undefined)?.summary ??
        withoutEnd.envelope?.data?.error?.summary;
      expect(summary).toContain("until-required");
      expect(calls).toHaveLength(1);
    } finally {
      scenario.dispose();
    }
  }, 30_000);

  test("an unknown cause is refused input.value.rejected before any lane read", async () => {
    const calls: string[] = [];
    const scenario = scenarioWithStop(calls);
    try {
      const run = await scenario.invoke([
        "dispatch",
        "stop",
        "GH-413",
        "--cause",
        "floor-polish",
        "--json",
      ]);
      expect(run.exit).toBe(1);
      expect(errorCodeOf(run)).toBe("input.value.rejected");
      expect(calls).toHaveLength(0);
      expect(scenario.calls.claims).toHaveLength(0);
    } finally {
      scenario.dispose();
    }
  }, 30_000);

  test("--all combined with a <ref> positional is refused at the same grammar boundary", async () => {
    const calls: string[] = [];
    const scenario = scenarioWithStop(calls);
    try {
      const run = await scenario.invoke([
        "dispatch",
        "stop",
        "--all",
        "GH-413",
        "--cause",
        "maintenance",
        "--until",
        "2026-11-12T10:00:00.000Z",
        "--json",
      ]);
      expect(run.exit).toBe(1);
      expect(errorCodeOf(run)).toBe("input.value.rejected");
      expect(calls).toHaveLength(0);
      expect(scenario.calls.claims).toHaveLength(0);
    } finally {
      scenario.dispose();
    }
  }, 30_000);
});

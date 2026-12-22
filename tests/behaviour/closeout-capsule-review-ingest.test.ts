/**
 * TC-CAP-015 — review-verdict ingestion.
 *
 * Readable `code-review/review-iter-*.yaml` artifacts become review.verdict
 * events; an unreadable artifact is `review-verdict-unreadable` residue, never
 * capsule damage; a missing artifact is not damage.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import {
  createReviewCommandDefinition,
  type ReviewCommandRuntime,
} from "../../packages/cli/src/commands/review";
import {
  createProductionReviewSeatReader,
  type ProductionReviewSeatReader,
} from "../../packages/cli/src/production";
import {
  CAPSULE_RESIDUE_KINDS,
  type ReviewSeatRecord,
} from "../../packages/core/src/contracts/index";
import { parseCapsuleEvents } from "../../packages/core/src/domain/capsule";
import { parseContractDocument } from "../../packages/core/src/domain/contract-document";
import { closeoutData, runCloseoutCli } from "../fixtures/closeout/cli";
import { WORK_ITEM_REF } from "../fixtures/closeout/harness";
import { makeChangeTree } from "../fixtures/capsule/harness";
import { makeCapsuleRuntime } from "../fixtures/capsule/producer";

describe("TC-CAP-015 review verdict ingestion", () => {
  test("readable verdicts are events and an unreadable artifact is residue", async () => {
    const tree = makeChangeTree({
      ref: WORK_ITEM_REF,
      month: "2026-11",
      name: `2026-11-01--${WORK_ITEM_REF}--closeout-v1`,
      files: {
        "code-review/review-iter-1.yaml": "version: 1\niteration: 1\nstatus: PASS\n",
        "code-review/review-iter-2.yaml": "version: 1\nsummary: no status line\n",
      },
    });
    try {
      const runtime = makeCapsuleRuntime(tree.changes);
      const run = await runCloseoutCli(["--json", "closeout", WORK_ITEM_REF, "--apply"], {
        capsule: runtime,
      });
      expect(run.exitCode).toBe(1);
      const data = closeoutData(run.envelope);
      const report = parseCapsuleEvents(readFileSync(join(tree.folder, "events.jsonl"), "utf8"));
      expect(report.ok).toBe(true);
      if (!report.ok) return;
      const verdicts = report.events.filter((event) => event.kind === "review.verdict");
      expect(verdicts.length).toBe(1);
      expect(verdicts[0]?.payload).toEqual({
        iteration: 1,
        verdict: "PASS",
        artifact: "review-iter-1.yaml",
      });
      const unreadable = data.residue?.filter((item) => item.kind === "review-verdict-unreadable");
      expect(unreadable?.length).toBe(1);
      expect(unreadable?.[0]?.location).toBe("review-iter-2.yaml");
    } finally {
      tree.cleanup();
    }
  });

  test("a missing code-review directory is not damage", async () => {
    const tree = makeChangeTree({
      ref: WORK_ITEM_REF,
      month: "2026-11",
      name: `2026-11-01--${WORK_ITEM_REF}--closeout-v1`,
    });
    try {
      const runtime = makeCapsuleRuntime(tree.changes);
      const run = await runCloseoutCli(["--json", "closeout", WORK_ITEM_REF, "--apply"], {
        capsule: runtime,
      });
      expect(run.exitCode).toBe(0);
      const data = closeoutData(run.envelope);
      expect(data.residue ?? []).toEqual([]);
      expect(data.capsule?.closed).toBe(true);
    } finally {
      tree.cleanup();
    }
  });

  test("re-ingesting the same verdicts appends nothing", async () => {
    const tree = makeChangeTree({
      ref: WORK_ITEM_REF,
      month: "2026-11",
      name: `2026-11-01--${WORK_ITEM_REF}--closeout-v1`,
      files: { "code-review/review-iter-1.yaml": "iteration: 1\nstatus: FAIL\n" },
    });
    try {
      const runtime = makeCapsuleRuntime(tree.changes);
      expect(
        (
          await runCloseoutCli(["--json", "closeout", WORK_ITEM_REF, "--apply"], {
            capsule: runtime,
          })
        ).exitCode,
      ).toBe(0);
      const file = join(tree.folder, "events.jsonl");
      const before = readFileSync(file, "utf8");
      expect(
        (
          await runCloseoutCli(["--json", "closeout", WORK_ITEM_REF, "--apply"], {
            capsule: runtime,
          })
        ).exitCode,
      ).toBe(0);
      expect(readFileSync(file, "utf8")).toBe(before);
    } finally {
      tree.cleanup();
    }
  });
});

/* ------------------------------ GH-599 review seat producer helper ------------------------------ */

const GH599_REPLACED_SEAT = {
  profile: "primary",
  seat: "reviewer",
  provider: "parked",
  model: "parked-model",
} as const;

const parseSeatYaml = (
  text: string,
): { readonly ok: true; readonly value: unknown } | { readonly ok: false } => {
  try {
    return { ok: true, value: parse(text) };
  } catch {
    return { ok: false };
  }
};

const seatReaderForArtifacts = (
  artifacts: readonly { readonly name: string; readonly text: string; readonly readable: boolean }[],
): ProductionReviewSeatReader =>
  createProductionReviewSeatReader({
    listReviewArtifacts: () => ({ ok: true, artifacts }),
    parseYaml: parseSeatYaml,
  });

const produceSeatArtifact = async (input: {
  readonly role: string;
  readonly record: ReviewSeatRecord;
  readonly round?: number;
}): Promise<string> => {
  const round = input.round ?? 1;
  const folder = "/changes/2026-12/fixture";
  const files = new Map<string, string>();
  const parsedPort = {
    parse: (text: string) => {
      try {
        return { ok: true as const, value: parse(text) };
      } catch {
        return { ok: false as const, reason: "parse" as const };
      }
    },
  };
  const contract = parseContractDocument(
    readFileSync("tests/fixtures/contract/valid/minimal.yaml", "utf8"),
    parsedPort,
    { milestone: { required: false } },
  );
  if (!contract.ok) throw new Error("fixture contract did not parse");
  let sequence = 0;
  const runtime: ReviewCommandRuntime = {
    read: () => ({ ok: true, ref: "GH-999", document: contract.document }),
    events: () => ({
      ok: true,
      events: [],
      folder,
      file: `${folder}/events.jsonl`,
    }),
    append: () => {
      sequence += 1;
      return { ok: true, appended: true, sequence, eventKey: "seat-fixture-event" };
    },
    commit: async () => ({ ok: true, sha: "seat-fixture-sha" }),
    nowIso: () => "2026-12-22T00:00:00.000Z",
    runId: "review-seat-fixture",
    readTextFile: (path) => files.get(path),
    writeTextFile: (path, text) => {
      files.set(path, text);
      return true;
    },
    parseYaml: parseSeatYaml,
    resolveReviewerSeat: () => ({
      ok: true,
      resolution: input.record,
      resolvedModel: `${input.record.provider}/${input.record.model}`,
    }),
  };
  const definition = createReviewCommandDefinition(runtime);
  const invoke = async (positionals: readonly string[], flags: Readonly<Record<string, string>>) =>
    (await definition.handler({
      command: "review",
      flags: { ...flags },
      argv: [],
      positionals: [...positionals],
      brand: { binaryName: "jaiship", workingName: "jaiship" } as never,
    })) as Record<string, unknown>;
  const started = await invoke(["round-start", "GH-999"], {
    "--round": String(round),
    "--role": input.role,
  });
  if (started.error !== undefined) {
    throw new Error(`round-start failed: ${JSON.stringify(started.error)}`);
  }
  const verdict = await invoke(["verdict", "GH-999"], {
    "--reader": "reviewer",
    "--round": String(round),
    "--verdict": "pass",
  });
  if (verdict.error !== undefined) {
    throw new Error(`verdict failed: ${JSON.stringify(verdict.error)}`);
  }
  const artifact = files.get(`${folder}/code-review/review-iter-${round}.yaml`);
  if (artifact === undefined) throw new Error("the review artifact was not written");
  return artifact;
};

describe("GH-599 TC-07 closeout reports substituted review rounds through the shared reader", () => {
  const CHANGE_NAME = `2026-11-01--${WORK_ITEM_REF}--closeout-v1`;
  const substitutedRecord: ReviewSeatRecord = {
    seat: "coder",
    role: "coder",
    provider: "b",
    model: "secondary-model",
    profile: "secondary",
    substituted: true,
    replacedSeat: GH599_REPLACED_SEAT,
  };

  test("a producer-written non-reviewer round is reported additively without changing steps or verdict ingestion", async () => {
    const artifact = await produceSeatArtifact({ role: "coder", record: substitutedRecord });
    const withTree = makeChangeTree({
      ref: WORK_ITEM_REF,
      month: "2026-11",
      name: CHANGE_NAME,
      files: { "code-review/review-iter-1.yaml": artifact },
    });
    const controlTree = makeChangeTree({
      ref: WORK_ITEM_REF,
      month: "2026-11",
      name: CHANGE_NAME,
      files: { "code-review/review-iter-1.yaml": artifact },
    });
    try {
      const runtime = makeCapsuleRuntime(withTree.changes);
      const reader = createProductionReviewSeatReader({
        listReviewArtifacts: (changeRef) => runtime.listReviewArtifacts(changeRef),
        parseYaml: parseSeatYaml,
      });
      const human = await runCloseoutCli(["closeout", WORK_ITEM_REF], {
        capsule: runtime,
        readReviewSeats: reader,
      });
      expect(human.exitCode).toBe(0);
      expect(human.stdout).toContain("REVIEW SUBSTITUTIONS");
      expect(human.stdout).toContain("role=coder seat=coder");
      expect(human.stdout).toContain("profile=secondary");
      expect(human.stdout).toContain("provider=b model=secondary-model");
      expect(human.stdout).toContain("replaced=primary/reviewer (parked/parked-model)");
      expect(human.stdout).toContain("independent review=unsatisfied");

      const run = await runCloseoutCli(["--json", "closeout", WORK_ITEM_REF, "--apply"], {
        capsule: runtime,
        readReviewSeats: reader,
      });
      expect(run.exitCode).toBe(0);
      const data = closeoutData(run.envelope) as unknown as Record<string, unknown>;
      const substitutions = data.reviewSubstitutions as readonly Record<string, unknown>[];
      expect(substitutions).toHaveLength(1);
      expect(substitutions[0]).toMatchObject({
        round: 1,
        role: "coder",
        seat: "coder",
        profile: "secondary",
        provider: "b",
        model: "secondary-model",
        substituted: true,
        independent: false,
        nonIndependent: true,
        independentReview: "unsatisfied",
        replacedSeat: GH599_REPLACED_SEAT,
      });
      const residue = (data.residue ?? []) as readonly { readonly kind: string }[];
      expect(residue.every((item) => CAPSULE_RESIDUE_KINDS.includes(item.kind as never))).toBe(
        true,
      );

      const report = parseCapsuleEvents(
        readFileSync(join(withTree.folder, "events.jsonl"), "utf8"),
      );
      expect(report.ok).toBe(true);
      if (!report.ok) return;
      const verdicts = report.events.filter((event) => event.kind === "review.verdict");
      expect(verdicts.length).toBe(1);
      expect(verdicts[0]?.payload).toEqual({
        iteration: 1,
        verdict: "PASS",
        artifact: "review-iter-1.yaml",
      });

      const controlRuntime = makeCapsuleRuntime(controlTree.changes);
      const control = await runCloseoutCli(
        ["--json", "closeout", WORK_ITEM_REF, "--apply"],
        { capsule: controlRuntime },
      );
      expect(control.exitCode).toBe(0);
      const controlData = closeoutData(control.envelope) as unknown as Record<string, unknown>;
      expect(controlData).not.toHaveProperty("reviewSubstitutions");
      expect(JSON.stringify(data.steps)).toBe(JSON.stringify(controlData.steps));
      expect(JSON.stringify(data.summary)).toBe(JSON.stringify(controlData.summary));
      expect(JSON.stringify(data.residue ?? [])).toBe(
        JSON.stringify(controlData.residue ?? []),
      );
    } finally {
      withTree.cleanup();
      controlTree.cleanup();
    }
  });

  test("a legacy review record without a seat block reports none", async () => {
    const tree = makeChangeTree({
      ref: WORK_ITEM_REF,
      month: "2026-11",
      name: CHANGE_NAME,
      files: { "code-review/review-iter-1.yaml": "version: 1\niteration: 1\nstatus: PASS\n" },
    });
    try {
      const runtime = makeCapsuleRuntime(tree.changes);
      const reader: ProductionReviewSeatReader = createProductionReviewSeatReader({
        listReviewArtifacts: (changeRef) => runtime.listReviewArtifacts(changeRef),
        parseYaml: parseSeatYaml,
      });
      const human = await runCloseoutCli(["closeout", WORK_ITEM_REF], {
        capsule: runtime,
        readReviewSeats: reader,
      });
      expect(human.exitCode).toBe(0);
      expect(human.stdout).not.toContain("REVIEW SUBSTITUTIONS");
      const run = await runCloseoutCli(["--json", "closeout", WORK_ITEM_REF, "--apply"], {
        capsule: runtime,
        readReviewSeats: reader,
      });
      expect(run.exitCode).toBe(0);
      const data = closeoutData(run.envelope) as unknown as Record<string, unknown>;
      expect(data).not.toHaveProperty("reviewSubstitutions");
      expect((data.steps as readonly unknown[]).length).toBeGreaterThan(0);
    } finally {
      tree.cleanup();
    }
  });
});

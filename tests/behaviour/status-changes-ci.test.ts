/**
 * TC-STATUS-013..015 — changes/PRs from the local active change plus open pull
 * requests, and CI classification where `none`/all-skipped are never green.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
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
  type PipelineJob,
  type PipelineRun,
  type ReviewSeatRecord,
  STATUS_SCHEMA_VERSION,
} from "../../packages/core/src/contracts/index";
import { parseContractDocument } from "../../packages/core/src/domain/contract-document";
import { aggregateStatus } from "../../packages/core/src/domain/index";
import {
  activeChange,
  baseFacts,
  deliveryRequestRead,
  failedDeliveryRequestRead,
  failedPipelineRunRead,
  localContext,
  makeDeliveryRequest,
  makePipelineRun,
  malformedLocalContext,
  missingLocalContext,
  pipelineRunRead,
  REVIEWS_AVAILABLE,
  REVIEWS_UNAVAILABLE,
  repository,
  runStatusCli,
  sectionById,
  statusRuntime,
  unavailableBinding,
} from "../fixtures/status/harness";

const changes = (facts: ReturnType<typeof baseFacts>) =>
  sectionById(aggregateStatus(facts).sections, "changes-and-prs");
const ci = (facts: ReturnType<typeof baseFacts>) =>
  sectionById(aggregateStatus(facts).sections, "ci");

describe("TC-STATUS-013 changes and pull requests", () => {
  test("the active change and open PR list are reported with review signals", () => {
    const facts = baseFacts({
      changes: deliveryRequestRead(
        [
          makeDeliveryRequest({ entityId: "501", reviewState: "open" }),
          makeDeliveryRequest({ entityId: "502", reviewState: "draft" }),
        ],
        REVIEWS_AVAILABLE,
      ),
    });
    const section = changes(facts);
    expect(section.state).toBe("observed");
    expect(section.activeChange).toMatchObject({
      state: "observed",
      workItemRef: "GH-175",
      branch: "feat/GH-175/status-v1",
    });
    expect(section.pullRequests?.map((item) => item.entityId)).toEqual(["501", "502"]);
    for (const item of section.pullRequests ?? []) {
      expect(item.reviewState).toBe("observed");
      expect(item.reviewThreads).toBe("observed");
    }
  });

  test("an observed-empty active change is distinct from unknown", () => {
    const empty = changes(baseFacts({ localContext: localContext({}) }));
    expect(empty.state).toBe("observed");
    expect(empty.activeChange).toMatchObject({ state: "observed-empty" });
    const missing = changes(baseFacts({ localContext: missingLocalContext() }));
    expect(missing.state).toBe("degraded");
    expect(missing.activeChange).toMatchObject({ state: "unknown" });
    expect(missing.evidence.reasons).toContain("local-context-missing");
    const malformed = changes(baseFacts({ localContext: malformedLocalContext() }));
    expect(malformed.state).toBe("degraded");
    expect(malformed.activeChange).toMatchObject({ state: "unknown" });
    expect(malformed.evidence.reasons).toContain("local-context-malformed");
  });

  test("unavailable review signals are unknown and degrade the section", () => {
    const section = changes(
      baseFacts({
        changes: deliveryRequestRead(
          [makeDeliveryRequest({ entityId: "501" })],
          REVIEWS_UNAVAILABLE,
        ),
      }),
    );
    expect(section.state).toBe("degraded");
    expect(section.pullRequests?.[0]?.reviewState).toBe("unknown");
    expect(section.pullRequests?.[0]?.reviewThreads).toBe("unknown");
    expect(section.evidence.reasons).toContain("signal-unavailable");
  });

  test("each declared delivery signal unavailable degrades the section", () => {
    const variants = [
      { ...REVIEWS_AVAILABLE, state: "unavailable" as const },
      { ...REVIEWS_AVAILABLE, refs: "unavailable" as const },
      { ...REVIEWS_AVAILABLE, reviewState: "unavailable" as const },
      { ...REVIEWS_AVAILABLE, reviewThreads: "unavailable" as const },
    ];
    for (const availability of variants) {
      const section = changes(
        baseFacts({
          changes: deliveryRequestRead([makeDeliveryRequest({ entityId: "501" })], availability),
        }),
      );
      expect(section.state).toBe("degraded");
      expect(section.evidence.reasons).toContain("signal-unavailable");
    }
    expect(
      changes(
        baseFacts({
          changes: deliveryRequestRead(
            [makeDeliveryRequest({ entityId: "501" })],
            REVIEWS_AVAILABLE,
          ),
        }),
      ).state,
    ).toBe("observed");
  });

  test("a partial PR failure is degraded while the active change is preserved", () => {
    const section = changes(
      baseFacts({
        changes: failedDeliveryRequestRead(),
        localContext: localContext({ activeChange: activeChange() }),
      }),
    );
    expect(section.state).toBe("degraded");
    expect(section.activeChange).toMatchObject({ state: "observed", workItemRef: "GH-175" });
    expect(section.evidence.reasons).toContain("partial-evidence");
    expect(section.evidence.reasons).toContain("read-failed");
    expect(changes(baseFacts()).state).toBe("observed");
  });

  test("the PR list is capped and ordered independently of input order", () => {
    const items = Array.from({ length: 9 }, (_, index) =>
      makeDeliveryRequest({
        entityId: String(600 + index),
        reviewState: index % 2 === 0 ? "open" : "draft",
      }),
    );
    const forward = changes(baseFacts({ changes: deliveryRequestRead(items, REVIEWS_AVAILABLE) }));
    const reversed = changes(
      baseFacts({ changes: deliveryRequestRead([...items].reverse(), REVIEWS_AVAILABLE) }),
    );
    expect(forward.pullRequests).toHaveLength(8);
    expect(forward.counts.omitted).toBe(1);
    expect(forward.pullRequests?.map((item) => item.entityId)).toEqual(
      reversed.pullRequests?.map((item) => item.entityId),
    );
  });
});

describe("TC-STATUS-014 CI result classification", () => {
  const runWith = (jobs: readonly PipelineJob[]): PipelineRun =>
    makePipelineRun({ entityId: "800", jobs });

  const cases: Array<[string, readonly PipelineRun[], string]> = [
    ["failed", [runWith([{ jobName: "a", jobState: "failed" }])], "failed"],
    [
      "pending running",
      [
        runWith([
          { jobName: "a", jobState: "running" },
          { jobName: "b", jobState: "succeeded" },
        ]),
      ],
      "pending",
    ],
    ["pending queued", [runWith([{ jobName: "a", jobState: "queued" }])], "pending"],
    ["succeeded", [runWith([{ jobName: "a", jobState: "succeeded" }])], "succeeded"],
    [
      "succeeded plus skipped",
      [
        runWith([
          { jobName: "a", jobState: "succeeded" },
          { jobName: "b", jobState: "skipped" },
        ]),
      ],
      "succeeded",
    ],
    ["canceled", [runWith([{ jobName: "a", jobState: "canceled" }])], "canceled"],
    ["none no runs", [], "none"],
    ["none all skipped", [runWith([{ jobName: "a", jobState: "skipped" }])], "none"],
  ];

  for (const [name, runs, expected] of cases) {
    test(`classifies ${name} as ${expected}`, () => {
      const section = ci(baseFacts({ ci: pipelineRunRead(runs) }));
      expect(section.state).toBe("observed");
      expect(section.result).toBe(expected);
      if (expected === "none") expect(section.result).not.toBe("succeeded");
    });
  }

  test("precedence: failed beats pending, pending beats canceled, canceled beats succeeded", () => {
    expect(
      ci(
        baseFacts({
          ci: pipelineRunRead([
            runWith([{ jobName: "a", jobState: "failed" }]),
            runWith([{ jobName: "b", jobState: "running" }]),
          ]),
        }),
      ).result,
    ).toBe("failed");
    expect(
      ci(
        baseFacts({
          ci: pipelineRunRead([
            runWith([{ jobName: "a", jobState: "running" }]),
            runWith([{ jobName: "b", jobState: "canceled" }]),
          ]),
        }),
      ).result,
    ).toBe("pending");
    expect(
      ci(
        baseFacts({
          ci: pipelineRunRead([
            runWith([{ jobName: "a", jobState: "canceled" }]),
            runWith([{ jobName: "b", jobState: "succeeded" }]),
          ]),
        }),
      ).result,
    ).toBe("canceled");
  });

  test("commit carries the branch and SHA and the read is invoked once", async () => {
    const facts = baseFacts();
    const recorder = { calls: [] as string[] };
    const run = await runStatusCli(["--json", "status"], statusRuntime(facts, recorder));
    expect(run.exitCode).toBe(0);
    expect(recorder.calls.filter((call) => call === "readPipelineRuns")).toHaveLength(1);
    const section = ci(facts);
    expect(section.commit).toMatchObject({
      branch: "feat/GH-175/status-v1",
      sha: "1111111111111111111111111111111111111111",
    });
  });

  test("runs are capped at eight", () => {
    const runs = Array.from({ length: 9 }, (_, index) =>
      makePipelineRun({ entityId: String(900 + index) }),
    );
    const section = ci(baseFacts({ ci: pipelineRunRead(runs) }));
    expect(section.runs).toHaveLength(8);
    expect(section.counts.omitted).toBe(1);
  });
});

describe("TC-STATUS-015 CI failures are unknown, never green", () => {
  test("unresolved SHA, failed read, credential, and no binding are not green", () => {
    const unresolved = ci(baseFacts({ repository: repository({ head: { detached: true } }) }));
    expect(unresolved.state).toBe("unknown");
    expect(unresolved.result).toBe("unknown");
    expect(unresolved.evidence.reasons).toContain("commit-unresolved");

    const failed = ci(baseFacts({ ci: failedPipelineRunRead("read-failed") }));
    expect(failed.state).toBe("unknown");
    expect(failed.result).toBe("unknown");
    expect(failed.evidence.reasons).toContain("read-failed");

    const credential = ci(baseFacts({ ci: failedPipelineRunRead("credential-unavailable") }));
    expect(credential.state).toBe("unknown");
    expect(credential.evidence.reasons).toContain("credential-unavailable");

    const noBinding = ci(baseFacts({ repository: repository({ binding: unavailableBinding() }) }));
    expect(noBinding.state).toBe("unavailable");
    expect(noBinding.result).toBe("unknown");
    expect(noBinding.evidence.reasons).toContain("addressing-unresolved");
  });

  test("restoring the SHA and read reaches observed", () => {
    expect(ci(baseFacts()).state).toBe("observed");
  });
});

describe("GH-599 TC-08 status reports substituted review rounds through the shared reader", () => {
  const substitutedRecord: ReviewSeatRecord = {
    seat: "coder",
    role: "coder",
    provider: "b",
    model: "secondary-model",
    profile: "secondary",
    substituted: true,
    replacedSeat: GH599_REPLACED_SEAT,
  };

  const activeFixtureFacts = (workItemRef = "GH-999") =>
    baseFacts({
      localContext: localContext({
        activeChange: activeChange({
          workItemRef,
          changeFolder: `/changes/2026-12/fixture-${workItemRef}`,
        }),
      }),
    });

  test("a producer-written substituted round is shown in JSON and human output with the digest unchanged", async () => {
    const artifact = await produceSeatArtifact({ role: "coder", record: substitutedRecord });
    const seen: string[] = [];
    const reader = seatReaderForArtifacts([
      { name: "review-iter-1.yaml", text: artifact, readable: true },
    ]);
    const facts = activeFixtureFacts();
    const runtime = {
      ...statusRuntime(facts),
      readReviewSeats: (changeRef: string) => {
        seen.push(changeRef);
        return reader(changeRef);
      },
    };
    const jsonRun = await runStatusCli(["--json", "status"], runtime);
    expect(jsonRun.exitCode).toBe(0);
    expect(seen).toEqual(["GH-999"]);
    const envelope = JSON.parse(jsonRun.stdout) as {
      readonly data: Record<string, unknown>;
    };
    const data = envelope.data;
    expect(data.schemaVersion).toBe(STATUS_SCHEMA_VERSION);
    const sections = data.sections as readonly unknown[];
    expect(sections).toHaveLength(9);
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
    const humanRun = await runStatusCli(["status"], runtime);
    expect(humanRun.exitCode).toBe(0);
    expect(humanRun.stdout).toContain("review     round 1");
    expect(humanRun.stdout).toContain("role coder seat coder");
    expect(humanRun.stdout).toContain("profile secondary");
    expect(humanRun.stdout).toContain("provider b model secondary-model");
    expect(humanRun.stdout).toContain("replaced primary/reviewer (parked/parked-model)");
    expect(humanRun.stdout).toContain("independent review unsatisfied");
  });

  test("a change with no substituted round reports none and the nine-section digest is unchanged", async () => {
    const reader: ProductionReviewSeatReader = seatReaderForArtifacts([]);
    const facts = activeFixtureFacts();
    const runtime = { ...statusRuntime(facts), readReviewSeats: reader };
    const jsonRun = await runStatusCli(["--json", "status"], runtime);
    expect(jsonRun.exitCode).toBe(0);
    const envelope = JSON.parse(jsonRun.stdout) as {
      readonly data: Record<string, unknown>;
    };
    const data = envelope.data;
    expect(data).not.toHaveProperty("reviewSubstitutions");
    expect(data.schemaVersion).toBe(STATUS_SCHEMA_VERSION);
    expect(data.sections as readonly unknown[]).toHaveLength(9);
    const humanRun = await runStatusCli(["status"], runtime);
    expect(humanRun.exitCode).toBe(0);
    expect(humanRun.stdout).not.toContain("review     round");
    const legacyRun = await runStatusCli(["--json", "status"], statusRuntime(facts));
    expect(legacyRun.stdout).toBe(jsonRun.stdout);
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
  artifacts: readonly {
    readonly name: string;
    readonly text: string;
    readonly readable: boolean;
  }[],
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

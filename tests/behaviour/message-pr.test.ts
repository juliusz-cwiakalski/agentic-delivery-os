/**
 * GH-521 PH-06 — the pull request text (AC-11, AC-18).
 *
 * The title is the authored delivery title verbatim; the body starts with the
 * authored description, then `## Evidence`, then at most three declared
 * `## Risk and rollback` pairs in declaration order (omitted when none), then
 * `Closes #<n>` only when the contract declares `closes: true` and `Refs #<n>`
 * otherwise. An over-bound description is refused, never truncated. The
 * dogfood case renders this change's own contract.
 */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { parseContractYaml } from "@delivery-os/adapters/file";
import { parseContractDocument } from "@delivery-os/core";
import { type CommandProgram, runCli } from "../../packages/cli/src/index";
import { createProductionComposer } from "../../packages/cli/src/production";
import { appendDispatchLane } from "../../packages/core/src/app/index";
import {
  DISPATCH_LANE_PAYLOAD_SCHEMA,
  type DispatchLaneRecord,
  MESSAGE_GLOBAL_LIMITS,
  type StateStorePort,
} from "../../packages/core/src/contracts/index";
import {
  buildPullRequestText,
  MESSAGE_SUBSTITUTED_SEAT_MAX,
  type MessageDeliveryTextFacts,
  type MessageSubstitutedSeat,
} from "../../packages/core/src/messages/delivery-text";
import { bufferSink, SYNTHETIC_BRAND } from "../golden/helpers";

const facts = (overrides: Partial<MessageDeliveryTextFacts> = {}): MessageDeliveryTextFacts => ({
  changeRef: "GH-521",
  deliveryRequest: {
    title: "feat(core): the delivery title",
    description: "The authored description.",
  },
  closes: false,
  generatedBy: "jaiship/0.0.0+templates/1",
  evidence: ["cmd-structure: pass"],
  ...overrides,
});

describe("TC-PR-001 the title is verbatim and the body gains the generated sections", () => {
  test("the title is the delivery request title, character for character", () => {
    const rendered = buildPullRequestText(
      facts({
        deliveryRequest: {
          title: "feat(core):  a title with  a double space",
          description: "The authored description.",
        },
      }),
    );
    if (!rendered.ok) throw new Error(rendered.code);
    expect(rendered.title).toBe("feat(core):  a title with  a double space");
  });

  test("the body is the description, then Evidence, then the close line", () => {
    const rendered = buildPullRequestText(facts());
    if (!rendered.ok) throw new Error(rendered.code);
    expect(rendered.body.startsWith("The authored description.")).toBe(true);
    expect(rendered.body).toContain("## Evidence");
    expect(rendered.body).toContain("- cmd-structure: pass");
    expect(rendered.body.endsWith("Refs: GH-521")).toBe(true);
  });

  test("at most three risk pairs render, in declaration order", () => {
    const risks = [
      { statement: "Risk one", mitigation: "Mitigation one" },
      { statement: "Risk two", mitigation: "Mitigation two" },
      { statement: "Risk three", mitigation: "Mitigation three" },
      { statement: "Risk four", mitigation: "Mitigation four" },
    ];
    const rendered = buildPullRequestText(facts({ risks }));
    if (!rendered.ok) throw new Error(rendered.code);
    expect(rendered.body).toContain("## Risk and rollback");
    expect(rendered.body).toContain("Risk three");
    expect(rendered.body).not.toContain("Risk four");
    expect(rendered.body.indexOf("Risk one")).toBeLessThan(rendered.body.indexOf("Risk two"));
  });

  test("no declared risk omits the Risk section", () => {
    const rendered = buildPullRequestText(facts());
    if (!rendered.ok) throw new Error(rendered.code);
    expect(rendered.body).not.toContain("## Risk and rollback");
  });

  test("no evidence omits the Evidence section instead of asserting absence", () => {
    const rendered = buildPullRequestText(facts({ evidence: [] }));
    if (!rendered.ok) throw new Error(rendered.code);
    expect(rendered.body).not.toContain("## Evidence");
    expect(rendered.body).not.toContain("No evidence recorded.");
  });
});

describe("TC-PR-002 Closes is opt-in and Refs is the default", () => {
  test("Refs #<n> when the contract does not declare closes", () => {
    const rendered = buildPullRequestText(
      facts({ pullRequest: { number: 77, url: "https://example/77" } }),
    );
    if (!rendered.ok) throw new Error(rendered.code);
    expect(rendered.body.endsWith("Refs #77")).toBe(true);
    expect(rendered.body).not.toContain("Closes #77");
  });

  test("Closes #<n> when the contract declares closes true", () => {
    const rendered = buildPullRequestText(
      facts({ closes: true, pullRequest: { number: 77, url: "https://example/77" } }),
    );
    if (!rendered.ok) throw new Error(rendered.code);
    expect(rendered.body.endsWith("Closes #77")).toBe(true);
  });

  test("an over-bound description is refused, never truncated", () => {
    const rendered = buildPullRequestText(
      facts({
        deliveryRequest: {
          title: "feat(core): the delivery title",
          description: "x".repeat(16_385),
        },
      }),
    );
    expect(rendered.ok).toBe(false);
    if (rendered.ok) return;
    expect(rendered.code).toBe("message.authored.over-bound");
  });
});

describe("TC-PR-003 dogfood: this change's own pull request text", () => {
  test("message pr GH-521 prints the authored title and a body with Evidence", () => {
    const root = process.cwd();
    const path =
      "doc/changes/2026-12/2026-12-13--GH-521--message-composition-service/chg-GH-521-contract.yaml";
    const text = readFileSync(join(root, path), "utf8");
    const parsed = parseContractDocument(text, {
      parse: (value) => {
        const result = parseContractYaml(value, "repository-committed", path);
        return result.ok
          ? { ok: true, value: result.facts.values }
          : { ok: false, reason: "parse" };
      },
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const document = parsed.document;
    expect(document.deliveryRequest).toBeDefined();
    if (document.deliveryRequest === undefined) return;
    const rendered = buildPullRequestText({
      changeRef: "GH-521",
      deliveryRequest: document.deliveryRequest,
      closes: document.deliveryRequest.closes === true,
      generatedBy: "jaiship/0.0.0+templates/1",
      evidence: ["the phase verify is green"],
      risks: document.flags.risks.map((risk) => ({
        statement: risk.statement,
        mitigation: risk.mitigation,
      })),
    });
    if (!rendered.ok) throw new Error(`${rendered.code}: ${rendered.summary}`);
    expect(rendered.title).toBe(document.deliveryRequest.title);
    expect(rendered.body.startsWith(document.deliveryRequest.description)).toBe(true);
    expect(rendered.body).toContain("## Evidence");
    expect(rendered.body).toContain("## Risk and rollback");
    expect(rendered.body).toContain("Refs: GH-521");
    expect(
      /^\* (?:feat|fix|docs|test|refactor|chore|build|ci|perf|style|revert)\(/mu.test(
        rendered.body,
      ),
    ).toBe(false);
  });
});

describe("GH-546 tag channel leaves the pull request limits unchanged", () => {
  test("GH-546 pull request text keeps the commit/pr/squash 72 caps and Refs trailer while tagSubjectMax and tagLineMax are 120 and the tag heading stays out of the PR body", () => {
    expect(MESSAGE_GLOBAL_LIMITS.subjectMax).toBe(72);
    expect(MESSAGE_GLOBAL_LIMITS.lineMax).toBe(72);
    expect(MESSAGE_GLOBAL_LIMITS.tagSubjectMax).toBe(120);
    expect(MESSAGE_GLOBAL_LIMITS.tagLineMax).toBe(120);
    const rendered = buildPullRequestText(facts());
    if (!rendered.ok) throw new Error(`${rendered.code}: ${rendered.summary}`);
    expect(rendered.title).toBe("feat(core): the delivery title");
    expect(rendered.body).toContain("The authored description.");
    expect(rendered.body).toContain("Refs");
    expect(rendered.body).not.toContain("Archive of GH-521");
  });
});

describe("GH-421 TC-10 substituted seats in the pull-request report", () => {
  const seat = (overrides: Partial<MessageSubstitutedSeat> = {}): MessageSubstitutedSeat => ({
    seat: "pm",
    fromProvider: "coding-plan",
    fromModel: "coding-plan/claude-opus",
    toProvider: "deepseek",
    toModel: "deepseek/deepseek-reasoner",
    toProfile: "backup",
    cause: "peak-window",
    durationSeconds: 125,
    ...overrides,
  });

  test("no substituted seats keeps the pre-change PR body byte-identical", () => {
    const baseline = buildPullRequestText(facts());
    if (!baseline.ok) throw new Error(baseline.code);
    expect(baseline.body).toBe(
      "The authored description.\n\n## Evidence\n\n- cmd-structure: pass\n\nRefs: GH-521",
    );
    const withEmpty = buildPullRequestText(facts({ substitutedSeats: [] }));
    if (!withEmpty.ok) throw new Error(withEmpty.code);
    expect(withEmpty.body).toBe(baseline.body);
    expect(withEmpty.body).not.toContain("Substituted seats");
  });

  test("entries render one bounded line each naming seat, from/to provider+model, cause and duration", () => {
    const rendered = buildPullRequestText(
      facts({
        substitutedSeats: [
          seat(),
          seat({
            seat: "coder",
            fromProvider: "minimax",
            fromModel: undefined,
            toProvider: "deepseek",
            toModel: "deepseek-chat",
            cause: "quota-exhausted",
            durationSeconds: 90,
          }),
        ],
      }),
    );
    if (!rendered.ok) throw new Error(rendered.code);
    expect(rendered.body).toContain("## Substituted seats");
    const lines = rendered.body.split("## Substituted seats\n\n")[1]?.split("\n\n")[0]?.split("\n");
    expect(lines).toHaveLength(2);
    expect(lines?.[0]).toBe(
      "- pm: coding-plan/claude-opus -> deepseek/deepseek-reasoner cause=peak-window 125s",
    );
    expect(lines?.[1]).toBe("- coder: minimax -> deepseek/deepseek-chat cause=quota-exhausted 90s");
    for (const line of lines ?? []) {
      expect(line.length).toBeLessThanOrEqual(MESSAGE_GLOBAL_LIMITS.trailerLineMax);
    }
  });

  test("at most MESSAGE_SUBSTITUTED_SEAT_MAX entries render and each line respects the bound", () => {
    const many = Array.from({ length: MESSAGE_SUBSTITUTED_SEAT_MAX + 2 }, (_, index) =>
      seat({
        seat: `seat-${String(index)}`,
        fromModel: `provider/${"m".repeat(140)}`,
        toModel: `provider/${"n".repeat(140)}`,
      }),
    );
    const rendered = buildPullRequestText(facts({ substitutedSeats: many }));
    if (!rendered.ok) throw new Error(rendered.code);
    const lines = (
      rendered.body.split("## Substituted seats\n\n")[1]?.split("\n\n")[0]?.split("\n") ?? []
    ).filter((line) => line.length > 0);
    expect(lines).toHaveLength(MESSAGE_SUBSTITUTED_SEAT_MAX);
    expect(
      lines.some((line) => line.includes(`seat-${String(MESSAGE_SUBSTITUTED_SEAT_MAX)}`)),
    ).toBe(false);
    for (const line of lines) {
      expect(line.length).toBeLessThanOrEqual(MESSAGE_GLOBAL_LIMITS.trailerLineMax);
    }
  });

  test("production readDeliveryFacts reads lane seatSwitches with the injected clock", async () => {
    const home = mkdtempSync(join(process.cwd(), "tmp/tmpdir", "gh421-prod-pr-"));
    const now = Date.parse("2026-12-30T10:00:00.000Z");
    try {
      const brand = SYNTHETIC_BRAND;
      let capturedStore: StateStorePort | undefined;
      const program = await createProductionComposer({
        harnessVersionProbe: async () => ({
          status: "answered" as const,
          stdout: "opencode v2.3.2",
        }),
        environment: {
          HOME: home,
          PATH: "/usr/bin:/bin",
          GIT_CONFIG_GLOBAL: "/dev/null",
          GIT_CONFIG_SYSTEM: "/dev/null",
        },
        cwd: process.cwd(),
        homeDirectory: home,
        workingName: brand.binaryName,
        processId: 4242,
        signalHost: { once: () => undefined, removeListener: () => undefined },
        clock: { nowMs: () => now, nowIso: () => new Date(now).toISOString() },
        stateStoreWrap: (store) => {
          capturedStore = store;
          return store;
        },
      })(brand, { command: "message", groupScoped: false });
      if (capturedStore === undefined) throw new Error("no state store was composed");
      const lane: DispatchLaneRecord = {
        schema: DISPATCH_LANE_PAYLOAD_SCHEMA,
        ref: "GH-521",
        repository: "github.com/owner/repo",
        attemptId: "attempt-1",
        sessionId: "ses-1",
        harnessKind: "opencode",
        owner: { processId: 1, startedAt: "2026-12-30T09:00:00.000Z" },
        iterationOrdinal: 1,
        restartsConsumed: 0,
        state: "active",
        recordedAt: "2026-12-30T10:00:00.000Z",
        seatSwitches: [
          {
            switchId: "switch-1",
            seat: "pm",
            fromProvider: "coding-plan",
            fromModel: "coding-plan/claude-opus",
            fromProfile: "delivery",
            toProvider: "deepseek",
            toModel: "deepseek/deepseek-reasoner",
            toProfile: "backup",
            cause: "peak-window",
            switchedAt: "2026-12-30T09:55:00.000Z",
            endedAt: "2026-12-30T09:57:05.900Z",
          },
          {
            switchId: "switch-2",
            seat: "coder",
            fromProvider: "minimax",
            toProvider: "deepseek",
            toModel: "deepseek-chat",
            toProfile: "backup",
            cause: "quota-exhausted",
            switchedAt: "2026-12-30T09:58:00.000Z",
          },
        ],
      };
      const appended = appendDispatchLane(capturedStore, "seed-message-pr-lane", lane);
      expect(appended.ok).toBe(true);
      const stdout = bufferSink();
      const stderr = bufferSink();
      const exitCode = await runCli(
        ["--json", "message", "pr", "GH-521"],
        { stdout, stderr },
        {
          brand,
          clock: { now: () => 1 },
          newRunId: () => "run-prod-pr-sub",
          secrets: [],
          program: program as CommandProgram,
        },
      );
      expect(exitCode).toBe(0);
      expect(stderr.value).toBe("");
      const envelope = JSON.parse(stdout.value) as {
        readonly data?: { readonly body?: string };
      };
      const body = envelope.data?.body ?? "";
      expect(body).toContain("## Substituted seats");
      expect(body).toContain(
        "- pm: coding-plan/claude-opus -> deepseek/deepseek-reasoner cause=peak-window 125s",
      );
      expect(body).toContain(
        "- coder: minimax -> deepseek/deepseek-chat cause=quota-exhausted 120s",
      );
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});

describe("TC-PR-004 production delivery facts", () => {
  test("message pr GH-521 renders recorded evidence and never asserts an absent fact", async () => {
    const home = mkdtempSync(join(process.cwd(), "tmp/tmpdir", "gh521-prod-pr-"));
    try {
      const brand = SYNTHETIC_BRAND;
      const program = await createProductionComposer({
        harnessVersionProbe: async () => ({
          status: "answered" as const,
          stdout: "opencode v2.3.2",
        }),
        environment: {
          HOME: home,
          PATH: "/usr/bin:/bin",
          GIT_CONFIG_GLOBAL: "/dev/null",
          GIT_CONFIG_SYSTEM: "/dev/null",
        },
        cwd: process.cwd(),
        homeDirectory: home,
        workingName: brand.binaryName,
        processId: 4242,
        signalHost: { once: () => undefined, removeListener: () => undefined },
      })(brand, { command: "message", groupScoped: false });
      const stdout = bufferSink();
      const stderr = bufferSink();
      const exitCode = await runCli(
        ["--json", "message", "pr", "GH-521"],
        { stdout, stderr },
        {
          brand,
          clock: { now: () => 1 },
          newRunId: () => "run-prod-pr",
          secrets: [],
          program: program as CommandProgram,
        },
      );
      expect(exitCode).toBe(0);
      expect(stderr.value).toBe("");
      const envelope = JSON.parse(stdout.value) as {
        readonly data?: { readonly title?: string; readonly body?: string };
      };
      const body = envelope.data?.body ?? "";
      expect(envelope.data?.title).toBe(
        "feat(core): compose commit, pr and squash messages from one context",
      );
      expect(body).toContain("## Evidence");
      expect(body).toMatch(/review round [0-9]+: (?:pass|fail)/u);
      expect(body).toMatch(/gate change\.lint\.v1/u);
      expect(body).toMatch(/gate change\.preflight\.v1/u);
      expect(body).not.toContain("No evidence recorded.");
      expect(body).toMatch(/Refs(?: #\d+|: GH-521)$/u);
      expect(body).not.toContain("Closes #");
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});

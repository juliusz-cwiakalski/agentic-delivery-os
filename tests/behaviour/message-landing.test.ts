/**
 * GH-521 PH-06 — the landing text (AC-10, AC-18, AC-20, AC-21).
 *
 * `buildLandingText` renders the squash title and body from the declared
 * contract facts: the declared squash title else the delivery title, the
 * authored squash text else the description, a bounded evidence tail and the
 * trailers. Authored bytes are never truncated; an over-bound body or a body
 * shaped as a commit inventory is refused. The merge decision validates the
 * same pair through the same composer, so a value it refuses never lands.
 *
 * The dogfood case reads this change's own contract and asserts the rendered
 * landing is its authored text, not a commit inventory.
 */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { parseContractYaml } from "@delivery-os/adapters/file";
import { parseContractDocument } from "@delivery-os/core";
import { type CommandProgram, runCli } from "../../packages/cli/src/index";
import { createProductionComposer } from "../../packages/cli/src/production";
import { MESSAGE_GLOBAL_LIMITS } from "../../packages/core/src/contracts/index";
import { decideLandingMetadata } from "../../packages/core/src/domain/merge-contract-metadata";
import {
  buildLandingText,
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
  evidence: [],
  ...overrides,
});

const bodyOf = (input: MessageDeliveryTextFacts): string => {
  const result = buildLandingText(input);
  if (!result.ok) throw new Error(`expected a rendered landing, got ${result.code}`);
  return result.body;
};

describe("TC-LAND-001 the landing pair is the declared squash text else the delivery text", () => {
  test("the squash title and message win when declared", () => {
    const rendered = buildLandingText(
      facts({
        squash: {
          commitTitle: "feat(core): the squash title",
          commitMessage: "The authored squash message.",
        },
      }),
    );
    if (!rendered.ok) throw new Error(rendered.code);
    expect(rendered.title).toBe("feat(core): the squash title");
    expect(rendered.body.startsWith("The authored squash message.")).toBe(true);
  });

  test("the delivery request values render when squash is absent", () => {
    const rendered = buildLandingText(facts());
    if (!rendered.ok) throw new Error(rendered.code);
    expect(rendered.title).toBe("feat(core): the delivery title");
    expect(rendered.body.startsWith("The authored description.")).toBe(true);
  });

  test("the trailers carry Refs, Areas, Generated-by and Co-authored-by", () => {
    const body = bodyOf(facts({ areas: ["core", "tests"], coAuthors: ["agent <a@example.com>"] }));
    expect(body).toContain("Refs: GH-521");
    expect(body).toContain("Areas: core, tests");
    expect(body).toContain("Generated-by: jaiship/0.0.0+templates/1");
    expect(body).toContain("Co-authored-by: agent <a@example.com>");
  });

  test("Closes appears only when declared, and Refs is always present", () => {
    const open = bodyOf(facts({ pullRequest: { number: 77, url: "https://example/77" } }));
    expect(open).toContain("Refs: GH-521");
    expect(open).not.toContain("Closes: #77");
    const closed = bodyOf(
      facts({ closes: true, pullRequest: { number: 77, url: "https://example/77" } }),
    );
    expect(closed).toContain("Closes: #77");
    expect(closed).toContain("Refs: GH-521");
  });
});

describe("TC-LAND-002 the evidence tail is bounded and omitted when empty", () => {
  test("no evidence omits the Evidence block", () => {
    const body = bodyOf(facts());
    expect(body).not.toContain("Evidence:");
  });

  test("at most ten evidence lines render, each one line", () => {
    const evidence = Array.from({ length: 12 }, (_, index) => `evidence ${index}\nsecond line`);
    const body = bodyOf(facts({ evidence }));
    expect(body).toContain("Evidence:");
    expect(body).toContain("- evidence 0 second line");
    expect(body).toContain("- evidence 9 second line");
    expect(body).not.toContain("evidence 10");
  });
});

describe("TC-LAND-003 an over-bound or inventory body is refused, never truncated", () => {
  test("61 authored lines are refused", () => {
    const rendered = buildLandingText(
      facts({
        squash: {
          commitTitle: "feat(core): the squash title",
          commitMessage: Array.from({ length: 61 }, () => "line").join("\n"),
        },
      }),
    );
    expect(rendered.ok).toBe(false);
    if (rendered.ok) return;
    expect(rendered.code).toBe("message.authored.over-bound");
  });

  test("6,001 authored characters are refused", () => {
    const rendered = buildLandingText(
      facts({
        squash: {
          commitTitle: "feat(core): the squash title",
          commitMessage: "a".repeat(6_001),
        },
      }),
    );
    expect(rendered.ok).toBe(false);
    if (rendered.ok) return;
    expect(rendered.code).toBe("message.authored.over-bound");
  });

  test("a commit-inventory body is refused before any landing", () => {
    const rendered = buildLandingText(
      facts({
        squash: {
          commitTitle: "feat(core): the squash title",
          commitMessage:
            "The authored text.\n\n* feat(core): an inventory line\n* fix(cli): another",
        },
      }),
    );
    expect(rendered.ok).toBe(false);
    if (rendered.ok) return;
    expect(rendered.code).toBe("message.squash.inventory");
  });

  test("the merge decision refuses the same inventory body with zero bytes transmitted", () => {
    const decision = decideLandingMetadata({
      changeRef: "GH-521",
      sourceRef: "feat/GH-521/message-composition-service",
      providerTitle: "feat(core): the delivery title",
      read: {
        kind: "declared",
        contract: {
          deliveryRequest: {
            title: "feat(core): the delivery title",
            description: "The authored description.",
          },
          squash: {
            commitTitle: "feat(core): the squash title",
            commitMessage: "* feat(core): an inventory line",
          },
        },
      },
    });
    expect(decision).toEqual({
      kind: "refused",
      code: "merge.landing-subject-unusable",
      reason: "residual-non-conforming",
    });
  });
});

describe("TC-LAND-004 dogfood: this change's own landing is authored, not an inventory", () => {
  test("message landing GH-521 renders the contract's squash text", () => {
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
    expect(document.squash).toBeDefined();
    expect(document.deliveryRequest).toBeDefined();
    if (document.squash === undefined || document.deliveryRequest === undefined) return;
    const rendered = buildLandingText({
      changeRef: "GH-521",
      deliveryRequest: document.deliveryRequest,
      closes: document.deliveryRequest.closes === true,
      generatedBy: "jaiship/0.0.0+templates/1",
      evidence: [],
      squash: document.squash,
    });
    if (!rendered.ok) throw new Error(`${rendered.code}: ${rendered.summary}`);
    expect(rendered.title).toBe(document.squash.commitTitle);
    expect(rendered.body.startsWith(document.squash.commitMessage)).toBe(true);
    expect(rendered.body).toContain("Refs: GH-521");
    // The inventory shape the old provider fallback produced is absent.
    expect(
      /^\* (?:feat|fix|docs|test|refactor|chore|build|ci|perf|style|revert)\(/mu.test(
        rendered.body,
      ),
    ).toBe(false);
  });
});

describe("GH-546 tag channel leaves the landing squash caps unchanged", () => {
  test("GH-546 landing text keeps commit/pr/squash caps at 72 while the tag channel declares tagSubjectMax and tagLineMax 120, and the rendered body still carries Refs without a tag-only heading", () => {
    expect(MESSAGE_GLOBAL_LIMITS.subjectMax).toBe(72);
    expect(MESSAGE_GLOBAL_LIMITS.lineMax).toBe(72);
    expect(MESSAGE_GLOBAL_LIMITS.tagSubjectMax).toBe(120);
    expect(MESSAGE_GLOBAL_LIMITS.tagLineMax).toBe(120);
    const body = bodyOf(facts());
    expect(body).toContain("The authored description.");
    expect(body).toContain("Refs: GH-521");
    expect(body).not.toContain("Archive of GH-521");
    expect(body.split("\n").every((line) => line.length <= 100)).toBe(true);
  });
});

describe("GH-421 TC-15 substituted seats block in the landing text", () => {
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

  test("no substitutions keeps the landing body byte-identical and omits the block", () => {
    const baseline = bodyOf(facts());
    expect(bodyOf(facts({ substitutedSeats: [] }))).toBe(baseline);
    expect(baseline).not.toContain("Substituted seats");
  });

  test("substitutions render a bounded block before the trailers", () => {
    const body = bodyOf(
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
    expect(body).toContain("Substituted seats:");
    expect(body).toContain(
      "- pm: coding-plan/claude-opus -> deepseek/deepseek-reasoner cause=peak-window 125s",
    );
    expect(body).toContain("- coder: minimax -> deepseek/deepseek-chat cause=quota-exhausted 90s");
    expect(body.indexOf("Substituted seats:")).toBeLessThan(body.indexOf("Refs: GH-521"));
  });

  test("the block stays bounded at MESSAGE_SUBSTITUTED_SEAT_MAX one-line entries under the trailer bound", () => {
    const many = Array.from({ length: MESSAGE_SUBSTITUTED_SEAT_MAX + 3 }, (_, index) =>
      seat({
        seat: `seat-${String(index)}`,
        fromModel: `provider/${"m".repeat(140)}`,
        toModel: `provider/${"n".repeat(140)}`,
      }),
    );
    const body = bodyOf(facts({ substitutedSeats: many }));
    const lines = body
      .split("Substituted seats:\n\n")[1]
      ?.split("\n\n")[0]
      ?.split("\n")
      .filter((line) => line.length > 0);
    expect(lines).toHaveLength(MESSAGE_SUBSTITUTED_SEAT_MAX);
    expect(
      lines?.some((line) => line.includes(`seat-${String(MESSAGE_SUBSTITUTED_SEAT_MAX)}`)),
    ).toBe(false);
    for (const line of lines ?? []) {
      expect(line.length).toBeLessThanOrEqual(MESSAGE_GLOBAL_LIMITS.trailerLineMax);
    }
  });
});

describe("TC-LAND-005 production delivery facts", () => {
  test("message landing GH-521 renders recorded evidence and derived Areas, and omits absent metadata", async () => {
    const home = mkdtempSync(join(process.cwd(), "tmp/tmpdir", "gh521-prod-landing-"));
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
        ["--json", "message", "landing", "GH-521"],
        { stdout, stderr },
        {
          brand,
          clock: { now: () => 1 },
          newRunId: () => "run-prod-landing",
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
      expect(body).toContain("Evidence:");
      expect(body).toMatch(/review round [0-9]+: (?:pass|fail)/u);
      expect(body).toMatch(/gate change\.lint\.v1/u);
      expect(body).toMatch(/Areas: .*tests/u);
      expect(body).toMatch(/Areas: .*core/u);
      expect(body).toContain("Refs: GH-521");
      expect(body).toContain("Generated-by:");
      expect(body).not.toContain("No evidence recorded.");
      expect(body).not.toContain("Co-authored-by:");
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});

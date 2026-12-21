/**
 * GH-521 TC-06 / AC-02, AC-10, AC-11 — the read-only message family renders,
 * shows, lints, explains and prints the pull request and landing text from
 * injected reads, with a classified refusal and no side effect.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type CommandInvocation, runCli } from "../../packages/cli/src/index";
import {
  createMessageCommandDefinition,
  type MessageCommandRuntime,
} from "../../packages/cli/src/commands/message";
import type { MessageDeliveryTextFacts } from "../../packages/core/src/messages/index";
import { bufferSink, SYNTHETIC_BRAND } from "../golden/helpers";

const ROOT = process.cwd();
const contextPath = join(ROOT, "tests/fixtures/message/contexts/step.done.json");

const facts: MessageDeliveryTextFacts = {
  changeRef: "GH-521",
  deliveryRequest: { title: "Compose messages", description: "The authored description." },
  closes: false,
  pullRequest: { number: 77, url: "https://example/77" },
  generatedBy: "jaiship/0.0.0+templates/1",
  evidence: ["cmd-structure: pass"],
  risks: [
    { statement: "Risk one", mitigation: "Mitigation one" },
    { statement: "Risk two", mitigation: "Mitigation two" },
    { statement: "Risk three", mitigation: "Mitigation three" },
    { statement: "Risk four", mitigation: "Mitigation four" },
  ],
};

const runtime = (overrides: Partial<MessageCommandRuntime> = {}): MessageCommandRuntime => ({
  readContextFile: (path) => (path === contextPath ? readFileSync(contextPath, "utf8") : undefined),
  readTemplates: () => ({ sources: [], trackerPrefixes: ["GH"] }),
  readDeliveryFacts: () => facts,
  readCommitTelemetry: (sha) => ({
    sha,
    operation: "step.done",
    templateId: "step.done.v1",
    templateVersion: "1",
    contextHash: "a".repeat(64),
    trailers: ["Refs: GH-521"],
  }),
  ...overrides,
});

const invocation = (
  positionals: readonly string[],
  flags: Record<string, unknown> = {},
): CommandInvocation => ({
  command: "message",
  flags: flags as never,
  argv: ["message", ...positionals],
  positionals,
  brand: {} as CommandInvocation["brand"],
});

const run = async (
  definition: ReturnType<typeof createMessageCommandDefinition>,
  args: readonly string[],
  flags: Record<string, unknown> = {},
) => {
  const result = (await definition.handler(invocation(args, flags))) as Record<string, unknown>;
  return (result["data"] ?? result) as Record<string, unknown>;
};

const runCliMessage = async (
  argv: readonly string[],
  overrides: Partial<MessageCommandRuntime> = {},
) => {
  const stdout = bufferSink();
  const stderr = bufferSink();
  const exitCode = await runCli(
    [...argv],
    { stdout, stderr },
    {
      brand: SYNTHETIC_BRAND,
      clock: { now: () => 1 },
      newRunId: () => "run-message-cli",
      secrets: [],
      program: { commands: { message: createMessageCommandDefinition(runtime(overrides)) } },
    },
  );
  return { exitCode, stdout: stdout.value, stderr: stderr.value };
};

describe("TC-06 message command family", () => {
  test("every message verb prints non-empty human stdout", async () => {
    const cases: readonly { readonly argv: readonly string[]; readonly contains: string }[] = [
      {
        argv: ["message", "render", "step.done", "--context", contextPath],
        contains: "feat(commit): add the trailer vocabulary",
      },
      { argv: ["message", "show", "step.done"], contains: "step.done.v1" },
      { argv: ["message", "lint"], contains: "templates:" },
      {
        argv: ["message", "explain", "1".repeat(40)],
        contains: "context-hash:",
      },
      { argv: ["message", "pr", "GH-521"], contains: "Compose messages" },
      { argv: ["message", "landing", "GH-521"], contains: "Compose messages" },
    ];
    for (const entry of cases) {
      const result = await runCliMessage(entry.argv);
      expect(result.exitCode, entry.argv.join(" ")).toBe(0);
      expect(result.stdout, entry.argv.join(" ")).toContain(entry.contains);
      expect(result.stdout.endsWith("\n"), entry.argv.join(" ")).toBe(true);
      expect(result.stdout.endsWith("\n\n"), entry.argv.join(" ")).toBe(false);
    }
  });

  test("render prints the rendered bytes for the operation", async () => {
    const definition = createMessageCommandDefinition(runtime());
    const data = await run(definition, ["render", "step.done"], { "--context": contextPath });
    expect(data.subject).toBe("feat(commit): add the trailer vocabulary");
    expect(data.message).toContain("Refs: GH-521");
  });

  test("render refuses a context whose operation does not match", async () => {
    const definition = createMessageCommandDefinition(runtime());
    const data = await run(definition, ["render", "review.verdict"], { "--context": contextPath });
    expect(data.error).toMatchObject({ code: "message.context.invalid" });
  });

  test("show prints the effective template and the winning layer", async () => {
    const definition = createMessageCommandDefinition(runtime());
    const data = await run(definition, ["show", "step.done"]);
    const templates = data.templates as readonly { layer: string; id: string }[];
    expect(templates[0]?.layer).toBe("shipped");
    expect(templates[0]?.id).toBe("step.done.v1");
  });

  test("show honours --effective and --layers prints each declaring layer's diff", async () => {
    const overrides = {
      readTemplates: () => ({
        sources: [
          {
            layer: "repository-committed" as const,
            document: {
              version: 1,
              templates: {
                "step.done.v1": { subject: { summary: [{ const: "committed summary" }] } },
              },
            },
          },
          {
            layer: "repository-local" as const,
            document: {
              version: 1,
              templates: {
                "step.done.v1": { limits: { subjectMax: 64 } },
              },
            },
          },
        ],
        trackerPrefixes: ["GH"],
      }),
    };
    const definition = createMessageCommandDefinition(runtime(overrides));
    const effective = await run(definition, ["show", "step.done"], { "--effective": true });
    expect(effective.effective).toBe(true);
    const templates = effective.templates as readonly { layer: string }[];
    expect(templates[0]?.layer).toBe("repository-local");

    const withLayers = await run(definition, ["show", "step.done"], { "--layers": true });
    const layers = withLayers.layers as readonly {
      layer: string;
      templates: readonly string[];
      diff: Record<string, unknown>;
    }[];
    expect(layers.map((entry) => entry.layer)).toEqual([
      "shipped",
      "repository-committed",
      "repository-local",
    ]);
    expect(layers[1]?.templates).toEqual(["step.done.v1"]);
    expect(layers[1]?.diff).toEqual({
      "step.done.v1": { subject: { summary: [{ const: "committed summary" }] } },
    });
    expect(layers[2]?.diff).toEqual({ "step.done.v1": { limits: { subjectMax: 64 } } });
    expect(Object.keys(layers[0]?.diff ?? {})).toContain("step.done.v1");
  });

  test("show --layers human output includes the contributed diff", async () => {
    const result = await runCliMessage(["message", "show", "step.done", "--layers"], {
      readTemplates: () => ({
        sources: [
          {
            layer: "repository-local",
            document: {
              version: 1,
              templates: {
                "step.done.v1": { limits: { subjectMax: 64 } },
              },
            },
          },
        ],
        trackerPrefixes: ["GH"],
      }),
    });
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("repository-local");
    expect(result.stdout).toContain("subjectMax");
    expect(result.stdout.endsWith("\n")).toBe(true);
  });

  test("lint is green on the shipped registry and refuses a broken override", async () => {
    const green = await run(createMessageCommandDefinition(runtime()), ["lint"]);
    expect(green.failures).toEqual([]);
    const broken = await run(
      createMessageCommandDefinition(
        runtime({
          readTemplates: () => ({
            sources: [
              {
                layer: "repository-local",
                document: {
                  version: 1,
                  templates: { "step.done.v1": { limits: { subjectMax: 999 } } },
                },
              },
            ],
          }),
        }),
      ),
      ["lint"],
    );
    expect((broken.failures as readonly unknown[]).length).toBeGreaterThan(0);
  });

  test("explain prints the recorded template identity and context hash", async () => {
    const definition = createMessageCommandDefinition(runtime());
    const data = await run(definition, ["explain", "1".repeat(40)]);
    expect(data.templateId).toBe("step.done.v1");
    expect(data.contextHash).toBe("a".repeat(64));
  });

  test("pr prints the authored title verbatim and at most three risk pairs", async () => {
    const definition = createMessageCommandDefinition(runtime());
    const data = await run(definition, ["pr", "GH-521"]);
    expect(data.title).toBe("Compose messages");
    const body = data.body as string;
    expect(body).toContain("The authored description.");
    expect(body).toContain("## Evidence");
    expect(body).toContain("## Risk and rollback");
    expect(body).toContain("Risk three");
    expect(body).not.toContain("Risk four");
    expect(body).toContain("Refs #77");
  });

  test("landing emits Closes only when the contract declares closes true", async () => {
    const closed = await run(
      createMessageCommandDefinition(
        runtime({ readDeliveryFacts: () => ({ ...facts, closes: true }) }),
      ),
      ["landing", "GH-521"],
    );
    expect(closed.body as string).toContain("Closes: #77");
    const open = await run(createMessageCommandDefinition(runtime()), ["landing", "GH-521"]);
    expect(open.body as string).not.toContain("Closes: #77");
  });

  test("an over-bound delivery description is refused and never truncated", async () => {
    const data = await run(
      createMessageCommandDefinition(
        runtime({
          readDeliveryFacts: () => ({
            ...facts,
            deliveryRequest: { title: "Compose messages", description: "x".repeat(16_385) },
          }),
        }),
      ),
      ["pr", "GH-521"],
    );
    expect(data.error).toMatchObject({ code: "message.authored.over-bound" });
  });

  test("an unknown verb is refused", async () => {
    const data = await run(createMessageCommandDefinition(runtime()), ["unknown"]);
    expect(data.error).toMatchObject({ code: "input.value.rejected" });
  });
});

describe("GH-546 TC-01 archive.tag message command", () => {
  const archiveContextPath = join(ROOT, "tests/fixtures/message/contexts/archive.tag.json");
  const runtimeWithArchive = (
    overrides: Partial<MessageCommandRuntime> = {},
  ): MessageCommandRuntime =>
    runtime({
      readContextFile: (path) =>
        path === archiveContextPath ? readFileSync(archiveContextPath, "utf8") : undefined,
      ...overrides,
    });

  test("GH-546 message show archive.tag --effective --layers prints the shipped archive.tag.v1 template and each overriding layer's diff with product and repository-committed overrides taking declared precedence, and message render archive.tag --channel tag renders the tag message while an unknown channel is refused naming commit, pr, squash or tag", async () => {
    const layers = {
      readTemplates: () => ({
        sources: [
          {
            layer: "product" as const,
            document: {
              version: 1,
              templates: {
                "archive.tag.v1": { limits: { bodyMaxChars: 3500 } },
              },
            },
          },
          {
            layer: "repository-committed" as const,
            document: {
              version: 1,
              templates: {
                "archive.tag.v1": { subject: { summary: [{ from: "landing.tagName" }] } },
              },
            },
          },
        ],
        trackerPrefixes: ["GH"],
      }),
    };
    const definition = createMessageCommandDefinition(runtimeWithArchive(layers));
    const shown = await run(definition, ["show", "archive.tag"], {
      "--effective": true,
      "--layers": true,
    });
    expect(shown.effective).toBe(true);
    const templates = shown.templates as readonly {
      id: string;
      channel: string;
      layer: string;
      declaringLayers: readonly string[];
    }[];
    expect(templates[0]?.id).toBe("archive.tag.v1");
    expect(templates[0]?.channel).toBe("tag");
    expect(templates[0]?.layer).toBe("repository-committed");
    expect(templates[0]?.declaringLayers).toEqual([
      "shipped",
      "product",
      "repository-committed",
    ]);
    const layerList = shown.layers as readonly {
      layer: string;
      templates: readonly string[];
      diff: Record<string, unknown>;
    }[];
    expect(layerList.map((entry) => entry.layer)).toEqual([
      "shipped",
      "product",
      "repository-committed",
    ]);
    expect(layerList[0]?.templates).toEqual(["archive.tag.v1"]);
    expect(layerList[1]?.diff).toEqual({
      "archive.tag.v1": { limits: { bodyMaxChars: 3500 } },
    });
    expect(layerList[2]?.diff).toEqual({
      "archive.tag.v1": { subject: { summary: [{ from: "landing.tagName" }] } },
    });

    const human = await runCliMessage(["message", "show", "archive.tag", "--effective", "--layers"], {
      readTemplates: layers.readTemplates,
    });
    expect(human.exitCode).toBe(0);
    expect(human.stdout).toContain("repository-committed");
    expect(human.stdout).toContain("archive.tag.v1");

    const rendered = await run(definition, ["render", "archive.tag"], {
      "--context": archiveContextPath,
      "--channel": "tag",
    });
    expect(rendered.templateId).toBe("archive.tag.v1");
    expect(rendered.channel).toBe("tag");
    expect(rendered.subject).toBe("archive/2026-12-14/GH-521");
    expect(rendered.message as string).toContain("Archive of GH-521");
    expect(rendered.message as string).not.toContain("archive/2026-12-14/GH-521\n");
    expect(rendered.message as string).toContain("Steps: PH-01-S01");

    const refused = await run(definition, ["render", "archive.tag"], {
      "--context": archiveContextPath,
      "--channel": "bogus",
    });
    expect(refused.error).toMatchObject({
      code: "input.value.rejected",
      summary: "the channel must be commit, pr, squash or tag",
    });
  });
});

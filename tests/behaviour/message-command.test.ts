/**
 * GH-521 TC-06 / AC-02, AC-10, AC-11 — the read-only message family renders,
 * shows, lints, explains and prints the pull request and landing text from
 * injected reads, with a classified refusal and no side effect.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { CommandInvocation } from "../../packages/cli/src/index";
import {
  createMessageCommandDefinition,
  type MessageCommandRuntime,
} from "../../packages/cli/src/commands/message";
import type { MessageDeliveryTextFacts } from "../../packages/core/src/messages/index";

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
  readContextFile: (path) =>
    path === contextPath ? readFileSync(contextPath, "utf8") : undefined,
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

const invocation = (positionals: readonly string[], flags: Record<string, unknown> = {}): CommandInvocation => ({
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

describe("TC-06 message command family", () => {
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
                document: { version: 1, templates: { "step.done.v1": { limits: { subjectMax: 999 } } } },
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
      createMessageCommandDefinition(runtime({ readDeliveryFacts: () => ({ ...facts, closes: true }) })),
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

/**
 * `message` command family (GH-521 PH-03; design section 5.8).
 *
 * The family is read-only: `render`, `show`, `lint`, `explain`, `pr` and
 * `landing`. Every write stays in the command that owns it. Handlers take
 * injected runtimes and return data or a classified failure; the definition
 * supplies the verdict-to-exit projection.
 */
import type {
  MessageContext,
  MessageLayerSource,
  MessageTemplate,
  MessageTemplateDocument,
  MessageTemplateLayer,
} from "@delivery-os/core/contracts";
import {
  buildLandingText,
  buildPullRequestText,
  composeMessage,
  lintMessageTemplates,
  MESSAGE_TEMPLATES,
  resolveMessageTemplates,
  type MessageDeliveryTextFacts,
} from "@delivery-os/core";
import type { CommandDefinition, CommandInvocation } from "../index.js";

/** The injected read surface; all I/O is supplied by the composition root. */
export type MessageCommandRuntime = {
  readonly readContextFile?: (path: string) => string | undefined;
  readonly readTemplates?: () => {
    readonly sources: readonly MessageLayerSource[];
    readonly trackerPrefixes?: readonly string[];
  };
  readonly readDeliveryFacts?: (ref: string) => MessageDeliveryTextFacts | undefined;
  readonly readCommitTelemetry?: (
    sha: string,
  ) => MessageExplainData | undefined | Promise<MessageExplainData | undefined>;
};

/** The data `message explain` prints. */
export type MessageExplainData = {
  readonly sha: string;
  readonly operation: string;
  readonly templateId: string;
  readonly templateVersion: string;
  readonly contextHash: string;
  readonly trailers?: readonly string[];
};

type HandlerResult = { readonly data: unknown } | { readonly error: Record<string, unknown> };

const usage = (summary: string): HandlerResult => ({
  error: { kind: "input", code: "input.value.rejected", summary },
});

const messageFailure = (code: string, summary: string): HandlerResult => ({
  error: { kind: "message", code, summary },
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isContext = (value: unknown): value is MessageContext =>
  isRecord(value) && value["schema"] === "delivery.message.context.v1";

const layersOf = (runtime: MessageCommandRuntime): readonly MessageLayerSource[] =>
  runtime.readTemplates?.().sources ?? [];

const prefixesOf = (runtime: MessageCommandRuntime): readonly string[] | undefined =>
  runtime.readTemplates?.().trackerPrefixes;

const renderHandler = (
  runtime: MessageCommandRuntime,
  invocation: CommandInvocation,
): HandlerResult => {
  const { positionals, flags } = invocation;
  if (positionals.length !== 2) {
    return usage("usage: message render <operation> --context <file|->");
  }
  const contextPath = typeof flags["--context"] === "string" ? flags["--context"] : undefined;
  if (contextPath === undefined) {
    return usage("usage: message render <operation> --context <file|->");
  }
  const text = runtime.readContextFile?.(contextPath);
  if (text === undefined) {
    return messageFailure("message.context.invalid", `the context file ${contextPath} is unreadable`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    return messageFailure("message.context.invalid", `the context file ${contextPath} is not JSON`);
  }
  if (!isContext(parsed)) {
    return messageFailure("message.context.invalid", "the value is not a delivery.message.context.v1");
  }
  const requested = positionals[1] as string;
  if (parsed.operation.kind !== requested) {
    return messageFailure(
      "message.context.invalid",
      `the context operation ${parsed.operation.kind} is not ${requested}`,
    );
  }
  const channel = typeof flags["--channel"] === "string" ? flags["--channel"] : undefined;
  if (channel !== undefined && !["commit", "pr", "squash"].includes(channel)) {
    return usage("the channel must be commit, pr or squash");
  }
  const resolution = resolveMessageTemplates(MESSAGE_TEMPLATES, layersOf(runtime));
  const templates: readonly MessageTemplate[] = resolution.templates.map((entry) => entry.template);
  const prefixes = prefixesOf(runtime);
  const rendered = composeMessage({
    context: parsed,
    templates,
    ...(channel === undefined ? {} : { channel: channel as "commit" | "pr" | "squash" }),
    ...(prefixes === undefined ? {} : { trackerPrefixes: prefixes }),
  });
  if (!rendered.ok) return messageFailure(rendered.code, rendered.summary);
  return {
    data: {
      operation: parsed.operation.kind,
      channel: channel ?? "commit",
      templateId: rendered.templateId,
      templateVersion: rendered.templateVersion,
      contextHash: rendered.contextHash,
      subject: rendered.subject,
      body: rendered.body,
      trailerLines: rendered.trailerLines,
      message: rendered.message,
    },
  };
};

const showHandler = (
  runtime: MessageCommandRuntime,
  invocation: CommandInvocation,
): HandlerResult => {
  const { positionals, flags } = invocation;
  if (positionals.length !== 2) return usage("usage: message show <operation> [--effective] [--layers]");
  const operation = positionals[1] as string;
  const resolution = resolveMessageTemplates(MESSAGE_TEMPLATES, layersOf(runtime));
  const found = resolution.templates.filter((entry) => entry.template.operation === operation);
  if (found.length === 0) {
    return messageFailure("message.registry.missing", `no template exists for ${operation}`);
  }
  const templates = found.map((entry) => ({
    id: entry.template.id,
    channel: entry.template.channel,
    layer: entry.layer,
    declaringLayers: entry.declaringLayers,
    template: entry.template,
  }));
  const layers =
    flags["--layers"] === true
      ? layersOf(runtime).map((source) => ({
          layer: source.layer,
          templates: Object.keys(source.document.templates).sort(),
        }))
      : undefined;
  return { data: { operation, templates, ...(layers === undefined ? {} : { layers }) } };
};

const lintHandler = (runtime: MessageCommandRuntime): HandlerResult => {
  const resolution = resolveMessageTemplates(MESSAGE_TEMPLATES, layersOf(runtime));
  const failures = [
    ...resolution.failures.map((failure) => ({
      code: "message.layer.invalid",
      summary: failure.detail,
      layer: failure.layer,
    })),
    ...lintMessageTemplates(
      resolution.templates.map((entry) => entry.template),
      prefixesOf(runtime),
    ),
  ];
  return { data: { templateCount: resolution.templates.length, failures } };
};

const explainHandler = async (
  runtime: MessageCommandRuntime,
  positionals: readonly string[],
): Promise<HandlerResult> => {
  if (positionals.length !== 2) return usage("usage: message explain <sha>");
  const sha = positionals[1] as string;
  const data = await runtime.readCommitTelemetry?.(sha);
  if (data === undefined) {
    return messageFailure("message.context.invalid", `no commit telemetry is recorded for ${sha}`);
  }
  return { data };
};

const deliveryHandler = (
  runtime: MessageCommandRuntime,
  invocation: CommandInvocation,
  surface: "pr" | "landing",
): HandlerResult => {
  const { positionals } = invocation;
  if (positionals.length !== 2) return usage(`usage: message ${surface} <ref>`);
  const ref = positionals[1] as string;
  const facts = runtime.readDeliveryFacts?.(ref);
  if (facts === undefined) {
    return messageFailure("message.context.invalid", `the delivery request for ${ref} is unreadable`);
  }
  const rendered = surface === "pr" ? buildPullRequestText(facts) : buildLandingText(facts);
  if (!rendered.ok) return messageFailure(rendered.code, rendered.summary);
  return { data: { ref, surface, title: rendered.title, body: rendered.body } };
};

/** Build the read-only message command definition. */
export const createMessageCommandDefinition = (
  runtime: MessageCommandRuntime,
): CommandDefinition => ({
  flags: ["--context", "--channel", "--layers", "--effective"],
  requiresValue: ["--context", "--channel"],
  positionals: { max: 3 },
  exitProjection: (data) => {
    if (isRecord(data) && Array.isArray(data["failures"]) && data["failures"].length > 0) {
      return "user-validation";
    }
    return "success";
  },
  handler: (invocation) => {
    const subcommand = invocation.positionals[0];
    if (subcommand === "render") return renderHandler(runtime, invocation);
    if (subcommand === "show") return showHandler(runtime, invocation);
    if (subcommand === "lint") return lintHandler(runtime);
    if (subcommand === "explain") return explainHandler(runtime, invocation.positionals);
    if (subcommand === "pr") return deliveryHandler(runtime, invocation, "pr");
    if (subcommand === "landing") return deliveryHandler(runtime, invocation, "landing");
    return usage("usage: message <render|show|lint|explain|pr|landing> ...");
  },
});

/** The layer documents a caller may pass to `show` and `lint` (documented shape). */
export type MessageLayerDocument = MessageTemplateDocument;
export type MessageLayerName = MessageTemplateLayer;

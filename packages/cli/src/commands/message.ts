/**
 * `message` command family (GH-521 PH-03; design section 5.8).
 *
 * The family is read-only: `render`, `show`, `lint`, `explain`, `pr` and
 * `landing`. Every write stays in the command that owns it. Handlers take
 * injected runtimes and return data or a classified failure; the definition
 * supplies the verdict-to-exit projection.
 */
import type {
  MessageChannel,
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
  layerContribution,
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
    return messageFailure(
      "message.context.invalid",
      `the context file ${contextPath} is unreadable`,
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    return messageFailure("message.context.invalid", `the context file ${contextPath} is not JSON`);
  }
  if (!isContext(parsed)) {
    return messageFailure(
      "message.context.invalid",
      "the value is not a delivery.message.context.v1",
    );
  }
  const requested = positionals[1] as string;
  if (parsed.operation.kind !== requested) {
    return messageFailure(
      "message.context.invalid",
      `the context operation ${parsed.operation.kind} is not ${requested}`,
    );
  }
  const channel = typeof flags["--channel"] === "string" ? flags["--channel"] : undefined;
  if (channel !== undefined && !["commit", "pr", "squash", "tag"].includes(channel)) {
    return usage("the channel must be commit, pr, squash or tag");
  }
  const resolution = resolveMessageTemplates(MESSAGE_TEMPLATES, layersOf(runtime));
  const templates: readonly MessageTemplate[] = resolution.templates.map((entry) => entry.template);
  const prefixes = prefixesOf(runtime);
  const rendered = composeMessage({
    context: parsed,
    templates,
    ...(channel === undefined ? {} : { channel: channel as MessageChannel }),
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
  if (positionals.length !== 2)
    return usage("usage: message show <operation> [--effective] [--layers]");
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
  const effective = flags["--effective"] === true;
  const ids = [...new Set(found.map((entry) => entry.template.id))].sort();
  const shippedDiff: Record<string, unknown> = {};
  const shippedIds: string[] = [];
  for (const template of MESSAGE_TEMPLATES) {
    if (!ids.includes(template.id)) continue;
    shippedIds.push(template.id);
    shippedDiff[template.id] = {
      operation: template.operation,
      channel: template.channel,
      subject: template.subject,
      body: template.body,
      trailers: template.trailers,
      limits: template.limits,
    };
  }
  const layers =
    flags["--layers"] === true
      ? [
          { layer: "shipped" as const, templates: shippedIds, diff: shippedDiff },
          ...layersOf(runtime).map((source) =>
            layerContribution(source.layer, source.document, ids),
          ),
        ].filter((entry) => entry.templates.length > 0)
      : undefined;
  return {
    data: {
      operation,
      ...(effective ? { effective: true } : {}),
      templates,
      ...(layers === undefined ? {} : { layers }),
    },
  };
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
    return messageFailure(
      "message.context.invalid",
      `the delivery request for ${ref} is unreadable`,
    );
  }
  const rendered = surface === "pr" ? buildPullRequestText(facts) : buildLandingText(facts);
  if (!rendered.ok) return messageFailure(rendered.code, rendered.summary);
  return { data: { ref, surface, title: rendered.title, body: rendered.body } };
};

const humanMessageBody = (data: unknown): string | undefined => {
  if (!isRecord(data)) return undefined;
  if (
    typeof data["surface"] === "string" &&
    typeof data["title"] === "string" &&
    typeof data["body"] === "string"
  ) {
    return `${data["title"]}\n\n${data["body"]}`;
  }
  if (typeof data["message"] === "string" && typeof data["subject"] === "string") {
    return data["message"];
  }
  if (typeof data["sha"] === "string" && typeof data["templateId"] === "string") {
    const lines = [
      `sha: ${data["sha"]}`,
      `operation: ${typeof data["operation"] === "string" ? data["operation"] : ""}`,
      `template: ${data["templateId"]}@${typeof data["templateVersion"] === "string" ? data["templateVersion"] : ""}`,
      `context-hash: ${typeof data["contextHash"] === "string" ? data["contextHash"] : ""}`,
    ];
    const trailers = Array.isArray(data["trailers"]) ? data["trailers"] : [];
    for (const trailer of trailers) {
      if (typeof trailer === "string") lines.push(`trailer: ${trailer}`);
    }
    return lines.join("\n");
  }
  if (typeof data["templateCount"] === "number" && Array.isArray(data["failures"])) {
    const failures = data["failures"];
    const lines = [
      `templates: ${String(data["templateCount"])}`,
      `failures: ${String(failures.length)}`,
    ];
    for (const failure of failures) {
      if (!isRecord(failure)) continue;
      const code = typeof failure["code"] === "string" ? failure["code"] : "message.failure";
      const summary = typeof failure["summary"] === "string" ? failure["summary"] : "";
      lines.push(`- ${code}: ${summary}`);
    }
    return lines.join("\n");
  }
  if (typeof data["operation"] === "string" && Array.isArray(data["templates"])) {
    const lines = [`operation: ${data["operation"]}`];
    if (data["effective"] === true) lines.push("resolution: effective");
    for (const template of data["templates"]) {
      if (!isRecord(template)) continue;
      const id = typeof template["id"] === "string" ? template["id"] : "unknown";
      const channel = typeof template["channel"] === "string" ? template["channel"] : "";
      const layer = typeof template["layer"] === "string" ? template["layer"] : "";
      const declaring = Array.isArray(template["declaringLayers"])
        ? template["declaringLayers"].filter((entry): entry is string => typeof entry === "string")
        : [];
      lines.push(`template: ${id} [${channel}] winner=${layer} declaring=${declaring.join(", ")}`);
    }
    if (Array.isArray(data["layers"])) {
      lines.push("layers:");
      for (const entry of data["layers"]) {
        if (!isRecord(entry)) continue;
        const layer = typeof entry["layer"] === "string" ? entry["layer"] : "unknown";
        const names = Array.isArray(entry["templates"])
          ? entry["templates"].filter((value): value is string => typeof value === "string")
          : [];
        lines.push(`- ${layer}: ${names.join(", ")}`);
        if (entry["diff"] !== undefined) {
          const diff = JSON.stringify(entry["diff"], null, 2)
            .split("\n")
            .map((line) => `  ${line}`)
            .join("\n");
          lines.push(diff);
        }
      }
    }
    return lines.join("\n");
  }
  return undefined;
};

const humanMessageText = (data: unknown): string | undefined => {
  const text = humanMessageBody(data);
  return text === undefined ? undefined : `${text}\n`;
};

/** Build the read-only message command definition. */
export const createMessageCommandDefinition = (
  runtime: MessageCommandRuntime,
): CommandDefinition => ({
  flags: ["--context", "--channel", "--layers", "--effective"],
  requiresValue: ["--context", "--channel"],
  positionals: { max: 3 },
  humanText: (data: unknown) => humanMessageText(data),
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

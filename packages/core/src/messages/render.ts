/**
 * The pure renderer (GH-521 PH-03; AC-03, AC-08, AC-20).
 *
 * Resolve the template, derive the areas when the producer supplied none,
 * resolve the subject by the first non-empty summary after its transforms,
 * resolve the body sections (wrapping prose, bounding lists, refusing an
 * over-bound authored text), resolve the trailers and emit
 * `<subject>\n\n<body>\n\n<trailers>`.
 *
 * The renderer is pure: no clock, filesystem, locale, environment or model.
 * The same context and template always produce the same bytes.
 */
import {
  MESSAGE_DEFAULT_TRACKER_PREFIXES,
  MESSAGE_GLOBAL_LIMITS,
  type MessageBodySection,
  type MessageContext,
  type MessageSummarySource,
  type MessageTemplate,
  type MessageTemplateLayer,
  type MessageTrailerMapping,
  type MessageTransform,
} from "#contracts";
import { sha256Hex } from "../domain/sha256.js";
import { deriveMessageAreas } from "./areas.js";
import { messagePathExists } from "./context.js";
import { renderMessageTrailerLines, resolveMessagePath } from "./references.js";
import { shippedTemplate } from "./registry.js";
import { applyMessageTransforms, oneLine, truncateAtWord, wrapMessageText } from "./transforms.js";
import { type MessageValidationFailure, validateRenderedMessage } from "./validate.js";

/** Compose one message from one context. */
export type ComposeMessageInput = {
  readonly context: MessageContext;
  readonly template?: MessageTemplate;
  readonly templates?: readonly MessageTemplate[];
  readonly channel?: MessageTemplate["channel"];
  readonly trackerPrefixes?: readonly string[];
  /** Staged paths, used to derive areas only when the context carries none. */
  readonly stagedPaths?: readonly string[];
  readonly lines?: Readonly<Record<string, number>>;
  readonly commitlint?: {
    readonly status: "valid" | "invalid" | "absent";
    readonly errors: readonly string[];
  };
};

/** The successful render, ready for the validator's verdict. */
export type ComposeMessageSuccess = {
  readonly ok: true;
  readonly subject: string;
  readonly body: string;
  readonly trailerLines: readonly string[];
  readonly message: string;
  readonly templateId: string;
  readonly templateVersion: string;
  readonly contextHash: string;
  readonly layer: MessageTemplateLayer;
};

/** A classified render refusal. */
export type ComposeMessageFailure = {
  readonly ok: false;
  readonly code: MessageValidationFailure["code"];
  readonly summary: string;
  readonly templateId?: string;
};

export type ComposeMessageOutcome = ComposeMessageSuccess | ComposeMessageFailure;

const textOf = (value: unknown): string => {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "bigint") return String(value);
  if (Array.isArray(value)) return value.map((entry) => String(entry)).join(", ");
  return "";
};

const sourceText = (context: MessageContext, source: { from?: string; const?: string }): string =>
  source.const !== undefined
    ? source.const
    : textOf(resolveMessagePath(context, source.from ?? ""));

const summaryText = (
  context: MessageContext,
  source: MessageSummarySource,
  max: number,
): string => {
  if ("parts" in source) {
    return source.parts
      .map((part) => sourceText(context, part))
      .filter((part) => part.length > 0)
      .join(source.separator ?? "");
  }
  if ("const" in source) return applyMessageTransforms(source.const, undefined, max);
  const value = textOf(resolveMessagePath(context, source.from));
  return applyMessageTransforms(value, source.transforms, max);
};

const isEmpty = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  (typeof value === "string" && value.trim().length === 0) ||
  (Array.isArray(value) && value.length === 0);

const listItems = (context: MessageContext, section: MessageBodySection): readonly string[] => {
  if (section.kind !== "list") return [];
  const value = resolveMessagePath(context, section.from);
  if (!Array.isArray(value)) return [];
  const item = section.item;
  const items = value.map((entry) => {
    if (item === undefined) return textOf(entry);
    if (entry !== null && typeof entry === "object") {
      return textOf((entry as Record<string, unknown>)[item]);
    }
    return textOf(entry);
  });
  return items.filter((entry) => entry.length > 0).slice(0, section.max ?? items.length);
};

const evidenceLines = (context: MessageContext): readonly string[] => {
  const evidence = context.evidence;
  if (evidence === undefined) return [];
  const lines: string[] = [];
  for (const gate of evidence.verify ?? []) lines.push(`${gate.gate}: ${gate.verdict}`);
  if (evidence.tests !== undefined) {
    const counts = [
      evidence.tests.pass === undefined ? undefined : `${evidence.tests.pass} pass`,
      evidence.tests.fail === undefined ? undefined : `${evidence.tests.fail} fail`,
    ].filter((entry): entry is string => entry !== undefined);
    lines.push(
      `tests: ${evidence.tests.command}${counts.length === 0 ? "" : ` (${counts.join(", ")})`}`,
    );
  }
  for (const gate of evidence.gates ?? []) lines.push(`${gate.id}: ${gate.verdict}`);
  for (const round of evidence.reviewRounds ?? []) {
    lines.push(`review ${round.reader} round ${round.round}: ${round.verdict}`);
  }
  for (const done of evidence.handover?.done ?? []) lines.push(`done: ${done}`);
  for (const deviation of evidence.handover?.deviations ?? []) {
    lines.push(`deviation: ${deviation}`);
  }
  return lines;
};

const canonicalJson = (value: unknown): string => {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .filter((key) => record[key] !== undefined)
    .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
    .join(",")}}`;
};

/** The hash recorded in telemetry: SHA-256 over the canonical context JSON. */
export const messageContextHash = (context: MessageContext): string =>
  sha256Hex(canonicalJson(context));

const effectiveLineMax = (template: MessageTemplate): number =>
  template.channel === "tag"
    ? Math.min(template.limits.lineMax, MESSAGE_GLOBAL_LIMITS.tagLineMax)
    : template.limits.lineMax;

const bodyOf = (
  context: MessageContext,
  template: MessageTemplate,
): { readonly ok: true; readonly body: string } | ComposeMessageFailure => {
  const blocks: string[] = [];
  const lineMax = effectiveLineMax(template);
  for (const section of template.body) {
    if (section.when !== undefined && isEmpty(resolveMessagePath(context, section.when))) continue;
    if (section.kind === "evidence") {
      const lines = evidenceLines(context);
      if (lines.length > 0) blocks.push(lines.map((line) => `- ${line}`).join("\n"));
      continue;
    }
    if (section.kind === "paragraph") {
      const text = textOf(resolveMessagePath(context, section.from));
      if (text.trim().length > 0) {
        const prose = `${section.prefix ?? ""}${text}`;
        blocks.push(wrapMessageText(prose, lineMax).join("\n"));
      }
      continue;
    }
    if (section.kind === "list") {
      const items = listItems(context, section);
      if (items.length > 0) {
        const lines: string[] = [];
        const itemWidth = lineMax - 2;
        for (const item of items) {
          const wrapped = wrapMessageText(oneLine(item), itemWidth);
          const first = wrapped[0] ?? "";
          lines.push(`- ${first}`);
          for (const continuation of wrapped.slice(1)) lines.push(continuation);
        }
        blocks.push(lines.join("\n"));
      }
      continue;
    }
    const authored = textOf(resolveMessagePath(context, section.from));
    if (authored.trim().length === 0) continue;
    const lines = authored.split("\n").length;
    if (lines > template.limits.bodyMaxLines) {
      return {
        ok: false,
        code: "message.authored.over-bound",
        summary: `the authored text is ${lines} lines; the bound is ${template.limits.bodyMaxLines}`,
        templateId: template.id,
      };
    }
    if (authored.length > template.limits.bodyMaxChars) {
      return {
        ok: false,
        code: "message.authored.over-bound",
        summary: `the authored text is ${authored.length} characters; the bound is ${template.limits.bodyMaxChars}`,
        templateId: template.id,
      };
    }
    blocks.push(authored);
  }
  return { ok: true, body: blocks.join("\n\n") };
};

const templateFor = (input: ComposeMessageInput): MessageTemplate | undefined => {
  if (input.template !== undefined) return input.template;
  const channel =
    input.channel ??
    (input.context.operation.kind === "archive.tag"
      ? "tag"
      : input.context.operation.domain === "pr"
        ? "pr"
        : input.context.operation.domain === "landing"
          ? "squash"
          : "commit");
  return (
    input.templates?.find(
      (entry) => entry.operation === input.context.operation.kind && entry.channel === channel,
    ) ?? shippedTemplate(input.context.operation.kind, channel)
  );
};

/** Render one message; a failure is classified and renders nothing. */
export const composeMessage = (input: ComposeMessageInput): ComposeMessageOutcome => {
  const template = templateFor(input);
  if (template === undefined) {
    return {
      ok: false,
      code: "message.registry.missing",
      summary: `no template exists for ${input.context.operation.kind} on ${input.channel ?? "commit"}`,
    };
  }
  if (input.context.schema !== "delivery.message.context.v1") {
    return { ok: false, code: "message.context.invalid", summary: "the context schema is unknown" };
  }
  if (!messagePathExists(input.context.operation.kind, "payload")) {
    return {
      ok: false,
      code: "message.context.invalid",
      summary: `the operation ${input.context.operation.kind} declares no payload`,
    };
  }
  const areas =
    input.context.areas ??
    (input.stagedPaths === undefined
      ? {
          primary: input.context.operation.domain,
          all: [input.context.operation.domain],
          rule: "operation-domain",
        }
      : deriveMessageAreas({
          paths: input.stagedPaths,
          ...(input.lines === undefined ? {} : { lines: input.lines }),
        }));
  const context: MessageContext = { ...input.context, areas };
  const isTag = template.channel === "tag";
  let subject = "";
  if (isTag) {
    for (const source of template.subject.summary) {
      let candidate = "";
      if ("parts" in source) {
        candidate = source.parts
          .map((part) => sourceText(context, part))
          .filter((part) => part.length > 0)
          .join(source.separator ?? "");
      } else if ("const" in source) {
        candidate = source.const;
      } else {
        candidate = textOf(resolveMessagePath(context, source.from));
      }
      if (candidate.trim().length > 0) {
        subject = candidate;
        break;
      }
    }
  } else {
    const type = sourceText(context, template.subject.type);
    const area = sourceText(context, template.subject.area);
    const prefix = `${type}(${area}): `;
    const available = Math.max(1, template.limits.subjectMax - prefix.length);
    let summary = "";
    for (const source of template.subject.summary) {
      const candidate = summaryText(context, source, available);
      if (candidate.trim().length > 0) {
        summary = candidate;
        break;
      }
    }
    subject = truncateAtWord(`${prefix}${summary}`, template.limits.subjectMax);
  }
  if (subject.trim().length === 0) {
    return {
      ok: false,
      code: "message.header.invalid",
      summary: "no summary source yielded a non-empty subject",
      templateId: template.id,
    };
  }
  const bodyResult = bodyOf(context, template);
  if (!bodyResult.ok) return bodyResult;
  const body = bodyResult.body;
  const trailers = renderMessageTrailerLines(
    context,
    template.trailers as readonly MessageTrailerMapping[],
    isTag ? { wrapLineMax: effectiveLineMax(template) } : undefined,
  );
  const trailerLines = isTag
    ? trailers
    : trailers.some((line) => line.startsWith("Refs: "))
      ? trailers
      : [`Refs: ${context.references.changeRef}`, ...trailers];
  const message = (
    isTag
      ? [
          ...(body.length === 0 ? [] : [body]),
          ...(trailerLines.length === 0 ? [] : [trailerLines.join("\n")]),
        ]
      : [
          subject,
          ...(body.length === 0 ? [] : [body]),
          ...(trailerLines.length === 0 ? [] : [trailerLines.join("\n")]),
        ]
  ).join("\n\n");
  const failures = validateRenderedMessage({
    context,
    template,
    message,
    subject,
    body,
    trailerLines,
    ...(input.trackerPrefixes === undefined
      ? {}
      : { trackerPrefixes: input.trackerPrefixes as readonly string[] }),
    ...(input.commitlint === undefined ? {} : { commitlint: input.commitlint }),
  });
  if (failures.length > 0) {
    const first = failures[0] as MessageValidationFailure;
    return {
      ok: false,
      code: first.code,
      summary: first.summary,
      templateId: template.id,
    };
  }
  return {
    ok: true,
    subject,
    body,
    trailerLines,
    message,
    templateId: template.id,
    templateVersion: context.meta.templateVersion,
    contextHash: messageContextHash(context),
    layer: "shipped",
  };
};

/** The renderer's default tracker prefix set, re-exported for callers. */
export const COMPOSE_DEFAULT_TRACKER_PREFIXES = MESSAGE_DEFAULT_TRACKER_PREFIXES;

/** The body a commit lands: the sections plus the trailer block, never the subject. */
export const renderedCommitBody = (rendered: ComposeMessageSuccess): string =>
  [rendered.body, rendered.trailerLines.join("\n")].filter((part) => part.length > 0).join("\n\n");

/** The transform vocabulary type is part of the renderer's documented surface. */
export type ComposeTransform = MessageTransform;

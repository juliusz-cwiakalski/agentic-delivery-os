/**
 * The message validator (GH-521 PH-03; AC-13, AC-20).
 *
 * Every rule is deterministic and runs before any commit object exists. The
 * header grammar, the area enum, the subject maximum, the line width, the
 * trailer vocabulary, the required `Refs`, the empty-value rule, the no-path
 * subject rule and the squash inventory guard are checked here. The repository
 * commitlint probe stays last and its errors are returned unchanged.
 */
import {
  MESSAGE_AREA_NAMES,
  MESSAGE_CHANNELS,
  MESSAGE_DEFAULT_TRACKER_PREFIXES,
  MESSAGE_GLOBAL_LIMITS,
  MESSAGE_TRAILER_KEYS,
  type MessageChannel,
  type MessageContext,
  type MessageOperationKind,
  type MessagePathSource,
  type MessageTemplate,
  type MessageValidationCode,
} from "#contracts";
import { messagePathExists } from "./context.js";
import { messageChannelLimitCaps } from "./layers.js";
import { foreignTrackerReferences } from "./references.js";
import { MESSAGE_OPERATION_CHANNELS } from "./registry.js";
import { MESSAGE_OPERATION_KINDS } from "./operation-kinds.js";

/** One classified refusal. */
export type MessageValidationFailure = {
  readonly code: MessageValidationCode;
  readonly summary: string;
  readonly templateId?: string;
  readonly field?: string;
};

const HEADER =
  /^(feat|fix|docs|test|refactor|chore|build|ci|perf|style|revert)(\([a-z0-9-]+\))?!?: [a-z].*$/u;
const INVENTORY =
  /^\* (?:feat|fix|docs|test|refactor|chore|build|ci|perf|style|revert)(?:\([^)]*\))?!?: /mu;
const TAG_NAME = /^archive\/\d{4}-\d{2}-\d{2}\/[A-Za-z][A-Za-z0-9_]*-\d+(?:-\d+)?$/u;
const TAG_FIELDS = [
  "Change-Ref",
  "Title",
  "Branch",
  "Branch-Head",
  "Base",
  "Squash",
  "Request",
  "Merged-At",
  "Change-Folder",
  "Steps",
  "Commits",
] as const;

const isPathLike = (value: string): boolean => {
  const description = value.includes(": ") ? value.slice(value.indexOf(": ") + 2) : value;
  return (
    /^(?:\.{0,2}\/)?[\w.-]+\/[\w./-]+$/u.test(description) ||
    /^update\s+\S*\/\S+$/u.test(description)
  );
};

/** The rendered-message validation input. */
export type MessageValidationInput = {
  readonly context: MessageContext;
  readonly template: MessageTemplate;
  readonly message: string;
  readonly subject: string;
  readonly body: string;
  readonly trailerLines: readonly string[];
  readonly trackerPrefixes?: readonly string[];
  readonly commitlint?: {
    readonly status: "valid" | "invalid" | "absent";
    readonly errors: readonly string[];
  };
};

/** Validate one rendered message; returns every classified failure. */
export const validateRenderedMessage = (
  input: MessageValidationInput,
): readonly MessageValidationFailure[] => {
  const failures: MessageValidationFailure[] = [];
  const { context, template, subject, body, trailerLines } = input;
  const fail = (code: MessageValidationCode, summary: string, field?: string): void => {
    failures.push({ code, summary, templateId: template.id, ...(field ? { field } : {}) });
  };
  const isTag = template.channel === "tag";
  const channelCaps = messageChannelLimitCaps(template.channel);
  const bodyLines = body.length === 0 ? [] : body.split("\n");
  if (isTag) {
    const tagSubjectMax = Math.min(template.limits.subjectMax, channelCaps.subjectMax);
    const tagLineMax = Math.min(template.limits.lineMax, channelCaps.lineMax);
    if (!TAG_NAME.test(subject)) {
      fail(
        "message.header.invalid",
        "the subject is not an archive/<YYYY-MM-DD>/<ref>(-N)? tag name",
      );
    }
    if (subject.length > tagSubjectMax) {
      fail(
        "message.subject.too-long",
        `the subject is ${subject.length} characters; the cap is ${tagSubjectMax}`,
      );
    }
    const present = new Map<string, string>();
    let previousField: string | undefined;
    for (const line of trailerLines) {
      if (line.startsWith("  ")) {
        if (previousField === undefined) {
          fail("message.header.invalid", "the tag message carries a continuation with no field");
        }
        if (line.length > tagLineMax) {
          fail(
            "message.line.too-long",
            `a tag continuation line is ${line.length} characters; the cap is ${tagLineMax}`,
          );
        }
        continue;
      }
      const separator = line.indexOf(":");
      const key = separator === -1 ? line : line.slice(0, separator);
      const value = separator === -1 ? "" : line.slice(separator + 1).trim();
      if (!(TAG_FIELDS as readonly string[]).includes(key)) {
        fail(
          "message.template.trailer.unknown",
          `the trailer key ${key} is outside the tag field vocabulary`,
        );
      }
      if (value.length === 0)
        fail("message.trailer.empty", `the trailer ${key} has an empty value`);
      if (line.length > tagLineMax) {
        fail(
          "message.line.too-long",
          `a tag field line is ${line.length} characters; the cap is ${tagLineMax}`,
        );
      }
      present.set(key, value);
      previousField = key;
    }
    const changeRef = present.get("Change-Ref");
    if (changeRef === undefined) {
      fail("message.refs.missing", "the tag message carries no Change-Ref field");
    } else if (changeRef !== context.references.changeRef) {
      fail(
        "message.refs.missing",
        `Change-Ref must equal the change ref ${context.references.changeRef}`,
      );
    }
    for (const field of TAG_FIELDS) {
      if (field === "Change-Ref") continue;
      if (!present.has(field)) {
        fail("message.refs.missing", `the tag message is missing the ${field} field`);
      }
    }
    for (const line of bodyLines) {
      if (line.length > tagLineMax) {
        fail(
          "message.line.too-long",
          `a body line is ${line.length} characters; the cap is ${tagLineMax}`,
        );
        break;
      }
    }
  } else {
    const subjectMax = Math.min(template.limits.subjectMax, channelCaps.subjectMax);
    if (!HEADER.test(subject)) {
      fail("message.header.invalid", "the subject is not a conventional lower-case header");
    }
    if (/\.$/u.test(subject)) fail("message.header.invalid", "the subject ends with a period");
    if (subject.length > subjectMax) {
      fail(
        "message.subject.too-long",
        `the subject is ${subject.length} characters; the cap is ${subjectMax}`,
      );
    }
    const scope = subject.slice(subject.indexOf("(") + 1, subject.indexOf(")"));
    if (!(MESSAGE_AREA_NAMES as readonly string[]).includes(scope)) {
      fail("message.scope.unknown", `the scope ${scope} is outside the declared area enum`);
    }
    if (isPathLike(subject)) fail("message.subject.path", "the subject is a path or update <path>");
    const refsLine = trailerLines.find((line) => line.startsWith("Refs: "));
    if (refsLine === undefined) {
      fail("message.refs.missing", "the message carries no Refs trailer");
    } else if (refsLine.slice("Refs: ".length).trim() !== context.references.changeRef) {
      fail(
        "message.refs.missing",
        `Refs must equal the change ref ${context.references.changeRef}`,
      );
    }
    for (const line of trailerLines) {
      const separator = line.indexOf(":");
      const key = separator === -1 ? line : line.slice(0, separator);
      const value = separator === -1 ? "" : line.slice(separator + 1).trim();
      if (!(MESSAGE_TRAILER_KEYS as readonly string[]).includes(key)) {
        fail(
          "message.template.trailer.unknown",
          `the trailer key ${key} is outside the vocabulary`,
        );
      }
      if (value.length === 0)
        fail("message.trailer.empty", `the trailer ${key} has an empty value`);
      if (line.length > MESSAGE_GLOBAL_LIMITS.trailerLineMax) {
        fail("message.line.too-long", `the trailer line is ${line.length} characters`);
      }
    }
    for (const line of bodyLines) {
      if (line.length > template.limits.lineMax) {
        fail(
          "message.line.too-long",
          `a body line is ${line.length} characters; the cap is ${template.limits.lineMax}`,
        );
        break;
      }
    }
  }
  if (bodyLines.length > template.limits.bodyMaxLines) {
    fail(
      "message.body.too-long",
      `the body is ${bodyLines.length} lines; the cap is ${template.limits.bodyMaxLines}`,
    );
  }
  if (body.length > template.limits.bodyMaxChars) {
    fail(
      "message.body.too-long",
      `the body is ${body.length} characters; the cap is ${template.limits.bodyMaxChars}`,
    );
  }
  if (template.channel === "squash" && INVENTORY.test(body)) {
    fail("message.squash.inventory", "the squash body contains a commit-inventory line");
  }
  const foreign = foreignTrackerReferences(
    input.message,
    context.references.changeRef,
    input.trackerPrefixes ?? MESSAGE_DEFAULT_TRACKER_PREFIXES,
  );
  if (foreign.length > 0) {
    fail(
      "message.refs.foreign",
      `the message names foreign tracker references: ${foreign.join(", ")}`,
    );
  }
  if (input.commitlint?.status === "invalid") {
    for (const error of input.commitlint.errors) {
      failures.push({ code: "message.header.invalid", summary: error, templateId: template.id });
    }
  }
  return failures;
};

/** The registry lint: every template is checked against its operation's paths. */
export const lintMessageTemplates = (
  templates: readonly MessageTemplate[],
  trackerPrefixes: readonly string[] = MESSAGE_DEFAULT_TRACKER_PREFIXES,
): readonly MessageValidationFailure[] => {
  const failures: MessageValidationFailure[] = [];
  const seen = new Set<string>();
  const fail = (code: MessageValidationCode, summary: string, templateId?: string): void => {
    failures.push({ code, summary, ...(templateId ? { templateId } : {}) });
  };
  const checkPath = (templateId: string, operation: MessageOperationKind, path: string): void => {
    if (!messagePathExists(operation, path)) {
      fail(
        "message.template.from.missing",
        `the path ${path} does not exist for ${operation}`,
        templateId,
      );
    }
  };
  for (const template of templates) {
    if (seen.has(template.id)) {
      fail(
        "message.registry.duplicate",
        `the template id ${template.id} is declared twice`,
        template.id,
      );
    }
    seen.add(template.id);
    if (!MESSAGE_CHANNELS.includes(template.channel)) {
      fail("message.registry.invalid", `the channel ${template.channel} is unknown`, template.id);
    }
    if (!MESSAGE_OPERATION_KINDS.includes(template.operation)) {
      fail(
        "message.registry.invalid",
        `the operation ${template.operation} is unknown`,
        template.id,
      );
      continue;
    }
    const paths: string[] = [];
    const addSource = (source: MessagePathSource): void => {
      if ("from" in source) paths.push(source.from);
    };
    addSource(template.subject.type);
    addSource(template.subject.area);
    for (const source of template.subject.summary) {
      if ("parts" in source) for (const part of source.parts) addSource(part);
      else addSource(source);
    }
    for (const section of template.body) {
      if (section.kind === "evidence") continue;
      paths.push(section.from);
      if (section.kind === "list" && section.item !== undefined) {
        paths.push(`${section.from}[].${section.item}`);
      }
    }
    for (const trailer of template.trailers) {
      paths.push(trailer.from);
      if (!(MESSAGE_TRAILER_KEYS as readonly string[]).includes(trailer.key)) {
        fail(
          "message.template.trailer.unknown",
          `the trailer key ${trailer.key} is outside the vocabulary`,
          template.id,
        );
      }
      if (trailer.when !== undefined) paths.push(trailer.when);
    }
    for (const path of paths) {
      const cleaned = path.replace(/\[\]/gu, "");
      checkPath(template.id, template.operation, cleaned);
    }
    const channelCaps = messageChannelLimitCaps(template.channel);
    const caps =
      template.channel === "tag"
        ? {
            subjectMax: channelCaps.subjectMax,
            lineMax: channelCaps.lineMax,
            bodyMaxLines: MESSAGE_GLOBAL_LIMITS.bodyMaxLines,
            bodyMaxChars: MESSAGE_GLOBAL_LIMITS.bodyMaxChars,
          }
        : template.channel === "squash"
          ? {
              subjectMax: channelCaps.subjectMax,
              lineMax: channelCaps.lineMax,
              bodyMaxLines: MESSAGE_GLOBAL_LIMITS.squashBodyMaxLines,
              bodyMaxChars: MESSAGE_GLOBAL_LIMITS.squashBodyMaxChars,
            }
          : {
              subjectMax: channelCaps.subjectMax,
              lineMax: channelCaps.lineMax,
              bodyMaxLines: MESSAGE_GLOBAL_LIMITS.bodyMaxLines,
              bodyMaxChars: MESSAGE_GLOBAL_LIMITS.bodyMaxChars,
            };
    for (const key of ["subjectMax", "lineMax", "bodyMaxLines", "bodyMaxChars"] as const) {
      const value = template.limits[key];
      if (!Number.isInteger(value) || value <= 0 || value > caps[key]) {
        fail(
          "message.template.limit.exceeded",
          `the limit ${key}=${value} is not positive or exceeds the global cap ${caps[key]}`,
          template.id,
        );
      }
    }
  }
  for (const kind of MESSAGE_OPERATION_KINDS) {
    for (const channel of MESSAGE_OPERATION_CHANNELS[kind] as readonly MessageChannel[]) {
      if (!templates.some((entry) => entry.operation === kind && entry.channel === channel)) {
        fail("message.registry.missing", `no template exists for ${kind} on ${channel}`);
      }
    }
  }
  for (const prefix of trackerPrefixes) {
    if (!/^[A-Z][A-Z0-9_]*$/u.test(prefix)) {
      fail("message.registry.invalid", `the tracker prefix ${prefix} is not an uppercase key`);
    }
  }
  return failures;
};

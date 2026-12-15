/**
 * GH-521 TC-07 / AC-13, AC-02 — each validator rule refuses its vector before
 * any commit object is created, a same-project foreign reference is refused by
 * the single-change-ref rule, and the commitlint probe stays last with its
 * errors unchanged.
 */
import { describe, expect, test } from "bun:test";
import type { MessageContext, MessageTemplate } from "../../packages/core/src/contracts/index";
import {
  lintMessageTemplates,
  MESSAGE_TEMPLATES,
  shippedTemplate,
  validateRenderedMessage,
} from "../../packages/core/src/messages/index";

const context: MessageContext = {
  schema: "delivery.message.context.v1",
  change: { ref: "GH-521", title: "Compose messages", changeType: "feat" },
  operation: { kind: "step.done", actor: "coder", domain: "commit", at: "2026-12-14T00:00:00Z" },
  payload: {
    step: "PH-02-S03",
    phase: "PH-02",
    role: "coder",
    action: "Add the trailer vocabulary",
    verify: [{ gate: "cmd-structure", verdict: "pass" }],
  },
  areas: { primary: "cli", all: ["cli", "tests"], rule: "most-files" },
  references: { changeRef: "GH-521" },
  meta: {
    tool: { name: "jaiship", version: "0.0.0" },
    templateVersion: "1",
    generatedBy: "jaiship/0.0.0+templates/1",
  },
};

const template = shippedTemplate("step.done", "commit") as MessageTemplate;

const validate = (overrides: {
  readonly subject?: string;
  readonly body?: string;
  readonly trailerLines?: readonly string[];
  readonly message?: string;
  readonly commitlint?: {
    readonly status: "valid" | "invalid" | "absent";
    readonly errors: readonly string[];
  };
}) => {
  const subject = overrides.subject ?? "feat(cli): add the trailer vocabulary";
  const body = overrides.body ?? "Add the trailer vocabulary";
  const trailerLines = overrides.trailerLines ?? [
    "Refs: GH-521",
    "Step: PH-02-S03",
    "Generated-by: jaiship/0.0.0+templates/1",
  ];
  const message = overrides.message ?? `${subject}\n\n${body}\n\n${trailerLines.join("\n")}`;
  return validateRenderedMessage({
    context,
    template,
    subject,
    body,
    trailerLines,
    message,
    ...(overrides.commitlint === undefined ? {} : { commitlint: overrides.commitlint }),
  });
};

const codes = (failures: readonly { readonly code: string }[]): readonly string[] =>
  failures.map((failure) => failure.code);

describe("TC-07 validator rules", () => {
  test("an uppercase summary or a trailing period is refused by the header grammar", () => {
    expect(codes(validate({ subject: "feat(cli): Add the vocabulary" }))).toContain(
      "message.header.invalid",
    );
    expect(codes(validate({ subject: "feat(cli): add the vocabulary." }))).toContain(
      "message.header.invalid",
    );
  });

  test("a scope outside the declared area enum is refused", () => {
    expect(codes(validate({ subject: "feat(unknown): add the vocabulary" }))).toContain(
      "message.scope.unknown",
    );
  });

  test("a 73-character subject and a 73-character body line are refused", () => {
    expect(codes(validate({ subject: `feat(cli): ${"a".repeat(62)}` }))).toContain(
      "message.subject.too-long",
    );
    expect(codes(validate({ body: "a".repeat(73) }))).toContain("message.line.too-long");
  });

  test("an absent Refs, an empty trailer value and a path subject are refused", () => {
    expect(codes(validate({ trailerLines: ["Step: PH-02-S03"] }))).toContain(
      "message.refs.missing",
    );
    expect(codes(validate({ trailerLines: ["Refs: GH-521", "Reason:"] }))).toContain(
      "message.trailer.empty",
    );
    expect(
      codes(validate({ subject: "feat(cli): update packages/core/src/messages/render.ts" })),
    ).toContain("message.subject.path");
  });

  test("a squash body with an inventory line is refused", () => {
    const squash = shippedTemplate("landing.squash", "squash") as MessageTemplate;
    const failures = validateRenderedMessage({
      context: {
        ...context,
        areas: { primary: "landing", all: ["landing"], rule: "operation-domain" },
      },
      template: squash,
      subject: "feat(landing): compose messages",
      body: "* feat(GH-521): update packages/core/src/messages/render.ts",
      trailerLines: ["Refs: GH-521"],
      message: "feat(landing): compose messages\n\n* feat(GH-521): update render\n\nRefs: GH-521",
    });
    expect(codes(failures)).toContain("message.squash.inventory");
  });

  test("a same-project foreign tracker reference is refused", () => {
    expect(codes(validate({ body: "See GH-999 for the follow-up." }))).toContain(
      "message.refs.foreign",
    );
  });

  test("a decision identifier is admitted because it is not a tracker reference", () => {
    expect(codes(validate({ body: "Decision: TDR-0091" }))).toEqual([]);
  });

  test("commitlint runs last and its errors are appended unchanged", () => {
    expect(
      codes(
        validate({
          commitlint: { status: "invalid", errors: ["scope must not be empty"] },
        }),
      ),
    ).toContain("message.header.invalid");
    expect(validate({ commitlint: { status: "valid", errors: ["an error kept"] } })).toEqual([]);
  });
});

describe("TC-07 registry lint rules", () => {
  test("an absent from path, an unknown trailer key and an over-cap limit are named", () => {
    const broken = MESSAGE_TEMPLATES.map((entry) =>
      entry.id === "step.done.v1"
        ? {
            ...entry,
            body: [{ kind: "paragraph" as const, from: "payload.notThere" }],
            trailers: [{ key: "Unknown", from: "references.changeRef" }],
            limits: { ...entry.limits, bodyMaxChars: 99999 },
          }
        : entry,
    );
    const failures = lintMessageTemplates(broken);
    expect(codes(failures)).toContain("message.template.from.missing");
    expect(codes(failures)).toContain("message.template.trailer.unknown");
    expect(codes(failures)).toContain("message.template.limit.exceeded");
    expect(failures.some((failure) => failure.templateId === "step.done.v1")).toBe(true);
  });
});

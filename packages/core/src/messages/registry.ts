/**
 * The shipped template registry (GH-521 PH-03; design section 5.3).
 *
 * Templates are data. One template exists per operation kind and channel the
 * kind uses: every kind renders a commit, `landing.squash` renders a squash and
 * `pr.create` renders a pull request. The registry is the lowest layer; the
 * layered resolver merges repository overrides over it.
 */
import type {
  MessageBodySection,
  MessageChannel,
  MessageOperationKind,
  MessageTemplate,
  MessageTrailerMapping,
  MessageTransform,
} from "#contracts";

const LIMITS = {
  subjectMax: 72,
  lineMax: 72,
  bodyMaxLines: 40,
  bodyMaxChars: 4000,
} as const;

const SQUASH_LIMITS = {
  subjectMax: 72,
  lineMax: 72,
  bodyMaxLines: 60,
  bodyMaxChars: 6000,
} as const;

const TAG_LIMITS = {
  subjectMax: 120,
  lineMax: 120,
  bodyMaxLines: 40,
  bodyMaxChars: 4000,
} as const;

const REFS: MessageTrailerMapping = { key: "Refs", from: "references.changeRef" };
const AREAS: MessageTrailerMapping = {
  key: "Areas",
  from: "areas.all",
  join: ", ",
  when: "areas.all",
};
const GENERATED: MessageTrailerMapping = { key: "Generated-by", from: "meta.generatedBy" };
const COMMON = [REFS, AREAS, GENERATED] as const;

const summary = (
  from: string,
  transforms: readonly MessageTransform[] = ["one-line", "lower-first", "truncate"],
): { readonly from: string; readonly transforms: readonly MessageTransform[] } => ({
  from,
  transforms,
});

const template = (input: {
  readonly id: string;
  readonly operation: MessageOperationKind;
  readonly channel: MessageChannel;
  readonly area?: { readonly from: string } | { readonly const: string };
  readonly summary: MessageTemplate["subject"]["summary"];
  readonly body?: readonly MessageBodySection[];
  readonly trailers?: readonly MessageTrailerMapping[];
  readonly limits?: MessageTemplate["limits"];
}): MessageTemplate => ({
  id: input.id,
  operation: input.operation,
  channel: input.channel,
  subject: {
    type: { from: "change.changeType" },
    area: input.area ?? { from: "areas.primary" },
    summary: input.summary,
  },
  body: input.body ?? [{ kind: "evidence", from: "evidence" }],
  trailers: input.trailers ?? COMMON,
  limits: input.limits ?? LIMITS,
});

const typedArea = { from: "operation.domain" } as const;

/** The operation channels each kind uses; the registry lint requires one each. */
export const MESSAGE_OPERATION_CHANNELS: Readonly<
  Record<MessageOperationKind, readonly MessageChannel[]>
> = {
  "change.intake": ["commit"],
  "contract.written": ["commit"],
  "contract.classified": ["commit"],
  "preflight.run": ["commit"],
  "review.findings.raised": ["commit"],
  "review.findings.transitioned": ["commit"],
  "review.verdict": ["commit"],
  "review.round.allowed": ["commit"],
  "step.done": ["commit"],
  "workflow.transition": ["commit"],
  "commit.standalone": ["commit"],
  "commit.phase": ["commit"],
  "landing.squash": ["squash"],
  "pr.create": ["pr"],
  "blockers.published": ["commit"],
  "blockers.answered": ["commit"],
  "state.repair": ["commit"],
  "decision.recorded": ["commit"],
  "archive.tag": ["tag"],
};

/** The shipped registry. */
export const MESSAGE_TEMPLATES: readonly MessageTemplate[] = [
  template({
    id: "change.intake.v1",
    operation: "change.intake",
    channel: "commit",
    summary: [{ const: "bind to the delivery lane" }],
  }),
  template({
    id: "contract.written.v1",
    operation: "contract.written",
    channel: "commit",
    area: typedArea,
    summary: [{ parts: [{ const: "contract" }, { from: "payload.verb" }], separator: " " }],
    body: [
      { kind: "paragraph", from: "payload.reason", when: "payload.reason" },
      { kind: "list", from: "payload.storedIds" },
      { kind: "evidence", from: "evidence" },
    ],
    trailers: [
      REFS,
      { key: "Contract-Revision", from: "change.revision" },
      { key: "Role", from: "operation.actor" },
      AREAS,
      GENERATED,
    ],
  }),
  template({
    id: "contract.classified.v1",
    operation: "contract.classified",
    channel: "commit",
    area: typedArea,
    summary: [{ const: "classify the change flags" }],
    trailers: [
      REFS,
      { key: "Contract-Revision", from: "change.revision" },
      { key: "Role", from: "operation.actor" },
      AREAS,
      GENERATED,
    ],
  }),
  template({
    id: "preflight.run.v1",
    operation: "preflight.run",
    channel: "commit",
    area: typedArea,
    summary: [{ const: "record the preflight" }],
    trailers: [REFS, AREAS, GENERATED],
  }),
  template({
    id: "review.findings.raised.v1",
    operation: "review.findings.raised",
    channel: "commit",
    area: typedArea,
    summary: [{ const: "raise review findings" }],
    body: [
      { kind: "list", from: "payload.findings", item: "id" },
      { kind: "evidence", from: "evidence" },
    ],
    trailers: [
      REFS,
      { key: "Findings", from: "references.findings", join: ", " },
      { key: "Review-Round", from: "payload.round" },
      { key: "Reviewed-By", from: "payload.reader" },
      AREAS,
      GENERATED,
    ],
  }),
  template({
    id: "review.findings.transitioned.v1",
    operation: "review.findings.transitioned",
    channel: "commit",
    area: typedArea,
    summary: [{ parts: [{ from: "payload.verb" }, { const: "review findings" }], separator: " " }],
    trailers: [
      REFS,
      { key: "Findings", from: "references.findings", join: ", " },
      AREAS,
      GENERATED,
    ],
  }),
  template({
    id: "review.verdict.v1",
    operation: "review.verdict",
    channel: "commit",
    area: typedArea,
    summary: [
      {
        parts: [{ const: "record" }, { from: "payload.verdict" }, { const: "review verdict" }],
        separator: " ",
      },
    ],
    trailers: [
      REFS,
      { key: "Review-Round", from: "payload.round" },
      { key: "Review-Verdict", from: "payload.verdict" },
      { key: "Reviewed-By", from: "payload.reader" },
      AREAS,
      GENERATED,
    ],
  }),
  template({
    id: "review.round.allowed.v1",
    operation: "review.round.allowed",
    channel: "commit",
    area: typedArea,
    summary: [
      { parts: [{ const: "allow review round" }, { from: "payload.round" }], separator: " " },
    ],
    trailers: [REFS, { key: "Review-Round", from: "payload.round" }, AREAS, GENERATED],
  }),
  template({
    id: "step.done.v1",
    operation: "step.done",
    channel: "commit",
    summary: [
      summary("payload.action", ["one-line", "trim-colon-tail", "lower-first", "truncate"]),
      summary("payload.phaseTitle", ["one-line", "lower-first", "truncate"]),
      { const: "update the change" },
    ],
    body: [
      { kind: "paragraph", from: "payload.phaseGoal", when: "payload.phaseGoal" },
      { kind: "paragraph", from: "payload.action" },
      { kind: "evidence", from: "evidence" },
    ],
    trailers: [
      REFS,
      { key: "Step", from: "payload.step" },
      { key: "Phase", from: "payload.phase" },
      { key: "Role", from: "payload.role" },
      AREAS,
      GENERATED,
    ],
  }),
  template({
    id: "workflow.transition.v1",
    operation: "workflow.transition",
    channel: "commit",
    area: typedArea,
    summary: [
      {
        parts: [{ const: "record" }, { from: "payload.state" }, { from: "payload.operation" }],
        separator: " ",
      },
    ],
    body: [
      { kind: "list", from: "payload.guards", item: "fact" },
      {
        kind: "paragraph",
        from: "payload.reason",
        when: "payload.reason",
        prefix: "reason ",
      },
      { kind: "evidence", from: "evidence" },
    ],
    trailers: [REFS, { key: "Workflow-State", from: "payload.state" }, AREAS, GENERATED],
  }),
  template({
    id: "commit.standalone.v1",
    operation: "commit.standalone",
    channel: "commit",
    summary: [
      summary("payload.stepAction", ["one-line", "trim-colon-tail", "lower-first", "truncate"]),
      summary("payload.phaseTitle", ["one-line", "lower-first", "truncate"]),
      { const: "update the change" },
    ],
    trailers: [REFS, { key: "Phase", from: "payload.planPhase" }, AREAS, GENERATED],
  }),
  template({
    id: "commit.phase.v1",
    operation: "commit.phase",
    channel: "commit",
    summary: [summary("payload.title", ["one-line", "lower-first", "truncate"])],
    body: [
      { kind: "paragraph", from: "payload.title" },
      { kind: "list", from: "payload.criteria", max: 20 },
      { kind: "list", from: "payload.steps", max: 20 },
      { kind: "evidence", from: "evidence" },
    ],
    trailers: [REFS, { key: "Phase", from: "payload.phase" }, AREAS, GENERATED],
  }),
  template({
    id: "landing.squash.v1",
    operation: "landing.squash",
    channel: "squash",
    area: typedArea,
    summary: [
      summary("payload.squash.commitTitle", ["one-line", "lower-first", "truncate"]),
      summary("payload.deliveryRequest.title", ["one-line", "lower-first", "truncate"]),
    ],
    body: [
      {
        kind: "authored",
        from: "payload.squash.commitMessage",
        when: "payload.squash.commitMessage",
      },
      { kind: "authored", from: "payload.deliveryRequest.description" },
      { kind: "evidence", from: "evidence" },
    ],
    trailers: [
      REFS,
      { key: "Closes", from: "references.pullRequest.number", when: "payload.closes" },
      AREAS,
      GENERATED,
      { key: "Co-authored-by", from: "meta.coAuthors", join: ", " },
    ],
    limits: SQUASH_LIMITS,
  }),
  template({
    id: "pr.create.v1",
    operation: "pr.create",
    channel: "pr",
    area: typedArea,
    summary: [summary("payload.deliveryRequest.title", ["one-line", "lower-first", "truncate"])],
    body: [{ kind: "authored", from: "payload.deliveryRequest.description" }],
    trailers: [
      REFS,
      { key: "Closes", from: "references.pullRequest.number", when: "payload.closes" },
      GENERATED,
    ],
  }),
  template({
    id: "blockers.published.v1",
    operation: "blockers.published",
    channel: "commit",
    area: typedArea,
    summary: [{ const: "publish blockers" }],
    trailers: [REFS, AREAS, GENERATED],
  }),
  template({
    id: "blockers.answered.v1",
    operation: "blockers.answered",
    channel: "commit",
    area: typedArea,
    summary: [{ const: "blockers answer" }],
    body: [
      { kind: "authored", from: "payload.frame" },
      { kind: "evidence", from: "evidence" },
    ],
    trailers: [REFS, AREAS, GENERATED],
  }),
  template({
    id: "state.repair.v1",
    operation: "state.repair",
    channel: "commit",
    area: typedArea,
    summary: [{ const: "repair the open-items file" }],
    body: [
      { kind: "paragraph", from: "payload.summary" },
      { kind: "evidence", from: "evidence" },
    ],
    trailers: [
      REFS,
      { key: "Repaired-By", from: "payload.repairedBy" },
      { key: "Repaired-File", from: "payload.file" },
      AREAS,
      GENERATED,
    ],
  }),
  template({
    id: "decision.recorded.v1",
    operation: "decision.recorded",
    channel: "commit",
    area: typedArea,
    summary: [{ parts: [{ const: "record decision" }, { from: "payload.id" }], separator: " " }],
    body: [{ kind: "paragraph", from: "payload.decision" }],
    trailers: [REFS, AREAS, GENERATED],
  }),
  template({
    id: "archive.tag.v1",
    operation: "archive.tag",
    channel: "tag",
    summary: [{ from: "landing.tagName" }],
    body: [{ kind: "paragraph", from: "references.changeRef", prefix: "Archive of " }],
    trailers: [
      { key: "Change-Ref", from: "references.changeRef" },
      { key: "Title", from: "change.title" },
      { key: "Branch", from: "landing.branch" },
      { key: "Branch-Head", from: "landing.mergedHeadSha" },
      { key: "Base", from: "landing.baseSha" },
      { key: "Squash", from: "landing.squashSha" },
      { key: "Request", from: "references.pullRequest.url" },
      { key: "Merged-At", from: "landing.mergedAt" },
      { key: "Change-Folder", from: "landing.changeFolder" },
      { key: "Steps", from: "landing.steps" },
      { key: "Commits", from: "landing.commitCount" },
    ],
    limits: TAG_LIMITS,
  }),
];

/** The template for one operation and channel, if the shipped registry has one. */
export const shippedTemplate = (
  operation: MessageOperationKind,
  channel: MessageChannel,
): MessageTemplate | undefined =>
  MESSAGE_TEMPLATES.find((entry) => entry.operation === operation && entry.channel === channel);

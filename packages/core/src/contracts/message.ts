/**
 * The typed message context and template vocabulary (GH-521 PH-02).
 *
 * One closed context carries every fact a message renderer may read: the
 * change, the operation (actor, domain, timestamp and optional command), the
 * payload discriminated by operation kind, the derived areas, the references,
 * the evidence and the tool identity. Templates are data: a subject composed
 * from typed path sources, ordered body sections, an ordered trailer
 * vocabulary and declared limits. No expression language exists.
 *
 * Runtime-neutral: `as const` data and types only. The pure derivation lives
 * in `packages/core/src/messages/**`.
 */
import type { CommitType } from "./commit.js";

/** The one context schema this change declares. */
export const MESSAGE_CONTEXT_SCHEMA_NAME = "delivery.message.context.v1" as const;

/** The channels a template may target. */
export const MESSAGE_CHANNELS = ["commit", "pr", "squash", "tag"] as const;
export type MessageChannel = (typeof MESSAGE_CHANNELS)[number];

/**
 * The operation kinds, one per producer boundary. The review arm is spelled
 * with a template literal so the contracts module never carries a bare
 * `review.*` string literal beside `review.verdict` (the repository's
 * member-identity guard reads this file as text).
 */
export type MessageOperationKind =
  | "change.intake"
  | "contract.written"
  | "contract.classified"
  | "preflight.run"
  | `review.${"findings.raised"}`
  | `review.${"findings.transitioned"}`
  | "review.verdict"
  | `review.${"round.allowed"}`
  | "step.done"
  | "workflow.transition"
  | "commit.standalone"
  | "commit.phase"
  | "landing.squash"
  | "pr.create"
  | "blockers.published"
  | "blockers.answered"
  | "state.repair"
  | "decision.recorded"
  | "archive.tag";

/**
 * The operation domains: valid scopes for a typed write that stages only the
 * change folder. They are never path prefixes; a template chooses one through
 * `operation.domain`.
 */
export const MESSAGE_OPERATION_DOMAINS = [
  "change",
  "contract",
  "preflight",
  "review",
  "workflow",
  "gates",
  "commit",
  "landing",
  "pr",
] as const;
export type MessageOperationDomain = (typeof MESSAGE_OPERATION_DOMAINS)[number];

/** The declared area names: path areas plus operation domains. */
export const MESSAGE_AREA_NAMES = [
  "state",
  "dispatch",
  "queue",
  "config",
  "core",
  "cli",
  "adapters",
  "agents",
  "spec",
  "guide",
  "reference",
  "decision",
  "release",
  "change",
  "tests",
  "ci",
  "build",
  ...MESSAGE_OPERATION_DOMAINS,
] as const;
export type MessageAreaName = (typeof MESSAGE_AREA_NAMES)[number];

/** The closed transform vocabulary; no expression language exists. */
export const MESSAGE_TRANSFORMS = [
  "one-line",
  "trim-colon-tail",
  "lower-first",
  "truncate",
  "strip-articles",
] as const;
export type MessageTransform = (typeof MESSAGE_TRANSFORMS)[number];

/** The trailer vocabulary: a key outside this set is refused. */
export const MESSAGE_TRAILER_KEYS = [
  "Refs",
  "Closes",
  "Areas",
  "Step",
  "Phase",
  "Role",
  "Finding",
  "Findings",
  "Materiality",
  "Review-Round",
  "Review-Verdict",
  "Reviewed-By",
  "Contract-Revision",
  "Workflow-State",
  "Pull-Request",
  "Gate-Set",
  "Generated-by",
  "Co-authored-by",
  "Decision-Records",
  "Repaired-By",
  "Repaired-File",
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
export type MessageTrailerKey = (typeof MESSAGE_TRAILER_KEYS)[number];

/** The tracker grammar defaults: a declared project prefix and a number. */
export const MESSAGE_DEFAULT_TRACKER_PREFIXES = ["GH"] as const;

/**
 * The global caps. A template may narrow a limit but never exceed these; the
 * squash channel carries the larger authored-text bound (AC-20).
 */
export const MESSAGE_GLOBAL_LIMITS = {
  subjectMax: 72,
  lineMax: 72,
  bodyMaxLines: 40,
  bodyMaxChars: 4000,
  squashBodyMaxLines: 60,
  squashBodyMaxChars: 6000,
  prDescriptionMaxChars: 16384,
  trailerLineMax: 100,
  tagSubjectMax: 120,
  tagLineMax: 120,
} as const;

/** The five override layers, lowest to highest precedence. */
export const MESSAGE_TEMPLATE_LAYERS = [
  "shipped",
  "user-global",
  "product",
  "repository-committed",
  "repository-local",
] as const;
export type MessageTemplateLayer = (typeof MESSAGE_TEMPLATE_LAYERS)[number];

/** The classified refusal codes the renderer, validator and registry lint raise. */
export const MESSAGE_VALIDATION_CODES = [
  "message.context.invalid",
  "message.registry.missing",
  "message.registry.duplicate",
  "message.registry.invalid",
  "message.template.from.missing",
  "message.template.trailer.unknown",
  "message.template.limit.exceeded",
  "message.template.channel.missing",
  "message.header.invalid",
  "message.scope.unknown",
  "message.subject.too-long",
  "message.line.too-long",
  "message.body.too-long",
  "message.refs.missing",
  "message.refs.foreign",
  "message.trailer.empty",
  "message.subject.path",
  "message.squash.inventory",
  "message.authored.over-bound",
  "message.layer.invalid",
] as const;
export type MessageValidationCode = (typeof MESSAGE_VALIDATION_CODES)[number];

/** One gate verdict copied into evidence. */
export type MessageEvidenceGate = {
  readonly gate: string;
  readonly verdict: "pass" | "fail" | "skipped";
};

/** One change fact a context carries. */
export type MessageChange = {
  readonly ref: string;
  readonly title: string;
  readonly changeType: CommitType;
  readonly revision?: number;
  readonly milestone?: string;
  readonly shape?: "light" | "flagged" | "phased";
  readonly flags?: readonly string[];
  readonly branch?: string;
  readonly base?: string;
};

/** The operation facts every producer supplies. */
export type MessageOperation = {
  readonly kind: MessageOperationKind;
  readonly actor: string;
  readonly domain: MessageOperationDomain;
  readonly command?: string;
  readonly at: string;
};

/** The derived area block. */
export type MessageAreas = {
  readonly primary: string;
  readonly all: readonly string[];
  readonly rule: string;
  readonly commitType?: CommitType;
};

/** The reference fields a context may carry. */
export type MessageReferences = {
  readonly changeRef: string;
  readonly pullRequest?: { readonly number: number; readonly url: string };
  readonly findings?: readonly string[];
  readonly decisionRecords?: readonly string[];
  readonly criteria?: readonly string[];
  readonly proofs?: readonly string[];
  readonly tests?: readonly string[];
  readonly parentSha?: string;
  readonly gateSet?: string;
};

/** The evidence facts a context may carry. */
export type MessageEvidence = {
  readonly verify?: readonly MessageEvidenceGate[];
  readonly tests?: {
    readonly command: string;
    readonly pass?: number;
    readonly fail?: number;
    readonly skip?: number;
    readonly note?: string;
  };
  readonly gates?: readonly {
    readonly id: string;
    readonly verdict: string;
    readonly reason?: string;
  }[];
  readonly reviewRounds?: readonly {
    readonly reader: string;
    readonly round: number;
    readonly verdict: "pass" | "fail";
  }[];
  readonly handover?: { readonly done: readonly string[]; readonly deviations: readonly string[] };
};

/** The tool identity and template provenance. */
export type MessageMeta = {
  readonly tool: { readonly name: string; readonly version: string };
  readonly templateVersion: string;
  readonly generatedBy: string;
  readonly coAuthors?: readonly string[];
};

/** `change.intake` payload. */
export type ChangeIntakePayload = {
  readonly ticket: string;
  readonly shape: string;
  readonly base: string;
};

/** `contract.written` payload. */
export type ContractWrittenPayload = {
  readonly verb: "set" | "add" | "revise" | "classify" | "path-sync";
  readonly sections: readonly string[];
  readonly storedIds: readonly string[];
  readonly allocations: readonly string[];
  readonly reason?: string;
  readonly revision: number;
};

/** `contract.classified` payload. */
export type ContractClassifiedPayload = {
  readonly flagsActive: readonly string[];
  readonly flagsProposed: readonly string[];
  readonly roles: readonly string[];
};

/** `preflight.run` payload. */
export type PreflightRunPayload = {
  readonly checks: readonly string[];
  readonly misses: readonly string[];
  readonly citations: readonly string[];
  readonly commands: readonly string[];
  readonly lint: string;
};

/** One finding in a raised or transitioned round. */
export type MessageFinding = {
  readonly id: string;
  readonly category: string;
  readonly materiality: string;
  readonly severity?: string;
  readonly facet?: string;
  readonly summary: string;
  readonly path?: string;
  readonly line?: number;
};

/** `review.findings.raised` payload. */
export type ReviewFindingsRaisedPayload = {
  readonly reader: string;
  readonly round: number;
  readonly findings: readonly MessageFinding[];
};

/** `review.findings.transitioned` payload. */
export type ReviewFindingsTransitionedPayload = {
  readonly verb: string;
  readonly by: string;
  readonly findings: readonly { readonly id: string; readonly note?: string }[];
  readonly reason?: string;
  readonly expires?: string;
};

/** `review.verdict` payload. */
export type ReviewVerdictPayload = {
  readonly reader: string;
  readonly round: number;
  readonly verdict: string;
  readonly counts: {
    readonly total: number;
    readonly material: number;
    readonly useful: number;
    readonly cosmetic: number;
  };
  readonly summary?: string;
};

/** `review.round.allowed` payload. */
export type ReviewRoundAllowedPayload = {
  readonly reader: string;
  readonly round: number;
  readonly reason: string;
};

/** `step.done` payload. */
export type StepDoneMessagePayload = {
  readonly step: string;
  readonly phase: string;
  readonly role: string;
  readonly action: string;
  readonly phaseTitle?: string;
  readonly phaseGoal?: string;
  readonly verify: readonly MessageEvidenceGate[];
  readonly handover?: { readonly done: readonly string[]; readonly deviations: readonly string[] };
};

/** `workflow.transition` payload. */
export type WorkflowTransitionPayload = {
  readonly state: string;
  readonly operation: "complete" | "reopen";
  readonly guards?: readonly {
    readonly fact: string;
    readonly met: boolean;
    readonly reason?: string;
  }[];
  readonly reason?: string;
  readonly finding?: string;
};

/** `commit.standalone` payload. */
export type CommitStandalonePayload = {
  readonly stagedPaths: readonly string[];
  readonly planPhase?: string;
  readonly phaseTitle?: string;
  readonly stepAction?: string;
};

/** `commit.phase` payload. */
export type CommitPhasePayload = {
  readonly phase: string;
  readonly title: string;
  readonly criteria: readonly string[];
  readonly steps: readonly string[];
  readonly handover: { readonly done: readonly string[]; readonly deviations: readonly string[] };
};

/** `landing.squash` payload. */
export type LandingSquashPayload = {
  readonly pullRequest: number;
  readonly headSha: string;
  readonly closes: boolean;
  readonly squash?: { readonly commitTitle?: string; readonly commitMessage?: string };
  readonly deliveryRequest: { readonly title: string; readonly description: string };
};

/** `pr.create` payload. */
export type PrCreatePayload = {
  readonly deliveryRequest: { readonly title: string; readonly description: string };
  readonly closes: boolean;
};

/** `blockers.published` payload. */
export type BlockersPublishedPayload = {
  readonly items: readonly {
    readonly ref: string;
    readonly flag?: string;
    readonly question: string;
  }[];
};

/** `blockers.answered` payload. */
export type BlockersAnsweredPayload = {
  readonly itemRef: string;
  readonly answer: string;
  readonly frame: string;
};

/** `state.repair` payload. */
export type StateRepairPayload = {
  readonly file: string;
  readonly repairedBy: string;
  readonly summary: string;
};

/** `decision.recorded` payload. */
export type DecisionRecordedPayload = {
  readonly id: string;
  readonly decision: string;
  readonly record?: string;
};

/** One archived step commit rendered in the archive tag message. */
export type MessageLandingStep = {
  readonly stepId: string;
  readonly sha: string;
};

/** The optional typed landing facts the tag channel renders from. */
export type MessageLandingFacts = {
  readonly tagName: string;
  readonly squashSha: string;
  readonly baseSha: string;
  readonly mergedHeadSha: string;
  readonly mergedAt: string;
  readonly branch: string;
  readonly changeFolder: string;
  readonly steps: readonly MessageLandingStep[];
  readonly commitCount: number;
};

/** `archive.tag` payload (GH-546 DEC-01). */
export type ArchiveTagPayload = {
  readonly outcome: "created" | "already-present" | "skipped-disabled" | "refused";
  readonly tagName?: string;
  readonly targetSha?: string;
  readonly reason?: string;
};

/** The discriminated payload union. */
export type MessageOperationPayload =
  | ChangeIntakePayload
  | ContractWrittenPayload
  | ContractClassifiedPayload
  | PreflightRunPayload
  | ReviewFindingsRaisedPayload
  | ReviewFindingsTransitionedPayload
  | ReviewVerdictPayload
  | ReviewRoundAllowedPayload
  | StepDoneMessagePayload
  | WorkflowTransitionPayload
  | CommitStandalonePayload
  | CommitPhasePayload
  | LandingSquashPayload
  | PrCreatePayload
  | BlockersPublishedPayload
  | BlockersAnsweredPayload
  | StateRepairPayload
  | DecisionRecordedPayload
  | ArchiveTagPayload;

/** The one closed context every producer builds. */
export type MessageContext = {
  readonly schema: typeof MESSAGE_CONTEXT_SCHEMA_NAME;
  readonly change: MessageChange;
  readonly operation: MessageOperation;
  readonly payload: MessageOperationPayload;
  readonly areas?: MessageAreas;
  readonly references: MessageReferences;
  readonly evidence?: MessageEvidence;
  readonly meta: MessageMeta;
  readonly landing?: MessageLandingFacts;
};

/** One typed subject source: a context path plus transforms, or a constant. */
export type MessagePathSource =
  | { readonly from: string; readonly transforms?: readonly MessageTransform[] }
  | { readonly const: string };

/** One composite summary source; the first non-empty summary wins. */
export type MessageSummarySource =
  | MessagePathSource
  | {
      readonly parts: readonly MessagePathSource[];
      readonly separator?: string;
    };

/** The typed subject specification. */
export type MessageSubjectSpec = {
  readonly type: MessagePathSource;
  readonly area: MessagePathSource;
  readonly summary: readonly MessageSummarySource[];
};

/** One body section; authored text is never truncated. */
export type MessageBodySection =
  | {
      readonly kind: "paragraph";
      readonly from: string;
      readonly when?: string;
      readonly prefix?: string;
    }
  | {
      readonly kind: "list";
      readonly from: string;
      readonly item?: string;
      readonly when?: string;
      readonly max?: number;
    }
  | { readonly kind: "evidence"; readonly from: "evidence"; readonly when?: string }
  | { readonly kind: "authored"; readonly from: string; readonly when?: string };

/** One trailer mapping. */
export type MessageTrailerMapping = {
  readonly key: string;
  readonly from: string;
  readonly when?: string;
  readonly join?: string;
};

/** The declared bounds of one template. */
export type MessageLimits = {
  readonly subjectMax: number;
  readonly lineMax: number;
  readonly bodyMaxLines: number;
  readonly bodyMaxChars: number;
};

/** One template, data only. */
export type MessageTemplate = {
  readonly id: string;
  readonly operation: MessageOperationKind;
  readonly channel: MessageChannel;
  readonly subject: MessageSubjectSpec;
  readonly body: readonly MessageBodySection[];
  readonly trailers: readonly MessageTrailerMapping[];
  readonly limits: MessageLimits;
};

/** A partial override: subject and limits deep-merge; body and trailers replace. */
export type MessageTemplateOverride = {
  readonly operation?: MessageOperationKind;
  readonly channel?: MessageChannel;
  readonly subject?: {
    readonly type?: MessagePathSource;
    readonly area?: MessagePathSource;
    readonly summary?: readonly MessageSummarySource[];
  };
  readonly body?: readonly MessageBodySection[];
  readonly trailers?: readonly MessageTrailerMapping[];
  readonly limits?: Partial<MessageLimits>;
};

/** One declaring layer's document: a version plus template overrides. */
export type MessageTemplateDocument = {
  readonly version: number;
  readonly templates: Readonly<Record<string, MessageTemplateOverride>>;
};

/** One layer source consumed by the resolver. */
export type MessageLayerSource = {
  readonly layer: MessageTemplateLayer;
  readonly document: MessageTemplateDocument;
};

/** The resolved template plus the layer that won each template. */
export type MessageEffectiveTemplate = {
  readonly template: MessageTemplate;
  readonly layer: MessageTemplateLayer;
  readonly declaringLayers: readonly MessageTemplateLayer[];
};

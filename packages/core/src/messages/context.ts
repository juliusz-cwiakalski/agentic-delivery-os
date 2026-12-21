/**
 * The runtime path catalog and the context constructor (GH-521 PH-02, PH-03).
 *
 * The path catalog is generated from the declared context shape: a template
 * `from` path is checked against the operation's own catalog, so a template
 * that names a payload member its operation never carries is refused by
 * `message lint`. The catalog is data derived from the same declaration as the
 * context type.
 */
import {
  type MessageContext,
  MESSAGE_CONTEXT_SCHEMA_NAME,
  type MessageOperationKind,
} from "#contracts";

const CHANGE_PATHS = [
  "change.ref",
  "change.title",
  "change.changeType",
  "change.revision",
  "change.milestone",
  "change.shape",
  "change.flags",
  "change.branch",
  "change.base",
] as const;

const OPERATION_PATHS = [
  "operation.kind",
  "operation.actor",
  "operation.domain",
  "operation.command",
  "operation.at",
] as const;

const REFERENCE_PATHS = [
  "references.changeRef",
  "references.pullRequest",
  "references.pullRequest.number",
  "references.pullRequest.url",
  "references.findings",
  "references.decisionRecords",
  "references.criteria",
  "references.proofs",
  "references.tests",
  "references.parentSha",
  "references.gateSet",
] as const;

const EVIDENCE_PATHS = [
  "evidence",
  "evidence.verify",
  "evidence.tests",
  "evidence.gates",
  "evidence.reviewRounds",
  "evidence.handover",
] as const;

const META_PATHS = [
  "meta.tool",
  "meta.tool.name",
  "meta.tool.version",
  "meta.templateVersion",
  "meta.generatedBy",
  "meta.coAuthors",
] as const;

const AREA_PATHS = [
  "areas",
  "areas.primary",
  "areas.all",
  "areas.rule",
  "areas.commitType",
] as const;

const LANDING_PATHS = [
  "landing",
  "landing.tagName",
  "landing.squashSha",
  "landing.baseSha",
  "landing.mergedHeadSha",
  "landing.mergedAt",
  "landing.branch",
  "landing.changeFolder",
  "landing.steps",
  "landing.steps.stepId",
  "landing.steps.sha",
  "landing.commitCount",
] as const;

/** The payload members each operation carries, as context paths. */
const PAYLOAD_PATHS: Readonly<Record<MessageOperationKind, readonly string[]>> = {
  "change.intake": ["payload.ticket", "payload.shape", "payload.base"],
  "contract.written": [
    "payload.verb",
    "payload.sections",
    "payload.storedIds",
    "payload.allocations",
    "payload.reason",
    "payload.revision",
  ],
  "contract.classified": ["payload.flagsActive", "payload.flagsProposed", "payload.roles"],
  "preflight.run": [
    "payload.checks",
    "payload.misses",
    "payload.citations",
    "payload.commands",
    "payload.lint",
  ],
  "review.findings.raised": [
    "payload.reader",
    "payload.round",
    "payload.findings",
    "payload.findings.id",
  ],
  "review.findings.transitioned": [
    "payload.verb",
    "payload.by",
    "payload.findings",
    "payload.reason",
    "payload.expires",
  ],
  "review.verdict": [
    "payload.reader",
    "payload.round",
    "payload.verdict",
    "payload.counts",
    "payload.counts.total",
    "payload.counts.material",
    "payload.counts.useful",
    "payload.counts.cosmetic",
    "payload.summary",
  ],
  "review.round.allowed": ["payload.reader", "payload.round", "payload.reason"],
  "step.done": [
    "payload.step",
    "payload.phase",
    "payload.role",
    "payload.action",
    "payload.phaseTitle",
    "payload.phaseGoal",
    "payload.verify",
    "payload.handover",
  ],
  "workflow.transition": [
    "payload.state",
    "payload.operation",
    "payload.guards",
    "payload.guards.fact",
    "payload.reason",
    "payload.finding",
  ],
  "commit.standalone": [
    "payload.stagedPaths",
    "payload.planPhase",
    "payload.phaseTitle",
    "payload.stepAction",
  ],
  "commit.phase": [
    "payload.phase",
    "payload.title",
    "payload.criteria",
    "payload.steps",
    "payload.handover",
  ],
  "landing.squash": [
    "payload.pullRequest",
    "payload.headSha",
    "payload.closes",
    "payload.squash",
    "payload.squash.commitTitle",
    "payload.squash.commitMessage",
    "payload.deliveryRequest",
    "payload.deliveryRequest.title",
    "payload.deliveryRequest.description",
  ],
  "pr.create": [
    "payload.deliveryRequest",
    "payload.deliveryRequest.title",
    "payload.deliveryRequest.description",
    "payload.closes",
  ],
  "blockers.published": ["payload.items"],
  "blockers.answered": ["payload.itemRef", "payload.answer", "payload.frame"],
  "state.repair": ["payload.file", "payload.repairedBy", "payload.summary"],
  "decision.recorded": ["payload.id", "payload.decision", "payload.record"],
  "archive.tag": ["payload.outcome", "payload.tagName", "payload.targetSha", "payload.reason"],
};

/** The declared context path catalog for one operation kind. */
export const messagePathCatalog = (operation: MessageOperationKind): readonly string[] => [
  ...CHANGE_PATHS,
  ...OPERATION_PATHS,
  ...REFERENCE_PATHS,
  ...EVIDENCE_PATHS,
  ...META_PATHS,
  ...AREA_PATHS,
  ...LANDING_PATHS,
  ...(PAYLOAD_PATHS[operation] ?? []),
];

/** Whether a `from` path exists for the operation. */
export const messagePathExists = (operation: MessageOperationKind, path: string): boolean =>
  path === "payload" || messagePathCatalog(operation).includes(path);

/** Build one context with the declared schema; the input supplies every other member. */
export const createMessageContext = (input: Omit<MessageContext, "schema">): MessageContext => ({
  schema: MESSAGE_CONTEXT_SCHEMA_NAME,
  ...input,
});

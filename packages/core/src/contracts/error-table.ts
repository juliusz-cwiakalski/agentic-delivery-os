/**
 * The internal error table — the single source of failure identity (F-2, F-3).
 *
 * Runtime-neutral by construction: types and `as const` data only. Classification,
 * projection, serialization, and redaction live at the surface tiers.
 *
 * The table carries two containment entries and one row per declared failure
 * discriminant. `fallback` is the reserved two-segment namespace.
 */
import type { AppErrorCode, ErrorCategory, ErrorConsequence, ProjectionClass } from "./result.js";

/** The declared domain kinds: the first link of the classification chain. */
export const DOMAIN_KINDS = [
  "provider",
  "input",
  "config",
  "state",
  "lint",
  "verify",
  "db",
  "closeout",
  "plan",
  "watchdog",
  "commit",
  "status",
  "blockers",
  "doctor",
  "merge",
  "harness",
  "retro",
  "spend",
  "ceremony",
  "queue",
  "dispatch",
  "daemon",
  "coordinator",
  "projects",
  "repos",
  "events",
  "board",
  "steer",
  "supervise",
  // GH-299 registers the metrics read-side kind with exactly one row.
  "metrics",
  // GH-346 appends the install lifecycle kind and its eleven declared rows.
  "install",
  // GH-434 appends the typed working-state kind and its eight declared rows.
  "change",
  // GH-521 registers the message-composition kind and its twenty declared rows.
  "message",
] as const;

/**
 * The domain kinds whose single row is selectable by exact code only.
 *
 * A kind-only discriminant for these kinds is contained by `fallback.internal`
 * rather than resolved to the kind's only row, so a malformed failure object
 * can never masquerade as the declared identity.
 */
export const EXACT_CODE_DOMAIN_KINDS = ["spend", "metrics", "install"] as const;
export type ExactCodeDomainKind = (typeof EXACT_CODE_DOMAIN_KINDS)[number];

/** Reserved containment code for broken invocations and unknown commands. */
export const FALLBACK_INVOCATION_CODE = "fallback.invocation" as const;

/** Reserved containment code for errors no table entry classifies. */
export const FALLBACK_INTERNAL_CODE = "fallback.internal" as const;

/** A declared domain kind, or the reserved containment namespace. */
export type ErrorTableDomainKind = (typeof DOMAIN_KINDS)[number] | "fallback";

/** One row of the machine-readable table (DM-3, Appendix B). */
export type ErrorTableEntry = {
  readonly code: AppErrorCode;
  readonly domainKind: ErrorTableDomainKind;
  readonly category: ErrorCategory;
  readonly retryable: boolean;
  readonly consequence: ErrorConsequence;
  readonly remediationHint: string;
  readonly projectionClass: ProjectionClass;
  readonly summary?: string;
};

/**
 * One declared family row (NFR-8, GAP-13).
 *
 * The family declares the shared class fields once; `template` is the
 * documented template code and `slotPrefix`/`slotSuffix` bound the open slot.
 * A family instance resolves to the family's declared fields with its own code
 * preserved. The slot is validated by the declared-gate-set recognizer, never
 * by a generic pattern widening.
 */
export type ErrorTableFamily = {
  readonly template: string;
  readonly domainKind: ErrorTableDomainKind;
  readonly category: ErrorCategory;
  readonly retryable: boolean;
  readonly consequence: ErrorConsequence;
  readonly remediationHint: string;
  readonly projectionClass: ProjectionClass;
  readonly summary?: string;
  readonly slotPrefix: string;
  readonly slotSuffix: string;
};

/** The one declared open-slot family: `merge.gate.<gate-id>.failed` (DEC-7). */
export const ERROR_TABLE_FAMILIES = [
  {
    template: "merge.gate.<gate-id>.failed",
    domainKind: "merge",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Resolve the named merge-applicable gate evidence and re-run `verify gates`, then retry the merge.",
    projectionClass: "user-validation",
    summary: "A merge-applicable gate did not pass.",
    slotPrefix: "merge.gate.",
    slotSuffix: ".failed",
  },
  {
    template: "closeout.step.<id>.failed",
    domainKind: "closeout",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Resolve the named closeout step condition (for example a promotion home outside the memory root) and retry; the capsule is never repaired.",
    projectionClass: "user-validation",
    summary: "A closeout step failed.",
    slotPrefix: "closeout.step.",
    slotSuffix: ".failed",
  },
] as const satisfies readonly ErrorTableFamily[];

/**
 * The single machine-readable declaration. Ordered fallback entries first, then
 * one seed entry per declared domain kind.
 */
export const ERROR_TABLE = [
  {
    code: FALLBACK_INVOCATION_CODE,
    domainKind: "fallback",
    category: "user",
    retryable: false,
    consequence: "unknown",
    remediationHint: "Check the command name and arguments, then retry the invocation.",
    projectionClass: "user-validation",
    summary: "The invocation could not be understood.",
  },
  {
    code: FALLBACK_INTERNAL_CODE,
    domainKind: "fallback",
    category: "platform",
    retryable: false,
    consequence: "unknown",
    remediationHint: "Inspect the diagnostics stream and report the failure if it persists.",
    projectionClass: "platform-provider",
    summary: "The failure could not be classified.",
  },
  {
    code: "provider.quota.exceeded",
    domainKind: "provider",
    category: "transient",
    retryable: true,
    consequence: "not_landed",
    remediationHint: "Wait for the quota window to reset, then retry the operation.",
    projectionClass: "platform-provider",
    summary: "The provider quota was exceeded.",
  },
  {
    code: "provider.outage",
    domainKind: "provider",
    category: "transient",
    retryable: true,
    consequence: "not_landed",
    remediationHint:
      "Retry after the provider becomes reachable; consult the announcement and park for the resume time.",
    projectionClass: "platform-provider",
    summary: "The provider is unreachable.",
  },
  {
    code: "provider.auth.rejected",
    domainKind: "provider",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint: "Correct or replace the declared credential and retry.",
    projectionClass: "user-validation",
    summary: "The provider rejected the credential.",
  },
  {
    code: "provider.chain.empty",
    domainKind: "provider",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint: "Declare a non-empty provider chain (or select one) and retry.",
    projectionClass: "user-validation",
    summary: "No provider chain is declared.",
  },
  {
    code: "provider.chain.invalid",
    domainKind: "provider",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint: "Correct the named chain entries, ordering, or references and retry.",
    projectionClass: "user-validation",
    summary: "The provider chain is invalid.",
  },
  {
    code: "provider.profile.absent",
    domainKind: "provider",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Declare provider profiles and a preference chain in configuration, then retry; no model is invented when nothing is declared.",
    projectionClass: "user-validation",
    summary: "No provider profile or preference chain is declared.",
  },
  {
    code: "provider.profile.invalid",
    domainKind: "provider",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Correct the named profile, tier, seat, chain entry, or pacing value and retry; the profile configuration is validated fail-closed.",
    projectionClass: "user-validation",
    summary: "The provider profile configuration is invalid.",
  },
  {
    code: "provider.profile.capability-denied",
    domainKind: "provider",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Assign a seat whose declared capability matches the task (for example vision-capable) and retry; the gate reads declared descriptors only.",
    projectionClass: "user-validation",
    summary: "A profile seat was refused by the hard capability gate.",
  },
  {
    code: "provider.profile.unavailable",
    domainKind: "provider",
    category: "transient",
    retryable: true,
    consequence: "not_landed",
    remediationHint:
      "Wait for a named provider condition to clear or declare another eligible profile, then retry; the decision is parked with reasons.",
    projectionClass: "platform-provider",
    summary: "No provider profile is eligible under the current conditions.",
  },
  {
    code: "provider.env-record.unauthorized",
    domainKind: "provider",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Use a model-environment name that matches the configured allowlist and retry; the record was rejected as a whole.",
    projectionClass: "user-validation",
    summary: "The env record names a variable outside the allowlist.",
  },
  {
    code: "provider.env-record.duplicate",
    domainKind: "provider",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Remove the duplicated env-record name and retry; the record was rejected as a whole.",
    projectionClass: "user-validation",
    summary: "The env record declares a name more than once.",
  },
  {
    code: "provider.env-record.malformed",
    domainKind: "provider",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Correct the env-record header, line grammar, name shape, or final line feed and retry; the record was rejected as a whole.",
    projectionClass: "user-validation",
    summary: "The env record does not conform to the data-v1 grammar.",
  },
  {
    code: "provider.env-record.oversized",
    domainKind: "provider",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Reduce the env-record file, line, or record count below the configured limits and retry.",
    projectionClass: "user-validation",
    summary: "The env record exceeds a configured size limit.",
  },
  {
    code: "provider.peak.zone-unknown",
    domainKind: "provider",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Correct the zone name, or run where zone data is available; a UTC declaration needs no zone data.",
    projectionClass: "user-validation",
    summary: "The declared peak-window zone cannot be resolved at runtime.",
  },
  {
    code: "provider.budget.exceeded",
    domainKind: "provider",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Raise or clear the ceiling, or start a new ticket; the ceiling cannot reopen.",
    projectionClass: "user-validation",
    summary: "A ticket-scope budget ceiling was crossed with no honest resume instant.",
  },
  {
    code: "provider.migrate.refused",
    domainKind: "provider",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Read the named reason, file, and line; hand-author the policy, or correct the source and re-run.",
    projectionClass: "user-validation",
    summary: "The legacy provider migration refused the whole run.",
  },
  {
    code: "input.value.rejected",
    domainKind: "input",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint: "Correct the rejected value and retry the command.",
    projectionClass: "user-validation",
    summary: "The supplied value was rejected.",
  },
  {
    code: "config.file.malformed",
    domainKind: "config",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint: "Correct the named configuration source and retry.",
    projectionClass: "user-validation",
    summary: "A configuration source is malformed.",
  },
  {
    code: "config.key.unknown",
    domainKind: "config",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint: "Remove or correct the unknown configuration key and retry.",
    projectionClass: "user-validation",
    summary: "A configuration key is unknown.",
  },
  {
    code: "config.environment.unmapped",
    domainKind: "config",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint: "Remove or map the environment name and retry.",
    projectionClass: "user-validation",
    summary: "An environment configuration name is unmapped.",
  },
  {
    code: "config.value.invalid",
    domainKind: "config",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint: "Correct the value to match the configuration schema and retry.",
    projectionClass: "user-validation",
    summary: "A configuration value is invalid.",
  },
  {
    code: "config.interpolation.rejected",
    domainKind: "config",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint: "Use a typed environment override instead and retry.",
    projectionClass: "user-validation",
    summary: "In-file interpolation is not supported.",
  },
  {
    code: "config.secret.forbidden",
    domainKind: "config",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint: "Move the secret to a supported environment source and retry.",
    projectionClass: "user-validation",
    summary: "A secret was supplied from a forbidden source.",
  },
  {
    code: "config.path.forbidden",
    domainKind: "config",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint: "Move the machine path to a system or user-global source and retry.",
    projectionClass: "user-validation",
    summary: "A machine path was supplied from a forbidden source.",
  },
  {
    code: "config.reset.invalid",
    domainKind: "config",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint: "Correct the reset paths and retry.",
    projectionClass: "user-validation",
    summary: "A configuration reset is invalid.",
  },
  {
    code: "config.warning.strict",
    domainKind: "config",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint: "Resolve the named warning and retry.",
    projectionClass: "user-validation",
    summary: "Strict configuration validation rejected a warning.",
  },
  {
    code: "config.credential.missing",
    domainKind: "config",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint: "Supply the credential through its declared environment source and retry.",
    projectionClass: "user-validation",
    summary: "A required credential was not resolvable from its source.",
  },
  {
    code: "state.store.torn",
    domainKind: "state",
    category: "platform",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Inspect the named state store and use the explicit salvage operation as a separate step to truncate a torn tail; never treat the store as empty.",
    projectionClass: "platform-provider",
    summary: "The state store is torn.",
  },
  {
    code: "state.schema.mismatch",
    domainKind: "state",
    category: "platform",
    retryable: false,
    consequence: "not_landed",
    remediationHint: "Use a compatible tool version or migrate the store explicitly, then retry.",
    projectionClass: "platform-provider",
    summary: "The state store schema version is not supported.",
  },
  {
    code: "state.keys.missing",
    domainKind: "state",
    category: "platform",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Verify the writing operation completed and inspect the named store; never substitute defaults.",
    projectionClass: "platform-provider",
    summary: "A state read key-set assertion failed.",
  },
  {
    code: "state.lock.busy",
    domainKind: "state",
    category: "transient",
    retryable: true,
    consequence: "not_landed",
    remediationHint:
      "Wait for the current writer to release the state fence, then acquire and retry.",
    projectionClass: "platform-provider",
    summary: "The state store is locked by another writer.",
  },
  {
    code: "state.outbox.full",
    domainKind: "state",
    category: "transient",
    retryable: true,
    consequence: "not_landed",
    remediationHint:
      "Retry when the shard's outbox has drained; an async-only producer is refused before any write, and a sync producer still lands its record with a dropped record per omitted effect.",
    projectionClass: "platform-provider",
    summary: "The shard's async outbox is at its pending bound.",
  },
  {
    code: "state.permission.denied",
    domainKind: "state",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint: "Correct operating-system permissions on the named state path and retry.",
    projectionClass: "user-validation",
    summary: "A state path permission requirement was not met.",
  },
  {
    code: "state.write.failed",
    domainKind: "state",
    category: "transient",
    retryable: true,
    consequence: "not_landed",
    remediationHint:
      "Resolve the underlying storage error other than exhaustion and retry; the failed write or rebuild did not land, the ledger remains durable truth, and the index stays disposable.",
    projectionClass: "platform-provider",
    summary: "A state write or index rebuild did not land.",
  },
  {
    code: "state.storage.exhausted",
    domainKind: "state",
    category: "transient",
    retryable: true,
    consequence: "not_landed",
    remediationHint:
      "Free storage space on the named state path and retry; the write did not land and the ledger remains at its last valid frame.",
    projectionClass: "platform-provider",
    summary: "The storage backing the state store is exhausted.",
  },
  {
    code: "state.store.unknown",
    domainKind: "state",
    category: "platform",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Declare the record kind and payload schema at the validated boundary, or use a compatible tool version, then retry.",
    projectionClass: "platform-provider",
    summary: "A record kind or payload schema is not declared at the validated boundary.",
  },
  {
    code: "state.level.unsupported",
    domainKind: "state",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Use a state level with an implemented driver; shared levels arrive with later stories.",
    projectionClass: "user-validation",
    summary: "The requested state level has no implementation.",
  },
  {
    code: "state.service.unavailable",
    domainKind: "state",
    category: "platform",
    retryable: true,
    consequence: "not_landed",
    remediationHint:
      "Restore the resident state service (its lock is live but its socket is unreachable) and retry; the gating write was refused rather than written by a second writer.",
    projectionClass: "platform-provider",
    summary: "The state service lock is live but its local socket is unreachable.",
  },
  {
    code: "state.service.at-seq",
    domainKind: "state",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Re-read at the shard's current sequence or accept a fresh pinned sequence; a read older than the retained base is refused, never answered with a newer snapshot.",
    projectionClass: "user-validation",
    summary: "A state-service read was pinned to a sequence the shard does not retain.",
  },
  {
    code: "lint.notes.malformed",
    domainKind: "lint",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Correct the document so it conforms to the pm-notes schema (syntax, structure, and value types) and retry.",
    projectionClass: "user-validation",
    summary: "The pm-notes document is malformed.",
  },
  {
    code: "lint.keys.missing",
    domainKind: "lint",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint: "Add the named required key(s) with a conforming value and retry.",
    projectionClass: "user-validation",
    summary: "A required pm-notes key is missing.",
  },
  {
    code: "lint.variant.unknown",
    domainKind: "lint",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint: "Set `variant` to `full` or `lite` and retry.",
    projectionClass: "user-validation",
    summary: "The pm-notes variant is unknown.",
  },
  {
    code: "lint.phases.incomplete",
    domainKind: "lint",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Add the named missing required phase(s) of the declared variant or correct the declared variant.",
    projectionClass: "user-validation",
    summary: "A required phase of the declared variant is missing.",
  },
  {
    code: "lint.target.missing",
    domainKind: "lint",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "pm-notes target only: initialize pm-notes for the named change ref or correct the reference (an absent registry target is a verified-empty pass, C-3).",
    projectionClass: "user-validation",
    summary: "The pm-notes target is missing.",
  },
  {
    code: "lint.document.unreadable",
    domainKind: "lint",
    category: "platform",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Restore the named document's readability and encoding, then re-run lint; the document was not evaluated.",
    projectionClass: "platform-provider",
    summary: "A lint target document could not be read or decoded.",
  },
  {
    code: "lint.phases.divergent",
    domainKind: "lint",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Correct the pm-notes mirror to the registry fold's completion value, or re-run the phase command that writes it; the ledger is the truth and no surface repairs the document.",
    projectionClass: "user-validation",
    summary: "A pm-notes phase completion diverges from the registry fold.",
  },
  {
    code: "verify.ledger.incomplete",
    domainKind: "verify",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Complete the named required phases of the declared variant through the phase command, or correct the declaration, then re-run verify.",
    projectionClass: "user-validation",
    summary: "The declared variant's required phases are not all completed.",
  },
  {
    code: "db.opencode.unavailable",
    domainKind: "db",
    category: "platform",
    retryable: false,
    consequence: "not_landed",
    remediationHint: "Install or repair the opencode CLI so opencode db path resolves.",
    projectionClass: "platform-provider",
    summary: "The opencode session database is unavailable.",
  },
  {
    code: "db.query.failed",
    domainKind: "db",
    category: "platform",
    retryable: true,
    consequence: "not_landed",
    remediationHint: "Retry the failed query and verify the session store is readable.",
    projectionClass: "platform-provider",
    summary: "A session database query failed.",
  },
  {
    code: "db.delete.failed",
    domainKind: "db",
    category: "transient",
    retryable: true,
    consequence: "not_landed",
    remediationHint: "Retry the prune; failed rows remain and are selected again.",
    projectionClass: "platform-provider",
    summary: "A session delete did not land.",
  },
  {
    code: "db.reboot.live",
    domainKind: "db",
    category: "transient",
    retryable: true,
    consequence: "not_landed",
    remediationHint: "Wait until the live window is empty or stop the opencode host, then retry.",
    projectionClass: "platform-provider",
    summary: "A live session is using the database.",
  },
  {
    code: "closeout.target.unobserved",
    domainKind: "closeout",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Verify the work item ref; a provider not-found means the item does not exist. A payload/parse failure is `provider.payload.invalid`, and access or credential failures keep their own identities.",
    projectionClass: "user-validation",
    summary: "The closeout target work item was not observed (provider not-found).",
  },
  {
    code: "closeout.target.ambiguous",
    domainKind: "closeout",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Disambiguate the delivery request or local branch for the work item, then retry.",
    projectionClass: "user-validation",
    summary: "More than one closeout target matched.",
  },
  {
    code: "closeout.write.failed",
    domainKind: "closeout",
    category: "transient",
    retryable: true,
    consequence: "unknown",
    remediationHint:
      "Inspect the failed operation evidence and retry; completed operations are persisted and idempotent.",
    projectionClass: "platform-provider",
    summary: "A closeout provider write did not land.",
  },
  {
    code: "closeout.branch.unsafe",
    domainKind: "closeout",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Resolve the named checkout, worktree, protected-ref, or merged-head condition, then retry.",
    projectionClass: "user-validation",
    summary: "Branch cleanup or checkout restore was refused for safety.",
  },
  {
    code: "closeout.capsule-invalid",
    domainKind: "closeout",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Repair the capsule damage named in the evidence (torn tail, duplicate key, sequence gap, post-close line, or candidate schema failure) and retry; closeout never repairs or truncates the capsule.",
    projectionClass: "user-validation",
    summary: "The change capsule is damaged and no promotion write landed.",
  },
  {
    code: "verify.gates.failed",
    domainKind: "verify",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Resolve the named failing gate evidence (lifecycle, CI, push parity, owner gate, or squash preflight) and re-run the gates.",
    projectionClass: "user-validation",
    summary: "One or more merge gates did not pass.",
  },
  {
    code: "verify.gates.unavailable",
    domainKind: "verify",
    category: "platform",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Restore access to the named gate-evidence source and re-run the gates; the gates were not fully evaluated.",
    projectionClass: "platform-provider",
    summary: "Merge-gate evidence could not be read.",
  },
  {
    code: "verify.narrowed-scope",
    domainKind: "verify",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Run the local gate over the declared full suite breadth, or update the declared suite map so the local suite set matches the mirrored CI job, then re-run the gates.",
    projectionClass: "user-validation",
    summary: "The local gate breadth is narrower than the CI job it mirrors.",
  },
  {
    code: "plan.schema.invalid",
    domainKind: "plan",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Correct the named plan phase and field to match the declared plan schema, then re-run `plan validate`.",
    projectionClass: "user-validation",
    summary: "The plan document does not conform to the plan schema.",
  },
  {
    code: "plan.scope.undeclared-paths",
    domainKind: "plan",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Declare the named path in a phase scope or revert the out-of-scope change, then re-run `plan diff`.",
    projectionClass: "user-validation",
    summary: "Actual changes fall outside the declared plan scope.",
  },
  {
    code: "plan.tier.unknown",
    domainKind: "plan",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Declare a known ceremony tier or extend the known-tier vocabulary, then re-run `plan validate`.",
    projectionClass: "user-validation",
    summary: "The plan declares an unknown ceremony tier.",
  },
  {
    code: "plan.format.legacy-markdown",
    domainKind: "plan",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Rewrite the plan as `chg-<ref>-plan.yaml` to make it schema-valid; legacy markdown stays readable during the transition.",
    projectionClass: "user-validation",
    summary: "The plan is a legacy markdown document, not a schema-valid YAML plan.",
  },
  {
    code: "plan.artifact.missing",
    domainKind: "plan",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Author `chg-<ref>-plan.yaml` (or a legacy `chg-<ref>-plan.md`) for the named change ref, then re-run the command.",
    projectionClass: "user-validation",
    summary: "No plan artifact exists for the change ref.",
  },
  {
    code: "watchdog.checkout-dirty",
    domainKind: "watchdog",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Commit or discard the named uncommitted changes, then re-run the lane preflight.",
    projectionClass: "user-validation",
    summary: "The lane checkout is dirty.",
  },
  {
    code: "watchdog.checkout-non-base",
    domainKind: "watchdog",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Check out the lane's declared base (or correct the declaration), then re-run the lane preflight.",
    projectionClass: "user-validation",
    summary: "The lane checkout is not on its declared base.",
  },
  {
    code: "watchdog.signals-absent",
    domainKind: "watchdog",
    category: "platform",
    retryable: true,
    consequence: "not_landed",
    remediationHint:
      "Restore the declared progress-signal sources, then retry; without them the answer is unknown.",
    projectionClass: "platform-provider",
    summary: "No liveness signal sources are available; the answer is unknown.",
  },
  {
    code: "watchdog.liveness-stalled",
    domainKind: "watchdog",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Inspect the corroborated stall evidence, then apply the budget-governed restart response for the lane.",
    projectionClass: "user-validation",
    summary: "The lane is stalled and fully corroborated by the declared progress signals.",
  },
  {
    code: "commit.staging-blocked-untracked",
    domainKind: "commit",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Stage or remove the pending material outside the declared scope, or expand the change scope, then retry the commit.",
    projectionClass: "user-validation",
    summary: "Nothing stageable remains for the requested commit.",
  },
  {
    code: "commit.commitlint-failed",
    domainKind: "commit",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Reconcile the repository commitlint configuration with the commit type table (or correct the message), then retry.",
    projectionClass: "user-validation",
    summary: "Neither the generated message nor the deterministic template satisfied commitlint.",
  },
  {
    code: "commit.safety.secret-suspected",
    domainKind: "commit",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Review the named finding class and path, remove or gitignore the suspected material, then retry; never blind-retry.",
    projectionClass: "user-validation",
    summary: "The secret scan flagged candidate content or a filename on suspicion.",
  },
  {
    code: "commit.safety.scan-unavailable",
    domainKind: "commit",
    category: "platform",
    retryable: true,
    consequence: "not_landed",
    remediationHint:
      "Restore the deterministic safety scanner and retry; nothing was staged or committed.",
    projectionClass: "platform-provider",
    summary: "The deterministic safety scan could not run.",
  },
  {
    code: "commit.atomic-abort",
    domainKind: "commit",
    category: "platform",
    retryable: true,
    consequence: "not_landed",
    remediationHint:
      "Retry the completion; the clean abort restored both the ledger and the commit to neither-landed, and a re-run converges.",
    projectionClass: "platform-provider",
    summary: "The atomic phase completion aborted and restored both sides.",
  },
  {
    code: "commit.path.hard-locked",
    domainKind: "commit",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Wait for the live lane holding the hard lock on the named path to release it, or remove the path from the candidate staging set, then retry the commit; nothing was staged or committed.",
    projectionClass: "user-validation",
    summary: "A candidate commit path is hard-locked by a same-repository live lane.",
  },
  {
    code: "status.collector.tracker.unavailable",
    domainKind: "status",
    category: "platform",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Restore access to the named collector source and re-run the board; the board withheld its gates rather than display a partial picture.",
    projectionClass: "platform-provider",
    summary: "The named board collector is unavailable.",
  },
  {
    code: "status.collector.lanes.unavailable",
    domainKind: "status",
    category: "platform",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Restore access to the named collector source and re-run the board; the board withheld its gates rather than display a partial picture.",
    projectionClass: "platform-provider",
    summary: "The named board collector is unavailable.",
  },
  {
    code: "merge.gates-stale",
    domainKind: "merge",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Re-run `verify gates` for the current head, then retry the merge; the recorded verification is no longer valid evidence.",
    projectionClass: "user-validation",
    summary: "The recorded gate verification is stale or voided.",
  },
  {
    code: "merge.waiver-unauthorized",
    domainKind: "merge",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Declare an owner-gate override with an authorizer authorized for the gate class, or a ci-green waiver for a non-own failure class (systemic, flaky, or infrastructure) with a resolvable principal, non-empty reason and fix-ticket listing, then retry; no waiver was recorded.",
    projectionClass: "user-validation",
    summary: "The declared waiver authorizer is not authorized for the gate class.",
  },
  {
    code: "merge.owner-gate-override-without-waiver",
    domainKind: "merge",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Declare an authorized override naming the owner-gate and its authorizer, or resolve the owner-gated state, then retry.",
    projectionClass: "user-validation",
    summary: "The owner gate failed and no override declaration was supplied.",
  },
  {
    code: "merge.rebase-conflict",
    domainKind: "merge",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Resolve the named conflicting paths, re-run `verify gates`, then retry the merge; no force path exists.",
    projectionClass: "user-validation",
    summary: "The single rebase-refresh attempt conflicted.",
  },
  {
    code: "merge.state-unverified",
    domainKind: "merge",
    category: "platform",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Produce the verification with `verify gates <ref>` for the same work item, then re-run; the verification state is absent, torn, or incompatible.",
    projectionClass: "platform-provider",
    summary: "No consumable gate-verification state exists for the change.",
  },
  {
    code: "merge.landing-unverified",
    domainKind: "merge",
    category: "platform",
    retryable: false,
    consequence: "unknown",
    remediationHint:
      "Re-run the merge to re-verify the landing; do not blind-retry or manually duplicate the merge.",
    projectionClass: "platform-provider",
    summary: "The landing mutation fired but its landed state is not established.",
  },
  {
    code: "merge.transaction-aborted",
    domainKind: "merge",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Repair the named aborted pre-mutation condition — nothing landed, no convergence is claimed — and then re-run.",
    projectionClass: "user-validation",
    summary: "The transaction aborted cleanly before any landing mutation.",
  },
  {
    code: "merge.sync-required",
    domainKind: "merge",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Update the delivery branch onto the base by the normal path, re-run `verify gates`, then retry the merge; a refusal that persists after the sync means the protection rule is the cause.",
    projectionClass: "user-validation",
    summary: "The delivery request needs a sync before it can land.",
  },
  {
    code: "merge.mergeability-unknown",
    domainKind: "merge",
    category: "platform",
    retryable: true,
    consequence: "not_landed",
    remediationHint:
      "Retry after the provider finishes computing the request's mergeability; the command never waits or forces the merge.",
    projectionClass: "platform-provider",
    summary: "The provider did not resolve the request's mergeability.",
  },
  {
    code: "merge.branch-unresolved",
    domainKind: "merge",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Declare the change record's `branch` key so it equals the request's own source ref, commit it on the change branch, then re-run; the refusal names the candidate, the record path at its head, and the reason.",
    projectionClass: "user-validation",
    summary: "The change branch could not be resolved from the change record at the request head.",
  },
  {
    code: "merge.request-unresolved",
    domainKind: "merge",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Repair the named open-request condition for the change — open a conforming request, resolve the named ambiguity, or push the request's full-SHA head — then re-run; the refusal names the change ref, the observed counts, and the reason.",
    projectionClass: "user-validation",
    summary: "No single open delivery request could be resolved for the change.",
  },
  {
    code: "merge.work-item-unresolved",
    domainKind: "merge",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Repair the named work item reference or the tracker, then re-run; the refusal names the work item and the read operation that could not resolve it.",
    projectionClass: "user-validation",
    summary: "The tracker work item for the change could not be resolved.",
  },
  {
    code: "merge.landing-subject-unusable",
    domainKind: "merge",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Shorten the delivery request's title or its scope so the landing subject fits the 100-character Conventional Commits header, then re-run; nothing landed.",
    projectionClass: "user-validation",
    summary: "The landing subject cannot be reduced to a conforming commit header.",
  },
  {
    code: "merge.landing-metadata-divergent",
    domainKind: "merge",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Correct the request title to the contract's `deliveryRequest.title` after whitespace normalization, or revise the contract, then re-run; nothing landed and no request record was rewritten.",
    projectionClass: "user-validation",
    summary:
      "The provider-asserted request title differs from the contract's delivery request title.",
  },
  {
    code: "merge.delivery-metadata-unreadable",
    domainKind: "merge",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Repair the change contract at the request head so it is readable, parses as a contract and stays under the 256 KiB cap, then re-run; nothing landed.",
    projectionClass: "user-validation",
    summary: "The change contract at the request head could not be read.",
  },
  {
    code: "verify.deploy.trace-missing",
    domainKind: "verify",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Produce a deploy trace whose declared steps executed and artifacts exist, then re-run `verify deploy`.",
    projectionClass: "user-validation",
    summary: "The deploy verdict is unknown because executed-step evidence is absent.",
  },
  {
    code: "verify.deploy.status-stale",
    domainKind: "verify",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Read the deploy job's execution trace; a status field alone is not evidence. Re-run when the trace is current.",
    projectionClass: "user-validation",
    summary: "The deploy status field is disqualified as evidence.",
  },
  {
    code: "verify.deploy.trace-failed",
    domainKind: "verify",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Resolve the named failing deploy step and re-run the deployment, then re-run `verify deploy`.",
    projectionClass: "user-validation",
    summary: "The deploy trace shows a failed step.",
  },
  {
    code: "doctor.check.failed",
    domainKind: "doctor",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint: "Resolve each named failing check using its fix hint, then re-run doctor.",
    projectionClass: "user-validation",
    summary: "One or more wiring checks failed.",
  },
  {
    code: "harness.spawn.invalid-output",
    domainKind: "harness",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Inspect the harness machine-readable output for the named parse failure, correct the invocation, and retry.",
    projectionClass: "user-validation",
    summary: "The harness spawn output was not machine-readable.",
  },
  {
    code: "harness.spawn.refused",
    domainKind: "harness",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Read the harness refusal reason, correct the invocation or declared environment, and retry.",
    projectionClass: "user-validation",
    summary: "The harness refused to start a session.",
  },
  {
    code: "harness.spawn.variable-missing",
    domainKind: "harness",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Declare the named variable in the parent environment or remove it from the allowlist, then retry.",
    projectionClass: "user-validation",
    summary: "A declared spawn-environment variable is absent.",
  },
  {
    code: "harness.session.unknown",
    domainKind: "harness",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Use the existing session identity from the original spawn; never resume a fabricated or stale id.",
    projectionClass: "user-validation",
    summary: "The named session does not exist.",
  },
  {
    code: "harness.capability.gap",
    domainKind: "harness",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Select a harness that declares the capability or use the declared consumer-side fallback.",
    projectionClass: "user-validation",
    summary: "The selected harness declares the requested capability as a gap.",
  },
  {
    code: "harness.listing.invalid-output",
    domainKind: "harness",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Inspect the harness listing output for the named parse failure and correct the invocation.",
    projectionClass: "user-validation",
    summary: "The harness session-listing output was not machine-readable.",
  },
  {
    code: "harness.telemetry.unattributable",
    domainKind: "harness",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Map the session tree root to a work item before extraction, then re-run the capture.",
    projectionClass: "user-validation",
    summary: "A session tree root cannot be attributed to a work item.",
  },
  {
    code: "harness.telemetry.invalid-identity",
    domainKind: "harness",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Repair the malformed session identity in the harness store before extracting telemetry.",
    projectionClass: "user-validation",
    summary: "A session record carries no valid identity.",
  },
  {
    code: "harness.telemetry.extraction-failed",
    domainKind: "harness",
    category: "platform",
    retryable: true,
    consequence: "not_landed",
    remediationHint:
      "Verify the configured harness store location and read permissions, then re-run the closeout capture.",
    projectionClass: "platform-provider",
    summary: "The harness store could not be read for telemetry extraction.",
  },
  {
    code: "harness.version.unsupported",
    domainKind: "harness",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Declare harness.versionWindow in the repository-local configuration overlay, or install a harness line inside the effective window, then retry the dispatch.",
    projectionClass: "user-validation",
    summary: "The installed harness version is outside the supported window.",
  },
  {
    code: "harness.version.unknown",
    domainKind: "harness",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Verify the harness answers its version surface with the declared product line, then retry the dispatch; no version was fabricated.",
    projectionClass: "user-validation",
    summary: "The installed harness version could not be determined.",
  },
  {
    code: "harness.mode.unavailable",
    domainKind: "harness",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Set the harness mode to a supported mode (managed-background-service or per-invocation-private-server) or unset it, then retry the dispatch; no runtime fallback is applied.",
    projectionClass: "user-validation",
    summary: "The requested harness integration mode is not a supported mode.",
  },
  {
    code: "harness.profile.model-unrepresentable",
    domainKind: "harness",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Declare the named seat's model as provider/model[#variant] within the adapter's declared bound, then retry the dispatch.",
    projectionClass: "user-validation",
    summary: "A seat's resolved model cannot be expressed on the honoured surface.",
  },
  {
    code: "retro.evidence.malformed-entry",
    domainKind: "retro",
    category: "platform",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Inspect the named evidence position and repair or explicitly salvage the affected artifact, then re-run the retro command; valid entries were preserved.",
    projectionClass: "user-validation",
    summary: "An evidence entry is malformed and was classified in band.",
  },
  {
    code: "retro.evidence.tamper-flagged",
    domainKind: "retro",
    category: "platform",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Inspect the named domain and record positions; do not trust altered evidence. Restore the unaltered artifact or record an explicit salvage before re-running.",
    projectionClass: "user-validation",
    summary: "A keyed evidence chain failed verification.",
  },
  {
    code: "retro.truth.vacuous-run",
    domainKind: "retro",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Verify the declared collector sources and their windows, then re-run retro collect; a collection that executes must produce collector records.",
    projectionClass: "user-validation",
    summary: "A collection run executed and produced no collector records.",
  },
  {
    code: "retro.evidence.denied",
    domainKind: "retro",
    category: "platform",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Write evidence only through the collector seam; the sidecar is collector-owned and the attempted write did not land.",
    projectionClass: "platform-provider",
    summary: "A write outside the collector seam was refused.",
  },
  /**
   * GH-287: the action registry's three additive exact two-segment rows under
   * the delivered `retro` domain kind (DEC-5, DEC-8, DEC-11). They join the
   * closed allowlist by exact declaration; there is no `action` domain kind,
   * no family, and no pattern widening. The delivered four rows above are
   * byte-unchanged.
   */
  {
    code: "retro.action-incomplete",
    domainKind: "retro",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Supply the named contract member — a named agent-role or human owner, a verb from add/remove/change/test/deploy, a measurable outcome, a real tracker entry, a due date, a verification artifact, an outcome-verifier window, and a rollback condition — within its declared bound, then re-file; nothing landed.",
    projectionClass: "user-validation",
    summary: "An action filing is incomplete or violates its contract rule.",
  },
  {
    code: "retro.closure-incomplete",
    domainKind: "retro",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Supply the named missing closure member — an explicit decision plus an artifact (done), a reason (deprioritized), a successor (superseded), or in-window verifier evidence (outcome) — or target a plane that is still open; nothing landed.",
    projectionClass: "user-validation",
    summary: "A closure decision is incomplete or targets an already-closed plane.",
  },
  {
    code: "retro.wip-limit-exceeded",
    domainKind: "retro",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Close an open action in the named window on the deprioritized or superseded route, or file into another window, then retry; the window refuses filing at its declared limit and nothing landed.",
    projectionClass: "user-validation",
    summary: "An improvement window is at its declared WIP limit.",
  },
  {
    code: "spend.telemetry-absent",
    domainKind: "spend",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Capture harness telemetry (session-group and capture-outcome records) for the selected work item at closeout, then re-run spend.",
    projectionClass: "user-validation",
    summary: "No captured harness telemetry exists for the selected work item.",
  },
  {
    code: "dispatch.restart-budget-exceeded",
    domainKind: "dispatch",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Request a fresh restart budget through the coordinator or operator, then retry the resume.",
    projectionClass: "user-validation",
    summary: "The delivery's restart budget is exhausted.",
  },
  {
    code: "dispatch.resume-uneconomical",
    domainKind: "dispatch",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Change the harness capability to attach-and-continue, or re-evaluate and accept the prefill re-pay cost, then retry the resume.",
    projectionClass: "user-validation",
    summary: "The resume path would re-pay prefill and is uneconomical.",
  },
  {
    code: "dispatch.session.spawn-failed",
    domainKind: "dispatch",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Read the refusal detail: a lane-worktree provisioning or resume-verification refusal names the worktree and the failing step and records NO attempt; fix the named cause — an install or build failure recovers the environment and re-runs the dispatch, a worktree-missing or branch-mismatch refusal needs the recorded worktree restored or the lane closed out — then retry. A harness spawn failure keeps its recorded attempt.",
    projectionClass: "user-validation",
    summary:
      "The dispatch failed before a session existed; a lane-worktree provisioning or resume-verification refusal records no attempt.",
  },
  {
    code: "dispatch.state-unverified",
    domainKind: "dispatch",
    category: "platform",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Repair the named unreadable ledger, tracker, artifact, or state read and re-run the dispatch; a verdict requires readable truth.",
    projectionClass: "platform-provider",
    summary: "Dispatch truth could not be read, so no verdict was derived.",
  },
  {
    code: "dispatch.resume-parked",
    domainKind: "dispatch",
    category: "transient",
    retryable: true,
    consequence: "not_landed",
    remediationHint:
      "Resume after the park's recorded `until`; the park stands and nothing was written.",
    projectionClass: "platform-provider",
    summary: "A resume was refused because the lane's standing park has not expired.",
  },
  {
    code: "queue.dependency-cycle",
    domainKind: "queue",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Remove the named cycle-creating dependency edge (the existing path is named) and retry; nothing was appended.",
    projectionClass: "user-validation",
    summary: "The dependency edge would close a directed cycle.",
  },
  {
    code: "queue.lease-conflict",
    domainKind: "queue",
    category: "transient",
    retryable: true,
    consequence: "not_landed",
    remediationHint:
      "Wait for the named holder to release the repository lease with confirmed-finish, kernel-identity-absent or service-manager-report evidence, or for the effect owner to record terminal applied or failed provider evidence for an external-operation lease; the lease was not taken over and capacity stays quarantined until evidence.",
    projectionClass: "user-validation",
    summary: "The repository is leased by another holder.",
  },
  {
    code: "queue.park-condition-stuck",
    domainKind: "queue",
    category: "platform",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Inspect the named park whose condition cleared without recovery, restore the recovery append path, then retry; reads report the same identity as a report-only finding.",
    projectionClass: "user-validation",
    summary: "A cleared park stayed active without a recovery record.",
  },
  {
    code: "queue.entry.unobserved",
    domainKind: "queue",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Declare the named ref with `queue add` or correct the reference, then retry; no entry was fabricated.",
    projectionClass: "user-validation",
    summary: "The requested queue entry does not exist.",
  },
  {
    code: "queue.precondition.unmet",
    domainKind: "queue",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Resolve the named blocking precondition (an operator hold, readiness, active park, outranking action, or weight class) and retry; repository exclusivity is reported as a lease conflict, never this identity.",
    projectionClass: "user-validation",
    summary: "A claim precondition was not met.",
  },
  {
    code: "queue.reason-missing",
    domainKind: "queue",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Supply `--reason` with one of the declared values (landed, abandoned, superseded, reconciled) and retry; nothing was appended.",
    projectionClass: "user-validation",
    summary: "A queue removal requires a declared reason.",
  },
  {
    code: "queue.single-flight",
    domainKind: "queue",
    category: "transient",
    retryable: true,
    consequence: "not_landed",
    remediationHint:
      "Wait for the named holder's lane to end, then retry; no session, lease record, attempt, or event was created.",
    projectionClass: "user-validation",
    summary: "The requested ref already has an active lane.",
  },
  {
    code: "queue.budget-unmet",
    domainKind: "queue",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Declare `lane.paid-balance` at least `lane.min-paid-balance-per-lane` times the live-lane count plus one, or lower the floor, then retry; nothing was appended.",
    projectionClass: "user-validation",
    summary: "The declared budget cannot fund the requested lane.",
  },
  {
    code: "queue.sync-budget-exhausted",
    domainKind: "queue",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Wait for the named live lane's delivery to finish and its sync iteration to stop standing, or correct why it needed a second one, then retry; nothing was appended.",
    projectionClass: "user-validation",
    summary: "A live lane already consumed its one sync iteration.",
  },
  {
    code: "dispatch.multi-repository-unsupported",
    domainKind: "dispatch",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Dispatch a single-repository work item using the run-form work-item reference grammar; a multi-repository work item has no worktree until a later change, so correct the plan to a single member.",
    projectionClass: "user-validation",
    summary: "The work item declares more than one member repository.",
  },
  {
    code: "dispatch.resume-not-started",
    domainKind: "dispatch",
    category: "user",
    retryable: true,
    consequence: "not_landed",
    remediationHint:
      "Check `dispatch status` for `sessionActivity`; re-issue the resume only once it reads `idle`, and raise `lane.resume-start-bound` for a provider start slower than the declared bound.",
    projectionClass: "user-validation",
    summary: "A resume was returned before the resumed run's start was observed.",
  },
  {
    code: "blockers.invalid-type",
    domainKind: "blockers",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Use one of the declared question types (decision-needed, spec-ambiguity, credential-missing, external-wait) and retry.",
    projectionClass: "user-validation",
    summary: "The question type is not in the closed blocker vocabulary.",
  },
  {
    code: "blockers.unknown-id",
    domainKind: "blockers",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Check the question id with `blockers list` and answer an existing open question.",
    projectionClass: "user-validation",
    summary: "The named question id does not exist in the store.",
  },
  {
    code: "blockers.credential-value-rejected",
    domainKind: "blockers",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Credential questions carry the variable name only; the value comes from the environment.",
    projectionClass: "user-validation",
    summary: "A credential value was supplied to the blocker channel.",
  },
  {
    code: "blockers.audience-mismatch",
    domainKind: "blockers",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Answer from the question's audience (or an identity the delegation policy allows); the shipped policy refuses coordinator answering an owner-audience question (delegation policy: none).",
    projectionClass: "user-validation",
    summary: "The answerer may not answer this question's audience.",
  },
  {
    code: "daemon.already-running",
    domainKind: "daemon",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Use the running daemon or stop it before starting another; the live holder is named with its instance, process, acquisition time, and heartbeat age.",
    projectionClass: "user-validation",
    summary: "A live daemon instance holds the single-instance lock.",
  },
  {
    code: "daemon.takeover-refused",
    domainKind: "daemon",
    category: "transient",
    retryable: true,
    consequence: "not_landed",
    remediationHint:
      "Wait until the lock heartbeat reaches daemon.lock-staleness before requesting a takeover; nothing was appended.",
    projectionClass: "user-validation",
    summary: "An explicit takeover targeted a live daemon lock.",
  },
  {
    code: "daemon.heartbeat-stale",
    domainKind: "daemon",
    category: "platform",
    retryable: true,
    consequence: "not_landed",
    remediationHint:
      "Start or restart the daemon, or use plain status for a degraded success; the heartbeat age is at or beyond the staleness bound.",
    projectionClass: "platform-provider",
    summary: "The daemon heartbeat is stale.",
  },
  {
    code: "daemon.state-recovery-failed",
    domainKind: "daemon",
    category: "platform",
    retryable: true,
    consequence: "not_landed",
    remediationHint:
      "Repair or salvage the named state path and retry the start; one-shot commands remain available and the daemon never starts half-reconciled.",
    projectionClass: "platform-provider",
    summary: "Startup reconciliation could not read the durable world.",
  },
  {
    code: "daemon.protocol.unsupported",
    domainKind: "daemon",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Use a protocol version in the offered set [1, 0] and reconnect; the frame was refused before any action.",
    projectionClass: "user-validation",
    summary: "A control frame carried an unsupported protocol version.",
  },
  {
    code: "daemon.socket-unreachable",
    domainKind: "daemon",
    category: "platform",
    retryable: true,
    consequence: "not_landed",
    remediationHint:
      "Start the daemon or use a state-derived command; only status --live fails closed on an unreachable transport.",
    projectionClass: "platform-provider",
    summary: "The configured control transport cannot be reached.",
  },
  {
    code: "daemon.subscriber-degraded",
    domainKind: "daemon",
    category: "transient",
    retryable: true,
    consequence: "not_landed",
    remediationHint:
      "Retry the subscription later or use the bounded degraded polling mode; subscription capacity was exhausted before any event.",
    projectionClass: "platform-provider",
    summary: "A subscription was refused for capacity.",
  },
  {
    code: "daemon.supervisor-unsupported",
    domainKind: "daemon",
    category: "platform",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Use the interactive daemon start on this platform or install a supported unit manually; no supervisor adapter is delivered here.",
    projectionClass: "platform-provider",
    summary: "No supervisor adapter is available on this platform.",
  },
  {
    code: "coordinator.already-running",
    domainKind: "coordinator",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Use the running coordinator supervisor or stop it before starting another; a live holder is refused regardless of lease age, and a busy shared state fence may belong to another writer — retry once it releases.",
    projectionClass: "platform-provider",
    summary: "A live coordinator instance holds the state-dir instance lease.",
  },
  {
    code: "coordinator.restart-budget-exhausted",
    domainKind: "coordinator",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Review the owner escalation question, then restart with `coordinator start --foreground --fresh-budget` after an owner decision or park the coordinator for review.",
    projectionClass: "user-validation",
    summary: "The coordinator restart budget for the current epoch is exhausted.",
  },
  {
    code: "coordinator.process.capability-gap",
    domainKind: "coordinator",
    category: "platform",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Use a process port that declares the alive, kill-with-grace, and start-time identity capabilities; nothing was signalled and no lease record was appended.",
    projectionClass: "platform-provider",
    summary: "The delivered process port declares no required coordinator capability.",
  },
  {
    code: "coordinator.session.kill-failed",
    domainKind: "coordinator",
    category: "platform",
    retryable: true,
    consequence: "unknown",
    remediationHint:
      "Inspect the recorded coordinator process identity and the kill outcome; a failed or identity-mismatched kill sends no further signal and is never reported as success.",
    projectionClass: "platform-provider",
    summary: "The recorded coordinator process tree could not be terminated.",
  },
  {
    code: "coordinator.escalation.publish-failed",
    domainKind: "coordinator",
    category: "platform",
    retryable: true,
    consequence: "unknown",
    remediationHint:
      "Repair the blocker channel or the shared state fence and retry the tick; no escalation receipt landed, so the exhaustion remains visible as a failed escalation.",
    projectionClass: "platform-provider",
    summary: "The owner exhaustion question could not be published.",
  },
  {
    code: "coordinator.wake.delivery-failed",
    domainKind: "coordinator",
    category: "platform",
    retryable: true,
    consequence: "unknown",
    remediationHint:
      "Retry the next tick once the session can be woken; no wake record landed, so the one-wake-per-question budget is unspent and the retry cannot duplicate a record.",
    projectionClass: "platform-provider",
    summary: "The coordinator pickup wake could not be delivered.",
  },
  {
    code: "projects.identity-unreadable",
    domainKind: "projects",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Repair the named checkout's identity: resolve the named `.git` metadata or restore a readable, internally consistent identity marker, then retry; no path-derived key is ever substituted.",
    projectionClass: "user-validation",
    summary: "The invoking checkout's identity cannot be read.",
  },
  {
    code: "projects.registry-corrupt",
    domainKind: "projects",
    category: "platform",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Run a state-opening command inside a checkout to repair the host index (the corrupt bytes are preserved as a timestamped sibling), then retry the listing; the failed read changed nothing.",
    projectionClass: "platform-provider",
    summary: "The host index is present but cannot be parsed.",
  },
  {
    code: "projects.state-unavailable",
    domainKind: "projects",
    category: "platform",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Repair the named project state location or the named identity marker path and retry; the overview answers honestly or fails, and never fabricates a row or a handover state.",
    projectionClass: "platform-provider",
    summary: "A project state location cannot be established or read.",
  },
  {
    code: "projects.config-invalid",
    domainKind: "projects",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Correct the named configuration document so its declared groups and members are self-consistent (one selector per member, unique non-empty group keys, at least one member per group), then retry; a contradictory document is never rendered as an empty group.",
    projectionClass: "user-validation",
    summary: "The project configuration document contradicts itself or fails validation.",
  },
  {
    code: "projects.unknown-group",
    domainKind: "projects",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Request a group key that the configuration document declares, or declare the group first; the requested key is not a configured group.",
    projectionClass: "user-validation",
    summary: "The requested project group key is not configured.",
  },
  {
    code: "projects.scope-unavailable",
    domainKind: "projects",
    category: "platform",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Run the read inside a checkout whose scope and configuration document can be read, then retry; the group answer is refused rather than silently empty.",
    projectionClass: "platform-provider",
    summary: "The invoking scope or the configuration document cannot be read.",
  },
  {
    code: "repos.identity-unreadable",
    domainKind: "repos",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Repair the named checkout's identity: resolve the named `.git` metadata or restore a readable, internally consistent identity marker, then retry; no path-derived key is ever substituted.",
    projectionClass: "user-validation",
    summary: "The flat record set cannot read the invoking checkout's identity.",
  },
  {
    code: "repos.registry-corrupt",
    domainKind: "repos",
    category: "platform",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Run a state-opening command inside a checkout to repair the host index (the corrupt bytes are preserved as a timestamped sibling), then retry the listing; the failed read changed nothing.",
    projectionClass: "platform-provider",
    summary: "The flat record set's host index is present but cannot be parsed.",
  },
  {
    code: "repos.state-unavailable",
    domainKind: "repos",
    category: "platform",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Repair the named repository state location or the named identity marker path and retry; the flat listing answers honestly or fails, and never fabricates a row or a handover state.",
    projectionClass: "platform-provider",
    summary: "A repository state location cannot be established or read.",
  },
  {
    code: "events.topic-unknown",
    domainKind: "events",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      'Request one of the six declared topics: "queue", "lanes", "queue.graph", "dispatch.attempt", "phase.state", or "blockers.state".',
    projectionClass: "user-validation",
    summary: "The requested topic is not part of the declared taxonomy.",
  },
  {
    code: "events.verb-unknown",
    domainKind: "events",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint: 'Use "events list" or "events describe <topic>".',
    projectionClass: "user-validation",
    summary: "The requested events verb is absent or unknown.",
  },
  {
    code: "events.taxonomy-unavailable",
    domainKind: "events",
    category: "platform",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "The compiled taxonomy declaration failed its own integrity check; repair the declaration and rebuild before serving any page.",
    projectionClass: "platform-provider",
    summary: "The taxonomy declaration failed its integrity check.",
  },
  {
    code: "ceremony.note-invalid",
    domainKind: "ceremony",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Supply the note required by the declaration with its idempotent scopeKey and every required member, then retry; no partial ceremony output is written.",
    projectionClass: "user-validation",
    summary: "A ceremony note is absent or violates the note contract.",
  },
  {
    code: "ceremony.declaration.invalid",
    domainKind: "ceremony",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Correct the named declaration field to a declared vocabulary value or within the declared bound, then retry; nothing is registered.",
    projectionClass: "user-validation",
    summary: "A ceremony declaration violates the declaration contract.",
  },
  /**
   * GH-297: the board's two exact two-segment identities (DEC-20, C-16). They
   * join the closed allowlist by exact declaration; there is no `board.*`
   * family and no pattern widening.
   */
  {
    code: "board.repository-unknown",
    domainKind: "board",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      'Run the board from a managed checkout or pass a key recorded in the host index ("projects list" or "repos list").',
    projectionClass: "user-validation",
    summary: "The requested repository key is not in the managed set.",
  },
  {
    code: "board.state-unavailable",
    domainKind: "board",
    category: "platform",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Repair the named host index, repository state location, or required source and retry; the board answers honestly or withholds itself, never with a partial fleet.",
    projectionClass: "platform-provider",
    summary: "A host index, repository state location, or required source cannot be read.",
  },
  /**
   * GH-298: the steer family's three exact identities (DEC-8, C-7, C-16). They
   * join the closed allowlist by exact declaration; there is no `steer.*`
   * family and no pattern widening.
   */
  {
    code: "steer.unknown-id",
    domainKind: "steer",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Pass the id of a steering record of this repository to `steer complete`, or run `steer list` to read the recorded ids; no record is written.",
    projectionClass: "user-validation",
    summary: "The completion target is not a steering record of this repository.",
  },
  {
    code: "steer.credential-value-rejected",
    domainKind: "steer",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Remove the registered credential value from the note text, ref, or derived origin, then retry; zero bytes are persisted.",
    projectionClass: "user-validation",
    summary: "A registered credential value was supplied on a steering content path.",
  },
  {
    code: "steer.queue-unavailable",
    domainKind: "steer",
    category: "platform",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Repair the repository's local state store or the unverified append, then retry; nothing is reported landed or completed.",
    projectionClass: "platform-provider",
    summary: "The steering store cannot be read, written, or verified.",
  },
  /**
   * GH-295: the supervise family's two exact identities (DEC-6, DEC-8, C-8).
   * They join the closed allowlist by exact declaration; there is no
   * `supervise.*` family and no pattern widening.
   */
  {
    code: "supervise.duplicate-supervision",
    domainKind: "supervise",
    category: "user",
    retryable: true,
    consequence: "not_landed",
    remediationHint:
      "Wait for the named supervision authority to stop acting on the object, then rerun supervise; the refused action never lands.",
    projectionClass: "user-validation",
    summary: "Another supervision authority is actively acting on the targeted object.",
  },
  {
    code: "supervise.evidence-absent",
    domainKind: "supervise",
    category: "platform",
    retryable: true,
    consequence: "not_landed",
    remediationHint:
      "Record the named artifact sources (heartbeat, lane, lease, dispatch, or commit records) for this repository and rerun supervise; the answer stays unknown, never guessed.",
    projectionClass: "platform-provider",
    summary: "No artifact-evidence source exists for the supervision scope.",
  },
  /**
   * GH-299: the metrics read side's one exact identity (DEC-8, DM-7). It joins
   * the closed allowlist by exact declaration; there is no `metrics.*` family
   * and no pattern widening.
   */
  {
    code: "metrics.baseline-unreadable",
    domainKind: "metrics",
    category: "platform",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Restore the committed measurement baseline log to a parseable, schema-valid document or remove it entirely; damaged canonical data is never treated as absence, and no report was produced.",
    projectionClass: "platform-provider",
    summary: "The committed measurement baseline log exists but cannot be parsed or validated.",
  },

  /**
   * GH-346: the install lifecycle's eleven declared identities (Appendix E).
   * All are category `user`, non-retryable, consequence `not_landed`, and the
   * user-validation projection. `install.dev-build` is the kind-first
   * two-segment code that joins the closed allowlist; the other ten are
   * three-segment. There is no `install.*` family and no pattern widening.
   */
  {
    code: "install.target.worktree",
    domainKind: "install",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Build and install from the main checkout or a prepared directory holding a released artifact; a lane worktree is deleted after merge, so nothing is written from it.",
    projectionClass: "user-validation",
    summary: "The install target resolves inside a linked git worktree.",
  },
  {
    code: "install.dev-build",
    domainKind: "install",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Build the artifact with `bun run build:binary` and run that artifact's `install`; a workspace run carries no injected identity and installs nothing.",
    projectionClass: "user-validation",
    summary: "The running artifact carries no injected build identity.",
  },
  {
    code: "install.state.incompatible",
    domainKind: "install",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Install the artifact whose accepted state format matches the named root, or move the state root aside deliberately; the check itself never writes.",
    projectionClass: "user-validation",
    summary: "A judged state root declares a format the artifact does not accept.",
  },
  {
    code: "install.identity.not-owning",
    domainKind: "install",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Run the lifecycle through the installed product binary; installation is owned by the primary identity and the compatibility alias writes nothing.",
    projectionClass: "user-validation",
    summary: "A lifecycle entry point ran on an identity that does not own installation.",
  },
  {
    code: "install.shell-profile.unresolved",
    domainKind: "install",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Pass `--shell-profile <path>` explicitly or set a shell the declared mapping recognizes (zsh, bash, sh); no profile file is written.",
    projectionClass: "user-validation",
    summary: "`--add-to-path` found no identifiable shell and no explicit profile path.",
  },
  {
    code: "install.daemon.running",
    domainKind: "install",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Stop the named daemon holder, or repeat the run with `--stop-daemon` so it stops through the delivered stop path before the swap or removal.",
    projectionClass: "user-validation",
    summary: "A live daemon holds the artifact and `--stop-daemon` was not given.",
  },
  {
    code: "install.record.unreadable",
    domainKind: "install",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Install the artifact held in the rollback slot so the record names the pair the swap inverts; a refused rollback writes nothing.",
    projectionClass: "user-validation",
    summary: "The install record does not name the pair the rollback swap inverts.",
  },
  {
    code: "install.slot.absent",
    domainKind: "install",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Install a different compiled artifact first; rollback needs one recorded previous install, and nothing is written when it is absent.",
    projectionClass: "user-validation",
    summary: "Rollback found no rollback slot.",
  },
  {
    code: "install.slot.invalid",
    domainKind: "install",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Replace the slot with a compiled artifact built by `bun run build:binary`; a launcher or an identity-less binary is never restored.",
    projectionClass: "user-validation",
    summary: "Rollback found a slot that is not a compiled artifact or is unreadable.",
  },
  {
    code: "install.purge.unconfirmed",
    domainKind: "install",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Repeat the purge with `--yes` after reading the residual set that `install uninstall` prints; nothing is removed without it.",
    projectionClass: "user-validation",
    summary: "`install purge` ran without its confirmation input.",
  },
  {
    code: "change.file.diverges",
    domainKind: "change",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Rewrite the item through the typed command, or run `state repair` when the divergence is formatting-only; the hand-edited bytes are never staged.",
    projectionClass: "user-validation",
    summary: "The stored open-items file no longer matches the blob the tool committed.",
  },
  {
    code: "change.canonical.diverges",
    domainKind: "change",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Run `state repair <ref> --file <path>` to restore the canonical emission, then re-run the write.",
    projectionClass: "user-validation",
    summary: "The open-items file does not re-emit byte for byte from its parsed values.",
  },
  {
    code: "change.schema.invalid",
    domainKind: "change",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Fix the named field through the typed command; a malformed open-items write lands zero bytes.",
    projectionClass: "user-validation",
    summary: "The open-items document does not conform to its schema.",
  },
  {
    code: "change.revision.stale",
    domainKind: "change",
    category: "transient",
    retryable: true,
    consequence: "not_landed",
    remediationHint:
      "Re-read the file and retry with its observed revision; a stale revision writes nothing.",
    projectionClass: "user-validation",
    summary: "The expected content revision is older than the stored file's revision.",
  },
  {
    code: "change.generation.stale",
    domainKind: "change",
    category: "transient",
    retryable: true,
    consequence: "not_landed",
    remediationHint:
      "Re-read the change state and retry with its observed generation; a stale generation writes nothing.",
    projectionClass: "user-validation",
    summary: "The expected state generation differs from the observed one.",
  },
  {
    code: "change.lock.busy",
    domainKind: "change",
    category: "transient",
    retryable: true,
    consequence: "not_landed",
    remediationHint:
      "Wait for the current writer to release the per-change lock, then retry; no live lock is stolen.",
    projectionClass: "platform-provider",
    summary: "The per-change lock was not acquired within the retry budget.",
  },
  {
    code: "change.decision.unknown",
    domainKind: "change",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "List the open decisions with `decisions list <ref>` and close one of the named refs; an unknown or already-closed ref writes nothing.",
    projectionClass: "user-validation",
    summary: "The named decision is not open in this change's store.",
  },
  {
    code: "change.repair.unsafe",
    domainKind: "change",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Rewrite the item through the typed command; repair never changes a parsed value and never guesses one.",
    projectionClass: "user-validation",
    summary: "A repair would change a parsed value or the document does not parse.",
  },
  {
    code: "change.repair.not-needed",
    domainKind: "change",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint: "Run the typed command that owns the change; a clean file needs no repair.",
    projectionClass: "user-validation",
    summary: "The open-items file is already canonical.",
  },
  {
    code: "change.ref.unresolved",
    domainKind: "change",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Point the citation at an identifier the change declares, then re-run `lint change`; an unresolved reference writes no artifact byte.",
    projectionClass: "user-validation",
    summary: "`lint change` step 2: a cited identifier resolves to nothing in the change.",
  },
  {
    code: "change.id.duplicate",
    domainKind: "change",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Keep one declaration of the identifier and let the tool mint the rest through the typed write, then re-run `lint change`; no number is reused.",
    projectionClass: "user-validation",
    summary:
      "`lint change` step 2: an identifier is minted twice or a change-local number is reused.",
  },
  {
    code: "change.coverage.missing",
    domainKind: "change",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Give the named criterion a `proofs` obligation, or give the named phase or step a path and a verify command, then re-run `lint change`.",
    projectionClass: "user-validation",
    summary:
      "`lint change` step 3: a criterion has no obligation, or a phase or step has no path or verify command.",
  },
  {
    code: "change.obligation.unpinned",
    domainKind: "change",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Name the obligation's observable and its predicate, or resolve it to a test or an allowed command, then re-run `lint change`.",
    projectionClass: "user-validation",
    summary: "`lint change` step 3: an obligation names no observable or no predicate.",
  },
  {
    code: "change.phase.title.invalid",
    domainKind: "change",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Rewrite the named phase title as a verb phrase with an object, then re-run `lint change`; the title is never repaired automatically.",
    projectionClass: "user-validation",
    summary: "`lint change` step 3: a phase title is not a verb phrase with an object.",
  },
  {
    code: "change.paths.out-of-scope",
    domainKind: "change",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Declare the diff's path in the change's work section, or revert the undeclared edit, then re-run `lint change`; the diff never widens its own scope.",
    projectionClass: "user-validation",
    summary: "`lint change` step 4: the diff touches a path outside the change's declared scope.",
  },
  {
    code: "change.paths.unmodified",
    domainKind: "change",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Write the declared path, or narrow the declaration to the paths the change actually touches, then re-run `lint change`.",
    projectionClass: "user-validation",
    summary: "`lint change` step 4: a declared write path is unchanged in the diff.",
  },
  {
    code: "change.map.protected",
    domainKind: "change",
    category: "user",
    retryable: false,
    consequence: "landed",
    remediationHint:
      "Record the owner's sign-off with `blockers answer <ref> <item-ref> --flag protected-path`, declare the flag with `contract classify`, or revert the map or protected-path edit, then re-run `lint change`.",
    projectionClass: "user-validation",
    summary:
      "`lint change` step 4: the diff touches the surface map or another protected path without its flag or sign-off.",
  },
  {
    code: "change.map.narrowed",
    domainKind: "change",
    category: "user",
    retryable: false,
    consequence: "landed",
    remediationHint:
      "Restore the removed surface-map pattern, or widen another pattern for the same list so it covers every path the removed pattern covered, then re-run `lint change`.",
    projectionClass: "user-validation",
    summary:
      "`lint change` step 4: the diff removes a surface-map pattern that no broader pattern for the same list covers.",
  },
  {
    code: "change.command.not-allowed",
    domainKind: "change",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Cite a command whose argument vector matches the merge-base allowlist and which names a known gate or an existing test path; nothing runs until it does.",
    projectionClass: "user-validation",
    summary:
      "`lint change` step 5, `preflight` and the command policy: a cited command is off the allowlist or names no known gate or existing test path.",
  },
  {
    code: "change.secret.detected",
    domainKind: "change",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Remove the credential value from the named field and record the fact without the value; the refusal names the field and never echoes the secret.",
    projectionClass: "user-validation",
    summary: "`lint change` step 6 and every contract write: a persisted string holds a secret.",
  },
  {
    code: "change.provenance.missing",
    domainKind: "change",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Commit the stored file through the delivered `commit` primitive with its trailer, or name a shipped command in `generatedBy`, then re-run `lint change`.",
    projectionClass: "user-validation",
    summary:
      "`lint change` step 8: a commit touched a stored file without its trailer, or `generatedBy` is absent or names no shipped command.",
  },
  {
    code: "change.budget.exceeded",
    domainKind: "change",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Reduce the named file below its cap (256 KiB for the contract, 128 KiB for the open items), or shrink the capsule event the write appends below the capsule's 4 KiB payload cap, and retry; nothing is truncated and a refused write lands nothing.",
    projectionClass: "user-validation",
    summary:
      "`lint change` step 1, every write, and every event a write appends: a file is over its byte cap, a handover entry is over 1 KB, or the event a typed change-folder write (`contract set`, `contract add`, `contract revise`) or a `state migrate` conversion appends is over the capsule's 4 KiB payload cap.",
  },
  {
    code: "change.role.forbidden",
    domainKind: "change",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Run the write with the role that owns the section (`contract-author` for `proofs`) and retry; the refused write lands zero bytes and no event.",
    projectionClass: "user-validation",
    summary:
      "The contract write transaction's role check: the role may not write the named section.",
  },
  {
    code: "change.file.legacy",
    domainKind: "change",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Read the earlier file through the compatibility projection and write the contract instead; the earlier files stay until the change in flight lands.",
    projectionClass: "user-validation",
    summary:
      "The contract write transaction: a write targets an earlier-shape file a change in flight carries.",
  },
  {
    code: "change.migrate.loss",
    domainKind: "change",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Move the named fact into a section the contract declares, then re-run `state migrate`; the migration changes no value and drops no content.",
    projectionClass: "user-validation",
    summary: "`state migrate`: the migration would drop a fact that has no home in the contract.",
  },
  {
    code: "change.event.time.forbidden",
    domainKind: "change",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Remove the caller-supplied time and retry; the capsule append runtime stamps every event from its injected clock in UTC RFC 3339 with milliseconds, and nothing landed.",
    projectionClass: "user-validation",
    summary: "The capsule append runtime refused an event append carrying a caller-supplied time.",
  },
  {
    code: "change.impact.undeclared",
    domainKind: "change",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Declare the pinning path in the change's work paths, `proofs.tests` paths or `goal.docs`, or add a `work.impactAnswers` entry with a non-empty reason, then re-run.",
    projectionClass: "user-validation",
    summary:
      "`lint change` step 4 and the preflight impact check: a declared source path's identifier is referenced by an undeclared test or document.",
  },
  {
    code: "message.context.invalid",
    domainKind: "message",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Supply a delivery.message.context.v1 object whose operation and payload match the renderer's declared kind, then retry.",
    projectionClass: "user-validation",
    summary: "A message context is not a valid delivery.message.context.v1.",
  },
  {
    code: "message.registry.missing",
    domainKind: "message",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Declare a template for the operation kind and channel in the message registry, then retry.",
    projectionClass: "user-validation",
    summary: "The message registry has no template for the operation kind and channel.",
  },
  {
    code: "message.registry.duplicate",
    domainKind: "message",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Keep one template per operation kind and channel in the message registry, then retry.",
    projectionClass: "user-validation",
    summary: "The message registry declares one template more than once.",
  },
  {
    code: "message.registry.invalid",
    domainKind: "message",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Correct the template's summary, body, trailer vocabulary, or declared limits and retry.",
    projectionClass: "user-validation",
    summary: "A message registry template fails the declared template schema.",
  },
  {
    code: "message.template.from.missing",
    domainKind: "message",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Point the template's from path at a field the operation context declares, then retry.",
    projectionClass: "user-validation",
    summary: "A template source names a context path the operation does not declare.",
  },
  {
    code: "message.template.trailer.unknown",
    domainKind: "message",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Use a key from the declared message trailer vocabulary in the template, then retry.",
    projectionClass: "user-validation",
    summary: "A template maps a trailer key outside the trailer vocabulary.",
  },
  {
    code: "message.template.limit.exceeded",
    domainKind: "message",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint: "Narrow the template limit to the declared global cap or below and retry.",
    projectionClass: "user-validation",
    summary: "A template limit exceeds the declared global cap.",
  },
  {
    code: "message.template.channel.missing",
    domainKind: "message",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Declare the operation's template on every channel the operation kind uses, then retry.",
    projectionClass: "user-validation",
    summary: "A message operation kind has no template on a declared channel.",
  },
  {
    code: "message.header.invalid",
    domainKind: "message",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Make the rendered subject a conventional header with a non-empty summary, then retry.",
    projectionClass: "user-validation",
    summary: "The rendered message header is not a conventional header.",
  },
  {
    code: "message.scope.unknown",
    domainKind: "message",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint: "Use a declared area or operation domain as the message scope, then retry.",
    projectionClass: "user-validation",
    summary: "The rendered message scope is outside the declared area enum.",
  },
  {
    code: "message.subject.too-long",
    domainKind: "message",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Shorten the message summary or title so the rendered subject fits the declared subject cap.",
    projectionClass: "user-validation",
    summary: "The rendered message subject exceeds the subject cap.",
  },
  {
    code: "message.line.too-long",
    domainKind: "message",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Wrap or shorten the message text so every rendered line fits the declared line cap.",
    projectionClass: "user-validation",
    summary: "A rendered message line exceeds the line cap.",
  },
  {
    code: "message.body.too-long",
    domainKind: "message",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint: "Shorten the rendered message body below the declared body cap.",
    projectionClass: "user-validation",
    summary: "The rendered message body exceeds the line cap.",
  },
  {
    code: "message.refs.missing",
    domainKind: "message",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint: "Include the change ref so the rendered message carries its Refs trailer.",
    projectionClass: "user-validation",
    summary: "The rendered message omits the required Refs trailer.",
  },
  {
    code: "message.refs.foreign",
    domainKind: "message",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Remove tracker references other than the change ref from the message, then retry.",
    projectionClass: "user-validation",
    summary: "The rendered message names a foreign tracker reference.",
  },
  {
    code: "message.trailer.empty",
    domainKind: "message",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint: "Give every rendered trailer a non-empty value or omit the optional trailer.",
    projectionClass: "user-validation",
    summary: "A rendered message trailer carries an empty value.",
  },
  {
    code: "message.subject.path",
    domainKind: "message",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint: "Write a concise summary rather than a path as the subject, then retry.",
    projectionClass: "user-validation",
    summary: "The rendered message subject is a path.",
  },
  {
    code: "message.squash.inventory",
    domainKind: "message",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint: "Author the squash message as prose rather than a bulleted commit inventory.",
    projectionClass: "user-validation",
    summary: "The authored squash message is shaped as a commit inventory.",
  },
  {
    code: "message.authored.over-bound",
    domainKind: "message",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Shorten the authored message text below the declared lines and character bounds.",
    projectionClass: "user-validation",
    summary: "An authored message text exceeds the declared bound.",
  },
  {
    code: "message.layer.invalid",
    domainKind: "message",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Correct the message template override layer or its document so it parses under the declared schema.",
    projectionClass: "user-validation",
    summary: "A message template override layer is invalid.",
  },
] as const satisfies readonly ErrorTableEntry[];

/**
 * The GitLab adapter's `AdapterContract` (GH-337 DM-1, DM-10).
 *
 * Six supported operations — the two delivered reads plus the three code-host
 * writes this change completes (`write-delivery-request`,
 * `resolve-delivery-thread`, `merge-delivery-request`) and the GH-546 archive
 * tag write (`archive-tag`) — and five declared gaps.
 * No envelope carriers, no implied parity: an operation is supported only when
 * the client carries its member.
 *
 * WHY EVERY GAP IS `plan-restriction` AND WHY THAT IS DECLARED PROSE.
 *
 * A gap record is exactly `{ operation, reason }`; the contract has no
 * justification field (spec E-31, Appendix B item 1). The justification for
 * each gap is therefore stated HERE, beside the declaration, and names its
 * anchor plus the reference page's gap-reason vocabulary
 * (`doc/spec/features/feature-adapter-ports.md`, the "Capability and gap
 * declaration" paragraph, which defines all three reasons).
 *
 * - `read-work-item` — anchor OQ-M3-04 (owner decision): backlog management
 *   stays on GitHub Issues and Jira. GitLab offers an issues surface; the
 *   exclusion is by role, not by provider limitation, so the reason is
 *   `plan-restriction` and never `provider-unsupported`.
 * - `write-work-item` — anchor OQ-M3-04 (owner decision): the same backlog-role
 *   boundary as `read-work-item`. `plan-restriction`.
 * - `transition-work-item` — anchor OQ-M3-04 (owner decision): the same
 *   backlog-role boundary. `plan-restriction`.
 * - `write-comment` — anchor OQ-M3-04 (owner decision): the delivered meaning of
 *   this operation is a WORK-ITEM comment (the conformance `comment-provenance`
 *   family proves the write by reading it back through `read-work-item`), so a
 *   GitLab comment write would be backlog work and sits on the same role
 *   boundary as the three above. `plan-restriction`, never
 *   `adapter-not-implemented`, which would misdescribe a role exclusion as
 *   unfinished code-host work.
 * - `close-milestone` — anchor OQ-M3-04 (owner decision): the milestone is the
 *   backlog surface's milestone. `plan-restriction`.
 */
import type { AdapterContract } from "@delivery-os/core/contracts";

/** The GitLab adapter's honest capability declaration. */
export const GITLAB_ADAPTER_CONTRACT: AdapterContract = {
  adapterName: "gitlab",
  systemKind: "vcs",
  capabilities: {
    supportedOperations: [
      "read-delivery-request",
      "write-delivery-request",
      "read-pipeline-run",
      "resolve-delivery-thread",
      "merge-delivery-request",
      "archive-tag",
    ],
    declaredGaps: [
      { operation: "read-work-item", reason: "plan-restriction" },
      { operation: "write-work-item", reason: "plan-restriction" },
      { operation: "transition-work-item", reason: "plan-restriction" },
      { operation: "write-comment", reason: "plan-restriction" },
      { operation: "close-milestone", reason: "plan-restriction" },
    ],
    writableCarriers: [],
    readableCarriers: [],
  },
};

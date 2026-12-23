/**
 * The Jira seed's `AdapterContract` (GH-188 OQ-G Jira row, GH-336 DEC-05).
 *
 * The closeout slice adds the done transition, label replace with preservation,
 * and assignee clear; the backlog adapter adds the carrier-free comment write.
 * The remaining six operations are provider-unsupported with empty carriers.
 *
 * Declared data only: no behaviour, no I/O.
 */
import type { AdapterContract } from "@delivery-os/core/contracts";

/** The Jira slice's honest capability declaration. */
export const JIRA_ADAPTER_CONTRACT: AdapterContract = {
  adapterName: "jira",
  systemKind: "tracker",
  capabilities: {
    supportedOperations: [
      "read-work-item",
      "write-work-item",
      "transition-work-item",
      "write-comment",
    ],
    declaredGaps: [
      { operation: "read-delivery-request", reason: "provider-unsupported" },
      { operation: "write-delivery-request", reason: "provider-unsupported" },
      { operation: "read-pipeline-run", reason: "provider-unsupported" },
      { operation: "resolve-delivery-thread", reason: "provider-unsupported" },
      { operation: "merge-delivery-request", reason: "provider-unsupported" },
      { operation: "close-milestone", reason: "provider-unsupported" },
      { operation: "archive-tag", reason: "provider-unsupported" },
    ],
    writableCarriers: [],
    readableCarriers: [],
  },
};

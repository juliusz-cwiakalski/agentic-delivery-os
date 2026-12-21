/**
 * The Jira `WorkflowMap` (GH-188 DM-4) — native statuses mapped to delivery
 * aliases, each naming its transition mechanism.
 *
 * Transitions are read as data: this seed never executes one. The map is
 * declared, reviewable data; a native status outside the map fails the
 * normalization visibly instead of being flattened into a delivery state.
 */
import type {
  DeliveryStateAlias,
  WorkflowMap,
  WorkflowStateMapping,
  WorkflowTransitionMechanism,
} from "@delivery-os/core/contracts";

/** The Jira workflow truth for the read slice (GH-188 fixtures). */
export const JIRA_WORKFLOW_MAP: WorkflowMap = {
  systemName: "jira",
  states: [
    { nativeStatus: "Backlog", deliveryState: "backlog", transitionMechanism: "manual" },
    { nativeStatus: "To Do", deliveryState: "ready", transitionMechanism: "manual" },
    {
      nativeStatus: "In Progress",
      deliveryState: "in-progress",
      transitionMechanism: "field-update",
    },
    {
      nativeStatus: "In Review",
      deliveryState: "in-review",
      transitionMechanism: "api-transition",
    },
    { nativeStatus: "Done", deliveryState: "done", transitionMechanism: "api-transition" },
    { nativeStatus: "Won't Do", deliveryState: "canceled", transitionMechanism: "label-swap" },
  ],
};

const DELIVERY_STATES: ReadonlySet<string> = new Set<DeliveryStateAlias>([
  "backlog",
  "ready",
  "in-progress",
  "in-review",
  "done",
  "canceled",
]);

const TRANSITION_MECHANISMS: ReadonlySet<string> = new Set<WorkflowTransitionMechanism>([
  "api-transition",
  "field-update",
  "label-swap",
  "manual",
]);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Validate a workflow map read from untrusted data (or a temp mutation copy).
 *
 * Every native status and delivery alias needs exactly one mapping; every
 * mapping needs a delivery alias and a named mechanism from the closed sets;
 * a `done` row is required.
 */
export const validateWorkflowMap = (map: unknown): string[] => {
  const failures: string[] = [];
  if (!isRecord(map)) return ["workflow map is not an object"];
  const systemName = map.systemName;
  if (typeof systemName !== "string" || systemName.trim().length === 0) {
    failures.push("workflow map requires a system name");
  }
  const states = map.states;
  if (!Array.isArray(states) || states.length === 0) {
    return [...failures, "workflow map requires at least one state mapping"];
  }
  const seenNative = new Set<string>();
  const seenDelivery = new Set<string>();
  let hasDone = false;
  for (const [index, state] of states.entries()) {
    if (!isRecord(state)) {
      failures.push(`state mapping ${index} is not an object`);
      continue;
    }
    const nativeStatus = state.nativeStatus;
    const deliveryState = state.deliveryState;
    const mechanism = state.transitionMechanism;
    if (typeof nativeStatus !== "string" || nativeStatus.trim().length === 0) {
      failures.push(`state mapping ${index} requires a native status`);
    } else if (seenNative.has(nativeStatus)) {
      failures.push(`native status ${nativeStatus} is mapped more than once`);
    } else {
      seenNative.add(nativeStatus);
    }
    if (typeof deliveryState !== "string" || !DELIVERY_STATES.has(deliveryState)) {
      failures.push(`native status ${String(nativeStatus)} has no valid delivery alias`);
    } else if (seenDelivery.has(deliveryState)) {
      failures.push(`delivery alias ${deliveryState} is mapped more than once`);
    } else {
      seenDelivery.add(deliveryState);
      if (deliveryState === "done") hasDone = true;
    }
    if (typeof mechanism !== "string" || !TRANSITION_MECHANISMS.has(mechanism)) {
      failures.push(`native status ${String(nativeStatus)} has no named transition mechanism`);
    }
  }
  if (!hasDone) failures.push("workflow map declares no done row");
  return failures;
};

/** The declared `label-swap` tokens; the only lifecycle labels a swap may touch. */
export const jiraLabelSwapTokens = (map: WorkflowMap): readonly string[] =>
  map.states
    .filter((row) => row.transitionMechanism === "label-swap")
    .map((row) => row.nativeStatus);

/** The current-read facts a Jira `label-swap` transition is resolved against. */
export type JiraTransitionCurrentRead = {
  /** Absent means the label container was not observed (an unavailable signal). */
  readonly labels?: readonly string[];
};

/** The planned transition: provider status transition, or one full-array label replace. */
export type JiraTransitionPlan =
  | {
      readonly ok: true;
      readonly mechanism: "api-transition";
      readonly nativeStatus: string;
    }
  | {
      readonly ok: true;
      readonly mechanism: "label-swap";
      readonly nativeStatus: string;
      readonly labels: readonly string[];
    }
  | { readonly ok: false; readonly detail: string };

/**
 * Plan one Jira transition through the map, with zero provider I/O (DEC-03).
 *
 * `api-transition` rows name the destination native status the client resolves
 * against the issue's available transitions; `label-swap` rows require the
 * caller's current labels and produce one full-array label replace preserving
 * unnamed and non-mapped labels; every other mechanism refuses typed with zero
 * requests.
 */
export const planJiraTransition = (input: {
  readonly map: WorkflowMap;
  readonly deliveryState: DeliveryStateAlias;
  readonly current?: JiraTransitionCurrentRead;
}): JiraTransitionPlan => {
  const { map, deliveryState, current } = input;
  const row = map.states.find((candidate) => candidate.deliveryState === deliveryState);
  if (row === undefined) {
    return {
      ok: false,
      detail: `Jira transition alias "${deliveryState}" is not declared by the workflow map`,
    };
  }
  if (row.transitionMechanism === "api-transition") {
    return { ok: true, mechanism: "api-transition", nativeStatus: row.nativeStatus };
  }
  if (row.transitionMechanism !== "label-swap") {
    return {
      ok: false,
      detail: `Jira transition alias "${deliveryState}" uses the unsupported "${row.transitionMechanism}" mechanism`,
    };
  }
  if (current?.labels === undefined) {
    return {
      ok: false,
      detail: `Jira label-swap transition to "${deliveryState}" requires the issue's current labels`,
    };
  }
  const declared = new Set(jiraLabelSwapTokens(map));
  const kept = current.labels.filter((label) => !declared.has(label));
  const labels = kept.includes(row.nativeStatus) ? kept : [...kept, row.nativeStatus];
  return { ok: true, mechanism: "label-swap", nativeStatus: row.nativeStatus, labels };
};

/** Look up exactly one mapping for a native status. */
export const stateMappingFor = (
  map: WorkflowMap,
  nativeStatus: string,
): WorkflowStateMapping | undefined =>
  map.states.find((state) => state.nativeStatus === nativeStatus);

/** Resolve the native status the workflow map declares for a delivery alias. */
export const nativeStatusForDeliveryState = (
  map: WorkflowMap,
  deliveryState: DeliveryStateAlias,
): string | undefined =>
  map.states.find((state) => state.deliveryState === deliveryState)?.nativeStatus;

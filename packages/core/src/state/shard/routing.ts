/**
 * The total, pure kind-to-shard router (GH-487 API-01, TDR-0092 D-1).
 *
 * A pure function of the record kind — and, for the one `document` kind, the
 * document family — returning the change shard's canonical key, the repository
 * group store, or the shard-local salvage target. A change-scoped kind or
 * document without a canonical ref is refused, never rerouted to the group
 * store; an unrouted kind that names a change is refused; the canonical form is
 * validated here and never canonicalized twice.
 *
 * The delivered raw store stays kind-agnostic for a record that names no change
 * (the base compatibility rule): an unknown kind with no `workItemRef` keeps
 * landing in the group store exactly as delivered. Totality is claimed over the
 * 63 delivered kinds; the refusal guards the change-scoped surface.
 */
import {
  asyncOutboxRefOfKey,
  OUTBOX_ASYNC_KEY_PREFIX,
  OUTBOX_EFFECT_RECORD_KIND,
  STATE_CHANGE_SHARD_KINDS,
  type StateJsonValue,
  STATE_GROUP_SHARD_KINDS,
  STATE_SHARD_LOCAL_KINDS,
  canonicalChangeRefValue,
  isCanonicalChangeRef,
  type StateShardRoutingResult,
} from "#contracts";
import { documentNameOfRecordKey, resolveDocumentFamily } from "./documents.js";

const CHANGE_KINDS: ReadonlySet<string> = new Set(STATE_CHANGE_SHARD_KINDS);
const GROUP_KINDS: ReadonlySet<string> = new Set(STATE_GROUP_SHARD_KINDS);
const SALVAGE_KINDS: ReadonlySet<string> = new Set(STATE_SHARD_LOCAL_KINDS);

/** True when the kind is one of the sixteen change-shard kinds. */
export const isChangeShardKind = (kind: string): boolean => CHANGE_KINDS.has(kind);

/** True when the kind is one of the forty-six group-store kinds. */
export const isGroupShardKind = (kind: string): boolean => GROUP_KINDS.has(kind);

const refused = (
  code: "state.keys.missing" | "state.store.unknown" | "state.write.failed",
  detail: string,
): StateShardRoutingResult => ({ ok: false, refusal: { code, detail } });

/** The canonical ref a request names, or the refusal a change-scoped write owes. */
const canonicalRefOf = (
  value: string | undefined,
):
  | { readonly ok: true; readonly ref: string }
  | { readonly ok: false; readonly detail: string } => {
  if (value === undefined || value.length === 0) {
    return { ok: false, detail: "a change-scoped record names no work item ref" };
  }
  if (!isCanonicalChangeRef(value)) {
    const canonical = canonicalChangeRefValue(value);
    return {
      ok: false,
      detail:
        canonical === undefined
          ? `"${value}" is not a change-ref form`
          : `"${value}" is not the canonical form "${canonical}"`,
    };
  }
  return { ok: true, ref: value };
};

/**
 * Route one append. `workItemRef` is the canonical ref the caller resolved at
 * the edge; `recordKey` is read only for the `document` kind's family.
 */
export const routeRecord = (input: {
  readonly kind: string;
  readonly workItemRef?: string;
  readonly recordKey?: string;
}): StateShardRoutingResult => {
  const { kind } = input;
  // A repository-scoped blocker (a question with no change ref) is delivered
  // as a lane-scoped, group-store record; a change-scoped blocker names its ref
  // and lands in that change's shard.
  if (
    (kind === "blocker.question" || kind === "blocker.answer") &&
    input.workItemRef === undefined
  ) {
    return { ok: true, target: { class: "group", key: "group" } };
  }
  // The async intent is the delivered `outbox.effect` kind under the
  // `outbox.async:<REF>:<effectId>` prefix (GH-490 API-2): it follows the
  // canonical ref it names to that change shard. Every delivered external
  // `outbox.effect` — the `outbox.effects:` prefix — keeps the group store.
  if (
    kind === OUTBOX_EFFECT_RECORD_KIND &&
    input.recordKey !== undefined &&
    input.recordKey.startsWith(OUTBOX_ASYNC_KEY_PREFIX)
  ) {
    const named = asyncOutboxRefOfKey(input.recordKey);
    // A ref-less async intent stays in the repository group store (AC-08); a
    // named one must carry the canonical form.
    if (named === undefined) {
      return { ok: true, target: { class: "group", key: "group" } };
    }
    const ref = canonicalRefOf(named);
    if (!ref.ok) return refused("state.keys.missing", `${kind}: ${ref.detail}`);
    return { ok: true, target: { class: "change", key: ref.ref } };
  }
  if (CHANGE_KINDS.has(kind)) {
    const ref = canonicalRefOf(input.workItemRef);
    if (!ref.ok) return refused("state.keys.missing", `${kind}: ${ref.detail}`);
    return { ok: true, target: { class: "change", key: ref.ref } };
  }
  if (GROUP_KINDS.has(kind)) {
    return { ok: true, target: { class: "group", key: "group" } };
  }
  if (SALVAGE_KINDS.has(kind)) {
    return { ok: true, target: { class: "salvage" } };
  }
  if (kind === "document") {
    const name =
      input.recordKey === undefined ? undefined : documentNameOfRecordKey(input.recordKey);
    if (name === undefined) {
      return refused(
        "state.store.unknown",
        `document record key "${input.recordKey ?? ""}" carries no name`,
      );
    }
    const family = resolveDocumentFamily(name);
    if (!family.ok) return refused("state.store.unknown", family.detail);
    if (family.family.family === "group") {
      return { ok: true, target: { class: "group", key: "group" } };
    }
    return { ok: true, target: { class: "change", key: family.family.changeRef } };
  }
  if (input.workItemRef !== undefined) {
    return refused("state.store.unknown", `record kind "${kind}" is not a delivered kind`);
  }
  // The delivered raw-port compatibility rule: a record that names no change
  // keeps the group store, exactly as the unsharded store did.
  return { ok: true, target: { class: "group", key: "group" } };
};

/**
 * Derive the canonical ref a change-scoped record names in its own payload or
 * key. Used by the split and by a raw append whose caller omitted the request
 * field; `phase.transition` keeps its strict request-field rule (AC-25).
 */
export const changeRefOfRecordLike = (
  recordKey: string,
  payload: StateJsonValue,
): string | undefined => {
  if (typeof payload === "object" && payload !== null && !Array.isArray(payload)) {
    const fields = payload as Record<string, StateJsonValue>;
    for (const field of ["changeRef", "workItemRef", "ref", "workItem"]) {
      const value = fields[field];
      if (typeof value === "string" && isCanonicalChangeRef(value)) return value;
      if (typeof value === "string") {
        const canonical = canonicalChangeRefValue(value);
        if (canonical !== undefined && canonical === value) return canonical;
      }
    }
  }
  const suffix = /[:/]([A-Za-z][A-Za-z0-9]*-[0-9]+)$/u.exec(recordKey);
  const candidate = suffix?.[1];
  if (candidate === undefined) return undefined;
  return isCanonicalChangeRef(candidate) ? candidate : canonicalChangeRefValue(candidate);
};

/** One read target: the group store, one change shard, or every change shard. */
export type ShardReadTarget =
  | { readonly kind: "group" }
  | { readonly kind: "change"; readonly ref: string }
  | { readonly kind: "all" };

/** The key prefixes the repository group store owns. */
const GROUP_KEY_PREFIXES = [
  "queue.",
  "dispatch.",
  "owner-gate.",
  "audit.",
  "provider.",
  "coordinator.",
  "daemon.",
  "loop.",
  "steering.",
  "retro.",
  "ceremony.",
  "outbox.",
  "command.receipt",
  "state.salvage",
] as const;

/** The change-scoped key families whose key carries the ref as its suffix. */
const CHANGE_KEY_PREFIXES = [
  "phase.transitions:",
  "commit.telemetry:",
  "closeout.operations:",
  "merge.transaction:",
  "merge.waiver:",
  "merge.gate-verification:",
  "merge.held-landing:",
  "merge.landing-decision:",
  "economics/",
  "harness.telemetry:",
  "harness.telemetry.capture:",
  "harness.telemetry.step:",
  "harness.telemetry.baseline:",
  "harness-telemetry-capture:",
] as const;

/** Extract a canonical change-ref suffix (`:GH-487` or `/GH-487`). */
const refSuffixOf = (value: string): string | undefined => {
  const match = /[:/]([A-Za-z][A-Za-z0-9]*-[0-9]+)$/u.exec(value);
  if (match === null) return undefined;
  const candidate = match[1];
  return candidate !== undefined && isCanonicalChangeRef(candidate) ? candidate : undefined;
};

/**
 * Route one key (or key prefix) to the shard(s) a read must open. A key family
 * that carries its ref reads one change shard; a group family reads the group
 * store; a family whose ref lives in the payload (`blockers.`) reads every
 * change shard; anything else composes.
 */
export const routeReadPrefix = (prefix: string | undefined): ShardReadTarget => {
  if (prefix === undefined || prefix.length === 0) return { kind: "all" };
  if (prefix.startsWith("document:")) {
    const name = documentNameOfRecordKey(prefix);
    if (name !== undefined) {
      const family = resolveDocumentFamily(name);
      if (family.ok) {
        return family.family.family === "group"
          ? { kind: "group" }
          : { kind: "change", ref: family.family.changeRef };
      }
    }
    return { kind: "all" };
  }
  for (const family of CHANGE_KEY_PREFIXES) {
    if (prefix.startsWith(family)) {
      const ref = refSuffixOf(prefix);
      return ref === undefined ? { kind: "all" } : { kind: "change", ref };
    }
  }
  // The async intent's own prefix reads that change shard (GH-490 API-2); the
  // delivered external `outbox.` families keep the group store.
  if (prefix.startsWith(OUTBOX_ASYNC_KEY_PREFIX)) {
    const ref = asyncOutboxRefOfKey(prefix);
    return ref === undefined || !isCanonicalChangeRef(ref)
      ? { kind: "all" }
      : { kind: "change", ref };
  }
  for (const family of GROUP_KEY_PREFIXES) {
    if (prefix.startsWith(family)) return { kind: "group" };
  }
  return { kind: "all" };
};

/** Route one exact key (used by `read`'s key-set composition). */
export const routeReadKey = (key: string): ShardReadTarget => routeReadPrefix(key);

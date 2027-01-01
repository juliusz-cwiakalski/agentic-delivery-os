/**
 * The project group configuration validator (GH-309 F-1, F-2, DM-1, OQ-1).
 *
 * Pure and runtime-neutral: the declared document shape is narrowed once here,
 * the pinned OQ-1 rules are enforced exactly, and an unimplemented tracker
 * kind is never rejected — it stays valid configuration and classifies at read
 * time. No filesystem, yaml, clock, or environment access happens in this
 * tier; the adapter seam parses the document bytes and supplies the unknown
 * value. Absent and empty configurations are the valid empty listing.
 */
import {
  PRODUCTS_LOCAL_CONFIG_SCHEMA,
  PROJECT_GROUPS_CONFIG_SCHEMA,
  type ProjectConfigInvalidReason,
  type ProjectDegradedMember,
  type ProjectGroupMemberDeclaration,
  type ProjectGroupMemberSelected,
  type ProjectGroupsConfig,
  type ProjectGroupValidated,
  type ProjectMemberHealth,
  type ProjectMemberOutcome,
} from "../contracts/projects.js";
import type { LegacyIntegrationCoordinates } from "../contracts/tracker-identity.js";
import {
  detectProductIntegrationLegacyAmbiguity,
  validateProductIntegrations,
} from "./tracker-identity.js";

/** One declared-member selector shape: exactly one of the two keys carries a non-empty string. */
type MemberSelectorShape =
  | { readonly kind: "root"; readonly value: string }
  | { readonly kind: "cloneKey"; readonly value: string }
  | { readonly kind: "both" }
  | { readonly kind: "neither" };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const nonEmptyString = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;

const schemaFailure = (
  detail: string,
): { readonly ok: false; readonly reason: ProjectConfigInvalidReason } => ({
  ok: false,
  reason: { case: "schema", detail },
});

/** Narrow one declared member's selector without interpreting the values. */
const selectorShapeOf = (member: ProjectGroupMemberDeclaration): MemberSelectorShape => {
  const hasRoot = nonEmptyString(member.root);
  const hasCloneKey = nonEmptyString(member.cloneKey);
  if (hasRoot && hasCloneKey) return { kind: "both" };
  if (hasRoot) return { kind: "root", value: member.root ?? "" };
  if (hasCloneKey) return { kind: "cloneKey", value: member.cloneKey ?? "" };
  return { kind: "neither" };
};

/**
 * The member locator's one internal spelling (GH-408 F-5): the live `cloneKey`
 * and the legacy `repoKey` map to the same selector at this single boundary. A
 * member that carries both spellings is refused, never resolved by precedence.
 */
const locatorShapeOf = (
  member: Record<string, unknown>,
):
  | { readonly ok: true; readonly member: ProjectGroupMemberDeclaration }
  | { readonly ok: false } => {
  const memberClone = member.cloneKey;
  const memberLegacy = member.repoKey;
  if (memberClone !== undefined && memberLegacy !== undefined) return { ok: false };
  const cloneKey = nonEmptyString(memberClone)
    ? memberClone
    : nonEmptyString(memberLegacy)
      ? memberLegacy
      : undefined;
  return {
    ok: true,
    member: {
      ...(typeof member.root === "string" ? { root: member.root } : {}),
      ...(cloneKey === undefined ? {} : { cloneKey }),
      trackerKind: typeof member.trackerKind === "string" ? member.trackerKind : "",
    },
  };
};

/** Trailing separators are insignificant when comparing root selectors (F-6). */
const normalizeSelectorRoot = (root: string): string => root.replace(/[\\/]+$/u, "");

/**
 * The selector key one validated member resolves under, for the duplicate probe.
 * Root selectors normalize trailing separators exactly as member resolution
 * does, so `/x` and `/x/` are recognized as the same checkout (GH-309 F-6).
 */
const selectorKeyOf = (member: ProjectGroupMemberSelected): string =>
  member.kind === "root"
    ? `root:${normalizeSelectorRoot(member.root)}`
    : `cloneKey:${member.cloneKey}`;

/**
 * Validate one declared group's members against the pinned OQ-1 rules: at
 * least one member, exactly one selector per member, a declared tracker kind,
 * and no selector resolving twice inside the group. An unimplemented tracker
 * kind is valid here (NG-5).
 */
const validateMembers = (
  productKey: string,
  members: readonly unknown[],
):
  | { readonly ok: true; readonly members: readonly ProjectGroupMemberSelected[] }
  | { readonly ok: false; readonly reason: ProjectConfigInvalidReason } => {
  if (members.length === 0) {
    return { ok: false, reason: { case: "empty-members", productKey } };
  }
  const selected: ProjectGroupMemberSelected[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < members.length; index += 1) {
    const value = members[index];
    if (!isRecord(value)) {
      return schemaFailure(`group ${productKey} member ${index} is not a mapping`);
    }
    const locator = locatorShapeOf(value);
    if (!locator.ok) {
      return { ok: false, reason: { case: "member-both-locators", productKey, index } };
    }
    const member = locator.member;
    const shape = selectorShapeOf(member);
    if (shape.kind === "both") {
      return { ok: false, reason: { case: "member-both-selectors", productKey, index } };
    }
    if (shape.kind === "neither") {
      return { ok: false, reason: { case: "member-no-selector", productKey, index } };
    }
    if (!nonEmptyString(member.trackerKind)) {
      return schemaFailure(`group ${productKey} member ${index} has no declared trackerKind`);
    }
    const candidate: ProjectGroupMemberSelected =
      shape.kind === "root"
        ? { kind: "root", root: shape.value, trackerKind: member.trackerKind }
        : { kind: "cloneKey", cloneKey: shape.value, trackerKind: member.trackerKind };
    const key = selectorKeyOf(candidate);
    if (seen.has(key)) {
      return { ok: false, reason: { case: "member-duplicate-selector", productKey, index } };
    }
    seen.add(key);
    selected.push(candidate);
  }
  return { ok: true, members: selected };
};

/** Validate one declared group: non-empty key, declared name, validated members. */
const validateGroup = (
  productKey: string,
  declaration: Record<string, unknown>,
  legacyIntegrations: LegacyIntegrationCoordinates | undefined,
):
  | { readonly ok: true; readonly group: ProjectGroupValidated }
  | { readonly ok: false; readonly reason: ProjectConfigInvalidReason } => {
  if (!nonEmptyString(declaration.name)) {
    return schemaFailure(`group ${productKey} has no declared name`);
  }
  const members = declaration.members;
  if (!Array.isArray(members)) {
    return schemaFailure(`group ${productKey} has no declared members list`);
  }
  const validated = validateMembers(productKey, members);
  if (!validated.ok) return validated;
  const declaredWorkspaceRoot = declaration.workspaceRoot;
  // A withheld optional field is valid; a present-but-malformed declared field
  // is a schema failure, never silently dropped (GH-309 F-5, NFR-5).
  let workspaceRoot: string | undefined;
  if (declaredWorkspaceRoot !== undefined) {
    if (!nonEmptyString(declaredWorkspaceRoot)) {
      return schemaFailure(`group ${productKey} workspaceRoot is not a non-empty string`);
    }
    workspaceRoot = declaredWorkspaceRoot;
  }
  let integrations: ProjectGroupValidated["integrations"];
  if (declaration.integrations !== undefined) {
    const validatedIntegrations = validateProductIntegrations(declaration.integrations);
    if (!validatedIntegrations.ok) {
      return schemaFailure(`${validatedIntegrations.field}: ${validatedIntegrations.message}`);
    }
    if (legacyIntegrations !== undefined) {
      const ambiguity = detectProductIntegrationLegacyAmbiguity(
        validatedIntegrations.value,
        legacyIntegrations,
      );
      if (!ambiguity.ok) {
        return schemaFailure(
          `group ${productKey} ${ambiguity.field}: ${ambiguity.code} ${ambiguity.message}`,
        );
      }
    }
    integrations = validatedIntegrations.value;
  }
  return {
    ok: true,
    group: {
      productKey,
      name: declaration.name,
      ...(workspaceRoot === undefined ? {} : { workspaceRoot }),
      members: validated.members,
      ...(integrations === undefined ? {} : { integrations }),
    },
  };
};

/**
 * Validate the parsed configuration document value (the unknown result of the
 * yaml seam). A document that is not an object, whose declared fields break
 * the schema, or whose content breaks a pinned rule classifies as
 * config-invalid; an absent document and an empty `groups[]` are the valid
 * empty listing. Unknown extra fields are ignored — only the declared fields
 * are consumed, and no invented field is required or honored.
 *
 * The legacy coordinates are an explicit input: the repository-committed
 * config.yaml `integrations.<kind>` branch, validated by the caller, never a
 * top-level field of this document. A differing duplicate coordinate or role
 * between a declared product's integrations and that branch is refused typed
 * ambiguity; without the input the document validates on its own.
 */
export const validateProjectGroupsDocument = (
  document: unknown,
  legacyIntegrations?: LegacyIntegrationCoordinates,
):
  | {
      readonly ok: true;
      readonly config: ProjectGroupsConfig;
    }
  | { readonly ok: false; readonly reason: ProjectConfigInvalidReason } => {
  if (document === undefined || document === null) {
    return { ok: true, config: { state: "empty" } };
  }
  if (!isRecord(document)) {
    return schemaFailure("the configuration document is not a mapping");
  }
  const schema = document.schema;
  if (
    schema !== undefined &&
    schema !== PROJECT_GROUPS_CONFIG_SCHEMA &&
    schema !== PRODUCTS_LOCAL_CONFIG_SCHEMA
  ) {
    return schemaFailure("the configuration document names a different schema");
  }
  const liveProducts = document.products;
  const legacyGroups = document.groups;
  if (liveProducts !== undefined && legacyGroups !== undefined) {
    return schemaFailure("the configuration document declares both products and groups");
  }
  const products = document.products ?? document.groups;
  if (products === undefined) {
    return { ok: true, config: { state: "empty" } };
  }
  if (!Array.isArray(products)) {
    return schemaFailure("the configuration products value is not a list");
  }
  const seen = new Set<string>();
  const validatedGroups: ProjectGroupValidated[] = [];
  for (const entry of products) {
    if (!isRecord(entry)) {
      return schemaFailure("a declared product is not a mapping");
    }
    const liveKey = entry.productKey;
    const legacyKey = entry.groupKey;
    if (liveKey !== undefined && legacyKey !== undefined) {
      return schemaFailure("a declared product carries both productKey and groupKey");
    }
    const declaredKey = nonEmptyString(liveKey)
      ? liveKey
      : nonEmptyString(legacyKey)
        ? legacyKey
        : undefined;
    if (declaredKey === undefined) {
      return schemaFailure("a declared product has no non-empty productKey");
    }
    const productKey = declaredKey;
    if (seen.has(productKey)) {
      return { ok: false, reason: { case: "duplicate-productKey", productKey } };
    }
    seen.add(productKey);
    const validated = validateGroup(productKey, entry, legacyIntegrations);
    if (!validated.ok) return validated;
    validatedGroups.push(validated.group);
  }
  return validatedGroups.length === 0
    ? { ok: true, config: { state: "empty" } }
    : { ok: true, config: { state: "loaded", groups: validatedGroups } };
};

/** Whether the validated configuration declares the requested group key. */
export const projectGroupDeclared = (config: ProjectGroupsConfig, productKey: string): boolean =>
  config.state === "loaded" && config.groups.some((group) => group.productKey === productKey);

/**
 * Enumerate the validated groups in declared order (GH-309 F-4, NFR-3). With no
 * requested key every configured group is returned; with a key exactly the one
 * declared group is returned. An absent or empty configuration enumerates zero
 * groups, which is the valid opt-in empty listing, never a silent-empty group.
 */
export const selectProjectGroups = (
  config: ProjectGroupsConfig,
  productKey?: string,
): readonly ProjectGroupValidated[] => {
  if (config.state === "empty") return [];
  if (productKey === undefined) return config.groups;
  const group = config.groups.find((candidate) => candidate.productKey === productKey);
  return group === undefined ? [] : [group];
};

/**
 * The declared member selectors one group carries, in declared order (GH-309
 * F-3, NFR-4). The workspace scan consumes exactly these facts, so a scan can
 * never widen membership beyond what the configuration declares.
 */
export const projectGroupMemberSelectors = (
  group: ProjectGroupValidated,
): {
  readonly roots: readonly string[];
  readonly cloneKeys: readonly string[];
} => ({
  roots: group.members.flatMap((member) => (member.kind === "root" ? [member.root] : [])),
  cloneKeys: group.members.flatMap((member) =>
    member.kind === "cloneKey" ? [member.cloneKey] : [],
  ),
});

/**
 * The aggregation outcome a member's health records (GH-309 OQ-3, DM-5).
 *
 * The three non-`observed` outcomes map to same-named health values; an
 * `observed` health — `healthy` or `degraded` — resolves to the one `observed`
 * outcome. Every health therefore resolves to exactly one closed outcome, and
 * the mapping is defined once for every group-scoped read.
 */
export const projectMemberOutcomeOfHealth = (health: ProjectMemberHealth): ProjectMemberOutcome =>
  health === "healthy" || health === "degraded" ? "observed" : health;

/**
 * The aggregation keys every group-scoped read carries (GH-309 F-5, DM-2).
 *
 * Defined once and applied to the group surface and the scoped queue/status
 * reads: one `state-unavailable` member degrades the result, never fails it —
 * `partial` is true and `degradedMembers[]` names the degraded member by its
 * `cloneKey` and outcome, while every readable member is still returned. A
 * `not-yet-supported` member contributes no records and never degrades the
 * read; an `unregistered` member stays classified in `members[]` and likewise
 * never fails the read. The keys are omitted entirely when no member degraded,
 * so a clean read adds nothing to `data`.
 */
export const aggregateProjectMemberOutcomes = (
  members: readonly {
    readonly repoKey: string;
    readonly outcome: ProjectMemberOutcome;
  }[],
): {
  readonly partial?: boolean;
  readonly degradedMembers?: readonly ProjectDegradedMember[];
} => {
  const degraded = members.filter((member) => member.outcome === "state-unavailable");
  if (degraded.length === 0) return {};
  return {
    partial: true,
    degradedMembers: degraded.map((member) => ({
      repoKey: member.repoKey,
      outcome: member.outcome,
    })),
  };
};

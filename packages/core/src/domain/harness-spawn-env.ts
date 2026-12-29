/**
 * Deny-by-default spawn-environment construction (GH-233 F-5, DEC-2, NFR-5,
 * NFR-9).
 *
 * The child environment is exactly the declared set. Variable entries take the
 * value supplied by the injected parent-environment record; credential entries
 * resolve through the credential port at construction (spawn) time. An absent
 * declared variable or an unresolvable reference is a classified failure naming
 * the item, with zero partial environment. The module reads no ambient
 * environment and accepts no value from an undeclared key.
 */
import type {
  CredentialFailureProjection,
  CredentialPort,
  CredentialReference,
  CredentialSourceKey,
  HarnessEnvironmentCredential,
  HarnessExecutionEnvironmentDescriptor,
  HarnessFailure,
  HarnessResult,
  ProviderCredentialDeclaration,
} from "#contracts";

const failure = (error: HarnessFailure): HarnessResult<never> => ({ ok: false, error });

/**
 * The forwarded projection's inline note (DEC-14): the closed identity tokens
 * and the fixed remedy text ride the rendered summary — the only channel this
 * site's closed harness contract exposes — never raw child output.
 */
const projectionNote = (projection?: CredentialFailureProjection): string =>
  projection === undefined
    ? ""
    : ` (source ${projection.source ?? "-"}, reason ${projection.reason ?? "-"}${
        projection.remedy === undefined ? "" : `; ${projection.remedy}`
      })`;

/** The projection a credential resolution failure carries, if any. */
const projectionOf = (
  resolved: Extract<ReturnType<CredentialPort["resolve"]>, { ok: false }>,
): CredentialFailureProjection | undefined =>
  resolved.source === undefined && resolved.reason === undefined && resolved.remedy === undefined
    ? undefined
    : {
        ...(resolved.source === undefined ? {} : { source: resolved.source }),
        ...(resolved.reason === undefined ? {} : { reason: resolved.reason }),
        ...(resolved.remedy === undefined ? {} : { remedy: resolved.remedy }),
      };

const credentialFailure = (
  reference: string,
  variable: string,
  projection?: CredentialFailureProjection,
): HarnessResult<never> =>
  failure({
    kind: "config",
    code: "config.credential.missing",
    cause: "config.credential.missing",
    reference,
    field: variable,
    summary: `declared credential reference ${reference} did not resolve for ${variable}${projectionNote(projection)}`,
  });

/**
 * The environment variable name a declared credential source key names, or
 * undefined for source-key styles that produce no spawn-environment entry.
 */
const credentialEnvironmentName = (
  sourceKey: CredentialSourceKey,
  environmentPrefix: string,
): string | undefined => {
  if (sourceKey.style === "literal") return sourceKey.name;
  if (sourceKey.style === "environment-prefixed") return `${environmentPrefix}${sourceKey.suffix}`;
  return undefined;
};

/**
 * Derive the declared credential entries for the harness spawn environment from
 * the provider credential declarations.
 *
 * Entries preserve declaration order, carry the declaration name as the
 * reference name and the declared source key, use the environment variable name
 * the source key names (the literal name or the brand environment prefix plus
 * the declared suffix), skip command and harness-store source-key styles,
 * dedupe variable names against the existing declared names, and include only
 * declarations the injected resolvable predicate accepts. No ambient read and no
 * resolution occurs here; the builder resolves the returned entries at spawn.
 */
export const providerCredentialEnvironmentEntries = (
  declarations: Readonly<Record<string, ProviderCredentialDeclaration>>,
  environmentPrefix: string,
  existingNames: readonly string[],
  resolvable: (reference: CredentialReference) => boolean,
): readonly HarnessEnvironmentCredential[] => {
  const taken = new Set(existingNames);
  const entries: HarnessEnvironmentCredential[] = [];
  for (const [referenceName, declaration] of Object.entries(declarations)) {
    const name = credentialEnvironmentName(declaration.sourceKey, environmentPrefix);
    if (name === undefined || taken.has(name)) continue;
    const reference: CredentialReference = { referenceName, sourceKey: declaration.sourceKey };
    if (!resolvable(reference)) continue;
    taken.add(name);
    entries.push({ kind: "credential", name, reference });
  }
  return entries;
};

/**
 * Build the spawn environment from the descriptor alone.
 *
 * Every returned key is declared; every undeclared parent key is absent. The
 * credential port is consulted once per declared credential entry, at build
 * (spawn) time, and its material enters only the returned record.
 */
export const buildHarnessSpawnEnvironment = (input: {
  readonly descriptor: HarnessExecutionEnvironmentDescriptor;
  readonly parentEnvironment: Readonly<Record<string, string | undefined>>;
  readonly credentials: CredentialPort;
  /** Validated data records (GH-234): declared values take precedence. */
  readonly record?: Readonly<Record<string, string>>;
}): HarnessResult<Readonly<Record<string, string>>> => {
  const environment: Record<string, string> = {};
  for (const entry of input.descriptor.environment) {
    if (entry.kind === "variable") {
      if (entry.valueFrom === "record") {
        // Record-only (GH-422 DM-6, DEC-4): the validated record is the only
        // source. The parent environment is never read, probed or consulted for
        // precedence for this name, and absence fails the spawn closed.
        const value = input.record?.[entry.name];
        if (value === undefined) {
          return failure({
            kind: "harness",
            code: "harness.spawn.variable-missing",
            field: entry.name,
            summary: `declared record-only environment variable ${entry.name} is absent from the validated record`,
          });
        }
        environment[entry.name] = value;
        continue;
      }
      const value = input.record?.[entry.name] ?? input.parentEnvironment[entry.name];
      if (value === undefined) {
        if (entry.optional === true) continue;
        return failure({
          kind: "harness",
          code: "harness.spawn.variable-missing",
          field: entry.name,
          summary: `declared environment variable ${entry.name} is absent from the parent environment`,
        });
      }
      environment[entry.name] = value;
      continue;
    }
    const resolution = input.credentials.resolve(entry.reference);
    if (!resolution.ok) {
      return credentialFailure(entry.reference.referenceName, entry.name, projectionOf(resolution));
    }
    environment[entry.name] = resolution.material.value;
  }
  return { ok: true, value: Object.freeze({ ...environment }) };
};

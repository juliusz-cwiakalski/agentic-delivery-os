/**
 * The four compact stored-form rules of decision 43 (GH-435 Appendix H,
 * AC-F1-6..AC-F1-9, AC-G1-13).
 *
 * Pure functions only: `lint change` composes them in a later phase, and the
 * canonical emitter stores their result. Each rule has a paired refusal and a
 * clean control in the paired suite.
 */
import {
  CONTRACT_COMMAND_TIMEOUT_MS_MAX,
  CONTRACT_DEFAULT_ACCESS,
  CONTRACT_DEFAULT_EDIT,
  CONTRACT_PATH_LOCK_VALUES,
  type ContractCommandDefinition,
  type ContractCommandSlot,
  type ContractCommandSpec,
  type ContractDocument,
  type ContractFailure,
  type ContractPath,
  type ContractPathLock,
  type ContractWorkPhase,
  type ContractWorkStep,
} from "#contracts";

const invalid = (field: string, detail: string): ContractFailure => ({
  code: "change.schema.invalid",
  field,
  detail,
});

/** The effective access/edit a path entry carries; a bare path means write/modify (rule 1). */
export const effectivePath = (
  entry: ContractPath,
): {
  readonly path: string;
  readonly access: ContractPath["access"];
  readonly edit: ContractPath["edit"];
  readonly lock?: ContractPathLock;
  readonly lockReason?: string;
} => ({
  path: entry.path,
  access: entry.access ?? CONTRACT_DEFAULT_ACCESS,
  edit: entry.edit ?? CONTRACT_DEFAULT_EDIT,
  ...(entry.lock === undefined ? {} : { lock: entry.lock }),
  ...(entry.lockReason === undefined ? {} : { lockReason: entry.lockReason }),
});

/**
 * Rule 1's refusal: a path split across lines, or a redundant default written
 * out. The normalized entry cannot carry a redundant default, so this refuses
 * the split form (a newline in the path) and is the pure seam the lint calls.
 */
export const checkPathEntry = (entry: ContractPath, field: string): ContractFailure | undefined => {
  if (entry.path.includes("\n")) {
    return invalid(field, "a path is written on one line");
  }
  return undefined;
};

/** Rule 1: resolve a raw path record into its effective value, or refuse a redundant default. */
export const resolvePathRecord = (
  record: {
    readonly path: string;
    readonly access?: string;
    readonly edit?: string;
    readonly lock?: string;
    readonly lockReason?: string;
  },
  field: string,
):
  | { readonly ok: true; readonly entry: ContractPath }
  | { readonly ok: false; readonly failure: ContractFailure } => {
  if (record.access !== undefined && record.access === CONTRACT_DEFAULT_ACCESS) {
    return {
      ok: false,
      failure: invalid(`${field}.access`, "a redundant default; a bare path already means write"),
    };
  }
  if (record.edit !== undefined && record.edit === CONTRACT_DEFAULT_EDIT) {
    return {
      ok: false,
      failure: invalid(`${field}.edit`, "a redundant default; a bare path already means modify"),
    };
  }
  let lock: ContractPathLock | undefined;
  if (record.lock !== undefined) {
    if (!(CONTRACT_PATH_LOCK_VALUES as readonly string[]).includes(record.lock)) {
      return {
        ok: false,
        failure: invalid(`${field}.lock`, "expected hard; a contract never declares soft"),
      };
    }
    lock = "hard";
  }
  if (lock !== undefined) {
    const reason = record.lockReason;
    if (
      typeof reason !== "string" ||
      reason.length === 0 ||
      reason.includes("\n") ||
      reason.includes("\r") ||
      reason.trim().length === 0
    ) {
      return {
        ok: false,
        failure: invalid(
          `${field}.lockReason`,
          "a lock escalation requires a non-empty single-line lockReason",
        ),
      };
    }
    return {
      ok: true,
      entry: {
        path: record.path,
        access: (record.access as ContractPath["access"] | undefined) ?? CONTRACT_DEFAULT_ACCESS,
        edit: (record.edit as ContractPath["edit"] | undefined) ?? CONTRACT_DEFAULT_EDIT,
        lock,
        lockReason: reason,
      },
    };
  }
  if (record.lockReason !== undefined) {
    return {
      ok: false,
      failure: invalid(`${field}.lockReason`, "lockReason requires lock: hard"),
    };
  }
  return {
    ok: true,
    entry: {
      path: record.path,
      access: (record.access as ContractPath["access"] | undefined) ?? CONTRACT_DEFAULT_ACCESS,
      edit: (record.edit as ContractPath["edit"] | undefined) ?? CONTRACT_DEFAULT_EDIT,
    },
  };
};

/** Rule 2: a step's effective path set is its own declaration, else its phase's (rule 2). */
export const effectiveStepPaths = (
  phase: ContractWorkPhase,
  step: ContractWorkStep,
): readonly ContractPath[] => step.paths ?? phase.paths;

/**
 * Rule 2's refusal: a step's own set must live inside its phase's set, and a
 * step with neither its own paths nor an inheritable phase path is refused
 * `change.coverage.missing`.
 */
export const checkStepPaths = (
  phase: ContractWorkPhase,
  step: ContractWorkStep,
  field: string,
): ContractFailure | undefined => {
  const effective = effectiveStepPaths(phase, step);
  if (effective.length === 0) {
    return {
      code: "change.coverage.missing",
      field,
      detail: "a step declares no path and inherits none from its phase",
    };
  }
  const inherited = new Set(phase.paths.map((entry) => entry.path));
  const outside = (step.paths ?? []).filter((entry) => !inherited.has(entry.path));
  if (outside.length > 0) {
    return invalid(
      `${field}.paths[0]`,
      `the step's own path ${outside[0]?.path ?? ""} is outside its phase`,
    );
  }
  return undefined;
};

/** The gate name a command spec names, when its argv is exactly a declared gate. */
export const gateNameOf = (
  spec: ContractCommandSpec,
  gateNames: readonly string[],
): string | undefined => {
  const joined = spec.argv.join(" ");
  return gateNames.find((name) => name === joined);
};

/**
 * A contract command definition's name: `cmd-<nn>`. Lowercase on purpose: a
 * command name is not a change-local identifier, so it never enters the
 * uppercase register space (AC-, PH-, VFACT-, ...) the identifier lint scans.
 */
const commandName = (sequence: number): string => `cmd-${String(sequence).padStart(2, "0")}`;

const specKey = (spec: ContractCommandSpec): string =>
  JSON.stringify([
    spec.argv,
    spec.cwd,
    spec.expect?.exit ?? null,
    spec.origin,
    spec.timeoutMs ?? null,
  ]);

/** The vector identity without the expectation, so a disagreeing duplicate is visible. */
const vectorKey = (spec: ContractCommandSpec): string =>
  JSON.stringify([spec.argv, spec.cwd, spec.origin]);

const exitOf = (spec: ContractCommandSpec): number | null => spec.expect?.exit ?? null;

const timeoutOf = (spec: ContractCommandSpec): number | null => spec.timeoutMs ?? null;

/** Rule 3's definition registry: existing definitions plus the names already in use. */
const createCommandRegistry = (existing: readonly ContractCommandDefinition[] = []) => {
  const definitions: ContractCommandDefinition[] = [];
  const byKey = new Map<string, string>();
  const byName = new Map<string, string>();
  const byVector = new Map<
    string,
    { readonly exit: number | null; readonly timeoutMs: number | null; readonly name: string }
  >();
  const failures: ContractFailure[] = [];
  let sequence = 1;
  for (const definition of existing) {
    definitions.push(definition);
    byKey.set(specKey(definition.spec), definition.name);
    byName.set(definition.name, specKey(definition.spec));
    byVector.set(vectorKey(definition.spec), {
      exit: exitOf(definition.spec),
      timeoutMs: timeoutOf(definition.spec),
      name: definition.name,
    });
  }

  /**
   * Define a command once; the same vector and expectation returns the same
   * name. F-18, rule 3: a second inline copy of one vector whose expectation
   * differs is refused on write, never stored as a second definition.
   */
  const define = (spec: ContractCommandSpec): string => {
    const vector = vectorKey(spec);
    const known = byVector.get(vector);
    if (known !== undefined) {
      const exitChanged = known.exit !== exitOf(spec);
      const timeoutChanged = known.timeoutMs !== timeoutOf(spec);
      if (exitChanged || timeoutChanged) {
        const parts: string[] = [];
        if (exitChanged) {
          parts.push(`exits ${String(known.exit)} and ${String(exitOf(spec))}`);
        }
        if (timeoutChanged) {
          parts.push(
            `timeoutMs ${String(known.timeoutMs ?? "default")} and ${String(timeoutOf(spec) ?? "default")}`,
          );
        }
        failures.push(
          invalid(
            "work.commands",
            `the command ${spec.argv.join(" ")} is declared inline twice with ${parts.join(" and ")}; timeoutMs must be a single positive integer in 1..${String(CONTRACT_COMMAND_TIMEOUT_MS_MAX)}`,
          ),
        );
      }
      return known.name;
    }
    const key = specKey(spec);
    const already = byKey.get(key);
    if (already !== undefined) return already;
    let name = commandName(sequence);
    while (byName.has(name)) {
      sequence += 1;
      name = commandName(sequence);
    }
    sequence += 1;
    definitions.push({ name, spec });
    byKey.set(key, name);
    byName.set(name, key);
    byVector.set(vector, { exit: exitOf(spec), timeoutMs: timeoutOf(spec), name });
    return name;
  };

  return { definitions, define, failures };
};

type CommandRegistry = ReturnType<typeof createCommandRegistry>;

/** Rule 3: rewrite every inline command as a gate citation or one contract definition. */
const compactSlots = (
  slots: readonly ContractCommandSlot[],
  registry: CommandRegistry,
  gateNames: readonly string[],
): readonly ContractCommandSlot[] =>
  slots.map((slot) => {
    if (slot.kind !== "spec") return slot;
    const gate = gateNameOf(slot.spec, gateNames);
    if (gate !== undefined) return { kind: "gate", name: gate };
    return { kind: "cite", name: registry.define(slot.spec) };
  });

const isOneLine = (value: string): boolean => !value.includes("\n");

/**
 * Rule 4's refusal: a fact or decision that cannot be expressed in two lines
 * because a declared one-line field carries a newline. Its prose belongs in a
 * declared note.
 */
export const checkTwoLineFields = (document: ContractDocument): readonly ContractFailure[] => {
  const failures: ContractFailure[] = [];
  for (const [index, fact] of document.facts.entries()) {
    if (!isOneLine(fact.statement)) {
      failures.push(
        invalid(`facts[${String(index)}].statement`, "a fact's prose belongs in a declared note"),
      );
    }
    if (!isOneLine(fact.check.observed)) {
      failures.push(invalid(`facts[${String(index)}].check.observed`, "a fact check is one line"));
    }
    const targets = Array.isArray(fact.check.target) ? fact.check.target : [fact.check.target];
    if (targets.some((target) => !isOneLine(target as string))) {
      failures.push(invalid(`facts[${String(index)}].check.target`, "a fact target is one line"));
    }
  }
  for (const [index, decision] of document.decisions.taken.entries()) {
    for (const [field, value] of [
      ["question", decision.question],
      ["choice", decision.choice],
      ["why", decision.why],
    ] as const) {
      if (!isOneLine(value)) {
        failures.push(
          invalid(
            `decisions.taken[${String(index)}].${field}`,
            "a decision's prose belongs in a declared note",
          ),
        );
      }
    }
    if (decision.consequences.some((line) => !isOneLine(line))) {
      failures.push(
        invalid(
          `decisions.taken[${String(index)}].consequences`,
          "a decision's consequence is one line",
        ),
      );
    }
  }
  return failures;
};

/** The compaction options: the repository gate names, injected, never a constant (NG-9). */
export type CompactOptions = {
  readonly gateNames: readonly string[];
};

/** The compaction result: the compact document, or the typed refusals. */
export type CompactResult =
  | { readonly ok: true; readonly document: ContractDocument }
  | { readonly ok: false; readonly failures: readonly ContractFailure[] };

/**
 * Rewrite a parsed document into the compact stored form: paths normalized
 * (rule 1), a step's inherited paths dropped (rule 2), every command defined
 * once (rule 3), every fact and decision shaped for two lines (rule 4).
 */
export const compactContract = (
  document: ContractDocument,
  options: CompactOptions,
): CompactResult => {
  const failures = checkTwoLineFields(document);
  if (failures.length > 0) return { ok: false, failures };

  const registry = createCommandRegistry(document.work.commands ?? []);

  const compactStep = (phase: ContractWorkPhase, step: ContractWorkStep): ContractWorkStep => {
    const inherited = step.paths === undefined || samePathSet(step.paths, phase.paths);
    const verify = compactSlots(step.verify, registry, options.gateNames);
    return {
      id: step.id,
      action: step.action,
      verify,
      ...(inherited || step.paths === undefined ? {} : { paths: step.paths }),
      ...(step.cites === undefined ? {} : { cites: step.cites }),
    };
  };

  const phases = document.work.phases.map((phase) => ({
    ...phase,
    verify: compactSlots(phase.verify, registry, options.gateNames),
    steps: phase.steps.map((step) => compactStep(phase, step)),
  }));

  const obligations = document.proofs.obligations.map((obligation) => {
    if (obligation.command === undefined) return obligation;
    const compacted = compactSlots([obligation.command], registry, options.gateNames)[0];
    if (compacted === undefined) return obligation;
    return { ...obligation, command: compacted };
  });

  // F-18, rule 3: a second inline copy of one vector with a differing
  // expectation is refused on write; the stored form never carries two
  // definitions of one command with different exits.
  if (registry.failures.length > 0) return { ok: false, failures: registry.failures };

  return {
    ok: true,
    document: {
      ...document,
      proofs: { ...document.proofs, obligations },
      work: {
        phases,
        ...(document.work.staticChecks === undefined
          ? {}
          : { staticChecks: document.work.staticChecks }),
        ...(registry.definitions.length === 0 ? {} : { commands: registry.definitions }),
        ...(document.work.impactAnswers === undefined
          ? {}
          : { impactAnswers: document.work.impactAnswers }),
      },
    },
  };
};

const samePathSet = (left: readonly ContractPath[], right: readonly ContractPath[]): boolean =>
  left.length === right.length &&
  left.every(
    (entry, index) =>
      entry.path === right[index]?.path &&
      entry.access === right[index]?.access &&
      entry.edit === right[index]?.edit &&
      entry.lock === right[index]?.lock &&
      entry.lockReason === right[index]?.lockReason,
  );

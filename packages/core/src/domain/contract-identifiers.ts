/**
 * Change-local identifier allocation (GH-435 F-3, DM-3, DM-7; DEC-6, DEC-7).
 *
 * Pure by construction. The prefix catalogue, its widths, its scope values and
 * its exemptions arrive as the injected register grammar value (DEC-17); this
 * module holds no catalog constant and imports nothing from `scripts/**`.
 */
import type { ChangeRegisterGrammar, ChangeRegisterGrammarRow, ContractFailure } from "#contracts";

/** The step segment separator a scoped step carries: `PH-01-S02` (AC-F3-4). */
export const CONTRACT_STEP_SEGMENT = "S" as const;

/** One creation request: a prefix, an optional declared scope, an optional alias. */
export type ContractIdentifierRequest = {
  readonly prefix: string;
  readonly scope?: string;
  readonly alias?: string;
};

/** One step request: the parent phase and the step's group number. */
export type ContractStepRequest = {
  readonly parent: string;
  readonly group: number;
};

/** One allocated identifier with the fields no code ever re-parses. */
export type ContractIdentifierAllocation = {
  readonly prefix: string;
  readonly id: string;
  readonly parent?: string;
  readonly group?: number;
};

/** The atomic allocation result: one mapping, returned only after the write validates. */
export type ContractIdentifierMapping = {
  readonly idempotencyKey: string;
  readonly allocations: readonly ContractIdentifierAllocation[];
  readonly aliases: Readonly<Record<string, string>>;
};

/** The allocation input: the injected grammar, the stored ids, the requests. */
export type ContractAllocationInput = {
  readonly grammar: ChangeRegisterGrammar;
  readonly existing: readonly string[];
  readonly creations: readonly ContractIdentifierRequest[];
  readonly steps?: readonly ContractStepRequest[];
  readonly updates?: readonly string[];
  readonly idempotencyKey?: string;
  readonly previous?: ReadonlyMap<string, ContractIdentifierMapping>;
};

/** The allocation result: the mapping, or typed refusals and no mapping at all. */
export type ContractAllocationResult =
  | { readonly ok: true; readonly mapping: ContractIdentifierMapping }
  | { readonly ok: false; readonly failures: readonly ContractFailure[] };

const invalid = (field: string, detail: string): ContractFailure => ({
  code: "change.schema.invalid",
  field,
  detail,
});

const unresolved = (field: string, detail: string): ContractFailure => ({
  code: "change.ref.unresolved",
  field,
  detail,
});

const rowOf = (
  grammar: ChangeRegisterGrammar,
  prefix: string,
): ChangeRegisterGrammarRow | undefined => grammar.rows.find((row) => row.prefix === prefix);

const scopeValuesOf = (row: ChangeRegisterGrammarRow): readonly string[] =>
  row.homes?.map((home) => home.scope) ?? [];

const widthOf = (row: ChangeRegisterGrammarRow): number =>
  row.allocationWidth ?? row.widths[0] ?? 0;

const numericSuffix = (id: string, prefix: string): number | undefined => {
  const expected = `${prefix}-`;
  if (!id.startsWith(expected)) return undefined;
  const digits = id.slice(expected.length);
  if (!/^[0-9]+$/u.test(digits)) return undefined;
  return Number.parseInt(digits, 10);
};

/** The next free number for a prefix over the stored ids and the batch so far. */
const nextFree = (stored: readonly number[], taken: Set<number>): number => {
  let next = stored.length === 0 ? 1 : Math.max(...stored) + 1;
  while (taken.has(next)) next += 1;
  return next;
};

/**
 * The phase identifier rule (GH-526 DEC-01): contract phases start at PH-01.
 *
 * A numeric zero phase id such as PH-00 is refused naming the PH-01 convention,
 * so a form or stored document never carries an ordinal that collides with the
 * first phase. A non-matching id is left to the register grammar.
 */
export const phaseIdentifierViolation = (id: string): string | undefined => {
  const trimmed = id.trim();
  const digits = /^PH-([0-9]+)$/u.exec(trimmed);
  if (digits === null) return undefined;
  const value = Number.parseInt(digits[1] as string, 10);
  if (value > 0) return undefined;
  return `${trimmed} is not a phase identifier: phase identifiers start at PH-01 (the PH-01 convention numbers the first phase PH-01)`;
};

/** Render an identifier at the width the register row declares. */
export const formatContractIdentifier = (prefix: string, value: number, width: number): string =>
  `${prefix}-${String(value).padStart(width, "0")}`;

/** Render a scoped step identifier at the register row's width: `PH-<nn>-S<nn>`. */
export const formatStepIdentifier = (parent: string, group: number, width: number): string =>
  `${parent}-${CONTRACT_STEP_SEGMENT}${String(group).padStart(width, "0")}`;

/** Read a step identifier's parent and group as fields, never by string surgery. */
export const parseStepIdentifier = (
  id: string,
): { readonly parent: string; readonly group: number } | undefined => {
  const match = /^(PH-[A-Z0-9]+)-S([0-9]+)$/u.exec(id);
  if (match === null) return undefined;
  const parent = match[1];
  const digits = match[2];
  if (parent === undefined || digits === undefined) return undefined;
  return { parent, group: Number.parseInt(digits, 10) };
};

/**
 * Allocate every change-local identifier in one atomic result.
 *
 * A creation carries no durable identifier; a failed validation returns no
 * mapping; an update names an existing identifier and is never renumbered; the
 * same idempotency key returns the same allocation.
 */
export const allocateIdentifiers = (input: ContractAllocationInput): ContractAllocationResult => {
  const failures: ContractFailure[] = [];
  const key = input.idempotencyKey ?? "";

  if (key !== "" && input.previous?.has(key) === true) {
    const replay = input.previous.get(key);
    if (replay !== undefined) return { ok: true, mapping: replay };
  }

  const storedByPrefix = new Map<string, number[]>();
  for (const id of input.existing) {
    for (const row of input.grammar.rows) {
      const value = numericSuffix(id, row.prefix);
      if (value === undefined) continue;
      const values = storedByPrefix.get(row.prefix) ?? [];
      if (!values.includes(value)) values.push(value);
      storedByPrefix.set(row.prefix, values);
    }
  }

  const takenByPrefix = new Map<string, Set<number>>();
  const allocations: ContractIdentifierAllocation[] = [];
  const aliases: Record<string, string> = {};
  const seenAliases = new Set<string>();

  for (const [index, request] of input.creations.entries()) {
    const field = `creations[${String(index)}]`;
    const row = rowOf(input.grammar, request.prefix);
    if (row === undefined) {
      failures.push(invalid(`${field}.prefix`, `the prefix ${request.prefix} is not registered`));
      continue;
    }
    if (request.scope !== undefined) {
      const declared = scopeValuesOf(row);
      if (!declared.includes(request.scope)) {
        failures.push(
          invalid(
            `${field}.scope`,
            `the scope ${request.scope} is not declared for ${request.prefix}`,
          ),
        );
        continue;
      }
    }
    if (request.alias !== undefined) {
      if (seenAliases.has(request.alias)) {
        failures.push(
          invalid(`${field}.alias`, "a temporary alias is declared twice in one write"),
        );
        continue;
      }
      seenAliases.add(request.alias);
    }
    if (row.allocatable === false) {
      failures.push(invalid(`${field}.prefix`, `the prefix ${request.prefix} is not allocatable`));
      continue;
    }
    const stored = storedByPrefix.get(request.prefix) ?? [];
    const taken = takenByPrefix.get(request.prefix) ?? new Set<number>();
    const value = nextFree(stored, taken);
    taken.add(value);
    takenByPrefix.set(request.prefix, taken);
    const id = formatContractIdentifier(request.prefix, value, widthOf(row));
    allocations.push({ prefix: request.prefix, id });
    if (request.alias !== undefined) aliases[request.alias] = id;
  }

  // N-5: an alias that is a substring of another alias is refused, so a
  // whole-reference substitution can never be ambiguous.
  const aliasNames = Object.keys(aliases);
  for (const [index, alias] of aliasNames.entries()) {
    const nested = aliasNames.find(
      (other, otherIndex) => otherIndex !== index && other.includes(alias),
    );
    if (nested === undefined) continue;
    failures.push(
      invalid(
        `creations[${String(index)}].alias`,
        `the alias ${alias} is a substring of the alias ${nested}`,
      ),
    );
  }

  for (const [index, step] of (input.steps ?? []).entries()) {
    const field = `steps[${String(index)}]`;
    const row = rowOf(input.grammar, "PH");
    if (row === undefined || row.allocatable === false || !row.scoped) {
      failures.push(invalid(`${field}.parent`, "the PH prefix is not a scoped allocatable row"));
      continue;
    }
    const parentExists =
      input.existing.includes(step.parent) ||
      allocations.some((allocation) => allocation.id === step.parent);
    if (!parentExists) {
      failures.push(unresolved(`${field}.parent`, `the parent ${step.parent} does not exist`));
      continue;
    }
    const id = formatStepIdentifier(step.parent, step.group, widthOf(row));
    if (input.existing.includes(id)) {
      failures.push(invalid(`${field}.group`, `the step ${id} is already stored`));
      continue;
    }
    allocations.push({ prefix: "PH", id, parent: step.parent, group: step.group });
  }

  for (const id of input.updates ?? []) {
    if (!input.existing.includes(id)) {
      failures.push(
        unresolved(
          "updates",
          `the identifier ${id} is unknown or stale; existing identifiers: ${input.existing.join(", ")}`,
        ),
      );
    }
  }

  if (failures.length > 0) return { ok: false, failures };
  return {
    ok: true,
    mapping: { idempotencyKey: key, allocations, aliases },
  };
};

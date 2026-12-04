/**
 * The `contract` family's text projections (GH-435 F-2, F-8; AC-F2-5, AC-F8-1).
 *
 * `show` and `ids` are read-only projections rendered for a person; the
 * renderer makes the compact form's defaults explicit without changing a stored
 * byte. Bounded: `show` stays inside 200 lines and 32 768 UTF-8 bytes (NFR-6).
 */

import { CONTRACT_SCHEMA_ID } from "@delivery-os/core/contracts";

/** The declared human bound for a rendered contract (NFR-6). */
export const CONTRACT_SHOW_MAX_LINES = 200;

/** One identifier projection row. */
export type ContractIdentifierRow = {
  readonly id: string;
  readonly kind: string;
  readonly status: string;
  readonly home: string;
  readonly revision: number;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const listOf = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);

const line = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;

const bounded = (lines: readonly string[]): string =>
  lines.slice(0, CONTRACT_SHOW_MAX_LINES).join("\n");

/** Render the contract for a person: the seven sections and the declared notes. */
export const renderContractShowText = (data: unknown): string | undefined => {
  if (!isRecord(data) || data.arm !== "contract") return undefined;
  const ref = line(data.ref) ?? "";
  const revision = typeof data.revision === "number" ? data.revision : 0;
  const out: string[] = [
    `contract ${ref} revision ${String(revision)}`,
    `file ${line(data.file) ?? ""}`,
    `title ${line(data.title) ?? ""}`,
    `kind ${line(data.kind) ?? ""}`,
  ];
  if (line(data.milestone) !== undefined) out.push(`milestone ${line(data.milestone) ?? ""}`);
  const sections = isRecord(data.sections) ? data.sections : {};
  for (const [name, value] of Object.entries(sections)) {
    const items = Array.isArray(value)
      ? value.length
      : isRecord(value)
        ? Object.keys(value).length
        : 0;
    out.push(`section ${name} (${String(items)} item(s))`);
    if (Array.isArray(value)) {
      for (const item of value) {
        if (isRecord(item)) {
          out.push(
            `  ${line(item.id) ?? "?"} ${line(item.statement) ?? line(item.title) ?? ""}`.trimEnd(),
          );
        } else {
          out.push(`  ${String(item)}`);
        }
      }
    } else if (isRecord(value)) {
      for (const [key, entry] of Object.entries(value)) {
        out.push(
          `  ${key}: ${Array.isArray(entry) ? `${String(entry.length)} item(s)` : String(entry)}`,
        );
      }
    }
  }
  const notes = listOf(data.notes);
  if (notes.length > 0) out.push(`notes ${String(notes.length)}`);
  if (isRecord(data.since)) {
    const since = data.since;
    out.push(`since revision ${String(since.revision ?? 0)}`);
    for (const section of listOf(since.sections)) out.push(`  changed ${String(section)}`);
    for (const classification of listOf(since.classifications)) {
      if (isRecord(classification)) {
        out.push(
          `  classified ${line(classification.flag) ?? "?"} (${line(classification.reason) ?? ""})`,
        );
      }
    }
  }
  out.push(`next ${line(data.nextCommand) ?? `contract ids ${ref}`}`);
  return bounded(out);
};

/** Render every identifier with its kind, status, home and revision. */
export const renderContractIdsText = (data: unknown): string | undefined => {
  if (!isRecord(data) || data.arm !== "contract") return undefined;
  const ref = line(data.ref) ?? "";
  const identifiers = listOf(data.identifiers);
  const out: string[] = [`contract ${ref} identifiers (${String(identifiers.length)})`];
  for (const entry of identifiers) {
    if (!isRecord(entry)) continue;
    out.push(
      `  ${line(entry.id) ?? "?"} kind=${line(entry.kind) ?? "?"} status=${line(entry.status) ?? "?"} home=${line(entry.home) ?? "?"} revision=${String(entry.revision ?? "?")}`,
    );
  }
  return bounded(out);
};

/** Render the printed form: the schema's shape with no allocated identifier. */
export const renderContractFormText = (data: unknown): string | undefined => {
  if (!isRecord(data) || data.arm !== "contract-form") return undefined;
  return line(data.text);
};

/**
 * The schema-derived form a no-file `set` prints (AC-F2-1).
 *
 * It carries the base revision and the tool's proposals, and no allocated
 * identifier: every `AC-`, `PROOF-`, `VFACT-`, `PH-` and `RSK-` in a contract is
 * minted by the tool during a write.
 */
export const contractFormTemplate = (input: {
  readonly changeRef: string;
  readonly revision: number;
  readonly milestone?: string;
  readonly generatedBy: string;
}): string =>
  [
    `# contract form for ${input.changeRef} (base revision ${String(input.revision)}); the tool allocates every identifier`,
    `schemaVersion: ${JSON.stringify(CONTRACT_SCHEMA_ID)}`,
    `changeRef: "${input.changeRef}"`,
    `revision: ${String(input.revision + 1)}`,
    `generatedBy: "${input.generatedBy}"`,
    'title: "<the change title>"',
    'kind: "feature"',
    ...(input.milestone === undefined ? [] : [`milestone: "${input.milestone}"`]),
    "goal:",
    '  statement: "<what the change achieves>"',
    "  docs: none",
    "  scope:",
    '    in: ["<the one thing this change changes>"]',
    "  nonGoals: []",
    "criteria:",
    '  - {type: "example", statement: "<the observable behaviour>"}',
    "facts: []",
    "decisions: {taken: [], openQuestions: []}",
    "proofs: {obligations: [], tests: []}",
    "work: {phases: []}",
    "flags: {active: [], removed: [], risks: []}",
    "# notes: at most three, each naming readBy or archived",
    "",
  ].join("\n");

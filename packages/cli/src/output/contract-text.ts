/**
 * The `contract` family's text projections (GH-435 F-2, F-8; AC-F2-5, AC-F8-1,
 * AC-F8-3).
 *
 * `show` and `ids` are read-only projections rendered for a person; the same
 * render is the pull-request review surface, because the stored contract is
 * `-diff` and `linguist-generated` and therefore collapsed in a diff. The
 * renderer makes the compact form's defaults explicit — a path's effective
 * access and edit, a step's inherited phase paths, a cited command's definition
 * once — without changing a stored byte. Bounded: `show` stays inside 200 lines
 * and 32 768 UTF-8 bytes, and a truncated render says what it left out (NFR-6).
 */

import { CONTRACT_SCHEMA_ID } from "@delivery-os/core/contracts";

/** The declared human bound for a rendered contract (NFR-6). */
export const CONTRACT_SHOW_MAX_LINES = 200;

/** The declared human byte bound for a rendered contract (NFR-6). */
const CONTRACT_SHOW_MAX_BYTES = 32_768;

/** The declared machine byte bound for the `show` data object (NFR-6, F-24). */
export const CONTRACT_SHOW_MACHINE_MAX_BYTES = 65_536;

/** The seven sections in their declared order (DM-1, DM-2). */
const CONTRACT_SECTION_ORDER = [
  "goal",
  "criteria",
  "facts",
  "decisions",
  "proofs",
  "work",
  "flags",
] as const;

/** A path's effective access when the stored form leaves it bare (compact rule 1). */
const DEFAULT_ACCESS = "write";

/** A path's effective edit when the stored form leaves it bare (compact rule 1). */
const DEFAULT_EDIT = "modify";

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

const textOf = (value: unknown): string => line(value) ?? "";

const numberText = (value: unknown): string => (typeof value === "number" ? String(value) : "?");

const quoted = (value: unknown): string => JSON.stringify(line(value) ?? "");

const booleanText = (value: unknown): string => (value === true ? "yes" : "no");

/**
 * Bound a rendered report: at most 200 lines and 32 768 bytes, and when either
 * bound cuts it, one counted line says how much was left out.
 */
const bounded = (lines: readonly string[]): string => {
  const all = [...lines];
  let kept = all.length > CONTRACT_SHOW_MAX_LINES ? all.slice(0, CONTRACT_SHOW_MAX_LINES - 1) : all;
  let dropped = all.length - kept.length;
  const tail = (): readonly string[] =>
    dropped === 0
      ? []
      : [`truncated=true totalLines=${String(all.length)} (the stored contract is unchanged)`];
  while (
    kept.length > 0 &&
    new TextEncoder().encode([...kept, ...tail()].join("\n")).length > CONTRACT_SHOW_MAX_BYTES
  ) {
    kept = kept.slice(0, -1);
    dropped += 1;
  }
  return [...kept, ...tail()].join("\n");
};

/** A path with its effective access and edit made explicit (AC-F8-3). */
const pathText = (entry: unknown): string | undefined => {
  if (!isRecord(entry)) return undefined;
  const path = line(entry.path);
  if (path === undefined) return undefined;
  return `${path} access: ${line(entry.access) ?? DEFAULT_ACCESS} edit: ${line(entry.edit) ?? DEFAULT_EDIT}`;
};

const pathsText = (entries: readonly unknown[]): string =>
  entries
    .map(pathText)
    .filter((entry): entry is string => entry !== undefined)
    .join(", ");

/** One command slot: an inline definition, a citation by name, or a gate. */
const commandSlotText = (slot: unknown): string => {
  if (!isRecord(slot)) return "absent";
  if (slot.kind === "gate") return `gate ${textOf(slot.name)}`;
  if (slot.kind === "cite") return `cite ${textOf(slot.name)}`;
  const spec = isRecord(slot.spec) ? slot.spec : {};
  const argv = listOf(spec.argv).map((entry) => textOf(entry));
  return `argv=[${argv.join(", ")}] cwd=${textOf(spec.cwd)} origin=${textOf(spec.origin)}`;
};

const goalLines = (goal: unknown): readonly string[] => {
  if (!isRecord(goal)) return [];
  const out: string[] = [`statement: ${textOf(goal.statement)}`];
  const docs = goal.docs;
  out.push(`docs: ${Array.isArray(docs) ? docs.map((entry) => textOf(entry)).join(", ") : "none"}`);
  const scope = isRecord(goal.scope) ? goal.scope : {};
  const inside = listOf(scope.in).map((entry) => textOf(entry));
  if (inside.length > 0) out.push(`in: ${inside.join(", ")}`);
  for (const entry of listOf(scope.interfaces)) {
    if (!isRecord(entry)) continue;
    out.push(
      `interface ${textOf(entry.id)} ${textOf(entry.surface)} ${textOf(entry.impact)} ${textOf(entry.contract)}`,
    );
  }
  for (const entry of listOf(goal.nonGoals)) {
    if (!isRecord(entry)) continue;
    out.push(`non-goal ${textOf(entry.id)} ${textOf(entry.statement)}`);
  }
  return out;
};

const criteriaLines = (criteria: unknown): readonly string[] =>
  listOf(criteria).flatMap((entry) => {
    if (!isRecord(entry)) return [];
    const out = [`${textOf(entry.id)} [${textOf(entry.type)}] ${textOf(entry.statement)}`];
    for (const vector of listOf(entry.vectors)) {
      if (!isRecord(vector)) continue;
      out.push(`  ${textOf(vector.input)} -> ${textOf(vector.expected)}`);
    }
    return out;
  });

const factsLines = (facts: unknown): readonly string[] =>
  listOf(facts).flatMap((entry) => {
    if (!isRecord(entry)) return [];
    const check = isRecord(entry.check) ? entry.check : {};
    const target = Array.isArray(check.target)
      ? check.target.map((item) => textOf(item)).join(", ")
      : textOf(check.target);
    return [
      `${textOf(entry.id)} ${textOf(entry.statement)} — check ${textOf(check.kind)} ${target} observed ${quoted(check.observed)}`,
    ];
  });

const decisionsLines = (decisions: unknown): readonly string[] => {
  if (!isRecord(decisions)) return [];
  return [
    ...listOf(decisions.taken).flatMap((entry) => {
      if (!isRecord(entry)) return [];
      return [
        `${textOf(entry.id)} ${textOf(entry.question)} -> ${textOf(entry.choice)} [${textOf(entry.status)}]${line(entry.record) === undefined ? "" : ` record ${textOf(entry.record)}`}`,
      ];
    }),
    ...listOf(decisions.openQuestions).flatMap((entry) => {
      if (!isRecord(entry)) return [];
      const answer = line(entry.answer);
      return [
        `${textOf(entry.id)} ${textOf(entry.question)} (default: ${textOf(entry.default)}${answer === undefined ? "" : `; answered: ${answer}`})`,
      ];
    }),
  ];
};

const proofsLines = (proofs: unknown): readonly string[] => {
  if (!isRecord(proofs)) return [];
  return [
    ...listOf(proofs.obligations).flatMap((entry) => {
      if (!isRecord(entry)) return [];
      return [
        `${textOf(entry.id)} ${textOf(entry.criterion)} establishes ${quoted(entry.establishes)} observable ${quoted(entry.observable)} predicate ${quoted(entry.predicate)} method ${textOf(entry.method)} expectedOnBase ${textOf(entry.expectedOnBase)} requiredForMerge ${booleanText(entry.requiredForMerge)}${entry.command === undefined ? "" : ` ${commandSlotText(entry.command)}`}`,
      ];
    }),
    ...listOf(proofs.tests).flatMap((entry) => {
      if (!isRecord(entry)) return [];
      return [`test ${textOf(entry.id)} ${textOf(entry.path)} :: ${textOf(entry.case)}`];
    }),
  ];
};

const workLines = (work: unknown): readonly string[] => {
  if (!isRecord(work)) return [];
  const out: string[] = [];
  for (const entry of listOf(work.phases)) {
    if (!isRecord(entry)) continue;
    const phaseId = textOf(entry.id);
    const executor = line(entry.executor);
    out.push(
      `${phaseId} ${textOf(entry.title)}${executor === undefined ? "" : ` [executor ${executor}]`}`,
    );
    out.push(`  goal: ${textOf(entry.goal)}`);
    const criteria = listOf(entry.criteria).map((item) => textOf(item));
    if (criteria.length > 0) out.push(`  criteria: ${criteria.join(", ")}`);
    // A path is one line and its effective access and edit are always shown.
    const phasePaths = listOf(entry.paths);
    for (const path of phasePaths) {
      const rendered = pathText(path);
      if (rendered !== undefined) out.push(`  path ${rendered}`);
    }
    for (const slot of listOf(entry.verify)) out.push(`  verify: ${commandSlotText(slot)}`);
    const dependsOn = listOf(entry.dependsOn).map((item) => textOf(item));
    if (dependsOn.length > 0) out.push(`  dependsOn: ${dependsOn.join(", ")}`);
    const handover = isRecord(entry.handover) ? entry.handover : {};
    out.push(
      `  handsOver: ${booleanText(handover.required)}${
        listOf(handover.nextInputs).length === 0
          ? ""
          : ` next ${listOf(handover.nextInputs)
              .map((item) => textOf(item))
              .join(", ")}`
      }`,
    );
    for (const step of listOf(entry.steps)) {
      if (!isRecord(step)) continue;
      out.push(`  step ${textOf(step.id)} ${textOf(step.action)}`);
      // A step that declares no paths inherits its phase's, stated explicitly.
      if (step.paths === undefined) {
        const inherited = pathsText(phasePaths);
        out.push(
          `    paths: inherited from ${phaseId}${inherited === "" ? "" : ` — ${inherited}`}`,
        );
      } else {
        const declared = pathsText(listOf(step.paths));
        out.push(`    paths: ${declared === "" ? "none" : declared}`);
      }
      for (const slot of listOf(step.verify)) out.push(`    verify: ${commandSlotText(slot)}`);
      const cites = listOf(step.cites).map((item) => textOf(item));
      if (cites.length > 0) out.push(`    cites: ${cites.join(", ")}`);
    }
  }
  const staticChecks = listOf(work.staticChecks).map((item) => textOf(item));
  if (staticChecks.length > 0) out.push(`static checks: ${staticChecks.join(", ")}`);
  // A command is defined once and cited elsewhere by name (compact rule 3).
  for (const definition of listOf(work.commands)) {
    if (!isRecord(definition)) continue;
    out.push(
      `command ${textOf(definition.name)}: ${commandSlotText({ kind: "spec", spec: definition.spec })}`,
    );
  }
  for (const answer of listOf(work.impactAnswers)) {
    if (!isRecord(answer)) continue;
    out.push(`impact answer ${textOf(answer.path)}: ${textOf(answer.reason)}`);
  }
  return out;
};

const flagsLines = (flags: unknown): readonly string[] => {
  if (!isRecord(flags)) return [];
  const out: string[] = [];
  const active = listOf(flags.active).map((entry) => textOf(entry));
  out.push(`active: ${active.length === 0 ? "none" : active.join(", ")}`);
  for (const entry of listOf(flags.removed)) {
    if (!isRecord(entry)) continue;
    out.push(`removed: ${textOf(entry.flag)} — ${textOf(entry.reason)}`);
  }
  for (const entry of listOf(flags.risks)) {
    if (!isRecord(entry)) continue;
    out.push(
      `${textOf(entry.id)} ${textOf(entry.statement)} — mitigation: ${textOf(entry.mitigation)}`,
    );
  }
  return out;
};

const sectionBody = (
  name: (typeof CONTRACT_SECTION_ORDER)[number],
  value: unknown,
): readonly string[] => {
  if (name === "goal") return goalLines(value);
  if (name === "criteria") return criteriaLines(value);
  if (name === "facts") return factsLines(value);
  if (name === "decisions") return decisionsLines(value);
  if (name === "proofs") return proofsLines(value);
  if (name === "work") return workLines(value);
  return flagsLines(value);
};

const sectionCount = (name: (typeof CONTRACT_SECTION_ORDER)[number], value: unknown): string => {
  if (name === "goal") return "";
  if (name === "criteria" || name === "facts") return ` (${String(listOf(value).length)})`;
  if (name === "decisions" && isRecord(value)) {
    return ` (${String(listOf(value.taken).length)} taken, ${String(listOf(value.openQuestions).length)} open)`;
  }
  if (name === "proofs" && isRecord(value)) {
    return ` (${String(listOf(value.obligations).length)} obligation(s), ${String(listOf(value.tests).length)} test(s))`;
  }
  if (name === "work" && isRecord(value)) {
    return ` (${String(listOf(value.phases).length)} phase(s), ${String(listOf(value.commands).length)} command definition(s))`;
  }
  if (name === "flags" && isRecord(value)) {
    return ` (active ${String(listOf(value.active).length)}, removed ${String(listOf(value.removed).length)}, risks ${String(listOf(value.risks).length)})`;
  }
  return "";
};

const countOf = (counts: Record<string, unknown>, key: string): number | undefined =>
  typeof counts[key] === "number" ? (counts[key] as number) : undefined;

/**
 * The total one section carries in the machine-bounded branch, read from its
 * `counts` member (DEC-25, AC-38). A bounded read never re-renders a body, so
 * the total is the honest replacement for the omitted section, never `none`.
 */
const boundedSectionTotal = (
  name: (typeof CONTRACT_SECTION_ORDER)[number],
  counts: Record<string, unknown>,
): number | undefined => {
  if (name === "goal") return undefined;
  if (name === "criteria") return countOf(counts, "criteria");
  if (name === "facts") return countOf(counts, "facts");
  if (name === "decisions") {
    const taken = countOf(counts, "decisions") ?? countOf(counts, "taken") ?? 0;
    const open = countOf(counts, "openQuestions") ?? 0;
    return taken + open;
  }
  if (name === "proofs") {
    return (countOf(counts, "obligations") ?? 0) + (countOf(counts, "tests") ?? 0);
  }
  if (name === "work") return countOf(counts, "phases");
  if (name === "flags") return countOf(counts, "risks");
  return undefined;
};

/** The `--since-revision` block: the sections written and the flags recorded after it. */
const sinceLines = (since: unknown): readonly string[] => {
  if (!isRecord(since)) return [];
  const out: string[] = [`since revision ${numberText(since.revision)}`];
  const sections = listOf(since.sections).map((entry) => textOf(entry));
  for (const section of sections) out.push(`  section written: ${section}`);
  const classifications = listOf(since.classifications);
  for (const entry of classifications) {
    if (!isRecord(entry)) continue;
    out.push(`  classified: ${textOf(entry.flag)} (${textOf(entry.reason)})`);
  }
  if (sections.length === 0 && classifications.length === 0) out.push("  nothing recorded");
  return out;
};

/**
 * Render the contract for a person: the seven sections in their declared order,
 * the declared notes, and the delta when `--since-revision` was given.
 */
export const renderContractShowText = (data: unknown): string | undefined => {
  if (!isRecord(data) || data.arm !== "contract") return undefined;
  // `contract ids` shares the arm; only a document read carries the sections.
  const sections = isRecord(data.sections) ? data.sections : undefined;
  if (sections === undefined) return undefined;
  const ref = line(data.ref) ?? "";
  const out: string[] = [
    `contract ${ref} revision ${numberText(data.revision)}`,
    `file ${textOf(data.file)}`,
    `title ${textOf(data.title)}`,
    `kind ${textOf(data.kind)}`,
  ];
  if (line(data.milestone) !== undefined) out.push(`milestone ${textOf(data.milestone)}`);
  // DEC-25 / AC-38: a machine-bounded read carries `counts` and `omitted` and no
  // section body. Every omitted section prints its total, never `none`, and one
  // omission line names the 65536-byte bound. An under-bound render takes the
  // base branch byte-for-byte.
  const counts = isRecord(sections.counts) ? sections.counts : undefined;
  const boundedBranch = counts !== undefined && Array.isArray(sections.omitted);
  for (const name of CONTRACT_SECTION_ORDER) {
    const value = sections[name];
    if (boundedBranch) {
      if (name === "goal" && typeof value === "string") {
        out.push("## goal");
        out.push(`  statement: ${value}`);
        continue;
      }
      const total = boundedSectionTotal(name, counts);
      out.push(`## ${name}${total === undefined ? "" : ` (total ${String(total)})`}`);
      continue;
    }
    out.push(`## ${name}${sectionCount(name, value)}`);
    const body = sectionBody(name, value);
    if (body.length === 0) out.push("  none");
    else for (const entry of body) out.push(`  ${entry}`);
  }
  if (boundedBranch) {
    out.push(
      `omitted: the ${String(CONTRACT_SHOW_MACHINE_MAX_BYTES)}-byte machine bound was reached; every section's total is shown above and the stored contract is unchanged`,
    );
  }
  const notes = listOf(data.notes);
  if (notes.length > 0) out.push(`notes ${String(notes.length)}`);
  out.push(...sinceLines(data.since));
  out.push(`next ${line(data.nextCommand) ?? `contract ids ${ref}`}`);
  return bounded(out);
};

/** Render every identifier with its kind, status, home and revision. */
export const renderContractIdsText = (data: unknown): string | undefined => {
  if (!isRecord(data) || data.arm !== "contract") return undefined;
  if (!Array.isArray(data.identifiers)) return undefined;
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

/**
 * Render the read-only `contract conflicts <ref> <ref>` verdict for a person
 * (GH-439 PH-02; AC-03): the closed verdict, class, lock class, reason, the
 * overlapping declared paths and the deterministic order. Bounded like every
 * contract projection; writes nothing.
 */
export const renderContractConflictsText = (data: unknown): string | undefined => {
  if (!isRecord(data) || data.arm !== "contract-conflicts") return undefined;
  const out: string[] = [
    `contract conflicts ${textOf(data.verdict)}  class ${textOf(data.conflictClass)}  lock ${textOf(data.lockClass)}  reason ${textOf(data.reason)}`,
  ];
  const paths = listOf(data.overlappingPaths).map((entry) => textOf(entry));
  if (paths.length === 0) out.push("overlap none");
  else {
    out.push(`overlap ${String(paths.length)} path(s)`);
    for (const path of paths) out.push(`  ${path}`);
  }
  const order = listOf(data.order).map((entry) => textOf(entry));
  out.push(`order ${order.length === 0 ? "none" : order.join(" -> ")}`);
  out.push(`schema ${textOf(data.schemaVersion)}`);
  return bounded(out);
};

/** Render the printed form: the schema's shape with no allocated identifier. */
export const renderContractFormText = (data: unknown): string | undefined => {
  if (!isRecord(data) || data.arm !== "contract-form") return undefined;
  return line(data.text);
};

/**
 * Render the propose read (GH-437 AC-02, AC-15): every proposed flag with the
 * fact that proposed it and the two commands a person types to confirm or
 * correct it, then each mapped path the stored contract does not flag. This is
 * a read: the render says what nothing wrote.
 */
export const renderContractProposalText = (data: unknown): string | undefined => {
  if (!isRecord(data) || data.arm !== "contract-propose") return undefined;
  const ref = line(data.ref) ?? "";
  const paths = listOf(data.paths);
  const proposals = listOf(data.proposals);
  const escalations = listOf(data.escalationInputs);
  const out: string[] = [
    `contract ${ref} proposed flags (${String(proposals.length)}) from ${textOf(data.pathSource)} paths (${String(paths.length)}); nothing was written`,
  ];
  if (data.mapReadable !== true) {
    out.push(`surface map unreadable: ${textOf(data.mapDetail)}`);
    out.push(`next ${textOf(data.nextCommand)}`);
    return bounded(out);
  }
  out.push(`surface map read from ${textOf(data.mapSource)}`);
  for (const entry of proposals) {
    if (!isRecord(entry)) continue;
    out.push(
      `  ${textOf(entry.flag)} source=${textOf(entry.source)} ${textOf(entry.fact)}${line(entry.path) === undefined ? "" : ` path=${textOf(entry.path)}`}`,
    );
    out.push(`    confirm: ${textOf(entry.nextCommand)}`);
    out.push(`    correct: ${textOf(entry.correctionCommand)}`);
  }
  if (proposals.length === 0) out.push("  no flag was proposed");
  if (escalations.length > 0) {
    out.push(
      `escalation inputs: ${String(escalations.length)} mapped path(s) the contract does not flag`,
    );
    for (const entry of escalations) {
      if (!isRecord(entry)) continue;
      out.push(`  ${textOf(entry.flag)} ${textOf(entry.fact)}`);
    }
  }
  out.push(`next ${textOf(data.nextCommand)}`);
  return bounded(out);
};

/**
 * The schema-derived form a no-file `set` prints (AC-F2-1, DEC-8).
 *
 * It carries the base revision and the tool's proposals, and no allocated
 * identifier: every `AC-`, `PROOF-`, `VFACT-`, `PH-` and `RSK-` in a contract is
 * minted by the tool during a write. The `docs:` proposals are candidates the
 * preflight derives from the declared paths (DEC-14); the author writes the
 * value, and the comment carries no authority.
 */
export const contractFormTemplate = (input: {
  readonly changeRef: string;
  readonly revision: number;
  readonly milestone?: string;
  readonly generatedBy: string;
  readonly proposals?: readonly string[];
}): string => {
  const proposals = input.proposals ?? [];
  return [
    `# contract form for ${input.changeRef} (base revision ${String(input.revision)}); the tool allocates every identifier`,
    "# fill it in .ai/local/<agent>/ and pass it with --from-file; never in the change folder",
    ...(proposals.length === 0
      ? []
      : [
          `# docs proposals from the preflight (DEC-14), the author writes the value: ${proposals.join(", ")}`,
        ]),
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
};

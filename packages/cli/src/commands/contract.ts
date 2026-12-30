/**
 * The `contract` family (GH-435 F-2; AC-F2-1..AC-F2-7, AC-G1-6).
 *
 * `set`, `add`, `revise`, `classify` and `path-sync` are typed writes under the
 * delivered transaction; `show` and `ids` are read-only projections. Every
 * write carries `--role`, prints the state and the next allowed command, and is
 * never interactive: no handler reads stdin, prompts or blocks.
 */
import {
  CONTRACT_AUTHOR_SECTIONS,
  type ContractWriteOutcome,
  type ContractWriteRequest,
  type ContractYamlPort,
  type CoverageFileFact,
  collectContractIdentifiers,
  compileContractScope,
  contractNextCommand,
  type DeliveredChangeFact,
  deriveChangeIdempotencyKey,
  evaluateContractConflict,
  type LockClassesRead,
  parseContractWriteForm,
  proposeFlags,
  resolveLockClassesRead,
  type StateApplyOperation,
  type StateApplyOutcome,
  type StateApplyRequest,
  type SurfaceMap,
} from "@delivery-os/core";
import {
  type ChangeWriterRole,
  CONTRACT_OWNER_FLAGS,
  CONTRACT_SECTIONS,
  type ContractDocument,
  type ContractFlag,
  FALLBACK_INVOCATION_CODE,
  isCommitRefusalCode,
} from "@delivery-os/core/contracts";
import type { CommandDefinition } from "../index.js";
import {
  CONTRACT_SHOW_MACHINE_MAX_BYTES,
  contractFormTemplate,
  renderContractConflictsText,
  renderContractFormText,
  renderContractIdsText,
  renderContractProposalText,
  renderContractShowText,
} from "../output/contract-text.js";

/** One stored contract read. */
export type ContractReadResult =
  | {
      readonly ok: true;
      readonly ref: string;
      readonly folder: string;
      readonly file: string;
      readonly text: string;
      readonly document: ContractDocument;
    }
  | {
      readonly ok: false;
      readonly code: string;
      readonly detail: string;
      readonly remediationHint?: string;
    };

/** One recorded contract write, read from the change's state store. */
export type ContractRevisionRecord = {
  readonly revision: number;
  readonly sections: readonly string[];
  readonly throughCommand: string;
  readonly reason: string;
  readonly flag?: string;
  /** The identifiers this write minted (F-14). */
  readonly allocations?: readonly { readonly prefix: string; readonly id: string }[];
};

/** One surface-map read: the parsed map or the reason it is unreadable. */
export type SurfaceMapRead =
  | {
      readonly ok: true;
      readonly map: SurfaceMap;
      /** Where the map was read: the merge base in production, a value in tests. */
      readonly source: "merge-base" | "injected";
    }
  | { readonly ok: false; readonly detail: string };

/**
 * The flag proposal's injected sources (GH-437 PH-02; AC-02, AC-15, DEC-03,
 * DEC-04). The map is read at the merge base, the history is the repository's
 * own delivered change contracts, the review input is the change's diff at the
 * merge base and the coverage input is a policy-run coverage result. The
 * proposal itself is a read: nothing here writes.
 */
export type ContractFlagProposalRuntime = {
  readonly surfaceMap: () => Promise<SurfaceMapRead>;
  /** The delivered contracts, excluding the change being read by `currentRef`. */
  readonly deliveredChanges: (currentRef: string) => Promise<readonly DeliveredChangeFact[]>;
  /** The review read's diff; `undefined` means no diff was available. */
  readonly reviewChangedPaths?: () => Promise<readonly string[] | undefined>;
  /** The coverage run over the touched files, under the command policy. */
  readonly coverage?: (touchedPaths: readonly string[]) => Promise<readonly CoverageFileFact[]>;
};

/** The conflict read's injected repository identity, lock table and write-order facts. */
export type ContractConflictContext = {
  /** The merge-base lock-class read; absent resolves every path hard. */
  readonly lockClasses?: LockClassesRead;
  /** The single invocation repository identity; absent compares conservatively same. */
  readonly repository?: string;
  /** The first stored contract write instant for a ref, for deterministic order. */
  readonly storedWriteAt?: (ref: string) => string | undefined;
};

/** Everything the contract handlers read or write; all I/O is injected. */
export type ContractCommandRuntime = {
  readonly readFile: (path: string) => string | undefined;
  readonly yaml: ContractYamlPort;
  readonly read: (changeRef: string) => ContractReadResult;
  readonly history: (changeRef: string) => readonly ContractRevisionRecord[];
  readonly apply: (request: ContractWriteRequest) => Promise<ContractWriteOutcome>;
  readonly generatedBy: string;
  /** Where the printed form lands: under the local scratch root, never the change folder. */
  readonly formPath: (changeRef: string) => string;
  /** Write the printed form; returns the path it landed at, or undefined when it could not. */
  readonly writeForm: (path: string, text: string) => boolean;
  /** The proposal's injected sources; absent proposes nothing and writes nothing. */
  readonly proposal?: ContractFlagProposalRuntime;
  /** `contract add-batch`: the delivered `state apply` transaction over one authoring pass. */
  readonly applyBatch?: (request: StateApplyRequest) => Promise<StateApplyOutcome>;
  readonly readTextFile?: (path: string) => string | undefined;
  readonly parseYaml?: (
    text: string,
  ) => { readonly ok: true; readonly value: unknown } | { readonly ok: false };
  /** The conflict read's repository identity, lock table and write-order facts. */
  readonly conflictContext?: () => ContractConflictContext | Promise<ContractConflictContext>;
};

const CHANGE_REF = /^[A-Z][A-Z0-9]*-[0-9]+$/u;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isChangeRef = (value: string | undefined): value is string =>
  value !== undefined && CHANGE_REF.test(value);

const invocationFailure = (summary: string) => ({
  error: { kind: "fallback", code: FALLBACK_INVOCATION_CODE, summary },
});

const changeFailure = (code: string, detail: string, remediationHint?: string) => ({
  error: {
    kind: "change",
    code,
    summary: remediationHint === undefined ? detail : `${detail} ${remediationHint}`,
    ...(remediationHint === undefined ? {} : { remediationHint }),
  },
});

const stringFlag = (
  flags: Readonly<Record<string, string | true>>,
  name: string,
): string | undefined => {
  const value = flags[name];
  return typeof value === "string" ? value : undefined;
};

const numberFlag = (
  flags: Readonly<Record<string, string | true>>,
  name: string,
): number | undefined => {
  const value = stringFlag(flags, name);
  if (value === undefined || !/^[0-9]+$/u.test(value)) return undefined;
  return Number.parseInt(value, 10);
};

const listFlag = (
  flags: Readonly<Record<string, string | true>>,
  name: string,
): readonly string[] | undefined => {
  const value = stringFlag(flags, name);
  if (value === undefined) return undefined;
  return value
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
};

const expectationFlags = (
  flags: Readonly<Record<string, string | true>>,
): Partial<Pick<ContractWriteRequest, "expectedRevision" | "expectedGeneration">> => {
  const revision = numberFlag(flags, "--expect-revision");
  const generation = stringFlag(flags, "--expect-generation");
  return {
    ...(revision === undefined ? {} : { expectedRevision: revision }),
    ...(generation === undefined ? {} : { expectedGeneration: generation }),
  };
};

const reasonFlag = (
  flags: Readonly<Record<string, string | true>>,
): { readonly reason?: string } => {
  const reason = stringFlag(flags, "--reason");
  return reason === undefined ? {} : { reason };
};

const ROLE_VALUES: readonly ChangeWriterRole[] = [
  "pm",
  "owner",
  "coder",
  "contract-author",
  "acceptance-author",
];

const roleFlag = (flags: Readonly<Record<string, string | true>>): ChangeWriterRole | undefined => {
  const value = stringFlag(flags, "--role");
  return value !== undefined && (ROLE_VALUES as readonly string[]).includes(value)
    ? (value as ChangeWriterRole)
    : undefined;
};

/**
 * The provenance a verb stores (F-28): `contract <verb>@<version>`, derived from
 * the verb that ran rather than a constant naming `set` for every write.
 */
const generatedByFor = (
  runtime: ContractCommandRuntime,
  verb: "set" | "add" | "revise" | "classify" | "path-sync",
): string => {
  const at = runtime.generatedBy.lastIndexOf("@");
  return at === -1 ? `contract ${verb}` : `contract ${verb}${runtime.generatedBy.slice(at)}`;
};

/** The declared refusals the handler answers before it reaches the write path. */
const parseFormDocument = (
  runtime: ContractCommandRuntime,
  path: string,
):
  | { readonly ok: true; readonly value: unknown; readonly text: string }
  | { readonly ok: false; readonly detail: string } => {
  const text = runtime.readFile(path);
  if (text === undefined) return { ok: false, detail: `the form ${path} cannot be read` };
  const parsed = runtime.yaml.parse(text);
  if (!parsed.ok) {
    return { ok: false, detail: `the form ${path} does not parse as YAML 1.2` };
  }
  return { ok: true, value: parsed.value, text };
};

const writeData = (
  ref: string,
  outcome: Extract<ContractWriteOutcome, { readonly ok: true }>,
): Record<string, unknown> => ({
  arm: "contract",
  ref,
  file: outcome.report.file,
  revision: outcome.report.revisionAfter,
  generation: outcome.report.generationAfter,
  commitSha: outcome.report.commitSha ?? null,
  replayed: outcome.report.replayed,
  role: outcome.report.role,
  sections: outcome.report.sections,
  allocations: outcome.report.allocations,
  aliases: outcome.report.aliases,
  nextCommand: outcome.report.nextCommand,
});

const refusalOf = (
  ref: string,
  outcome: Extract<ContractWriteOutcome, { readonly ok: false }>,
) => ({
  error: {
    // F-3: a refusal the delivered commit primitive raised keeps its own domain
    // kind, so the declared code and detail classify instead of falling back to
    // `fallback.internal`.
    kind: isCommitRefusalCode(outcome.code) ? "commit" : "change",
    code: outcome.code,
    summary: [
      outcome.detail,
      ...(outcome.field === undefined ? [] : [`field ${outcome.field}`]),
      ...(outcome.finding === undefined ? [] : [`finding ${outcome.finding}`]),
      ...(outcome.observedRevision === undefined
        ? []
        : [`observed revision ${String(outcome.observedRevision)}`]),
      ...(outcome.observedGeneration === undefined
        ? []
        : [`observed generation ${outcome.observedGeneration}`]),
      // R-2: a change with no contract has one first action — write the
      // contract. The verb-specific next command would fail the same way.
      `next: ${
        outcome.detail.startsWith("no contract is stored")
          ? `contract set ${ref}`
          : outcome.nextCommand || contractNextCommand({ verb: "add", changeRef: ref })
      }`,
    ].join("; "),
  },
});

/**
 * Shape one write outcome as the command result the entrypoint maps (F-1): a
 * success always carries the envelope's `data` member, a failure its `error`.
 * The edge's `outcomeFromResult` requires exactly one of the two, so a bare
 * success record would be classified `fallback.internal` after the write
 * committed.
 */
const applyAndReport = async (
  runtime: ContractCommandRuntime,
  request: ContractWriteRequest,
): Promise<Record<string, unknown>> => {
  const outcome = await runtime.apply(request);
  return outcome.ok
    ? { data: writeData(request.changeRef, outcome) }
    : refusalOf(request.changeRef, outcome);
};

/**
 * The `docs:` candidates the preflight derives from the declared paths: every
 * current-truth document the change touches, sorted and de-duplicated, proposed
 * and never written here (DEC-14).
 */
const docProposalsOf = (document: ContractDocument): readonly string[] =>
  [
    ...new Set(
      document.work.phases
        .flatMap((phase) => phase.paths.map((entry) => entry.path))
        .filter((path) => path.startsWith("doc/spec/")),
    ),
  ].sort();

const setHandler = async (
  runtime: ContractCommandRuntime,
  flags: Readonly<Record<string, string | true>>,
  positionals: readonly string[],
): Promise<Record<string, unknown>> => {
  const ref = positionals[1];
  const role = roleFlag(flags);
  if (!isChangeRef(ref)) {
    return invocationFailure("contract set requires: set <ref> [--from-file <form>] --role <role>");
  }
  const fromFile = stringFlag(flags, "--from-file");
  if (fromFile === undefined) {
    const current = runtime.read(ref);
    const revision = current.ok ? current.document.revision : 0;
    const proposals = current.ok ? docProposalsOf(current.document) : [];
    const text = contractFormTemplate({
      changeRef: ref,
      revision,
      generatedBy: runtime.generatedBy,
      proposals,
    });
    const path = runtime.formPath(ref);
    const written = runtime.writeForm(path, text);
    return {
      data: {
        arm: "contract-form",
        ref,
        revision,
        proposals,
        text,
        path: written ? path : null,
        nextCommand: contractNextCommand({ verb: "set", changeRef: ref }),
      },
    };
  }
  if (role === undefined) {
    return changeFailure(
      "change.schema.invalid",
      `the role field is not declared; next: contract set ${ref} --role contract-author`,
    );
  }
  const form = parseFormDocument(runtime, fromFile);
  if (!form.ok) return changeFailure("change.schema.invalid", form.detail);
  // F-12: `set --section` projects that one section and checks the role against
  // it. The flags section is never written by `set` (F-7).
  const sectionFlag = stringFlag(flags, "--section");
  if (
    sectionFlag !== undefined &&
    !(CONTRACT_SECTIONS as readonly string[]).includes(sectionFlag)
  ) {
    return changeFailure(
      "change.schema.invalid",
      `the section ${sectionFlag} is not declared; next: contract set ${ref} --role contract-author`,
    );
  }
  if (
    sectionFlag !== undefined &&
    !(CONTRACT_AUTHOR_SECTIONS as readonly string[]).includes(sectionFlag)
  ) {
    return changeFailure(
      "change.role.forbidden",
      `the section ${sectionFlag} changes only through contract classify ${ref}; next: contract classify ${ref}`,
    );
  }
  // F-12: `set --section` projects the named section out of a document-shaped
  // form, so the role check covers exactly the section that is written and the
  // other sections never land. `--section` is bound into the idempotency key, so
  // the whole-document command is not answered as its replay.
  const document =
    sectionFlag === undefined
      ? form.value
      : isRecord(form.value) && Object.hasOwn(form.value, sectionFlag)
        ? { [sectionFlag]: form.value[sectionFlag] }
        : { [sectionFlag]: form.value };
  return applyAndReport(runtime, {
    changeRef: ref,
    role,
    verb: "set",
    idempotencyKey: deriveChangeIdempotencyKey([
      "contract",
      "set",
      ref,
      sectionFlag ?? "",
      form.text,
    ]),
    generatedBy: generatedByFor(runtime, "set"),
    ...expectationFlags(flags),
    ...(sectionFlag === undefined ? {} : { section: sectionFlag }),
    form: { document },
  });
};

const addHandler = async (
  runtime: ContractCommandRuntime,
  flags: Readonly<Record<string, string | true>>,
  positionals: readonly string[],
): Promise<Record<string, unknown>> => {
  const ref = positionals[1];
  const role = roleFlag(flags);
  const section = stringFlag(flags, "--section");
  const fromFile = stringFlag(flags, "--from-file");
  if (!isChangeRef(ref) || section === undefined || fromFile === undefined) {
    return invocationFailure(
      "contract add requires: add <ref> --section <id> --from-file <item> --role <role> [--id <id>]",
    );
  }
  if (role === undefined) {
    return changeFailure(
      "change.schema.invalid",
      `the role field is not declared; next: contract add ${ref} --role contract-author`,
    );
  }
  const parsedForm = parseFormDocument(runtime, fromFile);
  if (!parsedForm.ok) return changeFailure("change.schema.invalid", parsedForm.detail);
  const form = parseContractWriteForm(parsedForm.value);
  if (!form.ok)
    return changeFailure(
      form.failures[0]?.code ?? "change.schema.invalid",
      form.failures[0]?.detail ?? "the form is invalid",
    );
  const id = stringFlag(flags, "--id");
  return applyAndReport(runtime, {
    changeRef: ref,
    role,
    verb: "add",
    idempotencyKey: deriveChangeIdempotencyKey([
      "contract",
      "add",
      ref,
      section,
      id,
      parsedForm.text,
    ]),
    generatedBy: generatedByFor(runtime, "add"),
    section,
    ...(id === undefined ? {} : { itemId: id }),
    ...expectationFlags(flags),
    form: form.form,
  });
};

const reviseHandler = async (
  runtime: ContractCommandRuntime,
  flags: Readonly<Record<string, string | true>>,
  positionals: readonly string[],
): Promise<Record<string, unknown>> => {
  const ref = positionals[1];
  const role = roleFlag(flags);
  const reason = stringFlag(flags, "--reason");
  const fromFile = stringFlag(flags, "--from-file");
  if (!isChangeRef(ref) || reason === undefined || fromFile === undefined) {
    return invocationFailure(
      "contract revise requires: revise <ref> --reason <text> --from-file <form> --role <role> [--finding RFIND-<nn>]",
    );
  }
  if (role === undefined) {
    return changeFailure(
      "change.schema.invalid",
      `the role field is not declared; next: contract revise ${ref} --role contract-author`,
    );
  }
  const parsedForm = parseFormDocument(runtime, fromFile);
  if (!parsedForm.ok) return changeFailure("change.schema.invalid", parsedForm.detail);
  const form = parseContractWriteForm(parsedForm.value, "revise");
  if (!form.ok) {
    const failure = form.failures[0];
    const detail = failure?.detail ?? "the form is invalid";
    return changeFailure(
      failure?.code ?? "change.schema.invalid",
      failure?.field === undefined ? detail : `${detail}; field ${failure.field}`,
    );
  }
  const sectionFlag = stringFlag(flags, "--section");
  const idFlag = stringFlag(flags, "--id");
  if (form.form.sections !== undefined) {
    const combined = [
      ...(sectionFlag === undefined ? [] : ["--section"]),
      ...(idFlag === undefined ? [] : ["--id"]),
    ];
    if (combined.length > 0) {
      return changeFailure(
        "change.schema.invalid",
        `the sections form cannot be combined with ${combined.join(", ")}; accepted shapes: sections entries {section, list, item, items, supersedes}, or the single-section form with --section/--id and section, list, item, items, supersedes; field form.sections`,
      );
    }
  }
  const section = sectionFlag ?? form.form.section;
  if (form.form.sections === undefined && section === undefined) {
    return changeFailure(
      "change.schema.invalid",
      `the revise form names no section; accepted section keys: ${CONTRACT_SECTIONS.join(", ")}; field section`,
    );
  }
  const id = idFlag ?? form.form.supersedes;
  const finding = stringFlag(flags, "--finding");
  return applyAndReport(runtime, {
    changeRef: ref,
    role,
    verb: "revise",
    idempotencyKey: deriveChangeIdempotencyKey([
      "contract",
      "revise",
      ref,
      section,
      id,
      reason,
      parsedForm.text,
    ]),
    generatedBy: generatedByFor(runtime, "revise"),
    ...(section === undefined ? {} : { section }),
    reason,
    ...(id === undefined ? {} : { itemId: id }),
    ...(finding === undefined ? {} : { finding }),
    ...expectationFlags(flags),
    form: form.form,
  });
};

const pathSyncHandler = async (
  runtime: ContractCommandRuntime,
  flags: Readonly<Record<string, string | true>>,
  positionals: readonly string[],
): Promise<Record<string, unknown>> => {
  const ref = positionals[1];
  const role = roleFlag(flags);
  const fromFile = stringFlag(flags, "--from-file");
  const fromDiff = flags["--from-diff"] === true;
  if (!isChangeRef(ref) || (fromFile === undefined && !fromDiff)) {
    return invocationFailure(
      "contract path-sync requires: path-sync <ref> (--from-file <form> | --from-diff) --role <role>",
    );
  }
  if (fromFile !== undefined && fromDiff) {
    return invocationFailure(
      "contract path-sync accepts either --from-file <form> or --from-diff, not both",
    );
  }
  if (role === undefined) {
    return changeFailure(
      "change.schema.invalid",
      `the role field is not declared; next: contract path-sync ${ref} --role contract-author`,
    );
  }
  if (fromDiff) {
    return applyAndReport(runtime, {
      changeRef: ref,
      role,
      verb: "path-sync",
      idempotencyKey: deriveChangeIdempotencyKey(["contract", "path-sync", "from-diff", ref]),
      generatedBy: generatedByFor(runtime, "path-sync"),
      ...reasonFlag(flags),
      ...expectationFlags(flags),
      fromDiff: true,
    });
  }
  if (fromFile === undefined) {
    return invocationFailure(
      "contract path-sync requires: path-sync <ref> (--from-file <form> | --from-diff) --role <role>",
    );
  }
  const parsedForm = parseFormDocument(runtime, fromFile);
  if (!parsedForm.ok) return changeFailure("change.schema.invalid", parsedForm.detail);
  const form = parseContractWriteForm(parsedForm.value);
  if (!form.ok) {
    return changeFailure(
      form.failures[0]?.code ?? "change.schema.invalid",
      form.failures[0]?.detail ?? "the form is invalid",
    );
  }
  return applyAndReport(runtime, {
    changeRef: ref,
    role,
    verb: "path-sync",
    idempotencyKey: deriveChangeIdempotencyKey(["contract", "path-sync", ref, parsedForm.text]),
    generatedBy: generatedByFor(runtime, "path-sync"),
    ...reasonFlag(flags),
    ...expectationFlags(flags),
    form: form.form,
  });
};

/** Every declared path of a contract, phase paths and step paths, de-duplicated. */
const declaredPathsOf = (document: ContractDocument): readonly string[] => {
  const paths = new Set<string>();
  for (const phase of document.work.phases) {
    for (const entry of phase.paths) paths.add(entry.path);
    for (const step of phase.steps) {
      for (const entry of step.paths ?? []) paths.add(entry.path);
    }
  }
  return [...paths];
};

const isOwnerFlag = (flag: string): boolean =>
  (CONTRACT_OWNER_FLAGS as readonly string[]).includes(flag);

/** The command a person types to confirm one proposed flag. */
const confirmCommandFor = (ref: string, flag: ContractFlag): string =>
  `contract classify ${ref} --confirm ${flag} --role ${isOwnerFlag(flag) ? "owner" : "pm"}`;

/** The command a person types to correct one proposal, with its required evidence. */
const correctionCommandFor = (ref: string, flag: ContractFlag): string =>
  isOwnerFlag(flag)
    ? `contract classify ${ref} --remove ${flag} --reason <owner answer> --role owner`
    : `contract classify ${ref} --remove ${flag} --reason <VFACT-nn> --role pm`;

/**
 * The propose read (GH-437 PH-02-S02..S05; AC-02, AC-15): neither `--confirm`
 * nor `--remove` is given, so the handler proposes and writes nothing. The
 * intake read takes the ticket's named paths as `--paths`; the review read
 * takes the change's diff at the merge base through the injected seam; with
 * neither it falls back to the stored contract's declared paths.
 */
const proposeHandler = async (
  runtime: ContractCommandRuntime,
  flags: Readonly<Record<string, string | true>>,
  positionals: readonly string[],
): Promise<Record<string, unknown>> => {
  const ref = positionals[1];
  if (!isChangeRef(ref)) {
    return invocationFailure(
      "contract classify requires: classify <ref> [--paths <path,...>] (--confirm <flags> | --remove <flag> --reason <text>) --role <role>",
    );
  }
  const pathsFlag = listFlag(flags, "--paths");
  const read = runtime.read(ref);
  const activeFlags: readonly ContractFlag[] | undefined = read.ok
    ? read.document.flags.active
    : undefined;
  let paths: readonly string[];
  let pathSource: "paths" | "diff" | "contract";
  if (pathsFlag !== undefined) {
    paths = pathsFlag;
    pathSource = "paths";
  } else {
    const diff =
      runtime.proposal?.reviewChangedPaths === undefined
        ? undefined
        : await runtime.proposal.reviewChangedPaths();
    if (diff !== undefined) {
      paths = diff;
      pathSource = "diff";
    } else if (read.ok) {
      paths = declaredPathsOf(read.document);
      pathSource = "contract";
    } else {
      return changeFailure(read.code, read.detail, read.remediationHint);
    }
  }
  const mapRead: SurfaceMapRead =
    runtime.proposal === undefined
      ? { ok: false, detail: "the composition supplies no surface map; nothing is proposed" }
      : await runtime.proposal.surfaceMap();
  if (!mapRead.ok) {
    return {
      data: {
        arm: "contract-propose",
        ref,
        pathSource,
        paths,
        mapReadable: false,
        mapDetail: mapRead.detail,
        proposals: [],
        escalationInputs: [],
        nextCommand: `contract classify ${ref} --confirm <flag> --role <pm|owner>`,
      },
    };
  }
  const delivered =
    runtime.proposal === undefined ? [] : await runtime.proposal.deliveredChanges(ref);
  const coverage =
    runtime.proposal?.coverage === undefined ? [] : await runtime.proposal.coverage(paths);
  const outcome = proposeFlags({
    map: mapRead.map,
    declaredPaths: paths,
    delivered,
    coverage,
    ...(activeFlags === undefined ? {} : { activeFlags }),
  });
  const decorate = (proposal: (typeof outcome.proposals)[number]) => ({
    ...proposal,
    nextCommand: confirmCommandFor(ref, proposal.flag),
    correctionCommand: correctionCommandFor(ref, proposal.flag),
  });
  const proposals = outcome.proposals.map(decorate);
  const escalationInputs = outcome.escalationInputs.map(decorate);
  return {
    data: {
      arm: "contract-propose",
      ref,
      pathSource,
      paths,
      mapReadable: true,
      mapSource: mapRead.source,
      proposals,
      escalationInputs,
      nextCommand:
        proposals[0]?.nextCommand ?? contractNextCommand({ verb: "classify", changeRef: ref }),
    },
  };
};

const classifyHandler = async (
  runtime: ContractCommandRuntime,
  flags: Readonly<Record<string, string | true>>,
  positionals: readonly string[],
): Promise<Record<string, unknown>> => {
  const ref = positionals[1];
  const role = roleFlag(flags);
  const confirm = listFlag(flags, "--confirm");
  const remove = listFlag(flags, "--remove");
  if (!isChangeRef(ref)) {
    return invocationFailure(
      "contract classify requires: classify <ref> (--confirm <flags> | --remove <flag> --reason <text>) --role <role>",
    );
  }
  if (confirm === undefined && remove === undefined) {
    return proposeHandler(runtime, flags, positionals);
  }
  if (role === undefined) {
    return changeFailure(
      "change.schema.invalid",
      `the role field is not declared; next: contract classify ${ref} --role <pm|owner>`,
    );
  }
  return applyAndReport(runtime, {
    changeRef: ref,
    role,
    verb: "classify",
    idempotencyKey: deriveChangeIdempotencyKey([
      "contract",
      "classify",
      ref,
      (confirm ?? []).join(","),
      (remove ?? []).join(","),
    ]),
    generatedBy: generatedByFor(runtime, "classify"),
    ...(confirm === undefined ? {} : { confirm }),
    ...(remove === undefined ? {} : { remove }),
    ...reasonFlag(flags),
    ...expectationFlags(flags),
  });
};

/**
 * The delivery-facing header the contract read carries whatever the arm
 * (GH-496 PH-04, AC-03): `changeType`, `deliveryRequest` and `squash` are
 * absent when the stored contract declares none, never emitted as null, so the
 * pull-request path has one typed source and a pre-change contract stays valid.
 */
const deliveryHeaderOf = (document: ContractDocument): Record<string, unknown> => ({
  ...(document.changeType === undefined ? {} : { changeType: document.changeType }),
  ...(document.deliveryRequest === undefined ? {} : { deliveryRequest: document.deliveryRequest }),
  ...(document.squash === undefined ? {} : { squash: document.squash }),
});

const showHandler = (
  runtime: ContractCommandRuntime,
  flags: Readonly<Record<string, string | true>>,
  positionals: readonly string[],
): Record<string, unknown> => {
  const ref = positionals[1];
  if (!isChangeRef(ref)) return invocationFailure("contract show requires: show <ref>");
  const read = runtime.read(ref);
  if (!read.ok) return changeFailure(read.code, read.detail, read.remediationHint);
  const since = numberFlag(flags, "--since-revision");
  const history = runtime.history(ref);
  const sinceBlock =
    since === undefined
      ? undefined
      : {
          revision: since,
          sections: [
            ...new Set(
              history
                .filter((record) => record.revision > since)
                .flatMap((record) => record.sections),
            ),
          ].sort(),
          classifications: history
            .filter((record) => record.revision >= since && record.flag !== undefined)
            .map((record) => ({ flag: record.flag ?? "", reason: record.reason })),
        };
  const sections = {
    goal: read.document.goal.statement,
    criteria: read.document.criteria,
    facts: read.document.facts,
    decisions: read.document.decisions,
    proofs: read.document.proofs,
    work: read.document.work,
    flags: read.document.flags,
  };
  const full = {
    arm: "contract",
    ref,
    file: read.file,
    revision: read.document.revision,
    title: read.document.title,
    kind: read.document.kind,
    ...deliveryHeaderOf(read.document),
    ...(read.document.milestone === undefined ? {} : { milestone: read.document.milestone }),
    sections,
    ...(read.document.notes === undefined ? {} : { notes: read.document.notes }),
    ...(sinceBlock === undefined ? {} : { since: sinceBlock }),
    nextCommand: contractNextCommand({ verb: "set", changeRef: ref }),
  };
  // F-24: the bound is measured on the bytes the command emits — the
  // pretty-printed envelope, not a compact inner render — plus a small reserve
  // for the envelope's fixed members. The truncation names its bound.
  const ENVELOPE_RESERVE_BYTES = 1024;
  const envelopeBytes = (data: Record<string, unknown>): number =>
    new TextEncoder().encode(JSON.stringify({ data }, null, 2)).length + ENVELOPE_RESERVE_BYTES;
  const bytes = envelopeBytes(full);
  if (bytes <= CONTRACT_SHOW_MACHINE_MAX_BYTES) return { data: full };
  const omittedSections = Object.entries(sections)
    .filter(([, value]) => Array.isArray(value))
    .map(([name, value]) => `${name}:${String((value as readonly unknown[]).length)}`);
  const truncated = {
    arm: "contract",
    ref,
    file: read.file,
    revision: read.document.revision,
    title: read.document.title,
    kind: read.document.kind,
    ...deliveryHeaderOf(read.document),
    ...(read.document.milestone === undefined ? {} : { milestone: read.document.milestone }),
    sections: {
      goal: read.document.goal.statement,
      counts: {
        criteria: read.document.criteria.length,
        facts: read.document.facts.length,
        decisions: read.document.decisions.taken.length,
        openQuestions: read.document.decisions.openQuestions.length,
        obligations: read.document.proofs.obligations.length,
        tests: read.document.proofs.tests.length,
        phases: read.document.work.phases.length,
        risks: read.document.flags.risks.length,
      },
      omitted: omittedSections,
    },
    ...(read.document.notes === undefined ? {} : { notes: read.document.notes }),
    ...(sinceBlock === undefined ? {} : { since: sinceBlock }),
  };
  // GH-496 (RFIND-25): the truncated arm carries the three delivery values, so
  // its OWN envelope is the one measured and bounded — the full-arm measurement
  // alone would let the appended values exceed the bound unseen.
  const truncatedBytes = envelopeBytes(truncated);
  return {
    data: {
      ...truncated,
      truncated: {
        reason: "machine-output-bound",
        totalBytes: truncatedBytes,
        maxBytes: CONTRACT_SHOW_MACHINE_MAX_BYTES,
      },
      nextCommand: contractNextCommand({ verb: "set", changeRef: ref }),
    },
  };
};

/**
 * `contract conflicts <ref> <ref>`: a read-only compiled-scope conflict verdict
 * (GH-439 PH-02; AC-03, AC-04; DEC-04). Exactly two refs, no write, no event.
 */
const conflictsHandler = async (
  runtime: ContractCommandRuntime,
  positionals: readonly string[],
): Promise<Record<string, unknown>> => {
  const leftRef = positionals[1];
  const rightRef = positionals[2];
  if (positionals.length !== 3 || !isChangeRef(leftRef) || !isChangeRef(rightRef)) {
    return invocationFailure("contract conflicts requires: conflicts <ref> <ref>");
  }
  const left = runtime.read(leftRef);
  if (!left.ok) return changeFailure(left.code, left.detail, left.remediationHint);
  const right = runtime.read(rightRef);
  if (!right.ok) return changeFailure(right.code, right.detail, right.remediationHint);
  const context = (await runtime.conflictContext?.()) ?? {};
  const lockClasses = resolveLockClassesRead(context.lockClasses).table;
  const repository = context.repository;
  const leftAt = context.storedWriteAt?.(leftRef);
  const rightAt = context.storedWriteAt?.(rightRef);
  const leftScope = compileContractScope({
    ref: leftRef,
    revision: left.document.revision,
    work: left.document.work,
    ...(lockClasses === undefined ? {} : { lockClasses }),
    ...(repository === undefined ? {} : { repository }),
    ...(leftAt === undefined ? {} : { storedWriteAt: leftAt }),
  });
  const rightScope = compileContractScope({
    ref: rightRef,
    revision: right.document.revision,
    work: right.document.work,
    ...(lockClasses === undefined ? {} : { lockClasses }),
    ...(repository === undefined ? {} : { repository }),
    ...(rightAt === undefined ? {} : { storedWriteAt: rightAt }),
  });
  const conflict = evaluateContractConflict(leftScope, rightScope);
  return { data: { arm: "contract-conflicts", ...conflict } };
};

const KIND_OF_PREFIX: Readonly<Record<string, string>> = {
  AC: "criterion",
  VFACT: "verified fact",
  DEC: "decision",
  OQ: "open question",
  PROOF: "proof obligation",
  TC: "test",
  PH: "phase",
  RSK: "risk",
  NG: "non-goal",
  API: "interface item",
};

const idsHandler = (
  runtime: ContractCommandRuntime,
  positionals: readonly string[],
): Record<string, unknown> => {
  const ref = positionals[1];
  if (!isChangeRef(ref)) return invocationFailure("contract ids requires: ids <ref>");
  const read = runtime.read(ref);
  if (!read.ok) return changeFailure(read.code, read.detail, read.remediationHint);
  const document = read.document;
  const statusById = new Map<string, string>();
  for (const decision of document.decisions.taken) statusById.set(decision.id, decision.status);
  // F-14: the home is the section that holds the item, not a prefix guess.
  const homeOf = (id: string): string => {
    if (document.criteria.some((item) => item.id === id)) return "criteria";
    if (document.facts.some((item) => item.id === id)) return "facts";
    if (document.decisions.taken.some((item) => item.id === id)) return "decisions";
    if (document.decisions.openQuestions.some((item) => item.id === id)) return "decisions";
    if (document.proofs.obligations.some((item) => item.id === id)) return "proofs";
    if (document.proofs.tests.some((item) => item.id === id)) return "proofs";
    if (document.work.phases.some((phase) => phase.id === id)) return "work";
    if (document.work.phases.some((phase) => phase.steps.some((step) => step.id === id))) {
      return "work";
    }
    if (document.flags.risks.some((item) => item.id === id)) return "flags";
    if (document.goal.nonGoals.some((item) => item.id === id)) return "goal";
    if (document.goal.scope.interfaces.some((item) => item.id === id)) return "goal";
    return "criteria";
  };
  // The minting revision is the write that recorded the identifier's current
  // content (N-8): a reused number follows the content across the whole history,
  // not the first record of a number that was later re-minted.
  const history = runtime.history(ref);
  const mintedAt = new Map<string, number>();
  for (const record of history) {
    for (const allocation of record.allocations ?? []) {
      mintedAt.set(allocation.id, record.revision);
    }
  }
  const mintingRevisionOf = (id: string): number => {
    const known = mintedAt.get(id);
    if (known !== undefined) return known;
    const home = homeOf(id);
    const first = history.find((record) => record.sections.includes(home));
    return first?.revision ?? document.revision;
  };
  const identifiers = collectContractIdentifiers(document).map((id) => {
    const prefix = id.includes("-S") ? "PH" : (id.split("-")[0] ?? "");
    return {
      id,
      kind: KIND_OF_PREFIX[prefix] ?? prefix,
      status: statusById.get(id) ?? "active",
      home: homeOf(id),
      revision: mintingRevisionOf(id),
    };
  });
  return {
    data: {
      arm: "contract",
      ref,
      file: read.file,
      revision: document.revision,
      identifiers,
      nextCommand: contractNextCommand({ verb: "set", changeRef: ref }),
    },
  };
};

/**
 * `contract add-batch <ref> --role <role> --from-file <writes.yaml>`
 * (GH-521 PH-05, API-8; AC-16). One call, one `contract.written` context
 * carrying every stored identifier, one commit; a failing operation applies
 * none.
 */
const addBatchHandler = async (
  runtime: ContractCommandRuntime,
  flags: Readonly<Record<string, string | true>>,
  positionals: readonly string[],
): Promise<Record<string, unknown>> => {
  const ref = positionals[1];
  const role = stringFlag(flags, "--role");
  const file = stringFlag(flags, "--from-file");
  if (!isChangeRef(ref) || role === undefined || file === undefined) {
    return invocationFailure(
      "contract add-batch requires: add-batch <ref> --role <role> --from-file <writes.yaml>",
    );
  }
  const text = runtime.readTextFile?.(file);
  if (text === undefined) {
    return invocationFailure(`the writes file ${file} is unreadable`);
  }
  const parsedYaml = runtime.parseYaml?.(text);
  if (parsedYaml === undefined || !parsedYaml.ok) {
    return changeFailure("change.schema.invalid", "the writes file does not parse");
  }
  const list = Array.isArray(parsedYaml.value)
    ? parsedYaml.value
    : isRecord(parsedYaml.value) && Array.isArray(parsedYaml.value.writes)
      ? parsedYaml.value.writes
      : undefined;
  if (list === undefined || list.length === 0) {
    return changeFailure(
      "change.schema.invalid",
      "the writes file carries a non-empty `writes` list",
    );
  }
  const operations: StateApplyOperation[] = [];
  for (const [index, entry] of list.entries()) {
    if (!isRecord(entry)) {
      return changeFailure("change.schema.invalid", `writes[${String(index)}] is a mapping`);
    }
    operations.push({ command: "contract add", role, fields: entry });
  }
  const outcome = await runtime.applyBatch?.({
    changeRef: ref,
    text: "",
    operations,
    messageKind: "contract.written",
  });
  if (outcome === undefined) {
    return invocationFailure("the state apply runtime is not composed");
  }
  if (!outcome.ok) return changeFailure(outcome.code, outcome.detail);
  return {
    arm: "contract",
    ref,
    role,
    operations: outcome.report.operations,
    revision: outcome.report.contractRevision,
    commitSha: outcome.report.commitSha,
    nextCommand: contractNextCommand({ verb: "add", changeRef: ref }),
  };
};

const VERBS = [
  "set",
  "add",
  "revise",
  "path-sync",
  "classify",
  "show",
  "ids",
  "conflicts",
  "add-batch",
] as const;

/** Build the `contract` command definition over the injected runtime. */
export const createContractCommandDefinition = (
  runtime: ContractCommandRuntime,
): CommandDefinition => ({
  flags: [
    "--from-file",
    "--from-diff",
    "--section",
    "--id",
    "--reason",
    "--finding",
    "--confirm",
    "--remove",
    "--paths",
    "--role",
    "--expect-revision",
    "--expect-generation",
    "--since-revision",
  ],
  requiresValue: [
    "--from-file",
    "--section",
    "--id",
    "--reason",
    "--finding",
    "--confirm",
    "--remove",
    "--paths",
    "--role",
    "--expect-revision",
    "--expect-generation",
    "--since-revision",
  ],
  positionals: { max: 3 },
  humanSuccess: true,
  humanText: (data) => {
    const conflicts = renderContractConflictsText(data);
    if (conflicts !== undefined) return conflicts;
    const show = renderContractShowText(data);
    if (show !== undefined) return show;
    const ids = renderContractIdsText(data);
    if (ids !== undefined) return ids;
    const form = renderContractFormText(data);
    if (form !== undefined) return form;
    const proposal = renderContractProposalText(data);
    if (proposal !== undefined) return proposal;
    if (typeof data === "object" && data !== null && "arm" in data) {
      const record = data as Record<string, unknown>;
      return `contract ${String(record.ref ?? "")} revision ${String(record.revision ?? "")} role ${String(record.role ?? "")} — next: ${String(record.nextCommand ?? "")}`;
    }
    return undefined;
  },
  handler: ({ flags, positionals }) => {
    const verb = positionals[0];
    if (verb === "set") return setHandler(runtime, flags, positionals);
    if (verb === "add") return addHandler(runtime, flags, positionals);
    if (verb === "add-batch") return addBatchHandler(runtime, flags, positionals);
    if (verb === "revise") return reviseHandler(runtime, flags, positionals);
    if (verb === "path-sync") return pathSyncHandler(runtime, flags, positionals);
    if (verb === "classify") return classifyHandler(runtime, flags, positionals);
    if (verb === "show") return showHandler(runtime, flags, positionals);
    if (verb === "ids") return idsHandler(runtime, positionals);
    if (verb === "conflicts") return conflictsHandler(runtime, positionals);
    return invocationFailure(`contract requires one of: ${VERBS.join(", ")}`);
  },
});

/**
 * The pure deterministic conflict-audit fold (GH-442 PH-01; DEC-02, DEC-04,
 * AC-02, AC-03, AC-05).
 *
 * Pure by construction: every landed change's stored-contract facts, diff read
 * result, repository identity, lock table and truncation count arrive as
 * values. No I/O, clock, randomness or environment access lives here, and the
 * fold writes nothing. The verdict of every pair is recomputed only through
 * the delivered `compileContractScope`/`evaluateContractConflict` engine —
 * the fold runs no second predictor.
 *
 * The fixed evaluation order (AC-02, DEC-04): peers sort by earliest stored
 * write, then lexicographic ref, then revision, exactly like the engine's own
 * scope order. Every discovered landed change classifies exactly once: a peer
 * whose stored facts are unreadable through the store reports
 * `store-unreadable`; a peer without a resolvable landed head reports
 * `landed-head-unavailable` (before contract readability, so a headless
 * record never masquerades as an unreadable contract); a peer whose stored
 * contract cannot be read reports `contract-unreadable`; a readable contract
 * whose Work section compiles to zero declared paths counts in
 * `withoutVerdict` with no row; a carrier whose pair data is incomplete
 * reports `diff-unavailable`; a resolvable read that yielded no changed paths
 * — on either side of the pair — reports the `empty-diff` absence (DEC-03),
 * never a fabricated zero-collision outcome; every other carrier carries
 * complete data. The audited change's own `doc/changes/**` folder is exempt
 * from its undeclared-drift list (RFIND-16) while a shared modified path
 * outside the exemption still counts. A predicted `serialize` whose actual
 * diffs share no modified path is a `falseSerialize` misprediction recorded
 * outside the rate; a predicted no-overlap row whose two landed diffs share a
 * path is a false parallel and enters the rate; predicted advisory overlap
 * rows are confirmed either way — the design-pack formula names only
 * undeclared paths and false parallels.
 */
import {
  RETRO_CONFLICT_AUDIT_SCHEMA_VERSION,
  type CompiledContractScope,
  type ContractConflictPayload,
  type LockClasses,
  type RetroConflictAuditAbsenceReason,
  type RetroConflictAuditCoverage,
  type RetroConflictAuditPeerRow,
  type RetroConflictAuditPayload,
  type RetroConflictDeclaredPathAudit,
  type RetroConflictFalseParallelPair,
} from "#contracts";
import {
  type ContractConflictPhase,
  compileContractScope,
  evaluateContractConflict,
} from "./contract-conflicts.js";
import { normalizeRepoPath, packageCovers } from "./plan-paths.js";

/** The audited change as the fold reads it: its stored contract is readable and its landed head is resolved. */
export type RetroConflictAuditAuditedChange = {
  readonly ref: string;
  readonly base: string;
  readonly landedHead: string;
  readonly revision?: number;
  readonly work: { readonly phases: readonly ContractConflictPhase[] };
  readonly storedWriteAt?: string;
  /** The bounded landed-diff read result; absent marks a `diff-unavailable` audited unit. */
  readonly changedPaths?: readonly string[];
  /** Paths the bounded diff read omitted beyond the declared cap. */
  readonly diffPathsOmitted?: number;
};

/** One discovered peer as the fold reads it. */
export type RetroConflictAuditPeerChange = {
  readonly ref: string;
  readonly revision?: number;
  /** The stored contract's Work section; absent marks a `contract-unreadable` peer. */
  readonly work?: { readonly phases: readonly ContractConflictPhase[] };
  readonly storedWriteAt?: string;
  /** The resolved landed head; absent marks a `landed-head-unavailable` peer. */
  readonly landedHead?: string;
  /** The bounded landed-diff read result; absent marks a `diff-unavailable` peer. */
  readonly changedPaths?: readonly string[];
  /** Paths the bounded diff read omitted beyond the declared cap. */
  readonly diffPathsOmitted?: number;
  /** The stored facts could not be read through the reachable store; checked before every other fact. */
  readonly storeUnreadable?: true;
};

/** Everything the audit fold reads for one invocation. */
export type RetroConflictAuditFoldInput = {
  readonly audited: RetroConflictAuditAuditedChange;
  readonly peers: readonly RetroConflictAuditPeerChange[];
  /** The merge-base lock table, stamped onto every compiled scope like the delivered engine. */
  readonly lockClasses?: LockClasses;
  /** The single current invocation repository identity. */
  readonly repository?: string;
  /** The counted discovery truncation. */
  readonly truncated?: number;
  /** Discovered landed records carrying no resolvable change ref; counted in the coverage census, never dropped (RFIND-14). */
  readonly refLessRecords?: number;
};

/** One complete peer row: the recorded prediction beside the actual shared paths. */
export type RetroConflictAuditVerdictRow = Extract<
  RetroConflictAuditPeerRow,
  { outcome: "confirmed" | "mispredicted" }
>;

const compareText = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0;

const sortedUnique = (values: readonly string[]): readonly string[] =>
  [...new Set(values)].sort(compareText);

/** The design-pack share rounded to 4 decimals, the delivered rounding convention. */
const round4 = (share: number): number => Math.round(share * 10_000) / 10_000;

const scopeOf = (
  ref: string,
  revision: number | undefined,
  work: { readonly phases: readonly ContractConflictPhase[] },
  storedWriteAt: string | undefined,
  lockClasses: LockClasses | undefined,
  repository: string | undefined,
): CompiledContractScope =>
  compileContractScope({
    ref,
    ...(revision === undefined ? {} : { revision }),
    work,
    ...(lockClasses === undefined ? {} : { lockClasses }),
    ...(repository === undefined ? {} : { repository }),
    ...(storedWriteAt === undefined ? {} : { storedWriteAt }),
  });

/** The fixed peer evaluation order: earliest stored write, then ref, then revision. */
const comparePeerOrder = (
  left: RetroConflictAuditPeerChange,
  right: RetroConflictAuditPeerChange,
): number => {
  const leftAt = left.storedWriteAt;
  const rightAt = right.storedWriteAt;
  if (leftAt !== undefined && rightAt !== undefined && leftAt !== rightAt) {
    return compareText(leftAt, rightAt);
  }
  if (leftAt !== undefined && rightAt === undefined) return -1;
  if (leftAt === undefined && rightAt !== undefined) return 1;
  const byRef = compareText(left.ref, right.ref);
  if (byRef !== 0) return byRef;
  return (left.revision ?? 0) - (right.revision ?? 0);
};

/** Paths both landed diffs modify, normalized and sorted. */
const sharedPathsOf = (left: readonly string[], right: readonly string[]): readonly string[] => {
  const rightPaths = new Set(right.map(normalizeRepoPath));
  return sortedUnique(left.map(normalizeRepoPath).filter((path) => rightPaths.has(path)));
};

/**
 * The declared-vs-actual drift (AC-03): a changed path is `undeclared` when no
 * declared path covers it; a declared-modify path is `unmodifiedDeclared`
 * when the diff touches no path it covers. The audited change's own
 * `doc/changes/**` folder (the `--<ref>--` folder convention the stored
 * contracts use) is exempt from `undeclared` — every stored contract writes
 * its own change folder (RFIND-16) — while the exemption never touches
 * `unmodifiedDeclared` (it reads the raw changed set) and never touches the
 * shared-path computation, so a collision on those paths still counts.
 */
const isOwnChangeFolderPath = (ref: string, path: string): boolean =>
  path.startsWith("doc/changes/") && path.includes(`--${ref}--`);

const declaredPathAuditOf = (
  ref: string,
  declared: CompiledContractScope,
  changedPaths: readonly string[],
): RetroConflictDeclaredPathAudit => {
  const changed = sortedUnique(changedPaths.map(normalizeRepoPath));
  const undeclared = sortedUnique(
    changed.filter(
      (changedPath) =>
        !isOwnChangeFolderPath(ref, changedPath) &&
        !declared.paths.some((entry) => packageCovers(entry.path, changedPath)),
    ),
  );
  const unmodifiedDeclared = sortedUnique(
    declared.paths
      .filter((entry) => entry.edit === "modify")
      .filter((entry) => !changed.some((changedPath) => packageCovers(entry.path, changedPath)))
      .map((entry) => entry.path),
  );
  return { undeclared, unmodifiedDeclared };
};

/** The closed outcome mapping: only no-collision predictions can be falsified by the landed diffs. */
const rowOutcomeOf = (
  prediction: ContractConflictPayload,
  actualSharedPaths: readonly string[],
): "confirmed" | "mispredicted" => {
  if (actualSharedPaths.length === 0) {
    return prediction.verdict === "serialize" ? "mispredicted" : "confirmed";
  }
  const predictedNoSharedPath =
    prediction.verdict === "parallel" &&
    prediction.conflictClass === "disjoint" &&
    prediction.reason === "no-overlap";
  return predictedNoSharedPath ? "mispredicted" : "confirmed";
};

const isFalseParallelRow = (row: RetroConflictAuditPeerRow): row is RetroConflictAuditVerdictRow =>
  row.outcome === "mispredicted" &&
  row.prediction.verdict === "parallel" &&
  row.prediction.conflictClass === "disjoint" &&
  row.prediction.reason === "no-overlap";

type PeerClassification =
  | { readonly kind: "row"; readonly row: RetroConflictAuditPeerRow }
  | { readonly kind: "withoutVerdict" };

/** Classify one peer in the fixed evaluation order (DEC-04). */
const classifyPeer = (
  peer: RetroConflictAuditPeerChange,
  auditedScope: CompiledContractScope,
  auditedChangedPaths: readonly string[] | undefined,
  lockClasses: LockClasses | undefined,
  repository: string | undefined,
): PeerClassification => {
  if (peer.storeUnreadable === true) {
    return {
      kind: "row",
      row: { outcome: "absence", ref: peer.ref, absenceReason: "store-unreadable" },
    };
  }
  if (peer.work !== undefined) {
    const peerScope = scopeOf(
      peer.ref,
      peer.revision,
      peer.work,
      peer.storedWriteAt,
      lockClasses,
      repository,
    );
    // A readable contract with zero declared paths carries no verdict to
    // audit: withoutVerdict with no row, regardless of head resolvability
    // (DEC-04).
    if (peerScope.paths.length === 0) return { kind: "withoutVerdict" };
  }
  if (peer.landedHead === undefined) {
    return {
      kind: "row",
      row: { outcome: "absence", ref: peer.ref, absenceReason: "landed-head-unavailable" },
    };
  }
  if (peer.work === undefined) {
    return {
      kind: "row",
      row: { outcome: "absence", ref: peer.ref, absenceReason: "contract-unreadable" },
    };
  }
  const peerScope = scopeOf(
    peer.ref,
    peer.revision,
    peer.work,
    peer.storedWriteAt,
    lockClasses,
    repository,
  );
  if (peer.changedPaths === undefined || auditedChangedPaths === undefined) {
    return {
      kind: "row",
      row: { outcome: "absence", ref: peer.ref, absenceReason: "diff-unavailable" },
    };
  }
  if (peer.changedPaths.length === 0 || auditedChangedPaths.length === 0) {
    return {
      kind: "row",
      row: { outcome: "absence", ref: peer.ref, absenceReason: "empty-diff" },
    };
  }
  const prediction = evaluateContractConflict(auditedScope, peerScope);
  const actualSharedPaths = sharedPathsOf(auditedChangedPaths, peer.changedPaths);
  return {
    kind: "row",
    row: {
      outcome: rowOutcomeOf(prediction, actualSharedPaths),
      ref: peer.ref,
      prediction: {
        verdict: prediction.verdict,
        conflictClass: prediction.conflictClass,
        lockClass: prediction.lockClass,
        reason: prediction.reason,
      },
      actualSharedPaths,
    },
  };
};

/**
 * Fold one invocation's audit inputs into the `delivery.retro.conflict-audit.v1`
 * payload. Deterministic: the same input always yields the same payload.
 */
export const retroConflictAuditFold = (
  input: RetroConflictAuditFoldInput,
): RetroConflictAuditPayload => {
  const auditedScope = scopeOf(
    input.audited.ref,
    input.audited.revision,
    input.audited.work,
    input.audited.storedWriteAt,
    input.lockClasses,
    input.repository,
  );
  const auditedChangedPaths =
    input.audited.changedPaths === undefined
      ? undefined
      : sortedUnique(input.audited.changedPaths.map(normalizeRepoPath));
  const auditedAbsenceReason: RetroConflictAuditAbsenceReason | undefined =
    input.audited.changedPaths === undefined
      ? "diff-unavailable"
      : input.audited.changedPaths.length === 0
        ? "empty-diff"
        : undefined;
  const declaredPathAudit =
    auditedChangedPaths === undefined || auditedChangedPaths.length === 0
      ? undefined
      : declaredPathAuditOf(input.audited.ref, auditedScope, auditedChangedPaths);

  const orderedPeers = [...input.peers].sort(comparePeerOrder);
  const rows: RetroConflictAuditPeerRow[] = [];
  let carriers = 0;
  let withoutVerdict = 0;
  if (auditedScope.paths.length > 0) carriers += 1;
  else withoutVerdict += 1;
  for (const peer of orderedPeers) {
    const classification = classifyPeer(
      peer,
      auditedScope,
      auditedChangedPaths,
      input.lockClasses,
      input.repository,
    );
    if (classification.kind === "withoutVerdict") {
      withoutVerdict += 1;
      continue;
    }
    rows.push(classification.row);
    if (
      classification.row.outcome !== "absence" ||
      classification.row.absenceReason === "landed-head-unavailable" ||
      classification.row.absenceReason === "diff-unavailable" ||
      classification.row.absenceReason === "empty-diff"
    ) {
      carriers += 1;
    }
  }

  const falseParallelRows = rows.filter(isFalseParallelRow);
  const falseSerialize = rows.filter(
    (row): row is RetroConflictAuditVerdictRow =>
      row.outcome === "mispredicted" && row.prediction.verdict === "serialize",
  ).length;
  const falseParallelPairs: RetroConflictFalseParallelPair[] = falseParallelRows.map((row) => ({
    peer: row.ref,
    sharedPaths: row.actualSharedPaths,
  }));
  const collisionPaths = sortedUnique([
    ...(declaredPathAudit?.undeclared ?? []),
    ...falseParallelPairs.flatMap((pair) => pair.sharedPaths),
  ]);

  const declarationUnits = declaredPathAudit === undefined ? 0 : 1;
  const undeclaredDriftUnits =
    declaredPathAudit !== undefined && declaredPathAudit.undeclared.length > 0 ? 1 : 0;
  const rowsWithCompleteData = rows.filter((row) => row.outcome !== "absence").length;
  const numerator = undeclaredDriftUnits + falseParallelRows.length;
  const denominator = declarationUnits + rowsWithCompleteData;
  const mispredictionRate = denominator === 0 ? null : round4(numerator / denominator);

  const coverage: RetroConflictAuditCoverage = {
    discovered: 1 + input.peers.length + (input.refLessRecords ?? 0),
    carriers,
    withoutVerdict,
    absenceRows: rows.filter((row) => row.outcome === "absence").length,
    truncated: input.truncated ?? 0,
    ...(input.refLessRecords === undefined || input.refLessRecords === 0
      ? {}
      : { refLessRecords: input.refLessRecords }),
  };
  const diffPathsOmitted =
    (input.audited.diffPathsOmitted ?? 0) +
    orderedPeers.reduce((sum, peer) => sum + (peer.diffPathsOmitted ?? 0), 0);

  return {
    schemaVersion: RETRO_CONFLICT_AUDIT_SCHEMA_VERSION,
    audited: {
      ref: input.audited.ref,
      base: input.audited.base,
      landedHead: input.audited.landedHead,
      ...(input.audited.revision === undefined ? {} : { contractRevision: input.audited.revision }),
    },
    ...(declaredPathAudit === undefined
      ? {
          auditedAbsenceReason:
            auditedAbsenceReason ?? ("diff-unavailable" as RetroConflictAuditAbsenceReason),
        }
      : { declaredPathAudit }),
    rows,
    coverage,
    falseSerialize,
    diffPathsOmitted,
    mispredictionRate,
    mispredicted: numerator !== 0,
    learningSignal: { collisionPaths, falseParallelPairs },
  };
};

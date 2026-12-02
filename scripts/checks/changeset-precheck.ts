#!/usr/bin/env bun
/**
 * The fast changeset pre-check.
 *
 * Classifies the delivery's changed paths through the shared classification
 * core and answers one of three verdicts before the gate battery is spawned:
 * `satisfied` (0), `missing-changeset` (1), or `cannot-classify` (2). It runs
 * no build, spawns no test runner, reads no network, and writes no file; the
 * only child processes are the bounded local git reads that produce the
 * changed-path set.
 *
 * The entry sits at the top level of `scripts/checks/` because the aggregate
 * invokes it by name (`scripts/checks/ci-topology.ts` requires that); the core
 * it imports lives one level down, where that scan does not look.
 */
import {
  BASE_ANCHOR,
  boundMessage,
  type ChangedPathRead,
  classifyChangedPaths,
  readChangedPaths,
  renderMissingChangesetMessage,
} from "./changeset/classification";

/** The three pre-check verdicts (`DM-3`). */
export type PrecheckVerdict = "satisfied" | "missing-changeset" | "cannot-classify";

/** One pre-check answer: the verdict, its exit code, and its message. */
export type PrecheckOutcome = {
  readonly verdict: PrecheckVerdict;
  readonly exitCode: 0 | 1 | 2;
  readonly message: string;
};

/** The parsed invocation: a base ref (defaulting to the shared anchor). */
export type ParsedArguments =
  | { readonly ok: true; readonly base: string }
  | { readonly ok: false; readonly detail: string };

/**
 * A reference as the message may print it (`NFR-3`): a value that looks like a
 * filesystem path is never echoed, because the pre-check's output carries no
 * absolute path.
 */
const displayValue = (value: string): string =>
  value.startsWith("/") || value.startsWith("~") ? "<ref>" : value;

/**
 * Parse the only accepted flag, `--base <ref>`. Everything else is a malformed
 * invocation; no bypass flag exists (`--skip`, `--force`, `--no-verify` are
 * all rejected as unrecognised). A path-like token is never echoed back.
 */
export const parseArguments = (arguments_: readonly string[]): ParsedArguments => {
  let base: string | undefined;
  for (let index = 0; index < arguments_.length; index += 1) {
    const token = arguments_[index];
    if (token !== "--base") {
      return {
        ok: false,
        detail: `unrecognised argument "${displayValue(String(token))}"; only --base <ref> is accepted`,
      };
    }
    if (base !== undefined) {
      return { ok: false, detail: "--base may be supplied only once" };
    }
    const value = arguments_[index + 1];
    if (value === undefined || value.length === 0) {
      return { ok: false, detail: "--base requires a base reference value" };
    }
    if (value.startsWith("-")) {
      return {
        ok: false,
        detail: `the --base value "${displayValue(value)}" is not a usable base reference`,
      };
    }
    base = value;
    index += 1;
  }
  return { ok: true, base: base ?? BASE_ANCHOR };
};

/** The evaluation's injectable changed-path read, so cases need no real git. */
export type EvaluateInput = {
  readonly base: string;
  readonly root?: string;
  readonly read?: () => ChangedPathRead;
};

/**
 * One `cannot-classify` answer (`DM-3`): the precondition, the remedy chosen for
 * that precondition, and a message bounded to the declared byte budget.
 */
const cannotClassify = (cause: string): PrecheckOutcome => ({
  verdict: "cannot-classify",
  exitCode: 2,
  message: boundMessage(`cannot-classify: ${cause}`),
});

/**
 * Evaluate one pre-check invocation, purely over its changed-path read.
 *
 * `cannot-classify` is never rendered as `satisfied` (`DEC-3`); a delivery with
 * at least one added changeset is satisfied on presence alone, and the message
 * carries no shape claim because shape is the release suite's rule. Each
 * precondition names its own remedy: a non-repository is a working-directory
 * error, an unresolvable base is a fetch error.
 */
export const evaluatePrecheck = (input: EvaluateInput): PrecheckOutcome => {
  const read = input.read ?? (() => readChangedPaths(input.root ?? process.cwd(), input.base));
  const result = read();
  if (result.kind === "not-a-repository") {
    return cannotClassify(
      "the current directory is not a repository; run the pre-check from the repository root",
    );
  }
  if (result.kind === "unresolvable-base") {
    const base = displayValue(result.base);
    const detail = result.detail.split(`"${result.base}"`).join(`"${base}"`);
    return cannotClassify(
      `${detail}; fetch it (git fetch ${base}) or name a resolvable base with --base <ref>`,
    );
  }
  const classification = classifyChangedPaths(result.changedPaths, result.addedChangesets);
  const changedCount = result.changedPaths.length;
  if (classification.changesetsAdded > 0) {
    return {
      verdict: "satisfied",
      exitCode: 0,
      message: `satisfied: ${String(classification.changesetsAdded)} changeset(s) added against ${input.base}, ${String(changedCount)} changed path(s)`,
    };
  }
  if (classification.classification === "documentation-only") {
    return {
      verdict: "satisfied",
      exitCode: 0,
      message: `satisfied: documentation-only, ${String(changedCount)} changed path(s); no changeset required`,
    };
  }
  return {
    verdict: "missing-changeset",
    exitCode: 1,
    message: renderMissingChangesetMessage(classification.releaseAffecting),
  };
};

const main = (): number => {
  const parsed = parseArguments(process.argv.slice(2));
  if (!parsed.ok) {
    process.stderr.write(
      `${boundMessage(`changeset-precheck: malformed invocation: ${parsed.detail}`)}\n`,
    );
    return 2;
  }
  const outcome = evaluatePrecheck({ base: parsed.base });
  const stream = outcome.exitCode === 0 ? process.stdout : process.stderr;
  stream.write(`${outcome.message}\n`);
  return outcome.exitCode;
};

if (import.meta.main) {
  process.exitCode = main();
}

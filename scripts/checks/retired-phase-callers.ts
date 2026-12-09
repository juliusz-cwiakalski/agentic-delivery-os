/**
 * The retired-family caller inventory (GH-436 AC-33, TC-33).
 *
 * The `phase` family is retired, not aliased (ODR-0008). This check reads the
 * live composed surface (the prompt-required set and the root help render) and
 * the four documented shell fallbacks, and reports any of them that still names
 * the retired family. Frozen history (a change folder, a superseded changeset, a
 * delivered decision record and a milestone snapshot pack) is never scanned.
 *
 * A definition under `.opencode/**` is PH-11's surface, so it is not this
 * check's; the live composed surface it owns is the program the entrypoint
 * builds.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { renderRootHelp } from "../../packages/cli/src/help";
import { PROMPT_REQUIRED_COMMANDS } from "../../packages/cli/src/help/prompt-required-commands";

export const RETIRED_FAMILY = "phase" as const;

/** The four documented shell fallbacks, which invoke no CLI verb at all. */
export const SHELL_FALLBACKS = [
  "scripts/deliver-ticket.sh",
  "scripts/batch-deliver.sh",
  "scripts/pm-liveness.sh",
  "scripts/ceo-loop.sh",
] as const;

/** A retired CLI verb invocation: a `phase list`, `phase complete` or `phase reopen`. */
export const RETIRED_INVOCATION = /\bphase\s+(?:list|complete|reopen)\b/u;

/**
 * A retired verb as an argv element a test hands the composed program, e.g.
 * `run(["phase", "complete", ...])`. The test corpus is required by DEC-34:
 * a retirement's caller inventory includes the test files that invoke it.
 */
export const TEST_RETIRED_INVOCATION = /(["'])phase\1\s*,\s*(["'])(?:list|complete|reopen)\2/u;

/**
 * A file that composes the delivered program is a live caller of the composed
 * surface. A test that mounts the internal command module directly (for the
 * retained `commit --phase` seam) is not the composed surface this check owns,
 * exactly as `.opencode/**` is PH-11's surface rather than this one's.
 */
export const PRODUCTION_COMPOSITION = /createProductionComposer|createProductionProjectsHarness/u;

/** The repository directory that carries the live test callers. */
export const TEST_CORPUS_DIRECTORY = "tests" as const;

/** Every TypeScript file under `tests/`, recursively; an absent tree is empty. */
const walkTypeScript = (directory: string): readonly string[] => {
  const files: string[] = [];
  let entries: string[];
  try {
    entries = readdirSync(directory);
  } catch {
    return files;
  }
  for (const name of entries) {
    const path = join(directory, name);
    let regular: boolean;
    try {
      regular = statSync(path).isFile();
    } catch {
      continue;
    }
    if (regular) {
      if (path.endsWith(".ts")) files.push(path);
      continue;
    }
    files.push(...walkTypeScript(path));
  }
  return files;
};

export type RetiredCallerFailure = {
  readonly id: string;
  readonly detail: string;
};

/** The live composed surface names the retired family. */
export const runRetiredPhaseCallers = (root = process.cwd()): readonly RetiredCallerFailure[] => {
  const failures: RetiredCallerFailure[] = [];
  if ((PROMPT_REQUIRED_COMMANDS as readonly string[]).includes(RETIRED_FAMILY)) {
    failures.push({ id: RETIRED_FAMILY, detail: "the prompt-required set still composes phase" });
  }
  // The frozen M1 `phase` page stays readable as reference text (DEC-20); only
  // the composed root and the prompt-required set are live.
  // A neutral brand: the check reads the family list, never the product name,
  // so no identity literal enters the build-side scan scope.
  const brand = {
    productName: "Product",
    binaryName: "binary",
    packageScope: "@example",
    environmentPrefix: "EXAMPLE_",
    configDirectoryName: ".example",
    stateDirectoryName: "state",
    mcpToolPrefix: "example_",
  } as never;
  const rootHelp = renderRootHelp(brand);
  if (rootHelp.split("\n").some((line) => line.startsWith(`  ${RETIRED_FAMILY}  `))) {
    failures.push({ id: RETIRED_FAMILY, detail: "root --help still lists the phase family" });
  }
  for (const script of SHELL_FALLBACKS) {
    let text: string;
    try {
      text = readFileSync(join(root, script), "utf8");
    } catch {
      failures.push({ id: script, detail: "the documented fallback is missing" });
      continue;
    }
    if (RETIRED_INVOCATION.test(text)) {
      failures.push({ id: script, detail: "the fallback invokes the retired phase family" });
    }
  }
  // DEC-34: the caller inventory includes the test files that invoke the retired
  // command, so the corpus includes `tests/`. Only a file that composes the
  // delivered program is a live caller of the composed surface; a test that
  // mounts the internal command module directly is not this check's surface.
  for (const file of walkTypeScript(join(root, TEST_CORPUS_DIRECTORY))) {
    let text: string;
    try {
      text = readFileSync(file, "utf8");
    } catch {
      continue;
    }
    if (!PRODUCTION_COMPOSITION.test(text)) continue;
    if (TEST_RETIRED_INVOCATION.test(text)) {
      failures.push({
        id: relative(root, file),
        detail: "the production-composed test invokes the retired phase family",
      });
    }
  }
  return failures;
};

if (import.meta.main) {
  const failures = runRetiredPhaseCallers();
  for (const failure of failures) process.stderr.write(`${failure.id}: ${failure.detail}\n`);
  process.exitCode = failures.length > 0 ? 1 : 0;
}

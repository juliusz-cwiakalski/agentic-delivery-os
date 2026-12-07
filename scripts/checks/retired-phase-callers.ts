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
import { readFileSync } from "node:fs";
import { join } from "node:path";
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
  return failures;
};

if (import.meta.main) {
  const failures = runRetiredPhaseCallers();
  for (const failure of failures) process.stderr.write(`${failure.id}: ${failure.detail}\n`);
  process.exitCode = failures.length > 0 ? 1 : 0;
}

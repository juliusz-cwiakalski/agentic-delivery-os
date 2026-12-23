/**
 * Help/guide coverage matrix (GH-242 F-9, NFR-5).
 *
 * The static inventory declares the prompt-required commands and the reference
 * pages they must have. The check fails when a command is missing a page, when
 * a page lacks `--help`/`--version`, or when the inventory itself drifts from
 * the prompt-required set.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { allHelpEntries, type HelpEntry } from "../../packages/cli/src/help";
import { PROMPT_REQUIRED_COMMANDS } from "../../packages/cli/src/help/prompt-required-commands";

export const COVERAGE_PATH = "tests/fixtures/help-guide/coverage.json";
const PAGE_ROOT = "doc/planning/oss-tooling/milestones/m1/commands";
const M2_PAGE_ROOT = "doc/planning/oss-tooling/milestones/m2/commands";
const M4_PAGE_ROOT = "doc/planning/oss-tooling/milestones/m4/commands";
const M6_PAGE_ROOT = "doc/planning/oss-tooling/milestones/m6/commands";

export type CoverageInventory = {
  readonly schemaVersion: string;
  readonly referencePages: readonly string[];
  readonly commands: readonly string[];
  readonly targets?: readonly CoverageTarget[];
};

/**
 * One discoverable target (GH-478): a family, the phrase a caller types, and the
 * option tokens the family entry must declare for it. The phrase is checked in
 * the exact one-segment family entry and in the page `pageFor(family)` resolves.
 */
export type CoverageTarget = {
  readonly family: string;
  readonly phrase: string;
  readonly requires: readonly string[];
};

export type CoverageFailure = {
  readonly id: string;
  readonly detail: string;
};

/**
 * The per-command reference-page root (GH-288 DEC-13): a family documents itself
 * in its own milestone's page root, so an M2 page serves an M2 command while
 * every M1 snapshot page stays byte-unchanged.
 */
const pageFor = (command: string): string => {
  if (command === "verify") return `${PAGE_ROOT}/verify-change.md`;
  if (command === "projects") return `${M2_PAGE_ROOT}/projects.md`;
  if (command === "repos") return `${M2_PAGE_ROOT}/repos.md`;
  if (command === "events") return `${M2_PAGE_ROOT}/events.md`;
  if (command === "board") return `${M2_PAGE_ROOT}/board.md`;
  if (command === "steer") return `${M2_PAGE_ROOT}/steer.md`;
  if (command === "supervise") return `${M2_PAGE_ROOT}/supervise.md`;
  if (command === "ceremony") return `${M2_PAGE_ROOT}/ceremony.md`;
  if (command === "retro") return `${M2_PAGE_ROOT}/retro.md`;
  if (command === "metrics") return `${M2_PAGE_ROOT}/metrics.md`;
  // GH-346: a new family documents itself in its own milestone root; the M1
  // snapshot root must never serve it.
  if (command === "install") return `${M4_PAGE_ROOT}/install.md`;
  // GH-348: the loop family documents itself in the same M4 root; the M1
  // snapshot root must never serve it.
  if (command === "loop") return `${M4_PAGE_ROOT}/loop.md`;
  // GH-416: the lane-push command documents itself in the M4 root.
  if (command === "push") return `${M4_PAGE_ROOT}/push.md`;
  // GH-412: the sync command documents itself in the M4 root.
  if (command === "sync") return `${M4_PAGE_ROOT}/sync.md`;
  // GH-408: the live product and clone families document themselves in the
  // M4 root; the M1 snapshot root must never serve them.
  if (command === "products") return `${M4_PAGE_ROOT}/products.md`;
  if (command === "clones") return `${M4_PAGE_ROOT}/clones.md`;
  // GH-434: the typed working-state and decisions families are new, so they
  // document themselves in their own M6 root; the M1 state-layer snapshot page
  // stays byte-unchanged.
  if (command === "state") return `${M6_PAGE_ROOT}/state.md`;
  if (command === "decisions") return `${M6_PAGE_ROOT}/decisions.md`;
  // GH-435: the contract family documents itself in the same M6 root.
  if (command === "contract") return `${M6_PAGE_ROOT}/contract.md`;
  // GH-435: the preflight documents itself in the same M6 root.
  if (command === "preflight") return `${M6_PAGE_ROOT}/preflight.md`;
  // GH-436: the context-bundle family documents itself in the same M6 root.
  if (command === "context") return `${M6_PAGE_ROOT}/context.md`;
  // GH-436: the step and workflow families document themselves in the M6 root.
  if (command === "step") return `${M6_PAGE_ROOT}/step.md`;
  if (command === "workflow") return `${M6_PAGE_ROOT}/workflow.md`;
  // GH-436: the review family documents itself in the M6 root.
  if (command === "review") return `${M6_PAGE_ROOT}/review.md`;
  // GH-437: the obligation mutation family documents itself in the M6 root.
  if (command === "obligation") return `${M6_PAGE_ROOT}/obligation.md`;
  // GH-521: the message composition family documents itself in the M6 root.
  if (command === "message") return `${M6_PAGE_ROOT}/message.md`;
  // GH-438: the evidence vault family documents itself in the M6 root.
  if (command === "evidence") return `${M6_PAGE_ROOT}/evidence.md`;
  // GH-546: the archive recovery family documents itself in the M6 root.
  if (command === "archive") return `${M6_PAGE_ROOT}/archive.md`;
  return `${PAGE_ROOT}/${command}.md`;
};

/**
 * The rendered text a target phrase may appear in (GH-478): every usage line,
 * every option declaration joined with its description, and every example,
 * newline-joined.
 */
const joinedHelpText = (entry: HelpEntry): string =>
  [
    ...entry.usage,
    ...entry.options.map(([flag, description]) => `${flag} ${description}`),
    ...entry.examples,
  ].join("\n");

/** The declared option token: the flag portion before any value placeholder. */
const optionToken = (declaration: string): string => declaration.trim().split(/\s+/)[0] ?? "";

/** The exact family entry: one segment, equal to the family name. */
const familyEntryFor = (helpEntries: readonly HelpEntry[], family: string): HelpEntry | undefined =>
  helpEntries.find((entry) => entry.path.length === 1 && entry.path[0] === family);

export const runHelpGuideCoverage = (
  root = process.cwd(),
  helpEntries: readonly HelpEntry[] = allHelpEntries(),
): readonly CoverageFailure[] => {
  const read = (relative: string): string => readFileSync(join(root, relative), "utf8");
  const inventory = JSON.parse(read(COVERAGE_PATH)) as CoverageInventory;
  const failures: CoverageFailure[] = [];

  for (const command of PROMPT_REQUIRED_COMMANDS) {
    if (!inventory.commands.includes(command)) {
      failures.push({ id: command, detail: "missing from the coverage inventory" });
      continue;
    }
    const page = pageFor(command);
    let text: string;
    try {
      text = read(page);
    } catch {
      failures.push({ id: command, detail: `missing reference page ${page}` });
      continue;
    }
    if (!text.includes("--help")) failures.push({ id: command, detail: `${page} lacks --help` });
    if (!text.includes("--version")) {
      failures.push({ id: command, detail: `${page} lacks --version` });
    }
    if (!inventory.referencePages.includes(page)) {
      failures.push({ id: command, detail: `${page} missing from referencePages` });
    }
  }

  for (const command of inventory.commands) {
    if (!(PROMPT_REQUIRED_COMMANDS as readonly string[]).includes(command)) {
      failures.push({ id: command, detail: "inventory names a non-prompt-required command" });
    }
  }
  const entry = "doc/planning/oss-tooling/milestones/m1/commands/entrypoint.md";
  if (!inventory.referencePages.includes(entry)) {
    failures.push({ id: "entrypoint", detail: "missing entrypoint reference page" });
  }

  for (const target of inventory.targets ?? []) {
    const { family, phrase, requires } = target;
    const id = `${family}: ${phrase}`;
    const familyEntry = familyEntryFor(helpEntries, family);
    if (familyEntry === undefined) {
      failures.push({
        id,
        detail: `family ${family}: no exact one-segment help entry declares the ${phrase} target`,
      });
      continue;
    }
    if (!joinedHelpText(familyEntry).includes(phrase)) {
      failures.push({
        id,
        detail: `family ${family}: help entry lacks the phrase ${phrase}`,
      });
    }
    const tokens = new Set(familyEntry.options.map(([flag]) => optionToken(flag)));
    for (const token of requires) {
      if (!tokens.has(token)) {
        failures.push({
          id,
          detail: `family ${family}: help entry lacks the required option token ${token} for ${phrase}`,
        });
      }
    }
    const targetPage = pageFor(family);
    let pageText: string;
    try {
      pageText = read(targetPage);
    } catch {
      failures.push({
        id,
        detail: `family ${family}: missing reference page ${targetPage} for ${phrase}`,
      });
      continue;
    }
    if (!pageText.includes(phrase)) {
      failures.push({
        id,
        detail: `family ${family}: reference page ${targetPage} lacks the phrase ${phrase}`,
      });
    }
  }
  return failures;
};

const isMain = (): boolean => {
  const entry = process.argv[1];
  return entry !== undefined && import.meta.url === pathToFileURL(entry).href;
};

if (isMain()) {
  const failures = runHelpGuideCoverage();
  for (const failure of failures) process.stderr.write(`${failure.id}: ${failure.detail}\n`);
  if (failures.length > 0) {
    process.stderr.write(`help-guide-coverage: ${failures.length} failure(s)\n`);
    process.exitCode = 1;
  } else {
    process.stdout.write("help-guide-coverage: all prompt-required commands covered\n");
  }
}

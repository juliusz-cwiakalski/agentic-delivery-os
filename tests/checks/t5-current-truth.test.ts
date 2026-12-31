/**
 * TC-14 (GH-438 AC-14, PROOF-14) — the reconciled current truth, the CLI
 * prompt-required set, the prompts, the generated plugin, the help entries and
 * the reference pages describe the shipped verification-evidence surfaces.
 *
 * Each current-truth page is judged by the phrases it must carry and by a
 * control with its first phrase stripped, so a page that silently loses the
 * truth fails by name.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { allHelpEntries } from "../../packages/cli/src/help";
import { PROMPT_REQUIRED_COMMANDS } from "../../packages/cli/src/help/prompt-required-commands";

const ROOT = process.cwd();
const read = (relative: string): string => readFileSync(join(ROOT, relative), "utf8");

const M6_ROOT = "doc/planning/oss-tooling/milestones/m6/commands";

type Page = {
  readonly path: string;
  readonly phrases: readonly string[];
};

/** The reconciled current-truth pages, each with the truth it must state. */
const PAGES: readonly Page[] = [
  {
    path: "doc/spec/features/feature-contract.md",
    phrases: [
      "A proof obligation is a structured contract, not a bare test reference",
      "`obligationGuardIssues`",
      "is refused `change.schema.invalid` or `change.obligation.unpinned` naming the field and identifier",
      "When `security` or `data` is active, an `acceptance-author` phase must precede every coder phase in phase-array order, `PH-<nn>` id order and transitive declared dependencies",
      "`acceptancePhaseOrderViolation`",
      "Declared acceptance test paths are the acceptance-author phase paths intersected with `proofs.tests` paths",
      "any identity other than `acceptance-author` — the default `coder` included — that writes or commits one is refused naming the path and identity",
    ],
  },
  {
    path: "doc/spec/features/feature-preflight.md",
    phrases: [
      "every obligation passes the obligation guard (observable, predicate, method, notProven, expectedOnBase, requiredForMerge and the method-matching test or command slot) and every criterion has at least one `proofs` entry",
      "A malformed or unpinned obligation is a `coverage` miss naming the obligation field and identifier.",
      "the contract's acceptance-author phase must precede every coder phase in array order, id order and transitive dependencies",
      "`obligationGuardIssues`",
      "`acceptancePhaseOrderViolation`",
      "The `obligations` check is a miss `change.obligation.unpinned` or `change.schema.invalid` naming the obligation field and identifier",
    ],
  },
  {
    path: "doc/spec/features/feature-verify-gates.md",
    phrases: [
      "The closed status vocabulary is `PASS`, `FAIL`, `ERROR`, `FLAKY`, `SKIPPED`, `NOT_APPLICABLE`, `STALE` and `WAIVED`.",
      "The closed red kinds are `assertion-failure`, `missing-symbol`, `unresolved-import`, `harness-error` and `environment`; only `assertion-failure` is red.",
      "a retry keeps every earlier attempt in the record, so a failed attempt followed by a passing retry classifies `FLAKY` rather than a silent `PASS`.",
      "The base leg resolves the merge base against the base ref (default `main-tools`), materializes the merge-base tree by digest",
      "the candidate leg runs on the merge candidate.",
      "Only `owner`, `pm` and `ceo` may approve",
      "A `WAIVED` obligation is never rendered `PASS`",
      "an expired waiver leaves the obligation unproven.",
      "Its closed categories are `test`, `import`, `test-config`, `ci-workflow` and `command`.",
      "a touch of a CI workflow or test configuration file opens an owner gate with no default",
      "`obligation mutate <ref> --id PROOF-<nn> [--fault-set <name>] [--removal] --role reviewer` is reviewer-only",
      "with `--removal`, it reverts the change's changed source files and declared phase-level paths in the copy to the merge base",
      "A survived mutation is reported as a material coverage finding",
      "The evidence vault lives under `<project state root>/evidence/`, beside telemetry and never inside a worktree",
      "a closed trust level of `claimed`, `tool-observed` or `independently-verified`",
      "A body is retained 90 days after closeout by default",
      "The vault adds no state record kind, schema version or migration",
      "the host-level evidence vault with eight verbs (`put`, `show`, `get`, `list`, `keep`, `archive`, `unpack`, `export`)",
      "the deterministic `delivery.evidence.package.v1` JSON+base64 package",
      "the closed kinds including `video`",
      "`get --out` raw-byte retrieval",
      "byte-for-byte unpack restore",
      "recorded verdict additionally goes through the #93 test-execution evidence gate",
    ],
  },
  {
    path: "doc/spec/features/feature-quality-gates-and-pr.md",
    phrases: [
      "**Test-execution evidence gate (#93):**",
      "Green requires the aggregate command to exit zero without timing out, parsable test-execution counts showing at least one executed test, selected not greater than executed (no partial run), zero failed, and every `requiredForMerge` proof obligation to be a fresh `PASS` on the current merge candidate with an available vault evidence body.",
      "every violation names the obligation id and evidence reference.",
      "a missing or stale body, an expired or missing waiver and any obligation status other than `PASS` refuse green",
      "resolves the effective bound from `verify.quality-gates-bound-ms` or the host's recorded green verdict-pass non-timed-out run durations",
      "a repeated same-verdict run at an unchanged head appends no second `gate.outcome` event (a later different verdict at that head supersedes the earlier one and appends)",
    ],
  },
  {
    path: "doc/spec/features/feature-workflow-family.md",
    phrases: [
      "`dod` requires `gatesGreen`, `criteriaProved`, `docsReconciled`, `findingsClosed` and `ownerGatesCleared`",
      "every `requiredForMerge` obligation must be a fresh `PASS` on the current merge candidate, tree and environment with an available vault evidence body and an attempted non-stale base leg, or an authorized unexpired `WAIVED` exception.",
      "an unattempted base leg is shown as `UNATTEMPTED` with its reason and never silently accepted.",
      "has its owner gates materialized with `blockers sync <ref>` and signed by the owner",
    ],
  },
  {
    path: "doc/spec/features/feature-brief.md",
    phrases: [
      "When the composition supplies recorded obligation readings, the brief also carries `definitionOfDone`",
      "An obligation is proven only by a fresh `PASS` on the current merge candidate, tree and environment with an available vault evidence body and an attempted non-stale base leg, or by an authorized unexpired `WAIVED` exception",
      'an unattempted base leg (`status: "UNATTEMPTED"` with its reason) leaves it unproven',
      "A `WAIVED` exception is never rendered as `PASS`",
      "| Definition of done | The change brief proof view (`definitionOfDone`)",
    ],
  },
  {
    path: "doc/spec/features/feature-verify-change-and-exit-taxonomy.md",
    phrases: [
      "does not evaluate recorded obligation runs, waivers or the evidence vault",
      "The definition-of-done proof view over recorded `gate.run` obligation statuses is the workflow `dod` guard and `brief change` surface",
      "| Recorded obligation status | The `gate.run` status (fresh `PASS` with an available evidence body and attempted base leg, or authorized unexpired `WAIVED`)",
    ],
  },
  {
    path: "doc/spec/features/feature-plan-schema.md",
    phrases: [
      "validation applies the shared acceptance phase-order guard: an `acceptance-author` phase must precede every coder phase in array order, `PH-<nn>` id order and transitive `dependsOn`",
      "**Security/data acceptance ordering:** a contract-projected plan with active `security` or `data` whose acceptance-author phase does not precede every coder phase in array order, id order and transitive",
      "| Acceptance phase-order guard | The shared `security`/`data` rule that an `acceptance-author` phase precedes every coder phase in array order, `PH-<nn>` id order and declared dependencies",
    ],
  },
  {
    path: "doc/spec/features/feature-agents-and-commands.md",
    phrases: [
      "**Verification-evidence prompt boundaries (F-17):**",
      "`@acceptance-author` runs only for a `security` or `data` change, writes its criteria through `contract add --role acceptance-author` and its acceptance tests first inside the declared acceptance test path, records the acceptance base leg once with `obligation run <ref> --leg base --scope acceptance`",
      "a coder edit or commit touching that declared path is refused naming the path.",
      "`@contract-author` authors the guarded proof obligations and declares the acceptance-author phase ahead of every coder phase; it never writes recorded statuses, legs, watchlists, waivers or evidence into the contract.",
      "`@coder` hands a non-coder executor phase to its executor (`@acceptance-author` when `security` or `data` is active), runs `obligation run <ref> --leg candidate`",
      "records a failure mode (`FAIL`, `ERROR`, `FLAKY`, `SKIPPED`, `STALE` or `WAIVED`) as not `PASS`",
      "`@reviewer` requests `--fault-set` or `--removal` mutation through `obligation mutate`",
      "reports an owner gate without clearing it, and records a survived mutation as a material `coverage` finding.",
      "`@pm` records the `#93` execution-evidence gate through `verify gates <ref> --quality-gates`",
      "as a `gate.run` event (`WAIVED` is never `PASS` and an expired waiver leaves the obligation unproven)",
      "`evidence put` is tool-only; the vault is host-level under the configured project state root, each body is retained 90 days after closeout unless pinned, and a missing or expired body is reported absent and never green.",
      "The generated Claude Code plugin mirrors every boundary.",
    ],
  },
  {
    path: "doc/spec/features/feature-state-layer.md",
    phrases: [
      "**Host-level evidence vault is not a state record:**",
      "the verification evidence vault is a host-level directory `<project state root>/evidence/` under the configured project state root beside telemetry, never inside a worktree.",
      "keyed by stable repository id, qualified change id (`<repositoryId>:<changeRef>`), attempt/run id and content hash",
      "a closed trust level (`claimed`, `tool-observed`, `independently-verified`; default `claimed`, never upgraded by having a body).",
      "A body is retained 90 days after closeout unless `evidence keep` pins it by PM or CEO",
      "The vault adds no state record kind, schema version, derived document, routing row or migration",
      "The family serves eight verbs (`put`, `show`, `get`, `list`, `keep`, `archive`, `unpack`, `export`) over the closed kinds `evidence`, `test-execution` and `video` (default `evidence`)",
      "`archive` and `export` write the deterministic self-contained `delivery.evidence.package.v1` JSON package with base64 bodies sorted by content-hash ref while refusing existing and vault-internal destinations",
      "`get --out` writes verified raw bytes outside the vault root with the same destination refusals",
      "`unpack` validates and restores every record metadata field and body byte-for-byte into a same-identity target vault idempotently",
      "| `evidence/<repositoryId>/<changeRef>/` | the host-level verification evidence vault",
      "the additive computed `verdict` (`pass` or `fail`; timed-out runs carry `fail`)",
      "The file is created with mode `0600`",
      "sampling the latest five green verdict-pass non-timed-out durations with positive finite `elapsedMs` and skipping failed, timed-out and legacy verdict-less records",
    ],
  },
  {
    path: "doc/spec/features/feature-capsule.md",
    phrases: [
      "delivery.capsule.event.v5",
      "the v1, v2, v3 and v4 envelopes stay readable",
      "seventeen closed event kinds",
      "eight closed writer identities",
      "| `archive.created` | `outcome` |",
      "archive.created",
      "| `gate.run` | `subject`, `leg`, `tree`, `command`, `status`, `counts`, `durationMs`, `environment`, `evidence` |",
      "A `gate.run` event is the audit fact of one obligation run, mutation leg or waiver",
      "The eight optional `gate.outcome` keys are the five provenance keys",
      "plus the lifecycle quality-gates recorder's `elapsedMs` (the aggregate run's elapsed milliseconds) and `steps`",
      "The five optional provenance gate.outcome keys are the outcome's provenance, and waitSeconds is a wait record, not provenance.",
      "the `gateSet:verdict` event key means a repeated same-verdict run at an unchanged head keeps the key and appends no second event, while a later different verdict at that head supersedes the earlier one and appends its own event",
      "append one `gate.run` event under the `verify` writer",
    ],
  },
  {
    path: "doc/spec/features/feature-delivery-lifecycle.md",
    phrases: [
      "the host-level evidence vault with its eight verbs (`put`, `show`, `get`, `list`, `keep`, `archive`, `unpack`, `export`)",
      "the deterministic `delivery.evidence.package.v1` package, the closed kinds including `video`, destination refusals, `get --out` raw-byte retrieval and byte-for-byte unpack restore",
    ],
  },
  {
    path: "doc/spec/features/feature-cli-entrypoint.md",
    phrases: [
      "`PROMPT_REQUIRED_COMMANDS` is the exact set the entrypoint composes — forty-four families",
      "`message` (forty-first), `evidence` (forty-second), `doctor` (forty-third) and `archive` (forty-fourth and last)",
      "`review` is the thirty-ninth, `obligation` the fortieth, `message` the forty-first, `evidence` the forty-second, `doctor` the forty-third and `archive` the forty-fourth and last",
      "| `obligation` | `run`, `mutate` |",
      "| `evidence` | `put`, `show`, `get`, `list`, `keep`, `archive`, `unpack`, `export` |",
      "| `archive` | `retry`, `backfill` |",
      "the mounted host-level `evidence` vault family (`put`, `show`, `get`, `list`, `keep`, `archive`, `unpack`, `export`) with the closed kinds including `video`, the deterministic `delivery.evidence.package.v1` package, `get --out`, destination refusals and byte-for-byte unpack restore",
      "Prompt-required membership of `obligation` as the fortieth family, of `evidence` as the forty-second and of `doctor` as the forty-third after `message`",
      "Prompt-required membership of `archive` as the forty-fourth and last family after `doctor`",
    ],
  },
  {
    path: "doc/00-index.md",
    phrases: [
      "the forty-four-family prompt-required set — the forty-family prompt-required set through `obligation` plus `message`, `evidence`, `doctor` and `archive` last",
      "[`obligation` command reference](planning/oss-tooling/milestones/m6/commands/obligation.md)",
      "[`evidence` command reference](planning/oss-tooling/milestones/m6/commands/evidence.md)",
      "the eight verbs `put` (tool-only), `show`, `get` (including `--out` raw-byte retrieval), `list`, `keep` (PM or CEO), `archive`, `unpack` and `export`, the closed kinds including `video`, the deterministic `delivery.evidence.package.v1` package, byte-for-byte unpack restore",
      "[`archive` command reference](planning/oss-tooling/milestones/m6/commands/archive.md)",
      "[Archive Landed Changes](spec/features/feature-archive.md)",
      "the `gate.run` verification record and the `archive.created` archive record under capsule schema v5",
    ],
  },
  {
    path: "doc/overview/glossary.md",
    phrases: [
      "| Evidence vault | The host-level store at `<configured project state root>/evidence/`",
      "The family serves eight verbs (`put`, `show`, `get`, `list`, `keep`, `archive`, `unpack`, `export`), accepts the closed kinds `evidence`, `test-execution` and `video` (default `evidence`)",
      "the deterministic self-contained `delivery.evidence.package.v1` JSON package with base64 bodies sorted by content-hash ref while refusing existing and vault-root destinations",
      "restores every record metadata field and body byte-for-byte with idempotent `unpack`",
      "retrieves verified raw bytes with `get --out` with the same destination refusals",
      "| Evidence trust level |",
      "| Execution-evidence gate (#93) |",
      "| Proof obligation |",
      "| Obligation guard |",
      "| Obligation leg |",
      "| Red kind |",
      "| Watchlist owner gate |",
      "| Obligation waiver |",
      "| Definition of done (obligation rule) |",
      "| Mutation | `obligation mutate`",
      "forty-four families: the forty families through `obligation`",
      "followed by `message` (forty-first), `evidence` (forty-second), `doctor` (forty-third) and `archive` (forty-fourth and last).",
      "| Archive tag |",
    ],
  },
  {
    path: "doc/planning/oss-tooling/cli-command-registry.md",
    phrases: [
      "GH-438 adds `obligation run`, `obligation mutate --removal` and the `evidence` family",
      "GH-443 grows the `evidence` family to eight verbs (`put`, `show`, `get`, `list`, `keep`, `archive`, `unpack`, `export`) with `get --out` raw-byte retrieval, the closed `video` kind and the deterministic `delivery.evidence.package.v1` package",
      "GH-546 adds the `archive` family (`retry` and `backfill`) as the forty-fourth and last prompt-required family after `doctor`",
      "| `ados obligation` | The obligation run and mutation family",
      "| `ados evidence` | The host-level evidence vault family with eight verbs",
      "| `ados archive` | The archive tag recovery family",
      "`obligation` | `run <ref>`, `mutate` | `mutate` delivered by GH-437; `run` and `mutate --removal` delivered by GH-438",
      "`evidence` | `put`, `show`, `get`, `list`, `keep`, `archive`, `unpack`, `export` | delivered by GH-438; GH-443 adds `archive`, `unpack`, `export`, `get --out` raw-byte output and the closed `video` kind",
      "`archive` | `retry <ref>`, `backfill --since <date or ref> [--apply]` | delivered by GH-546",
    ],
  },
];

/** The lifecycle prompts that state one verification-evidence boundary. */
const PROMPT_PAGES: readonly Page[] = [
  {
    path: ".opencode/agents/acceptance-author.md",
    phrases: [
      "an acceptance-author phase precedes every coder phase in phase-array and dependency order",
      "`jaiship obligation run <workItemRef> --leg base --scope acceptance`",
      "the closed statuses are PASS, FAIL, ERROR, FLAKY, SKIPPED, NOT_APPLICABLE, STALE and WAIVED, and only an assertion-failure red is a red",
      "a coder write or commit touching one is refused naming the path",
    ],
  },
  {
    path: ".opencode/agents/coder.md",
    phrases: [
      "never edit or commit a declared acceptance test path",
      "`jaiship obligation run <workItemRef> --leg candidate [--id PROOF-<nn>]`",
      "`jaiship evidence show|get|list`",
      "only a fresh PASS on the merge candidate is PASS; FAIL, ERROR, FLAKY, SKIPPED, STALE and WAIVED are not PASS, only an assertion-failure red is a red, and a retry keeps earlier failures.",
    ],
  },
  {
    path: ".opencode/agents/reviewer.md",
    phrases: [
      "`jaiship obligation mutate <workItemRef> --id PROOF-<nn> [--fault-set <name>] --role reviewer`",
      "`jaiship obligation mutate <workItemRef> --id PROOF-<nn> --removal --role reviewer`",
      "a CI workflow or test configuration touch opens an owner gate with no default until the owner signs and the signature is recorded as an event",
      "A survived mutation is a material coverage finding",
      "WAIVED is never PASS and an expired waiver leaves the obligation unproven",
    ],
  },
  {
    path: ".opencode/agents/pm.md",
    phrases: [
      "a required criterion is proved only by a fresh PASS on the current merge candidate, tree and environment or an authorized unexpired WAIVED exception",
      "WAIVED is never PASS",
      "the vault is host-level under the configured state root beside telemetry, never in a worktree",
      "`jaiship blockers answer <workItemRef> PROOF-<nn> --waiver --reason <text> --expires <YYYY-MM-DD> --role <owner|pm|ceo>`",
      "`jaiship evidence keep <workItemRef> <evidence-ref> --role <pm|ceo>`",
      "an owner gate clears only after the owner's recorded answer or signature event",
    ],
  },
  {
    path: ".opencode/agents/contract-author.md",
    phrases: [
      "recorded statuses, legs, watchlists, waivers and evidence stay out of the contract",
      "a bare test reference is refused",
      "an acceptance-author phase with `executor: acceptance-author` precedes every coder phase",
    ],
  },
];

/** The generated plugin path for one prompt source path. */
const generatedPromptPath = (sourcePath: string): string =>
  sourcePath.replace(/^\.opencode\//u, ".ados-claude/");

/** The phrases a page is missing; empty means the page states the truth. */
const missingPhrases = (text: string, phrases: readonly string[]): readonly string[] =>
  phrases.filter((phrase) => !text.includes(phrase));

describe("TC-14 current truth describes the shipped verification-evidence surfaces", () => {
  for (const page of PAGES) {
    test(`${page.path} states its declared truth`, () => {
      const text = read(page.path);
      expect(missingPhrases(text, page.phrases)).toEqual([]);
    });
  }

  test("the predicates are non-vacuous: stripping one phrase fails the page by name", () => {
    for (const page of PAGES) {
      const stripped = page.phrases[0] ?? "";
      const control = read(page.path).split(stripped).join("");
      const missing = missingPhrases(control, page.phrases);
      expect(missing, page.path).toEqual([stripped]);
    }
  });

  for (const page of PROMPT_PAGES) {
    test(`${page.path} and its generated plugin state the verification-evidence boundary`, () => {
      for (const path of [page.path, generatedPromptPath(page.path)]) {
        expect(missingPhrases(read(path), page.phrases), path).toEqual([]);
      }
    });
  }

  test("the prompt-required set is forty-four families with obligation, message, evidence, doctor and archive last", () => {
    expect(PROMPT_REQUIRED_COMMANDS).toHaveLength(44);
    expect(PROMPT_REQUIRED_COMMANDS[39]).toBe("obligation");
    expect(PROMPT_REQUIRED_COMMANDS[40]).toBe("message");
    expect(PROMPT_REQUIRED_COMMANDS[41]).toBe("evidence");
    expect(PROMPT_REQUIRED_COMMANDS[42]).toBe("doctor");
    expect(PROMPT_REQUIRED_COMMANDS[43]).toBe("archive");
    expect(PROMPT_REQUIRED_COMMANDS.indexOf("obligation")).toBe(39);
    expect(PROMPT_REQUIRED_COMMANDS.indexOf("message")).toBe(40);
    expect(PROMPT_REQUIRED_COMMANDS.indexOf("evidence")).toBe(41);
    expect(PROMPT_REQUIRED_COMMANDS.indexOf("doctor")).toBe(42);
    expect(PROMPT_REQUIRED_COMMANDS.indexOf("archive")).toBe(43);
    expect(PROMPT_REQUIRED_COMMANDS.filter((name) => name === "evidence")).toHaveLength(1);
    expect(PROMPT_REQUIRED_COMMANDS.filter((name) => name === "message")).toHaveLength(1);
    expect(PROMPT_REQUIRED_COMMANDS.filter((name) => name === "obligation")).toHaveLength(1);
    expect(PROMPT_REQUIRED_COMMANDS.filter((name) => name === "doctor")).toHaveLength(1);
    expect(PROMPT_REQUIRED_COMMANDS.filter((name) => name === "archive")).toHaveLength(1);
  });

  test("help entries, reference pages and the coverage inventory match the shipped surfaces", () => {
    const obligation = allHelpEntries().find((entry) => entry.path.join(" ") === "obligation");
    expect(obligation?.seeAlso).toEqual([`${M6_ROOT}/obligation.md`]);
    expect(obligation?.usage.join("\n")).toContain("obligation run");
    expect(obligation?.usage.join("\n")).toContain("obligation mutate");
    expect(obligation?.usage.join("\n")).toContain("--removal");

    const evidence = allHelpEntries().find((entry) => entry.path.join(" ") === "evidence");
    expect(evidence?.seeAlso).toEqual([`${M6_ROOT}/evidence.md`]);
    const evidenceUsage = evidence?.usage.join("\n") ?? "";
    for (const verb of [
      "evidence put",
      "evidence show",
      "evidence get",
      "evidence list",
      "evidence keep",
      "evidence archive",
      "evidence unpack",
      "evidence export",
    ]) {
      expect(evidenceUsage).toContain(verb);
    }
    for (const flag of ["--out", "--to", "--from", "--kind"]) {
      expect(evidenceUsage).toContain(flag);
    }

    const inventory = JSON.parse(read("tests/fixtures/help-guide/coverage.json")) as {
      readonly commands: readonly string[];
      readonly referencePages: readonly string[];
    };
    expect(inventory.commands).toHaveLength(44);
    expect(inventory.commands.at(-5)).toBe("obligation");
    expect(inventory.commands.at(-4)).toBe("message");
    expect(inventory.commands.at(-3)).toBe("evidence");
    expect(inventory.commands.at(-2)).toBe("doctor");
    expect(inventory.commands.at(-1)).toBe("archive");
    expect(inventory.referencePages).toContain(`${M6_ROOT}/obligation.md`);
    expect(inventory.referencePages).toContain(`${M6_ROOT}/evidence.md`);
    expect(inventory.referencePages).toContain(`${M6_ROOT}/archive.md`);

    const obligationPage = `${M6_ROOT}/obligation.md`;
    const evidencePage = `${M6_ROOT}/evidence.md`;
    const archivePage = `${M6_ROOT}/archive.md`;
    expect(existsSync(join(ROOT, obligationPage))).toBe(true);
    expect(existsSync(join(ROOT, evidencePage))).toBe(true);
    expect(existsSync(join(ROOT, archivePage))).toBe(true);
    expect(
      missingPhrases(read(obligationPage), [
        "`obligation run`",
        "`obligation mutate`",
        "`--leg base`",
        "`--leg candidate`",
        "`--removal`",
        "`PASS`, `FAIL`, `ERROR`, `FLAKY`, `SKIPPED`, `NOT_APPLICABLE`,",
        "`STALE` and `WAIVED`; only an `assertion-failure` red is red.",
        "`gate.run` capsule event",
      ]),
    ).toEqual([]);
    expect(
      missingPhrases(read(evidencePage), [
        "evidence put",
        "evidence show",
        "evidence get",
        "evidence list",
        "evidence keep",
        "evidence archive",
        "evidence unpack",
        "evidence export",
        "`claimed`, `tool-observed` or `independently-verified`",
        "A body is kept for 90 days after",
        "never inside a worktree",
        "audit facts stay in the change's capsule `gate.run` events",
        "delivery.evidence.package.v1",
        "`evidence`, `test-execution` and `video`",
        "`state.write.failed`",
        "`change.schema.invalid`",
        "`change.ref.unresolved`",
        "`state.store.torn`",
        "--out",
        "--to",
        "--from",
      ]),
    ).toEqual([]);
    expect(
      missingPhrases(read(archivePage), [
        "jaiship archive retry <ref> [--json]",
        "jaiship archive backfill --since <date or ref> [--apply] [--json]",
        "`--apply`",
        "archive/**",
        "without moving an existing tag",
        "40 pages of 25",
      ]),
    ).toEqual([]);
  });

  test("TC-05 (GH-443) the eight-verb vault, package format, video kind and refusals are pinned", () => {
    const evidencePage = read(`${M6_ROOT}/evidence.md`);
    expect(evidencePage).toContain("ados_distribution: redistributable");
    expect(evidencePage).not.toContain("five verbs");
    for (const phrase of [
      "evidence put",
      "evidence show",
      "evidence get",
      "evidence list",
      "evidence keep",
      "evidence archive",
      "evidence unpack",
      "evidence export",
      "delivery.evidence.package.v1",
      "`evidence`, `test-execution` and `video`",
      "byte-for-byte",
      "idempotent",
      "`state.write.failed`",
      "`change.schema.invalid`",
      "`change.ref.unresolved`",
      "`state.store.torn`",
      "--out",
      "--to",
      "--from",
      "--help",
      "--version",
    ]) {
      expect(evidencePage).toContain(phrase);
    }

    const registry = read("doc/planning/oss-tooling/cli-command-registry.md");
    expect(registry).not.toContain(
      "`evidence` | `put`, `show`, `get`, `list`, `keep` | delivered by GH-438",
    );
    expect(registry).toContain(
      "`evidence` | `put`, `show`, `get`, `list`, `keep`, `archive`, `unpack`, `export` | delivered by GH-438; GH-443 adds `archive`, `unpack`, `export`, `get --out` raw-byte output and the closed `video` kind",
    );
    expect(registry).toContain("GH-443 grows the `evidence` family to eight verbs");

    const entrypoint = read("doc/spec/features/feature-cli-entrypoint.md");
    expect(entrypoint).not.toContain("| `evidence` | `put`, `show`, `get`, `list`, `keep` |");
    expect(entrypoint).toContain(
      "| `evidence` | `put`, `show`, `get`, `list`, `keep`, `archive`, `unpack`, `export` |",
    );

    const inventory = JSON.parse(read("tests/fixtures/help-guide/coverage.json")) as {
      readonly commands: readonly string[];
    };
    expect(inventory.commands).toHaveLength(44);
    expect(inventory.commands[41]).toBe("evidence");
  });
});

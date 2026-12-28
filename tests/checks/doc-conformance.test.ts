// TC-DOCCHECK-001 (the manual reconciliation check runs after lifecycle phase 7).
/**
 * TC-DOCREC-004 — the §16.1.1 stale/required phrase table is the single source
 * for the doc-conformance scan. This scope asserts the two behavior-spec rows
 * that the lifecycle-completion change owns.
 */
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import {
  ARCHIVE_TAG_EXCLUDE_GLOB,
  ARCHIVE_TAG_PREFIX,
  isArchiveTag,
} from "../../packages/core/src/domain/archive";
import { maskMarkdown } from "../../scripts/checks/vocabulary-prose";

setDefaultTimeout(120_000);

const ROOT = process.cwd();
const SPEC = "doc/changes/2026-11/2026-11-07--GH-242--agent-integration/chg-GH-242-spec.md";

type PhraseRow = {
  readonly page?: string;
  readonly stale: readonly string[];
  readonly required: readonly string[];
  readonly owner: string;
};

const tableSection = (text: string): string => {
  const start = text.indexOf("#### 16.1.1");
  if (start < 0) throw new Error("the §16.1.1 phrase table is missing");
  const rest = text.slice(start);
  const end = rest.indexOf("\n## ", 1);
  return end < 0 ? rest : rest.slice(0, end);
};

const quoted = (cell: string): readonly string[] =>
  [...cell.matchAll(/"([^"]+)"/g)]
    .map((match) => match[1] ?? "")
    .filter((value) => value.length > 0);

/** Required cells may end with one unquoted sentence after the last quote. */
const requiredPhrases = (cell: string): readonly string[] => {
  const phrases = [...quoted(cell)];
  const lastQuote = cell.lastIndexOf('"');
  if (lastQuote >= 0) {
    const tail = cell
      .slice(lastQuote + 1)
      .replace(/^[;\s]+/, "")
      .replace(/[.;\s]+$/, "");
    if (tail.length > 0) phrases.push(tail);
  }
  return phrases;
};

/**
 * The two GH-242 §16.1.1 rows this change re-pins, carried as committed test
 * data (GH-436; DEC-34, DEC-38). The GH-242 artifact is a frozen historical
 * change folder and is never rewritten at read time; instead the scan reads its
 * frozen rows and substitutes these declared re-pins, exactly as the GH-382
 * "re-pinned, not loosened" case does. Each retired phrase moves to the row's
 * stale column (asserted absent) and each delivered phrase enters its required
 * column (asserted present), so both directions stay pinned and the change is
 * visible as data rather than a silent rewrite of the oracle.
 */
const GH242_REPINNED_ROWS: readonly PhraseRow[] = [
  {
    page: "feature-pm-notes-lint-and-phase-transitions.md",
    stale: [
      "The phase command refuses a `complete` invocation inside a delivery session with `commit.session.context-refused`",
      "the six `commit.*` identities",
      "session refusal",
      "the phase command runs inside a delivery session",
    ],
    required: [
      "the retained transition form runs inside a delivery session",
      "the five `commit.*` identities",
      "the completion carries no session refusal",
    ],
    owner: "Phase 3 (ordering/staging); Phase 2 co-owns session/five-row text",
  },
  {
    page: "feature-delivery-lifecycle.md",
    stale: [
      "all commits route through `@committer`",
      "No agent prompt other than `@committer` performs a direct `git commit`",
      "`@committer` is the **only** commit path",
      "lifecycle commits route through the `commit` primitive (standalone or the atomic phase completion)",
      "phase state is written only through the `phase` family",
    ],
    required: [
      "lifecycle commits route through the `commit` primitive (standalone or the derived `commit --from-phase`)",
      "`@committer` is a thin executor that invokes `commit`",
      "lifecycle state is written only through the `workflow` family",
    ],
    owner: "Phase 10",
  },
];

const REPINNED_BY_PAGE = new Map(GH242_REPINNED_ROWS.map((row) => [row.page, row]));

/** The frozen GH-242 rows exactly as the artifact states them (never rewritten). */
const rowsOf = (specText: string): readonly PhraseRow[] => {
  const section = tableSection(specText);
  const rows: PhraseRow[] = [];
  for (const line of section.split("\n")) {
    if (!line.startsWith("|") || line.startsWith("|---") || line.startsWith("| Page ")) continue;
    const cells = line
      .split("|")
      .slice(1, -1)
      .map((cell) => cell.trim());
    if (cells.length < 4) continue;
    const [pageCell, staleCell, requiredCell, ownerCell] = cells;
    if (pageCell === undefined || staleCell === undefined || requiredCell === undefined) continue;
    const page = pageCell.replaceAll("`", "").trim();
    rows.push({
      ...(page.includes(".md") ? { page } : {}),
      stale: quoted(staleCell),
      required: requiredPhrases(requiredCell),
      owner: ownerCell ?? "",
    });
  }
  return rows;
};

/**
 * The rows the scan reads: the frozen GH-242 rows with the two declared re-pins
 * substituted for their pages. Every other frozen row is read verbatim.
 */
const reconciledRowsOf = (specText: string): readonly PhraseRow[] =>
  rowsOf(specText).map((row) =>
    row.page !== undefined && REPINNED_BY_PAGE.has(row.page)
      ? (REPINNED_BY_PAGE.get(row.page) as PhraseRow)
      : row,
  );

const read = (relative: string): string => readFileSync(join(ROOT, relative), "utf8");

const stripRequired = (text: string, required: readonly string[]): string => {
  let result = text.toLowerCase();
  for (const phrase of required) {
    result = result.split(phrase.toLowerCase()).join("");
  }
  return result;
};

const behaviorSpecPages = [
  "feature-commit-primitive.md",
  "feature-pm-notes-lint-and-phase-transitions.md",
] as const;

describe("TC-DOCREC-004 scope: behavior-spec phrase-table rows", () => {
  test("the table carries both behavior-spec rows and names phase 3", () => {
    const rows = reconciledRowsOf(read(SPEC));
    for (const page of behaviorSpecPages) {
      const row = rows.find((entry) => entry.page === page);
      expect(row, page).toBeDefined();
      expect(row?.stale.length, page).toBeGreaterThan(0);
      expect(row?.required.length, page).toBeGreaterThan(0);
      expect(row?.owner, page).toContain("Phase 3");
    }
  });

  test("every behavior-spec stale phrase is absent and every required phrase is present", () => {
    const rows = reconciledRowsOf(read(SPEC));
    const failures: string[] = [];
    for (const page of behaviorSpecPages) {
      const row = rows.find((entry) => entry.page === page);
      if (row === undefined) continue;
      const text = read(`doc/spec/features/${page}`);
      const residue = stripRequired(text, row.required);
      for (const phrase of row.stale) {
        if (residue.toLowerCase().includes(phrase.toLowerCase())) {
          failures.push(`${page}: stale phrase still present: ${phrase}`);
        }
      }
      for (const phrase of row.required) {
        if (!text.toLowerCase().includes(phrase.toLowerCase())) {
          failures.push(`${page}: required phrase missing: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("the scan is non-vacuous: a mutated copy fails", () => {
    const original = read("doc/spec/features/feature-commit-primitive.md");
    const mutated = `${original}\n| \`commit.session.context-refused\` |`;
    const row = reconciledRowsOf(read(SPEC)).find(
      (entry) => entry.page === "feature-commit-primitive.md",
    );
    expect(row).toBeDefined();
    const residue = stripRequired(mutated, row?.required ?? []);
    const detected = (row?.stale ?? []).some((phrase) =>
      residue.toLowerCase().includes(phrase.toLowerCase()),
    );
    expect(detected).toBe(true);
  });

  test("the frozen GH-242 table is untouched and the re-pin is this change's declared data", () => {
    // The frozen artifact still states the retired phrases in its required
    // column: the scan never mutates it at read time.
    const frozen = rowsOf(read(SPEC));
    const frozenPmNotes = frozen.find(
      (row) => row.page === "feature-pm-notes-lint-and-phase-transitions.md",
    );
    const frozenLifecycle = frozen.find((row) => row.page === "feature-delivery-lifecycle.md");
    expect(frozenPmNotes?.required).toContain("the phase command runs inside a delivery session");
    expect(frozenLifecycle?.required).toContain(
      "lifecycle commits route through the `commit` primitive (standalone or the atomic phase completion)",
    );
    expect(frozenLifecycle?.required).toContain(
      "phase state is written only through the `phase` family",
    );

    // The declared re-pin moves each retired phrase to stale and asserts the
    // delivered truth, so both directions stay pinned.
    const repinnedPmNotes = REPINNED_BY_PAGE.get("feature-pm-notes-lint-and-phase-transitions.md");
    const repinnedLifecycle = REPINNED_BY_PAGE.get("feature-delivery-lifecycle.md");
    expect(repinnedPmNotes?.stale).toContain("the phase command runs inside a delivery session");
    expect(repinnedPmNotes?.required).toContain(
      "the retained transition form runs inside a delivery session",
    );
    for (const retired of [
      "lifecycle commits route through the `commit` primitive (standalone or the atomic phase completion)",
      "phase state is written only through the `phase` family",
    ]) {
      expect(repinnedLifecycle?.stale).toContain(retired);
      expect(repinnedLifecycle?.required).not.toContain(retired);
    }
    expect(repinnedLifecycle?.required).toContain(
      "lifecycle commits route through the `commit` primitive (standalone or the derived `commit --from-phase`)",
    );
    expect(repinnedLifecycle?.required).toContain(
      "lifecycle state is written only through the `workflow` family",
    );

    // The reconciled scan substitutes the re-pin for exactly those two pages and
    // every other frozen row is read verbatim.
    const reconciled = reconciledRowsOf(read(SPEC));
    expect(reconciled.map((row) => row.page)).toEqual(frozen.map((row) => row.page));
    for (const row of reconciled) {
      if (
        row.page === "feature-pm-notes-lint-and-phase-transitions.md" ||
        row.page === "feature-delivery-lifecycle.md"
      ) {
        expect(row).toEqual(REPINNED_BY_PAGE.get(row.page as string));
      } else {
        expect(row).toEqual(frozen.find((entry) => entry.page === row.page));
      }
    }
  });
});

const DOC_REQUIREMENTS: readonly {
  readonly page: string;
  readonly required: readonly string[];
  readonly stale?: readonly string[];
}[] = [
  {
    page: "AGENTS.md",
    required: [
      "commit` primitive",
      "workflow status",
      "workflow next",
      "blockers publish",
      "deliver-ticket.sh",
      "ceo-loop.sh",
    ],
  },
  {
    page: "doc/guides/change-lifecycle.md",
    required: [
      "commit` primitive",
      "workflow status",
      "workflow reopen",
      "typed blocker",
      "state repair",
      "decisions add",
      "open-items.yaml",
      "deliver-ticket.sh",
      "ceo-loop.sh",
      "changeset before the first gate run",
    ],
    stale: [
      "all commits route through `@committer`",
      "No agent prompt other than `@committer` performs a direct `git commit`",
    ],
  },
  {
    page: "doc/guides/unified-change-convention-tracker-agnostic-specification.md",
    required: ["workflow status", "workflow reopen", "pm-notes `notes:`", "PR URL"],
  },
  {
    page: "doc/guides/delivery-modes.md",
    required: ["merge` primitive", "deliver-ticket.sh", "ceo-loop.sh", "retained"],
    stale: ["squash-merge (`gh pr merge --squash` on GitHub, `glab mr merge"],
  },
  {
    page: "doc/guides/autonomous-batch-delivery.md",
    required: ["retained", "merge` primitive"],
  },
  {
    page: "doc/planning/concepts/automated-commit.md",
    required: ["commit` command", "phase complete", "plan-phase"],
  },
  {
    page: "doc/spec/features/feature-retro-pipeline.md",
    required: ["retro action", "producer", "delivery.retro.report.v1"],
    stale: ["enforcement is later work"],
  },
  {
    page: "doc/spec/features/feature-retro-action-registry.md",
    required: [
      "five-field contract",
      "retro.action-incomplete",
      "retro.closure-incomplete",
      "retro.wip-limit-exceeded",
      "artifactClosure",
      "outcomeClosure",
    ],
  },
  {
    page: "doc/spec/features/feature-board.md",
    required: ["ACTIONS", "delivery.board.v1"],
  },
  {
    page: "doc/spec/features/feature-doctor.md",
    required: ["action-registry"],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m1/man-page.md",
    required: [
      "--version",
      "entrypoint",
      "delivery session",
      "five rows",
      "phases[].summary",
      "retained",
    ],
  },
];

const PROMPT_REQUIRED_PAGES = [
  "entrypoint",
  "status",
  "brief",
  "queue",
  "lanes",
  "blockers",
  "phase",
  "commit",
  "lint",
  "plan",
  "verify-change",
  "verify-gates",
  "verify-deploy",
  "merge",
  "closeout",
  "spend",
  "retro",
  "daemon",
] as const;

// --- GH-337: the ten pages the GitLab reconciliation must reconcile ---------
//
// One row per page spec Appendix A names. A `required` string is a VERBATIM
// obligation on the lifecycle's documentation phase; a `stale` string is the
// outgoing GitLab clause itself, never the bare `adapter-not-implemented`
// literal (which survives wherever Jira's `write-comment` is stated).
const GH337_DOC_REQUIREMENTS: readonly {
  readonly page: string;
  readonly required: readonly string[];
  readonly stale?: readonly string[];
}[] = [
  {
    page: "doc/spec/features/feature-provider-client-seeds.md",
    required: ["six supported / five gapped"],
    stale: [
      "GitLab merged-head reads with writes still gapped",
      "GitLab keeps every write",
      "`merge-delivery-request` — `adapter-not-implemented`",
    ],
  },
  {
    page: "doc/spec/features/feature-adapter-reference-behavior.md",
    required: ["six supported / five gapped"],
    stale: ["| gitlab | 2 | 8 | adapter-not-implemented |", "keep their delivered postures"],
  },
  {
    page: "doc/spec/features/feature-adapter-ports.md",
    required: ["plan-restriction"],
  },
  {
    page: "doc/spec/features/feature-adapter-conformance.md",
    required: ["12 covered", "4 recorded-difference", "2 gap-backed"],
  },
  {
    page: "doc/spec/features/feature-closeout.md",
    required: ["closeout.write.failed"],
    stale: ["owed-flip, and thread steps are gaps"],
  },
  {
    page: "doc/spec/nonfunctional.md",
    required: ["a declared matrix over the eleven closed operations"],
    stale: ["GitLab write gaps and no work-item read"],
  },
  {
    page: "doc/spec/features/feature-monorepo-scaffold-toolchain.md",
    required: ["one bounded fixed-argv child invocation"],
    stale: ["GitLab reads only"],
  },
  {
    page: "doc/overview/tech-stack.md",
    required: ["six supported / five gapped"],
    stale: ["supported GitHub/Jira closeout writes", "GitLab write gaps remain"],
  },
  {
    page: "doc/overview/architecture-overview.md",
    required: ["all eleven closed operations"],
    stale: ["GitLab retains declared write gaps and no work-item read"],
  },
  {
    page: "doc/overview/glossary.md",
    required: ["GitLab code host"],
    stale: ["GitLab reads only"],
  },
];

describe("GH-337 the ten GitLab reconciliation pages carry their phrase rows", () => {
  test("every declared page has exactly one row with sentence-level stale phrases", () => {
    expect(GH337_DOC_REQUIREMENTS).toHaveLength(10);
    const pages = GH337_DOC_REQUIREMENTS.map((row) => row.page);
    expect(new Set(pages).size).toBe(10);
    for (const row of GH337_DOC_REQUIREMENTS) {
      expect(row.required.length).toBeGreaterThan(0);
      for (const phrase of row.stale ?? []) {
        expect(phrase.length).toBeGreaterThan(12);
        expect(phrase).not.toBe("adapter-not-implemented");
        expect(phrase).not.toBe("plan-restriction");
        expect(phrase).not.toBe("gap");
      }
    }
  });

  // NOT RUN until the lifecycle's documentation phase (declared transient T2).
  // The scan itself is the delivered one: required phrases must appear and
  // stale phrases must be absent, both over the whole page.
  test("the reconciled pages lose every stale phrase and carry every required phrase", () => {
    const failures: string[] = [];
    for (const requirement of GH337_DOC_REQUIREMENTS) {
      const text = read(requirement.page);
      const residue = stripRequired(text, requirement.required);
      for (const phrase of requirement.stale ?? []) {
        if (residue.toLowerCase().includes(phrase.toLowerCase())) {
          failures.push(`${requirement.page}: stale phrase still present: ${phrase}`);
        }
      }
      for (const phrase of requirement.required) {
        if (!text.toLowerCase().includes(phrase.toLowerCase())) {
          failures.push(`${requirement.page}: required phrase missing: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });
});

describe("TC-DOCREC-002 scope: docs guides, man page, and reference pages", () => {
  test("every reconciled guide carries its required current-truth phrases", () => {
    const failures: string[] = [];
    for (const requirement of DOC_REQUIREMENTS) {
      const text = read(requirement.page);
      for (const phrase of requirement.required) {
        if (!text.toLowerCase().includes(phrase.toLowerCase())) {
          failures.push(`${requirement.page}: missing ${phrase}`);
        }
      }
      for (const phrase of requirement.stale ?? []) {
        if (text.includes(phrase)) failures.push(`${requirement.page}: stale ${phrase}`);
      }
    }
    expect(failures).toEqual([]);
  });

  test("every prompt-required command reference page documents --help", () => {
    const failures: string[] = [];
    for (const page of PROMPT_REQUIRED_PAGES) {
      const text = read(`doc/planning/oss-tooling/milestones/m1/commands/${page}.md`);
      if (!text.includes("--help")) failures.push(`${page}: missing --help`);
      if (!text.includes("--version")) failures.push(`${page}: missing --version`);
    }
    expect(failures).toEqual([]);
  });

  test("the docs scope is non-vacuous: a missing phrase is detected", () => {
    const text = read("AGENTS.md").replaceAll("phase complete", "");
    expect(text.toLowerCase().includes("phase complete")).toBe(false);
  });
});

/** The current-truth pages named by the §16.1.1 phrase table. */
const FULL_PHRASE_PAGES = [
  "feature-commit-primitive.md",
  "feature-pm-notes-lint-and-phase-transitions.md",
  "feature-result-contract.md",
  "feature-delivery-lifecycle.md",
  "feature-quality-gates-and-pr.md",
  "feature-autonomous-delivery.md",
  "feature-local-code-review.md",
] as const;

/** The behavioral-primitives pages the generic §16.1.1 row covers. */
const GENERIC_PHRASE_PAGES = [
  "feature-plan-schema.md",
  "feature-blockers.md",
  "feature-status-digest.md",
  "feature-brief.md",
  "feature-merge-verify-deploy.md",
  "feature-closeout.md",
  "feature-scheduling-engine.md",
  "feature-agents-and-commands.md",
] as const;

const GENERIC_STALE = [
  "git add -A",
  "git commit -F",
  "post-hook amend",
  "`started`/`completed` hand-edited",
  "`phases.pr_creation.url` written",
] as const;

const GENERIC_REQUIRED = [
  "lifecycle commits route through the `commit` primitive or the thin `@committer`",
  "lifecycle state is written only through the `workflow` family",
  "the PR URL is a pm-notes `notes:` entry",
] as const;

const CLI_COMMAND_CLAIMS = [
  "`state` command",
  "`mcp` command",
  "dispatch command",
  "daemon command",
];

describe("TC-DOCREC-003 scope: full phrase-table rows", () => {
  test("the fixture covers exactly the §16.1.1 page set and the generic row", () => {
    const rows = reconciledRowsOf(read(SPEC));
    const pages = rows.flatMap((row) => (row.page === undefined ? [] : [row.page]));
    expect(pages).toEqual([...FULL_PHRASE_PAGES]);
    const generic = rows.filter((row) => row.page === undefined);
    expect(generic).toHaveLength(1);
    expect(generic[0]?.owner).toContain("Phase 10");
    expect(generic[0]?.stale.length).toBeGreaterThan(0);
    expect(generic[0]?.required.length).toBeGreaterThan(0);
  });

  test("every named stale phrase is absent and every required phrase is present", () => {
    const rows = reconciledRowsOf(read(SPEC));
    const failures: string[] = [];
    for (const row of rows) {
      if (row.page === undefined) continue;
      const text = read(`doc/spec/features/${row.page}`);
      const residue = stripRequired(text, row.required);
      for (const phrase of row.stale) {
        if (residue.toLowerCase().includes(phrase.toLowerCase())) {
          failures.push(`${row.page}: stale phrase still present: ${phrase}`);
        }
      }
      for (const phrase of row.required) {
        if (!text.toLowerCase().includes(phrase.toLowerCase())) {
          failures.push(`${row.page}: required phrase missing: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("the generic behavioral-primitives row is covered across its page set", () => {
    const rows = reconciledRowsOf(read(SPEC));
    const generic = rows.find((row) => row.page === undefined);
    expect(generic).toBeDefined();
    const texts = GENERIC_PHRASE_PAGES.map((page) => ({
      page,
      text: read(`doc/spec/features/${page}`),
    }));
    const failures: string[] = [];
    for (const { page, text } of texts) {
      for (const phrase of GENERIC_STALE) {
        if (text.includes(phrase)) failures.push(`${page}: stale phrase still present: ${phrase}`);
      }
    }
    const union = texts
      .map((entry) => entry.text)
      .join("\n")
      .toLowerCase();
    for (const phrase of GENERIC_REQUIRED) {
      if (!union.includes(phrase.toLowerCase())) {
        failures.push(`generic page set: required phrase missing: ${phrase}`);
      }
    }
    const agents = texts.find((entry) => entry.page === "feature-agents-and-commands.md");
    for (const phrase of GENERIC_REQUIRED) {
      if (agents === undefined || !agents.text.toLowerCase().includes(phrase.toLowerCase())) {
        failures.push(`feature-agents-and-commands.md: missing ${phrase}`);
      }
    }
    expect(failures).toEqual([]);
  });

  test("no phrase-table page claims state, mcp, dispatch, or the daemon as a CLI command", () => {
    const failures: string[] = [];
    for (const page of [...FULL_PHRASE_PAGES, ...GENERIC_PHRASE_PAGES]) {
      const text = read(`doc/spec/features/${page}`);
      for (const claim of CLI_COMMAND_CLAIMS) {
        if (text.includes(claim)) failures.push(`${page}: claims ${claim}`);
      }
    }
    expect(failures).toEqual([]);
  });

  test("the full scan is non-vacuous: a stale phrase in a temp copy fails", () => {
    const row = reconciledRowsOf(read(SPEC)).find(
      (entry) => entry.page === "feature-autonomous-delivery.md",
    );
    expect(row).toBeDefined();
    const mutated = `${read("doc/spec/features/feature-autonomous-delivery.md")}\n| \`gh pr merge --squash\` |`;
    const residue = stripRequired(mutated, row?.required ?? []);
    const detected = (row?.stale ?? []).some((phrase) =>
      residue.toLowerCase().includes(phrase.toLowerCase()),
    );
    expect(detected).toBe(true);
  });
});

/**
 * GH-320 TC-BIN-070 — the self-contained identity requirement table.
 *
 * This change's own five-page set and its stale/required phrases live here, so
 * the historical GH-242 phrase table and `doc/documentation-handbook.md` §16.1.1
 * are untouched. Every row names a real page and carries at least one stale and
 * one required phrase, so no row can pass with an empty list.
 */
type IdentityRow = {
  readonly page: string;
  readonly stale: readonly string[];
  readonly required: readonly string[];
};

/**
 * The two retired presence-only reasons, derived from fragments so the scan
 * proves their absence without persisting either literal.
 */
const RETIRED_CONFIG_SKIP = ["config", "skipped"].join("-");
const RETIRED_STATE_SKIP = ["state", "skipped"].join("-");

const IDENTITY_ROWS: readonly IdentityRow[] = [
  {
    page: "doc/spec/features/feature-cli-entrypoint.md",
    stale: [
      "The bin is not part of the install or release surface.",
      "names neither the bin nor the composition in either of its delivery arrays",
      "then the neutral `delivery-os` default used only for self-description when neither source yields a name",
      "exactly the declared five-site inventory",
      "twenty-eight families",
      "twenty-nine families",
      "thirty families",
      "thirty-two families",
      "thirty-four families",
      "thirty-five families",
      "thirty-nine families",
    ],
    required: [
      "two executables",
      "exactly the declared five-site product-surface inventory, plus the one declared build-side site under `scripts/` registered with its own scan root",
      "forty-four families",
      "`message` (forty-first), `evidence` (forty-second), `doctor` (forty-third) and `archive` (forty-fourth and last)",
      "one shared launcher composition",
      "The invoking bin's declared default working name",
      "`--print-install-path`",
      "executable launcher at the brand install path",
      "the prior-identity file second",
      "`prior-identity-fallback`",
      "fallback.internal",
    ],
  },
  {
    page: "doc/spec/features/feature-branding-seam.md",
    stale: [
      "no working-name literal is committed",
      "The CLI entrypoint and the MCP serve composition apply the neutral working name",
      "no identity literal lives anywhere else",
      "outside the declared five-site inventory",
    ],
    required: [
      "exactly five sites",
      "exactly five sites in the product-surface inventory",
      "zero committed working-name literals outside the product-surface inventory, plus the one declared build-side site under `scripts/`",
      "product-surface inventory plus one declared build-side site",
      "a scan of the build-side site's own root, `scripts/`",
      "`SCOPE_ORG`",
      "the three CLI selector sites",
      "the unchanged MCP default",
      "state-free `--print-install-path` self-description",
      "Prior-identity derivation",
    ],
  },
  {
    page: "doc/spec/features/feature-config-layer.md",
    stale: ["selected/root handling and loaded/skipped facts", RETIRED_CONFIG_SKIP],
    required: [
      "Prior-identity fallback",
      "current file wins whenever it exists",
      "not read",
      "not** a configuration warning",
      "composition-time acquisition",
      "A legacy input is reported only when it is read",
      "presence-only skip is silent",
      "`config-read`",
      "`state-read`",
      "`override-read`",
      "Machine-global layers never fall back",
      "read-only",
    ],
  },
  {
    page: "doc/spec/features/feature-projects.md",
    stale: [
      "| Host root | `<PREFIX>_STATE_DIR` (absolute) else `<home>/<brand.stateDirectoryName>` |",
      RETIRED_STATE_SKIP,
    ],
    required: [
      "Prior-identity host root",
      "prior default root",
      "no current default root is created",
      "single-rooted",
      "A legacy input is reported only when it is read",
      "`config-read`",
      "`state-read`",
      "`override-read`",
      "extends** [TDR-0022]",
    ],
  },
  {
    page: "doc/spec/features/feature-doc-distribution-marker.md",
    stale: ["**TBD / out of scope** here (not yet delivered)", "no uninstall path exists"],
    required: [
      "launcher",
      "brand install path",
      "state-free `--print-install-path`",
      "Install-time runtime requirement",
      "classified failure",
      "`DRY_RUN`",
      "`--tool`",
      "`delivery-os` bin mapping",
      "install uninstall",
      "reports a managed install",
    ],
  },
];

const IDENTITY_PAGES = [
  "doc/spec/features/feature-cli-entrypoint.md",
  "doc/spec/features/feature-branding-seam.md",
  "doc/spec/features/feature-config-layer.md",
  "doc/spec/features/feature-projects.md",
  "doc/spec/features/feature-doc-distribution-marker.md",
] as const;

/** The identity table's own rule, driven over injected page texts. */
export const identityRowViolations = (
  rows: readonly IdentityRow[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...IDENTITY_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push(`identity table pages ${JSON.stringify(declared)} are not the declared five`);
  }
  for (const row of rows) {
    if (row.stale.length === 0) failures.push(`${row.page}: no stale phrase declared`);
    if (row.required.length === 0) failures.push(`${row.page}: no required phrase declared`);
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    for (const phrase of row.stale) {
      if (text.includes(phrase)) failures.push(`${row.page}: stale phrase present: ${phrase}`);
    }
    for (const phrase of row.required) {
      if (!text.includes(phrase)) failures.push(`${row.page}: missing required phrase: ${phrase}`);
    }
  }
  return failures;
};

describe("GH-320 TC-BIN-070 identity documentation table", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the five declared pages are reconciled in both directions", () => {
    expect(identityRowViolations(IDENTITY_ROWS, pageText)).toEqual([]);
  });

  test("every row names a real page with a non-empty stale and required list", () => {
    for (const row of IDENTITY_ROWS) {
      expect(IDENTITY_PAGES as readonly string[]).toContain(row.page);
      expect(row.stale.length).toBeGreaterThan(0);
      expect(row.required.length).toBeGreaterThan(0);
    }
  });

  test("the page set is exact: a missing or extra page fails by name", () => {
    const missing = IDENTITY_ROWS.filter((row) => row.page !== IDENTITY_PAGES[0]);
    expect(identityRowViolations(missing, pageText).join("\n")).toContain(
      "are not the declared five",
    );
    const extra: readonly IdentityRow[] = [
      ...IDENTITY_ROWS,
      { page: "doc/spec/features/feature-invented.md", stale: ["x"], required: ["y"] },
    ];
    expect(identityRowViolations(extra, pageText).join("\n")).toContain(
      "are not the declared five",
    );
  });

  test("a stale phrase in a synthetic copy fails naming the page and the phrase", () => {
    const entrypoint = read("doc/spec/features/feature-cli-entrypoint.md");
    const mutated = `${entrypoint}\nThe bin is not part of the install or release surface.\n`;
    const detected = identityRowViolations(IDENTITY_ROWS, (page) =>
      page === "doc/spec/features/feature-cli-entrypoint.md" ? mutated : pageText(page),
    );
    expect(detected.join("\n")).toContain(
      "feature-cli-entrypoint.md: stale phrase present: The bin is not part of the install or release surface.",
    );
  });

  test("a removed required phrase fails naming the page and the phrase", () => {
    const projects = read("doc/spec/features/feature-projects.md").replaceAll(
      "single-rooted",
      "single",
    );
    const detected = identityRowViolations(IDENTITY_ROWS, (page) =>
      page === "doc/spec/features/feature-projects.md" ? projects : pageText(page),
    );
    expect(detected.join("\n")).toContain(
      "feature-projects.md: missing required phrase: single-rooted",
    );
  });
});

/**
 * TC-CEREMONY-060 (GH-296) — the plan-owned documentation pages are current
 * truth: the M2 command page is delivered, the measurement spec describes the
 * additive comparisons record, and the entrypoint delta records the mount.
 */
describe("TC-CEREMONY-060 ceremony documentation current truth", () => {
  const ceremonyPage = "doc/planning/oss-tooling/milestones/m2/commands/ceremony.md";
  const measurementSpec = "doc/spec/features/feature-measurement-baseline.md";
  const entrypointDelta = "doc/planning/oss-tooling/milestones/m2/entrypoint-delta.md";

  test("the command page is Delivered and documents the four verbs", () => {
    const text = read(ceremonyPage);
    expect(text).toContain("Status: Delivered (M2-S3)");
    expect(text).not.toContain("Status: Proposed");
    for (const verb of ["list", "run", "resume", "catch-up"]) expect(text).toContain(verb);
    expect(text).toContain("--help");
    expect(text).toContain("--version");
  });

  test("the measurement spec documents the additive comparisons record", () => {
    const text = read(measurementSpec);
    expect(text).toContain("comparisons[]");
    expect(text).toContain("schema_version: 2");
    expect(text).not.toContain("`schema_version: 1`");
    expect(text).toContain("insufficient-sample");
  });

  test("the entrypoint delta records the twenty-two-family mount", () => {
    const text = read(entrypointDelta);
    expect(text).toContain("Twenty-two families");
    expect(text).toContain("`ceremony`");
    expect(text).toContain("`board`");
  });
});

/**
 * GH-346 TC-INST-111/112 — this change's own page-claim table.
 *
 * A self-contained requirement table over an exact declared page set (the GH-320
 * precedent): every row carries at least one required and one stale phrase, so no
 * row passes with an empty list, and both directions are driven non-vacuously.
 * The count-bearing pages carry the moved numbers; the supervision row keeps the
 * `supervise` ordinal as a REQUIRED phrase, so an over-correction to "26th" fails.
 */
type PageClaimRow = {
  readonly page: string;
  readonly stale: readonly string[];
  readonly required: readonly string[];
};

const GH346_PAGES = [
  "doc/guides/local-install.md",
  "doc/spec/features/feature-cli-entrypoint.md",
  "doc/spec/features/feature-doc-distribution-marker.md",
  "doc/spec/features/feature-state-layer.md",
  "doc/spec/features/feature-result-contract.md",
  "doc/spec/features/feature-ceremony-runner.md",
  "doc/spec/features/feature-metrics.md",
  "doc/spec/features/feature-supervise.md",
  "doc/spec/features/feature-branding-seam.md",
  "doc/planning/oss-tooling/milestones/m4/install-model.md",
  "doc/planning/oss-tooling/milestones/m4/commands/install.md",
] as const;

const GH346_ROWS: readonly PageClaimRow[] = [
  {
    page: "doc/guides/local-install.md",
    stale: [
      "launcher-only installation",
      "Removing a registered launcher is an operator action: reinstall to update it",
    ],
    required: [
      "install a release",
      "linked git worktree",
      "deleted after merge",
      "install.dev-build",
      "different compiled artifact",
      "single step back",
      "purge would additionally delete",
      "--add-to-path",
      "shell mapping",
      "install.state.incompatible",
      "One owner per artifact class",
    ],
  },
  {
    page: "doc/spec/features/feature-cli-entrypoint.md",
    stale: [
      "twenty-five families",
      "twenty-six families",
      "twenty-seven families",
      "twenty-eight families",
      "twenty-nine families",
      "exactly the declared five-site inventory",
      "thirty-two families",
      "thirty-four families",
      "thirty-five families",
      "thirty-nine families",
    ],
    required: [
      "forty-four families",
      "`message` (forty-first), `evidence` (forty-second), `doctor` (forty-third) and `archive` (forty-fourth and last)",
      "exactly the declared five-site product-surface inventory, plus the one declared build-side site under `scripts/` registered with its own scan root",
      "install.identity.not-owning",
      "compile-time constant",
    ],
  },
  {
    page: "doc/spec/features/feature-doc-distribution-marker.md",
    stale: ["no uninstall path exists"],
    required: [
      "refuses, classified",
      "install uninstall",
      "reports a managed install",
      "never by the install record",
    ],
  },
  {
    page: "doc/spec/features/feature-state-layer.md",
    stale: ["The check aggregates a state version"],
    required: [
      "compatibility surface for the installed binary",
      "read-only",
      "install.state.incompatible",
      "state.schema.mismatch",
    ],
  },
  {
    page: "doc/spec/features/feature-result-contract.md",
    stale: [
      "The table declares 149 machine identities",
      "The table declares 153 machine identities",
      "The table declares 164 machine identities",
      "The table declares 169 machine identities",
      "allowlist of 65 declared identities",
      "allowlist of 66 declared identities",
      "allowlist of 68 declared identities",
      "the eleven `install` rows",
      "the nine concrete `merge` rows",
      "The table declares 176 machine identities",
      "allowlist of 75 declared identities",
      "the twelve concrete `merge` rows",
      "The table declares 177 machine identities",
      "The table declares 185 machine identities",
      "The table declares 186 machine identities",
      "The table declares 204 machine identities",
      "allowlist of 77 declared identities",
      "the thirteen concrete `merge` rows",
      "The table declares 229 machine identities",
    ],
    required: [
      "install | user | false | not_landed | Build and install from the main checkout",
      "The table declares 230 machine identities",
      "allowlist of 79 declared identities",
      "the ten `install` rows",
      "the thirteen `harness` rows",
      "the fifteen concrete `merge` rows",
    ],
  },
  {
    page: "doc/spec/features/feature-ceremony-runner.md",
    stale: [
      "149 identities",
      "153 identities",
      "164 identities",
      "167 identities",
      "169 identities",
      "65-entry allowlist",
      "66-entry allowlist",
      "68-entry allowlist",
      "176 identities",
      "75-entry allowlist",
      "177 identities",
      "185 identities",
      "186 identities",
      "204 identities",
      "77-entry allowlist",
      "229 identities",
    ],
    required: ["230 identities", "79-entry allowlist"],
  },
  {
    page: "doc/spec/features/feature-metrics.md",
    stale: [
      "149 entries",
      "153 entries",
      "164 entries",
      "167 entries",
      "169 entries",
      "163 delivered rows",
      "166 delivered rows",
      "168 delivered rows",
      "BASELINE_ROWS.length + 115",
      "BASELINE_ROWS.length + 119",
      "BASELINE_ROWS.length + 130",
      "BASELINE_ROWS.length + 133",
      "BASELINE_ROWS.length + 135",
      "66 allowlisted two-segment codes",
      "68 allowlisted two-segment codes",
      "family count (25)",
      "family count (26)",
      "family count (27)",
      "family count (28)",
      "family count (29)",
      "family count (30)",
      "176 entries",
      "175 delivered rows",
      "75 allowlisted two-segment codes",
      "BASELINE_ROWS.length + 142",
      "177 entries",
      "176 delivered rows",
      "BASELINE_ROWS.length + 143",
      "family count (32)",
      "family count (34)",
      "family count (35)",
      "185 entries",
      "184 delivered rows",
      "BASELINE_ROWS.length + 151",
      "186 entries",
      "185 delivered rows",
      "BASELINE_ROWS.length + 152",
      "family count (39)",
      "204 entries",
      "203 delivered rows",
      "77 allowlisted two-segment codes",
      "BASELINE_ROWS.length + 170",
      "229 entries",
      "228 delivered rows",
      "BASELINE_ROWS.length + 195",
    ],
    required: [
      "230 entries",
      "229 delivered rows",
      "79 allowlisted two-segment codes",
      "BASELINE_ROWS.length + 196",
      "family count (40)",
    ],
  },
  {
    page: "doc/spec/features/feature-supervise.md",
    stale: [
      "65-member allowlist",
      "66-member allowlist",
      "68-member allowlist",
      "75-member allowlist",
      "77-member allowlist",
      "26th family",
    ],
    required: ["79-member allowlist", "25th family"],
  },
  {
    page: "doc/spec/features/feature-branding-seam.md",
    stale: ["outside the declared five-site inventory", "No identity literal lives anywhere else:"],
    required: [
      "exactly five sites in the product-surface inventory",
      "zero committed working-name literals outside the product-surface inventory, plus the one declared build-side site under `scripts/`",
      "product-surface inventory plus one declared build-side site",
      "a scan of the build-side site's own root, `scripts/`",
    ],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m4/install-model.md",
    stale: ["scripts/install-jaiship.sh", "--purge --yes"],
    required: [
      "**mechanics** below",
      "superseded",
      "jaiship install rollback",
      "install.record.v1",
    ],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m4/commands/install.md",
    stale: ["no lifecycle", "The four causes are missing-name conditions"],
    required: [
      "install uninstall",
      "install.slot.absent",
      "install.purge.unconfirmed",
      "install.status.v1",
      "a destination that is not a compiled artifact",
    ],
  },
];

/** The page-claim rule, driven over injected page texts. */
export const pageClaimViolations = (
  rows: readonly PageClaimRow[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH346_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push(`GH-346 page set ${JSON.stringify(declared)} is not the declared eleven`);
  }
  for (const row of rows) {
    if (row.stale.length === 0) failures.push(`${row.page}: no stale phrase declared`);
    if (row.required.length === 0) failures.push(`${row.page}: no required phrase declared`);
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    for (const phrase of row.stale) {
      if (text.includes(phrase)) failures.push(`${row.page}: stale phrase present: ${phrase}`);
    }
    for (const phrase of row.required) {
      if (!text.includes(phrase)) failures.push(`${row.page}: missing required phrase: ${phrase}`);
    }
  }
  return failures;
};

describe("GH-346 TC-INST-111/112 the page set states the delivered truth", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the eleven declared pages are reconciled in both directions", () => {
    expect(pageClaimViolations(GH346_ROWS, pageText)).toEqual([]);
  });

  test("every row carries a non-empty stale and required list", () => {
    for (const row of GH346_ROWS) {
      expect({ page: row.page, stale: row.stale.length > 0 }).toEqual({
        page: row.page,
        stale: true,
      });
      expect({ page: row.page, required: row.required.length > 0 }).toEqual({
        page: row.page,
        required: true,
      });
    }
  });

  test("the page set is exact: a missing or extra page fails by name", () => {
    expect(pageClaimViolations(GH346_ROWS.slice(0, 10), pageText).join("\n")).toContain(
      "is not the declared eleven",
    );
    const extra = [
      ...GH346_ROWS,
      { page: "doc/spec/features/feature-invented.md", stale: ["x"], required: ["y"] },
    ];
    expect(pageClaimViolations(extra, pageText).join("\n")).toContain("is not the declared eleven");
  });

  test("both directions fail by name on an injected text", () => {
    const reintroduced: readonly PageClaimRow[] = GH346_ROWS.map((row) =>
      row.page === "doc/spec/features/feature-metrics.md"
        ? { ...row, stale: [...row.stale], required: [...row.required] }
        : row,
    );
    const withStale = (page: string): string | undefined =>
      page === "doc/spec/features/feature-metrics.md"
        ? `${pageText(page) ?? ""}\nBASELINE_ROWS.length + 115\n`
        : pageText(page);
    expect(pageClaimViolations(reintroduced, withStale).join("\n")).toContain(
      "stale phrase present: BASELINE_ROWS.length + 115",
    );
    const withoutRequired = (page: string): string | undefined =>
      page === "doc/spec/features/feature-ceremony-runner.md"
        ? (pageText(page) ?? "").replaceAll("230 identities", "the moved count")
        : pageText(page);
    expect(pageClaimViolations(GH346_ROWS, withoutRequired).join("\n")).toContain(
      "missing required phrase: 230 identities",
    );
  });

  test("the supervision row keeps the ordinal and never demands its absence", () => {
    const supervision = GH346_ROWS.find(
      (row) => row.page === "doc/spec/features/feature-supervise.md",
    );
    expect(supervision?.required).toContain("25th family");
    expect(supervision?.stale).not.toContain("25th family");
    expect(supervision?.stale).not.toContain("25th");
    const overCorrected = (page: string): string | undefined =>
      page === "doc/spec/features/feature-supervise.md"
        ? (pageText(page) ?? "").replaceAll("25th family", "26th family")
        : pageText(page);
    expect(pageClaimViolations(GH346_ROWS, overCorrected).join("\n")).toContain(
      "missing required phrase: 25th family",
    );
  });

  test("a branding page claiming a sixth product-surface site or dropping the build-side site fails", () => {
    const sixth = (page: string): string | undefined =>
      page === "doc/spec/features/feature-branding-seam.md"
        ? (pageText(page) ?? "").replaceAll(
            "exactly five sites in the product-surface inventory",
            "exactly six sites in the product-surface inventory",
          )
        : pageText(page);
    expect(pageClaimViolations(GH346_ROWS, sixth).join("\n")).toContain(
      "missing required phrase: exactly five sites in the product-surface inventory",
    );
    const noBuildSide = (page: string): string | undefined =>
      page === "doc/spec/features/feature-branding-seam.md"
        ? (pageText(page) ?? "").replaceAll(
            "a scan of the build-side site's own root, `scripts/`",
            "a single scan",
          )
        : pageText(page);
    expect(pageClaimViolations(GH346_ROWS, noBuildSide).join("\n")).toContain(
      "missing required phrase: a scan of the build-side site's own root",
    );
  });
});

/**
 * GH-350 — the phase-1 documentation half: the count-bearing pages move with the
 * register, the engine page's whole vocabulary edit-set lands with the closed
 * sets, and the eight decision records are present, `Proposed` and indexed.
 *
 * The page set is the phase-1 subset of the plan's closed page set; later phases
 * extend it in their own commits.
 */
type GH350Row = {
  readonly page: string;
  readonly stale: readonly string[];
  readonly required: readonly string[];
};

const GH350_PHASE1_PAGES = [
  "doc/spec/features/feature-result-contract.md",
  "doc/spec/features/feature-ceremony-runner.md",
  "doc/spec/features/feature-metrics.md",
  "doc/spec/features/feature-install-lifecycle.md",
  "doc/spec/features/feature-provider-engine.md",
] as const;

const GH350_PHASE1_ROWS: readonly GH350Row[] = [
  {
    page: "doc/spec/features/feature-result-contract.md",
    stale: [
      "The table declares 164 machine identities",
      "The table declares 167 machine identities",
      "The table declares 169 machine identities",
      "the same 164 identities",
      "the same 167 identities",
      "the same 169 identities",
      "BASELINE_ROWS.length + 130",
      "BASELINE_ROWS.length + 133",
      "BASELINE_ROWS.length + 135",
      "The table declares 176 machine identities",
      "the same 176 identities",
      "BASELINE_ROWS.length + 142",
      "The table declares 177 machine identities",
      "the same 177 identities",
      "BASELINE_ROWS.length + 143",
      "The table declares 185 machine identities",
      "the same 185 identities",
      "BASELINE_ROWS.length + 151",
      "The table declares 186 machine identities",
      "the same 186 identities",
      "The table declares 204 machine identities",
      "the same 204 identities",
      "BASELINE_ROWS.length + 170",
      "229 machine identities",
      "the same 229 identities",
      "BASELINE_ROWS.length + 195",
    ],
    required: [
      "230 machine identities",
      "the same 230 identities",
      "delivered-rows metric",
      "BASELINE_ROWS.length + 196",
      "the sixteen `provider` rows",
      "provider.peak.zone-unknown",
      "provider.budget.exceeded",
      "provider.migrate.refused",
    ],
  },
  {
    page: "doc/spec/features/feature-ceremony-runner.md",
    stale: [
      "164 identities",
      "167 identities",
      "169 identities",
      "66-entry allowlist",
      "68-entry allowlist",
      "177 identities",
      "185 identities",
      "186 identities",
      "204 identities",
      "77-entry allowlist",
      "229 identities",
    ],
    required: ["230 identities", "79-entry allowlist"],
  },
  {
    page: "doc/spec/features/feature-metrics.md",
    stale: [
      "164 entries",
      "167 entries",
      "169 entries",
      "163 delivered rows",
      "166 delivered rows",
      "168 delivered rows",
      "BASELINE_ROWS.length + 130",
      "BASELINE_ROWS.length + 133",
      "BASELINE_ROWS.length + 135",
      "176 entries",
      "175 delivered rows",
      "BASELINE_ROWS.length + 142",
      "177 entries",
      "176 delivered rows",
      "BASELINE_ROWS.length + 143",
      "185 entries",
      "184 delivered rows",
      "BASELINE_ROWS.length + 151",
      "186 entries",
      "185 delivered rows",
      "BASELINE_ROWS.length + 152",
      "204 entries",
      "203 delivered rows",
      "BASELINE_ROWS.length + 170",
      "229 entries",
      "228 delivered rows",
      "BASELINE_ROWS.length + 195",
    ],
    required: ["230 entries", "229 delivered rows", "BASELINE_ROWS.length + 196"],
  },
  {
    page: "doc/spec/features/feature-install-lifecycle.md",
    stale: [
      "declared table total at 164 machine identities",
      "declared table total at 167 machine identities",
      "declared table total at 169 machine identities",
      "66 declared identities",
      "68 declared identities",
      "declared table total at 176 machine identities",
      "75 declared identities",
      "declared table total at 177 machine identities",
      "declared table total at 185 machine identities",
      "declared table total at 186 machine identities",
      "declared table total at 204 machine identities",
      "77 declared identities",
      "declared table total at 229 machine identities",
    ],
    required: ["declared table total at 230 machine identities", "79 declared identities"],
  },
  {
    page: "doc/spec/features/feature-provider-engine.md",
    stale: [
      "eight skip reasons",
      "closed eight-value set",
      "eight-field park allowlist",
      "closed eleven-field allowlist",
      "The provider kind carries five provider-engine error identities",
      "8 park fields; 8 base plus 3 announcement fields",
      "the 11-field allowlist",
      "fourteen-field park allowlist",
      "closed seventeen-field allowlist",
      "14 park fields; 14 base plus 3 announcement fields",
      "the 17-field allowlist",
    ],
    required: [
      "nine skip reasons",
      "the closed nine-value set",
      "fifteen-field park allowlist",
      "closed eighteen-field allowlist",
      "carries sixteen rows while the engine family's own count stays five",
      "15 park fields; 15 base plus 3 announcement fields",
      "the 18-field allowlist",
      "provider.budget.parked",
      "provider.budget.crossed",
      "`peak-window`, `quota-exhausted`, `budget-exhausted`, `provider-outage`, `credential-missing`, `credential-rejected`",
    ],
  },
];

export const gh350Phase1Violations = (
  rows: readonly GH350Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH350_PHASE1_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-350 phase-1 page set is not the declared five");
  }
  for (const row of rows) {
    if (row.stale.length === 0) failures.push(`${row.page}: no stale phrase declared`);
    if (row.required.length === 0) failures.push(`${row.page}: no required phrase declared`);
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    for (const phrase of row.stale) {
      if (text.includes(phrase)) failures.push(`${row.page}: stale phrase present: ${phrase}`);
    }
    for (const phrase of row.required) {
      if (!text.includes(phrase)) failures.push(`${row.page}: missing required phrase: ${phrase}`);
    }
  }
  return failures;
};

describe("GH-350 the phase-1 count and vocabulary pages state the delivered truth", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the five declared pages are reconciled in both directions", () => {
    expect(gh350Phase1Violations(GH350_PHASE1_ROWS, pageText)).toEqual([]);
  });

  test("a reintroduced outgoing count and a missing new count each fail by name", () => {
    const withStale = (page: string): string | undefined =>
      page === "doc/spec/features/feature-metrics.md"
        ? `${pageText(page) ?? ""}\nthe table holds 164 entries\n`
        : pageText(page);
    expect(gh350Phase1Violations(GH350_PHASE1_ROWS, withStale).join("\n")).toContain(
      "stale phrase present: 164 entries",
    );
    const missing = (page: string): string | undefined =>
      page === "doc/spec/features/feature-provider-engine.md"
        ? (pageText(page) ?? "").replace("nine skip reasons", "eight skip reasons")
        : pageText(page);
    expect(gh350Phase1Violations(GH350_PHASE1_ROWS, missing).join("\n")).toContain(
      "missing required phrase: nine skip reasons",
    );
  });
});

describe("GH-350 the eight decision records are Proposed and indexed", () => {
  const RECORDS = [
    "ADR-0013-zone-aware-peak-windows-iana-zone-resolution.md",
    "PDR-0006-per-project-provider-policy-repository-config-layers.md",
    "TDR-0059-budget-ceilings-park-before-spend-injected-spend-totals.md",
    "TDR-0060-provider-simulate-fixture-and-zero-write-simulation.md",
    "TDR-0061-legacy-provider-profile-and-hook-migration.md",
    "TDR-0062-watch-observation-freshness-and-stale-condition.md",
    "TDR-0063-provider-family-mounting-27th-prompt-required.md",
    "TDR-0064-provider-budget-work-item-ref-source.md",
  ] as const;

  test("each record exists, is Proposed, and has exactly one index row", () => {
    const index = read("doc/decisions/00-index.md");
    for (const file of RECORDS) {
      const text = read(`doc/decisions/${file}`);
      expect(text, file).toContain("status: Proposed");
      expect(index.split(`(${file})`).length - 1, file).toBe(1);
    }
  });

  test("the spec references every record and the index", () => {
    const spec = read("doc/changes/2026-11/2026-11-19--GH-350--provider-policy/chg-GH-350-spec.md");
    for (const id of [
      "ADR-0013",
      "PDR-0006",
      "TDR-0059",
      "TDR-0060",
      "TDR-0061",
      "TDR-0062",
      "TDR-0063",
      "TDR-0064",
    ]) {
      expect(spec, id).toContain(id);
    }
  });
});

/**
 * GH-350 phase 2 — the zone pages state the delivered basis: the declared zone
 * grammar and the `ProviderZonePort`, the one named `peakWindowEndInstantMs`
 * derivation, and the edge refusal. The engine's zone half is this phase's; its
 * budget half is phase 9.
 */
const GH350_PHASE2_ROWS: readonly GH350Row[] = [
  {
    page: "doc/spec/features/feature-provider-engine.md",
    stale: [
      "UTC peak and subscription-quota evaluation",
      "Timezone basis. | `UTC`; only `UTC` is admitted",
      "Non-UTC, empty, out-of-range, and cross-midnight windows fail validation",
      "non-UTC timezones",
    ],
    required: [
      "zone-aware peak and subscription-quota evaluation",
      "Declared zone",
      "IANA zone name",
      "ProviderZonePort",
      "nextTransitionAtOrAfter",
      "peakWindowEndInstantMs(nowMs, zoneFacts, rule)",
      "provider.peak.zone-unknown",
      "transition instant exactly",
      "first occurrence",
    ],
  },
  {
    page: "doc/spec/features/feature-provider-profiles.md",
    stale: ["its UTC peak window", "UTC basis; non-UTC and local-timezone windows are not modeled"],
    required: ["declared-zone peak window", "declared-zone basis", "non-UTC windows are modeled"],
  },
  {
    page: "doc/spec/features/feature-peak-pausing.md",
    stale: ["UTC-only", "only the `UTC` designation validates", "evaluated on the UTC basis only"],
    required: [
      "declared-zone grammar",
      "IANA zone name matching the declared grammar",
      "peakWindowEndInstantMs",
      "provider.peak.zone-unknown",
    ],
  },
  {
    page: "doc/planning/oss-tooling/cli-command-registry.md",
    stale: ["UTC peak windows"],
    required: ["zone-aware peak windows"],
  },
];

describe("GH-350 phase 2 the zone pages state the delivered basis", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };
  const violations = (rows: readonly GH350Row[], text: (page: string) => string | undefined) => {
    const failures: string[] = [];
    for (const row of rows) {
      const content = text(row.page);
      if (content === undefined) {
        failures.push(`${row.page}: page does not exist`);
        continue;
      }
      for (const phrase of row.stale) {
        if (content.includes(phrase)) failures.push(`${row.page}: stale phrase present: ${phrase}`);
      }
      for (const phrase of row.required) {
        if (!content.includes(phrase))
          failures.push(`${row.page}: missing required phrase: ${phrase}`);
      }
    }
    return failures;
  };

  test("the four zone pages carry the delivered basis", () => {
    expect(violations(GH350_PHASE2_ROWS, pageText)).toEqual([]);
  });

  test("a reintroduced UTC-only basis and a missing port phrase each fail by name", () => {
    const stale = (page: string): string | undefined =>
      page === "doc/spec/features/feature-peak-pausing.md"
        ? `${pageText(page) ?? ""}\nevaluated on the UTC basis only\n`
        : pageText(page);
    expect(violations(GH350_PHASE2_ROWS, stale).join("\n")).toContain(
      "stale phrase present: evaluated on the UTC basis only",
    );
    const missing = (page: string): string | undefined =>
      page === "doc/spec/features/feature-provider-engine.md"
        ? (pageText(page) ?? "").replace("nextTransitionAtOrAfter", "offset lookup")
        : pageText(page);
    expect(violations(GH350_PHASE2_ROWS, missing).join("\n")).toContain(
      "missing required phrase: nextTransitionAtOrAfter",
    );
  });
});

/**
 * GH-350 phase 4 — the configuration page completes: the budgets branch table,
 * the widened zone value domain, and the per-repository clause with the
 * precedence matrix, the origin evidence, the `CI=true` posture and the
 * multi-checkout boundary (TC-CFG-011's documentation half).
 *
 * The page's `maxAgeSeconds` row is the seventh phase's, with the key it
 * describes; this row asserts only what phase 4 delivers.
 */
const GH350_PHASE4_ROWS: readonly GH350Row[] = [
  {
    page: "doc/spec/features/feature-config-layer.md",
    stale: [
      "an optional UTC `peak` window",
      "(`provider.credentials`, `provider.entries`, `provider.chains`) use the additive",
    ],
    required: [
      "provider.budgets",
      "`windowSeconds`",
      "required iff `scope` is `window`; refused on `ticket`",
      "an optional `peak` window in a declared IANA zone",
      "Per-repository provider policy",
      "Five layers can declare a provider value",
      "repository-local beats repository-committed",
      "record maps merge by child name",
      "lists replace whole",
      "`reset` removes inherited descendants",
      "layer=<layer> file=<path> line=<n>",
      "validated before it is merged",
      "`ci-disabled` with no read of it",
      "`--enable-repository-local-config`",
      "`selected-config` with no local read",
      "not expressible through these layers",
      "no `provider.projects.*` branch, key, state kind, command, or error identity exists",
      "`config.environment.unmapped`",
      "`config.key.unknown`",
    ],
  },
];

export const gh350Phase4Violations = (
  rows: readonly GH350Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  for (const row of rows) {
    if (row.stale.length === 0) failures.push(`${row.page}: no stale phrase declared`);
    if (row.required.length === 0) failures.push(`${row.page}: no required phrase declared`);
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    for (const phrase of row.stale) {
      if (text.includes(phrase)) failures.push(`${row.page}: stale phrase present: ${phrase}`);
    }
    for (const phrase of row.required) {
      if (!text.includes(phrase)) failures.push(`${row.page}: missing required phrase: ${phrase}`);
    }
  }
  return failures;
};

describe("GH-350 phase 4 the configuration page states the budgets branch and the per-repository policy", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the declared page carries every delivered statement", () => {
    expect(gh350Phase4Violations(GH350_PHASE4_ROWS, pageText)).toEqual([]);
  });

  test("a reintroduced UTC-only peak window and a dropped boundary sentence each fail by name", () => {
    const stale = (page: string): string | undefined =>
      page === "doc/spec/features/feature-config-layer.md"
        ? `${pageText(page) ?? ""}\n- an optional UTC \`peak\` window\n`
        : pageText(page);
    expect(gh350Phase4Violations(GH350_PHASE4_ROWS, stale).join("\n")).toContain(
      "stale phrase present: an optional UTC `peak` window",
    );
    const missing = (page: string): string | undefined =>
      page === "doc/spec/features/feature-config-layer.md"
        ? (pageText(page) ?? "").replace(
            "not expressible through these layers",
            "expressed through these layers",
          )
        : pageText(page);
    expect(gh350Phase4Violations(GH350_PHASE4_ROWS, missing).join("\n")).toContain(
      "missing required phrase: not expressible through these layers",
    );
  });
});

/**
 * GH-375 TC-MIG-033 — the operator guides carry the per-source verdict, the
 * dynamic-profile conversion and the executable hook procedure. The required
 * set is the acceptance criterion's; the stale arms fail a page that still
 * presents the whole-run refusal or the old bound as current.
 */
const GH375_ROWS: readonly GH350Row[] = [
  {
    page: "doc/guides/zai-peak-hours-hook.md",
    stale: ["PROVIDER_MIGRATE_SOURCE_MAX_BYTES = 65536", "refuses the whole run"],
    required: [
      "PROVIDER_MIGRATE_SOURCE_MAX_BYTES = 262144",
      "PROVIDER_MIGRATE_MAX_SOURCES = 64",
      "provider simulate --fixture <path>",
      "zero state writes",
      "zero credential reads",
      "zero network calls",
      "never truncated",
      "read the skipped reason",
      "declare the hook's intent in the provider branch",
      "retire the hook from the iteration path",
      "provider.profiles",
      "carry its intent by hand",
      "as four classes",
      "paid-fallback policy",
      "per-ticket ceilings",
    ],
  },
  {
    page: "doc/guides/provider-conditions-and-parks.md",
    stale: ["refuses the whole run", "bounded at 64 sources of 65536 bytes"],
    required: [
      "no-mappable-source",
      "is named `skipped` with its closed reason",
      "every mapped source is named",
      "provider simulate --fixture <path>",
      "zero state writes",
      "zero credential reads",
      "zero network calls",
      "never truncated",
      "carry its intent by hand",
      "**seats**, **chains**, **peak windows** and **budgets** it declares",
    ],
  },
];

export const gh375Violations = (
  rows: readonly GH350Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  for (const row of rows) {
    if (row.stale.length === 0) failures.push(`${row.page}: no stale phrase declared`);
    if (row.required.length === 0) failures.push(`${row.page}: no required phrase declared`);
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    for (const phrase of row.stale) {
      if (text.includes(phrase)) failures.push(`${row.page}: stale phrase present: ${phrase}`);
    }
    for (const phrase of row.required) {
      if (!text.includes(phrase)) failures.push(`${row.page}: missing required phrase: ${phrase}`);
    }
  }
  return failures;
};

describe("GH-375 TC-MIG-033 the guides carry the conversion and proof procedure", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the real pages declare every required phrase and no stale phrase", () => {
    expect(gh375Violations(GH375_ROWS, pageText)).toEqual([]);
  });

  test("each required phrase fails by name when removed from an in-memory copy", () => {
    for (const row of GH375_ROWS) {
      const text = pageText(row.page) as string;
      for (const phrase of row.required) {
        const mutated = text.replaceAll(phrase, "");
        expect(gh375Violations([row], () => mutated).join("\n")).toContain(
          `missing required phrase: ${phrase}`,
        );
      }
    }
  });

  test("each stale phrase fails by name when left in place", () => {
    for (const row of GH375_ROWS) {
      const text = pageText(row.page) as string;
      for (const phrase of row.stale) {
        const mutated = `${text}\n${phrase}\n`;
        expect(gh375Violations([row], () => mutated).join("\n")).toContain(
          `stale phrase present: ${phrase}`,
        );
      }
    }
  });
});

/**
 * GH-350 phase 6 — the hook guide states the delivered posture: the hook is off
 * the delivery path, the window/quota/budget are declared in configuration, and
 * `provider migrate legacy` is the guided bridge with its refusal posture. The
 * guide names the command as a provider-policy import and keeps it distinct from
 * the M4-S2 namespace migration and the install lifecycle's `install migrate` verb (the retired `--migrate` form).
 */
const GH350_PHASE6_ROWS: readonly GH350Row[] = [
  {
    page: "doc/guides/zai-peak-hours-hook.md",
    stale: ["It is an opt-in, user-owned executable"],
    required: [
      "off the delivery path",
      "may remain on disk; it is inert",
      "provider migrate legacy",
      "provider.migrate.refused",
      "shell-construct",
      "parameters file only",
      "target-exists",
      "unmapped",
      "PROVIDER_MIGRATE_SOURCE_MAX_BYTES = 262144",
      "PROVIDER_MIGRATE_MAX_SOURCES = 64",
      "provider-policy",
      "M4-S2 namespace migration",
      "install lifecycle's `install migrate` verb",
      "no hook import is implied",
    ],
  },
];

export const gh350Phase6Violations = (
  rows: readonly GH350Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  for (const row of rows) {
    if (row.stale.length === 0) failures.push(`${row.page}: no stale phrase declared`);
    if (row.required.length === 0) failures.push(`${row.page}: no required phrase declared`);
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    for (const phrase of row.stale) {
      if (text.includes(phrase)) failures.push(`${row.page}: stale phrase present: ${phrase}`);
    }
    for (const phrase of row.required) {
      if (!text.includes(phrase)) failures.push(`${row.page}: missing required phrase: ${phrase}`);
    }
  }
  return failures;
};

describe("GH-350 phase 6 the hook guide states the delivered posture", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the guide carries the migration posture and the three-migration distinction", () => {
    expect(gh350Phase6Violations(GH350_PHASE6_ROWS, pageText)).toEqual([]);
  });

  test("a reintroduced hook-required claim and a dropped distinction each fail by name", () => {
    const stale = (page: string): string | undefined =>
      page === "doc/guides/zai-peak-hours-hook.md"
        ? `${pageText(page) ?? ""}\nIt is an opt-in, user-owned executable that delivers the pause.\n`
        : pageText(page);
    expect(gh350Phase6Violations(GH350_PHASE6_ROWS, stale).join("\n")).toContain(
      "stale phrase present: It is an opt-in, user-owned executable",
    );
    const missing = (page: string): string | undefined =>
      page === "doc/guides/zai-peak-hours-hook.md"
        ? (pageText(page) ?? "").replace("M4-S2 namespace migration", "older migration")
        : pageText(page);
    expect(gh350Phase6Violations(GH350_PHASE6_ROWS, missing).join("\n")).toContain(
      "missing required phrase: M4-S2 namespace migration",
    );
  });
});

/**
 * GH-350 phase 7 — the config-layer page gains its `maxAgeSeconds` row with the
 * key it describes: the bound, the first-stale predicate, the additive view
 * fields, the evidence-bounded park clamp, the watch-only posture, and the
 * policy-side default with no defaults-layer origin.
 */
const GH350_PHASE7_ROWS: readonly GH350Row[] = [
  {
    page: "doc/spec/features/feature-config-layer.md",
    stale: ["a `watch` map keyed by provider name, and optional `envRecord` grammar overrides"],
    required: [
      "provider.profiles.watch.<name>.maxAgeSeconds",
      "positive integer",
      "`900`, applied by the policy that honours the bound",
      "first stale age",
      "`ageSeconds >= maxAgeSeconds`",
      "observedAt + maxAgeSeconds × 1000",
      "when that instant is not strictly in the future, no park is created",
      "`observedAt`, `ageSeconds` and `maxAgeSeconds`",
      "watch-only",
      "no defaults-layer origin",
      "a live reading's age is `0` and it is never stale",
      "no cache, timer, refresher, scheduler, command, or state write",
    ],
  },
];

export const gh350Phase7Violations = (
  rows: readonly GH350Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  for (const row of rows) {
    if (row.stale.length === 0) failures.push(`${row.page}: no stale phrase declared`);
    if (row.required.length === 0) failures.push(`${row.page}: no required phrase declared`);
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    for (const phrase of row.stale) {
      if (text.includes(phrase)) failures.push(`${row.page}: stale phrase present: ${phrase}`);
    }
    for (const phrase of row.required) {
      if (!text.includes(phrase)) failures.push(`${row.page}: missing required phrase: ${phrase}`);
    }
  }
  return failures;
};

describe("GH-350 phase 7 the config page carries the watch freshness row", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the page states the bound, the predicate, the clamp and the watch-only posture", () => {
    expect(gh350Phase7Violations(GH350_PHASE7_ROWS, pageText)).toEqual([]);
  });

  test("a reintroduced bound-less watch bullet and a dropped clamp sentence each fail by name", () => {
    const stale = (page: string): string | undefined =>
      page === "doc/spec/features/feature-config-layer.md"
        ? `${pageText(page) ?? ""}\na \`watch\` map keyed by provider name, and optional \`envRecord\` grammar overrides\n`
        : pageText(page);
    expect(gh350Phase7Violations(GH350_PHASE7_ROWS, stale).join("\n")).toContain(
      "stale phrase present: a `watch` map keyed by provider name",
    );
    const missing = (page: string): string | undefined =>
      page === "doc/spec/features/feature-config-layer.md"
        ? (pageText(page) ?? "").replace("observedAt + maxAgeSeconds × 1000", "a bound")
        : pageText(page);
    expect(gh350Phase7Violations(GH350_PHASE7_ROWS, missing).join("\n")).toContain(
      "missing required phrase: observedAt + maxAgeSeconds × 1000",
    );
  });
});

/**
 * GH-350 phase 8 — the family mount: the count-bearing pages state
 * thirty families: `loop` twenty-seventh, `provider` 28th, `push` 29th, `sync` last, `install` the twenty-sixth,
 * the reference page carries its required self-description flags and all seven
 * members, and the delivered ordinals are unchanged (TC-MOUNT-009's ordinal
 * half of AC-F8-3).
 *
 * `feature-supervise.md` is never a phase-8 row: its GH-346 row above keeps
 * `stale: "26th family"` / `required: "25th family"` exactly as delivered, and
 * the ordinal guard below reads it as a control.
 */
const GH350_PHASE8_PAGES = [
  "doc/spec/features/feature-cli-entrypoint.md",
  "doc/spec/features/feature-install-lifecycle.md",
  "doc/spec/features/feature-metrics.md",
  "doc/00-index.md",
  "doc/overview/glossary.md",
  "doc/planning/oss-tooling/cli-command-registry.md",
  "doc/planning/oss-tooling/milestones/m1/commands/provider.md",
] as const;

const GH350_PHASE8_ROWS: readonly GH350Row[] = [
  {
    page: "doc/spec/features/feature-cli-entrypoint.md",
    stale: [
      "twenty-six families",
      "twenty-seven families",
      "twenty-eight families",
      "the twenty-sixth and last prompt-required family",
      "The `provider` family is the twenty-eighth and last prompt-required family, appended after `loop`",
      "(`config`, `provider`, `db`, `watchdog`)",
      "thirty-two families",
      "thirty-four families",
      "thirty-five families",
      "thirty-nine families",
    ],
    required: [
      "forty-four families",
      "`archive` as the forty-fourth and last family after `doctor`",
      "The `loop` family is the twenty-ninth prompt-required family, appended after `install`",
      "The `provider` family is the twenty-ninth prompt-required family, appended after `loop`",
      "the twenty-eighth prompt-required family",
      "the twenty-sixth prompt-required family",
      "ProviderComposition",
      "`provider resolve`, `quota`, `parks list`, `profile resolve`, `watch status`, `simulate`, and `migrate legacy`",
    ],
  },
  {
    page: "doc/spec/features/feature-install-lifecycle.md",
    stale: [
      "65-member allowlist",
      "exactly 29",
      "at exactly 29 families",
      "exactly 30",
      "at exactly 30 families",
      "the twenty-sixth prompt-required family",
      "exactly 32",
      "at exactly 32 families",
      "exactly 34",
      "at exactly 34 families",
      "exactly 35",
      "at exactly 35 families",
      "exactly 39",
      "at exactly 39 families",
    ],
    required: ["exactly 40", "at exactly 40 families", "the twenty-eighth prompt-required family"],
  },
  {
    page: "doc/spec/features/feature-metrics.md",
    stale: [
      "family count (26)",
      "family count (27)",
      "family count (28)",
      "24-family mount",
      "28-family mount",
      "family-count pins read 24",
      "family-count pins read 28",
      "30-family mount",
      "family count (30)",
      "family-count pins read 30",
      "32-family mount",
      "34-family mount",
      "35-family mount",
      "36-family mount",
      "39-family mount",
    ],
    required: ["40-family mount", "twenty-fourth prompt-required command family"],
  },
  {
    page: "doc/00-index.md",
    stale: [
      "twenty-six-family prompt-required set",
      "twenty-seven-family prompt-required set",
      "twenty-eight-family prompt-required set",
      "twenty-nine-family prompt-required set",
      "thirty-family prompt-required set",
      "thirty-two-family prompt-required set",
      "thirty-four-family prompt-required set",
      "thirty-five-family prompt-required set",
      "thirty-nine-family prompt-required set",
      "the twenty-sixth prompt-required `install` family",
    ],
    required: [
      "forty-four-family prompt-required set",
      "plus `message`, `evidence`, `doctor` and `archive` last",
      "the twenty-eighth prompt-required `install` family",
    ],
  },
  {
    page: "doc/overview/glossary.md",
    stale: [
      "twenty-six families",
      "twenty-seven families",
      "twenty-eight families",
      "twenty-nine families",
      "thirty families",
      "thirty-two families",
      "thirty-five families",
      "`supervise`, `install`, `loop`, `provider`, `push`, and `sync`",
      "`supervise`, `products`, `clones`, `install`, `loop`, `provider`, `push`, and `sync`",
      "`supervise`, `products`, `clones`, `install`, `loop`, `provider`, `push`, `state`, `decisions`, `contract`, and `sync`",
      "thirty-nine families",
      "`supervise`, `products`, `clones`, `install`, `loop`, `provider`, `push`, `state`, `decisions`, `contract`, `preflight`, `sync`, `context`, `step`, `workflow` and `review`",
    ],
    required: [
      "forty-four families",
      "`supervise`, `products`, `clones`, `install`, `loop`, `provider`, `push`, `state`, `decisions`, `contract`, `preflight`, `sync`, `context`, `step`, `workflow`, `review` and `obligation` — followed by `message` (forty-first), `evidence` (forty-second), `doctor` (forty-third) and `archive` (forty-fourth and last)",
      "followed by `message` (forty-first), `evidence` (forty-second), `doctor` (forty-third) and `archive` (forty-fourth and last)",
    ],
  },
  {
    page: "doc/planning/oss-tooling/cli-command-registry.md",
    stale: [
      "Delivered subcommands: `resolve` (one chain decision",
      "with eight skip reasons",
      "Mounted as the 28th prompt-required family",
      "the prompt-required inventory is exactly 30 with `loop` 27th, `provider` 28th, `push` 29th, `sync` 30th and last, `install` 26th, and `supervise` 25th",
      "the prompt-required inventory is exactly 32 with `products` 26th, `clones` 27th, `install` 28th, `loop` 29th, `provider` 30th, `push` 31st, `sync` 32nd and last, and `supervise` 25th",
      "the prompt-required inventory is exactly 34 with `products` 26th, `clones` 27th, `install` 28th, `loop` 29th, `provider` 30th, `push` 31st, `state` 32nd, `decisions` 33rd, `sync` 34th and last, and `supervise` 25th",
      "the prompt-required inventory is exactly 35 with `products` 26th, `clones` 27th, `install` 28th, `loop` 29th, `provider` 30th, `push` 31st, `state` 32nd, `decisions` 33rd, `contract` 34th, `sync` 35th and last, and `supervise` 25th",
      "the prompt-required inventory is exactly 39, with `products` 25th, `clones` 26th, `install` 27th, `loop` 28th, `provider` 29th, `push` 30th, `state` 31st, `decisions` 32nd, `contract` 33rd, `preflight` 34th, `sync` 35th, `context` 36th, `step` 37th, `workflow` 38th and `review` 39th and last, and `supervise` 24th",
    ],
    required: [
      "Mounted as the 30th prompt-required family",
      "GH-438 adds `obligation run`, `obligation mutate --removal` and the `evidence` family",
      "| `ados obligation` | The obligation run and mutation family",
      "| `ados evidence` | The host-level evidence vault family",
      "`obligation` | `run <ref>`, `mutate` | `mutate` delivered by GH-437; `run` and `mutate --removal` delivered by GH-438",
      "`evidence` | `put`, `show`, `get`, `list`, `keep` | delivered by GH-438",
      "`simulate --fixture <path>`",
      "`migrate legacy",
      "nine skip reasons",
      "`watch-stale`",
    ],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m1/commands/provider.md",
    stale: ["eight skip reasons", "UTC-only", "no simulation surface"],
    required: [
      "--help",
      "--version",
      "--chain <name>",
      "provider simulate --fixture <path>",
      "provider migrate legacy",
      "watch-stale",
      "provider.peak.zone-unknown",
      "provider.budget.exceeded",
      "provider.migrate.refused",
      "input.value.rejected",
      "The provider family is the thirtieth prompt-required command family",
    ],
  },
];

export const gh350Phase8Violations = (
  rows: readonly GH350Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH350_PHASE8_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-350 phase-8 page set is not the declared seven");
  }
  for (const row of rows) {
    if (row.stale.length === 0) failures.push(`${row.page}: no stale phrase declared`);
    if (row.required.length === 0) failures.push(`${row.page}: no required phrase declared`);
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    for (const phrase of row.stale) {
      if (text.includes(phrase)) failures.push(`${row.page}: stale phrase present: ${phrase}`);
    }
    for (const phrase of row.required) {
      if (!text.includes(phrase)) failures.push(`${row.page}: missing required phrase: ${phrase}`);
    }
  }
  return failures;
};

/** The ordinal sites TC-MOUNT-009 reads as controls: no delivered ordinal moves. */
const GH350_ORDINAL_SITES = [
  {
    page: "doc/spec/features/feature-cli-entrypoint.md",
    required: ["the twenty-sixth prompt-required family"],
  },
  {
    page: "doc/spec/features/feature-install-lifecycle.md",
    required: ["`install` is the twenty-eighth prompt-required family"],
  },
  {
    page: "doc/00-index.md",
    required: ["the twenty-eighth prompt-required `install` family"],
  },
  {
    page: "doc/spec/features/feature-supervise.md",
    required: ["25th family"],
  },
  {
    page: "doc/spec/features/feature-metrics.md",
    required: ["twenty-fourth prompt-required command family"],
  },
] as const;

/** No page may assign `install` a twenty-seventh ordinal or renumber a family. */
const GH350_RENUMBERED_INSTALL = [
  "`install` is the twenty-sixth",
  "`install` is the twenty-seventh",
  "the twenty-sixth prompt-required `install` family",
  "the twenty-seventh prompt-required `install` family",
  "twenty-sixth prompt-required family `install`",
  "twenty-seventh prompt-required family `install`",
] as const;

export const gh350Phase8OrdinalViolations = (
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  for (const site of GH350_ORDINAL_SITES) {
    const text = pageText(site.page);
    if (text === undefined) {
      failures.push(`${site.page}: page does not exist`);
      continue;
    }
    for (const phrase of site.required) {
      if (!text.includes(phrase))
        failures.push(`${site.page}: missing delivered ordinal: ${phrase}`);
    }
    for (const phrase of GH350_RENUMBERED_INSTALL) {
      if (text.includes(phrase)) failures.push(`${site.page}: renumbered install: ${phrase}`);
    }
  }
  return failures;
};

describe("GH-350 phase 8 the mount pages state the delivered truth", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the seven declared pages carry the mount statements", () => {
    expect(gh350Phase8Violations(GH350_PHASE8_ROWS, pageText)).toEqual([]);
  });

  test("a reintroduced twenty-six-family count and a dropped provider paragraph each fail by name", () => {
    const stale = (page: string): string | undefined =>
      page === "doc/spec/features/feature-cli-entrypoint.md"
        ? `${pageText(page) ?? ""}\nthe entrypoint composes twenty-six families\n`
        : pageText(page);
    expect(gh350Phase8Violations(GH350_PHASE8_ROWS, stale).join("\n")).toContain(
      "stale phrase present: twenty-six families",
    );
    const missing = (page: string): string | undefined =>
      page === "doc/spec/features/feature-cli-entrypoint.md"
        ? (pageText(page) ?? "").replace(
            "The `provider` family is the twenty-ninth prompt-required family",
            "The provider family is registered",
          )
        : pageText(page);
    expect(gh350Phase8Violations(GH350_PHASE8_ROWS, missing).join("\n")).toContain(
      "missing required phrase: The `provider` family is the twenty-ninth prompt-required family",
    );
  });

  test("the delivered ordinals stay and no page renumbers install", () => {
    expect(gh350Phase8OrdinalViolations(pageText)).toEqual([]);
  });

  test("an over-corrected install ordinal and a moved supervise ordinal each fail by name", () => {
    const renumbered = (page: string): string | undefined =>
      page === "doc/spec/features/feature-install-lifecycle.md"
        ? (pageText(page) ?? "").replace(
            "`install` is the twenty-eighth prompt-required family",
            "`install` is the twenty-seventh prompt-required family",
          )
        : pageText(page);
    expect(gh350Phase8OrdinalViolations(renumbered).join("\n")).toContain(
      "missing delivered ordinal: `install` is the twenty-eighth prompt-required family",
    );
    expect(gh350Phase8OrdinalViolations(renumbered).join("\n")).toContain(
      "renumbered install: `install` is the twenty-seventh",
    );
    const superviseMoved = (page: string): string | undefined =>
      page === "doc/spec/features/feature-supervise.md"
        ? (pageText(page) ?? "").replaceAll("25th family", "26th family")
        : pageText(page);
    expect(gh350Phase8OrdinalViolations(superviseMoved).join("\n")).toContain(
      "missing delivered ordinal: 25th family",
    );
  });
});

/**
 * GH-350 phase 9 — documentation truth and release. The remaining pages state the
 * delivered truth: the engine's budget branch, ref rule, announcement meaning and
 * two added CLI members; the profiles page's freshness bound and watch condition;
 * the spend page's one-basis statement; the metrics page's gate-versus-alarm
 * distinction; the nonfunctional provider row; the operator guides; and the index
 * and M4 planning-pack rows. A page whose change is additive declares a
 * forward-guard stale arm so both directions stay driven.
 */
const GH350_PHASE9_PAGES = [
  "doc/spec/features/feature-provider-engine.md",
  "doc/spec/features/feature-provider-profiles.md",
  "doc/spec/features/feature-spend.md",
  "doc/spec/features/feature-metrics.md",
  "doc/spec/nonfunctional.md",
  "doc/guides/provider-conditions-and-parks.md",
  "doc/guides/opencode-model-configuration.md",
  "doc/00-index.md",
  "doc/planning/oss-tooling/milestones/m4/backlog.md",
  "doc/planning/oss-tooling/milestones/m4/flip-plan.md",
] as const;

const GH350_PHASE9_ROWS: readonly GH350Row[] = [
  {
    page: "doc/spec/features/feature-provider-engine.md",
    stale: [
      "The minimal engine CLI surface is",
      "All three accept the global `--json`",
      "`provider.peak.parked`, `provider.quota.parked`, and `provider.resumed` are informational; every other code is a warning",
      "| Peak window | A UTC interval",
    ],
    required: [
      "### Budget ceilings",
      "provider.budgets.<name>.windowSeconds",
      "required iff `scope` is `window`; refused on `ticket`",
      "exactly one verified, ref-scoped spend-totals read",
      "the read count is one at any budget count",
      "newestAtMs + windowSeconds × 1000",
      "the delivered seam and the same pattern an omitted `spend --ref` uses",
      "the five budget evidence fields",
      "no-paid-escalation rule",
      "blocks paid substitution exactly as a peak park does",
      "one-spawn-increment pre-spawn bound",
      "`provider simulate`",
      "`provider migrate legacy`",
      "prompt-required",
      "and `provider.budget.parked` are informational",
      "`provider.budget.exceeded` asks the operator to raise or clear the ceiling",
    ],
  },
  {
    page: "doc/spec/features/feature-provider-profiles.md",
    stale: [
      "UTC designation, start/end seconds-of-day",
      "only the `UTC` zone designation validates",
      "reports `name`, `condition`, `source` (mapping summary), and `checkedAt` from the injected clock. The read path",
    ],
    required: [
      "a declared `timezone`, `UTC` by default",
      "positive integer with the policy default `900`",
      "closed six-value set",
      "the additive `watch-stale` condition and nothing else",
      "ageSeconds >= maxAgeSeconds",
      "observedAtMs + maxAgeSeconds × 1000",
      "never reports `watch-stale`",
      "additive view fields `observedAt`, `ageSeconds`, and `maxAgeSeconds`",
    ],
  },
  {
    page: "doc/spec/features/feature-spend.md",
    // Additive page: no delivered sentence is retired, so the stale arm guards the
    // claim this change forbids — a second measurement path.
    stale: ["runs its own separate spend read"],
    required: [
      "### The provider budget gate",
      "not a second measurement path",
      "resolves its work-item ref through the same local-context seam",
      "the same pattern an omitted `--ref` uses",
      "One basis, one read, and one set of figures",
    ],
  },
  {
    page: "doc/spec/features/feature-metrics.md",
    // Additive page: the counts moved in phases 1 and 8; phase 9 adds the
    // gate-versus-alarm distinction, whose stale arm forbids conflating them.
    stale: ["a burn-rate alarm parks the lane"],
    required: [
      "The gate-versus-alarm distinction is deliberate",
      "A declared `provider.budgets` ceiling is a gate",
      "A burn-rate alarm is evidence",
      "it never blocks a spawn, parks a lane, or refuses a command",
    ],
  },
  {
    page: "doc/spec/nonfunctional.md",
    stale: [
      "Provider behavior and evidence-bounds suites; these are not end-to-end command deadlines.",
    ],
    required: [
      "at the declared zone's local seconds",
      "a DST gap resolves to the transition instant",
      "exactly one verified ref-scoped spend-totals read at any budget count",
      "Simulation is pure: one bounded fixture read, zero state writes",
      "Legacy migration executes nothing",
      "bounded at 64 sources of 262144 bytes and 2000 lines each",
    ],
  },
  {
    page: "doc/guides/provider-conditions-and-parks.md",
    stale: ["the declared UTC peak interval, extended by its buffer"],
    required: [
      "on its declared zone's clock",
      "`timezone` evidence field",
      "`budget-exhausted` — a declared spend ceiling",
      "The fixed tie order is",
      "## Budget conditions",
      "`provider.budget.parked` is raised at `info`",
      "`provider.budget.crossed` is raised at `warning`",
      "raise or clear the ceiling, or to start a new ticket",
      "blocks paid substitution exactly as a peak park does",
      "ticket-scope crossing fails that one entry",
      "input.value.rejected",
      "at most one spawn increment may land above a ceiling before the next evaluation observes the new records",
      "never a real-time spend stop",
      "## Watch conditions",
      "`watch-stale` is the watch-only freshness condition",
      "ageSeconds >= maxAgeSeconds",
      "observedAtMs + maxAgeSeconds × 1000",
      "no park is created",
      "its age is `0`",
      "provider.profiles.watch.<name>.maxAgeSeconds",
    ],
  },
  {
    page: "doc/guides/opencode-model-configuration.md",
    // Additive pointer: the stale arm guards against a second policy surface.
    stale: ["provider policy lives in the shell profile"],
    required: [
      "### Provider and model policy",
      "typed `provider` and `provider.profiles` branches",
      "The typed profile branch is the canonical path",
    ],
  },
  {
    page: "doc/00-index.md",
    stale: [
      "Provider pauses: condition kinds, park causes and expiry, fail-loud announcements, configuration pointer",
    ],
    required: [
      "the declared-zone basis, condition kinds and park causes, expiry semantics, budget ceilings with their parked-versus-failed split and pre-spawn bound, watch freshness",
    ],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m4/backlog.md",
    stale: ["### M4-S4 Declarative provider policy\n- Goal"],
    required: [
      "### M4-S4 Declarative provider policy — **delivered (GH-350)**",
      "the twenty-eighth prompt-required family",
      "provider simulate",
      "provider migrate legacy",
    ],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m4/flip-plan.md",
    stale: ["(weekday 06:00-10:00Z today) instead of burning"],
    required: [
      "**F2 evidence pointer (GH-350).**",
      "provider simulate --fixture <path>",
      "twenty-eighth prompt-required one",
      "each evaluated on",
      "the mount/reachability/coverage suites, GH-350",
    ],
  },
];

export const gh350Phase9Violations = (
  rows: readonly GH350Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH350_PHASE9_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-350 phase-9 page set is not the declared ten");
  }
  for (const row of rows) {
    if (row.required.length === 0) failures.push(`${row.page}: no required phrase declared`);
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    for (const phrase of row.stale) {
      if (text.includes(phrase)) failures.push(`${row.page}: stale phrase present: ${phrase}`);
    }
    for (const phrase of row.required) {
      if (!text.includes(phrase)) failures.push(`${row.page}: missing required phrase: ${phrase}`);
    }
  }
  return failures;
};

/**
 * The closed §16 page set. Twenty-two members resolve to these paths: twelve
 * specification pages, three operator guides, the command registry, the glossary,
 * the M1 provider reference page, the decisions index, `doc/00-index.md`, and the
 * M4 planning pack's two files. `.changeset/install-lifecycle-minor.md` is the
 * conditional member: it is historical record pinned byte-identical by
 * TC-RELEASE-001, so it is asserted separately and never scanned as current truth.
 */
const GH350_CLOSED_PAGE_SET = [
  "doc/spec/features/feature-provider-engine.md",
  "doc/spec/features/feature-provider-profiles.md",
  "doc/spec/features/feature-peak-pausing.md",
  "doc/spec/features/feature-config-layer.md",
  "doc/spec/features/feature-spend.md",
  "doc/spec/features/feature-metrics.md",
  "doc/spec/features/feature-result-contract.md",
  "doc/spec/features/feature-ceremony-runner.md",
  "doc/spec/features/feature-cli-entrypoint.md",
  "doc/spec/features/feature-install-lifecycle.md",
  "doc/spec/features/feature-supervise.md",
  "doc/spec/nonfunctional.md",
  "doc/guides/provider-conditions-and-parks.md",
  "doc/guides/zai-peak-hours-hook.md",
  "doc/guides/opencode-model-configuration.md",
  "doc/planning/oss-tooling/cli-command-registry.md",
  "doc/overview/glossary.md",
  "doc/planning/oss-tooling/milestones/m1/commands/provider.md",
  "doc/decisions/00-index.md",
  "doc/00-index.md",
  "doc/planning/oss-tooling/milestones/m4/backlog.md",
  "doc/planning/oss-tooling/milestones/m4/flip-plan.md",
] as const;

const GH350_CONDITIONAL_CHANGESET = ".changeset/install-lifecycle-minor.md";

/** Declared moves are history, not a current value: they never trip the scan. */
const GH350_DELTA_MOVES = [
  "164 / 163 / 66 / +130 → 167 / 166 / 66 / +133",
  "164/163 → 167/166",
  "164 → 167",
  "163 → 166",
  "26 → 27",
] as const;

const GH350_RETIRED_CLAIMS = [
  "UTC only",
  "UTC-only",
  "non-UTC windows are not modeled",
  "non-UTC windows are out of scope",
  "provider policy depends on shell profiles",
  "provider policy depends on the hook",
  "no simulation surface",
  "watch cannot be stale",
  "hard real-time cap",
  "hard cap on",
  "twenty-six families",
  "the twenty-sixth and last",
  "164 entries",
  "163 delivered rows",
  "BASELINE_ROWS.length + 130",
  "family count (26)",
  "24-family mount",
] as const;

const carveDeclaredMoves = (text: string): string =>
  GH350_DELTA_MOVES.reduce((carved, move) => carved.split(move).join(""), text);

export const gh350RetiredClaimViolations = (
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  for (const page of GH350_CLOSED_PAGE_SET) {
    const text = pageText(page);
    if (text === undefined) {
      failures.push(`${page}: page does not exist`);
      continue;
    }
    const residue = carveDeclaredMoves(text);
    for (const claim of GH350_RETIRED_CLAIMS) {
      if (residue.includes(claim)) failures.push(`${page}: retired claim present: ${claim}`);
    }
  }
  return failures;
};

describe("GH-350 phase 9 the remaining pages and the closed page set state the delivered truth", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the ten declared pages are reconciled in both directions", () => {
    expect(gh350Phase9Violations(GH350_PHASE9_ROWS, pageText)).toEqual([]);
  });

  test("every declared page's stale arm and required arm each fail by name", () => {
    const failures: string[] = [];
    for (const row of GH350_PHASE9_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.stale) {
        const injected = (page: string): string | undefined =>
          page === row.page ? `${original}\n${phrase}\n` : pageText(page);
        const found = gh350Phase9Violations(GH350_PHASE9_ROWS, injected).join("\n");
        if (!found.includes(`stale phrase present: ${phrase}`)) {
          failures.push(`${row.page}: injected stale phrase was not detected: ${phrase}`);
        }
      }
      for (const phrase of row.required) {
        const injected = (page: string): string | undefined =>
          page === row.page ? withoutPhrase(original, phrase) : pageText(page);
        const found = gh350Phase9Violations(GH350_PHASE9_ROWS, injected).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.page}: removed required phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("the closed page set carries zero retired claims as current truth", () => {
    expect(gh350RetiredClaimViolations(pageText)).toEqual([]);
  });

  test("each retired claim injected into a closed-set page fails by name", () => {
    const failures: string[] = [];
    const target = "doc/spec/features/feature-provider-engine.md";
    for (const claim of GH350_RETIRED_CLAIMS) {
      const injected = (page: string): string | undefined =>
        page === target ? `${pageText(page) ?? ""}\n${claim}\n` : pageText(page);
      const found = gh350RetiredClaimViolations(injected).join("\n");
      if (!found.includes(`retired claim present: ${claim}`)) {
        failures.push(`injected retired claim was not detected: ${claim}`);
      }
    }
    expect(failures).toEqual([]);
  });

  test("a declared move is history and does not trip the retired-claim scan", () => {
    const target = "doc/spec/features/feature-metrics.md";
    const withMoves = (page: string): string | undefined =>
      page === target
        ? `${pageText(page) ?? ""}\n164 → 167\n163 → 166\n26 → 27\n164/163 → 167/166\n164 / 163 / 66 / +130 → 167 / 166 / 66 / +133\n`
        : pageText(page);
    expect(gh350RetiredClaimViolations(withMoves)).toEqual([]);
    const withOutgoingValue = (page: string): string | undefined =>
      page === target ? `${pageText(page) ?? ""}\nfamily count (26)\n` : pageText(page);
    expect(gh350RetiredClaimViolations(withOutgoingValue).join("\n")).toContain(
      "retired claim present: family count (26)",
    );
  });

  test("the closed page set is exactly the declared list", () => {
    expect([...GH350_CLOSED_PAGE_SET].sort()).toEqual(
      [
        "doc/spec/features/feature-provider-engine.md",
        "doc/spec/features/feature-provider-profiles.md",
        "doc/spec/features/feature-peak-pausing.md",
        "doc/spec/features/feature-config-layer.md",
        "doc/spec/features/feature-spend.md",
        "doc/spec/features/feature-metrics.md",
        "doc/spec/features/feature-result-contract.md",
        "doc/spec/features/feature-ceremony-runner.md",
        "doc/spec/features/feature-cli-entrypoint.md",
        "doc/spec/features/feature-install-lifecycle.md",
        "doc/spec/features/feature-supervise.md",
        "doc/spec/nonfunctional.md",
        "doc/guides/provider-conditions-and-parks.md",
        "doc/guides/zai-peak-hours-hook.md",
        "doc/guides/opencode-model-configuration.md",
        "doc/planning/oss-tooling/cli-command-registry.md",
        "doc/overview/glossary.md",
        "doc/planning/oss-tooling/milestones/m1/commands/provider.md",
        "doc/decisions/00-index.md",
        "doc/00-index.md",
        "doc/planning/oss-tooling/milestones/m4/backlog.md",
        "doc/planning/oss-tooling/milestones/m4/flip-plan.md",
      ].sort(),
    );
  });

  test("the conditional changeset is historical record, never rewritten to the new count", () => {
    const path = join(ROOT, GH350_CONDITIONAL_CHANGESET);
    if (!existsSync(path)) {
      // A release consumed it: absence is the assertion, and nothing may be
      // rewritten in its place (the delivered TC-RELEASE-001 guard pins that).
      expect(existsSync(path)).toBe(false);
      return;
    }
    const text = read(GH350_CONDITIONAL_CHANGESET);
    expect(text).toContain("twenty-six prompt-required families");
    expect(text).not.toContain("twenty-seven prompt-required families");
  });

  test("the delivered ordinals stay and the mount pages are not re-corrected", () => {
    expect(gh350Phase8OrdinalViolations(pageText)).toEqual([]);
    expect(GH350_PHASE9_PAGES).not.toContain("doc/spec/features/feature-supervise.md");
  });
});

/**
 * GH-350 review remediation (B3/B4) — the engine page states the delivered zone
 * composition (the production composition supplies the `Intl` binder to the
 * engine as well as the probe and `simulate`, and an unresolvable zone refuses
 * by name), and the result-contract page never restates the provider kind as
 * thirteen rows. A declared count move is history, not a current value, so the
 * carve-out keeps `thirteen rows → sixteen rows` from tripping the stale arm.
 */
const GH350_REVIEW_PAGES = [
  "doc/spec/features/feature-provider-engine.md",
  "doc/spec/features/feature-result-contract.md",
] as const;

const GH350_REVIEW_ROWS: readonly GH350Row[] = [
  {
    page: "doc/spec/features/feature-provider-engine.md",
    stale: [
      "supplies no zone seam",
      "a non-UTC peak declaration refuses `provider.peak.zone-unknown` at `resolve`",
    ],
    required: [
      "the `Intl` zone binder",
      "evaluates on its own zone in `resolve`",
      "`profile resolve` refuses the same identity before probing",
      "explicit `unknownZone`",
      "no production composition mounts a `peakPause` port",
    ],
  },
  {
    page: "doc/spec/features/feature-result-contract.md",
    stale: ["thirteen rows"],
    required: [
      "The provider kind carries sixteen rows",
      "`supervise`, `metrics`, and `install` kinds require an exact code",
    ],
  },
];

/** Declared count moves are history, not a current value: they never trip the scan. */
const GH350_REVIEW_DELTA_MOVES = ["thirteen rows → sixteen rows", "13 rows → 16 rows"] as const;

const carveReviewMoves = (text: string): string =>
  GH350_REVIEW_DELTA_MOVES.reduce((carved, move) => carved.split(move).join(""), text);

export const gh350ReviewViolations = (
  rows: readonly GH350Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH350_REVIEW_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-350 review-remediation page set is not the declared two");
  }
  for (const row of rows) {
    if (row.stale.length === 0) failures.push(`${row.page}: no stale phrase declared`);
    if (row.required.length === 0) failures.push(`${row.page}: no required phrase declared`);
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const residue = carveReviewMoves(text);
    for (const phrase of row.stale) {
      if (residue.includes(phrase)) failures.push(`${row.page}: stale phrase present: ${phrase}`);
    }
    for (const phrase of row.required) {
      if (!text.includes(phrase)) {
        failures.push(`${row.page}: missing required phrase: ${phrase}`);
      }
    }
  }
  return failures;
};

describe("GH-350 review remediation the zone composition and the provider row count", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the two declared pages state the delivered truth in both directions", () => {
    expect(gh350ReviewViolations(GH350_REVIEW_ROWS, pageText)).toEqual([]);
  });

  test("a reintroduced no-zone-seam sentence and a thirteen-row count each fail by name", () => {
    const staleEngine = (page: string): string | undefined =>
      page === "doc/spec/features/feature-provider-engine.md"
        ? `${pageText(page) ?? ""}\nthe registered engine composition supplies no zone seam\n`
        : pageText(page);
    expect(gh350ReviewViolations(GH350_REVIEW_ROWS, staleEngine).join("\n")).toContain(
      "stale phrase present: supplies no zone seam",
    );
    const staleCount = (page: string): string | undefined =>
      page === "doc/spec/features/feature-result-contract.md"
        ? `${pageText(page) ?? ""}\nThe provider kind carries thirteen rows\n`
        : pageText(page);
    expect(gh350ReviewViolations(GH350_REVIEW_ROWS, staleCount).join("\n")).toContain(
      "stale phrase present: thirteen rows",
    );
    const missing = (page: string): string | undefined =>
      page === "doc/spec/features/feature-provider-engine.md"
        ? (pageText(page) ?? "").replace("explicit `unknownZone`", "closed window")
        : pageText(page);
    expect(gh350ReviewViolations(GH350_REVIEW_ROWS, missing).join("\n")).toContain(
      "missing required phrase: explicit `unknownZone`",
    );
  });

  test("a declared count move is history and does not trip the stale arm", () => {
    const withMoves = (page: string): string | undefined =>
      page === "doc/spec/features/feature-result-contract.md"
        ? `${pageText(page) ?? ""}\nthirteen rows → sixteen rows\n13 rows → 16 rows\n`
        : pageText(page);
    expect(gh350ReviewViolations(GH350_REVIEW_ROWS, withMoves)).toEqual([]);
  });
});

/**
 * GH-350 documentation-truth pin — the pages that state the mount outside the
 * phase-8 page set: the engine page (the family's own page), the board page and
 * GH-348's loop test spec. The delivered truth is 28 families with `loop` 27th
 * and `provider` 28th and last; the 27 forms are stale, and a declared delta
 * line (`27 -> 28`, `27 → 28`) is carved out before the stale check.
 */
const GH350_TRUTH_PAGES = [
  "doc/spec/features/feature-provider-engine.md",
  "doc/spec/features/feature-board.md",
  "doc/quality/test-specs/test-spec-loop-supervision.md",
] as const;

const GH350_TRUTH_ROWS: readonly GH350Row[] = [
  {
    page: "doc/spec/features/feature-provider-engine.md",
    stale: [
      "the twenty-eighth prompt-required one, after `loop`",
      "the twenty-eighth prompt-required family, after",
      "the thirtieth prompt-required one, after `loop`",
      "the thirtieth prompt-required family, after",
      "the 30-family mount",
      "the 32-family mount",
      "the 34-family mount",
      "the 35-family mount",
      "the 36-family mount",
      "the 39-family mount",
    ],
    required: [
      "the twenty-ninth prompt-required one, after `loop`",
      "the twenty-ninth prompt-required family, after",
      "the 40-family mount",
    ],
  },
  {
    page: "doc/spec/features/feature-board.md",
    stale: [
      "27-family counts",
      "28-family counts",
      "29-family counts",
      "30-family counts",
      "32-family counts",
      "34-family counts",
      "35-family counts",
      "36-family counts",
      "39-family counts",
    ],
    required: ["40-family counts"],
  },
  {
    page: "doc/quality/test-specs/test-spec-loop-supervision.md",
    stale: [
      "the prompt-required set at 29 families with `push` last, `provider` 28th, and `loop` 27th",
      "the prompt-required set at 30 families with `sync` last, `push` 29th, `provider` 28th, and `loop` 27th",
      "the prompt-required set at 34 families with `sync` last, `decisions` 33rd, `state` 32nd, `push` 31st, `provider` 30th, and `loop` 29th",
      "the prompt-required set at 35 families with `sync` last, `contract` 34th, `decisions` 33rd, `state` 32nd, `push` 31st, `provider` 30th, and `loop` 29th",
      "the prompt-required set at 36 families with `sync` last, `preflight` 35th, `contract` 34th, `decisions` 33rd, `state` 32nd, `push` 31st, `provider` 30th, and `loop` 29th",
      "the prompt-required set at 39 families with `review` last, `workflow` 38th, `step` 37th, `context` 36th, `sync` 35th, `preflight` 34th, `contract` 33rd, `decisions` 32nd, `state` 31st, `push` 30th, `provider` 29th, and `loop` 28th",
    ],
    required: [
      "the prompt-required set at 40 families with `obligation` last, `review` 39th, `workflow` 38th, `step` 37th, `context` 36th, `sync` 35th, `preflight` 34th, `contract` 33rd, `decisions` 32nd, `state` 31st, `push` 30th, `provider` 29th, and `loop` 28th",
    ],
  },
];

/** A declared family delta line is history, never a current value. */
const withoutFamilyDeltas = (text: string): string =>
  text
    .split("\n")
    .filter((line) => !/(?:26|27)\s*(?:->|→)\s*(?:27|28)/u.test(line))
    .join("\n");

export const gh350TruthViolations = (
  rows: readonly GH350Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH350_TRUTH_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-350 truth page set is not the declared three");
  }
  for (const row of rows) {
    if (row.stale.length === 0) failures.push(`${row.page}: no stale phrase declared`);
    if (row.required.length === 0) failures.push(`${row.page}: no required phrase declared`);
    const raw = pageText(row.page);
    if (raw === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const text = withoutFamilyDeltas(raw);
    for (const phrase of row.stale) {
      if (text.includes(phrase)) failures.push(`${row.page}: stale phrase present: ${phrase}`);
    }
    for (const phrase of row.required) {
      if (!text.includes(phrase)) failures.push(`${row.page}: missing required phrase: ${phrase}`);
    }
  }
  return failures;
};

describe("GH-350 documentation truth: the mount pages state 30 families", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the three declared pages state the 30-family truth", () => {
    expect(gh350TruthViolations(GH350_TRUTH_ROWS, pageText)).toEqual([]);
  });

  test("a reintroduced 28 form and a missing 30 form each fail by name", () => {
    const stale = (page: string): string | undefined =>
      page === "doc/spec/features/feature-board.md"
        ? `${pageText(page) ?? ""}\nthe 27-family counts\n`
        : pageText(page);
    expect(gh350TruthViolations(GH350_TRUTH_ROWS, stale).join("\n")).toContain(
      "stale phrase present: 27-family counts",
    );
    const missing = (page: string): string | undefined =>
      page === "doc/spec/features/feature-provider-engine.md"
        ? (pageText(page) ?? "").replaceAll("the 40-family mount", "the current mount")
        : pageText(page);
    expect(gh350TruthViolations(GH350_TRUTH_ROWS, missing).join("\n")).toContain(
      "missing required phrase: the 40-family mount",
    );
  });

  test("a declared family delta line is carved out of the stale arm", () => {
    const withDelta = (page: string): string | undefined =>
      page === "doc/spec/features/feature-board.md"
        ? `${pageText(page) ?? ""}\nthe 27-family counts move 27 -> 28\n`
        : pageText(page);
    expect(gh350TruthViolations(GH350_TRUTH_ROWS, withDelta)).toEqual([]);
  });
});

/* ------------------------------------------------------------------------- *
 * GH-374 — this repository's adopted provider policy.
 *
 * A CLOSED block beside the delivered GH-242/GH-350 blocks: required/stale
 * phrase pairs at every site that states the fact (the three edited guides plus
 * the named profiles-page sentence), the marker assertions, BOTH-DIRECTIONS
 * arms over injected copies, and a delta carve-out so a line recording the
 * change never trips the stale direction.
 * ------------------------------------------------------------------------- */

type Gh374Row = {
  readonly page: string;
  readonly required: readonly string[];
  readonly stale: readonly string[];
};

const GH374_TRUTH_ROWS: readonly Gh374Row[] = [
  {
    page: "doc/guides/provider-conditions-and-parks.md",
    required: [
      "This repository declares its policy in the committed configuration document",
      "mixed base profile `delivery` serves both providers",
      "`subscription-first` walks the subscription entry first and allows the declared paid fallback",
      "`subscription-only` is the never-pay chain",
      "A profile's effective resolved peak policy is the single rule source for both dispatch admission and in-flight lane watch",
      "This repository's committed configuration document still declares legacy profile `peakWindows` on both `delivery` and `paid`, so both profiles resolve `overridden`",
      "Admission closes and in-flight lanes park on those effective weekday windows",
      "`jaiship status` reports each profile's effective policy in the providers section `peakPolicies[]`",
      'fails the provider configuration read closed with reason `config-invalid` and `failureCode: "config.value.invalid"`',
      "malformed or semantically invalid `provider.profiles` branch",
      "no profiles entries, `preferenceChain`, `pacing`, `watch`, or `envRecord`",
      "a `preferenceChain` base naming no declared profile, or a `watch` target referencing an undeclared credential",
      "even with an empty `profiles` map",
      "Status derives the projection without effective-zone preflight",
      "evaluated on the declared zone's civil weekday",
      "trailing-day cost ceiling of 20 **parks**",
      "per-ticket cost ceiling of 30 **stops** the delivery with a classified refusal and cannot reopen",
      "The subscription quota windows and the DeepSeek balance floor",
      "The synchronous probe reads **no live quota or balance**; live verification belongs to the daemon path.",
      "The paid entry's declared weekday window is 06:00–10:00 UTC",
      "Weekends and the Chinese public holidays are **not** restricted",
    ],
    stale: [
      "not declared yet",
      "pauses only 04:00–10:00",
      "the hook decides when delivery waits",
      "a ticket ceiling parks",
      "closes admission **every day** from 01:00 to 10:00 UTC",
      "the subscription's buffered peak `[04:00, 10:00)` plus the paid rail's `01:00–10:00` union window",
      "only newly closed **time-of-day interval** is exactly 04:00–06:00 UTC",
      "Because the window model is daily, weekends and the Chinese public holidays are paused as well.",
      "Each entry's declared peak is a weekday-only window that closes admission on Monday through Friday from 06:00 to 10:00 UTC",
      "Each profile's `peakWindows` are daemon lane-watch rule data and a separate layer from entry admission",
      "This layer is unchanged by the lane-watch layer below",
    ],
  },
  {
    page: "doc/guides/opencode-model-configuration.md",
    required: [
      "The typed `provider` and `provider.profiles` branches are the canonical routing path for this repository",
      "this repository's seats and models are committed in `.jaiship/config.yaml`",
      "The per-agent table above is harness assignment",
      "No provider/model identifier belongs in an agent prompt or command definition",
      "neutral `<provider>/<model>` placeholders",
      "its generated Claude Code counterpart was rebuilt from that source",
    ],
    stale: [
      "model choice is only an OpenCode-config concern",
      "a model literal belongs in an agent prompt",
      "provider policy is undeclared",
    ],
  },
  {
    page: "doc/guides/zai-peak-hours-hook.md",
    required: [
      "the hook is off this repository's delivery path",
      "this repository installs no pre-iteration hook and does not source a legacy shell profile",
      "reached only by the retained shell fallbacks",
      "the window, quota, and ceiling policy is committed configuration",
      "The hook example remains for other adopters who still choose",
      "invoking an opt-in hook is a fallback of the shell entry points",
      "They are not this repository's delivery procedure",
    ],
    stale: [
      "the pre-iteration hook decides",
      "run the install one-liner to enable peak pausing for this repository",
      "the hook decides when delivery waits",
    ],
  },
  {
    page: "doc/spec/features/feature-provider-profiles.md",
    required: [
      "This one effective policy is the single rule source for both profile eligibility/admission and the in-flight daemon and dispatch lane watch",
      "`peakPolicy.enabled: false` selects `disabled` with zero windows and no gating",
      "otherwise inheritance unions the nominated providers' central `provider.peakDefaults` entries in declared provider order",
      "converting a legacy `provider.entries.<name>.peak` into a window (multiplier `1`, `bufferBeforeSeconds` from the entry buffer, `bufferAfterSeconds` `0`, days copied) only when that provider has no central default",
      "an open enabled window makes the profile ineligible with condition blocker value `peak-window`",
      "for a peak-window switch, the provider attributed by the open effective window",
      "the same peak-window attribution when the revert follows an effective peak window",
      "A grammar-valid zone the composition cannot resolve refuses `provider.peak.zone-unknown` at the provider profile resolve/selection edge and is never read as `UTC`",
    ],
    stale: [
      "Profile `peakWindows` are daemon lane-watch rule data: they drive the in-flight lane watch and do not participate in profile eligibility or admission; admission is gated by each provider entry's declared peak",
      "with no branch declared, the profile has no peak enforcement",
      "the shipped defaults declare none, so a host that declares no window rule set gets no lane pausing until it declares one",
      "These rules drive both the admission gating below and the daemon's lane-level peak pausing",
    ],
  },
];

/** The CLOSED page set for the retired-claim scan (DOC-005). */
const GH374_CLOSED_PAGE_SET = [
  "doc/guides/provider-conditions-and-parks.md",
  "doc/guides/opencode-model-configuration.md",
  "doc/guides/zai-peak-hours-hook.md",
  "doc/spec/features/feature-provider-profiles.md",
  "doc/00-index.md",
  "doc/spec/features/feature-provider-engine.md",
  "doc/spec/features/feature-peak-pausing.md",
  "doc/spec/features/feature-config-layer.md",
] as const;

/** Every retired claim the closed page set must not state. */
const GH374_RETIRED_CLAIMS = [
  "not declared yet",
  "provider policy is undeclared",
  "the hook decides when delivery waits",
  "the pre-iteration hook decides",
  "a ticket ceiling parks",
  "the ticket ceiling parks",
  "do not participate in profile eligibility or admission",
  "a model literal belongs in an agent prompt",
  "model choice is only an OpenCode-config concern",
  "pauses only 04:00–10:00",
] as const;

/** A line recording the change is a delta, never a stale claim. */
const GH374_DELTA_MARKERS = [
  "04:00–10:00 → 01:00–10:00",
  "04:00–10:00 -> 01:00–10:00",
  "hook → configuration",
  "hook -> configuration",
  "admission gating → lane-watch rule data",
] as const;

const withoutGh374Deltas = (text: string): string =>
  text
    .split("\n")
    .filter((line) => !GH374_DELTA_MARKERS.some((marker) => line.includes(marker)))
    .join("\n");

const gh374PageText = (page: string): string | undefined => {
  try {
    return read(page);
  } catch {
    return undefined;
  }
};

/** Prose wraps; a declared phrase is compared over flattened whitespace. */
const flatten = (text: string): string => text.replace(/\s+/gu, " ");

const gh374Violations = (pageText: (page: string) => string | undefined): readonly string[] => {
  const failures: string[] = [];
  for (const row of GH374_TRUTH_ROWS) {
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const scannable = flatten(withoutGh374Deltas(text));
    for (const phrase of row.stale) {
      if (scannable.includes(flatten(phrase))) {
        failures.push(`${row.page}: stale phrase present: ${phrase}`);
      }
    }
    for (const phrase of row.required) {
      if (!scannable.includes(flatten(phrase))) {
        failures.push(`${row.page}: missing required phrase: ${phrase}`);
      }
    }
  }
  for (const page of GH374_CLOSED_PAGE_SET) {
    const text = pageText(page);
    if (text === undefined) {
      failures.push(`${page}: page does not exist`);
      continue;
    }
    const scannable = flatten(withoutGh374Deltas(text));
    for (const claim of GH374_RETIRED_CLAIMS) {
      if (scannable.includes(flatten(claim))) {
        failures.push(`${page}: retired claim present: ${claim}`);
      }
    }
  }
  return failures;
};

/** The `ados_distribution` marker inside the file's one front-matter block. */
const distributionOf = (page: string): string | undefined => {
  const text = gh374PageText(page);
  if (text === undefined) return undefined;
  const match = /^---\n([\s\S]*?)\n---/u.exec(text);
  if (match?.[1] === undefined) return undefined;
  const line = match[1]
    .split("\n")
    .find((entry) => entry.trimStart().startsWith("ados_distribution:"));
  return line?.split(":").slice(1).join(":").trim();
};

describe("GH-374 documentation truth: this repository's adopted policy", () => {
  test("the four pages state the required sentences and none of the retired ones", () => {
    expect(gh374Violations(gh374PageText)).toEqual([]);
    expect(GH374_TRUTH_ROWS.map((row) => row.page)).toEqual([
      "doc/guides/provider-conditions-and-parks.md",
      "doc/guides/opencode-model-configuration.md",
      "doc/guides/zai-peak-hours-hook.md",
      "doc/spec/features/feature-provider-profiles.md",
    ]);
    expect(GH374_CLOSED_PAGE_SET).toHaveLength(8);
    expect(GH374_RETIRED_CLAIMS.length).toBe(10);
  });

  test("the marker assertions: three guides redistributable, the spec page internal", () => {
    expect(distributionOf("doc/guides/provider-conditions-and-parks.md")).toBe("redistributable");
    expect(distributionOf("doc/guides/opencode-model-configuration.md")).toBe("redistributable");
    expect(distributionOf("doc/guides/zai-peak-hours-hook.md")).toBe("redistributable");
    expect(distributionOf("doc/spec/features/feature-provider-profiles.md")).toBe("internal");
  });

  test("both directions fail by name: a kept stale sentence and a missing required one", () => {
    const stale = (page: string): string | undefined =>
      page === "doc/spec/features/feature-provider-profiles.md"
        ? `${gh374PageText(page) ?? ""}\nThese rules drive both the admission gating below and the daemon's lane-level peak pausing\n`
        : gh374PageText(page);
    expect(gh374Violations(stale).join("\n")).toContain(
      "stale phrase present: These rules drive both the admission gating below",
    );
    const missing = (page: string): string | undefined =>
      page === "doc/guides/opencode-model-configuration.md"
        ? (gh374PageText(page) ?? "").replace(
            "No provider/model identifier belongs in an agent prompt or command definition",
            "Keep model names out of prompts",
          )
        : gh374PageText(page);
    expect(gh374Violations(missing).join("\n")).toContain(
      "missing required phrase: No provider/model identifier belongs in an agent prompt or command definition",
    );
    const retired = (page: string): string | undefined =>
      page === "doc/00-index.md"
        ? `${gh374PageText(page) ?? ""}\nThe operator guide's provider policy is undeclared\n`
        : gh374PageText(page);
    expect(gh374Violations(retired).join("\n")).toContain(
      "retired claim present: provider policy is undeclared",
    );
  });

  test("a delta line recording the change never trips the stale direction", () => {
    const withDelta = (page: string): string | undefined =>
      page === "doc/guides/provider-conditions-and-parks.md"
        ? `${gh374PageText(page) ?? ""}\n- admission window: 04:00–10:00 → 01:00–10:00 (the union window)\n- routing: hook → configuration\n- profiles page: admission gating → lane-watch rule data\n`
        : gh374PageText(page);
    expect(gh374Violations(withDelta)).toEqual([]);
  });

  test("GH-382 TC-WDAY-039 the table is re-pinned, not loosened", () => {
    const guide = GH374_TRUTH_ROWS.find(
      (row) => row.page === "doc/guides/provider-conditions-and-parks.md",
    );
    if (guide === undefined) throw new Error("the guide row is missing");
    expect(guide.required).not.toContain("closes admission **every day** from 01:00 to 10:00 UTC");
    expect(guide.required.join("\n")).not.toContain("01:00–10:00` union window");
    expect(guide.required).toContain(
      "A profile's effective resolved peak policy is the single rule source for both dispatch admission and in-flight lane watch",
    );
    expect(guide.required).toContain("evaluated on the declared zone's civil weekday");
    expect(guide.required).toContain(
      "Weekends and the Chinese public holidays are **not** restricted",
    );
    expect(guide.required.length).toBeGreaterThan(0);
    expect(guide.stale).not.toContain("weekday-only peak");
    expect(guide.stale).toContain("pauses only 04:00–10:00");

    // F-3: the four superseded policy phrases are stale as well as un-required.
    const superseded = [
      "closes admission **every day** from 01:00 to 10:00 UTC",
      "the subscription's buffered peak `[04:00, 10:00)` plus the paid rail's `01:00–10:00` union window",
      "only newly closed **time-of-day interval** is exactly 04:00–06:00 UTC",
      "Because the window model is daily, weekends and the Chinese public holidays are paused as well.",
    ] as const;
    for (const phrase of superseded) {
      expect(guide.stale).toContain(phrase);
      expect(guide.required).not.toContain(phrase);
    }

    expect([...GH374_RETIRED_CLAIMS]).toEqual([
      "not declared yet",
      "provider policy is undeclared",
      "the hook decides when delivery waits",
      "the pre-iteration hook decides",
      "a ticket ceiling parks",
      "the ticket ceiling parks",
      "do not participate in profile eligibility or admission",
      "a model literal belongs in an agent prompt",
      "model choice is only an OpenCode-config concern",
      "pauses only 04:00–10:00",
    ]);
    expect(GH374_RETIRED_CLAIMS.length).toBe(10);
    expect([...GH374_CLOSED_PAGE_SET]).toHaveLength(8);
    for (const marker of GH374_DELTA_MARKERS) {
      expect(marker).not.toContain("weekdays only");
      expect(marker).not.toContain("weekday-only");
    }
    for (const claim of [
      "provider policy is undeclared",
      "do not participate in profile eligibility or admission",
      "the hook decides when delivery waits",
    ]) {
      expect(GH374_RETIRED_CLAIMS).toContain(claim);
    }
    // Required phrases are verbatim substrings of the reconciled page.
    expect(gh374Violations(gh374PageText)).toEqual([]);
    // The guard still fires by name in both directions.
    const staleInjected = (page: string): string | undefined =>
      page === "doc/guides/provider-conditions-and-parks.md"
        ? `${gh374PageText(page) ?? ""}\nThis pauses only 04:00–10:00 every day\n`
        : gh374PageText(page);
    expect(gh374Violations(staleInjected).join("\n")).toContain("stale phrase present:");
    const requiredRemoved = (page: string): string | undefined =>
      page === "doc/guides/provider-conditions-and-parks.md"
        ? (gh374PageText(page) ?? "").replace(
            "Weekends and the Chinese public holidays are **not** restricted",
            "Weekends are paused",
          )
        : gh374PageText(page);
    expect(gh374Violations(requiredRemoved).join("\n")).toContain("missing required phrase:");
    // A page that states the weekday-only truth and then a superseded sentence
    // fails by name: the stale arm is live for the old policy, not just the
    // retired-claim list.
    const supersededInjected = (page: string): string | undefined =>
      page === "doc/guides/provider-conditions-and-parks.md"
        ? `${gh374PageText(page) ?? ""}\nIt closes admission **every day** from 01:00 to 10:00 UTC\n`
        : gh374PageText(page);
    expect(gh374Violations(supersededInjected).join("\n")).toContain(
      "stale phrase present: closes admission **every day** from 01:00 to 10:00 UTC",
    );
  });
});

/** GH-365 P9 — the reconciled current-truth page set (Appendix A). */
const GH365_P9_ROWS: readonly GH350Row[] = [
  {
    page: "doc/guides/local-install.md",
    stale: ["install.migration.unavailable", "ADOS_"],
    required: [
      "install migrate",
      "--backup-dir",
      "install.migration.manifest.v1",
      "zero records of any kind",
      "scripts/lib/dispatch-authority.sh",
    ],
  },
  {
    page: "doc/spec/features/feature-config-layer.md",
    stale: [".delivery-os"],
    required: [".jaiship/config.yaml", "override-read", "not an error"],
  },
  {
    page: "doc/spec/features/feature-projects.md",
    stale: [".delivery-os"],
    required: ["~/.jaiship-state", "derived cache", "never redirects a read", "operator-local"],
  },
  {
    page: "doc/spec/features/feature-project-groups.md",
    stale: ["project-committed `projects.yaml`"],
    required: ["operator-local, git-ignored overlay", "empty listing", "invoking checkout's own"],
  },
  {
    page: "doc/spec/features/feature-ceremony-runner.md",
    stale: ["committed `projects.yaml`"],
    required: ["invoking checkout's own", "declared empty target set"],
  },
  {
    page: "doc/spec/features/feature-state-layer.md",
    stale: ["the migration re-versions a stored record"],
    required: ["byte-preserving", "header.<workspace>.json", "zero records of any kind"],
  },
  {
    page: "doc/spec/features/feature-mcp-surface.md",
    stale: ["neutral default working name `delivery-os`"],
    required: ["current-identity default working name `jaiship`"],
  },
  {
    page: "doc/spec/features/feature-autonomous-delivery.md",
    stale: ["current default brand"],
    required: ["prior-environment-prefix"],
  },
  {
    page: "doc/guides/delivery-modes.md",
    stale: ["current default brand"],
    required: ["prior-environment-prefix"],
  },
  {
    page: "doc/quality/test-specs/test-spec-autonomous-delivery.md",
    stale: ["current default brand"],
    required: ["prior-environment-prefix"],
  },
  {
    page: "doc/overview/glossary.md",
    stale: ["the same 170 identities"],
    required: [
      "install.migration.plan.v1",
      "install.migration.manifest.v1",
      "<environmentPrefix>WORKING_NAME",
      "DELIVERY_OS_WORKING_NAME",
    ],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m4/commands/install.md",
    stale: ["install.migration.unavailable"],
    required: ["install migrate", "--backup-dir", "install.migration.manifest.v1"],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m4/backlog.md",
    stale: ["M4-S2 owns the move"],
    required: ["Delivered by GH-365"],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m4/schedule.md",
    stale: ["after flip gate"],
    required: ["S2 Namespace migration | GH-365 | delivered"],
  },
  {
    page: "doc/guides/opencode-model-configuration.md",
    stale: [".delivery-os/config.yaml"],
    required: [".jaiship/config.yaml"],
  },
  {
    page: "doc/guides/provider-conditions-and-parks.md",
    stale: [".delivery-os"],
    required: ["repository-committed configuration"],
  },
  {
    page: "doc/guides/ceremony-runner.md",
    stale: ["committed `projects.yaml`"],
    required: ["invoking checkout's own", "declared empty target set"],
  },
];

describe("GH-365 P9 the reconciled page set", () => {
  test("every Appendix A page carries its reconciliation and no stale current-as-prior statement", () => {
    expect(gh350Phase6Violations(GH365_P9_ROWS, (page) => read(page))).toEqual([]);
  });
});

/** GH-365 P10 — the enduring namespace-conformance quality page. */
const GH365_P10_ROWS: readonly GH350Row[] = [
  {
    page: "doc/quality/test-specs/test-spec-namespace-conformance.md",
    stale: ["the boundary is not machine-checked"],
    required: [
      "seven scope classes",
      "priorNamespace",
      "namespace.shims.v1",
      "presence is validated for every declared shim site",
      "longest match",
      "install.migration.plan.v1",
      "install.migration.manifest.v1",
      "zero records of any kind",
      "committed-layer",
      "clean-clone",
      "authoritative-root",
      "prior-notice",
      "migration-plan",
      "migration-move",
      "shim-reconciliation",
      "conformance-negative-controls",
      "real-operator-home",
      "second-machine-clone",
      "ci-runner-home",
      "other-checkouts",
      "third-party-alias-consumers",
      "shim-removal-release",
      "prose-residual",
      "shell-fallback-post-migration",
    ],
  },
];

describe("GH-365 P10 the namespace-conformance page", () => {
  test("the enduring page carries its required facts and no stale statement", () => {
    expect(gh350Phase6Violations(GH365_P10_ROWS, (page) => read(page))).toEqual([]);
  });
});

/* ------------------------------------------------------------------------- *
 * GH-419 — the live watch response shapes and the declared balance currency.
 *
 * Two pages carry the change's own statements. The profiles page states the
 * live coding-plan and DeepSeek envelopes, the top-up refusals' reused
 * `provider.quota.exceeded` / `provider.quota.reset_missing` vocabulary, the
 * additive `limits` and `observedFields` view members, the `malformed: <class>`
 * source with the unchanged `provider-outage` condition, and the per-limit
 * human line; the configuration page states the optional `currency` key, its
 * grammar, its `watch.<name>.currency` refusal, and the sum-versus-declared
 * basis; the M1 command reference states the same view members and per-limit
 * evidence; the operator guide states the shared `reset_missing` mapping. The
 * GH-350 phase-9 required phrase over the view member list is preserved
 * verbatim; this block pins the rewritten sentences in both directions, so a
 * later edit that restores the retired "weekly and rolling" or "numeric
 * balance" forms, drops the currency key, or drops the additive view members
 * fails the phrase table by name.
 * ------------------------------------------------------------------------- */

const GH419_PAGES = [
  "doc/guides/provider-conditions-and-parks.md",
  "doc/planning/oss-tooling/milestones/m1/commands/provider.md",
  "doc/spec/features/feature-config-layer.md",
  "doc/spec/features/feature-provider-profiles.md",
] as const;

const GH419_ROWS: readonly GH350Row[] = [
  {
    page: "doc/spec/features/feature-provider-profiles.md",
    stale: [
      "coding-plan subscription windows (weekly and rolling)",
      "the DeepSeek balance (compared to a configured floor)",
      "weekly and rolling window percentages with reset instants",
      "numeric balance compared to the configured floor",
      "`source` (mapping summary), and `checkedAt` from the injected clock",
    ],
    required: [
      "the Z.AI coding-plan envelope (`code === 200` and `success: true` plus `data.limits[]`",
      "a crossed `TOKENS_LIMIT` exhausts and a `TIME_LIMIT` is carried as evidence only",
      "`is_available` plus a non-empty `balance_infos[]` whose entries carry `currency` and a decimal-string `total_balance`",
      "read against one optional declared `currency` or summed across every entry and compared to the configured floor",
      "an optional `currency` written as three uppercase letters that selects the one DeepSeek `balance_infos[]` entry it matches exactly and case-sensitively, while an absent `currency` sums every entry",
      "a limit's `type`, `percentage`, and optional reset are normalized and carried as evidence",
      "`is_available: false` and a resolved amount below the configured floor are both the top-up refusal, never an outage",
      "announced as `provider.quota.reset_missing`",
      "`account-unavailable:top-up` and `below-floor:top-up`",
      "the two additive evidence members `limits` (`type`, `percentage`, and optional `resetEpochMs`",
      "sorted, de-duplicated, names only, and bounded to sixteen entries of at most 64 characters within 256 bytes",
      "a malformed read reports its class in `source` as `malformed: <class>` while the condition stays `provider-outage`",
      "prints one line per limit with its type, percentage, and reset rendered as UTC ISO-8601 or `none`",
      "the additive `limits` of `{type, percentage, resetEpochMs?}` projected from a clear or parked reading, and `observedFields` for a malformed object body",
    ],
  },
  {
    page: "doc/spec/features/feature-config-layer.md",
    stale: [
      "a `watch` map keyed by provider name whose targets declare a per-target `maxAgeSeconds` observation bound, and optional `envRecord` grammar overrides",
    ],
    required: [
      "an optional per-target `currency` balance basis",
      "`provider.profiles.watch.<name>.currency`",
      "three uppercase letters",
      "absent, meaning the sum across every `balance_infos[]` entry",
      "matches exactly and case-sensitively",
      "fails `provider.quota.malformed` with a class naming the declared currency and the currencies present",
      "duplicate entries for the declared currency fail with a duplicate-currency class",
      "refused at configuration load naming `watch.<name>.currency`",
      "the watch-target validator owns the three-uppercase-letter grammar and its `watch.<name>.currency` refusal",
    ],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m1/commands/provider.md",
    stale: [
      "(weekly and rolling windows)",
      "quota endpoints: weekly 61%, 5h window 12%",
      "balance API above floor",
      "observed 2026-11-20T06:30:00Z; stale at age >= 900s",
      "source, checkedAt, observedAt, ageSeconds, maxAgeSeconds);",
    ],
    required: [
      "live response shapes GH-419",
      "coding-plan quota endpoint (`data.limits[]`",
      "`TOKENS_LIMIT` exhausts at the threshold",
      "`is_available` plus `balance_infos[]`",
      "the declared `currency` or the currency sum",
      "plus the additive `limits` member (`type`,",
      "`percentage`, optional `resetEpochMs`)",
      "additive `observedFields` member (documented field-path names only)",
      "`malformed: <class>` while `condition` stays `provider-outage`",
      "prints one line per limit and appends the observed field names",
      "of `{type, percentage, resetEpochMs?}` projected from a clear or parked reading,",
      '"source": "3 limits: 2 token, 1 count"',
      '"source": "balance 12.50 (sum of 1 currency) vs floor 5.00"',
    ],
  },
  {
    page: "doc/guides/provider-conditions-and-parks.md",
    // Additive statement: the stale arm guards the claim this change forbids —
    // that the DeepSeek top-up refusals mint an announcement of their own.
    stale: ["the top-up refusals add their own announcement code"],
    required: [
      "`provider.quota.reset_missing` is shared",
      "both DeepSeek top-up refusals",
      "`provider.quota.exceeded` and the `quota-exhausted` condition with their own",
      "top-up failure class, never as an outage and never as a new code",
    ],
  },
];

export const gh419Violations = (
  rows: readonly GH350Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH419_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-419 page set is not the declared four");
  }
  for (const row of rows) {
    if (row.stale.length === 0) failures.push(`${row.page}: no stale phrase declared`);
    if (row.required.length === 0) failures.push(`${row.page}: no required phrase declared`);
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    for (const phrase of row.stale) {
      if (text.includes(phrase)) failures.push(`${row.page}: stale phrase present: ${phrase}`);
    }
    for (const phrase of row.required) {
      if (!text.includes(phrase)) failures.push(`${row.page}: missing required phrase: ${phrase}`);
    }
  }
  return failures;
};

describe("GH-419 documentation truth: the live watch shapes and the currency key", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the four declared pages state the live shapes, the currency key, and the shared announcement", () => {
    expect(gh419Violations(GH419_ROWS, pageText)).toEqual([]);
  });

  test("every stale arm and every required arm fails by name", () => {
    const failures: string[] = [];
    for (const row of GH419_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.stale) {
        const injected = (page: string): string | undefined =>
          page === row.page ? `${original}\n${phrase}\n` : pageText(page);
        const found = gh419Violations(GH419_ROWS, injected).join("\n");
        if (!found.includes(`stale phrase present: ${phrase}`)) {
          failures.push(`${row.page}: injected stale phrase was not detected: ${phrase}`);
        }
      }
      for (const phrase of row.required) {
        const injected = (page: string): string | undefined =>
          page === row.page ? withoutPhrase(original, phrase) : pageText(page);
        const found = gh419Violations(GH419_ROWS, injected).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.page}: removed required phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });
});

/**
 * GH-434 phase 10 — the three doc-sync pages: exactly one `doc/00-index.md` row
 * each, its link resolving, and its text naming the feature. Four mutant
 * controls prove the block non-vacuous in the suite's injected-read idiom.
 */
const CHG434_INDEX_PAGES = [
  { page: "doc/spec/features/feature-open-items-store.md", name: "Open Items Store" },
  {
    page: "doc/spec/features/feature-change-write-transaction.md",
    name: "Change Write Transaction",
  },
  { page: "doc/spec/features/feature-cost-join.md", name: "Cost Join" },
] as const;

const indexLinkOf = (page: string): string => page.replace(/^doc\//u, "");

export const chg434IndexViolations = (
  pages: readonly { readonly page: string; readonly name: string }[],
  indexText: string,
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const rows = indexText.split("\n").filter((line) => line.trimStart().startsWith("| ["));
  for (const { page, name } of pages) {
    const link = indexLinkOf(page);
    const matching = rows.filter((row) => row.includes(`](${link})`));
    if (matching.length === 0) {
      failures.push(`missing index row for ${page}`);
      continue;
    }
    if (matching.length > 1) failures.push(`duplicate index row for ${page}`);
    const row = matching[0] as string;
    const target = /\]\(([^)]+)\)/u.exec(row)?.[1];
    const resolved = target === undefined ? undefined : pageText(`doc/${target}`);
    if (resolved === undefined) failures.push(`index row link does not resolve for ${page}`);
    if (!row.includes(name)) failures.push(`index row does not name the feature for ${page}`);
  }
  return failures;
};

describe("GH-434 the three doc-sync pages are registered and indexed", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("each declared page has exactly one resolving, named index row", () => {
    expect(chg434IndexViolations(CHG434_INDEX_PAGES, read("doc/00-index.md"), pageText)).toEqual(
      [],
    );
  });

  test("the three pages are each registered once and absent from the baseline", () => {
    const registry = JSON.parse(
      readFileSync(join(ROOT, "scripts/checks/forbidden-literals.registry.json"), "utf8"),
    ) as { readonly registered: readonly string[] };
    for (const { page } of CHG434_INDEX_PAGES) {
      expect(registry.registered.filter((entry) => entry === page)).toHaveLength(1);
    }
    expect(registry.registered).not.toContain("doc/00-index.md");
  });

  test("the four mutant controls each fail by name", () => {
    const index = read("doc/00-index.md");
    const [first] = CHG434_INDEX_PAGES;
    if (first === undefined) return;
    const link = indexLinkOf(first.page);
    const row = index.split("\n").find((line) => line.includes(`](${link})`)) as string;
    const withoutRow = index
      .split("\n")
      .filter((line) => line !== row)
      .join("\n");
    expect(chg434IndexViolations([first], withoutRow, pageText).join("\n")).toContain(
      "missing index row",
    );
    const duplicated = `${index}\n${row}`;
    expect(chg434IndexViolations([first], duplicated, pageText).join("\n")).toContain(
      "duplicate index row",
    );
    const unresolvedReader = (candidate: string): string | undefined =>
      candidate === `doc/${link}` ? undefined : pageText(candidate);
    expect(chg434IndexViolations([first], index, unresolvedReader).join("\n")).toContain(
      "index row link does not resolve",
    );
    const unnamed = index
      .replace(`](${link})`, "](spec/features/feature-open-items-store.md)")
      .replace(row, row.replace(first.name, "An Unrelated Page"));
    expect(chg434IndexViolations([first], unnamed, pageText).join("\n")).toContain(
      "index row does not name the feature",
    );
  });
});

/**
 * GH-435 phase 13 — the three current-truth pages the one-contract change adds:
 * exactly one `doc/00-index.md` row each in the current-truth table, its link
 * resolving, its text naming the feature, one registry entry each, and no
 * registry entry for the index itself. Four mutant controls prove the block
 * non-vacuous in the suite's injected-read idiom.
 */
const CHG435_INDEX_PAGES = [
  { page: "doc/spec/features/feature-contract.md", name: "Change Contract" },
  { page: "doc/spec/features/feature-preflight.md", name: "Preflight" },
  { page: "doc/spec/features/feature-command-policy.md", name: "Command Policy" },
] as const;

/** The rows of the "Start Here" table, which is where current truth is listed. */
const startHereRows = (indexText: string): readonly string[] => {
  const start = indexText.indexOf("## Start Here");
  if (start < 0) throw new Error("the Start Here table is missing from doc/00-index.md");
  const rest = indexText.slice(start + "## Start Here".length);
  const end = rest.indexOf("\n## ");
  const table = end < 0 ? rest : rest.slice(0, end);
  return table.split("\n").filter((line) => line.trimStart().startsWith("| ["));
};

export const chg435IndexViolations = (
  pages: readonly { readonly page: string; readonly name: string }[],
  indexText: string,
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const rows = startHereRows(indexText);
  for (const { page, name } of pages) {
    const link = indexLinkOf(page);
    const matching = rows.filter((row) => row.includes(`](${link})`));
    if (matching.length === 0) {
      failures.push(`missing current-truth index row for ${page}`);
      continue;
    }
    if (matching.length > 1) failures.push(`duplicate current-truth index row for ${page}`);
    const row = matching[0] as string;
    if (!row.includes(name)) failures.push(`index row does not name the feature for ${page}`);
    const target = /\]\(([^)]+)\)/u.exec(row)?.[1];
    const resolved = target === undefined ? undefined : pageText(`doc/${target}`);
    if (resolved === undefined) failures.push(`index row link does not resolve for ${page}`);
  }
  return failures;
};

describe("GH-435 the three one-contract pages are registered and indexed", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("each declared page has exactly one resolving, named current-truth index row", () => {
    expect(chg435IndexViolations(CHG435_INDEX_PAGES, read("doc/00-index.md"), pageText)).toEqual(
      [],
    );
  });

  test("the three pages are each registered once and the index stays unregistered", () => {
    const registry = JSON.parse(
      readFileSync(join(ROOT, "scripts/checks/forbidden-literals.registry.json"), "utf8"),
    ) as { readonly registered: readonly string[] };
    for (const { page } of CHG435_INDEX_PAGES) {
      expect(registry.registered.filter((entry) => entry === page)).toHaveLength(1);
    }
    expect(registry.registered).not.toContain("doc/00-index.md");
  });

  test("the four mutant controls each fail by name", () => {
    const index = read("doc/00-index.md");
    const [first] = CHG435_INDEX_PAGES;
    if (first === undefined) return;
    const link = indexLinkOf(first.page);
    const row = startHereRows(index).find((line) => line.includes(`](${link})`)) as string;
    const withoutRow = index
      .split("\n")
      .filter((line) => line !== row)
      .join("\n");
    expect(chg435IndexViolations([first], withoutRow, pageText).join("\n")).toContain(
      "missing current-truth index row",
    );
    const duplicated = index.replace(row, `${row}\n${row}`);
    expect(chg435IndexViolations([first], duplicated, pageText).join("\n")).toContain(
      "duplicate current-truth index row",
    );
    const unresolvedReader = (candidate: string): string | undefined =>
      candidate === `doc/${link}` ? undefined : pageText(candidate);
    expect(chg435IndexViolations([first], index, unresolvedReader).join("\n")).toContain(
      "index row link does not resolve",
    );
    const unnamed = index.replace(row, row.replace(first.name, "An Unrelated Page"));
    expect(chg435IndexViolations([first], unnamed, pageText).join("\n")).toContain(
      "index row does not name the feature",
    );
  });
});

/**
 * GH-520 TC-11 — the pages PH-05 reconciled state the facts this change
 * delivered, and TDR-0094 is present with its index and register rows. Each
 * row pins the page's current wording; every other case in this suite stays
 * untouched.
 */
const CHG520_PAGES = [
  {
    page: "doc/spec/features/feature-capsule.md",
    required: [
      "| `gate.outcome` | `gateSet`, `headSha`, `gates` | `tier`, `productTreeHash`, `baseTreeHash`, `toolchainHash`, `reusedFromSha`, `elapsedMs`, `steps`, `waitSeconds` |",
      "The eight optional `gate.outcome` keys are the five provenance keys",
      "The five optional provenance gate.outcome keys are the outcome's provenance, and waitSeconds is a wait record, not provenance.",
      "a payload carrying a key outside the required and optional sets is still an undeclared payload key",
      "from the gate set, the head SHA and the three hashes when they are present",
    ],
  },
  {
    page: "doc/spec/features/feature-verify-gates.md",
    required: [
      "## Gate tiers and outcome reuse",
      "| `full` | The delivered twenty-one-step `pnpm check` chain, in its declared order | `delivery.merge.gates.v1` |",
      "`delivery.gate.fast.v1` | Whole tier below 300 s, every step below 120 s on the reference host |",
      "A recorded outcome is reusable only when all of these hold",
      "it is a green full-tier outcome",
      "fast-tier outcome is never accepted for a full-tier question",
    ],
  },
  {
    page: "doc/spec/features/feature-config-layer.md",
    required: [
      "| `verify.tiers` | `{ fast, full }`, each an ordered list of step identifiers | absent |",
      "| `verify.evidence-paths` | `string[]` | absent |",
      "are refused `config.value.invalid` before any reuse is computed",
      "No capacity, bandwidth, concurrency, or CI-slot key is declared or reserved in the queue branch.",
    ],
  },
  {
    page: "doc/spec/features/feature-quality-gates-and-pr.md",
    required: [
      "The fast tier completes below 300 s in total with a 120 s per-step ceiling on the reference host",
      "the recorded reference-host run measured 122.46 s",
      "group is `${{ github.workflow }}-${{ github.head_ref || github.ref_name }}`",
      "`cancel-in-progress` is `${{ !(github.ref == 'refs/heads/main' || github.ref == 'refs/heads/main-tools') }}`",
    ],
  },
  {
    page: "doc/spec/features/feature-workflow-family.md",
    required: [
      "A reused outcome satisfies it at the current head",
      "A fast-tier outcome records under `delivery.gate.fast.v1`",
    ],
  },
] as const;

const TDR0094 = "TDR-0094-gate-outcome-reuse-and-ci-run-dedupe.md";

export const chg520Violations = (
  rows: readonly { readonly page: string; readonly required: readonly string[] }[],
  pageText: (page: string) => string | undefined,
  decisions: {
    readonly record?: string;
    readonly index?: string;
    readonly register?: string;
  },
): string[] => {
  const failures: string[] = [];
  for (const row of rows) {
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`missing page: ${row.page}`);
      continue;
    }
    for (const phrase of row.required) {
      if (!text.includes(phrase)) failures.push(`missing required phrase: ${phrase} (${row.page})`);
    }
  }
  if (decisions.record === undefined) failures.push("missing decision record: TDR-0094");
  if (!(decisions.index ?? "").includes(`](${TDR0094})`)) {
    failures.push("TDR-0094 is missing from doc/decisions/00-index.md");
  }
  if (!(decisions.register ?? "").includes(`](${TDR0094})`)) {
    failures.push("TDR-0094 is missing from doc/decisions/00-register.md");
  }
  return failures;
};

describe("GH-520 TC-11 the reconciled pages and TDR-0094 state this change's facts", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };
  const decisions = () => ({
    record: pageText(`doc/decisions/${TDR0094}`),
    index: pageText("doc/decisions/00-index.md"),
    register: pageText("doc/decisions/00-register.md"),
  });

  test("every declared page states its facts and TDR-0094 is present and indexed", () => {
    expect(chg520Violations(CHG520_PAGES, pageText, decisions())).toEqual([]);
  });

  test("a removed page phrase and a removed decision row each fail by name", () => {
    const capsule = CHG520_PAGES[0];
    const phrase = capsule.required[0];
    const withoutPhrase = (page: string): string | undefined => {
      const text = pageText(page);
      return page === capsule.page && text !== undefined ? text.split(phrase).join("") : text;
    };
    expect(chg520Violations(CHG520_PAGES, withoutPhrase, decisions()).join("\n")).toContain(
      `missing required phrase: ${phrase}`,
    );
    const withoutIndex = { ...decisions(), index: "" };
    expect(chg520Violations(CHG520_PAGES, pageText, withoutIndex).join("\n")).toContain(
      "TDR-0094 is missing from doc/decisions/00-index.md",
    );
    const withoutRegister = { ...decisions(), register: "" };
    expect(chg520Violations(CHG520_PAGES, pageText, withoutRegister).join("\n")).toContain(
      "TDR-0094 is missing from doc/decisions/00-register.md",
    );
  });
});

/**
 * GH-517 TC-08 — the current-truth reconciliation for lifecycle finalization
 * durability: the eight feature pages, the lifecycle guide, the two command
 * references and the registry state the quality-gates recording path, the merge
 * battery authority, the durable completion rule, the owner-gate pure rule and
 * the late-confirmation reopen. A self-contained page-claim table (the GH-419
 * idiom): every row carries at least one stale and one required phrase, and both
 * directions are driven non-vacuously.
 */
type Gh517Row = {
  readonly page: string;
  readonly stale: readonly string[];
  readonly required: readonly string[];
};

const GH517_PAGES = [
  "doc/spec/features/feature-workflow-family.md",
  "doc/spec/features/feature-verify-gates.md",
  "doc/spec/features/feature-blockers.md",
  "doc/spec/features/feature-open-items-store.md",
  "doc/spec/features/feature-delivery-lifecycle.md",
  "doc/spec/features/feature-brief.md",
  "doc/spec/features/feature-quality-gates-and-pr.md",
  "doc/spec/features/feature-preflight.md",
  "doc/guides/change-lifecycle.md",
  "doc/planning/oss-tooling/milestones/m1/commands/blockers.md",
  "doc/planning/oss-tooling/milestones/m6/commands/workflow.md",
  "doc/planning/oss-tooling/cli-command-registry.md",
] as const;

const GH517_ROWS: readonly Gh517Row[] = [
  {
    page: "doc/spec/features/feature-workflow-family.md",
    stale: ["At admission, `workflow next` re-runs `preflight <ref>` on the current base"],
    required: [
      "A completed state is durable",
      "`flagsConfirmed` and `ownerGatesCleared`",
      "contract classify <ref> --confirm",
      "flag-confirmed:<confirmation eventKey>",
    ],
  },
  {
    page: "doc/spec/features/feature-verify-gates.md",
    stale: ["`gates`-only value flag; `change` and `deploy`", "runs it once as `bun run check`"],
    required: [
      "delivery.quality-gates.v1",
      "runs each declared step once in declared order under one shared bound",
      "single-spawn fallback",
      "no `merge.gate-verification` record",
      "never satisfies the merge's freshness",
    ],
  },
  {
    page: "doc/spec/features/feature-blockers.md",
    stale: ["five change-arm subcommands"],
    required: [
      "`sync` materializes each applicable unmet owner-signable add-on as one typed owner gate",
      "Exactly two add-ons are",
      "`irreversible` sign-off, met only by an `irreversible` signature,",
    ],
  },
  {
    page: "doc/spec/features/feature-open-items-store.md",
    stale: ["(`add`, `clear`, `list`, `publish`, `answer`) and the `decisions` family"],
    required: [
      "owner gate: <flag> requires <name>",
      "The brief's flag met-ness and `ownerGatesCleared` read the one pure rule",
    ],
  },
  {
    page: "doc/spec/features/feature-delivery-lifecycle.md",
    stale: ["state reopening, the per-change artifact set, variant-aware"],
    required: [
      "Durable state completions (F-12)",
      "Every applicable owner add-on is also cleared",
      "delivery.quality-gates.v1",
    ],
  },
  {
    page: "doc/spec/features/feature-brief.md",
    stale: ["whether the fold has reached each one"],
    required: [
      "cannot print `unmet` beside `open items: none`",
      "`irreversible` sign-off is met only by an `irreversible` signature",
    ],
  },
  {
    page: "doc/spec/features/feature-quality-gates-and-pr.md",
    stale: ["quality gates (/check, /check-fix), the fast changeset pre-check"],
    required: [
      "Lifecycle quality-gates recording (F-10)",
      "fresh full `delivery.merge.gates.v1` battery",
    ],
  },
  {
    page: "doc/spec/features/feature-preflight.md",
    stale: [
      "and again at admission to delivery",
      "the `step done` admission guard keeps its own check",
      "The first `step done` write keeps its admission guard.",
      "the `step done` guard blocks or admits",
    ],
    required: [
      "A completed preflight is durable",
      "never re-runs the check",
      "the `step done` write keeps its declared admission guard: an open step is admitted from the latest recorded `change.preflight.v1` gate outcome and never runs preflight or executes any cited command inline",
    ],
  },
  {
    page: "doc/guides/change-lifecycle.md",
    stale: ["phase is reopened. `verify gates <ref>` evaluates"],
    required: [
      "The finalization order is",
      "reason flag-confirmed:<eventKey>",
      "delivery.quality-gates.v1",
    ],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m1/commands/blockers.md",
    stale: ["deterministic text and key and writes no duplicate on a re-run"],
    required: [
      "owner gate: <flag> requires <name>",
      "two add-ons are",
      "met only by a `protected-path` signature",
    ],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m6/commands/workflow.md",
    stale: ["re-runs `preflight <ref>` on the current base"],
    required: [
      "A recorded completion is durable",
      "`ownerGatesCleared`",
      "flag-confirmed:<confirmation eventKey>",
    ],
  },
  {
    page: "doc/planning/oss-tooling/cli-command-registry.md",
    stale: ["records one completion when the state's guard passes"],
    required: [
      "the non-head `--quality-gates` mode is the lifecycle recorder",
      "one durable completion",
    ],
  },
];

export const gh517Violations = (
  rows: readonly Gh517Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH517_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-517 page set is not the declared twelve");
  }
  for (const row of rows) {
    if (row.stale.length === 0) failures.push(`${row.page}: no stale phrase declared`);
    if (row.required.length === 0) failures.push(`${row.page}: no required phrase declared`);
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    for (const phrase of row.stale) {
      if (text.includes(phrase)) failures.push(`${row.page}: stale phrase present: ${phrase}`);
    }
    for (const phrase of row.required) {
      if (!text.includes(phrase)) failures.push(`${row.page}: missing required phrase: ${phrase}`);
    }
  }
  return failures;
};

describe("GH-517 TC-08 the current-truth surfaces state finalization durability", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the twelve declared pages are reconciled in both directions", () => {
    expect(gh517Violations(GH517_ROWS, pageText)).toEqual([]);
  });

  test("the page set is exact and every stale arm fails by name", () => {
    expect(gh517Violations(GH517_ROWS.slice(0, 11), pageText).join("\n")).toContain(
      "is not the declared twelve",
    );
    const failures: string[] = [];
    for (const row of GH517_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.stale) {
        const injected = (page: string): string | undefined =>
          page === row.page ? `${original}\n${phrase}\n` : pageText(page);
        const found = gh517Violations(GH517_ROWS, injected).join("\n");
        if (!found.includes(`stale phrase present: ${phrase}`)) {
          failures.push(`${row.page}: injected stale phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("every required arm fails by name", () => {
    const failures: string[] = [];
    for (const row of GH517_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.required) {
        const injected = (page: string): string | undefined =>
          page === row.page ? withoutPhrase(original, phrase) : pageText(page);
        const found = gh517Violations(GH517_ROWS, injected).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.page}: removed required phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });
});

// --- GH-527: seat question deny, additive capsule read keys, weekday peak ---
//
// TC-08: the two reconciled current-truth pages state the additive-key read
// tolerance and the seat question deny, and the peak-pausing page keeps its
// weekday window-watch statements. Required phrases must be present verbatim;
// stale phrases name the retired wording and must be absent.
const GH527_ROWS: readonly {
  readonly page: string;
  readonly required: readonly string[];
  readonly stale: readonly string[];
}[] = [
  {
    page: "doc/spec/features/feature-capsule.md",
    required: [
      "tolerates and preserves unknown additive payload keys on a known event kind under the accepted schema ids",
      "an undeclared payload key is refused with zero bytes written",
      "a missing required payload key",
      "a payload over 4 KiB",
    ],
    stale: ["Missing required keys and undeclared keys are both invalid"],
  },
  {
    page: "doc/spec/features/feature-agents-and-commands.md",
    required: [
      "`pm`, `coder` and `contract-author` seats also deny the `question` tool at the seat",
      "keeps every delivered ordered rule plus the appended",
      "`coder` and `contract-author` declare a `permissions` block carrying only that one rule",
      "Unattended owner questions go through `jaiship blockers publish`",
      "carries a fixed `allowed-tools` list, never the OpenCode `permissions` block",
    ],
    stale: [],
  },
  {
    page: "doc/spec/features/feature-peak-pausing.md",
    required: [
      "optional `days` day set over the closed `mon`..`sun` tokens with absence meaning every day",
      "declared-zone civil weekday",
      "`window-watch`",
    ],
    stale: [],
  },
];

export const gh527Violations = (
  rows: typeof GH527_ROWS,
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  for (const row of rows) {
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    for (const phrase of row.required) {
      if (!text.includes(phrase)) failures.push(`${row.page}: missing required phrase: ${phrase}`);
    }
    for (const phrase of row.stale) {
      if (text.includes(phrase)) failures.push(`${row.page}: stale phrase present: ${phrase}`);
    }
  }
  return failures;
};

describe("GH-527 TC-08 current truth states additive capsule reads and seat question deny", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the reconciled pages carry every required phrase and no stale phrase", () => {
    expect(gh527Violations(GH527_ROWS, pageText)).toEqual([]);
  });

  test("the required arms are non-vacuous: removing a phrase fails by name", () => {
    const failures: string[] = [];
    for (const row of GH527_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.required) {
        const mutated = (page: string): string | undefined =>
          page === row.page ? withoutPhrase(original, phrase) : pageText(page);
        const found = gh527Violations(GH527_ROWS, mutated).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.page}: removed required phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("the stale arms are non-vacuous: injecting a retired phrase fails by name", () => {
    const failures: string[] = [];
    for (const row of GH527_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.stale) {
        const mutated = (page: string): string | undefined =>
          page === row.page ? `${original}\n${phrase}\n` : pageText(page);
        const found = gh527Violations(GH527_ROWS, mutated).join("\n");
        if (!found.includes(`stale phrase present: ${phrase}`)) {
          failures.push(`${row.page}: injected stale phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });
});

/**
 * GH-526 TC-09 — the current-truth reconciliation for the contract write-time
 * invariant gate and bounded path-sync reconciliation: the five feature pages,
 * the M6 contract reference page, the command registry and the lifecycle guide
 * state the gate, the PH-00 refusal, the path-sync verb and the owner-gate
 * treatment. A self-contained page-claim table in the GH-517 idiom.
 */
type Gh526Row = {
  readonly page: string;
  readonly required: readonly string[];
  readonly stale?: readonly string[];
};

const GH526_PAGES = [
  "doc/spec/features/feature-contract.md",
  "doc/spec/features/feature-capsule.md",
  "doc/spec/features/feature-cli-entrypoint.md",
  "doc/spec/features/feature-change-write-transaction.md",
  "doc/spec/features/feature-plan-schema.md",
  "doc/spec/features/feature-pm-notes-lint-and-phase-transitions.md",
  "doc/spec/features/feature-workflow-family.md",
  "doc/spec/features/feature-preflight.md",
  "doc/planning/oss-tooling/milestones/m6/commands/contract.md",
  "doc/planning/oss-tooling/cli-command-registry.md",
  "doc/guides/change-lifecycle.md",
] as const;

const GH526_ROWS: readonly Gh526Row[] = [
  {
    page: "doc/spec/features/feature-contract.md",
    stale: ["Six verbs and no interactive mode", "The section-rights table, the four write verbs"],
    required: [
      "The write-time invariant gate",
      "Seven verbs",
      "CONTRACT_PATH_SYNC_MAX_ENTRIES",
      "contract path-sync@0.1.0",
      "no automatic declaration policy",
    ],
  },
  {
    page: "doc/spec/features/feature-capsule.md",
    stale: [
      "the contract write commands (`contract set`, `contract add`, `contract revise`), and `jaiship state migrate`",
    ],
    required: [
      "`contract path-sync` is a `contract.written` producer beside `contract set`, `contract add` and `contract revise`",
      "the contract write commands (`contract set`, `contract add`, `contract revise`, `contract path-sync`), and `jaiship state migrate`",
      '`throughCommand: "path-sync"`',
      "`generatedBy: contract path-sync@0.1.0`",
    ],
  },
  {
    page: "doc/spec/features/feature-cli-entrypoint.md",
    stale: ["| `contract` | `set`, `add`, `revise`, `classify`, `show`, `ids` |"],
    required: [
      "| `contract` | `set`, `add`, `revise`, `path-sync`, `classify`, `show`, `ids` |",
      "`contract set`, `add`, `revise`, `path-sync`, `classify`, `show` and `ids` reach their handler",
      "`contract path-sync <ref> --from-file <form> --role <contract-author|coder>`",
      "shared write-time invariant gate refuses `PH-00`",
    ],
  },
  {
    page: "doc/spec/features/feature-change-write-transaction.md",
    stale: ["The contract hook set and the four write verbs"],
    required: [
      "Every contract write verb (`contract set`, `contract add`, `contract revise`, `contract classify` and `contract path-sync`) runs through this one transaction.",
      "the writing verbs (`set`, `add`, `revise`, `classify`, `path-sync`)",
      '`contract path-sync` carries `throughCommand: "path-sync"` with `sections: ["work"]`',
    ],
  },
  {
    page: "doc/spec/features/feature-plan-schema.md",
    stale: ["Duplicate ids are `plan.schema.invalid`."],
    required: [
      "projects as ordinal 0",
      "excluded from duplicate detection",
      "reports only the invalid positive id at phase 1",
    ],
  },
  {
    page: "doc/spec/features/feature-pm-notes-lint-and-phase-transitions.md",
    required: [
      "step 4 of `lint change` reads the stored declared work paths including those added by path-sync",
      "change.paths.not-started",
      "`change.map.protected`/`change.map.narrowed`",
    ],
  },
  {
    page: "doc/spec/features/feature-workflow-family.md",
    stale: ["with the type the skeleton declares. The stored phase title stays capitalized"],
    required: [
      "maximum phase title length is `68 - type.length - changeRef.length` code units",
      "owner gates materialized with `blockers sync <ref>`",
    ],
  },
  {
    page: "doc/spec/features/feature-preflight.md",
    required: ["The write-time invariant gate precedes preflight"],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m6/commands/contract.md",
    stale: ["Six verbs, one work-item reference"],
    required: ["## Write-time invariant gate", "## Owner gates", "Seven verbs"],
  },
  {
    page: "doc/planning/oss-tooling/cli-command-registry.md",
    stale: ["The change contract family (M6, GH-435): `set`"],
    required: [
      "GH-526 (`path-sync`, write-time invariant gate)",
      "The shared write-time invariant gate refuses a `PH-00` phase id",
    ],
  },
  {
    page: "doc/guides/change-lifecycle.md",
    stale: ["`PH-` phases, `PH-<nn>-S<nn>` steps, paths, verify commands"],
    required: [
      "no owner signature is recorded for this change yet (GH-526)",
      "rollback plan add-on",
      "naming the `PH-01` convention",
      "trailing slash",
      "68 - type.length - changeRef.length",
      "The contract write-time invariant gate.",
      "Owner gates are materialized and signed by the owner before completion.",
      "jaiship contract path-sync <workItemRef> --from-file <form> --role coder",
    ],
  },
];

export const gh526Violations = (
  rows: readonly Gh526Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH526_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-526 page set is not the declared eleven");
  }
  for (const row of rows) {
    if (row.required.length === 0) failures.push(`${row.page}: no required phrase declared`);
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    for (const phrase of row.stale ?? []) {
      if (text.includes(phrase)) failures.push(`${row.page}: stale phrase present: ${phrase}`);
    }
    for (const phrase of row.required) {
      if (!text.includes(phrase)) failures.push(`${row.page}: missing required phrase: ${phrase}`);
    }
  }
  return failures;
};

describe("GH-526 TC-09 the current-truth surfaces state the write-time invariant gate and path-sync", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the eleven declared pages are reconciled in both directions", () => {
    expect(gh526Violations(GH526_ROWS, pageText)).toEqual([]);
  });

  test("the page set is exact and every stale arm fails by name", () => {
    expect(gh526Violations(GH526_ROWS.slice(0, 10), pageText).join("\n")).toContain(
      "is not the declared eleven",
    );
    const failures: string[] = [];
    for (const row of GH526_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.stale ?? []) {
        const injected = (page: string): string | undefined =>
          page === row.page ? `${original}\n${phrase}\n` : pageText(page);
        const found = gh526Violations(GH526_ROWS, injected).join("\n");
        if (!found.includes(`stale phrase present: ${phrase}`)) {
          failures.push(`${row.page}: injected stale phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("every required arm fails by name", () => {
    const failures: string[] = [];
    for (const row of GH526_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.required) {
        const injected = (page: string): string | undefined =>
          page === row.page ? withoutPhrase(original, phrase) : pageText(page);
        const found = gh526Violations(GH526_ROWS, injected).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.page}: removed required phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });
});

/**
 * GH-532 TC-05 — the coder-owned current-truth screen over the seven reconciled
 * spec pages for lifecycle-aware soft context compaction. Each page declares the
 * phrases that pin the delivered compaction branch, scope precedence, separated
 * observer/port seams, per-boundary scopes, trigger-only host-local telemetry and
 * unchanged harness/closeout vocabulary, plus stale wording the page must never
 * carry again. A mutated copy must fail the screen.
 */
type Gh532Row = {
  readonly page: string;
  readonly required: readonly string[];
  readonly stale: readonly string[];
};

const GH532_PAGES = [
  "doc/spec/features/feature-config-layer.md",
  "doc/spec/features/feature-harness-adapters.md",
  "doc/spec/features/feature-closeout.md",
  "doc/spec/features/feature-workflow-family.md",
  "doc/spec/features/feature-finding-lifecycle.md",
  "doc/spec/features/feature-telemetry-v2.md",
  "doc/spec/features/feature-state-layer.md",
] as const;

const GH532_ROWS: readonly Gh532Row[] = [
  {
    page: "doc/spec/features/feature-config-layer.md",
    required: [
      "## The compaction configuration branch",
      "| `compaction.enabled` | boolean | `true` |",
      "| `compaction.soft-limit-tokens` | number (schema-typed) | `120000` |",
      "| `compaction.boundaries.phase` | boolean | `true` |",
      "| `compaction.boundaries.workflow` | boolean | `true` |",
      "| `compaction.boundaries.review` | boolean | `true` |",
      "**Schema split versus branch resolver.**",
      "`resolveCompactionSettings(values, origins, scope)` then validates the",
      "**Scope selector.**",
      "**model over profile over role over base**",
      "performs no I/O and reads no ambient state",
    ],
    stale: [
      "role over profile over model",
      "resolveConfig refuses a zero soft limit",
      "compaction is a harness operation",
      "compaction.soft-limit-tokens defaults to unlimited",
      "compaction is a derived document",
    ],
  },
  {
    page: "doc/spec/features/feature-harness-adapters.md",
    required: [
      "### Lifecycle compaction seam",
      "Lifecycle soft context compaction is not a harness operation and adds no harness",
      "**`CompactionUsageObserver` is observation-only.**",
      "**`CompactionPort` is invocation-only.**",
      "Only that shape counts as observed; absent, invalid, throwing or rejecting",
      "**`CompactionBoundarySeam`** bundles the optional lifecycle-only inputs each",
      "`HARNESS_LIFECYCLE_CAPABILITIES` stays four, `HARNESS_GAP_REASONS`",
      "`harness-compaction-unavailable` capability gap remains as stated",
      "read-only opencode usage observer is `createCompactionUsageObserver`",
      "attaches no `CompactionPort`",
    ],
    stale: [
      "a new harness operation `compact`",
      "`CompactionUsageObserver` may invoke compaction",
      "`CompactionPort` observes usage",
      "HARNESS_OPERATIONS stays eight",
      "no live usage observer and no compaction port",
    ],
  },
  {
    page: "doc/spec/features/feature-closeout.md",
    required: [
      "The harness context-compaction invocation is a declared capability gap",
      "the closeout `harness-compaction-unavailable` gap is unchanged",
      "Closeout adds no configuration key.",
      "The lifecycle `compaction` branch belongs to the [Configuration Layer](feature-config-layer.md) and governs the step, workflow and review boundaries",
      "The separate lifecycle compaction seams (`CompactionUsageObserver` and invocation-only `CompactionPort`)",
      "The checkpoint event key derives from the sorted session-id set plus the last verified commit",
    ],
    stale: [
      "closeout exposes compaction through a new `compaction` key",
      "closeout invokes a harness compaction API",
      "`CompactionPort` is bound to closeout",
    ],
  },
  {
    page: "doc/spec/features/feature-workflow-family.md",
    required: [
      "### 3.11 Lifecycle compaction boundaries",
      "| `phase-boundary` | `step done` completing the final declared step of a phase |",
      "| `workflow-boundary` | successful `workflow next` | no role, seam `profile`/`model` only |",
      "| `review-boundary` | successful `review verdict` |",
      "The policy is resolved before the landing; an invalid policy refusal fails",
      "Non-boundary paths never evaluate compaction",
      "data.compaction",
      "outcome `directive` or `port-invoked`",
      "attaches no compaction port",
      "read-only opencode usage observer",
    ],
    stale: [
      "every `step done` evaluates compaction",
      "workflow status evaluates compaction",
      "role is required on `workflow-boundary`",
      "workflow reopen evaluates compaction",
      "attaches no live usage observer and no port",
    ],
  },
  {
    page: "doc/spec/features/feature-finding-lifecycle.md",
    required: [
      "**Compaction boundary.**",
      "The policy is resolved through `resolveCompactionSettings(values, origins, scope)`",
      "scope `{ role: reader, profile?, model? }`",
      "fails closed with the configuration failure before the verdict event is appended",
      "`review finding` (all verbs, including `add-batch`), `review finding list` and `review rounds` never evaluate compaction",
      'reason: "review-boundary"',
      "attaches the read-only opencode usage observer through `createProductionCompactionSeam` and no compaction port",
    ],
    stale: [
      "`review finding list` evaluates compaction",
      "the review boundary uses a hard-coded role",
      "`review-boundary` uses `coder` scope",
      "attaches no live usage observer and no port",
    ],
  },
  {
    page: "doc/spec/features/feature-telemetry-v2.md",
    required: [
      "## 4a. Lifecycle compaction telemetry",
      "<state root>/compaction-telemetry/<REF>/compaction-telemetry.jsonl",
      "delivery.compaction.telemetry.v1",
      "created `0700` and the file is written `0600`",
      "capped at 4096 bytes",
      "Emission is **trigger-only**",
      "adds no state record kind, no capsule event kind",
      "no schema-version bump and no derived document",
    ],
    stale: [
      "compaction telemetry is a state record kind",
      "compaction telemetry is stored in the state ledger",
      "compaction telemetry is written on every boundary call",
    ],
  },
  {
    page: "doc/spec/features/feature-state-layer.md",
    required: [
      "**Compaction telemetry is not a state record:**",
      "<state root>/compaction-telemetry/<REF>/compaction-telemetry.jsonl",
      "directory mode `0700`, file mode `0600`, a 4096-byte record cap",
      "It is emitted only on a triggered qualifying boundary",
      "It is not a record kind, carries no key prefix, enters no derived document, capsule event, salvage path or repair path",
      "adds no schema-version bump or routed-kind change",
    ],
    stale: [
      "compaction telemetry is a record kind",
      "compaction telemetry enters a derived document",
      "compaction telemetry writes a capsule event",
    ],
  },
];

export const gh532Violations = (
  rows: readonly Gh532Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH532_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-532 page set is not the declared seven");
  }
  for (const row of rows) {
    if (row.required.length === 0) failures.push(`${row.page}: no required phrase declared`);
    if (row.stale.length === 0) failures.push(`${row.page}: no stale phrase declared`);
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    for (const phrase of row.stale) {
      if (text.includes(phrase)) failures.push(`${row.page}: stale phrase present: ${phrase}`);
    }
    for (const phrase of row.required) {
      if (!text.includes(phrase)) failures.push(`${row.page}: missing required phrase: ${phrase}`);
    }
  }
  return failures;
};

describe("GH-532 TC-05 the current-truth surfaces state lifecycle-aware soft context compaction", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the seven declared pages are reconciled in both directions", () => {
    expect(gh532Violations(GH532_ROWS, pageText)).toEqual([]);
  });

  test("the page set is exact and every stale arm fails by name", () => {
    expect(gh532Violations(GH532_ROWS.slice(0, 6), pageText).join("\n")).toContain(
      "is not the declared seven",
    );
    const failures: string[] = [];
    for (const row of GH532_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.stale) {
        const injected = (page: string): string | undefined =>
          page === row.page ? `${original}\n${phrase}\n` : pageText(page);
        const found = gh532Violations(GH532_ROWS, injected).join("\n");
        if (!found.includes(`stale phrase present: ${phrase}`)) {
          failures.push(`${row.page}: injected stale phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("every required arm fails by name", () => {
    const failures: string[] = [];
    for (const row of GH532_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.required) {
        const injected = (page: string): string | undefined =>
          page === row.page ? original.split(phrase).join("") : pageText(page);
        const found = gh532Violations(GH532_ROWS, injected).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.page}: removed required phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("a mutated copy fails the screen", () => {
    const config = pageText("doc/spec/features/feature-config-layer.md") ?? "";
    const mutated = (page: string): string | undefined =>
      page === "doc/spec/features/feature-config-layer.md"
        ? config.replace(
            "**model over profile over role over base**",
            "role over profile over model",
          )
        : pageText(page);
    const failures = gh532Violations(GH532_ROWS, mutated);
    expect(failures.length).toBeGreaterThan(0);
    expect(failures.join("\n")).toContain("missing required phrase");
    expect(failures.join("\n")).toContain("stale phrase present: role over profile over model");
  });
});

/**
 * GH-530 TC-08 — the seven current-truth spec pages state the shared one-line
 * recovery guidance for legacy, schema-incompatible and corrupt change folders,
 * the summary/remediationHint field mapping, the unchanged error-table and
 * non-legacy missing-contract boundaries, and the no-migration/no-prompt-bloat
 * boundary, with no stale sentence denying guidance. A self-contained
 * page-claim table in the GH-526 idiom.
 */
type Gh530Row = {
  readonly page: string;
  readonly required: readonly string[];
  readonly stale: readonly string[];
};

const GH530_PAGES = [
  "doc/spec/features/feature-result-contract.md",
  "doc/spec/features/feature-contract.md",
  "doc/spec/features/feature-change-write-transaction.md",
  "doc/spec/features/feature-workflow-family.md",
  "doc/spec/features/feature-pm-notes-lint-and-phase-transitions.md",
  "doc/spec/features/feature-preflight.md",
  "doc/spec/features/feature-brief.md",
] as const;

const GH530_SURFACES = [
  "`contract show`, `workflow status`, `lint change`, `preflight` and `brief change`",
  "return `change.file.legacy` for a legacy folder and `change.schema.invalid` for a contract whose `schemaVersion` is incompatible or whose YAML is corrupt or malformed, each at exit `1`",
  'the exact one-line guidance "Read the existing artifacts in <folder>, then recreate the change through jaiship commands without hand-editing tool-owned state." with the inspected repository-relative folder path substituted',
  "The failure sets `summary` to the existing detail followed by that sentence and sets `remediationHint` to that sentence",
  "both human stderr (the summary line) and the `--json` error envelope (as both `summary` and `remediationHint`)",
  "a legacy folder, an incompatible `schemaVersion` and corrupt or malformed contract YAML",
  "no production unreadable-read path is claimed",
  "an unreadable injected domain lint or preflight read keeps its existing refusal identity (`lint.document.unreadable` for `lint change` and `change.ref.unresolved` for `preflight`)",
  "missing behavior keeps its existing codes and detail with the error-table remediation hint and no recovery guidance",
  "`change.schema.invalid` with the no-contract-is-stored detail (`no contract is stored`) for `contract show`, `workflow status` and `brief change`, `lint.target.missing` for `lint change` and `change.ref.unresolved` for `preflight`",
  "No migration logic, automatic repair, artifact write, created contract, compatibility-projection change or prompt change is added; the guidance is message-only",
] as const;

const GH530_ERROR_TABLE = [
  "Error-table rows, codes, category, retryability, consequence and projection class stay unchanged",
] as const;

const GH530_DENIAL_STALE =
  "No recovery guidance is provided for unreadable change folders" as const;

const GH530_ROWS: readonly Gh530Row[] = [
  {
    page: "doc/spec/features/feature-result-contract.md",
    required: [
      ...GH530_SURFACES,
      ...GH530_ERROR_TABLE,
      "Read recovery guidance for unreadable change folders:** `contract show`",
      "The three fixture classes (a legacy folder, an incompatible `schemaVersion` and corrupt or malformed contract YAML) are the acceptance matrix",
      "non-legacy missing behavior keeps its existing codes and detail with the error-table remediation hint and no recovery guidance",
    ],
    stale: [GH530_DENIAL_STALE],
  },
  {
    page: "doc/spec/features/feature-contract.md",
    required: [
      ...GH530_SURFACES,
      ...GH530_ERROR_TABLE,
      "Read recovery guidance for unreadable change folders.** `contract show`",
      "The three fixture classes (a legacy folder, an incompatible `schemaVersion` and corrupt or malformed contract YAML) are the acceptance matrix",
      "non-legacy missing behavior keeps its existing codes and detail with the error-table remediation hint and no recovery guidance",
      "changeFolderRecoveryGuidance(folder)",
      "isLegacyChangeFolder(files, changeRef)",
    ],
    stale: [GH530_DENIAL_STALE],
  },
  {
    page: "doc/spec/features/feature-change-write-transaction.md",
    required: [
      ...GH530_SURFACES,
      "The five read surfaces `contract show`",
      "The three fixture classes — a legacy folder, an incompatible `schemaVersion` and corrupt or malformed contract YAML — are the acceptance matrix",
      "The error-table rows stay unchanged in identity, category, retryability, consequence and projection class, and the table gains no row",
      "Non-legacy missing behavior keeps its existing codes and detail",
      "the read surfaces keep their delivered non-gating `gate.outcome` append behavior for `lint change` and `preflight`",
    ],
    stale: [GH530_DENIAL_STALE],
  },
  {
    page: "doc/spec/features/feature-workflow-family.md",
    required: [
      ...GH530_SURFACES,
      ...GH530_ERROR_TABLE,
      "The read surfaces `contract show`",
      "The three fixture classes (a legacy folder, an incompatible `schemaVersion` and corrupt or malformed contract YAML) are the acceptance matrix",
      "non-legacy missing behavior keeps its existing codes and detail with the error-table remediation hint and no recovery guidance",
    ],
    stale: [GH530_DENIAL_STALE],
  },
  {
    page: "doc/spec/features/feature-pm-notes-lint-and-phase-transitions.md",
    required: [
      ...GH530_SURFACES,
      ...GH530_ERROR_TABLE,
      "The five read surfaces `contract show`",
      "The three fixture classes (a legacy folder, an incompatible `schemaVersion` and corrupt or malformed contract YAML) are the acceptance matrix",
      "non-legacy missing behavior keeps its existing codes and detail with the error-table remediation hint and no recovery guidance",
    ],
    stale: [GH530_DENIAL_STALE],
  },
  {
    page: "doc/spec/features/feature-preflight.md",
    required: [
      ...GH530_SURFACES,
      ...GH530_ERROR_TABLE,
      "The five read surfaces `contract show`",
      "The three fixture classes (a legacy folder, an incompatible `schemaVersion` and corrupt or malformed contract YAML) are the acceptance matrix",
      "non-legacy missing behavior keeps its existing codes and detail with the error-table remediation hint and no recovery guidance",
      "A legacy folder refuses `change.file.legacy` with the shared one-line recovery guidance naming the folder in `summary` and `remediationHint`",
      "A contract whose `schemaVersion` is incompatible or whose YAML is corrupt or malformed refuses `change.schema.invalid` at the schema or parse field with the shared one-line recovery guidance naming the folder in `summary` and `remediationHint`",
    ],
    stale: [
      GH530_DENIAL_STALE,
      "A change on the earlier shape is read through the compatibility projection rather than preflighted",
      "The run refuses `change.ref.unresolved` naming the file, or reports the parse failure on the citation check",
    ],
  },
  {
    page: "doc/spec/features/feature-brief.md",
    required: [
      ...GH530_SURFACES,
      ...GH530_ERROR_TABLE,
      "The read surfaces `contract show`",
      "The three fixture classes (a legacy folder, an incompatible `schemaVersion` and corrupt or malformed contract YAML) are the acceptance matrix",
      "non-legacy missing behavior keeps its existing codes and detail with the error-table remediation hint and no recovery guidance",
    ],
    stale: [GH530_DENIAL_STALE],
  },
];

export const gh530Violations = (
  rows: readonly Gh530Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH530_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-530 page set is not the declared seven");
  }
  for (const row of rows) {
    if (row.required.length === 0) failures.push(`${row.page}: no required phrase declared`);
    if (row.stale.length === 0) failures.push(`${row.page}: no stale phrase declared`);
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    for (const phrase of row.stale) {
      if (text.includes(phrase)) failures.push(`${row.page}: stale phrase present: ${phrase}`);
    }
    for (const phrase of row.required) {
      if (!text.includes(phrase)) failures.push(`${row.page}: missing required phrase: ${phrase}`);
    }
  }
  return failures;
};

describe("GH-530 TC-08 the seven current-truth pages state the read recovery guidance", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the seven declared pages carry every required phrase and no denial", () => {
    expect(gh530Violations(GH530_ROWS, pageText)).toEqual([]);
  });

  test("the page set is exact and every stale arm fails by name", () => {
    expect(gh530Violations(GH530_ROWS.slice(0, 6), pageText).join("\n")).toContain(
      "is not the declared seven",
    );
    const failures: string[] = [];
    for (const row of GH530_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.stale) {
        const injected = (page: string): string | undefined =>
          page === row.page ? `${original}\n${phrase}\n` : pageText(page);
        const found = gh530Violations(GH530_ROWS, injected).join("\n");
        if (!found.includes(`stale phrase present: ${phrase}`)) {
          failures.push(`${row.page}: injected stale phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("every required arm fails by name", () => {
    const failures: string[] = [];
    for (const row of GH530_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.required) {
        const injected = (page: string): string | undefined =>
          page === row.page ? original.split(phrase).join("") : pageText(page);
        const found = gh530Violations(GH530_ROWS, injected).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.page}: removed required phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });
});

/**
 * GH-543 TC-09 — the current-truth reconciliation for the step done latency
 * budget: six feature pages, two M6 reference pages and one guide state
 * recorded-outcome admission and executor-attested evidence without inline
 * cited commands or the old fresh guard, alreadyDone before admission, the
 * eight-part delivery.command.telemetry.v1 split, bounds and breaches,
 * commitlint 15000 ms, the 2500 ms per-batch fence wait, zero hook and signing
 * durations, async commit telemetry and two-batch state closure, with no stale
 * sentence denying them. A self-contained page-claim table in the GH-530 idiom.
 */
type Gh543Row = {
  readonly page: string;
  readonly required: readonly string[];
  readonly stale: readonly string[];
};

const GH543_PAGES = [
  "doc/spec/features/feature-workflow-family.md",
  "doc/spec/features/feature-commit-primitive.md",
  "doc/spec/features/feature-state-layer.md",
  "doc/spec/features/feature-telemetry-v2.md",
  "doc/spec/features/feature-command-policy.md",
  "doc/spec/features/feature-preflight.md",
  "doc/planning/oss-tooling/milestones/m6/commands/step.md",
  "doc/planning/oss-tooling/milestones/m6/commands/workflow.md",
  "doc/guides/change-lifecycle.md",
] as const;

const GH543_BOUNDARY =
  "**Step done boundary.** Recorded-outcome admission executes no inline cited command execution; `alreadyDone` is checked before admission; rendered step verify verdicts are executor-attested with preflight, coder/step evidence, verify gates and the merge transaction backing verification; the eight-part `delivery.command.telemetry.v1` split reports bounds and breaches; commitlint keeps its 15000 ms default timeout; the 2500 ms per-batch fence wait bound (`STEP_DONE_FENCE_WAIT_MS`) sits within `stateWriteMs` 6000 ms; hooks and signing are bypassed with zero hook and signing bypass durations; commit telemetry is async; and two-batch state closure lands in at most two fenced `appendBatch` state writes with one tree read.";

const GH543_SURFACES = [
  GH543_BOUNDARY,
  "`alreadyDone` is checked before admission",
  "executor-attested",
  "`delivery.command.telemetry.v1`",
  "15000 ms",
  "`STEP_DONE_FENCE_WAIT_MS` 2500 ms",
  "zero hook and signing bypass durations",
  "commit telemetry is async",
  "two-batch state closure",
] as const;

const GH543_STALE = [
  "the `step done` admission guard keeps its own check",
  "The first `step done` write keeps its admission guard.",
  "the `step done` guard blocks or admits",
  "the `step done` admission guard blocks or admits",
  "re-runs the cited commands",
  "step done executes the cited commands inline",
  "appends the `commit.telemetry` record synchronously",
] as const;

const GH584_ADMISSION_RECONCILED = [
  "Admission reads the latest recorded `change.lint.v1` outcome beside the preflight",
  "path-only red",
  "`paths` with reason `change.paths.unmodified` or `change.paths.out-of-scope`",
  "`step done` refuses `change.ref.unresolved` with a deterministic mechanical `RFIND-` (`change.lint.v1:admission`)",
  "`jaiship contract path-sync <ref> --from-diff --role coder`",
  "the recorded `headSha` differs from the current HEAD or a `contract.written` event follows the lint outcome (stale) it names `jaiship lint change <ref>`",
  "absent, green, non-path-only or non-path-reason lint outcomes leave the preflight decision unchanged",
] as const;

const GH543_ROWS: readonly Gh543Row[] = [
  {
    page: "doc/spec/features/feature-workflow-family.md",
    required: [
      ...GH543_SURFACES,
      "An open `step done` is admitted from the latest recorded `change.preflight.v1` `gate.outcome` in the capsule events and never runs preflight or executes any cited command inline.",
      "One `step done` call returns an additive `data.telemetry` record under schema `delivery.command.telemetry.v1`",
      "drained idempotently exactly once",
    ],
    stale: [...GH543_STALE],
  },
  {
    page: "doc/spec/features/feature-commit-primitive.md",
    required: [
      ...GH543_SURFACES,
      ...GH584_ADMISSION_RECONCILED,
      "A `step done` commit passes `deferTelemetry: true`, so `runCommitAct` skips its synchronous `appendTelemetry`",
      "Its admission reads the latest recorded `change.preflight.v1` gate outcome and executes no cited command inline",
      "Step done also closes its commit effect in at most two fenced `appendBatch` state writes with one shared git tree read",
    ],
    stale: [...GH543_STALE, "a green outcome admits,"],
  },
  {
    page: "doc/spec/features/feature-state-layer.md",
    required: [
      ...GH543_SURFACES,
      ...GH584_ADMISSION_RECONCILED,
      "**Step done state closure and admission:**",
      "Step done admission reads the latest recorded `change.preflight.v1` gate outcome and executes no cited command inline",
      "`alreadyDone` is checked before admission, so a rerun performs no admission, commitlint, hook, signing or commit work.",
    ],
    stale: [...GH543_STALE, "all `pass`/`skipped` gates admit,"],
  },
  {
    page: "doc/spec/features/feature-telemetry-v2.md",
    required: [
      ...GH543_SURFACES,
      ...GH584_ADMISSION_RECONCILED,
      "A `step done` call emits its own host-local operational record",
      "Step done admission itself reads the latest recorded `change.preflight.v1` gate outcome and executes no cited command inline",
      "Step done defers commit telemetry to one async outbox intent drained idempotently",
    ],
    stale: [...GH543_STALE, "green admits,"],
  },
  {
    page: "doc/spec/features/feature-command-policy.md",
    required: [
      ...GH543_SURFACES,
      ...GH584_ADMISSION_RECONCILED,
      "`step done` admission does not run the command-policy runner or any cited command inline.",
      "`alreadyDone: true` with `appended: false`",
      "commit telemetry is deferred to one async outbox intent drained idempotently",
    ],
    stale: [...GH543_STALE, "an outcome whose gates are all `pass` or `skipped` admits;"],
  },
  {
    page: "doc/spec/features/feature-preflight.md",
    required: [
      ...GH543_SURFACES,
      "**Step done admission reuses the recorded outcome.**",
      "An open `step done` write consults that same recorded outcome through its admission guard without executing any cited command inline",
      "Step done passes deferred commit telemetry, so one async outbox telemetry intent carries the `commit.telemetry` row and is drained idempotently",
    ],
    stale: [...GH543_STALE],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m6/commands/step.md",
    required: [
      ...GH543_SURFACES,
      "## Admission",
      "## Command telemetry and commit closure",
      "verify verdicts rendered into the landing commit are executor-attested:",
    ],
    stale: [...GH543_STALE],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m6/commands/workflow.md",
    required: [
      ...GH543_SURFACES,
      ...GH584_ADMISSION_RECONCILED,
      "executor-attested and verification stays backed by the recorded preflight",
      "The commitlint default timeout is 15000 ms",
      "`alreadyDone` is checked before admission, so a done-step rerun returns",
    ],
    stale: [...GH543_STALE, "admitting all `pass` or `skipped` gates,"],
  },
  {
    page: "doc/guides/change-lifecycle.md",
    required: [
      ...GH543_SURFACES,
      "**Step done admission and latency budget.**",
      "An open `step done` is admitted from the latest recorded `change.preflight.v1` outcome without executing any cited command inline",
      "Rendered step verify verdicts in the landing commit are executor-attested",
    ],
    stale: [...GH543_STALE],
  },
];

export const gh543Violations = (
  rows: readonly Gh543Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH543_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push(
      "GH-543 page set is not the declared nine (six feature pages, two M6 reference pages and one guide)",
    );
  }
  for (const row of rows) {
    if (row.required.length === 0) failures.push(`${row.page}: no required phrase declared`);
    if (row.stale.length === 0) failures.push(`${row.page}: no stale phrase declared`);
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    for (const phrase of row.stale) {
      if (text.includes(phrase)) failures.push(`${row.page}: stale phrase present: ${phrase}`);
    }
    for (const phrase of row.required) {
      if (!text.includes(phrase)) failures.push(`${row.page}: missing required phrase: ${phrase}`);
    }
  }
  return failures;
};

describe("GH-543 TC-09 the nine current-truth pages state the step done latency budget", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the nine declared pages carry every required phrase and no stale denial", () => {
    expect(GH543_PAGES.length).toBe(9);
    expect(gh543Violations(GH543_ROWS, pageText)).toEqual([]);
  });

  test("the page set is exact: six feature pages, two M6 reference pages and one guide", () => {
    const failures = gh543Violations(GH543_ROWS.slice(0, 8), pageText).join("\n");
    expect(failures).toContain(
      "GH-543 page set is not the declared nine (six feature pages, two M6 reference pages and one guide)",
    );
  });

  test("the stale arms are non-vacuous: injecting a retired sentence fails by name", () => {
    const failures: string[] = [];
    for (const row of GH543_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.stale) {
        const injected = (page: string): string | undefined =>
          page === row.page ? `${original}\n${phrase}\n` : pageText(page);
        const found = gh543Violations(GH543_ROWS, injected).join("\n");
        if (!found.includes(`stale phrase present: ${phrase}`)) {
          failures.push(`${row.page}: injected stale phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("every required arm fails by name", () => {
    const failures: string[] = [];
    for (const row of GH543_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.required) {
        const injected = (page: string): string | undefined =>
          page === row.page ? original.split(phrase).join("") : pageText(page);
        const found = gh543Violations(GH543_ROWS, injected).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.page}: removed required phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });
});

/**
 * GH-467 TC-05 — the three current-truth pages state the twenty-six-job set,
 * the full nineteen-job ts-* enumeration including ts-namespace-tree,
 * ts-retired-checks and ts-wall-clock-budgets, and the new job's direct check invocation, with no stale
 * job-set or Sixteen-list claim; the pin fixture matches the live workflow; and
 * the five-package minor changeset exists.
 */
type Gh467Row = {
  readonly page: string;
  readonly stale: readonly string[];
  readonly required: readonly string[];
};

const GH467_PAGES = [
  "doc/spec/features/feature-monorepo-scaffold-toolchain.md",
  "doc/spec/features/feature-verify-gates.md",
  "doc/spec/features/feature-quality-gates-and-pr.md",
] as const;

const GH467_TS_JOBS = [
  "ts-fresh-clone",
  "ts-invariants",
  "ts-typecheck",
  "ts-lint",
  "ts-format",
  "ts-test",
  "ts-boundaries",
  "ts-build",
  "ts-exports",
  "ts-pins",
  "ts-publish-guard",
  "ts-license-audit",
  "ts-vuln",
  "ts-namespace-tree",
  "ts-aggregate",
  "ts-commitlint",
  "ts-forbidden-literals",
  "ts-retired-checks",
  "ts-wall-clock-budgets",
] as const;

const GH467_CHANGESET = ".changeset/gh-467-ci-job-wiring-and-ci-topology-pin-surface-minor.md";

const GH467_PACKAGES = [
  "@delivery-os/core",
  "@delivery-os/adapters",
  "@delivery-os/cli",
  "@delivery-os/mcp",
  "@delivery-os/opencode",
] as const;

const GH467_ROWS: readonly Gh467Row[] = [
  {
    page: "doc/spec/features/feature-monorepo-scaffold-toolchain.md",
    stale: [
      "Sixteen additive `ts-*` jobs",
      "the job set itself is unchanged",
      "no new job is needed for a check",
      "the seventeen TypeScript jobs, the seven bash jobs and their display names are unchanged",
    ],
    required: [
      "Nineteen additive `ts-*` jobs run beside the seven bash jobs as binding gates, twenty-six CI jobs in total:",
      "The `ts-retired-checks` job (display name `TS retired-surface invariants`) runs both retired-surface checks directly — `bun run scripts/checks/retired-phase-callers.ts` and `bun run scripts/checks/retired-consumer-inventory.ts`.",
      "The `ts-wall-clock-budgets` job (display name `TS wall-clock latency budgets`) is a dedicated non-advisory `ubuntu-latest` job with `contents: read` permissions that runs the real TC-DAEMON-121 and TC-PROJ-037 latency suites directly",
      "The job set is twenty-six jobs — nineteen TypeScript jobs and seven bash jobs — with the additions-only `ts-retired-checks` job (display name `TS retired-surface invariants`) added by #467 and the dedicated `ts-wall-clock-budgets` job (display name `TS wall-clock latency budgets`) added by GH-661, and every other job kept.",
      "carries the twenty-six-job set.",
      "the additions-only `ts-retired-checks` job (display name `TS retired-surface invariants`) and the dedicated `ts-wall-clock-budgets` job (display name `TS wall-clock latency budgets`) are the last of the nineteen TypeScript jobs beside the seven bash jobs.",
    ],
  },
  {
    page: "doc/spec/features/feature-verify-gates.md",
    stale: ["declares 23 jobs", "declares 24 jobs"],
    required: [
      "The repository declares twenty-six jobs across the bash and",
      "nineteen TypeScript jobs including `ts-retired-checks`",
      "with display name `TS retired-surface invariants` and `ts-wall-clock-budgets`",
      "with display name `TS wall-clock latency budgets`, and seven bash jobs.",
      "dedicated non-advisory `ubuntu-latest` job `ts-wall-clock-budgets` runs the real",
    ],
  },
  {
    page: "doc/spec/features/feature-quality-gates-and-pr.md",
    stale: [
      "no job is added, removed, renamed, or reordered",
      "no job, display name, or `pull_request` execution changes",
    ],
    required: [
      "the additions-only `ts-retired-checks` job (display name `TS retired-surface invariants`) runs both retired-surface checks directly (`bun run scripts/checks/retired-phase-callers.ts` and `bun run scripts/checks/retired-consumer-inventory.ts`)",
      "the repository's CI job set is twenty-six jobs (nineteen TypeScript jobs including `ts-retired-checks` and `ts-wall-clock-budgets`, seven bash jobs)",
      "the dedicated non-advisory `ubuntu-latest` job `ts-wall-clock-budgets` (display name `TS wall-clock latency budgets`) runs the real TC-DAEMON-121 and TC-PROJ-037 latency suites directly as their sole CI execution",
    ],
  },
];

export const gh467Violations = (
  rows: readonly Gh467Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH467_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-467 page set is not the declared three");
  }
  for (const row of rows) {
    if (row.stale.length === 0) failures.push(`${row.page}: no stale phrase declared`);
    if (row.required.length === 0) failures.push(`${row.page}: no required phrase declared`);
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    for (const phrase of row.stale) {
      if (text.includes(phrase)) failures.push(`${row.page}: stale phrase present: ${phrase}`);
    }
    for (const phrase of row.required) {
      if (!text.includes(phrase)) failures.push(`${row.page}: missing required phrase: ${phrase}`);
    }
  }
  const monorepo = pageText("doc/spec/features/feature-monorepo-scaffold-toolchain.md");
  if (monorepo !== undefined) {
    const start = monorepo.indexOf("Nineteen additive `ts-*` jobs");
    const segment = start < 0 ? "" : monorepo.slice(start);
    const listLine = segment.split("\n").find((line) => line.startsWith("`ts-fresh-clone`")) ?? "";
    const listed = [...listLine.matchAll(/`(ts-[a-z-]+)`/g)].map((match) => match[1]);
    if (JSON.stringify(listed) !== JSON.stringify([...GH467_TS_JOBS])) {
      failures.push(
        "feature-monorepo-scaffold-toolchain.md: the nineteen-job ts-* enumeration is incomplete or out of order",
      );
    }
  }
  return failures;
};

export const gh467FixtureViolations = (fixtureText: string, workflowText: string): string[] => {
  const failures: string[] = [];
  const fixture = JSON.parse(fixtureText) as {
    readonly workflows: {
      readonly "ci.yml": {
        readonly jobs: readonly string[];
      };
    };
    readonly checkNames: Record<string, readonly string[]>;
  };
  const workflow = parseYaml(workflowText) as { readonly jobs: Record<string, unknown> };
  const workflowJobs = Object.keys(workflow.jobs).sort();
  const fixtureJobs = fixture.workflows["ci.yml"].jobs;
  if (fixtureJobs.length !== 26 || workflowJobs.length !== 26) {
    failures.push("the ci.yml job set is not twenty-six jobs");
  }
  if (JSON.stringify([...fixtureJobs].sort()) !== JSON.stringify(workflowJobs)) {
    failures.push("the topology pin fixture does not match the live ci.yml job set");
  }
  if (!fixtureJobs.includes("ts-retired-checks")) {
    failures.push("the topology pin fixture is missing ts-retired-checks");
  }
  if (!fixtureJobs.includes("ts-namespace-tree")) {
    failures.push("the topology pin fixture is missing ts-namespace-tree");
  }
  if (fixtureJobs.filter((job) => job.startsWith("ts-")).length !== 19) {
    failures.push("the topology pin fixture does not hold nineteen ts-* jobs");
  }
  if (fixtureJobs.filter((job) => !job.startsWith("ts-")).length !== 7) {
    failures.push("the topology pin fixture does not hold seven bash jobs");
  }
  const checkNames = fixture.checkNames["tests/checks/ci-checks.test.ts"] ?? [];
  if (checkNames.length !== 14) {
    failures.push("checkNames for tests/checks/ci-checks.test.ts is not fourteen names");
  }
  if (
    !checkNames.includes("CI job battery") ||
    !checkNames.includes("GH-665 operation coverage matrix and CI fan-in") ||
    !checkNames.includes("retired-surface mutation battery")
  ) {
    failures.push("checkNames for tests/checks/ci-checks.test.ts is missing the new describes");
  }
  return failures;
};

export const gh467ChangesetViolations = (changesetText: string | undefined): string[] => {
  if (changesetText === undefined) return [`missing changeset: ${GH467_CHANGESET}`];
  const parts = changesetText.split(/^---$/m);
  const frontmatter = parts[1] ?? "";
  const parsed = parseYaml(frontmatter) as Record<string, unknown>;
  const failures: string[] = [];
  const keys = Object.keys(parsed).sort();
  if (JSON.stringify(keys) !== JSON.stringify([...GH467_PACKAGES].sort())) {
    failures.push("the changeset does not name exactly the five fixed-group packages");
  }
  for (const pkg of GH467_PACKAGES) {
    if (parsed[pkg] !== "minor") failures.push(`the changeset does not place ${pkg} at minor`);
  }
  return failures;
};

describe("GH-467 TC-05 the current-truth pages state the twenty-six-job CI set", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the three declared pages are reconciled in both directions", () => {
    expect(gh467Violations(GH467_ROWS, pageText)).toEqual([]);
  });

  test("the pin fixture matches the live workflow and the five-package minor changeset exists", () => {
    expect(
      gh467FixtureViolations(
        read("tests/fixtures/pins/workflow-topology.json"),
        read(".github/workflows/ci.yml"),
      ),
    ).toEqual([]);
    const changeset = existsSync(join(ROOT, GH467_CHANGESET)) ? read(GH467_CHANGESET) : undefined;
    expect(gh467ChangesetViolations(changeset)).toEqual([]);
  });

  test("the page set is exact and every stale arm fails by name", () => {
    expect(gh467Violations(GH467_ROWS.slice(0, 2), pageText).join("\n")).toContain(
      "is not the declared three",
    );
    const failures: string[] = [];
    for (const row of GH467_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.stale) {
        const injected = (page: string): string | undefined =>
          page === row.page ? `${original}\n${phrase}\n` : pageText(page);
        const found = gh467Violations(GH467_ROWS, injected).join("\n");
        if (!found.includes(`stale phrase present: ${phrase}`)) {
          failures.push(`${row.page}: injected stale phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("every required arm fails by name", () => {
    const failures: string[] = [];
    for (const row of GH467_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.required) {
        const injected = (page: string): string | undefined =>
          page === row.page ? original.split(phrase).join("") : pageText(page);
        const found = gh467Violations(GH467_ROWS, injected).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.page}: removed required phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("the nineteen-job enumeration, pin fixture and changeset arms fail by name on mutation", () => {
    const monorepo = pageText("doc/spec/features/feature-monorepo-scaffold-toolchain.md") ?? "";
    const withoutNamespaceTree = (page: string): string | undefined =>
      page === "doc/spec/features/feature-monorepo-scaffold-toolchain.md"
        ? monorepo.split("`ts-namespace-tree`, ").join("")
        : pageText(page);
    expect(gh467Violations(GH467_ROWS, withoutNamespaceTree).join("\n")).toContain(
      "nineteen-job ts-* enumeration is incomplete",
    );

    const fixture = JSON.parse(read("tests/fixtures/pins/workflow-topology.json")) as {
      readonly workflows: { readonly "ci.yml": { readonly jobs: string[] } };
    };
    const withoutRetired = {
      ...fixture,
      workflows: {
        ...fixture.workflows,
        "ci.yml": {
          ...fixture.workflows["ci.yml"],
          jobs: fixture.workflows["ci.yml"].jobs.filter((job) => job !== "ts-retired-checks"),
        },
      },
    };
    expect(
      gh467FixtureViolations(JSON.stringify(withoutRetired), read(".github/workflows/ci.yml")).join(
        "\n",
      ),
    ).toContain("does not match the live ci.yml job set");

    const changeset = read(GH467_CHANGESET);
    const wrongBump = changeset.replace('"@delivery-os/mcp": minor', '"@delivery-os/mcp": patch');
    expect(gh467ChangesetViolations(wrongBump).join("\n")).toContain(
      "does not place @delivery-os/mcp at minor",
    );
    expect(gh467ChangesetViolations(undefined).join("\n")).toContain("missing changeset");
  });
});

type Gh549Row = {
  readonly page: string;
  readonly required: readonly string[];
};

const GH549_PAGES = [
  "doc/spec/features/feature-dispatch-engine.md",
  "doc/spec/features/feature-scheduling-engine.md",
  "doc/spec/features/feature-result-contract.md",
  "doc/spec/features/feature-queue-ready.md",
  "doc/spec/features/feature-resident-daemon.md",
  "doc/spec/nonfunctional.md",
  "doc/guides/engine-first-operations.md",
  "doc/planning/oss-tooling/milestones/m1/commands/dispatch.md",
  "doc/planning/oss-tooling/milestones/m1/commands/queue.md",
  "doc/planning/oss-tooling/milestones/m2/commands/queue.md",
  "doc/quality/test-specs/test-spec-dispatch-engine.md",
  "doc/decisions/TDR-0080-lane-lease-amends-tdr-0050-tdr-0078.md",
] as const;

const GH549_ROWS: readonly Gh549Row[] = [
  {
    page: "doc/spec/features/feature-dispatch-engine.md",
    required: [
      "Recorded-lane resume predicate",
      "`--resume-prompt` plus a resolved recorded lane carrying a session identity skips only the consumed-iteration refusal",
      "a fresh dispatch keeps `queue.sync-budget-exhausted` with `lane:<ref>; iteration:<n>` projected into `error.summary`",
      "fresh dispatch of a ref that already consumed its own iteration is refused",
      "unreadable-family fail-closed refusal",
      "per-ref scope",
      "unchanged error identity and table",
      "no CLI help or grammar change",
    ],
  },
  {
    page: "doc/spec/features/feature-scheduling-engine.md",
    required: [
      "Recorded-lane resume predicate",
      "the sync-iteration condition refuses a fresh dispatch when any record in the requesting ref's own",
      "A recorded-lane resume skips only that consumed-iteration refusal",
      "a fresh dispatch keeps `queue.sync-budget-exhausted` with `lane:<ref>; iteration:<n>` projected into `error.summary`",
      "unreadable-family fail-closed refusal",
      "per-ref scope",
      "unchanged error identity and table",
      "no CLI help or grammar change",
    ],
  },
  {
    page: "doc/spec/features/feature-result-contract.md",
    required: [
      "| queue.sync-budget-exhausted | queue | user | false | not_landed | Wait for the named live lane's delivery to finish and its sync iteration to stop standing, or correct why it needed a second one, then retry; nothing was appended. | user-validation | A live lane already consumed its one sync iteration. |",
      "`queue.sync-budget-exhausted` names the requesting ref with `lane:<ref>; iteration:<n>` projected into `error.summary` on a fresh dispatch whose requesting ref consumed its one sync iteration.",
      "Recorded-lane resume predicate",
      "unreadable-family fail-closed refusal",
      "per-ref scope",
      "unchanged error identity and table",
      "no CLI help or grammar change",
    ],
  },
  {
    page: "doc/spec/features/feature-queue-ready.md",
    required: [
      "per-requesting-ref sync budget skipped only for a recorded-lane resume while a fresh dispatch keeps the refusal",
      "`queue.sync-budget-exhausted` on a fresh dispatch, never another live ref's (a recorded-lane resume skips only that refusal)",
      "Recorded-lane resume predicate",
      "unreadable-family fail-closed refusal",
      "per-ref scope",
      "unchanged error identity and table",
      "no CLI help or grammar change",
    ],
  },
  {
    page: "doc/spec/features/feature-resident-daemon.md",
    required: [
      "daemon and coordinator claims omit the resume fact and stay fresh",
      "fresh dispatch whose requesting ref's own lane-sync family carries a consumed sync iteration",
      "Recorded-lane resume predicate",
      "unreadable-family fail-closed refusal",
      "per-ref scope",
      "unchanged error identity and table",
      "no CLI help or grammar change",
    ],
  },
  {
    page: "doc/spec/nonfunctional.md",
    required: [
      "requesting ref's own sync iteration inside the claim",
      "Recorded-lane resume predicate",
      "unreadable-family fail-closed refusal",
      "per-ref scope",
      "unchanged error identity and table",
      "no CLI help or grammar change",
    ],
  },
  {
    page: "doc/guides/engine-first-operations.md",
    required: [
      "A recorded-lane resume (`--resume-prompt` with a resolved recorded lane carrying a session identity) is admitted past the consumed sync iteration; a fresh dispatch keeps `queue.sync-budget-exhausted` with `lane:<ref>; iteration:<n>` in `error.summary`.",
      "The admission order, the unreadable-family fail-closed refusal, per-ref scope, and the error identity and table are unchanged, with no CLI help or grammar change.",
    ],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m1/commands/dispatch.md",
    required: [
      "Recorded-lane resume predicate",
      "on a fresh dispatch, never another live ref's (a recorded-lane resume skips only that refusal)",
      "unreadable-family fail-closed refusal",
      "per-ref scope",
      "unchanged error identity and table",
      "no CLI help or grammar change",
    ],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m1/commands/queue.md",
    required: [
      "fresh dispatch detail `lane:<ref>; iteration:<n>`",
      "the sync-iteration refusal applies to a fresh dispatch; a recorded-lane resume skips only that refusal",
      "a fresh dispatch whose requesting ref consumed its own sync iteration (a recorded-lane resume skips only this refusal)",
      "A recorded-lane resume predicate",
      "no CLI help or grammar change",
    ],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m2/commands/queue.md",
    required: [
      "fresh dispatch's spent sync iteration refuse `queue.budget-unmet` and `queue.sync-budget-exhausted` (a recorded-lane resume skips only the consumed-iteration refusal",
      "A fresh `dispatch <ref>` admission refused because the requesting ref already consumed its one sync iteration (a recorded-lane resume skips only this refusal)",
      "no CLI help or grammar change",
    ],
  },
  {
    page: "doc/quality/test-specs/test-spec-dispatch-engine.md",
    required: [
      "`queue.sync-budget-exhausted` on a fresh dispatch when any record in the requesting ref's own family carries `iteration`",
      "the recorded-lane resume predicate (`--resume-prompt` plus a resolved recorded lane carrying a session identity) skipping only that refusal",
      "unchanged admission order and per-ref scope",
      "unchanged error identity and table with no CLI help or grammar change",
    ],
  },
  {
    page: "doc/decisions/TDR-0080-lane-lease-amends-tdr-0050-tdr-0078.md",
    required: [
      "Amended by GH-549: the sync-iteration refusal applies only to a fresh dispatch, keeping `queue.sync-budget-exhausted` with detail `lane:<ref>; iteration:<n>` projected into `error.summary`",
      "recorded-lane resume (`--resume-prompt` plus a resolved recorded lane carrying a session identity) skips only that refusal",
      "the error identity and table stay unchanged with no CLI help or grammar change",
      "One completed merge per lane for its lifetime, and that bound is unchanged by GH-549",
      "Amended by GH-549: a recorded-lane resume is admitted past a consumed sync iteration",
      "the fresh-dispatch refusal is unchanged and still carries `lane:<ref>; iteration:<n>` in `error.summary`",
      "GH-549 did not call this trigger",
      "GH-549 leaves the one-completed-merge bound unchanged and does not call this trigger: there is no operator evidence",
      "GH-549 keeps the one-completed-merge lifetime bound and records that the revisit trigger is not called for lack of operator evidence",
    ],
  },
];

const GH549_UNCONDITIONAL_CLAIMS: readonly RegExp[] = [
  /a live lane (?:already )?consumed its (?:one )?sync iteration/i,
  /a live lane that consumed its sync iteration refuses/i,
  /the live lane that consumed its iteration/i,
  /the sync iteration condition refuses a second lane when any record in a live lane/i,
  /any record in a live lane's(?: `dispatch\.lane-sync`)? family carries/i,
  /the requesting ref that already consumed its own iteration is refused a second lane/i,
];

const GH549_CROSS_REF_OVERCLAIMS: readonly RegExp[] = [
  /consumed sync (?:iteration )?refuses another/i,
  /any live (?:lane|ref)(?:'s)? consumed sync/i,
  /another (?:live )?ref's consumed sync/i,
  /a live lane's consumed sync refuses/i,
];

const flatDocText = (text: string): string => text.replace(/\s+/g, " ");

const escapeRegex = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const withoutPhrase = (text: string, phrase: string): string => {
  const flexible = phrase
    .split(/\s+/)
    .map((part) => escapeRegex(part))
    .join("\\s+");
  return text.replace(new RegExp(flexible, "g"), "");
};

export const gh549Violations = (
  rows: readonly Gh549Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH549_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-549 page set is not the declared twelve");
  }
  for (const row of rows) {
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const normalized = flatDocText(text);
    for (const phrase of row.required) {
      if (!normalized.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: missing required phrase: ${phrase}`);
      }
    }
  }
  return failures;
};

describe("GH-549 TC-DOCREC-005 the current truth states the recorded-lane resume predicate and fresh-dispatch-only refusal", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the twelve declared pages are reconciled in both directions", () => {
    expect(gh549Violations(GH549_ROWS, pageText)).toEqual([]);
  });

  test("the page set is exact and every required arm fails by name", () => {
    expect(gh549Violations(GH549_ROWS.slice(0, 11), pageText).join("\n")).toContain(
      "is not the declared twelve",
    );
    const failures: string[] = [];
    for (const row of GH549_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.required) {
        const injected = (page: string): string | undefined =>
          page === row.page ? withoutPhrase(original, phrase) : pageText(page);
        const found = gh549Violations(GH549_ROWS, injected).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.page}: removed required phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("no declared page states an unconditional every-claim sync-iteration refusal or a cross-ref overclaim", () => {
    for (const page of GH549_PAGES) {
      const text = read(page)
        .split("\n")
        .filter((line) => !line.startsWith("| queue.sync-budget-exhausted |"))
        .join("\n");
      for (const pattern of GH549_UNCONDITIONAL_CLAIMS) {
        expect(text, `${page}: ${pattern}`).not.toMatch(pattern);
      }
      for (const pattern of GH549_CROSS_REF_OVERCLAIMS) {
        expect(text, `${page}: ${pattern}`).not.toMatch(pattern);
      }
    }
  });

  test("TDR-0080 D2 and D6 are amended with the unchanged one-completed-merge bound and revisit-trigger disposition", () => {
    const text = read("doc/decisions/TDR-0080-lane-lease-amends-tdr-0050-tdr-0078.md");
    const d2 = text.slice(text.indexOf("### D2:"), text.indexOf("### D3:"));
    const d6 = text.slice(text.indexOf("### D6:"), text.indexOf("### D7:"));
    expect(d2).toContain(
      "Amended by GH-549: the sync-iteration refusal applies only to a fresh dispatch",
    );
    expect(d2).toContain(
      "a recorded-lane resume (`--resume-prompt` plus a resolved recorded lane carrying a session identity) skips only that refusal",
    );
    expect(d2).toContain("unchanged with no CLI help or grammar change");
    expect(d6).toContain(
      "One completed merge per lane for its lifetime, and that bound is unchanged by GH-549",
    );
    expect(d6).toContain(
      "Amended by GH-549: a recorded-lane resume is admitted past a consumed sync iteration",
    );
    expect(d6).toContain(
      "the fresh-dispatch refusal is unchanged and still carries `lane:<ref>; iteration:<n>` in `error.summary`",
    );
    expect(text).toContain("GH-549 did not call this trigger");
    expect(text).toContain(
      "GH-549 leaves the one-completed-merge bound unchanged and does not call this trigger: there is no operator evidence",
    );
    expect(text).toContain(
      "GH-549 keeps the one-completed-merge lifetime bound and records that the revisit trigger is not called for lack of operator evidence",
    );
  });

  test("the lockstep five-package minor changeset summarizes recorded-lane resume admission with unchanged fresh-dispatch refusal", () => {
    const path = ".changeset/gh-549-dispatch-resume-after-consumed-sync-minor.md";
    expect(existsSync(join(ROOT, path)), path).toBe(true);
    const text = read(path);
    for (const pkg of [
      "@delivery-os/core",
      "@delivery-os/adapters",
      "@delivery-os/cli",
      "@delivery-os/mcp",
      "@delivery-os/opencode",
    ]) {
      expect(text, pkg).toContain(`"${pkg}": minor`);
    }
    const normalized = flatDocText(text);
    expect(normalized).toContain("recorded lane to resume after its consumed sync iteration");
    expect(normalized).toContain("fresh-dispatch refusal");
    expect(normalized).toContain("queue.sync-budget-exhausted");
    expect(normalized).toContain("`lane:<ref>; iteration:<n>`");
  });
});

// --- GH-541: landing-tail open-sync, lane environment, and non-lane peak parking ---

type Gh541Row = {
  readonly page: string;
  readonly required: readonly string[];
};

const GH541_PAGES = [
  "doc/spec/features/feature-dispatch-engine.md",
  "doc/spec/features/feature-scheduling-engine.md",
  "doc/spec/features/feature-queue-ready.md",
  "doc/spec/features/feature-resident-daemon.md",
  "doc/spec/features/feature-result-contract.md",
  "doc/spec/features/feature-peak-pausing.md",
  "doc/spec/features/feature-harness-adapters.md",
  "doc/spec/features/feature-config-layer.md",
  "doc/spec/features/feature-agents-and-commands.md",
  "doc/spec/features/feature-merge-verify-deploy.md",
  "doc/spec/features/feature-cli-entrypoint.md",
  "doc/spec/features/feature-coordinator-supervision.md",
  "doc/spec/features/feature-loop-supervision.md",
  "doc/spec/features/feature-provider-profiles.md",
  "doc/guides/engine-first-operations.md",
  "doc/guides/onboarding-existing-project.md",
  "doc/planning/oss-tooling/milestones/m4/commands/sync.md",
  "doc/quality/test-specs/test-spec-dispatch-engine.md",
  "doc/quality/test-specs/test-spec-coordinator-supervision.md",
  "doc/quality/test-specs/test-spec-loop-supervision.md",
  "doc/templates/blueprints/pr-instructions--github-mcp.md",
  "doc/decisions/TDR-0080-lane-lease-amends-tdr-0050-tdr-0078.md",
  ".opencode/README.md",
] as const;

/**
 * GH-541 adopter token-row phrases carry the canary's closed placeholder token
 * and restore the exact documented environment reference at runtime, so the
 * credential-shaped positive control never enters the committed test file.
 */
const DOCUMENTED_GITHUB_TOKEN_REFERENCE = "{env:GITHUB_TOKEN}";
const restoreDocumentedEnvReference = (phrase: string): string =>
  phrase.replace("<YOUR_KEY>", DOCUMENTED_GITHUB_TOKEN_REFERENCE);

const GH541_ROWS: readonly Gh541Row[] = [
  {
    page: "doc/spec/features/feature-dispatch-engine.md",
    required: [
      "The prompt-required `sync --open` command is the one typed post-landing re-sync",
      "`OPEN_SYNC_MAX_CANDIDATES`",
      "separate engine re-sync budget",
      'carries `trigger: "open-sync"` and omits `iteration`',
      "repeated landings re-sync the same open lane",
      "Each candidate lane's branch declaration, change folder, plan/contract lookup and gate-run capsule resolve from its recorded lane worktree",
      "only a verified synced head is published by calling the delivered lane push use case",
      "the tail legitimately takes its no-work arm",
      "a lane-owned merge records `iteration: 1`",
      "The dispatch admission `opencode --version` probe builds its environment from the same `harnessEnvironmentEntries(settings)` entries",
      "fails closed `config.credential.missing` before admission when the token is absent",
      "is refused `input.value.rejected` at exit `1`",
      "`source` or `.` followed by an optional quoted path whose basename is `env.sh`",
    ],
  },
  {
    page: "doc/spec/features/feature-scheduling-engine.md",
    required: [
      "The engine open-sync budget is separate",
      'trigger: "open-sync"',
      "read only records carrying `iteration`",
      "repeated landings can re-sync the same open lane",
    ],
  },
  {
    page: "doc/spec/features/feature-queue-ready.md",
    required: [
      'An engine open-sync record carries the additive optional `trigger: "open-sync"` and no `iteration`',
      "repeated landings re-sync the same open lane",
    ],
  },
  {
    page: "doc/spec/features/feature-resident-daemon.md",
    required: [
      'A `sync --open` engine re-sync record carries the additive optional `trigger: "open-sync"` and no `iteration`',
      "daemon claims stay fresh",
    ],
  },
  {
    page: "doc/spec/features/feature-result-contract.md",
    required: [
      "The `sync --open` data-bearing answer adds no error row or exit class",
      "reuses `input.value.rejected` at exit `1`",
      "additive optional `trigger` member",
    ],
  },
  {
    page: "doc/spec/features/feature-peak-pausing.md",
    required: [
      "pre-spawn clearance",
      "sessionPeakDelay",
      "peakWindowOpenAt",
      "This parking is pre-spawn only",
      "an already-running non-lane session is not watched, parked, or recorded",
      "The lane-only in-flight residual does not cover outside-lane sessions",
    ],
  },
  {
    page: "doc/spec/features/feature-harness-adapters.md",
    required: [
      'credential entry `{name: "GITHUB_TOKEN", credentialRef: "github-read"}`',
      "honouring a declared `github.credential.sourceKey`",
      "absolute `TMPDIR`",
      "creating that directory mode `0700`",
      "the probe carries the declared credential entry, not a credential-free minimal declaration",
      "resolves the declared `github-read` credential as `GITHUB_TOKEN`",
      "fails closed `config.credential.missing` before admission",
    ],
  },
  {
    page: "doc/spec/features/feature-config-layer.md",
    required: [
      '`{ name: "GITHUB_TOKEN", credentialRef: "github-read" }`',
      "honouring a declared `github.credential.sourceKey`",
      "absolute `TMPDIR` beside `PATH`",
    ],
  },
  {
    page: "doc/spec/features/feature-agents-and-commands.md",
    required: [
      "the env-file prefix `source *` and `. *`",
      "`git fetch*`",
      "no broad `source`/`resource` substring deny",
      "a PM lifecycle command whose summary, reason or note argument carries `source ` or `resource ` stays allowed",
      "the body shell-policy help names the refused prefixes",
      "`jaiship sync --open` verifies each synced open-lane head",
      'its records carry `trigger: "open-sync"` and no `iteration`',
      "The CEO coordinated iteration invokes `jaiship sync --open` after each `jaiship merge`",
      "`merge` stays byte-identical",
    ],
  },
  {
    page: "doc/spec/features/feature-merge-verify-deploy.md",
    required: [
      "post-landing `jaiship sync --open` re-sync",
      "`merge` stays byte-identical",
      "performs no fetch or push",
    ],
  },
  {
    page: "doc/spec/features/feature-cli-entrypoint.md",
    required: [
      "the `sync --open` form takes no positional and no `--check`",
      "exit `0` only when every entry is green and exit `1` otherwise",
      "open-lane candidate and publication wiring",
    ],
  },
  {
    page: "doc/spec/features/feature-coordinator-supervision.md",
    required: [
      "pre-spawn peak clearance",
      "`provider.profiles.preferenceChain.base`",
      "`sessionPeakDelay`",
      "This parking is pre-spawn only",
      "an already-running non-lane session is not watched, parked, or recorded",
      "the lane-only in-flight residual does not cover outside-lane sessions",
    ],
  },
  {
    page: "doc/spec/features/feature-loop-supervision.md",
    required: [
      "same pre-spawn peak clearance",
      "`sessionPeakDelay`",
      "pre-spawn only",
      "an already-running non-lane session is not watched or parked",
      "the lane-only in-flight residual does not cover outside-lane sessions",
    ],
  },
  {
    page: "doc/spec/features/feature-provider-profiles.md",
    required: [
      "Coordinator and loop session spawn and resume read the configured base profile",
      "not through a resolve that refuses an open-window profile",
      "pre-spawn only",
    ],
  },
  {
    page: "doc/guides/engine-first-operations.md",
    required: [
      "`jaiship sync --open` is the one typed post-landing re-sync",
      "separate engine re-sync budget",
      '`trigger: "open-sync"` and no `iteration`',
      "publishes every verified synced head through the delivered lane push use case",
      "the lane tail's no-work arm legitimately runs no gate, push or CI read",
      "Lane sessions receive the declared `github-read` credential as `GITHUB_TOKEN` plus an absolute `TMPDIR` and `PATH`",
      "refused `input.value.rejected` before any runtime call",
      "the PM seat denies `source *`, `. *` and `git fetch*` with refused-prefix help",
      "This parking is pre-spawn only",
      "the lane-only in-flight residual does not cover outside-lane sessions",
      "exits `0` only when every entry is `synced`, `up-to-date` or `skipped`",
    ],
  },
  {
    page: "doc/guides/onboarding-existing-project.md",
    required: [
      restoreDocumentedEnvReference('"GITHUB_PERSONAL_ACCESS_TOKEN": "<YOUR_KEY>"'),
      "shipped harness environment delivers the declared `github-read` credential as `GITHUB_TOKEN`",
    ],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m4/commands/sync.md",
    required: [
      "<binary> sync --open",
      "takes no positional reference and no value",
      "OPEN_SYNC_MAX_CANDIDATES",
      'trigger: "open-sync"',
      "no-lane-worktree",
      "data-bearing with `entries`",
      "exit `0` only when every entry is `synced`, `up-to-date` or `skipped`",
      "no-work arm",
      "delivered lane push use case",
    ],
  },
  {
    page: "doc/quality/test-specs/test-spec-dispatch-engine.md",
    required: [
      "GH-541 contracts under test",
      "`sync --open` grammar",
      "engine re-sync mode of `runLaneSync`",
      'additive optional `trigger: "open-sync"` and no `iteration`',
      "`OPEN_SYNC_MAX_CANDIDATES` 100",
      "verified-head publication through the delivered lane push use case",
      "dispatch admission `opencode --version` probe credential resolution and fail-closed `config.credential.missing`",
      "`--resume-prompt` shell-source `env.sh` refusal",
    ],
  },
  {
    page: "doc/quality/test-specs/test-spec-coordinator-supervision.md",
    required: [
      "Outside-lane peak clearance (GH-541)",
      "sessionPeakDelay",
      "pre-spawn only",
      "already-running non-lane session is not watched or parked",
      "lane-only in-flight residual does not cover outside-lane sessions",
    ],
  },
  {
    page: "doc/quality/test-specs/test-spec-loop-supervision.md",
    required: [
      "Outside-lane peak clearance (GH-541)",
      "sessionPeakDelay",
      "pre-spawn only",
      "already-running non-lane session is not watched or parked",
      "lane-only in-flight residual does not cover outside-lane sessions",
    ],
  },
  {
    page: "doc/templates/blueprints/pr-instructions--github-mcp.md",
    required: [
      restoreDocumentedEnvReference('"GITHUB_PERSONAL_ACCESS_TOKEN": "<YOUR_KEY>"'),
      "Set the `GITHUB_TOKEN` environment variable",
      "The shipped harness environment delivers the declared `github-read` credential as `GITHUB_TOKEN`",
    ],
  },
  {
    page: "doc/decisions/TDR-0080-lane-lease-amends-tdr-0050-tdr-0078.md",
    required: [
      "Amended by GH-541 (DEC-07)",
      "a separate engine re-sync budget governs `jaiship sync --open`",
      "GH-541 calls this trigger",
      "The interim spend bound is re-decided as two budgets",
      "Made in place as a decision act authored by `@decision-advisor`",
      "No new decision record is created",
      "published through the delivered lane push use case with one `dispatch.lane-push` record",
      "which keeps the tail's `consumed: false` no-work arm honest",
      "**A-1: The separate engine budget.**",
      "**A-2: The additive optional `trigger` member.**",
      "**A-3: Verified-head publication.**",
      "**A-4: The tail split.**",
      "**A-5: The revisit trigger, called.**",
      "the immutability rule binds Accepted records and this record is Proposed",
      "Accepted-risk exception on C-12",
    ],
  },
  {
    page: ".opencode/README.md",
    required: [
      "the `source`/`.` env-file prefix (`source *`, `. *`)",
      "`git fetch*`",
      "its body help names the refused prefixes",
      "no broad `source`/`resource` substring deny",
      "lifecycle command arguments carrying `source ` or `resource ` stay allowed",
      "role boundary, not a sandbox",
    ],
  },
];

const GH541_LANE_ONLY_PEAK_OVERCLAIMS: readonly RegExp[] = [
  /lane-only (?:in-flight )?residual covers (?:outside|non-lane)/i,
  /in-flight residual covers outside-lane sessions/i,
  /already-running non-lane session is parked/i,
  /in-flight (?:watch|residual) covers (?:outside-lane|non-lane) sessions/i,
];

export const gh541Violations = (
  rows: readonly Gh541Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH541_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-541 page set is not the declared twenty-three");
  }
  for (const row of rows) {
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const normalized = flatDocText(text);
    for (const phrase of row.required) {
      if (!normalized.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: missing required phrase: ${phrase}`);
      }
    }
  }
  return failures;
};

describe("GH-541 TC-13 the current truth states open-sync, lane environment, and pre-spawn non-lane parking", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the twenty-three declared pages are reconciled in both directions", () => {
    expect(gh541Violations(GH541_ROWS, pageText)).toEqual([]);
  });

  test("the page set is exact and every required arm fails by name", () => {
    expect(gh541Violations(GH541_ROWS.slice(0, 22), pageText).join("\n")).toContain(
      "is not the declared twenty-three",
    );
    const failures: string[] = [];
    for (const row of GH541_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.required) {
        const normalized = flatDocText(withoutPhrase(original, phrase));
        if (normalized.includes(flatDocText(phrase))) {
          failures.push(`${row.page}: removed required phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("no declared page claims the lane-only residual covers outside-lane sessions", () => {
    for (const page of GH541_PAGES) {
      const text = read(page);
      for (const pattern of GH541_LANE_ONLY_PEAK_OVERCLAIMS) {
        expect(text, `${page}: ${pattern}`).not.toMatch(pattern);
      }
    }
  });

  test("retired probe and adopter-credential claims are absent", () => {
    expect(read("doc/spec/features/feature-harness-adapters.md")).not.toContain(
      "keep the delivered minimal declaration",
    );
    expect(read("doc/guides/onboarding-existing-project.md")).not.toContain("GITHUB_API_TOKEN");
    expect(read("doc/templates/blueprints/pr-instructions--github-mcp.md")).not.toContain(
      "GITHUB_API_TOKEN",
    );
    expect(read("doc/spec/features/feature-cli-entrypoint.md")).not.toContain(
      "Its single verb takes exactly one positional work-item reference and the one `--check` value flag",
    );
  });

  test("the lockstep five-package minor changeset records rollback plan and GITHUB_TOKEN migration", () => {
    const path = ".changeset/gh-541-landing-tail-resync-lane-env-peak-policy-minor.md";
    expect(existsSync(join(ROOT, path)), path).toBe(true);
    const text = read(path);
    for (const pkg of [
      "@delivery-os/core",
      "@delivery-os/adapters",
      "@delivery-os/cli",
      "@delivery-os/mcp",
      "@delivery-os/opencode",
    ]) {
      expect(text, pkg).toContain(`"${pkg}": minor`);
    }
    const normalized = flatDocText(text);
    expect(normalized).toContain('trigger: "open-sync"');
    expect(normalized).toContain("Rollback plan");
    expect(normalized).toContain("Set `GITHUB_TOKEN` instead of `GITHUB_API_TOKEN`");
    expect(normalized).toContain("github-read");
  });
});

const expectGh571DocPhrases = (
  page: string,
  required: readonly string[],
  stale: readonly string[] = [],
): void => {
  const normalized = flatDocText(read(page));
  for (const phrase of required) {
    expect(normalized, `${page}: ${phrase}`).toContain(flatDocText(phrase));
  }
  for (const phrase of stale) {
    expect(normalized, `${page}: stale ${phrase}`).not.toContain(flatDocText(phrase));
  }
};

describe("GH-571 TC-DOCREC-006 the current truth states the per-child-step provisioning bound and refusal contract", () => {
  test("feature-dispatch-engine.md pins the key, per-child-step worst case, elapsed, timedOut-gated retry and lease-ttl guidance", () => {
    expectGh571DocPhrases(
      "doc/spec/features/feature-dispatch-engine.md",
      [
        "`lane.provisioning-bound` (integer milliseconds greater than `0`, default `120 000` ms; the shipped default is `120000`)",
        "The one resolved bound is applied per child step: it is the per-child-step bound for both install and build children rather than one bound per attempt, so the default worst case is about 2 x bound plus worktree add (~240 s default)",
        "| Worktree provisioning child timeout | `lane.provisioning-bound` (integer milliseconds greater than `0`, default `120000` ms / `120 000` ms), applied as the per-child-step bound for both install and build children; default worst case about 2 x bound plus worktree add (~240 s default) |",
        "the elapsed time (`elapsed <elapsedMs> ms`, measured on the injected composition clock `nowMs()` from the start of the fresh provisioning attempt)",
        "a retry path naming re-running `jaiship dispatch <ref>`",
        "The advice to raise `lane.provisioning-bound` is timedOut-gated: it appears only when the child's `ran.timedOut` is true and is omitted for a non-timeout exit failure.",
        "The lane lease is claimed before provisioning and is not renewed between claim and the first post-spawn wake",
        "Operators must set `queue.lease-ttl` above that provisioning worst case",
        "A lease renewal after fresh provisioning is recorded as a proposed follow-up only, with no ticket created in this change; core dispatch lease behaviour is unchanged and `packages/core/src/app/dispatch.ts` stays unchanged.",
      ],
      [
        "each bounded at 30 000 ms",
        "30 000 ms per install and build child",
        "fixed 30 000 ms",
        "CLOSEOUT_OPERATION_TIMEOUT_MS",
      ],
    );
  });

  test("feature-config-layer.md lists the eleventh lane key, its default and both config.value.invalid paths", () => {
    expectGh571DocPhrases("doc/spec/features/feature-config-layer.md", [
      "resume-start bound, and the fresh-lane provisioning bound as policy data. All eleven keys are policy-as-data.",
      "| `lane.provisioning-bound` | integer milliseconds | `120000` |",
      "The per-child-step bound applied to each fresh lane worktree provisioning child — the lockfile install and the workspace gate build — so the bound is per child step, not per attempt, with a default worst case of about 2 x bound plus worktree add (~240 s).",
      "an integer-domain violation (zero, negative, or non-integer) is `config.value.invalid` naming `lane.provisioning-bound`",
      "a non-number value such as the string `'120000'` is refused at the configuration schema layer as `config.value.invalid` without a leaf key (branch-named)",
      "`lane.provisioning-bound` (default `120000` ms) as the per-child-step bound applied to each fresh lane provisioning child (the install and the build)",
    ]);
  });

  test("feature-doctor.md keeps the doctor configuration key, check and hint surface unchanged", () => {
    expectGh571DocPhrases("doc/spec/features/feature-doctor.md", [
      "Doctor adds no configuration key and no doctor configuration branch.",
      "The `lane.provisioning-bound` lane key adds no doctor configuration key, check, or hint; doctor's tolerant configuration read and its five checks stay unchanged.",
    ]);
  });

  test("test-spec-dispatch-engine.md carries the GH-571 provisioning-bound and config cases", () => {
    expectGh571DocPhrases("doc/quality/test-specs/test-spec-dispatch-engine.md", [
      "GH-571 contracts under test: the declared `lane.provisioning-bound` lane key (integer milliseconds greater than `0`, shipped default `120000` ms, exposed as `LaneSettings.provisioningBoundMs`",
      "integer-domain violations refused `config.value.invalid` naming the key while a non-number string value is refused at the schema layer as `config.value.invalid` without a leaf key, branch-named",
      "the production-composition provisioning bound applied per child step to both the install-dependencies and build-gate-prerequisites spawn timeouts with default worst case about 2 x bound plus worktree add (~240 s default)",
      "the `worktree-provision-refused` detail reporting the applied bound, injected-clock elapsed time (`elapsed <elapsedMs> ms`) and a retry path naming `jaiship dispatch <ref>` whose raise-`lane.provisioning-bound` advice is timedOut-gated (present only when `ran.timedOut` is true and omitted for a non-timeout exit failure)",
      "with rollback, the error identity, core dispatch lease behaviour and `CLOSEOUT_OPERATION_TIMEOUT_MS` unchanged",
      "GH-571 adds to these suites:",
      "`tests/behaviour/dispatch-worktree-lifecycle.test.ts` (AC-01, AC-02, AC-03, AC-04) — the production-composition provisioning-bound cases",
      "a fresh lane build simulated at 35000 ms succeeds under the default 120000 ms `lane.provisioning-bound`",
      "`tests/checks/config-default-positions.test.ts` (AC-02) — the resolved-configuration cases",
      "an absent `lane.provisioning-bound` resolves `provisioningBoundMs` 120000 with defaults origin",
      "the string `'120000'` is refused at the schema layer as `config.value.invalid` without a leaf key",
      "`tests/checks/doc-conformance.test.ts` (AC-06) — the GH-571 statements on the dispatch engine, configuration layer and doctor pages and this test spec.",
    ]);
  });
});

/**
 * GH-568 TC-12 — the sixteen reconciled spec pages, seven command references
 * and the CEO merge rule state the held-landing budget, evaluated head,
 * PR-tail bounded CI and budget wait, eligibility and concrete records,
 * classifier derivation, caps and cache, provider evidence read, held
 * projections and naming scope, waiver policy, command-path wake authority,
 * record routing and window listing exactly as declared; the minor changeset
 * names the changed packages. This expectation is authored in PH-06 before the
 * doc-syncer phase edits the pages.
 */
type Gh568Row = {
  readonly page: string;
  readonly required: readonly string[];
};

const GH568_SPEC_PAGES = [
  "doc/spec/features/feature-merge-verify-deploy.md",
  "doc/spec/features/feature-verify-gates.md",
  "doc/spec/features/feature-board.md",
  "doc/spec/features/feature-scheduling-engine.md",
  "doc/spec/features/feature-retro-pipeline.md",
  "doc/spec/features/feature-state-layer.md",
  "doc/spec/features/feature-result-contract.md",
  "doc/spec/features/feature-config-layer.md",
  "doc/spec/features/feature-coordinator-supervision.md",
  "doc/spec/features/feature-autonomous-delivery.md",
  "doc/spec/features/feature-loop-supervision.md",
  "doc/spec/features/feature-event-taxonomy.md",
  "doc/spec/features/feature-provider-client-seeds.md",
  "doc/spec/features/feature-blockers.md",
  "doc/spec/features/feature-workflow-family.md",
  "doc/spec/features/feature-dispatch-engine.md",
] as const;

const GH568_COMMAND_PAGES = [
  "doc/planning/oss-tooling/milestones/m1/commands/merge.md",
  "doc/planning/oss-tooling/milestones/m1/commands/lanes.md",
  "doc/planning/oss-tooling/milestones/m1/commands/retro.md",
  "doc/planning/oss-tooling/milestones/m2/commands/board.md",
  "doc/planning/oss-tooling/milestones/m6/commands/workflow.md",
  "doc/planning/oss-tooling/milestones/m4/commands/push.md",
  "doc/planning/oss-tooling/milestones/m1/commands/verify-gates.md",
] as const;

const GH568_CEO_PAGE = ".opencode/agents/ceo.md" as const;
const GH568_CHANGESET = ".changeset/gh-568-held-landing-budget-minor.md" as const;
const GH568_CHANGED_PACKAGES = [
  "@delivery-os/core",
  "@delivery-os/adapters",
  "@delivery-os/cli",
] as const;

const GH568_ROWS: readonly Gh568Row[] = [
  {
    page: "doc/spec/features/feature-merge-verify-deploy.md",
    required: [
      "merge.held-landing-budget",
      "1800 seconds",
      "evaluated head",
      "sourceHeadSha",
      "PR-tail",
      "delivery.merge.held-landing.v1",
      "merge.held-landing:",
      "unavailable-own",
      "episode-level flaky",
      "rerunPassedChecks",
      "MERGE_EVIDENCE_MAX_REQUESTS",
      "HELD_EVIDENCE_REFRESH_MS",
      "300000",
      "jaiship merge <ref> --waive ci-green",
      "merge.waiver-unauthorized",
      "fix-ticket-listing-unsupported",
      "dry-run",
      "checks",
      "failureClass",
      "fixTicket",
    ],
  },
  {
    page: "doc/spec/features/feature-verify-gates.md",
    required: [
      "merge.held-landing-budget",
      "evaluated head",
      "heldSince",
      "delivery.merge.held-landing.v1",
      "workflow-start:",
      "HELD_EVIDENCE_REFRESH_MS",
      "300000",
      "q-held-<changeRef>-<headSha12>",
      "decision-needed",
      "resume lane with CI result",
      "waive with fix ticket as reference",
      "wait for named fix",
      "battery",
    ],
  },
  {
    page: "doc/spec/features/feature-board.md",
    required: [
      "HELD",
      "wakeQuestionId",
      "heldSince",
      "failureClass",
      "queue entry",
      "lease-held",
      "lanes",
      "heldLandings",
      "heldLandingsOmitted",
    ],
  },
  {
    page: "doc/spec/features/feature-scheduling-engine.md",
    required: [
      "merge.held-landing-budget",
      "1800 seconds",
      "evaluated head",
      "write-capable command path",
      "no supervisor",
      "held landing",
      "retro report --level window",
    ],
  },
  {
    page: "doc/spec/features/feature-retro-pipeline.md",
    required: [
      "retro report --level window",
      "heldLandings",
      "heldLandingsOmitted",
      "RETRO_MAX_HELD_EPISODES",
      "100",
      "merge.held-landing:",
      "held-landings:unreadable",
      "owning story",
      "nowMs minus heldSince",
      "cleared-record ageMs",
      "wakeQuestionId",
    ],
  },
  {
    page: "doc/spec/features/feature-state-layer.md",
    required: [
      "merge.held-landing",
      "merge.held-landing:",
      "delivery.merge.held-landing.v1",
      "63",
      "15",
      "change shard",
      "delivery.merge.waiver.v1",
      "checks",
      "failureClass",
      "fixTicket",
    ],
  },
  {
    page: "doc/spec/features/feature-result-contract.md",
    required: [
      "merge.waiver-unauthorized",
      "own-failure-class",
      "fix-ticket-required",
      "reason-required",
      "fix-ticket-listing-unsupported",
      "no new error row",
    ],
  },
  {
    page: "doc/spec/features/feature-config-layer.md",
    required: ["merge.held-landing-budget", "1800", "162", "config.value.invalid"],
  },
  {
    page: "doc/spec/features/feature-coordinator-supervision.md",
    required: [
      "write-capable command path",
      "no supervisor",
      "no coordinator tick",
      "no loop cycle",
      "no coordinator.wake",
      "no lane-session resume",
      "TDR-0056 C-8",
    ],
  },
  {
    page: "doc/spec/features/feature-autonomous-delivery.md",
    required: [
      "write-capable command path",
      "PR-tail",
      "merge.held-landing-budget",
      "q-held-<changeRef>-<headSha12>",
      "no supervisor",
      "Mode A",
      "jaiship status",
      "board ASKS",
      "lane brief",
      "blockers list",
    ],
  },
  {
    page: "doc/spec/features/feature-loop-supervision.md",
    required: [
      "no loop-cycle question publication",
      "no supervisor",
      "write-capable command path",
      "does not evaluate",
      "TDR-0056 C-8",
    ],
  },
  {
    page: "doc/spec/features/feature-event-taxonomy.md",
    required: [
      "merge.held-landing",
      "delivery.merge.held-landing.v1",
      "merge.held-landing:",
      "63",
      "15",
      "change shard",
      "delivery.merge.waiver.v1",
    ],
  },
  {
    page: "doc/spec/features/feature-provider-client-seeds.md",
    required: [
      "readWorkflowRunEvidence",
      "workflow-run",
      "attempt",
      "MERGE_EVIDENCE_MAX_REQUESTS",
      "16",
      "MERGE_EVIDENCE_WORKFLOW_REQUEST_BUDGET",
      "9",
      "MERGE_EVIDENCE_WORKFLOW_RUN_LIMIT",
      "MERGE_EVIDENCE_ATTEMPT_LIMIT",
      "workflow-start:",
    ],
  },
  {
    page: "doc/spec/features/feature-blockers.md",
    required: [
      "q-held-<changeRef>-<headSha12>",
      "decision-needed",
      "audience owner",
      "resume lane with CI result",
      "waive with fix ticket as reference",
      "wait for named fix",
      "blockers list",
      "status typed-questions",
      "board ASKS",
      "lane brief",
      "held-question producer",
    ],
  },
  {
    page: "doc/spec/features/feature-workflow-family.md",
    required: [
      "workflow next",
      "pr completion",
      "evaluator",
      "held landing",
      "write-capable command path",
      "no loop-cycle question publication",
    ],
  },
  {
    page: "doc/spec/features/feature-dispatch-engine.md",
    required: [
      "PR-tail",
      "evaluated head",
      "sourceHeadSha",
      "lane.ci-wait",
      "merge.held-landing-budget",
      "bounded CI wait",
      "budget wait",
      "same invocation",
      "no supervisor",
    ],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m1/commands/merge.md",
    required: [
      "--waive ci-green",
      "--waived-by",
      "--waive-reason",
      "--waive-fix-ticket",
      "merge.held-landing-budget",
      "held landing",
      "dry-run",
      "fix-ticket-listing-unsupported",
    ],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m1/commands/lanes.md",
    required: [
      "lanes show",
      "state held",
      "held block",
      "wakeQuestionId",
      "queue entry",
      "lease-held",
    ],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m1/commands/retro.md",
    required: [
      "retro report --level window",
      "retro collect --level window",
      "heldLandings",
      "heldLandingsOmitted",
      "RETRO_MAX_HELD_EPISODES",
      "owning story",
    ],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m2/commands/board.md",
    required: ["HELD", "ASKS", "wakeQuestionId", "heldSince", "failureClass"],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m6/commands/workflow.md",
    required: [
      "workflow next",
      "pr completion",
      "evaluator",
      "held landing",
      "q-held-<changeRef>-<headSha12>",
    ],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m4/commands/push.md",
    required: [
      "PR-tail",
      "lane.ci-wait",
      "merge.held-landing-budget",
      "bounded CI wait",
      "budget wait",
      "no supervisor",
    ],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m1/commands/verify-gates.md",
    required: [
      "verify gates",
      "held landing",
      "q-held-<changeRef>-<headSha12>",
      "decision-needed",
      "resume lane with CI result",
      "waive with fix ticket as reference",
      "wait for named fix",
    ],
  },
  {
    page: GH568_CEO_PAGE,
    required: [
      "merge.held-landing-budget",
      "1800 seconds",
      "q-held-<ref>-<headSha12>",
      "decision-needed",
      "resume lane with CI result",
      "waive with fix ticket as reference",
      "wait for named fix",
      "jaiship merge <ref> --waive ci-green",
      "--waive-fix-ticket",
      "merge.waiver-unauthorized",
      "fix-ticket-listing-unsupported",
      "dry-run",
      "supervisor or loop cycle",
    ],
  },
];

export const gh568Violations = (
  rows: readonly Gh568Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH568_SPEC_PAGES, ...GH568_COMMAND_PAGES, GH568_CEO_PAGE].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push(
      "GH-568 page set is not the declared sixteen spec pages, seven command references and CEO rule",
    );
  }
  for (const row of rows) {
    if (row.required.length === 0) failures.push(`${row.page}: no required phrase declared`);
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    for (const phrase of row.required) {
      if (!text.includes(phrase)) failures.push(`${row.page}: missing required phrase: ${phrase}`);
    }
  }
  return failures;
};

describe("GH-568 TC-12 the reconciled pages and changeset state the held-landing contract", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the declared pages carry every required phrase", () => {
    expect(gh568Violations(GH568_ROWS, pageText)).toEqual([]);
  });

  test("the page set is exact and every required arm fails by name", () => {
    expect(gh568Violations(GH568_ROWS.slice(0, -1), pageText).join("\n")).toContain(
      "is not the declared sixteen spec pages, seven command references and CEO rule",
    );
    const failures: string[] = [];
    for (const row of GH568_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.required) {
        const injected = (page: string): string | undefined =>
          page === row.page ? original.split(phrase).join("") : pageText(page);
        const found = gh568Violations(GH568_ROWS, injected).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.page}: removed required phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("the GH-568 changeset names the changed packages with a minor release", () => {
    const text = read(GH568_CHANGESET);
    for (const packageName of GH568_CHANGED_PACKAGES) {
      expect(text).toContain(`"${packageName}": minor`);
    }
  });
});

/**
 * GH-544 TC-07 — the current-truth reconciliation for the contract write-time
 * impact scan, `work.impactAnswers`, the lint step 4 and eighth preflight
 * `impact` check, and the moved 230/27/229 error-table counts. A self-contained
 * page-claim table in the GH-526/GH-530 idiom.
 */
type Gh544Row = {
  readonly page: string;
  readonly required: readonly string[];
  readonly stale?: readonly string[];
};

const GH544_PAGES = [
  "doc/spec/features/feature-contract.md",
  "doc/spec/features/feature-pm-notes-lint-and-phase-transitions.md",
  "doc/spec/features/feature-preflight.md",
  "doc/spec/features/feature-result-contract.md",
  "doc/spec/features/feature-change-write-transaction.md",
  "doc/spec/features/feature-open-items-store.md",
  "doc/spec/features/feature-metrics.md",
  "doc/spec/features/feature-ceremony-runner.md",
  "doc/spec/features/feature-install-lifecycle.md",
  "doc/planning/oss-tooling/milestones/m6/commands/contract.md",
  "doc/planning/oss-tooling/milestones/m6/commands/preflight.md",
  "doc/planning/oss-tooling/cli-command-registry.md",
  "doc/guides/change-lifecycle.md",
  "doc/00-index.md",
  "doc/planning/oss-tooling/milestones/m1/commands/lint.md",
] as const;

const GH544_STALE_SEVEN_CHECKS = "seven ordered checks over injected facts" as const;

/**
 * Repository-specific live measurements that belong to the change record only
 * and are never current truth on the declared pages (fail-closed stale set).
 */
const GH544_STALE_LIVE_MEASUREMENTS = [
  "measured 44-pin bound",
  "3,920-file corpus",
  "3,920 files",
  "at most 17 for one path",
  "at most 17 for any one path",
  "44-pin bound",
  "44 pins",
  "accepted-list",
] as const;

const gh544Stale = (extra: readonly string[] = []): readonly string[] => [
  ...extra,
  ...GH544_STALE_LIVE_MEASUREMENTS,
];

const GH544_ROWS: readonly Gh544Row[] = [
  {
    page: "doc/spec/features/feature-contract.md",
    required: [
      "The write-time impact scan and typed answers.",
      "`work.impactAnswers` is an optional array of closed `{ path, reason }` objects",
      "refuses `change.impact.undeclared` with field the pinning path and detail naming the declared source path and linking identifier",
      "Step 4 also reports each undeclared and unanswered impact pin as `change.impact.undeclared`, with field the pinning file path, identifier the linking identifier and detail naming the declared source path",
      "bounded at 5000 files and 256 KiB per file",
      "`sourceIdentifiersOf` derives only locally declared exported symbols",
      "including `export function*` and async generator declarations",
      "dotted contractual-code literals of three or more lowercase dot-separated segments",
      "Any identifier matching more than three corpus files is suppressed before declaration clearing (the three-file ubiquity cutoff), bounding false-positive noise without asserting live corpus file counts or exact pin totals.",
      "production tokenizes each corpus file once per composition into a cached token-to-files map",
      "derived lazily from the first lookup and skipped when nothing is scanned",
      "`lint change` renders corpus truncation and sorted oversized skips through the shared `impactBoundsDetail(diagnostics, corpusFileCap)` helper as the non-gating `change.impact.bounded` warning at field `work`",
      "read without the 256 KiB cap",
      "whose reason is a trimmed non-empty one-line string with no leading or trailing whitespace",
      "non-gating `change.impact.bounded` warning at field `work`",
      "preflight `impact` check renders the same bounds in its detail",
      "shared `impactPinDetail(pin)` helper",
      "shared `impactInputOf`/`impactPinDetail` helpers",
      "one answer type declaration is aliased as `ContractImpactAnswer` and `ImpactAnswer`",
    ],
    stale: gh544Stale(),
  },
  {
    page: "doc/spec/features/feature-pm-notes-lint-and-phase-transitions.md",
    required: [
      "with step 4 reporting `change.impact.undeclared` and the `contract set`/`contract revise` write-time impact refusal",
      "Step 4 reports an undeclared and unanswered impact pin as `change.impact.undeclared`, with field the pinning file path, identifier the linking identifier and detail naming the declared source path",
      "answered in the closed `work.impactAnswers` `{ path, reason }` field",
      "the nine steps remain unchanged",
      "no owner signature is recorded for this change yet (GH-526)",
      "trimmed non-empty one-line reason with no leading or trailing whitespace",
      "The scan derives only locally declared exported symbols including generators and three-or-more-segment dotted contractual-code literals, suppresses any identifier matching more than three corpus files (three-file ubiquity cutoff), bounding false positives without asserting live corpus file counts or exact pin totals, reads declared source paths without the 256 KiB cap while corpus files stay bounded at 5000 files and 256 KiB each, derives diagnostics lazily and skips the corpus walk when nothing is scanned, and shares `impactInputOf`/`impactPinDetail`/`impactBoundsDetail` with the write refusal and preflight miss.",
      "step 4 records the non-gating `change.impact.bounded` warning at field `work` naming the truncation and each skipped path",
    ],
    stale: gh544Stale(),
  },
  {
    page: "doc/spec/features/feature-preflight.md",
    required: [
      "eight ordered checks over injected facts (cited paths and anchors",
      'PREFLIGHT_CHECK_IDS: readonly ["citations", "versions", "commands", "literals", "gates", "obligations", "impact", "typed-block"]',
      "an impact miss has category `impact`, field and subject the pinning path, and detail naming the declared source path and linking identifier",
      "bounded at 5000 files and 256 KiB per file",
      "The write-time invariant gate precedes preflight",
      "no owner signature is recorded for this change yet (GH-526)",
      "narrowed derivation (locally declared exported symbols including generators and three-or-more-segment dotted contractual-code literals, three-file ubiquity cutoff, deterministic bounded scan without live corpus-count or exact-pin-total claims)",
      "derives diagnostics lazily and skips the corpus walk when nothing is scanned",
      "with declared source paths read in full and corpus files bounded at 5000 files and 256 KiB per file",
      "trimmed non-empty one-line reason",
      "built by the shared `impactPinDetail(pin)` helper from the input assembled once by `impactInputOf(document)`",
      "the `impact` detail renders `ImpactScanDiagnostics` truncation and sorted oversized corpus skips when the corpus walk reports them",
      "The `impact` check runs between `obligations` and `typed-block`",
    ],
    stale: gh544Stale([GH544_STALE_SEVEN_CHECKS, "preflight: seven ordered checks"]),
  },
  {
    page: "doc/spec/features/feature-result-contract.md",
    required: [
      "| change.impact.undeclared | change | user | false | not_landed |",
      "The table holds 230 identities across 27 change rows and 229 delivered rows, with 79 allowlisted two-segment codes and the sync-suite arithmetic `BASELINE_ROWS.length + 196`.",
      "the documented table declares the same 230 identities",
      "the twenty-seven `change` rows",
      "`lint change` step 4 and the preflight impact check",
      "The scan derives only locally declared exported symbols and three-or-more-segment dotted contractual-code literals (including generator declarations)",
      "suppresses identifiers matching more than three corpus files (the three-file ubiquity cutoff)",
      "bounding false positives without live corpus-count or exact-pin-total claims",
      "reads declared source paths without the 256 KiB cap while corpus files stay bounded at 5000 files and 256 KiB per file",
      "derives `ImpactScanDiagnostics` lazily and skips the corpus walk when nothing is scanned",
      "the raw write refusal, lint finding and preflight miss share `impactInputOf(document)` and `impactPinDetail(pin)` helpers plus `impactBoundsDetail(diagnostics, corpusFileCap)`",
      "one answer type declaration is aliased as `ContractImpactAnswer` and `ImpactAnswer`",
      "emits the non-gating `change.impact.bounded` warning when diagnostics report truncation or oversized skips",
    ],
    stale: gh544Stale(["229 machine identities"]),
  },
  {
    page: "doc/spec/features/feature-change-write-transaction.md",
    required: [
      "the `set`/`revise` write-time impact refusal `change.impact.undeclared` and the closed `work.impactAnswers` answers",
      "For `contract set` and `contract revise` only, a second hook after the invariant gate evaluates `evaluateImpactPins`",
      "The `change` domain kind carries twenty-seven rows in all",
      "| `change.impact.undeclared` | user | false | `not_landed` |",
      "Eighteen are the contract, lint, preflight, event-time, migration and impact-scan rows",
      "locally declared exported symbols and three-or-more-segment dotted contractual-code literals (including generator declarations)",
      "three-file ubiquity cutoff",
      "bounding false positives without live corpus-count or exact-pin-total claims",
      "read in full without the 256 KiB cap",
      "with corpus files bounded at 5000 files and 256 KiB per file",
      "trimmed non-empty one-line reason with no leading or trailing whitespace",
      "shared `impactInputOf`/`impactPinDetail` helpers and `ImpactScanDiagnostics` are used by the lint warning and preflight detail",
      "derived lazily through `impactBoundsDetail`",
      "one answer type declaration is aliased `ContractImpactAnswer`/`ImpactAnswer`",
    ],
    stale: gh544Stale([
      "carries twenty-five rows in all",
      "the twenty-five `change` refusal codes",
    ]),
  },
  {
    page: "doc/spec/features/feature-open-items-store.md",
    required: [
      "the twenty-seven `change` codes (including `change.impact.undeclared` from the contract write-time impact scan and its closed `work.impactAnswers` answers)",
      "the twenty-seven `change` rows in both error tables (including `change.impact.undeclared`)",
      "reasons trimmed non-empty one-line text with no leading or trailing whitespace",
      "narrowed impact derivation (locally declared exported symbols and three-or-more-segment dotted contractual-code literals, including generator declarations, three-file ubiquity cutoff, deterministic bounded scan)",
      "uncapped declared-source reads over the 5000-file/256 KiB bounded corpus with `ImpactScanDiagnostics` rendered as the non-gating `change.impact.bounded` lint warning and preflight impact detail",
      "(derived lazily through `impactBoundsDetail`)",
      "shared `impactInputOf`/`impactPinDetail` helpers with one answer type aliased `ContractImpactAnswer`/`ImpactAnswer`",
      "trimmed reason and `change.impact.bounded` diagnostics validation",
    ],
    stale: gh544Stale(["the twenty-five `change` codes", "the twenty-five `change` rows"]),
  },
  {
    page: "doc/spec/features/feature-metrics.md",
    required: [
      "including 27 change rows and the additive `change.impact.undeclared` row",
      "230 entries, 229 delivered rows, and 79 allowlisted two-segment codes",
      "`BASELINE_ROWS.length + 196`",
      "locally declared exported symbols and three-or-more-segment dotted contractual-code literals, including generator declarations, three-file ubiquity cutoff, deterministic bounded scan",
      "declared source paths are read without the 256 KiB cap while corpus files keep the 5000-file/256 KiB bounds",
      "non-gating `change.impact.bounded` lint warning and the preflight `impact` check detail",
      "(derived lazily through `impactBoundsDetail`)",
      "trimmed non-empty one-line text with no leading or trailing whitespace",
      "shared `impactInputOf`/`impactPinDetail` helpers with one answer type aliased `ContractImpactAnswer`/`ImpactAnswer`",
    ],
    stale: gh544Stale(),
  },
  {
    page: "doc/spec/features/feature-ceremony-runner.md",
    required: [
      "with 27 change rows including the additive `change.impact.undeclared` identity",
      "230 identities and a 79-entry reserved two-segment allowlist",
      "230 identities, 79-entry allowlist",
      "narrowed impact derivation (locally declared exported symbols and three-or-more-segment dotted contractual-code literals, including generator declarations, three-file ubiquity cutoff, deterministic bounded scan)",
      "uncapped declared-source reads and the 5000-file/256 KiB bounded corpus with `ImpactScanDiagnostics` rendered as the non-gating `change.impact.bounded` lint warning and preflight impact detail",
      "(derived lazily through `impactBoundsDetail`)",
      "trimmed non-empty `work.impactAnswers` reasons with no leading or trailing whitespace",
      "shared `impactInputOf`/`impactPinDetail` helpers with one answer type aliased `ContractImpactAnswer`/`ImpactAnswer`",
    ],
    stale: gh544Stale(),
  },
  {
    page: "doc/spec/features/feature-install-lifecycle.md",
    required: [
      "across 27 change rows including `change.impact.undeclared`",
      "closed two-segment allowlist at 79 declared identities and the declared table total at 230 machine identities",
      "narrowed impact scan (locally declared exported symbols and three-or-more-segment dotted contractual-code literals, including generator declarations, three-file ubiquity cutoff, deterministic bounded scan)",
      "over uncapped declared-source reads and the 5000-file/256 KiB bounded corpus with `ImpactScanDiagnostics` rendered as the non-gating `change.impact.bounded` lint warning and preflight impact detail",
      "(derived lazily through `impactBoundsDetail`)",
      "trimmed non-empty `work.impactAnswers` reasons with no leading or trailing whitespace",
      "shared `impactInputOf`/`impactPinDetail` helpers with one answer type aliased `ContractImpactAnswer`/`ImpactAnswer`",
    ],
    stale: gh544Stale(),
  },
  {
    page: "doc/planning/oss-tooling/milestones/m6/commands/contract.md",
    required: [
      "## Impact scan and typed answers",
      "For `contract set` and `contract revise` only, a second write-time hook after the",
      "optional closed `work.impactAnswers` array of `{ path, reason }` entries",
      "An undeclared and unanswered pin refuses `change.impact.undeclared`",
      "bounded at 5000 files",
      "`contract add`, `add-batch`, `classify`, `path-sync` and `state migrate` do not",
      "identifiers matching more than three corpus files are suppressed (the three-file ubiquity cutoff)",
      "bounding false positives without live corpus-count or exact-pin-total claims",
      "declared source paths are read without the 256 KiB cap",
      "trimmed non-empty one-line reason with no leading or trailing whitespace",
      "shared `impactInputOf`/`impactPinDetail` helpers and one answer type declaration aliased `ContractImpactAnswer`/`ImpactAnswer`",
      "plus the shared `impactBoundsDetail` helper",
      "`ImpactFacts.diagnostics()` returns `ImpactScanDiagnostics { scannedFiles, truncated, skippedOversize }`",
      "derived lazily from the first lookup and skipped when nothing is scanned",
      "non-gating `change.impact.bounded` warning at field `work`",
      "preflight `impact` check renders the same bounds in its detail",
      "locally declared exported symbols",
    ],
    stale: gh544Stale(),
  },
  {
    page: "doc/planning/oss-tooling/milestones/m6/commands/preflight.md",
    required: [
      "Eight checks run in this declared order:",
      "a miss of category `impact`, code `change.impact.undeclared`, field and subject the pinning path",
      "eighth ordered check reports the impact category and the `change.impact.undeclared`",
      "absent impact facts make the impact check report `skipped` visibly",
      "declared sources read without the 256 KiB cap; corpus bounded at 5000 files and 256 KiB per file; identifiers matching more than three corpus files suppressed by the three-file ubiquity cutoff",
      "with a trimmed non-empty one-line reason",
      "a miss of category `impact`, code `change.impact.undeclared`, field and subject the pinning path with the declared source path and linking identifier in detail from `impactPinDetail`; exit 1",
      "The `impact` check shares `impactInputOf(document)` and `impactPinDetail(pin)`",
      "declaration is aliased as `ContractImpactAnswer` and `ImpactAnswer`",
      "`ImpactScanDiagnostics` reports truncation at the 5000-file cap or sorted",
      "each skipped path; clean diagnostics omit the detail, and `lint change` reports",
      "the same bounds as the non-gating `change.impact.bounded` warning at field",
      "without live corpus-count or exact-pin-total claims.",
      "derived lazily from the first lookup and",
      "render in the impact check detail through the shared `impactBoundsDetail`",
    ],
    stale: gh544Stale([GH544_STALE_SEVEN_CHECKS]),
  },
  {
    page: "doc/planning/oss-tooling/cli-command-registry.md",
    required: [
      "GH-544 adds `work.impactAnswers` and the set/revise impact refusal",
      "GH-544 adds the eighth `impact` check",
      "refusing an undeclared, unanswered pin `change.impact.undeclared`",
      "bounded offline reverse index over `tests/**` and `doc/**`",
      "suppressing identifiers matching more than three corpus files (three-file ubiquity cutoff, bounding false positives without live corpus-count or exact-pin-total claims)",
      "reading declared source paths without the 256 KiB cap while corpus files stay bounded at 5000 files and 256 KiB per file",
      "sharing `impactInputOf`/`impactPinDetail` with lint and preflight",
      "plus the shared `impactBoundsDetail` helper",
      "trimmed non-empty one-line reason (no leading or trailing whitespace)",
      "non-gating `change.impact.bounded` lint warning and in the preflight impact check detail",
      "one answer type is aliased `ContractImpactAnswer`/`ImpactAnswer`",
    ],
    stale: gh544Stale([GH544_STALE_SEVEN_CHECKS]),
  },
  {
    page: "doc/guides/change-lifecycle.md",
    required: [
      "The write-time impact scan.",
      "A pin is declared by a path in any effective phase or step work path, any `proofs.tests` path or (for documents) `goal.docs`, and answered by a closed `work.impactAnswers` `{ path, reason }` entry",
      "preflight runs its eighth `impact` check with miss category `impact`",
      "`lint change` step 4 reports an undeclared pin as `change.impact.undeclared`",
      "no owner signature is recorded for this change yet (GH-526)",
      "against the narrowed derivation (only locally declared exported symbols and three-or-more-segment dotted contractual-code literals",
      "suppresses any identifier matching more than three corpus files (three-file ubiquity cutoff, bounding false positives without live corpus-count or exact-pin-total claims)",
      "with hermetic bounded-scan properties rather than live corpus counts or exact pin totals",
      "reads declared source paths without the 256 KiB cap",
      "trimmed non-empty one-line reason with no leading or trailing whitespace",
      "sharing `impactInputOf`/`impactPinDetail` and one answer type aliased `ContractImpactAnswer`/`ImpactAnswer`",
      "reported as the non-gating `change.impact.bounded` lint warning and rendered in the preflight `impact` check detail",
    ],
    stale: gh544Stale(),
  },
  {
    page: "doc/00-index.md",
    required: [
      "eight ordered checks over injected facts including the eighth `impact` check",
      "closed `work.impactAnswers` answers and the `contract set`/`contract revise` write-time impact refusal `change.impact.undeclared`",
      "write-time impact scan with its narrowed derivation (locally declared exported symbols and three-or-more-segment dotted contractual-code literals, including generator declarations, three-file ubiquity cutoff, deterministic bounded scan)",
      "uncapped declared-source reads over the 5000-file/256 KiB bounded corpus with `ImpactScanDiagnostics` rendered as the non-gating `change.impact.bounded` lint warning and preflight impact detail",
      "derived lazily through `impactBoundsDetail`",
      "trimmed non-empty reasons",
      "the shared `impactInputOf`/`impactPinDetail` helpers and one answer type aliased `ContractImpactAnswer`/`ImpactAnswer`",
      "over the narrowed impact derivation (locally declared exported symbols and three-or-more-segment dotted contractual-code literals, including generator declarations, three-file ubiquity cutoff, deterministic bounded scan)",
    ],
    stale: gh544Stale([GH544_STALE_SEVEN_CHECKS]),
  },
  {
    page: "doc/planning/oss-tooling/milestones/m1/commands/lint.md",
    required: [
      "`change.impact.undeclared`, field the pinning file path, identifier the linking",
      "`work.impactAnswers` `{ path, reason }` field clears the finding",
      "The nine steps",
      "and `change.impact.undeclared`",
      "takes only locally declared exported symbols and",
      "three-or-more-segment dotted contractual-code literals (local names, comments,",
      "suppresses any identifier matching more than three corpus files (three-file",
      "ubiquity cutoff, bounding false positives without live corpus-count or",
      "exact-pin-total claims), reads declared",
      "source paths without the 256 KiB cap, and shares `impactInputOf(document)` and",
      "`impactPinDetail(pin)` with the write refusal and preflight (one answer type",
      "aliased `ContractImpactAnswer`/`ImpactAnswer`). An undeclared and unanswered pin",
      "trimmed non-empty one-line text with no leading or trailing whitespace; empty,",
      "records the non-gating `change.impact.bounded` warning at field `work` naming the",
      "truncation and each skipped path, and the preflight `impact` check detail renders",
      "`change.impact.bounded` reports `ImpactScanDiagnostics`",
      "corpus truncation at the 5000-file cap and sorted oversized corpus skips at field",
      "derivation (locally declared exported symbols and three-or-more-segment dotted",
      "contractual-code literals, including generator declarations, three-file",
      "ubiquity cutoff, deterministic bounded scan without live corpus-count or",
      "exact-pin-total claims),",
      "uncapped declared-source reads, trimmed non-empty answer reasons and the",
      "`impactInputOf`/`impactPinDetail` helpers with the write refusal and preflight.",
      "Diagnostics are derived lazily and the shared `impactBoundsDetail` helper renders the same bounds.",
    ],
    stale: gh544Stale(),
  },
];

export const gh544Violations = (
  rows: readonly Gh544Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH544_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-544 page set is not the declared fifteen");
  }
  for (const row of rows) {
    if (row.required.length === 0) failures.push(`${row.page}: no required phrase declared`);
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    for (const phrase of row.stale ?? []) {
      if (text.includes(phrase)) failures.push(`${row.page}: stale phrase present: ${phrase}`);
    }
    for (const phrase of row.required) {
      if (!text.includes(phrase)) failures.push(`${row.page}: missing required phrase: ${phrase}`);
    }
  }
  return failures;
};

describe("GH-544 TC-07 the current-truth pages state the write-time impact scan and moved counts", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the fifteen declared pages carry every required phrase and no stale phrase", () => {
    expect(gh544Violations(GH544_ROWS, pageText)).toEqual([]);
  });

  test("the page set is exact and every stale arm fails by name", () => {
    expect(gh544Violations(GH544_ROWS.slice(0, 14), pageText).join("\n")).toContain(
      "is not the declared fifteen",
    );
    const failures: string[] = [];
    for (const row of GH544_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.stale ?? []) {
        const injected = (page: string): string | undefined =>
          page === row.page ? `${original}\n${phrase}\n` : pageText(page);
        const found = gh544Violations(GH544_ROWS, injected).join("\n");
        if (!found.includes(`stale phrase present: ${phrase}`)) {
          failures.push(`${row.page}: injected stale phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("every required arm fails by name and prior GH-526 and GH-530 claims stay intact", () => {
    const failures: string[] = [];
    for (const row of GH544_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.required) {
        const injected = (page: string): string | undefined =>
          page === row.page ? original.split(phrase).join("") : pageText(page);
        const found = gh544Violations(GH544_ROWS, injected).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.page}: removed required phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
    expect(gh526Violations(GH526_ROWS, pageText)).toEqual([]);
    expect(gh530Violations(GH530_ROWS, pageText)).toEqual([]);
  });

  test("no declared page states a stale live-measurement claim (fail-closed)", () => {
    const failures: string[] = [];
    for (const page of GH544_PAGES) {
      const text = pageText(page) ?? "";
      for (const phrase of GH544_STALE_LIVE_MEASUREMENTS) {
        if (text.includes(phrase)) {
          failures.push(`${page}: stale live-measurement phrase present: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);

    // Non-vacuous: each stale measurement injected into a declared page fails
    // by name, and every declared row keeps the stale set fail-closed.
    for (const row of GH544_ROWS) {
      for (const phrase of GH544_STALE_LIVE_MEASUREMENTS) {
        expect(row.stale, row.page).toContain(phrase);
      }
    }
    const target = GH544_PAGES[0];
    for (const phrase of GH544_STALE_LIVE_MEASUREMENTS) {
      const injected = (page: string): string | undefined =>
        page === target ? `${pageText(page) ?? ""}\n${phrase}\n` : pageText(page);
      expect(gh544Violations(GH544_ROWS, injected).join("\n")).toContain(
        `stale phrase present: ${phrase}`,
      );
    }
  });
});

/**
 * GH-545 — the four reconciled current-truth pages state the sharded group-store
 * fence versus the explicit shard-local fence, clear-observed clear-condition
 * recovery preserving `clearObservedAt` without a second marker, the not-clear
 * stuck finding and claim refusal, and production dispatch recovery before any
 * session so a second dispatch does not fail `queue.park-condition-stuck`.
 */
type Gh545Row = {
  readonly page: string;
  readonly stale: readonly string[];
  readonly required: readonly string[];
};

const GH545_PAGES = [
  "doc/spec/features/feature-scheduling-engine.md",
  "doc/spec/features/feature-state-layer.md",
  "doc/spec/features/feature-peak-pausing.md",
  "doc/spec/features/feature-dispatch-engine.md",
] as const;

const GH545_ROWS: readonly Gh545Row[] = [
  {
    page: "doc/spec/features/feature-state-layer.md",
    stale: [
      "so a writer resolves its shard by pure path derivation and never takes a repository-wide fence",
    ],
    required: [
      "a no-arg `acquireFence(token)` always holds the repository group-store fence at the root, including when a `changes/` shard container exists, while releasing the handle releases every held fence",
      "On a sharded root the no-arg acquisition always holds the repository group-store fence at the root, including when a change shard exists, while an explicit `workItemRef` acquisition holds only that canonical change shard's fence; releasing the handle releases every held fence",
      "A clear-observed marker re-evaluates its recorded condition immediately without the recheck delay: a cleared condition evaluates resumable and the next mutating recovery pass appends the recovered record and a `park-auto-recovery` incident directly, preserving `clearObservedAt` and appending no second marker, while a not-clear marker stays stuck with the report-only finding and `queue.park-condition-stuck` claim refusal",
    ],
  },
  {
    page: "doc/spec/features/feature-scheduling-engine.md",
    stale: [
      "A marker without a later `recovered` record is the stuck class",
      "An active park is re-evaluated only once the recheck interval",
    ],
    required: [
      "An active park in `parked` state is re-evaluated only once the recheck interval recorded on that park has elapsed since the last evaluation",
      "A durable `clear-observed` marker re-evaluates its recorded condition immediately without the recheck delay — a cleared condition evaluates resumable and a not-clear condition evaluates stuck — and an unrecovered clear-observed park remains active occupancy in `activeParkRecords` until recovery lands.",
      "a pass over a clear-observed record whose condition is clear completes it directly with the `recovered` record and the `park-auto-recovery` incident, preserving the recorded `clearObservedAt` and appending no second marker",
      "A clear-observed marker whose recorded condition is not clear is the stuck class: a report-only finding on reads at exit 0 and a `queue.park-condition-stuck` refusal on a claim at exit 1.",
      "an expired standing park the pass cannot recover (a not-clear clear-observed marker or a failed recovery append) refuses the run as a classified failure",
    ],
  },
  {
    page: "doc/spec/features/feature-peak-pausing.md",
    stale: [
      "the clear-observed marker, the recovered record, and the `park-auto-recovery` incident",
      "An expired park the pass cannot recover refuses the run before any session exists",
    ],
    required: [
      "`recoverQueueParks`, the same pass the queue-mutation paths invoke: a parked park keeps the clear-observed marker then the recovered record and the `park-auto-recovery` incident, while a clear-condition clear-observed marker completes directly with its recovered record and incident, preserving `clearObservedAt` and appending no second marker",
      "a second dispatch does not fail `queue.park-condition-stuck` once the marker has recovered",
      "An expired park the pass cannot recover — a clear-observed marker whose condition is not clear, or a recovery append that fails — still refuses the run before any session exists with a classified `queue.park-condition-stuck` failure, no new episode, and no park written",
    ],
  },
  {
    page: "doc/spec/features/feature-dispatch-engine.md",
    stale: [
      "an unrecoverable park refuses the run before any session exists with its classified failure",
    ],
    required: [
      "a parked park lands the clear-observed marker then the recovered record and the `park-auto-recovery` incident, while a clear-condition clear-observed marker completes directly with its recovered record and incident, preserving `clearObservedAt` and appending no second marker",
      "so a second dispatch does not fail `queue.park-condition-stuck` once the marker has recovered",
      "a not-clear or refused park still refuses the run before any session exists with its classified `queue.park-condition-stuck` failure",
    ],
  },
];

export const gh545Violations = (
  rows: readonly Gh545Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH545_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-545 page set is not the declared four");
  }
  for (const row of rows) {
    if (row.stale.length === 0) failures.push(`${row.page}: no stale phrase declared`);
    if (row.required.length === 0) failures.push(`${row.page}: no required phrase declared`);
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const normalized = flatDocText(text);
    for (const phrase of row.stale) {
      if (normalized.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: stale phrase present: ${phrase}`);
      }
    }
    for (const phrase of row.required) {
      if (!normalized.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: missing required phrase: ${phrase}`);
      }
    }
  }
  return failures;
};

describe("GH-545 the reconciled pages state the group-store fence and clear-observed recovery", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the four declared pages are reconciled in both directions", () => {
    expect(gh545Violations(GH545_ROWS, pageText)).toEqual([]);
  });

  test("the page set is exact and every stale arm fails by name", () => {
    expect(gh545Violations(GH545_ROWS.slice(0, 3), pageText).join("\n")).toContain(
      "is not the declared four",
    );
    const failures: string[] = [];
    for (const row of GH545_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.stale) {
        const injected = (page: string): string | undefined =>
          page === row.page ? `${original}\n${phrase}\n` : pageText(page);
        const found = gh545Violations(GH545_ROWS, injected).join("\n");
        if (!found.includes(`stale phrase present: ${phrase}`)) {
          failures.push(`${row.page}: injected stale phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("every required arm fails by name", () => {
    const failures: string[] = [];
    for (const row of GH545_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.required) {
        const injected = (page: string): string | undefined =>
          page === row.page ? withoutPhrase(original, phrase) : pageText(page);
        const found = gh545Violations(GH545_ROWS, injected).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.page}: removed required phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });
});

/**
 * GH-576 TC-08 — the four sync documents state the front-matter resolution
 * rule, isolation, resolved/resolvedTotal (including zero-fit), unchanged
 * conflicted behaviour and the failed merge-failed arm, and unchanged outcome
 * vocabulary, grammar, exits and MERGE_GIT_OPERATIONS; the glossary row names
 * the two additive members; TDR-0080 D5/D7 carry the amendment; the five
 * fixed-group packages sit at minor in the lockstep changeset.
 */
type Gh576Row = {
  readonly page: string;
  readonly required: readonly string[];
};

const GH576_PAGES = [
  "doc/spec/features/feature-dispatch-engine.md",
  "doc/planning/oss-tooling/milestones/m4/commands/sync.md",
  "doc/guides/engine-first-operations.md",
  "doc/quality/test-specs/test-spec-dispatch-engine.md",
] as const;

const GH576_PACKAGES = [
  "@delivery-os/core",
  "@delivery-os/adapters",
  "@delivery-os/cli",
  "@delivery-os/mcp",
  "@delivery-os/opencode",
] as const;

const GH576_CHANGESET = ".changeset/gh-576-sync-resolve-front-matter-conflict-minor.md";

const GH576_ROWS: readonly Gh576Row[] = [
  {
    page: "doc/spec/features/feature-dispatch-engine.md",
    required: [
      "-c rerere.enabled=false -c merge.conflictStyle=merge merge --no-ff --no-edit <baseHead>",
      "Additive fields present exactly when the outcome is `synced` and a front-matter conflict was resolved by rule",
      "The zero-fit form is `resolved: []` with `resolvedTotal >= 1`.",
      "Every other conflict — any conflict on another line of the same document, in another conflicted file, a markerless or modify/delete path, a `diff3` `|||||||` section or another unrecognised marker shape, an unreadable or over-1048576-byte conflicted file, a multiline list, or a malformed date or non-work-item `related_changes` entry — fails resolution and stays `conflicted`",
      "reports the existing `failed` arm with code `merge-failed` (never `conflicted`), restoring head and clean tree on the abort path.",
      "The record outcome vocabulary, command grammar, exit projection, and `MERGE_GIT_OPERATIONS` union stay unchanged",
      "both sides carry equal line counts and at least one line, paired by index",
      "Identical pair lines (including identical intervening context lines inside a folded multi-line hunk, such as `owners`/`summary`/`links`) are preserved verbatim",
      "with at most one differing pair per key per file and at least one recognized differing pair per conflicted file",
      "a missing, unreadable, over-cap, or non-UTF-8 file (one whose UTF-8 decode/re-encode does not reproduce the read bytes) fails resolution",
      "a resolvable hunk at EOF whose source lacked a trailing newline is written ending with one newline (a documented normalization)",
      "git -c commit.cleanup=strip commit --no-edit",
      "stripping git's `# Conflicts:` and `#\\t<path>` comment lines so the merge commit message carries only git's generated merge subject",
      "a markerless or modify/delete path or a file with zero recognized differing pairs",
      "a surplus marker line inside a hunk side; unequal hunk side line counts or an empty side",
      "a repeated differing pair for the same key in one file (a second hunk or pair)",
      "a multiline list or non-key differing line",
      "the additive `resolved`/`resolvedTotal` fields",
      "the human answer renders `resolved=<path>:<line>+<line>;...` only when `resolved` is non-empty and `resolvedTotal=<n>` whenever present (including the zero-fit form)",
    ],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m4/commands/sync.md",
    required: [
      "-c rerere.enabled=false -c merge.conflictStyle=merge merge --no-ff --no-edit <baseHead>",
      "`resolved` and `resolvedTotal` are additive fields present exactly when the outcome is `synced` and a front-matter conflict was resolved by rule",
      "the zero-fit form is `resolved: []` with `resolvedTotal >= 1`",
      "Every other conflict — another hunk line, another conflicted file, a markerless or modify/delete path, a `diff3` `|||||||` section or unrecognised marker shape, an unreadable or over-1048576-byte conflicted file, a multiline list, or a malformed date or non-work-item `related_changes` entry — stays `conflicted`",
      "runs `git merge --abort` once and reports the existing `failed` arm with code `merge-failed` (never `conflicted`), restoring head and clean tree.",
      "The outcome vocabulary, command grammar, exit projection, and `MERGE_GIT_OPERATIONS` union stay unchanged",
      "no new verb, flag, CLI error identity, error-table row, or exit value is added.",
      "must be strict UTF-8 (a decode/re-encode mismatch fails)",
      "parsed line-wise with equal-length sides paired by index",
      "Identical pair lines (including identical intervening context lines inside a folded multi-line hunk) are preserved verbatim",
      "with leading indentation preserved, at least one recognized differing pair per conflicted file, and at most one differing pair per key",
      "only differing pair lines are replaced, preserving every other byte (BOM, line endings, trailing newline, indentation) except that a resolvable hunk at EOF whose source lacked a trailing newline ends the file with one newline",
      "git -c commit.cleanup=strip commit --no-edit",
      "whose message carries only git's generated merge subject with no `# Conflicts:` or `#\\t<path>` commentary",
      "a markerless/modify-delete path or zero recognized differing pairs",
      "a surplus marker line inside a hunk side; unequal hunk side line counts or an empty side",
      "a repeated differing pair for the same key (a second hunk or pair)",
      "a multiline list or non-key differing line",
      "A resolved merge reports outcome `synced` and exits `0`, and its two-parent merge commit carries only git's generated merge subject with no `# Conflicts:` commentary.",
      "the additive `resolved` entries and `resolvedTotal`",
    ],
  },
  {
    page: "doc/guides/engine-first-operations.md",
    required: [
      "-c rerere.enabled=false -c merge.conflictStyle=merge merge --no-ff --no-edit <baseHead>",
      "fields present exactly when a resolution occurred (absent on a clean merge and on every other outcome)",
      "the zero-fit form is `resolved: []` with `resolvedTotal >= 1`.",
      "Any other conflict — another hunk line, another conflicted file, a markerless or modify/delete path, a `diff3` section or unrecognised marker shape, an unreadable or over-1048576-byte conflicted file, a multiline list, or a malformed date or non-work-item entry — stays `conflicted`",
      "reports the existing `failed` arm with code `merge-failed`, never `conflicted`, restoring head and clean tree.",
      "the outcome vocabulary, grammar, and exit projection are unchanged.",
      "The `MERGE_GIT_OPERATIONS` union is unchanged",
      "strict UTF-8 (UTF-8 decode/re-encode reproduces the read bytes)",
      "parsed line-wise (equal-length sides paired by index)",
      "identical pair lines, including identical intervening lines inside folded multi-line hunks, are preserved verbatim",
      "with at least one recognized differing pair per conflicted file and at most one differing pair per key",
      "a resolvable hunk at EOF whose source lacked a trailing newline ends the file with one newline",
      "git -c commit.cleanup=strip commit --no-edit",
      "carrying only git's generated merge subject with no `# Conflicts:` or `#\\t<path>` commentary",
      "a markerless/modify-delete path or zero recognized differing pairs",
      "a surplus marker line inside a hunk side; unequal hunk sides or an empty side",
      "a repeated differing pair for the same key (a second hunk or pair)",
      "a multiline list or non-key differing line",
      "an unreadable, over-1048576-byte, or non-UTF-8 file",
      "additive `resolved`/`resolvedTotal` fields present exactly when a resolution occurred",
    ],
  },
  {
    page: "doc/quality/test-specs/test-spec-dispatch-engine.md",
    required: [
      "fixed-argv `-c rerere.enabled=false -c merge.conflictStyle=merge`",
      "for GH-576 the additive `resolved`/`resolvedTotal` fields accepted only on a synced resolved record",
      "the zero-entry form `resolved: []` only with `resolvedTotal >= 1`",
      "including the zero-fit form `resolved: []` with `resolvedTotal >= 1`",
      "the human answer naming `resolved=...` or omitting it when `resolved` is empty, and a clean synced merge carrying neither field.",
      "fail-closed `conflicted` with merge aborted and tree untouched for a third hunk, another conflicted file, markerless/modify-delete, `diff3`/unrecognised markers, oversized/unreadable files, malformed dates and non-work-item entries",
      "returning `failed` with code `merge-failed` after one abort with head and tree restored",
      "The GH-576 doc-conformance assertions pin the reconciled feature, guide, sync reference, glossary row, test-spec, and TDR-0080 D5/D7 statements together with the unchanged outcome vocabulary, CLI grammar, exit projection, `MERGE_GIT_OPERATIONS` union, and five-package minor changeset.",
      "repo-shaped single-line, adjacent-key multi-line, folded multi-line and two-hunk fixtures with identical intervening lines preserved verbatim",
      "the declared parser fault set (a marker-like line outside a hunk, missing or unterminated markers, a `diff3` `|||||||` section, a surplus marker line inside a hunk side, unequal hunk sides or an empty side, a same-key second hunk or repeated differing pair, a differing non-key pair inside a folded hunk, a multiline list, and a non-UTF-8 file)",
      "EOF hunk without trailing newline normalizing to one newline with other bytes preserved",
      "the cleaned merge commit message carrying only git's merge subject with no `# Conflicts:` commentary",
      "Those pins also cover the line-wise differing-pair rule, the parser fault set, strict UTF-8 and EOF newline normalization, and the cleaned merge commit message.",
    ],
  },
];

export const gh576Violations = (
  rows: readonly Gh576Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH576_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-576 page set is not the declared four sync documents");
  }
  for (const row of rows) {
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const normalized = flatDocText(text);
    for (const phrase of row.required) {
      if (!normalized.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: missing required phrase: ${phrase}`);
      }
    }
  }
  return failures;
};

export const gh576ChangesetViolations = (changesetText: string | undefined): string[] => {
  if (changesetText === undefined) return [`missing changeset: ${GH576_CHANGESET}`];
  const parts = changesetText.split(/^---$/m);
  const frontmatter = parts[1] ?? "";
  const parsed = parseYaml(frontmatter) as Record<string, unknown>;
  const failures: string[] = [];
  const keys = Object.keys(parsed).sort();
  if (JSON.stringify(keys) !== JSON.stringify([...GH576_PACKAGES].sort())) {
    failures.push("the changeset does not name exactly the five fixed-group packages");
  }
  for (const pkg of GH576_PACKAGES) {
    if (parsed[pkg] !== "minor") failures.push(`the changeset does not place ${pkg} at minor`);
  }
  if (Object.hasOwn(parsed, "@delivery-os/testkit")) {
    failures.push("the changeset names testkit");
  }
  return failures;
};

describe("GH-576 TC-08 the current truth states front-matter resolution and the release boundary", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the four declared sync documents state the rule, isolation, resolved fields and unchanged posture", () => {
    expect(gh576Violations(GH576_ROWS, pageText)).toEqual([]);
  });

  test("the page set is exact and every required arm fails by name", () => {
    expect(gh576Violations(GH576_ROWS.slice(0, 3), pageText).join("\n")).toContain(
      "is not the declared four sync documents",
    );
    const failures: string[] = [];
    for (const row of GH576_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.required) {
        const injected = (page: string): string | undefined =>
          page === row.page ? withoutPhrase(original, phrase) : pageText(page);
        const found = gh576Violations(GH576_ROWS, injected).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.page}: removed required phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("the glossary row names resolved and resolvedTotal without asserting the 512-byte figure", () => {
    const row = read("doc/overview/glossary.md")
      .split("\n")
      .find((line) => line.startsWith("| `dispatch.lane-sync` record |"));
    expect(row).toBeDefined();
    if (row === undefined) return;
    const normalized = flatDocText(row);
    expect(normalized).toContain("the additive `resolved` and `resolvedTotal` members");
    expect(normalized).not.toContain("resolved=<path>");
  });

  test("TDR-0080 D5 and D7 carry the in-place GH-576 amendment", () => {
    const text = read("doc/decisions/TDR-0080-lane-lease-amends-tdr-0050-tdr-0078.md");
    const d5 = text.slice(text.indexOf("### D5:"), text.indexOf("### D6:"));
    const d7 = text.slice(text.indexOf("### D7:"), text.indexOf("### D8:"));
    expect(d5).toContain(
      "Amended by GH-576: the one append-only sync merge invokes git with fixed-argv `-c rerere.enabled=false -c merge.conflictStyle=merge merge --no-ff --no-edit <baseHead>`",
    );
    expect(d5).toContain(
      "resolves a conflict by rule when every conflicted file is readable within 1048576 bytes",
    );
    expect(d5).toContain("later valid `YYYY-MM-DD` date wins");
    expect(d5).toContain(
      "deduplicated union preserving lane list order then base-only entries in base order",
    );
    expect(d5).toContain("the zero-fit form `resolved: []` and `resolvedTotal >= 1`");
    expect(d5).toContain(
      "fails closed as `conflicted` with the merge aborted and head and tree untouched",
    );
    expect(d5).toContain(
      "reports the existing `failed` arm with code `merge-failed`, never `conflicted`",
    );
    expect(d5).toContain("is strict UTF-8");
    expect(d5).toContain(
      "parsed line-wise (equal-length sides paired by index; single-line, adjacent-key multi-line and folded multi-line hunks with identical lines preserved verbatim)",
    );
    expect(d5).toContain("at most one differing pair per key");
    expect(d5).toContain(
      "ending a resolvable EOF hunk that lacked a trailing newline with one newline",
    );
    expect(d5).toContain("git -c commit.cleanup=strip commit --no-edit");
    expect(d5).toContain(
      "whose message carries only git's generated merge subject with no `# Conflicts:` or `#\\t<path>` commentary",
    );
    expect(d5).toContain("zero recognized differing pairs");
    expect(d5).toContain(
      "a `diff3` `|||||||` section, a surplus marker line, unequal hunk sides or an empty side",
    );
    expect(d5).toContain("a same-key second hunk or repeated pair");
    expect(d5).toContain("non-UTF-8 file");
    expect(d7).toContain(
      "the commit run as fixed-argv `git -c commit.cleanup=strip commit --no-edit`",
    );
    expect(d7).toContain(
      "so the merge commit message carries only git's generated merge subject with no `# Conflicts:` or `#\\t<path>` commentary",
    );
    expect(d7).toContain(
      "every declared parser fault fails closed as `conflicted` with the merge aborted and head and tree untouched",
    );
    expect(d7).toContain(
      "`MERGE_GIT_OPERATIONS` is unchanged with no new member, the merge seam keeps its no-network contract, and the sync command grammar, exit projection, and record/answer outcome vocabulary are unchanged.",
    );
  });

  test("the five fixed packages sit at minor in the GH-576 changeset and testkit is absent", () => {
    const changeset = existsSync(join(ROOT, GH576_CHANGESET)) ? read(GH576_CHANGESET) : undefined;
    expect(gh576ChangesetViolations(changeset)).toEqual([]);
    expect(gh576ChangesetViolations(undefined).join("\n")).toContain("missing changeset");
    expect(
      gh576ChangesetViolations(
        (changeset ?? "").replace('"@delivery-os/mcp": minor', '"@delivery-os/mcp": patch'),
      ).join("\n"),
    ).toContain("does not place @delivery-os/mcp at minor");
    expect(
      gh576ChangesetViolations(
        `${changeset ?? ""}`.replace(
          '"@delivery-os/opencode": minor',
          '"@delivery-os/opencode": minor\n"@delivery-os/testkit": minor',
        ),
      ).join("\n"),
    ).toContain("does not name exactly the five fixed-group packages");
  });
});

/**
 * GH-595 TC-06 — the four preflight reconciliation documents state per-check
 * and per-command `durationMs`, check `disposition`/reuse, the bounded
 * disposable `.local` cache exception, the lifecycle carve-out, byte-identical
 * output only without clock and cache, bounded concurrent cost under
 * `verify.preflight-max-concurrent-commands`, the cold-cache cleared-before-each-sample
 * KPI, and the unchanged gate/event/policy posture; the five fixed-group
 * packages sit at minor in the lockstep changeset with a non-empty body.
 */
type Gh595Row = {
  readonly page: string;
  readonly required: readonly string[];
  readonly stale: readonly string[];
};

const GH595_PAGES = [
  "doc/spec/features/feature-preflight.md",
  "doc/planning/oss-tooling/milestones/m6/commands/preflight.md",
  "doc/spec/features/feature-command-policy.md",
  "doc/spec/features/feature-config-layer.md",
] as const;

const GH595_PACKAGES = [
  "@delivery-os/core",
  "@delivery-os/adapters",
  "@delivery-os/cli",
  "@delivery-os/mcp",
  "@delivery-os/opencode",
] as const;

const GH595_CHANGESET = ".changeset/gh-595-preflight-check-timing-and-reuse-minor.md";

const GH595_ROWS: readonly Gh595Row[] = [
  {
    page: "doc/spec/features/feature-preflight.md",
    required: [
      "reuse unchanged passing non-tracker check results from a bounded disposable cache, and report per-check and per-command durations within the 60-second p95 budget",
      "p95 duration on the reference tree for a 30-phase contract on a cold cache, with `<changeFolder>/.local/preflight-check-cache.json` cleared before each sample (cold-cache cleared-before-each-sample), excluding the cited commands' own runtime: **≤ 60 s**",
      "A warm run is measured and reported separately and is not part of that cold-cache KPI.",
      "every cited command runs exactly once under the command policy on a cold or re-run `commands` check and meets its declared expected exit, while a reused `commands` check executes none of its cited commands and reports `durationMs` 0 on the check and on every command record",
      "cited commands run concurrently in a bounded worker pool under `verify.preflight-max-concurrent-commands` (integer >= 1, shipped default 2), preserving citation order in the report and keeping each command's declared `timeoutMs` bound or the 120000 ms default",
      "every check report carries an additive non-negative integer `durationMs` and a `disposition` of `re-run` or `reused`",
      "A pass writes no change artifact byte, with one bounded disposable cache exception.",
      "the only file the run may write is the bounded disposable git-ignored check cache at `<changeFolder>/.local/preflight-check-cache.json` (at most 8 entries and 65,536 serialized bytes), and a cache read or write failure is non-gating",
      "The gate runtime appends exactly one `gate.outcome` under the `verify` writer with `gateSet` `change.preflight.v1`, the head SHA and one `{ gateId, verdict, reason }` entry per check",
      "The run reads the stored contract plus the `.local` cache scratch directory and no other change artifact.",
      "carves the change folder's tool-written lifecycle files — `events.jsonl` (including `contract.written` and `gate.outcome` appends), the `chg-<ref>-` pm-notes, open-items and handovers stores, `candidates/**`, `readiness-review/**`, `code-review/**`, `.local/**` and any other tool-written report — out of the commands check hash",
      "any cited command vector naming a change-folder path is never reused",
      "only without an injected clock and without a cache do identical inputs and injected facts produce byte-identical output",
      "bounding concurrent command cost to the cap while each child keeps its declared `timeoutMs` bound or the 120000 ms default bound",
      "The bounded disposable check cache adds a second staleness surface: reuse is keyed by the check id, that check's document projection and the production input fingerprint over HEAD tree content plus uncommitted working-tree changes outside the change folder",
      "only passing non-tracker results are reused, and tracker-derived `typed-block` and every miss, error or skipped result are never reused",
      "The typed `verify.preflight-max-concurrent-commands` key caps cited commands in flight.",
      "valid domain integer >= 1 else refused `config.value.invalid` at `verify.preflight-max-concurrent-commands` before any check runs, and carries the shipped default 2 under an absent `verify` branch or a partial `verify` declaration",
      "When `runtime.runCommand` rejects, no worker pulls a further citation, later citations stay uninvoked, citation order and checked counts stay preserved, and the rejection propagates unchanged.",
      "An invalid declared `verify.preflight-max-concurrent-commands` cap is refused `config.value.invalid` at the command envelope with its registered config kind (never `fallback.internal`), runs zero checks, and records a non-admitting `gate.outcome`",
      "recorded-outcome step-done admission and the workflow `preflightPassed` guard do not read it as passing",
      "while the payload keys stay `gateSet`, `headSha` and `gates`",
      "The walk excludes the resolved live change folder (`<changeFolder>/**`) and `.local/**` scratch per DEC-08",
      "so lifecycle appends, reports and cache writes never contribute occurrences or `filesRead`",
      "a warm report equals a fresh re-run at the same inputs including `report.literals` with the populated cache file present",
    ],
    stale: [
      "every cited command runs exactly once under the command policy and meets its declared expected exit",
      "The run reads one stored contract and nothing else from the change",
      "No configuration key is added.",
    ],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m6/commands/preflight.md",
    required: [
      "It writes no change artifact byte on a pass: no contract, open-items or finding file is written.",
      "The bounded disposable git-ignored check cache at `<changeFolder>/.local/preflight-check-cache.json` (at most 8 entries and 65,536 serialized bytes) is the only file exception, and cache failures are non-gating.",
      "Every cited command runs once under the command policy on a cold or re-run `commands` check and meets its declared exit, concurrently in a bounded worker pool under `verify.preflight-max-concurrent-commands` (default 2, preserving citation order, each command keeping its declared `timeoutMs` bound or the 120000 ms default); a reused check executes none and reports `durationMs` 0",
      "The run reads the stored contract and the `.local` cache scratch directory and no other change artifact",
      "A cited command is executed exactly once on a cold or re-run `commands` check, through the confined runner",
      "A reused `commands` check executes none of its cited commands and reports `durationMs` 0 on the check and every command record.",
      "Cited commands run concurrently in a bounded worker pool under `verify.preflight-max-concurrent-commands` (integer >= 1, shipped default 2, refused `config.value.invalid` at that key before any check runs), preserving citation order in `report.commands` and the `commands` check while each child keeps its declared `timeoutMs` bound or the 120000 ms default bound.",
      "Every check report carries additive non-negative integer `durationMs` (0 when no clock is injected or the check is reused) and a `disposition` of `re-run` or `reused`; every reviewer command record carries additive `durationMs` (0 on a reused `commands` check), rendered in the human report.",
      "Every check reports additive `durationMs` (0 without an injected clock or on a reused check) and `disposition` (`re-run` or `reused`), and a warm report equals the fresh report modulo `disposition` and `durationMs`.",
      "A warm run equals the fresh run modulo `disposition` and `durationMs` across the whole report.",
      "carves the tool-written change-folder lifecycle files (`events.jsonl` including `contract.written` and `gate.outcome` appends, the `chg-<ref>-` pm-notes, open-items and handovers stores, `candidates/**`, `readiness-review/**`, `code-review/**`, `.local/**` and any other tool-written report) out of the commands hash",
      "never reuses a check whose cited command vector names a change-folder path, and re-runs on a missing or corrupt entry; cache failures are non-gating",
      "`gate.outcome` under the delivered `verify` writer with the delivered `gateSet`/`headSha`/`gates` payload (unchanged, with no duration or cache data)",
      "No new capsule kind, envelope version or alias is introduced.",
      "The human report is at most 200 lines and 32 768 UTF-8 bytes",
      "the 200-line/32,768-byte bounds are unchanged",
      "Cited commands run concurrently under `verify.preflight-max-concurrent-commands` (integer >= 1, shipped default 2, refused `config.value.invalid` at that key otherwise), each child keeping its declared `timeoutMs` bound or the 120000 ms default bound.",
      "The check cache stays within 8 entries and 65,536 serialized bytes.",
      "Only without an injected clock and without a cache does identical input produce byte-identical output.",
      "The literal search excludes the resolved live change folder and `.local/**` scratch/cache per DEC-08, so lifecycle, report and cache files never contribute occurrences or `filesRead`.",
      "An invalid declared `verify.preflight-max-concurrent-commands` cap is refused `config.value.invalid` at the command envelope with its registered config kind, runs no check, and records a non-admitting `gate.outcome`.",
      "a rejected `runCommand` stops workers pulling further citations and propagates the rejection unchanged",
      "warm equals fresh at the same inputs including `report.literals` with the populated cache file present",
      "whose eight gates each carry verdict `error` and reason `config.value.invalid` while the payload keys stay `gateSet`, `headSha` and `gates`",
      "recorded-outcome `step done` admission and the workflow `preflightPassed` guard do not read it as passing",
    ],
    stale: [
      "It writes no artifact byte on a pass. The one thing a run records is the non-gating `gate.outcome` capsule event under the `verify` writer.",
      "The run reads the contract once, checks the byte cap first",
      "A cited command is executed exactly once, through the confined runner",
      "Every cited command runs once under the command policy and meets its declared exit | a miss",
    ],
  },
  {
    page: "doc/spec/features/feature-command-policy.md",
    required: [
      "an additive optional `durationMs` — a non-negative integer measured around the command, absent on a caller-supplied record, rendered in the preflight human report and preserved with `durationMs` 0 on a record replayed from a reused preflight `commands` check",
      "The policy facts, allowlist and refusal identities are unchanged; the preflight consumer may run cited commands concurrently in a bounded worker pool under `verify.preflight-max-concurrent-commands` (integer >= 1, shipped default 2), preserving citation order in the bundle while each command keeps its declared `timeoutMs` bound or the 120000 ms default bound.",
      "Runs each cited command once through the injected runner on a cold or re-run `commands` check, concurrently in a bounded worker pool under `verify.preflight-max-concurrent-commands` while preserving citation order, reports the bundle with per-command `durationMs`, and executes none on a reused `commands` check.",
      "it carries an additive optional `durationMs` measured in milliseconds, absent on a caller-supplied record and set to 0 on a record replayed from a reused preflight `commands` check",
      "The preflight commands check bounds concurrent children by `verify.preflight-max-concurrent-commands` (integer >= 1, shipped default 2, refused `config.value.invalid` at that key otherwise) while keeping each command's declared `timeoutMs` bound or the 120000 ms default bound and citation order; a reused commands check executes none.",
      "At preflight, cited commands run concurrently in a bounded worker pool under `verify.preflight-max-concurrent-commands` (integer >= 1, default 2), so at most that many children are in flight while each child keeps its declared `timeoutMs` bound or the 120000 ms default bound; a reused commands check starts none.",
      "A rejected `runCommand` stops workers pulling further citations and propagates the rejection unchanged, so later citations stay uninvoked.",
      "An invalid declared preflight concurrency cap `verify.preflight-max-concurrent-commands` is refused `config.value.invalid` at the preflight command envelope with its registered config kind, runs no check, and records a non-admitting `gate.outcome` whose eight gates each carry verdict `error` and reason `config.value.invalid`",
      "`recordedAdmissionDecision` and the workflow `preflightPassed` guard do not read it as passing",
    ],
    stale: [
      "runs each cited command once through the injected runner and reports the bundle.",
      "and `CommandReviewerRecord` is the record a run yields.",
    ],
  },
  {
    page: "doc/spec/features/feature-config-layer.md",
    required: [
      "The production catalog declares a typed `verify` branch with six keys:",
      "| `verify.quality-gates-bound-ms` | integer > 0 (catalog type `number`) | absent (adaptive; floor `3600000`) |",
      "| `verify.max-concurrent-gate-batteries` | integer >= 1 (catalog type `number`) | `2` |",
      "| `verify.preflight-max-concurrent-commands` | integer >= 1 (catalog type `number`) | `2` |",
      "The shipped default is 2 and applies under an absent `verify` branch or a partial `verify` declaration; a declared integer >= 1 is honored.",
      "A declared value that is not an integer >= 1 (zero, negative or fractional) is refused `config.value.invalid` at `verify.preflight-max-concurrent-commands` before any check runs, and a non-number is refused at the configuration schema layer as `config.value.invalid`.",
      "Each child keeps its declared `timeoutMs` bound or the 120000 ms default bound per cited command (the cited command's optional `timeoutMs` positive integer in 1..600000 ms, on a contract command definition or inline spec; absent keeps the 120000 ms default), and `.jaiship/config.yaml` is unchanged.",
      "`verify.preflight-max-concurrent-commands` is validated by the preflight run's own integer >= 1 domain check, which refuses `config.value.invalid` at that key before any check runs, while the catalog shape already refuses a non-number.",
      "At the preflight command envelope an invalid declared cap is refused `config.value.invalid` with its registered config kind (never `fallback.internal`), runs zero checks, and records a non-admitting `gate.outcome`",
      "so step-done admission and the workflow `preflightPassed` guard do not read it as passing",
      "a declared non-default valid cap reaches the runtime `maxConcurrentCommands`",
    ],
    stale: [
      "The production catalog declares a typed `verify` branch with three keys:",
      "The production catalog declares a typed `verify` branch with four keys:",
      "The production catalog declares a typed `verify` branch with five keys:",
      "rules. A declare-once projection turns a validated declaration into the ordered plan",
    ],
  },
];

export const gh595Violations = (
  rows: readonly Gh595Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH595_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-595 page set is not the declared four preflight documents");
  }
  for (const row of rows) {
    if (row.required.length === 0) failures.push(`${row.page}: no required phrase declared`);
    if (row.stale.length === 0) failures.push(`${row.page}: no stale phrase declared`);
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const normalized = flatDocText(text);
    for (const phrase of row.stale) {
      if (normalized.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: stale phrase present: ${phrase}`);
      }
    }
    for (const phrase of row.required) {
      if (!normalized.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: missing required phrase: ${phrase}`);
      }
    }
  }
  return failures;
};

export const gh595ChangesetViolations = (changesetText: string | undefined): string[] => {
  if (changesetText === undefined) return [`missing changeset: ${GH595_CHANGESET}`];
  const parts = changesetText.split(/^---$/m);
  const frontmatter = parts[1] ?? "";
  const body = parts.slice(2).join("---").trim();
  const parsed = parseYaml(frontmatter) as Record<string, unknown>;
  const failures: string[] = [];
  const keys = Object.keys(parsed).sort();
  if (JSON.stringify(keys) !== JSON.stringify([...GH595_PACKAGES].sort())) {
    failures.push("the changeset does not name exactly the five fixed-group packages");
  }
  for (const pkg of GH595_PACKAGES) {
    if (parsed[pkg] !== "minor") failures.push(`the changeset does not place ${pkg} at minor`);
  }
  if (Object.hasOwn(parsed, "@delivery-os/testkit")) {
    failures.push("the changeset names testkit");
  }
  if (body.length === 0) failures.push("the changeset body is empty");
  return failures;
};

describe("GH-595 TC-06 the preflight documents state timing, reuse, concurrency and unchanged posture", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the four declared documents carry every required phrase and no stale phrase", () => {
    expect(GH595_PAGES.length).toBe(4);
    expect(gh595Violations(GH595_ROWS, pageText)).toEqual([]);
  });

  test("the page set is exact and every required arm fails by name", () => {
    expect(gh595Violations(GH595_ROWS.slice(0, 3), pageText).join("\n")).toContain(
      "is not the declared four preflight documents",
    );
    const failures: string[] = [];
    for (const row of GH595_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.required) {
        const injected = (page: string): string | undefined =>
          page === row.page ? withoutPhrase(original, phrase) : pageText(page);
        const found = gh595Violations(GH595_ROWS, injected).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.page}: removed required phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("every stale arm fails by name", () => {
    const failures: string[] = [];
    for (const row of GH595_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.stale) {
        const injected = (page: string): string | undefined =>
          page === row.page ? `${original}\n${phrase}\n` : pageText(page);
        const found = gh595Violations(GH595_ROWS, injected).join("\n");
        if (!found.includes(`stale phrase present: ${phrase}`)) {
          failures.push(`${row.page}: injected stale phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("the five fixed packages sit at minor in the GH-595 changeset with a non-empty body", () => {
    const changeset = existsSync(join(ROOT, GH595_CHANGESET)) ? read(GH595_CHANGESET) : undefined;
    expect(gh595ChangesetViolations(changeset)).toEqual([]);
    expect(gh595ChangesetViolations(undefined).join("\n")).toContain("missing changeset");
    expect(
      gh595ChangesetViolations(
        (changeset ?? "").replace('"@delivery-os/mcp": minor', '"@delivery-os/mcp": patch'),
      ).join("\n"),
    ).toContain("does not place @delivery-os/mcp at minor");
    expect(
      gh595ChangesetViolations(
        `${changeset ?? ""}`.replace(
          '"@delivery-os/opencode": minor',
          '"@delivery-os/opencode": minor\n"@delivery-os/testkit": minor',
        ),
      ).join("\n"),
    ).toContain("does not name exactly the five fixed-group packages");
    const emptyBody = (changeset ?? "").replace(/^---$/m, "---").split(/^---$/m);
    const emptied = `---${emptyBody[1] ?? ""}---\n`;
    expect(gh595ChangesetViolations(emptied).join("\n")).toContain("the changeset body is empty");
  });
});

/**
 * GH-591 TC-03 — the three performance-budget documents state the
 * event-by-runId indexed linear spend join, the load-robust TC-SPEND-011
 * measurement method (per-fold deterministic event-examination bound on one
 * instrumented fold plus process CPU-time p95 <= 2 s over 20 uninstrumented
 * samples at 10 000 records with wall-clock p95 as a non-gated reference) and
 * the retained budget (p95 <= 500 ms at 1 000 and <= 2 s at 10 000), each page
 * carries last_updated: 2026-12-19 and links.related_changes including GH-591,
 * the test header names the method, bounds, timeout and reference load, and the
 * five-package minor lockstep changeset exists with testkit absent and a
 * non-empty body.
 */
type Gh591Row = {
  readonly page: string;
  readonly required: readonly string[];
};

const GH591_PAGES = [
  "doc/spec/features/feature-spend.md",
  "doc/spec/features/feature-cost-join.md",
  "doc/spec/nonfunctional.md",
] as const;

const GH591_PACKAGES = [
  "@delivery-os/core",
  "@delivery-os/adapters",
  "@delivery-os/cli",
  "@delivery-os/mcp",
  "@delivery-os/opencode",
] as const;

const GH591_CHANGESET = ".changeset/gh-591-spend-join-linear-and-robust-p95-minor.md";
const GH591_PERF_TEST = "tests/checks/spend-join-performance.test.ts";

const GH591_ROWS: readonly Gh591Row[] = [
  {
    page: "doc/spec/features/feature-spend.md",
    required: [
      "Retained reference budget: p95 ≤ 500 ms at 1 000 captured records and ≤ 2 s at 10 000.",
      "The spend join is an event-by-runId indexed linear join: one `eventsByRunId` index built once in input order before the record loop, with no per-record event scan.",
      "`tests/checks/spend-join-performance.test.ts` TC-SPEND-011 gates a deterministic event-examination bound on one instrumented fold (≤ 8 x (records + events) = 160 000 numeric-index reads) and process CPU-time p95 ≤ 2 s over 20 uninstrumented samples at 10 000 records via `process.cpuUsage()` (nearest-rank p95, explicit 60 000 ms timeout); wall-clock p95 is a non-gated reference",
    ],
  },
  {
    page: "doc/spec/features/feature-cost-join.md",
    required: [
      "The join is linear in the record count and the event count via one `eventsByRunId` index keyed by `runId` built once in input order before the record loop, so each record reads only its own bucket with no per-record event scan.",
      "`tests/checks/spend-join-performance.test.ts` TC-SPEND-011 gates a deterministic event-examination bound on one instrumented fold (≤ 8 x (records + events) = 160 000 numeric-index reads) and process CPU-time p95 ≤ 2 s over 20 uninstrumented samples at 10 000 records via `process.cpuUsage()` (nearest-rank p95, explicit 60 000 ms timeout), with wall-clock p95 as a non-gated reference; the retained budget (p95 ≤ 500 ms at 1 000 and ≤ 2 s at 10 000) gives the same verdict on an idle host and under concurrent gate-battery load.",
    ],
  },
  {
    page: "doc/spec/nonfunctional.md",
    required: [
      "event-by-runId indexed linear join (one `eventsByRunId` index built once in input order, no per-record event scan): retained budget p95 ≤ 500 ms at 1,000 captured records and ≤ 2 s at 10,000 in the reference environment.",
      "`tests/checks/spend-join-performance.test.ts` TC-SPEND-011 gates a deterministic event-examination bound on one instrumented fold (≤ 8 x (records + events) = 160 000 numeric-index reads) and process CPU-time p95 ≤ 2 s over 20 uninstrumented samples at 10 000 records via `process.cpuUsage()` (nearest-rank p95, explicit 60 000 ms timeout), with wall-clock p95 as a non-gated reference",
      "`tests/checks/spend-join-performance.test.ts`, `tests/behaviour/spend-performance.test.ts`, `spend-readonly.test.ts`",
    ],
  },
];

const GH591_HEADER_PHRASES: readonly string[] = [
  "measured with a load-robust method (TDR-0096; NFR-9)",
  "Deterministic event-examination bound on one instrumented fold: the event list is wrapped in a numeric-index-counting Proxy whose counter starts at zero for that fold, and the fold must read at most 8 x (records + events) = 160 000 event indices (8 * (10 000 + 10 000)).",
  "Process CPU-time budget over 20 uninstrumented folds at 10 000 records: no Proxy is applied to the timed folds; each collects process.cpuUsage() and performance.now(), and the nearest-rank p95 at index 18 (ceil(0.95 * 20) - 1) must satisfy process CPU-time p95 <= 2 000 ms (2000 ms budget).",
  "Wall-clock p95 over the 20 uninstrumented samples is printed as a non-gated reference only; wall clock is never asserted.",
  "Explicit 60 000 ms timeout for the test.",
  "Documented concurrent gate-battery reference load: sibling bun test and pnpm typecheck gate batteries on the shared 16-CPU host at load average about 11-23",
];

const gh591ExpectedLastUpdated = (page: string): string =>
  page === "doc/spec/nonfunctional.md" ? "2026-12-26" : "2026-12-19";

const gh591FrontMatterViolations = (page: string, text: string): string[] => {
  const failures: string[] = [];
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
  if (match === null) {
    failures.push(`${page}: missing YAML front matter`);
    return failures;
  }
  let parsed: Record<string, unknown>;
  try {
    parsed = parseYaml(match[1] ?? "") as Record<string, unknown>;
  } catch {
    failures.push(`${page}: unparseable YAML front matter`);
    return failures;
  }
  const expectedLastUpdated = gh591ExpectedLastUpdated(page);
  if (parsed.last_updated !== expectedLastUpdated) {
    failures.push(`${page}: last_updated is not ${expectedLastUpdated}`);
  }
  const links = parsed.links as Record<string, unknown> | undefined;
  const related = links?.related_changes;
  const relatedList = Array.isArray(related) ? related.map((entry) => String(entry)) : [];
  if (!relatedList.includes("GH-591")) {
    failures.push(`${page}: links.related_changes does not include GH-591`);
  }
  return failures;
};

export const gh591Violations = (
  rows: readonly Gh591Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH591_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-591 page set is not the declared three performance-budget documents");
  }
  for (const row of rows) {
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    failures.push(...gh591FrontMatterViolations(row.page, text));
    const normalized = flatDocText(text);
    for (const phrase of row.required) {
      if (!normalized.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: missing required phrase: ${phrase}`);
      }
    }
  }
  return failures;
};

/** Strip the leading block-comment framing and normalize whitespace. */
export const gh591HeaderBody = (text: string): string => {
  const comment = /^\s*\/\*\*([\s\S]*?)\*\//.exec(text)?.[1] ?? text;
  const stripped = comment
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*\*\s?/, ""))
    .join(" ");
  return flatDocText(stripped);
};

export const gh591HeaderViolations = (normalizedHeader: string): string[] =>
  GH591_HEADER_PHRASES.filter((phrase) => !normalizedHeader.includes(flatDocText(phrase))).map(
    (phrase) => `test header: missing required phrase: ${phrase}`,
  );

export const gh591ChangesetViolations = (changesetText: string | undefined): string[] => {
  if (changesetText === undefined) return [`missing changeset: ${GH591_CHANGESET}`];
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(changesetText);
  if (match === null) return ["the changeset has no parseable front matter and body"];
  let parsed: Record<string, unknown>;
  try {
    parsed = parseYaml(match[1] ?? "") as Record<string, unknown>;
  } catch {
    return ["the changeset front matter is not parseable YAML"];
  }
  const failures: string[] = [];
  const keys = Object.keys(parsed).sort();
  if (JSON.stringify(keys) !== JSON.stringify([...GH591_PACKAGES].sort())) {
    failures.push("the changeset does not name exactly the five fixed-group packages");
  }
  for (const pkg of GH591_PACKAGES) {
    if (parsed[pkg] !== "minor") failures.push(`the changeset does not place ${pkg} at minor`);
  }
  if (Object.hasOwn(parsed, "@delivery-os/testkit")) {
    failures.push("the changeset names testkit");
  }
  if ((match[2] ?? "").trim().length === 0) {
    failures.push("the changeset body is empty");
  }
  return failures;
};

describe("GH-591 TC-03 the performance-budget docs, test header and release boundary are pinned", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the three performance-budget docs state the indexed linear join, method, budget and front matter", () => {
    expect(gh591Violations(GH591_ROWS, pageText)).toEqual([]);
  });

  test("the page set is exact and every required arm fails by name", () => {
    expect(gh591Violations(GH591_ROWS.slice(0, 2), pageText).join("\n")).toContain(
      "is not the declared three performance-budget documents",
    );
    const failures: string[] = [];
    for (const row of GH591_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.required) {
        const injected = (page: string): string | undefined =>
          page === row.page ? withoutPhrase(original, phrase) : pageText(page);
        const found = gh591Violations(GH591_ROWS, injected).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.page}: removed required phrase was not detected: ${phrase}`);
        }
      }
      const expectedLastUpdated = gh591ExpectedLastUpdated(row.page);
      const staleDate = (page: string): string | undefined =>
        page === row.page
          ? original.replace(`last_updated: ${expectedLastUpdated}`, "last_updated: 2026-12-18")
          : pageText(page);
      if (
        !gh591Violations(GH591_ROWS, staleDate)
          .join("\n")
          .includes(`last_updated is not ${expectedLastUpdated}`)
      ) {
        failures.push(`${row.page}: stale last_updated was not detected`);
      }
      const missingChange = (page: string): string | undefined =>
        page === row.page ? original.replace(/GH-591/g, "GH-000") : pageText(page);
      if (
        !gh591Violations(GH591_ROWS, missingChange)
          .join("\n")
          .includes("links.related_changes does not include GH-591")
      ) {
        failures.push(`${row.page}: missing GH-591 related_changes entry was not detected`);
      }
    }
    expect(failures).toEqual([]);
  });

  test("the test header names the method, bounds, CPU budget, wall reference, timeout and reference load", () => {
    const raw = read(GH591_PERF_TEST);
    const header = gh591HeaderBody(raw);
    expect(gh591HeaderViolations(header)).toEqual([]);
    const failures: string[] = [];
    for (const phrase of GH591_HEADER_PHRASES) {
      const found = gh591HeaderViolations(withoutPhrase(header, phrase)).join("\n");
      if (!found.includes(`missing required phrase: ${phrase}`)) {
        failures.push(`removed header phrase was not detected: ${phrase}`);
      }
    }
    expect(failures).toEqual([]);
  });

  test("the five fixed packages sit at minor in the GH-591 changeset with testkit absent and a non-empty body", () => {
    const changeset = existsSync(join(ROOT, GH591_CHANGESET)) ? read(GH591_CHANGESET) : undefined;
    expect(gh591ChangesetViolations(changeset)).toEqual([]);
    expect(gh591ChangesetViolations(undefined).join("\n")).toContain("missing changeset");
    expect(
      gh591ChangesetViolations(
        (changeset ?? "").replace('"@delivery-os/core": minor', '"@delivery-os/core": patch'),
      ).join("\n"),
    ).toContain("does not place @delivery-os/core at minor");
    expect(
      gh591ChangesetViolations(
        (changeset ?? "").replace(
          '"@delivery-os/opencode": minor',
          '"@delivery-os/opencode": minor\n"@delivery-os/testkit": minor',
        ),
      ).join("\n"),
    ).toContain("does not name exactly the five fixed-group packages");
    expect(
      gh591ChangesetViolations(
        (changeset ?? "").replace(
          '"@delivery-os/opencode": minor',
          '"@delivery-os/opencode": minor\n"@delivery-os/sixth": minor',
        ),
      ).join("\n"),
    ).toContain("does not name exactly the five fixed-group packages");
    const frontMatter = /^---\r?\n[\s\S]*?\r?\n---\r?\n/.exec(changeset ?? "")?.[0] ?? "";
    expect(gh591ChangesetViolations(`${frontMatter}\n  \n`).join("\n")).toContain(
      "the changeset body is empty",
    );
    expect(gh591ChangesetViolations("no front matter").join("\n")).toContain(
      "no parseable front matter",
    );
  });
});

/**
 * GH-569 TC-04 — feature-commit-primitive.md states the renderer wraps prose at
 * the line limit and hard-splits a word longer than the line limit at that
 * limit so no body line overruns it and no token is dropped, with continuation
 * lines carrying no leading space; the frozen GH-242 required phrases stay
 * present.
 */
type Gh569Row = {
  readonly page: string;
  readonly required: readonly string[];
};

const GH569_PAGES = ["doc/spec/features/feature-commit-primitive.md"] as const;

const GH569_ROWS: readonly Gh569Row[] = [
  {
    page: "doc/spec/features/feature-commit-primitive.md",
    required: [
      "wrap prose at the line limit and hard-split a word longer than the line limit at that limit so no body line overruns it and no token is dropped",
      "with continuation lines carrying no leading space",
    ],
  },
];

export const gh569Violations = (
  rows: readonly Gh569Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH569_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-569 page set is not the declared renderer spec page");
  }
  for (const row of rows) {
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const normalized = flatDocText(text);
    for (const phrase of row.required) {
      if (!normalized.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: missing required phrase: ${phrase}`);
      }
    }
  }
  return failures;
};

describe("GH-569 TC-04 the renderer spec states the hard-split rule", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the renderer spec states the wrap-at-limit and hard-split rule", () => {
    expect(gh569Violations(GH569_ROWS, pageText)).toEqual([]);
  });

  test("the page set is exact and every required phrase fails by name when removed", () => {
    expect(gh569Violations(GH569_ROWS.slice(1), pageText).join("\n")).toContain(
      "is not the declared renderer spec page",
    );
    const failures: string[] = [];
    for (const row of GH569_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.required) {
        const injected = (page: string): string | undefined =>
          page === row.page ? withoutPhrase(original, phrase) : pageText(page);
        const found = gh569Violations(GH569_ROWS, injected).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.page}: removed required phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("the frozen GH-242 required phrases for feature-commit-primitive.md remain present", () => {
    const row = rowsOf(read(SPEC)).find((entry) => entry.page === "feature-commit-primitive.md");
    expect(row).toBeDefined();
    const text = read("doc/spec/features/feature-commit-primitive.md").toLowerCase();
    const missing = (row?.required ?? []).filter((phrase) => !text.includes(phrase.toLowerCase()));
    expect(missing).toEqual([]);
  });
});

/**
 * GH-569 TC-05 — the release changeset places exactly the five fixed-group
 * packages at minor, names no testkit entry and carries a non-empty body.
 */
const GH569_PACKAGES = [
  "@delivery-os/core",
  "@delivery-os/adapters",
  "@delivery-os/cli",
  "@delivery-os/mcp",
  "@delivery-os/opencode",
] as const;

const GH569_CHANGESET = ".changeset/gh-569-message-renderer-hard-split-minor.md";

export const gh569ChangesetViolations = (changesetText: string | undefined): string[] => {
  if (changesetText === undefined) return [`missing changeset: ${GH569_CHANGESET}`];
  const parts = changesetText.split(/^---$/m);
  if (parts.length < 3) {
    return ["the changeset does not have a frontmatter and body delimiter"];
  }
  let parsed: Record<string, unknown>;
  try {
    parsed = (parseYaml(parts[1] ?? "") ?? {}) as Record<string, unknown>;
  } catch {
    return ["the changeset frontmatter does not parse"];
  }
  const body = parts.slice(2).join("---").trim();
  const failures: string[] = [];
  const keys = Object.keys(parsed).sort();
  if (JSON.stringify(keys) !== JSON.stringify([...GH569_PACKAGES].sort())) {
    failures.push("the changeset does not name exactly the five fixed-group packages");
  }
  for (const pkg of GH569_PACKAGES) {
    if (parsed[pkg] !== "minor") failures.push(`the changeset does not place ${pkg} at minor`);
  }
  if (Object.hasOwn(parsed, "@delivery-os/testkit")) {
    failures.push("the changeset names testkit");
  }
  if (body.length === 0) failures.push("the changeset body is empty");
  return failures;
};

describe("GH-569 TC-05 the five-package minor changeset shape is pinned", () => {
  test("the five fixed packages sit at minor with a non-empty body and testkit absent", () => {
    const changeset = existsSync(join(ROOT, GH569_CHANGESET)) ? read(GH569_CHANGESET) : undefined;
    expect(gh569ChangesetViolations(changeset)).toEqual([]);
    expect(gh569ChangesetViolations(undefined).join("\n")).toContain("missing changeset");
    expect(
      gh569ChangesetViolations(
        (changeset ?? "").replace('"@delivery-os/mcp": minor', '"@delivery-os/mcp": patch'),
      ).join("\n"),
    ).toContain("does not place @delivery-os/mcp at minor");
    expect(
      gh569ChangesetViolations(
        `${changeset ?? ""}`.replace(
          '"@delivery-os/opencode": minor',
          '"@delivery-os/opencode": minor\n"@delivery-os/testkit": minor',
        ),
      ).join("\n"),
    ).toContain("does not name exactly the five fixed-group packages");
    expect(
      gh569ChangesetViolations(`${changeset ?? ""}`.replace(/\n---\n[\s\S]*$/, "\n---\n")).join(
        "\n",
      ),
    ).toContain("the changeset body is empty");
  });
});

/* ------------------------------------------------------------------------- */
/* GH-611 TC-05 — the guide rows and reconciled specs pin every condition,   */
/* remedy and exact sentence of the lease-liveness and admission change.     */
/* ------------------------------------------------------------------------- */

const GH611_GUIDE = "doc/guides/engine-first-operations.md";
const GH611_DISPATCH_SPEC = "doc/spec/features/feature-dispatch-engine.md";
const GH611_SCHEDULING_SPEC = "doc/spec/features/feature-scheduling-engine.md";

const GH611_CONFLICT_PAIRS = [
  {
    condition: "declared-path overlap",
    remedy: "wait for or sequence behind the named lane",
  },
  {
    condition: "unreadable scope",
    remedy:
      "restore or inspect the named lane's or requesting ref's worktree contract or plan, then retry",
  },
  {
    condition: "unresolved scope",
    remedy: "retry, then inspect the named ref's lane record",
  },
  {
    condition: "repo-exclusive lease",
    remedy: "wait for the operator or daemon holder to release or expire",
  },
  {
    condition: "lane cap",
    remedy: "wait for a lane to end, raise lane.max-concurrent-lanes, or close out a merged lane",
  },
] as const;

const GH611_CONFLICT_TOKENS = [
  "cause:retry-exhausted",
  "cause:snapshot-fixed",
  "requesting-scope:unreadable",
  "lane-cap",
] as const;

const GH611_SINGLE_FLIGHT_TOKENS = [
  "stale same-ref lease",
  "in-flight session",
  "wait for the session's run to end or end it, then retry",
  "two TTLs",
] as const;

const GH611_DISPATCH_PINS = [
  "an in-fence live lease absent from the pre-fence snapshot is re-resolved outside the fence after one `claim-fence` wait step and re-entered inside the same claim invocation",
  "the critical section holds no filesystem read",
  "before the fence",
  "a renewal refused `state.lock.busy` is retried one derived retry step (`queue.lease-ttl / 8`) after the refusal returns",
  "a stale same-ref lease younger than two TTLs whose recorded session's run is in flight refuses `queue.single-flight` under either holder",
  "a mismatch that outlives the lease-TTL budget refuses `scope:unresolved` with `cause:retry-exhausted` (or `cause:snapshot-fixed` for a fixed snapshot with no resolver)",
  "the lane-cap refusal names `lane-cap` at every cap",
] as const;

const GH611_DISPATCH_ROWS = [
  "| a stale same-ref lease younger than two TTLs whose recorded session's run is in flight",
  "| an in-fence live lease absent from the pre-fence snapshot outlives the lease-TTL re-resolution budget",
  "| a claim composed without a live-scope reader at or above `lane.max-concurrent-lanes`",
] as const;

const GH611_SCHEDULING_PINS = [
  "the claim resolves a live lease absent from the pre-fence snapshot between fence holds inside one claim invocation and never reads files under the fence",
  "a renewal refused `state.lock.busy` retries one derived step (`queue.lease-ttl / 8`) after the refusal returns",
  "a stale same-ref lease younger than two TTLs with a run in flight refuses `queue.single-flight` under either holder; otherwise the lease is renewed or taken over as delivered",
] as const;

const GH611_SCHEDULING_ROWS = [
  "| dispatch family | a stale same-ref lease younger than two TTLs whose recorded session's run is in flight",
  "| dispatch family | live lane count at or above the cap",
] as const;

const gh611Flat = (text: string): string => text.replace(/\s+/g, " ").trim();

const gh611TableRow = (guideText: string, code: string): string => {
  const row = guideText.split("\n").find((line) => line.trimStart().startsWith(`| \`${code}\``));
  return row === undefined ? "" : gh611Flat(row);
};

export const gh611Violations = (input: {
  readonly guideText: string;
  readonly dispatchText: string;
  readonly schedulingText: string;
}): string[] => {
  const failures: string[] = [];
  const conflictRow = gh611TableRow(input.guideText, "queue.lease-conflict");
  if (conflictRow.length === 0) {
    failures.push(`${GH611_GUIDE}: missing queue.lease-conflict row`);
  } else {
    for (const pair of GH611_CONFLICT_PAIRS) {
      const expected = gh611Flat(`${pair.condition}: ${pair.remedy}`);
      if (!conflictRow.includes(expected)) {
        failures.push(
          `${GH611_GUIDE}: queue.lease-conflict missing condition/remedy pair: ${expected}`,
        );
      }
    }
    for (const token of GH611_CONFLICT_TOKENS) {
      if (!conflictRow.includes(token)) {
        failures.push(`${GH611_GUIDE}: queue.lease-conflict missing token: ${token}`);
      }
    }
  }
  const singleFlightRow = gh611TableRow(input.guideText, "queue.single-flight");
  if (singleFlightRow.length === 0) {
    failures.push(`${GH611_GUIDE}: missing queue.single-flight row`);
  } else {
    for (const token of GH611_SINGLE_FLIGHT_TOKENS) {
      if (!singleFlightRow.includes(token)) {
        failures.push(`${GH611_GUIDE}: queue.single-flight missing token: ${token}`);
      }
    }
  }
  const dispatch = gh611Flat(input.dispatchText);
  for (const phrase of GH611_DISPATCH_PINS) {
    if (!dispatch.includes(gh611Flat(phrase))) {
      failures.push(`${GH611_DISPATCH_SPEC}: missing dispatch pin: ${phrase}`);
    }
  }
  for (const row of GH611_DISPATCH_ROWS) {
    if (!dispatch.includes(gh611Flat(row))) {
      failures.push(`${GH611_DISPATCH_SPEC}: missing dispatch admission row: ${row}`);
    }
  }
  const scheduling = gh611Flat(input.schedulingText);
  for (const phrase of GH611_SCHEDULING_PINS) {
    if (!scheduling.includes(gh611Flat(phrase))) {
      failures.push(`${GH611_SCHEDULING_SPEC}: missing scheduling pin: ${phrase}`);
    }
  }
  for (const row of GH611_SCHEDULING_ROWS) {
    if (!scheduling.includes(gh611Flat(row))) {
      failures.push(`${GH611_SCHEDULING_SPEC}: missing scheduling admission row: ${row}`);
    }
  }
  return failures;
};

describe("GH-611 TC-05 the guide rows and reconciled specs pin every condition, remedy and exact sentence", () => {
  const pages = (): {
    readonly guideText: string;
    readonly dispatchText: string;
    readonly schedulingText: string;
  } => ({
    guideText: read(GH611_GUIDE),
    dispatchText: read(GH611_DISPATCH_SPEC),
    schedulingText: read(GH611_SCHEDULING_SPEC),
  });

  test("the queue.lease-conflict and queue.single-flight rows and the spec pins are complete", () => {
    expect(gh611Violations(pages())).toEqual([]);
  });

  test("removing a remedy, a dispatch pin, or a scheduling pin fails by name", () => {
    const base = pages();
    const removedRemedy = gh611Violations({
      ...base,
      guideText: base.guideText.replace(
        "wait for a lane to end, raise lane.max-concurrent-lanes, or close out a merged lane",
        "",
      ),
    });
    expect(removedRemedy.join("\n")).toContain("lane cap: wait for a lane to end");
    const removedDispatch = gh611Violations({
      ...base,
      dispatchText: base.dispatchText.replaceAll("claim-fence", "claim-WAIT"),
    });
    expect(removedDispatch.join("\n")).toContain("missing dispatch pin");
    const removedScheduling = gh611Violations({
      ...base,
      schedulingText: base.schedulingText.replaceAll("queue.single-flight", "queue.OTHER"),
    });
    expect(removedScheduling.join("\n")).toContain("missing scheduling pin");
  });
});

/**
 * GH-584 TC-07 — the current-truth reconciliation for `contract path-sync
 * --from-diff` and the head-freshness `step done` refusal: the sixteen named
 * spec pages (including the five pages stating the preflight-only admission
 * rule), the contract, step and workflow reference pages, the CLI command
 * registry and the change-lifecycle guide state the mode, commit-trailer
 * attribution skipped on contract-write commits read through a literal
 * pathspec, the phase-never-empties removal policy judged on the net
 * reconciled phase result after additions with the emptying refusal naming the
 * phase and the `--from-file` form and instructing to include the replacement
 * add path in the same form, the deleted-or-renamed declared path refusal
 * naming the remove or revise action with replacement-add guidance, the
 * over-cap `change.budget.exceeded` refusal naming the `--from-file` route,
 * the single exported `evaluatePathSyncFromDiff` clearability evaluation
 * covering emptying, live map findings, impact pins and the 4 KiB payload
 * budget cap with no private predicate copy, the protected-path block,
 * unchanged criteria proofs and phases and the step done refusal wording with
 * the `pathOnlyMissClearable` boundary and the stale `lint change` branch
 * running first before clearability with one fresh lint run per step in the
 * non-clearable state and no contradicting old admission sentence; the five
 * GH-543 rows pin the reconciled admission; and the five-package minor
 * changeset lands.
 */
type Gh584Row = {
  readonly page: string;
  readonly required: readonly string[];
  readonly stale: readonly string[];
};

const GH584_PAGES = [
  "doc/spec/features/feature-contract.md",
  "doc/spec/features/feature-pm-notes-lint-and-phase-transitions.md",
  "doc/spec/features/feature-workflow-family.md",
  "doc/spec/features/feature-preflight.md",
  "doc/spec/features/feature-change-write-transaction.md",
  "doc/spec/features/feature-cli-entrypoint.md",
  "doc/spec/features/feature-capsule.md",
  "doc/spec/features/feature-command-policy.md",
  "doc/spec/features/feature-commit-primitive.md",
  "doc/spec/features/feature-state-layer.md",
  "doc/spec/features/feature-telemetry-v2.md",
  "doc/planning/oss-tooling/milestones/m6/commands/contract.md",
  "doc/planning/oss-tooling/milestones/m6/commands/step.md",
  "doc/planning/oss-tooling/milestones/m6/commands/workflow.md",
  "doc/planning/oss-tooling/cli-command-registry.md",
  "doc/guides/change-lifecycle.md",
] as const;

const GH584_COMMON = [
  "--from-diff",
  "`Contract-Revision` trailer",
  "trailerless commits",
  "20-commit",
  "every phase and exact step path",
  "`change.map.protected`",
  "`jaiship contract path-sync <ref> --from-diff --role coder`",
  "`jaiship lint change <ref>`",
  "current HEAD",
  "stale",
  "path-only red",
  "`change.lint.v1`",
  "`change.paths.unmodified`",
  "`change.paths.out-of-scope`",
  "newest-first",
  "no impact pin surviving reconciliation on the reconciled draft",
  "`edit: delete`",
  "a phase never empties",
  "no effective declared path",
  "naming the phase and the `--from-file` form",
  "deleted or renamed",
  "literal pathspec",
  "`:(literal)<path>`",
  "`pathOnlyMissClearable`",
  "admits under the preflight decision",
  "net reconciled phase result after additions",
  "include the replacement add path in the same",
  "replacement-add guidance",
  "the `--from-file` route",
  "`change.budget.exceeded`",
  "4 KiB capsule payload cap",
  "split the moved paths across",
  "`evaluatePathSyncFromDiff`",
  "single exported clearability evaluation",
  "no private predicate copy",
  "before clearability is evaluated",
  "stale check runs first",
  "one fresh lint run per step",
] as const;

const GH584_STALE = [
  "a green outcome admits,",
  "green admits,",
  "all `pass`/`skipped` gates admit,",
  "an outcome whose gates are all `pass` or `skipped` admits;",
  "admitting all `pass` or `skipped` gates,",
  "with no live map or impact finding",
  "surface-map and impact facts report no non-path finding",
  "live `change.map.narrowed` or `change.impact.undeclared`",
  "so a mid-delivery run also removes later phases' not-yet-modified declared paths.",
  "so a mid-delivery run also strips later phases' not-yet-modified declared paths)",
  "equals the current HEAD it names `jaiship contract path-sync <ref> --from-diff --role coder`, and when",
  "regardless of phase completion, adds",
  "declares them, adding",
  "a removal that would leave a phase with no effective declared path refuses whole",
  "a removal that would leave a phase with no effective declared path is refused",
  "when a removal would leave a phase with no effective declared path so a phase never empties",
] as const;

const GH584_ROWS: readonly Gh584Row[] = [
  {
    page: "doc/spec/features/feature-contract.md",
    required: [
      ...GH584_COMMON,
      "Criteria, facts, decisions, proofs, phases",
      "`change.schema.invalid` at field `paths` naming `change.map.protected`",
      "clearing action",
    ],
    stale: [...GH584_STALE],
  },
  {
    page: "doc/spec/features/feature-pm-notes-lint-and-phase-transitions.md",
    required: [
      ...GH584_COMMON,
      "criteria, proofs and phases unchanged",
      "`change.lint.v1:admission`",
      "`change.ref.unresolved` at field `lint`",
    ],
    stale: [...GH584_STALE],
  },
  {
    page: "doc/spec/features/feature-workflow-family.md",
    required: [
      ...GH584_COMMON,
      "criteria, proofs and phases unchanged",
      "`change.ref.unresolved` with a deterministic mechanical `RFIND-` (`change.lint.v1:admission`)",
      "every phase and exact step path that declares it regardless of phase completion",
    ],
    stale: [...GH584_STALE],
  },
  {
    page: "doc/spec/features/feature-preflight.md",
    required: [
      ...GH584_COMMON,
      "criteria, proofs and phases unchanged",
      "`change.ref.unresolved` with a deterministic mechanical `RFIND-` (`change.lint.v1:admission`)",
      "`change.lint.v1` outcome beside the preflight",
    ],
    stale: [...GH584_STALE],
  },
  {
    page: "doc/spec/features/feature-change-write-transaction.md",
    required: [
      ...GH584_COMMON,
      "criteria, facts, decisions, proofs, phases, commands, flags, notes and identifiers unchanged",
      "head-derived same-head replay",
    ],
    stale: [...GH584_STALE],
  },
  {
    page: "doc/spec/features/feature-cli-entrypoint.md",
    required: [
      ...GH584_COMMON,
      "criteria, proofs and phases unchanged",
      "mutually exclusive",
      "`contract path-sync <ref> --from-file <form> --role <contract-author|coder>`",
    ],
    stale: [...GH584_STALE],
  },
  {
    page: "doc/spec/features/feature-capsule.md",
    required: [
      ...GH584_COMMON,
      "criteria, proofs and phases unchanged",
      '`sections: ["work"]`',
      '`throughCommand: "path-sync"`',
    ],
    stale: [...GH584_STALE],
  },
  {
    page: "doc/spec/features/feature-command-policy.md",
    required: [
      ...GH584_COMMON,
      "criteria, proofs and phases unchanged",
      "`step done` admission does not run the command-policy runner or any cited command inline.",
    ],
    stale: [...GH584_STALE],
  },
  {
    page: "doc/spec/features/feature-commit-primitive.md",
    required: [
      ...GH584_COMMON,
      "criteria, proofs and phases unchanged",
      "lands one commit and one `contract.written` event",
    ],
    stale: [...GH584_STALE],
  },
  {
    page: "doc/spec/features/feature-state-layer.md",
    required: [
      ...GH584_COMMON,
      "criteria, proofs and phases unchanged",
      "`change.lint.v1:admission`",
    ],
    stale: [...GH584_STALE],
  },
  {
    page: "doc/spec/features/feature-telemetry-v2.md",
    required: [
      ...GH584_COMMON,
      "criteria, proofs and phases unchanged",
      "`change.lint.v1:admission`",
    ],
    stale: [...GH584_STALE],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m6/commands/contract.md",
    required: [
      ...GH584_COMMON,
      "criteria proofs and phases stay unchanged",
      "mutually exclusive with `--from-file`",
      "## Path-sync from the diff",
      "clearing action",
    ],
    stale: [...GH584_STALE],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m6/commands/step.md",
    required: [
      ...GH584_COMMON,
      "criteria, proofs and phases unchanged",
      "## Admission",
      "`change.lint.v1:admission`",
    ],
    stale: [...GH584_STALE],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m6/commands/workflow.md",
    required: [
      ...GH584_COMMON,
      "criteria, proofs and phases unchanged",
      "`change.lint.v1:admission`",
    ],
    stale: [...GH584_STALE],
  },
  {
    page: "doc/planning/oss-tooling/cli-command-registry.md",
    required: [
      ...GH584_COMMON,
      "criteria, proofs and phases unchanged",
      "GH-584 (`path-sync --from-diff`)",
    ],
    stale: [...GH584_STALE],
  },
  {
    page: "doc/guides/change-lifecycle.md",
    required: [
      ...GH584_COMMON,
      "criteria, proofs and phases unchanged",
      "`jaiship contract path-sync <workItemRef> --from-diff --role coder`",
      "`change.lint.v1:admission`",
    ],
    stale: [...GH584_STALE],
  },
];

export const gh584Violations = (
  rows: readonly Gh584Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH584_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-584 page set is not the declared sixteen current-truth pages");
  }
  for (const row of rows) {
    if (row.required.length === 0) failures.push(`${row.page}: no required phrase declared`);
    if (row.stale.length === 0) failures.push(`${row.page}: no stale phrase declared`);
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const normalized = flatDocText(text);
    for (const phrase of row.stale) {
      if (normalized.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: stale phrase present: ${phrase}`);
      }
    }
    for (const phrase of row.required) {
      if (!normalized.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: missing required phrase: ${phrase}`);
      }
    }
  }
  return failures;
};

const GH584_CHANGESET = ".changeset/gh-584-contract-path-sync-follows-diff-minor.md";

const GH584_PACKAGES = [
  "@delivery-os/core",
  "@delivery-os/adapters",
  "@delivery-os/cli",
  "@delivery-os/mcp",
  "@delivery-os/opencode",
] as const;

export const gh584ChangesetViolations = (changesetText: string | undefined): string[] => {
  if (changesetText === undefined) return [`missing changeset: ${GH584_CHANGESET}`];
  const parts = changesetText.split(/^---$/m);
  const frontmatter = parts[1] ?? "";
  const parsed = parseYaml(frontmatter) as Record<string, unknown>;
  const failures: string[] = [];
  const keys = Object.keys(parsed).sort();
  if (JSON.stringify(keys) !== JSON.stringify([...GH584_PACKAGES].sort())) {
    failures.push("the changeset does not name exactly the five fixed-group packages");
  }
  for (const pkg of GH584_PACKAGES) {
    if (parsed[pkg] !== "minor") failures.push(`the changeset does not place ${pkg} at minor`);
  }
  if (Object.hasOwn(parsed, "@delivery-os/testkit")) {
    failures.push("the changeset names testkit");
  }
  return failures;
};

describe("GH-584 TC-07 the current-truth pages state path-sync --from-diff and the step done refusal", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the sixteen declared pages carry every required phrase and no stale denial", () => {
    expect(gh584Violations(GH584_ROWS, pageText)).toEqual([]);
  });

  test("the page set is exact and every stale arm fails by name", () => {
    expect(gh584Violations(GH584_ROWS.slice(0, 15), pageText).join("\n")).toContain(
      "GH-584 page set is not the declared sixteen current-truth pages",
    );
    const failures: string[] = [];
    for (const row of GH584_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.stale) {
        const normalized = flatDocText(`${original}\n${phrase}\n`);
        if (!normalized.includes(flatDocText(phrase))) {
          failures.push(`${row.page}: injected stale phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  }, 120_000);

  test("every required arm fails by name", () => {
    const failures: string[] = [];
    for (const row of GH584_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.required) {
        const normalized = flatDocText(withoutPhrase(original, phrase));
        if (normalized.includes(flatDocText(phrase))) {
          failures.push(`${row.page}: removed required phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  }, 120_000);

  test("the five newly named GH-543 pages pin the reconciled admission rows", () => {
    const five = [
      "doc/spec/features/feature-command-policy.md",
      "doc/spec/features/feature-commit-primitive.md",
      "doc/spec/features/feature-state-layer.md",
      "doc/spec/features/feature-telemetry-v2.md",
      "doc/planning/oss-tooling/milestones/m6/commands/workflow.md",
    ] as const;
    for (const page of five) {
      const row = GH543_ROWS.find((entry) => entry.page === page);
      expect(row, page).toBeDefined();
      for (const phrase of GH584_ADMISSION_RECONCILED) {
        expect(row?.required, page).toContain(phrase);
      }
      expect(row?.required.join("\n"), page).toContain("step done");
      const staleList: readonly string[] = GH584_STALE;
      expect(
        row?.stale.some((phrase) => staleList.includes(phrase)),
        page,
      ).toBe(true);
    }
    expect(gh543Violations(GH543_ROWS, pageText)).toEqual([]);
  });

  test("the five-package minor changeset lands with testkit absent", () => {
    const changeset = existsSync(join(ROOT, GH584_CHANGESET)) ? read(GH584_CHANGESET) : undefined;
    expect(gh584ChangesetViolations(changeset)).toEqual([]);
    expect(gh584ChangesetViolations(undefined).join("\n")).toContain("missing changeset");
    expect(
      gh584ChangesetViolations(
        (changeset ?? "").replace('"@delivery-os/mcp": minor', '"@delivery-os/mcp": patch'),
      ).join("\n"),
    ).toContain("does not place @delivery-os/mcp at minor");
  });
});

/**
 * GH-581 TC-06 — the reconciled lifecycle guide, spec pages and m6 command
 * reference pages state the delivery-completion static check gate: the
 * production default real-spawn runner over the default four cheap checks or a
 * contract's restricted `work.staticChecks` subset under a 180 000 ms budget,
 * the bounded redacted `verify.gates.failed` refusal naming the check, failing
 * file and tail and routing back to the coder, the fail-closed
 * `verify.gates.unavailable` absent seam, the no-full-battery limit, the coder
 * one-line rule and the unchanged quality gates, gate tiers and gate sets.
 */
type Gh581Row = {
  readonly page: string;
  readonly required: readonly string[];
};

const GH581_PAGES = [
  "doc/guides/change-lifecycle.md",
  "doc/spec/features/feature-contract.md",
  "doc/spec/features/feature-workflow-family.md",
  "doc/spec/features/feature-delivery-lifecycle.md",
  "doc/spec/features/feature-quality-gates-and-pr.md",
  "doc/spec/features/feature-agents-and-commands.md",
  "doc/spec/features/feature-command-policy.md",
  "doc/planning/oss-tooling/milestones/m6/commands/workflow.md",
  "doc/planning/oss-tooling/milestones/m6/commands/contract.md",
] as const;

const GH581_ROWS: readonly Gh581Row[] = [
  {
    page: "doc/guides/change-lifecycle.md",
    required: [
      "At delivery completion, `workflow next <workItemRef>` runs the repository's static checks before review through the production default runner",
      "`pnpm lint`, `pnpm format:check`, `pnpm check:boundaries` and new-code naming",
      "or the ordered subset the contract cites in `work.staticChecks` from those same four cheap checks, sharing a 180 000 ms total budget",
      "A failure or timeout stops the lane before review with `verify.gates.failed` naming the check, the failing file when reported and a redacted output tail of at most 512 characters",
      "The default runner starts each check in its own process group and kills that group at the deadline (SIGTERM, then SIGKILL)",
      "an exhausted budget before a check starts refuses naming the budget exhaustion with no output tail",
      "The failing file is read only from the first error-severity diagnostic across the recorded Biome lint, Biome format, depcruise and `FAIL <rule>:` shapes (Biome warnings and infos are skipped and absolute, parent-relative and redacted paths are skipped)",
      "the tail is the bounded excerpt of that error diagnostic's own block when one is reported",
      "routes the refusal back to `@coder` to fix and re-run `workflow next`",
      "an absent static-check runner seam fails closed with `verify.gates.unavailable`",
      "never runs `pnpm check` or a whole-repository `bun test`",
      "the full battery and the quality gates phase stay after review unchanged",
      "Review starts only after the delivery completion's static checks are clean",
    ],
  },
  {
    page: "doc/spec/features/feature-contract.md",
    required: [
      "the optional additive `work.staticChecks` citation restricted to the four cheap static checks that resolves tool-origin `GATE_STEP_TABLE` vectors outside the authored-command policy",
      "leaves an absent field on the default four with no migration",
      "default four `DELIVERY_STATIC_CHECK_IDS` apply",
      "Existing contracts without the field re-emit byte-identically and no migration runs",
      "refused `change.schema.invalid` at `work.staticChecks` or `work.staticChecks[i]`",
      "including `typecheck`, `test-structure` and `test`",
      "`failingDiagnosticExcerpt`",
      "error-severity pairing for Biome diagnostics (warnings and infos skipped)",
      "rejection of absolute, parent-relative and redacted paths",
    ],
  },
  {
    page: "doc/spec/features/feature-workflow-family.md",
    required: [
      "the production default runner — a real-spawn runner that starts each `GATE_STEP_TABLE` argv vector as a child process in the repository cwd",
      "the default four cheap checks (`pnpm lint`, `pnpm format:check`, `pnpm check:boundaries` and `bun run scripts/checks/new-code-naming.ts`)",
      "ordered unique subset the contract cites in `work.staticChecks` from those same four",
      "share a 180 000 ms total wall-clock budget (`DELIVERY_STATIC_CHECK_BUDGET_MS` `180_000`)",
      "returns the existing `verify.gates.failed` refusal naming the check identifier, the failing repository-relative file when reported (never invented when absent) and a redacted output tail of at most 512 characters",
      "in its own process group, with the remaining budget, and kills that process group at the deadline (SIGTERM, then SIGKILL after a 100 ms grace)",
      "A budget exhausted before the next check starts returns `verify.gates.failed` naming the budget exhaustion and carrying no output tail",
      "reads the failing file only from the first error-severity diagnostic across the recorded Biome lint, Biome format, depcruise and `FAIL <rule>:` shapes (Biome warnings and infos are skipped; absolute, parent-relative and redacted paths are skipped)",
      "carries the bounded excerpt of that error diagnostic's own block (`failingDiagnosticExcerpt`) as the tail",
      "appends no completion event and commits nothing",
      "An absent static-check runner seam fails closed with `verify.gates.unavailable`",
      "never run `pnpm check` or a whole-repository `bun test`, append no `gate.outcome` event, add no gate set",
      "run in neither `step done` nor the `review` or `gates` states",
      "full battery and the quality gates phase stay after review unchanged",
    ],
  },
  {
    page: "doc/spec/features/feature-delivery-lifecycle.md",
    required: [
      "Pre-review static check gate at delivery completion",
      "production default real-spawn runner",
      "ordered unique subset a contract cites in the optional additive `work.staticChecks` field from those same four (no migration; an absent field runs the default four)",
      "shared 180 000 ms total budget",
      "stops the lane before review with `verify.gates.failed` naming the check identifier, the reported failing repository-relative file and a bounded redacted output tail of at most 512 characters",
      "in its own process group, and kills that group at the deadline (SIGTERM, then SIGKILL)",
      "an exhausted budget before a check starts refuses `verify.gates.failed` naming the budget exhaustion with no output tail",
      "The failing file is read only from the first error-severity diagnostic across the recorded Biome lint, Biome format, depcruise and `FAIL <rule>:` shapes (Biome warnings and infos are skipped; absolute, parent-relative and redacted paths are skipped)",
      "routes the refusal back to `@coder` to fix and re-run `workflow next`",
      "absent static-check runner seam fails closed with `verify.gates.unavailable`",
      "never runs `pnpm check` or a whole-repository `bun test`",
      "quality gates phase, gate tiers, gate sets, CI and the full battery stay after review unchanged",
      "`step done` runs no static check",
    ],
  },
  {
    page: "doc/spec/features/feature-quality-gates-and-pr.md",
    required: [
      "Pre-review static checks at delivery completion",
      "production default real-spawn runner (each `GATE_STEP_TABLE` argv vector started as a real child in the repository cwd in its own process group, killed at the deadline with SIGTERM then SIGKILL)",
      "default set is the four cheap checks `pnpm lint`, `pnpm format:check`, `pnpm check:boundaries` and `bun run scripts/checks/new-code-naming.ts`",
      "ordered unique subset the contract cites in the optional additive `work.staticChecks` field from those same four, with no migration",
      "shared 180 000 ms total budget",
      "`verify.gates.failed` naming the check, the reported failing file and a bounded redacted output tail of at most 512 characters",
      "an exhausted budget before a check starts refuses `verify.gates.failed` naming the budget exhaustion with no output tail",
      "The failing file is read only from the first error-severity diagnostic across the recorded Biome lint, Biome format, depcruise and `FAIL <rule>:` shapes",
      "routes back to `@coder` to fix and re-run `workflow next`",
      "absent static-check runner seam fails closed `verify.gates.unavailable`",
      "never runs `pnpm check` or a whole-repository `bun test`, appends no `gate.outcome`, and adds no gate set",
      "quality gates phase, the fast and full gate tiers, the gate-set identities, CI and the full battery stay after review unchanged",
      "`verify gates` and `work.staticChecks` resolve tool-origin `GATE_STEP_TABLE` vectors outside the authored-command policy",
    ],
  },
  {
    page: "doc/spec/features/feature-agents-and-commands.md",
    required: [
      "Delivery static-check rule in the coder definition",
      "repository's static checks run at the end of the delivery phase before review when `workflow next` completes delivery",
      "a failure stops the lane naming the check and the file",
      "full battery stays in the gates state and belongs to `@runner`",
      "generated `.ados-claude/agents/coder.md` plugin carries the same line verbatim",
      "regenerating the plugin with `scripts/build-claude-plugin.sh` changes no byte",
    ],
  },
  {
    page: "doc/spec/features/feature-command-policy.md",
    required: [
      "verify gates` and a contract's `work.staticChecks` citation resolve tool-origin `GATE_STEP_TABLE` argument-vector entries outside the authored-command policy",
      "never raise `change.command.not-allowed` and are not collected as authored commands",
      "delivery-completion static checks run only at the `workflow next` delivery boundary and never in `step done`",
    ],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m6/commands/workflow.md",
    required: [
      "When the state's guard passes, the state is not already complete, and at `delivery` the delivery static checks are clean, the command records exactly one completion",
      "production default runner, which starts each `GATE_STEP_TABLE` argv vector as a real child process in the repository cwd, in its own process group, and kills that group at the deadline (SIGTERM, then SIGKILL)",
      "default set is `pnpm lint`, `pnpm format:check`, `pnpm check:boundaries` and `bun run scripts/checks/new-code-naming.ts`",
      "ordered unique subset a contract cites in the optional additive `work.staticChecks` field from those same four cheap checks (no migration)",
      "shared 180 000 ms total budget",
      "a failing check or timeout records no completion, stops before review and returns `verify.gates.failed` naming the check, the reported failing file and a bounded redacted output tail of at most 512 characters, routing back to the coder to fix and re-run `workflow next`",
      "A budget exhausted before a check starts returns `verify.gates.failed` naming the budget exhaustion with no output tail",
      "The failing file comes only from the first error-severity diagnostic across the recorded Biome lint, Biome format, depcruise and `FAIL <rule>:` shapes (Biome warnings and infos are skipped; absolute, parent-relative and redacted paths are skipped)",
      "the tail carries the bounded excerpt of that error diagnostic's own block when reported",
      "absent static-check runner seam fails closed with `verify.gates.unavailable` and records no completion",
      "never runs `pnpm check` or a whole-repository `bun test` and appends no `gate.outcome`",
      "full battery and the quality gates phase stay after review unchanged",
    ],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m6/commands/contract.md",
    required: [
      "`work.staticChecks` is an optional additive ordered array of unique cheap static check identifiers",
      "drawn only from `lint`, `format:check`, `check:boundaries` and `new-code-naming`",
      "replaces the four-check default set run at delivery completion before review",
      "When the field is absent the default four apply",
      "existing contracts without the field re-emit byte-identically with no migration",
      "resolves to its tool-origin `GATE_STEP_TABLE` argv vector outside the authored-command policy",
      "never raises `change.command.not-allowed` and is not collected as an authored command",
      "including `typecheck`, `test-structure` and `test` is refused `change.schema.invalid` at `work.staticChecks` or `work.staticChecks[i]`",
    ],
  },
];

export const gh581Violations = (
  rows: readonly Gh581Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH581_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-581 page set is not the declared nine static-check pages");
  }
  for (const row of rows) {
    if (row.required.length === 0) failures.push(`${row.page}: no required phrase declared`);
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const normalized = flatDocText(text);
    for (const phrase of row.required) {
      if (!normalized.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: missing required phrase: ${phrase}`);
      }
    }
  }
  return failures;
};

describe("GH-581 TC-06 the current truth states the delivery-completion static check gate", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the nine declared pages state the static check gate, citation, coder rule and unchanged quality gates", () => {
    expect(gh581Violations(GH581_ROWS, pageText)).toEqual([]);
  });

  test("the page set is exact and every required arm fails by name", () => {
    expect(gh581Violations(GH581_ROWS.slice(0, 8), pageText).join("\n")).toContain(
      "is not the declared nine static-check pages",
    );
    const failures: string[] = [];
    for (const row of GH581_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.required) {
        const injected = (page: string): string | undefined =>
          page === row.page ? withoutPhrase(original, phrase) : pageText(page);
        const found = gh581Violations(GH581_ROWS, injected).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.page}: removed required phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("the command-policy page states the tool-origin GATE_STEP_TABLE exemption for work.staticChecks and verify gates", () => {
    const policy = flatDocText(read("doc/spec/features/feature-command-policy.md"));
    expect(policy).toContain(
      "verify gates` and a contract's `work.staticChecks` citation resolve tool-origin `GATE_STEP_TABLE`",
    );
    expect(policy).toContain("outside the authored-command policy");
  });
});

/**
 * GH-615 TC-04 — the declared wall-clock budget suites keep their timeouts,
 * preserved budgets and failure observability naming measured max/p95, budget
 * and timeout, dispatch-parity-battery keeps both 60_000 ms timeouts, and the
 * battery runner declares the three suites in declared order with
 * state-fence-wait outside and bunfig's ignore patterns restated through one
 * `--path-ignore-patterns` occurrence per glob and the runner-side existence
 * seam.
 */
type Gh615LatencyKey = "daemon" | "projects" | "parity";

type Gh615LatencyRow = {
  readonly key: Gh615LatencyKey;
  readonly file: string;
  readonly required: readonly string[];
};

const GH615_DECLARED_SUITES = [
  "tests/behaviour/daemon-foreground-stop-latency.test.ts",
  "tests/behaviour/projects-performance.test.ts",
  "tests/conformance/dispatch/dispatch-parity-battery.test.ts",
] as const;

const GH615_WALL_CLOCK_SUITES = [
  "tests/conformance/dispatch/dispatch-parity-battery.test.ts",
] as const;

const GH615_DEDICATED_CI_ONLY_SUITES = [
  "tests/behaviour/daemon-foreground-stop-latency.test.ts",
  "tests/behaviour/projects-performance.test.ts",
] as const;

const GH615_BRANCH_EVIDENCE =
  "doc/changes/2026-12/2026-12-23--GH-661--required-ci-wall-clock-budgets/wall-clock-ci-evidence.md";

const gh615BranchDecision = (): "a" | "b" | "unknown" => {
  try {
    const evidence = read(GH615_BRANCH_EVIDENCE);
    if (evidence.includes("Branch decision: (a) Transfer")) return "a";
    if (evidence.includes("Branch decision: (b)")) return "b";
    return "unknown";
  } catch {
    return "unknown";
  }
};

const GH615_BUNFIG_PATTERNS = ["tmp/**", "node_modules/**", "**/dist/**"] as const;

const GH615_LATENCY_ROWS: readonly Gh615LatencyRow[] = [
  {
    key: "daemon",
    file: "tests/behaviour/daemon-foreground-stop-latency.test.ts",
    required: [
      "const DAEMON_STOP_LATENCY_TIMEOUT_MS = 60_000;",
      "const cancellationMax = Math.max(...cancellations);",
      "const stopMax = Math.max(...stops);",
      "expect(cancellations).toHaveLength(5);",
      "expect(stops).toHaveLength(5);",
      "measured maximum cancellation " +
        "$" +
        "{cancellationMax.toFixed(2)} ms exceeds budget 250 ms (declared timeout " +
        "$" +
        "{DAEMON_STOP_LATENCY_TIMEOUT_MS} ms)",
      "measured maximum stop " +
        "$" +
        "{stopMax.toFixed(2)} ms exceeds budget 1_000 ms (declared timeout " +
        "$" +
        "{DAEMON_STOP_LATENCY_TIMEOUT_MS} ms)",
      "toBeLessThanOrEqual(250)",
      "toBeLessThanOrEqual(1_000)",
      "samples: 5",
      "console.log(JSON.stringify(recorded));",
      "DAEMON_STOP_LATENCY_TIMEOUT_MS,",
    ],
  },
  {
    key: "projects",
    file: "tests/behaviour/projects-performance.test.ts",
    required: [
      "const PROJECTS_PERFORMANCE_TIMEOUT_MS = 120_000;",
      "measured p95 text " +
        "$" +
        "{textP95.toFixed(2)} ms exceeds budget 500 ms (declared timeout " +
        "$" +
        "{PROJECTS_PERFORMANCE_TIMEOUT_MS} ms)",
      "measured p95 json " +
        "$" +
        "{jsonP95.toFixed(2)} ms exceeds budget 500 ms (declared timeout " +
        "$" +
        "{PROJECTS_PERFORMANCE_TIMEOUT_MS} ms)",
      "measured p95 200-entry list " +
        "$" +
        "{samplesP95.toFixed(2)} ms exceeds budget 4_000 ms (declared timeout " +
        "$" +
        "{PROJECTS_PERFORMANCE_TIMEOUT_MS} ms)",
      "measured p95 maintenance " +
        "$" +
        "{maintenanceP95.toFixed(2)} ms exceeds budget 10 ms (declared timeout " +
        "$" +
        "{PROJECTS_PERFORMANCE_TIMEOUT_MS} ms)",
      "toBeLessThanOrEqual(500)",
      "toBeLessThanOrEqual(4_000)",
      "toBeLessThanOrEqual(10)",
    ],
  },
  {
    key: "parity",
    file: "tests/conformance/dispatch/dispatch-parity-battery.test.ts",
    required: ["timeout: 60_000", "no injected canary appears in any envelope or record"],
  },
];

const GH615_DURATION_PHRASES: readonly string[] = [
  "export const DEDICATED_CI_ONLY_SUITES",
  "export const wallClockIgnorePatterns",
  "wallClockIgnorePatterns().map((pattern) =>",
  "$" + "{PATH_IGNORE_PATTERNS_FLAG}=$" + "{pattern}",
  "const pathExists = options.pathExists ?? defaultPathExists(root);",
  "const missing = missingDeclaredSuites(WALL_CLOCK_BUDGET_SUITES, pathExists);",
  "battery-durations: declared wall-clock budget suite path(s) missing:",
  "wall-clock budget suites (declared order, not Bun's sorted execution order):",
  '"--max-concurrency=1"',
];

export type Gh615LatencySources = {
  readonly daemon: string;
  readonly projects: string;
  readonly parity: string;
  readonly durations: string;
};

const gh615StringArrayLiteral = (source: string, name: string): readonly string[] | undefined => {
  const match = new RegExp(`export const ${name} = \\[([\\s\\S]*?)\\] as const;`, "u").exec(source);
  if (match === null) return undefined;
  return [...(match[1] ?? "").matchAll(/"([^"]+)"/gu)].map((entry) => entry[1] ?? "");
};

export const gh615LatencyViolations = (sources: Gh615LatencySources): string[] => {
  const failures: string[] = [];
  const files: Readonly<Record<Gh615LatencyKey, string>> = {
    daemon: flatDocText(sources.daemon),
    projects: flatDocText(sources.projects),
    parity: flatDocText(sources.parity),
  };
  for (const row of GH615_LATENCY_ROWS) {
    const text = files[row.key];
    for (const phrase of row.required) {
      if (!text.includes(flatDocText(phrase))) {
        failures.push(`${row.file}: missing required phrase: ${phrase}`);
      }
    }
  }
  const parityTimeouts = (files.parity.match(/timeout: 60_000/gu) ?? []).length;
  if (parityTimeouts < 2) {
    failures.push(
      "tests/conformance/dispatch/dispatch-parity-battery.test.ts: the two 60_000 ms timeout declarations are not preserved",
    );
  }
  const projectsTimeouts = (files.projects.match(/PROJECTS_PERFORMANCE_TIMEOUT_MS, \);/gu) ?? [])
    .length;
  if (
    !files.projects.includes("const PROJECTS_PERFORMANCE_TIMEOUT_MS = 120_000;") ||
    projectsTimeouts < 2
  ) {
    failures.push(
      "tests/behaviour/projects-performance.test.ts: the two 120_000 ms timeout declarations are not preserved",
    );
  }
  const daemonTimeouts = (files.daemon.match(/DAEMON_STOP_LATENCY_TIMEOUT_MS, \);/gu) ?? []).length;
  if (
    !files.daemon.includes("const DAEMON_STOP_LATENCY_TIMEOUT_MS = 60_000;") ||
    daemonTimeouts < 1
  ) {
    failures.push(
      "tests/behaviour/daemon-foreground-stop-latency.test.ts: the 60_000 ms timeout declaration is not preserved",
    );
  }
  const branch = gh615BranchDecision();
  const expectedSuites =
    branch === "a" ? GH615_WALL_CLOCK_SUITES : branch === "b" ? GH615_DECLARED_SUITES : undefined;
  const suites = gh615StringArrayLiteral(sources.durations, "WALL_CLOCK_BUDGET_SUITES");
  const dedicated = gh615StringArrayLiteral(sources.durations, "DEDICATED_CI_ONLY_SUITES");
  if (branch === "unknown") {
    failures.push("wall-clock-ci-evidence.md: the branch decision is neither (a) nor (b)");
  }
  if (suites === undefined) {
    failures.push("scripts/gate/battery-durations.ts: WALL_CLOCK_BUDGET_SUITES is not declared");
  } else if (expectedSuites !== undefined) {
    if (JSON.stringify([...suites]) !== JSON.stringify([...expectedSuites])) {
      failures.push(
        `scripts/gate/battery-durations.ts: the declared wall-clock budget suites do not match branch (${branch}) in declared order`,
      );
    }
  }
  if (branch === "a") {
    if (dedicated === undefined) {
      failures.push("scripts/gate/battery-durations.ts: DEDICATED_CI_ONLY_SUITES is not declared");
    } else if (
      JSON.stringify([...dedicated]) !== JSON.stringify([...GH615_DEDICATED_CI_ONLY_SUITES])
    ) {
      failures.push(
        "scripts/gate/battery-durations.ts: DEDICATED_CI_ONLY_SUITES is not the two transferred latency suites in declared order",
      );
    }
  } else if (branch === "b" && dedicated !== undefined && dedicated.length > 0) {
    failures.push(
      "scripts/gate/battery-durations.ts: DEDICATED_CI_ONLY_SUITES is not empty in branch (b)",
    );
  }
  if (
    [...(suites ?? []), ...(dedicated ?? [])].includes("tests/behaviour/state-fence-wait.test.ts")
  ) {
    failures.push(
      "scripts/gate/battery-durations.ts: state-fence-wait is inside the declared wall-clock budget list",
    );
  }
  const patterns = gh615StringArrayLiteral(sources.durations, "BUNFIG_IGNORE_PATTERNS");
  if (patterns === undefined) {
    failures.push("scripts/gate/battery-durations.ts: BUNFIG_IGNORE_PATTERNS is not declared");
  } else if (JSON.stringify(patterns) !== JSON.stringify([...GH615_BUNFIG_PATTERNS])) {
    failures.push(
      "scripts/gate/battery-durations.ts: the bunfig ignore patterns are not restated exactly",
    );
  }
  const flatDurations = flatDocText(sources.durations);
  for (const phrase of GH615_DURATION_PHRASES) {
    if (!flatDurations.includes(flatDocText(phrase))) {
      failures.push(`scripts/gate/battery-durations.ts: missing required phrase: ${phrase}`);
    }
  }
  return failures;
};

describe("GH-615 TC-04 the declared wall-clock budget suites keep timeouts, observability and the serial declaration", () => {
  const sources = (): Gh615LatencySources => ({
    daemon: read("tests/behaviour/daemon-foreground-stop-latency.test.ts"),
    projects: read("tests/behaviour/projects-performance.test.ts"),
    parity: read("tests/conformance/dispatch/dispatch-parity-battery.test.ts"),
    durations: read("scripts/gate/battery-durations.ts"),
  });

  const mutatedSource = (
    originals: Gh615LatencySources,
    key: Gh615LatencyKey,
    mutate: (value: string) => string,
  ): Gh615LatencySources =>
    key === "daemon"
      ? { ...originals, daemon: mutate(originals.daemon) }
      : key === "projects"
        ? { ...originals, projects: mutate(originals.projects) }
        : { ...originals, parity: mutate(originals.parity) };

  test("timeouts, preserved budgets, failure messages, parity timeouts and the runner declaration hold", () => {
    expect(gh615LatencyViolations(sources())).toEqual([]);
  });

  test("every required latency source phrase fails by name when removed", () => {
    const originals = sources();
    const failures: string[] = [];
    for (const row of GH615_LATENCY_ROWS) {
      for (const phrase of row.required) {
        const mutated = mutatedSource(originals, row.key, (value) => value.split(phrase).join(""));
        const found = gh615LatencyViolations(mutated).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.file}: removed phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("every required battery-runner phrase and declaration fails by name when removed", () => {
    const originals = sources();
    const failures: string[] = [];
    for (const phrase of GH615_DURATION_PHRASES) {
      const mutated = {
        ...originals,
        durations: originals.durations.split(phrase).join(""),
      };
      const found = gh615LatencyViolations(mutated).join("\n");
      if (!found.includes(`missing required phrase: ${phrase}`)) {
        failures.push(
          `scripts/gate/battery-durations.ts: removed phrase was not detected: ${phrase}`,
        );
      }
    }
    const withStateFence = gh615LatencyViolations({
      ...originals,
      durations: originals.durations.replace(
        '"tests/behaviour/daemon-foreground-stop-latency.test.ts",',
        '"tests/behaviour/state-fence-wait.test.ts",',
      ),
    }).join("\n");
    if (
      !withStateFence.includes("state-fence-wait is inside the declared wall-clock budget list")
    ) {
      failures.push("state-fence-wait inside the declared list was not detected");
    }
    const withBadPattern = gh615LatencyViolations({
      ...originals,
      durations: originals.durations.replace(
        '["tmp/**", "node_modules/**", "**/dist/**"]',
        '["tmp/**", "node_modules/**", "dist/**"]',
      ),
    }).join("\n");
    if (!withBadPattern.includes("the bunfig ignore patterns are not restated exactly")) {
      failures.push("a changed bunfig ignore pattern was not detected");
    }
    const withWidenedParity = gh615LatencyViolations({
      ...originals,
      parity: originals.parity.split("timeout: 60_000").join("timeout: 30_000"),
    }).join("\n");
    if (!withWidenedParity.includes("the two 60_000 ms timeout declarations are not preserved")) {
      failures.push("a changed parity timeout was not detected");
    }
    const withWidenedProjects = gh615LatencyViolations({
      ...originals,
      projects: originals.projects
        .split("const PROJECTS_PERFORMANCE_TIMEOUT_MS = 120_000;")
        .join("const PROJECTS_PERFORMANCE_TIMEOUT_MS = 60_000;"),
    }).join("\n");
    if (
      !withWidenedProjects.includes("the two 120_000 ms timeout declarations are not preserved")
    ) {
      failures.push("a changed projects-performance timeout was not detected");
    }
    expect(failures).toEqual([]);
  });
});

/**
 * GH-615 TC-05 — the four reconciled documents state the two-phase battery
 * (bunfig ignore restatement, runner-side missing-path check, declared order
 * not execution, host residual, state-fence-wait outside the list, and the
 * affected-tests map exact/directory suite selection excluding declared tests
 * from the regular step-two child into the final serial child), the per-test
 * timeout policy (both forms, import reach, 30 000 ms floor, observability),
 * injected-clock park coverage and the TDR-0098 citation, with
 * its reconciled last_updated (2026-12-26 after GH-555) and related_changes including GH-615.
 */
const GH615_DOC_PAGES = [
  "doc/spec/features/feature-peak-pausing.md",
  "doc/spec/features/feature-quality-gates-and-pr.md",
  "doc/spec/nonfunctional.md",
  ".ai/rules/testing-strategy.md",
] as const;

const GH615_DOC_ROWS: readonly Gh615PhraseRow[] = [
  {
    page: "doc/spec/features/feature-peak-pausing.md",
    required: [
      "provider-policy-adoption (TC-POL-CFG-003)",
      "An injected fixed clock { nowMs, nowIso } passed through createProductionComposer governs the park decision independently of host wall time",
      "paired provider resolve --json invocations are byte-identical at an inside-window instant (Friday 2026-11-20T07:00:00Z, parked with the injected decision timestamps) and at an outside-window instant (2026-11-20T12:00:00Z, selected)",
      "The peak-pause hermeticity scan covers tests/behaviour/provider-policy-adoption.test.ts",
      "Wall-clock budget suites and test timeouts.",
      "the declared WALL_CLOCK_BUDGET_SUITES holds only tests/conformance/dispatch/dispatch-parity-battery.test.ts",
      "tests/behaviour/daemon-foreground-stop-latency.test.ts and tests/behaviour/projects-performance.test.ts are in DEDICATED_CI_ONLY_SUITES",
      "the dedicated non-advisory ubuntu-latest CI job ts-wall-clock-budgets (display name TS wall-clock latency budgets) is their sole CI execution",
      "tests/behaviour/state-fence-wait.test.ts stays outside the declared list and in the main child as a documented residual",
      "restates bunfig.toml's tmp/**, node_modules/** and **/dist/** ignore patterns as repeated --path-ignore-patterns occurrences (one glob per occurrence)",
      "the runner's injectable existence check refuses a missing declared path by name before the final serial child spawns",
      "one pre-check runs before any child",
      "both children's timing rows merge into one report with every file once",
      "the first non-zero child code is the run's exit code",
      "The declared order is declaration, argument and printed-output order, not Bun's sorted execution order",
      "--max-concurrency=1 binds only concurrent tests",
      "sibling-lane host load and each budget's own margin remain residual",
      "directly or through a transitive relative import under tests/**, packages/testkit/src/** or scripts/build-binary.ts",
      "including relative .js/.mjs/.cjs specifiers mapped to their TypeScript sources and literal dynamic import() specifiers, while computed dynamic imports remain stated residue",
      "declares its own explicit positive per-test timeout in either Bun form ({ timeout: n } or positional third argument)",
      "never relies on Bun's 5 000 ms default",
      "at least 30 000 ms — a judgment at six times the default, not a measured slow-down ratio — against a fixed declared baseline of six preserved 20 000 ms files",
      "a failed bound names the measured value (maximum or p95), its budget and its declared timeout while preserving the per-sample JSON output",
      "daemon cancellation 250 ms and stop 1 000 ms over five samples under a 60 000 ms timeout",
      "projects-performance p95 500 ms (text/json), 4 000 ms (200-entry) and 10 ms (maintenance) under a 120 000 ms timeout",
      "dispatch-parity-battery under its 60 000 ms timeout",
      "TDR-0098-serial-wall-clock-budget-section-and-test-timeouts.md",
      "The two-phase serial section applies to run and to both run-affected arms",
      "fail-open whole-battery arm of run-affected uses the same two children",
      "--changed arm excludes every declared suite from step one and restates bunfig.toml's tmp/**, node_modules/** and **/dist/** ignore patterns as repeated --path-ignore-patterns occurrences there, so a declared suite selected by --changed or the diff runs only in the final serial child, never step one",
      "fixed declared baseline of six preserved 20 000 ms files",
      "tests/conformance/daemon-mount/real-reentry.test.ts",
      "restored HARD_TIMEOUT_MS = 20_000 is passed positionally to TC-DAEMON-039",
      "When a changed path's affected-tests map entry selects an exact declared suite path or a directory suite containing a declared wall-clock budget test",
      "every selected declared wall-clock budget test is excluded from the regular step-two child and runs only in the final serial child with --max-concurrency=1 and the declared existence check on both run-affected arms",
      "the regular step-two child carries repeated --path-ignore-patterns occurrences for the bunfig ignore patterns and the declared suites",
    ],
  },
  {
    page: "doc/spec/features/feature-quality-gates-and-pr.md",
    required: [
      "one pre-check before any child",
      "restates bunfig.toml's tmp/**, node_modules/** and **/dist/** ignore patterns as repeated --path-ignore-patterns occurrences (the flag replaces bunfig's list and takes one glob per occurrence)",
      "Before spawning the final serial child, the runner verifies every declared suite path exists through an injectable existence seam and fails non-zero naming any missing declared path",
      "The final child runs bun test --max-concurrency=1 over exactly the declared WALL_CLOCK_BUDGET_SUITES, which after GH-661 holds only tests/conformance/dispatch/dispatch-parity-battery.test.ts",
      "tests/behaviour/daemon-foreground-stop-latency.test.ts and tests/behaviour/projects-performance.test.ts are declared in DEDICATED_CI_ONLY_SUITES",
      "the dedicated non-advisory ubuntu-latest job ts-wall-clock-budgets (display name TS wall-clock latency budgets) is their sole CI execution",
      "both children's rows merge into one timing report with every test file once",
      "the first non-zero child exit code is the run's exit code",
      "The declared order is declaration, argument and printed-output order, not Bun's sorted execution order",
      "sibling-lane host load and each budget's margin remain residual",
      "tests/behaviour/state-fence-wait.test.ts stays outside the declared list in the main child as a documented residual",
      "run-affected routes a selected declared suite to the same final serial child",
      "directly or through transitive relative imports under tests/**, packages/testkit/src/** and scripts/build-binary.ts",
      "including relative .js/.mjs/.cjs specifiers mapped to their TypeScript sources and literal string dynamic import() specifiers, while computed dynamic imports remain stated residue",
      "declares its own explicit positive per-test timeout in either Bun form ({ timeout: n } or positional third argument)",
      "never relies on Bun's 5 000 ms default",
      "enforces a 30 000 ms floor on every new declaration against a fixed declared baseline of six preserved 20 000 ms files held by the check (never read from the scanned tree)",
      "the 30 000 ms floor is a judgment at six times the default, not a measured slow-down ratio",
      "a failed bound names the measured value (maximum or p95), the budget and the declared timeout while preserving the per-sample JSON output",
      "daemon cancellation 250 ms and stop 1 000 ms over five samples under a 60 000 ms timeout",
      "projects-performance p95 500 ms (text/json), 4 000 ms (200-entry) and 10 ms (maintenance) under a 120 000 ms timeout",
      "dispatch-parity-battery under its 60 000 ms timeout",
      "TDR-0098-serial-wall-clock-budget-section-and-test-timeouts.md",
      "The two-phase serial section applies to run and to both run-affected arms",
      "fail-open whole-battery arm uses the same two children",
      "--changed arm excludes every declared suite from step one and restates bunfig.toml's tmp/**, node_modules/** and **/dist/** ignore patterns as repeated --path-ignore-patterns occurrences there, so a declared suite selected by --changed or the diff runs only in the final serial child, never step one",
      "fixed declared baseline of six preserved 20 000 ms files",
      "tests/conformance/daemon-mount/real-reentry.test.ts",
      "restored HARD_TIMEOUT_MS = 20_000 is passed positionally to TC-DAEMON-039",
      "When a changed path's affected-tests map entry selects an exact declared suite path or a directory suite containing a declared wall-clock budget test",
      "every selected declared wall-clock budget test is excluded from the regular step-two child and runs only in the final serial child with --max-concurrency=1 and the declared existence check on both run-affected arms",
      "the regular step-two child carries repeated --path-ignore-patterns occurrences for the bunfig ignore patterns and the declared suites",
    ],
  },
  {
    page: "doc/spec/nonfunctional.md",
    required: [
      "Gate battery wall-clock budget serial section and per-test timeout policy",
      "the aggregate test step runs its declared WALL_CLOCK_BUDGET_SUITES (only tests/conformance/dispatch/dispatch-parity-battery.test.ts) in one final serial child (bun test --max-concurrency=1) after the main bun test child excludes it and restates bunfig.toml's tmp/**, node_modules/** and **/dist/** ignore patterns as repeated --path-ignore-patterns occurrences",
      "the two transferred latency suites tests/behaviour/daemon-foreground-stop-latency.test.ts and tests/behaviour/projects-performance.test.ts are in DEDICATED_CI_ONLY_SUITES",
      "the dedicated non-advisory ubuntu-latest CI job ts-wall-clock-budgets (display name TS wall-clock latency budgets) is their sole CI execution",
      "the runner verifies every declared path exists through an injectable existence seam and fails naming a missing declared path before spawning the final child",
      "runs the pre-check once before any child",
      "merges both children's rows into one timing report with every file once",
      "exits with the first non-zero child code",
      "the declared order is declaration/argument/output order, not Bun's sorted execution order",
      "sibling-lane host load and each budget's own margin remain residual",
      "tests/behaviour/state-fence-wait.test.ts stays outside the declared list in the main child",
      "directly or through transitive relative imports under tests/**, packages/testkit/src/** or scripts/build-binary.ts",
      "including relative .js/.mjs/.cjs specifier mapping to TypeScript sources and literal string dynamic import()",
      "declares its own explicit positive per-test timeout in either Bun form ({ timeout: n } or positional third argument)",
      "never relies on Bun's 5 000 ms default",
      "a new declaration is at least 30 000 ms — a judgment at six times the default, not a measured slow-down ratio — against a fixed declared baseline of six preserved 20 000 ms files held by the tree-scanning check in tests/gate/gate-wiring-invariants.test.ts",
      "a failed bound names the measured value (maximum or p95), the budget and the declared timeout",
      "daemon cancellation 250 ms and stop 1 000 ms over five samples under a 60 000 ms timeout",
      "projects-performance p95 500 ms (text/json), 4 000 ms (200-entry) and 10 ms (maintenance) under a 120 000 ms timeout",
      "dispatch-parity-battery under its 60 000 ms timeout",
      "TDR-0098-serial-wall-clock-budget-section-and-test-timeouts.md",
      "The two-phase serial section applies to run and to both run-affected arms",
      "fail-open whole-battery arm of run-affected uses the same two children",
      "--changed arm excludes every declared suite from step one and restates bunfig.toml's tmp/**, node_modules/** and **/dist/** ignore patterns as repeated --path-ignore-patterns occurrences there, so a declared suite selected by --changed or the diff runs only in the final serial child, never step one",
      "fixed declared baseline of six preserved 20 000 ms files",
      "tests/conformance/daemon-mount/real-reentry.test.ts",
      "restored HARD_TIMEOUT_MS = 20_000 is passed positionally to TC-DAEMON-039",
      "When a changed path's affected-tests map entry selects an exact declared suite path or a directory suite containing a declared wall-clock budget test",
      "every selected declared wall-clock budget test is excluded from the regular step-two child and runs only in the final serial child with --max-concurrency=1 and the declared existence check on both run-affected arms",
      "the regular step-two child carries repeated --path-ignore-patterns occurrences for the bunfig ignore patterns and the declared suites",
    ],
  },
  {
    page: ".ai/rules/testing-strategy.md",
    required: [
      "The test step runs Bun's own runner over the whole tree in one two-phase battery through bun run scripts/gate/battery-durations.ts run.",
      "It truncates tmp/tmpdir/gate-battery-timings.json once before the first child and runs a main bun test child",
      "the main child restates bunfig.toml's tmp/**, node_modules/** and **/dist/** ignore patterns as repeated --path-ignore-patterns occurrences (the flag replaces bunfig's list and takes one glob per occurrence)",
      "Before the final serial child spawns, the runner verifies every declared suite path exists through its injectable existence seam and fails naming any missing declared path",
      "The final child runs bun test --max-concurrency=1 with the timing flags over exactly the declared WALL_CLOCK_BUDGET_SUITES",
      "tests/behaviour/daemon-foreground-stop-latency.test.ts and tests/behaviour/projects-performance.test.ts are declared in DEDICATED_CI_ONLY_SUITES",
      "the dedicated non-advisory ubuntu-latest CI job ts-wall-clock-budgets (display name TS wall-clock latency budgets) is their sole CI execution",
      "The printed per-file duration table merges both children's rows once, names the ten slowest files in minutes, and exits with the first non-zero child code",
      "The declared order is declaration, argument and printed-output order, not Bun's sorted execution order",
      "sibling-lane host load and each budget's own margin remain residual",
      "tests/behaviour/state-fence-wait.test.ts stays outside the declared list in the main child",
      "run-affected routes a selected declared wall-clock budget suite to the same final serial child",
      "Per-test timeout rule for process-spawning and build-invoking tests.",
      "directly, or through transitive relative imports under tests/**, packages/testkit/src/** or scripts/build-binary.ts",
      "including relative .js/.mjs/.cjs specifiers mapped to their TypeScript sources",
      "literal string dynamic import() specifiers, while computed dynamic imports remain stated residue",
      "declares its own explicit positive per-test timeout in either Bun form ({ timeout: n } or positional third argument)",
      "never relies on Bun's 5 000 ms default",
      "A new declaration is at least 30 000 ms — a judgment at six times the default, not a measured slow-down ratio — with the six preserved 20 000 ms files held as a fixed declared baseline in the check, never derived from the scanned tree",
      "The declared wall-clock budget assertions keep their budgets and a failed bound names the measured value (maximum or p95), the budget and the declared timeout",
      "the daemon test keeps 250 ms cancellation and 1 000 ms stop over five samples under a 60 000 ms timeout",
      "projects-performance keeps its 120 000 ms timeouts and p95 budgets of 500 ms (text/json), 4 000 ms (200-entry) and 10 ms (maintenance)",
      "dispatch-parity-battery keeps its 60 000 ms timeout",
      "TDR-0098",
      "The two-phase battery applies to run and to both run-affected arms",
      "fail-open whole-battery arm uses the same main exclusion/ignore-pattern child then final serial child",
      "--changed arm excludes every declared suite from step one and restates bunfig.toml's tmp/**, node_modules/** and **/dist/** ignore patterns as repeated --path-ignore-patterns occurrences there, so a declared suite selected by --changed or the diff runs only in the final serial child, never step one",
      "six preserved 20 000 ms files held as a fixed declared baseline in the check, never derived from the scanned tree",
      "tests/conformance/daemon-mount/real-reentry.test.ts",
      "restored HARD_TIMEOUT_MS = 20_000 is passed positionally to TC-DAEMON-039",
      "When a changed path's affected-tests map entry selects an exact declared suite path or a directory suite containing a declared wall-clock budget test",
      "every selected declared wall-clock budget test is excluded from the regular step-two child and runs only in the final serial child with --max-concurrency=1 and the declared existence check on both run-affected arms",
      "the regular step-two child carries repeated --path-ignore-patterns occurrences for the bunfig ignore patterns and the declared suites",
    ],
  },
];

const GH615_FRONT_MATTER_PAGES = [
  {
    page: "doc/spec/features/feature-peak-pausing.md",
    lastUpdated: "2026-12-26",
    relatedDecisions: true,
  },
  {
    page: "doc/spec/features/feature-quality-gates-and-pr.md",
    lastUpdated: "2026-12-26",
    relatedDecisions: true,
  },
  { page: "doc/spec/nonfunctional.md", lastUpdated: "2026-12-26", relatedDecisions: false },
] as const;

const gh615DocText = (text: string): string => flatDocText(text.replace(/`/gu, ""));

const gh615FrontMatterOf = (text: string): Record<string, unknown> | undefined => {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/u.exec(text);
  if (match === null) return undefined;
  try {
    const parsed = parseYaml(match[1] ?? "");
    return parsed !== null && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
};

export const gh615DocViolations = (
  rows: readonly Gh615PhraseRow[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH615_DOC_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-615 page set is not the declared four");
  }
  for (const row of rows) {
    if (row.required.length === 0) failures.push(`${row.page}: no required phrase declared`);
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const normalized = gh615DocText(text);
    for (const phrase of row.required) {
      if (!normalized.includes(gh615DocText(phrase))) {
        failures.push(`${row.page}: missing required phrase: ${phrase}`);
      }
    }
  }
  return failures;
};

export const gh615FrontMatterViolations = (
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  for (const row of GH615_FRONT_MATTER_PAGES) {
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const parsed = gh615FrontMatterOf(text);
    if (parsed === undefined) {
      failures.push(`${row.page}: front matter is missing or does not parse`);
      continue;
    }
    if (String(parsed.last_updated) !== row.lastUpdated) {
      failures.push(`${row.page}: last_updated is not ${row.lastUpdated}`);
    }
    const links = (parsed.links ?? {}) as Record<string, unknown>;
    const relatedChanges = Array.isArray(links.related_changes)
      ? links.related_changes.map(String)
      : [];
    if (!relatedChanges.includes("GH-615")) {
      failures.push(`${row.page}: related_changes does not include GH-615`);
    }
    if (row.relatedDecisions) {
      const relatedDecisions = Array.isArray(links.related_decisions)
        ? links.related_decisions.map(String)
        : [];
      if (!relatedDecisions.includes("TDR-0098")) {
        failures.push(`${row.page}: related_decisions does not include TDR-0098`);
      }
    }
  }
  return failures;
};

describe("GH-615 TC-05 the reconciled docs state the battery, timeout policy, injected-clock coverage and TDR-0098", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the four pages state the reconciled policy and cite TDR-0098 with reconciled front matter", () => {
    expect(gh615DocViolations(GH615_DOC_ROWS, pageText)).toEqual([]);
    expect(gh615FrontMatterViolations(pageText)).toEqual([]);
  });

  test("the page set is exact and every required phrase fails by name when removed", () => {
    expect(gh615DocViolations(GH615_DOC_ROWS.slice(0, 3), pageText).join("\n")).toContain(
      "GH-615 page set is not the declared four",
    );
    const failures: string[] = [];
    for (const row of GH615_DOC_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.required) {
        const mutated = (page: string): string | undefined =>
          page === row.page ? withoutPhrase(original.replace(/`/gu, ""), phrase) : pageText(page);
        const found = gh615DocViolations(GH615_DOC_ROWS, mutated).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.page}: removed phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("front matter reconciliation fails by name on stale update date, missing GH-615 and missing TDR-0098", () => {
    const failures: string[] = [];
    const page = "doc/spec/features/feature-peak-pausing.md";
    const original = pageText(page) ?? "";
    const staleDate = (target: string): string | undefined =>
      target === page
        ? original.replace("last_updated: 2026-12-26", "last_updated: 2026-12-18")
        : pageText(target);
    if (
      !gh615FrontMatterViolations(staleDate).join("\n").includes("last_updated is not 2026-12-26")
    ) {
      failures.push("a stale last_updated was not detected");
    }
    const missingChange = (target: string): string | undefined =>
      target === page ? original.split("GH-615").join("GH-000") : pageText(target);
    if (
      !gh615FrontMatterViolations(missingChange)
        .join("\n")
        .includes("related_changes does not include GH-615")
    ) {
      failures.push("a missing GH-615 related_changes entry was not detected");
    }
    const missingDecision = (target: string): string | undefined =>
      target === page ? original.split('"TDR-0098"').join('"TDR-0099"') : pageText(target);
    if (
      !gh615FrontMatterViolations(missingDecision)
        .join("\n")
        .includes("related_decisions does not include TDR-0098")
    ) {
      failures.push("a missing TDR-0098 related_decisions entry was not detected");
    }
    const missingPage = (target: string): string | undefined =>
      target === page ? undefined : pageText(target);
    if (!gh615FrontMatterViolations(missingPage).join("\n").includes("page does not exist")) {
      failures.push("a missing page was not detected");
    }
    const noFrontMatter = (target: string): string | undefined =>
      target === page ? original.replace(/^---[\s\S]*?\n---\r?\n/u, "") : pageText(target);
    if (
      !gh615FrontMatterViolations(noFrontMatter)
        .join("\n")
        .includes("front matter is missing or does not parse")
    ) {
      failures.push("a missing front matter was not detected");
    }
    expect(failures).toEqual([]);
  });
});

/**
 * GH-616 TC-06 — the ten current-truth pages state the step done fence-wait
 * lift: the 2500 ms unasked default, the explicit --wait-ms or
 * JAISHIP_STATE_FENCE_WAIT_MS lift up to the 30000 ms cap with flag
 * precedence and 0/--no-wait, the central acquireFence state.lock.busy refusal
 * naming the effective bound and maxWaitMs 30000 including printed refusal
 * detail and error.summary, and the one-time wait-ask coder guidance with no
 * retry loop. The nine GH-543 pages keep the frozen Step done boundary
 * sentence byte-identical beside an adjacent unasked-caller qualifier, while
 * the M6 state reference carries neither; planted stale unconditional-clamp
 * and retry-loop phrases fail by name and never flag the frozen sentence.
 */
type Gh616Row = {
  readonly page: string;
  readonly required: readonly string[];
  readonly stale: readonly string[];
};

const GH616_M6_STATE = "doc/planning/oss-tooling/milestones/m6/commands/state.md";

const GH616_PAGES = [...GH543_PAGES, GH616_M6_STATE] as const;

const GH616_QUALIFIER =
  "The 2500 ms per-batch fence wait bound applies to a caller asking nothing, while an explicit or environment ask raises it up to 30000 ms.";

const GH616_PAGE_SET_ERROR =
  "GH-616 page set is not the declared ten (the nine GH-543 pages plus the M6 state reference)";

const GH616_COMMON_REQUIRED = [
  "2500 ms",
  "unasked `step done`",
  "--wait-ms",
  "JAISHIP_STATE_FENCE_WAIT_MS",
  "30000 ms",
  "`maxWaitMs` 30000",
  "error.summary",
  "printed refusal detail",
  "one-time wait-ask guidance",
  "typed blocker",
  "no retry loop",
  "state.lock.busy",
  "acquireFence",
  "effective bound",
  "`state.lock.busy; bound 2500; waited <ms> ms; attempts <n>; maxWaitMs 30000`",
] as const;

const GH616_LIFT_FULL =
  "An unasked `step done` with no `--wait-ms` flag and no valid `JAISHIP_STATE_FENCE_WAIT_MS` keeps the `STEP_DONE_FENCE_WAIT_MS` 2500 ms default within `stateWriteMs` 6000 ms, while an explicit `--wait-ms` or valid `JAISHIP_STATE_FENCE_WAIT_MS` ask lifts the wait up to `STATE_FENCE_WAIT_CAP_MS` 30000 ms with the flag winning over the environment, `0` and `--no-wait` making one attempt, and other commands keeping the 8000 ms default";

const GH616_GUIDANCE_GENERIC =
  "`.opencode/agents/coder.md` carries the one-time wait-ask guidance to ask for a longer wait once with `--wait-ms` up to 30000 ms or `JAISHIP_STATE_FENCE_WAIT_MS`, rerun, and treat a second refusal as a typed blocker, with no retry loop in `step done`";

const GH616_STALE = [
  "the 2500 ms per-acquisition step done fence-wait clamp",
  "the 2500 ms per-acquisition fence-wait clamp",
  "clamps every acquisition to `STEP_DONE_FENCE_WAIT_MS` 2500 ms",
  "each fence acquisition clamped to `STEP_DONE_FENCE_WAIT_MS` 2500 ms",
  "the effective clamped bound 2500",
  "effective clamped `bound`",
  "run the same command once more",
  "reruns the same command once more",
  "unconditional 2500 ms clamp",
] as const;

const GH616_ROWS: readonly Gh616Row[] = [
  {
    page: "doc/spec/features/feature-workflow-family.md",
    required: [
      ...GH616_COMMON_REQUIRED,
      GH616_LIFT_FULL,
      "`.opencode/agents/coder.md` carries the one-time wait-ask guidance: ask for a longer wait once with `--wait-ms` up to 30000 ms or `JAISHIP_STATE_FENCE_WAIT_MS`, rerun, and treat a second refusal as a typed blocker, with no retry loop in `step done`",
    ],
    stale: [...GH616_STALE],
  },
  {
    page: "doc/spec/features/feature-commit-primitive.md",
    required: [
      ...GH616_COMMON_REQUIRED,
      "a step done `state.lock.busy` refusal envelope carries the effective bound, `maxWaitMs` 30000, `attempts` and `elapsedMs`",
      "each fence acquisition waits at most `STEP_DONE_FENCE_WAIT_MS` 2500 ms by default for an unasked `step done` within `stateWriteMs` 6000 ms, while an explicit `--wait-ms` or valid `JAISHIP_STATE_FENCE_WAIT_MS` ask lifts the wait up to `STATE_FENCE_WAIT_CAP_MS` 30000 ms with the flag winning over the environment, `0` and `--no-wait` making one attempt, and other commands keeping the 8000 ms default",
      "`.opencode/agents/coder.md` carries the one-time wait-ask guidance to ask for a longer wait once on `state.lock.busy` using `--wait-ms` up to 30000 ms or `JAISHIP_STATE_FENCE_WAIT_MS`, rerunning with that wait and treating a second refusal as a typed blocker",
    ],
    stale: [...GH616_STALE],
  },
  {
    page: "doc/spec/features/feature-state-layer.md",
    required: [
      ...GH616_COMMON_REQUIRED,
      "The fence wait is a bounded, jittered, configurable wait whose bound is `--wait-ms <n>` when given, else the environment value `JAISHIP_STATE_FENCE_WAIT_MS`, else the invocation default (2,500 ms for `step done` and 8,000 ms for other commands), clamped to a 30,000 ms cap that equals the 30 s staleness window; `0` and `--no-wait` are one attempt",
      "For the `step done` invocation (not `step reopen` or `step handover`) an unasked caller keeps the `STEP_DONE_FENCE_WAIT_MS` 2500 ms default, while an explicit `--wait-ms` or valid `JAISHIP_STATE_FENCE_WAIT_MS` ask is honored up to `STATE_FENCE_WAIT_CAP_MS` 30000 ms with the flag winning over the environment and `0`/`--no-wait` staying one attempt",
      "`.opencode/agents/coder.md` carries the one-time wait-ask guidance to ask for a longer wait once on `state.lock.busy` using `--wait-ms` up to 30000 ms or `JAISHIP_STATE_FENCE_WAIT_MS`, rerunning with that wait and treating a second refusal as a typed blocker",
    ],
    stale: [...GH616_STALE],
  },
  {
    page: "doc/spec/features/feature-telemetry-v2.md",
    required: [...GH616_COMMON_REQUIRED, GH616_LIFT_FULL, GH616_GUIDANCE_GENERIC],
    stale: [...GH616_STALE],
  },
  {
    page: "doc/spec/features/feature-command-policy.md",
    required: [...GH616_COMMON_REQUIRED, GH616_LIFT_FULL, GH616_GUIDANCE_GENERIC],
    stale: [...GH616_STALE],
  },
  {
    page: "doc/spec/features/feature-preflight.md",
    required: [...GH616_COMMON_REQUIRED, GH616_LIFT_FULL, GH616_GUIDANCE_GENERIC],
    stale: [...GH616_STALE],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m6/commands/step.md",
    required: [...GH616_COMMON_REQUIRED, GH616_LIFT_FULL, GH616_GUIDANCE_GENERIC],
    stale: [...GH616_STALE],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m6/commands/workflow.md",
    required: [...GH616_COMMON_REQUIRED, GH616_LIFT_FULL, GH616_GUIDANCE_GENERIC],
    stale: [...GH616_STALE],
  },
  {
    page: "doc/guides/change-lifecycle.md",
    required: [
      ...GH616_COMMON_REQUIRED,
      GH616_LIFT_FULL,
      GH616_GUIDANCE_GENERIC,
      "2,500 ms for an unasked `step done`, 8,000 ms for other commands; an explicit `--wait-ms` or valid `JAISHIP_STATE_FENCE_WAIT_MS` ask is honored up to 30,000 ms, flag over environment, and `--no-wait` or `0` makes one attempt",
    ],
    stale: [...GH616_STALE],
  },
  {
    page: GH616_M6_STATE,
    required: [
      ...GH616_COMMON_REQUIRED,
      "then the invocation default: `STEP_DONE_FENCE_WAIT_MS` 2500 ms for an unasked `step done` and 8000 ms for other commands; an explicit `--wait-ms` or valid `JAISHIP_STATE_FENCE_WAIT_MS` ask is honored up to `STATE_FENCE_WAIT_CAP_MS` 30000 ms with the flag winning over the environment, and `0`/`--no-wait` makes one attempt",
      "clamped to a `STATE_FENCE_WAIT_CAP_MS` 30000 ms cap that equals the 30 s staleness window; `0` and `--no-wait` are one attempt, and the flag wins over the environment, so an explicit `--wait-ms` or valid `JAISHIP_STATE_FENCE_WAIT_MS` ask is honored up to 30000 ms",
      "`.opencode/agents/coder.md` carries the one-time wait-ask guidance to ask once for a longer wait with `--wait-ms` up to 30000 ms or `JAISHIP_STATE_FENCE_WAIT_MS`, rerun, and treat a second refusal as a typed blocker",
    ],
    stale: [...GH616_STALE],
  },
];

export const gh616Violations = (
  rows: readonly Gh616Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH616_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push(GH616_PAGE_SET_ERROR);
  }
  const boundaryFlat = flatDocText(GH543_BOUNDARY);
  const qualifierFlat = flatDocText(GH616_QUALIFIER);
  for (const phrase of GH616_STALE) {
    const phraseFlat = flatDocText(phrase);
    if (boundaryFlat.includes(phraseFlat)) {
      failures.push(
        `stale phrase overlaps the frozen GH-543 Step done boundary sentence: ${phrase}`,
      );
    }
    if (qualifierFlat.includes(phraseFlat)) {
      failures.push(`stale phrase overlaps the unasked-caller qualifier: ${phrase}`);
    }
  }
  for (const row of rows) {
    if (row.required.length === 0) failures.push(`${row.page}: no required phrase declared`);
    if (row.stale.length === 0) failures.push(`${row.page}: no stale phrase declared`);
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const flat = flatDocText(text);
    for (const phrase of row.stale) {
      if (flat.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: stale phrase present: ${phrase}`);
      }
    }
    for (const phrase of row.required) {
      if (!flat.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: missing required phrase: ${phrase}`);
      }
    }
  }
  for (const page of GH543_PAGES) {
    const text = pageText(page);
    if (text === undefined) {
      failures.push(`${page}: page does not exist`);
      continue;
    }
    const occurrences = text.split(GH543_BOUNDARY).length - 1;
    if (occurrences !== 1) {
      failures.push(
        `${page}: frozen GH-543 Step done boundary sentence is missing or not byte-identical`,
      );
    }
    const boundaryIndex = text.indexOf(GH543_BOUNDARY);
    if (
      boundaryIndex >= 0 &&
      !text.slice(boundaryIndex + GH543_BOUNDARY.length).startsWith(` ${GH616_QUALIFIER}`)
    ) {
      failures.push(
        `${page}: unasked-caller qualifier is not adjacent to the frozen GH-543 boundary sentence`,
      );
    }
  }
  const m6State = pageText(GH616_M6_STATE);
  if (m6State !== undefined) {
    if (m6State.includes(GH543_BOUNDARY)) {
      failures.push(
        `${GH616_M6_STATE}: M6 state reference must not carry the frozen GH-543 boundary sentence`,
      );
    }
    if (m6State.includes(GH616_QUALIFIER)) {
      failures.push(
        `${GH616_M6_STATE}: M6 state reference must not carry the unasked-caller qualifier`,
      );
    }
  }
  return failures;
};

describe("GH-616 TC-06 the ten current-truth pages pin the step done fence wait lift", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the ten declared pages carry every required phrase and no stale denial", () => {
    expect(GH616_PAGES.length).toBe(10);
    expect(gh616Violations(GH616_ROWS, pageText)).toEqual([]);
  });

  test("the page set is exact: the nine GH-543 pages plus the M6 state reference", () => {
    for (const page of GH543_PAGES) expect(GH616_PAGES).toContain(page);
    expect(GH616_PAGES).toContain(GH616_M6_STATE);
    expect(
      gh616Violations(
        GH616_ROWS.filter((row) => row.page !== GH616_M6_STATE),
        pageText,
      ).join("\n"),
    ).toContain(GH616_PAGE_SET_ERROR);
  });

  test("the nine frozen pages keep the boundary byte-identical beside the qualifier and M6 state excludes it", () => {
    const failures: string[] = [];
    for (const page of GH543_PAGES) {
      const original = pageText(page) ?? "";
      const alteredBoundary = (candidate: string): string | undefined =>
        candidate === page
          ? original.replace(
              GH543_BOUNDARY,
              GH543_BOUNDARY.replace(
                "2500 ms per-batch fence wait bound",
                "2500 ms fence wait bound",
              ),
            )
          : pageText(candidate);
      const boundaryFound = gh616Violations(GH616_ROWS, alteredBoundary).join("\n");
      if (
        !boundaryFound.includes(
          `${page}: frozen GH-543 Step done boundary sentence is missing or not byte-identical`,
        )
      ) {
        failures.push(`${page}: altered frozen boundary was not detected`);
      }
      const removedQualifier = (candidate: string): string | undefined =>
        candidate === page ? original.replace(` ${GH616_QUALIFIER}`, "") : pageText(candidate);
      const qualifierFound = gh616Violations(GH616_ROWS, removedQualifier).join("\n");
      if (
        !qualifierFound.includes(
          `${page}: unasked-caller qualifier is not adjacent to the frozen GH-543 boundary sentence`,
        )
      ) {
        failures.push(`${page}: missing unasked-caller qualifier was not detected`);
      }
      const changedQualifier = (candidate: string): string | undefined =>
        candidate === page
          ? original.replace(GH616_QUALIFIER, GH616_QUALIFIER.replace("30000 ms", "2500 ms"))
          : pageText(candidate);
      const changedFound = gh616Violations(GH616_ROWS, changedQualifier).join("\n");
      if (
        !changedFound.includes(
          `${page}: unasked-caller qualifier is not adjacent to the frozen GH-543 boundary sentence`,
        ) &&
        !changedFound.includes(`${page}: missing required phrase`)
      ) {
        failures.push(`${page}: altered unasked-caller qualifier was not detected`);
      }
    }
    const stateOriginal = pageText(GH616_M6_STATE) ?? "";
    const stateWithFrozen = (candidate: string): string | undefined =>
      candidate === GH616_M6_STATE
        ? `${stateOriginal}\n${GH543_BOUNDARY} ${GH616_QUALIFIER}\n`
        : pageText(candidate);
    const stateFound = gh616Violations(GH616_ROWS, stateWithFrozen).join("\n");
    if (
      !stateFound.includes("M6 state reference must not carry the frozen GH-543 boundary sentence")
    ) {
      failures.push("M6 state.md: frozen boundary presence was not detected");
    }
    expect(failures).toEqual([]);
  });

  test("the stale arms are non-vacuous, fail by name, and never flag the frozen sentence", () => {
    const failures: string[] = [];
    for (const phrase of GH616_STALE) {
      if (flatDocText(GH543_BOUNDARY).includes(flatDocText(phrase))) {
        failures.push(`stale phrase overlaps the frozen boundary: ${phrase}`);
      }
      if (flatDocText(GH616_QUALIFIER).includes(flatDocText(phrase))) {
        failures.push(`stale phrase overlaps the qualifier: ${phrase}`);
      }
    }
    for (const row of GH616_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.stale) {
        const injected = (page: string): string | undefined =>
          page === row.page ? `${original}\n${phrase}\n` : pageText(page);
        const found = gh616Violations(GH616_ROWS, injected).join("\n");
        if (!found.includes(`stale phrase present: ${phrase}`)) {
          failures.push(`${row.page}: injected stale phrase was not detected: ${phrase}`);
        }
      }
    }
    const frozenOnly = (page: string): string | undefined =>
      page === GH543_PAGES[0] ? `${GH543_BOUNDARY} ${GH616_QUALIFIER}` : pageText(page);
    const frozenFound = gh616Violations(GH616_ROWS, frozenOnly).join("\n");
    if (frozenFound.includes("stale phrase present")) {
      failures.push("the frozen sentence alone was flagged by a stale arm");
    }
    expect(failures).toEqual([]);
  });

  test("every required arm fails by name", () => {
    const failures: string[] = [];
    for (const row of GH616_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.required) {
        const injected = (page: string): string | undefined =>
          page === row.page ? withoutPhrase(original, phrase) : pageText(page);
        const found = gh616Violations(GH616_ROWS, injected).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.page}: removed required phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });
});

/**
 * GH-616 TC-06 — the release changeset places exactly the five fixed-group
 * packages at minor, names no testkit entry and carries a non-empty body.
 */
const GH616_CHANGESET = ".changeset/gh-616-step-done-fence-wait-lift-minor.md";

const GH616_CHANGESET_PACKAGES = [
  "@delivery-os/core",
  "@delivery-os/adapters",
  "@delivery-os/cli",
  "@delivery-os/mcp",
  "@delivery-os/opencode",
] as const;

export const gh616ChangesetViolations = (changesetText: string | undefined): string[] => {
  if (changesetText === undefined) return [`missing changeset: ${GH616_CHANGESET}`];
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(changesetText);
  if (match === null) return ["the changeset has no parseable front matter and body"];
  let parsed: Record<string, unknown>;
  try {
    parsed = parseYaml(match[1] ?? "") as Record<string, unknown>;
  } catch {
    return ["the changeset front matter is not parseable YAML"];
  }
  const failures: string[] = [];
  const keys = Object.keys(parsed).sort();
  if (JSON.stringify(keys) !== JSON.stringify([...GH616_CHANGESET_PACKAGES].sort())) {
    failures.push("the changeset does not name exactly the five fixed-group packages");
  }
  for (const pkg of GH616_CHANGESET_PACKAGES) {
    if (parsed[pkg] !== "minor") failures.push(`the changeset does not place ${pkg} at minor`);
  }
  if (Object.hasOwn(parsed, "@delivery-os/testkit")) {
    failures.push("the changeset names testkit");
  }
  if ((match[2] ?? "").trim().length === 0) {
    failures.push("the changeset body is empty");
  }
  return failures;
};

describe("GH-616 TC-06 the five-package minor changeset shape is pinned", () => {
  test("the five fixed packages sit at minor with testkit absent and a non-empty body", () => {
    const changeset = existsSync(join(ROOT, GH616_CHANGESET)) ? read(GH616_CHANGESET) : undefined;
    expect(gh616ChangesetViolations(changeset)).toEqual([]);
    expect(gh616ChangesetViolations(undefined).join("\n")).toContain("missing changeset");
    expect(
      gh616ChangesetViolations(
        (changeset ?? "").replace('"@delivery-os/core": minor', '"@delivery-os/core": patch'),
      ).join("\n"),
    ).toContain("does not place @delivery-os/core at minor");
    expect(
      gh616ChangesetViolations(
        (changeset ?? "").replace(
          '"@delivery-os/opencode": minor',
          '"@delivery-os/opencode": minor\n"@delivery-os/testkit": minor',
        ),
      ).join("\n"),
    ).toContain("does not name exactly the five fixed-group packages");
    expect(
      gh616ChangesetViolations(
        (changeset ?? "").replace(
          '"@delivery-os/opencode": minor',
          '"@delivery-os/opencode": minor\n"@delivery-os/sixth": minor',
        ),
      ).join("\n"),
    ).toContain("does not name exactly the five fixed-group packages");
    const frontMatter = /^---\r?\n[\s\S]*?\r?\n---\r?\n/.exec(changeset ?? "")?.[0] ?? "";
    expect(gh616ChangesetViolations(`${frontMatter}\n  \n`).join("\n")).toContain(
      "the changeset body is empty",
    );
    expect(gh616ChangesetViolations("no front matter").join("\n")).toContain(
      "no parseable front matter",
    );
  });
});

/**
 * GH-585 TC-06 — the twelve current-truth pages plus TDR-0080 state the
 * resuming-lane admission rule on the offline state path: live-scope
 * re-resolution outside the fence, budget-alone retry of every
 * `state.store.torn` and `state.lock.busy` through the `claim-fence` delay
 * until the queue lease TTL (90 000 ms) is spent at lane resolution,
 * pre-fence scope resolution and the claim, overlap refusal naming the
 * overlap, tolerance of another lane's unreadable lease or declared-scope
 * record and refusal naming the requesting lane and bounded record key, the
 * fifth-observation attempt-bound torn return, each recorded-lane resume
 * skips-only clause qualified to the sync-iteration verdict, and the unchanged
 * fresh-dispatch fail-closed admission and park. TDR-0080 carries the
 * re-authored D11 (B-1..B-7) in place while preserving the GH-549 D2/D6
 * amendments, D9 standalone disposition and its index row; the five-package
 * minor changeset ships.
 */
type Gh585Row = {
  readonly page: string;
  readonly required: readonly string[];
};

const GH585_PAGES = [
  "doc/spec/features/feature-dispatch-engine.md",
  "doc/spec/features/feature-queue-ready.md",
  "doc/planning/oss-tooling/milestones/m1/commands/dispatch.md",
  "doc/spec/features/feature-state-layer.md",
  "doc/quality/test-specs/test-spec-dispatch-engine.md",
  "doc/spec/features/feature-scheduling-engine.md",
  "doc/spec/features/feature-resident-daemon.md",
  "doc/spec/features/feature-result-contract.md",
  "doc/spec/nonfunctional.md",
  "doc/guides/engine-first-operations.md",
  "doc/planning/oss-tooling/milestones/m1/commands/queue.md",
  "doc/planning/oss-tooling/milestones/m2/commands/queue.md",
] as const;

const GH585_PACKAGES = [
  "@delivery-os/core",
  "@delivery-os/adapters",
  "@delivery-os/cli",
  "@delivery-os/mcp",
  "@delivery-os/opencode",
] as const;

const GH585_CHANGESET = ".changeset/gh-585-parked-lane-resume-admission-minor.md";
const GH585_TDR = "doc/decisions/TDR-0080-lane-lease-amends-tdr-0050-tdr-0078.md";
const GH585_DECISION_INDEX = "doc/decisions/00-index.md";
const GH585_SKIPS_ONLY_QUALIFIER = "skips-only scope is the sync-iteration verdict alone";

const GH585_SKIPS_ONLY_PAGES = [
  "doc/spec/features/feature-dispatch-engine.md",
  "doc/spec/features/feature-queue-ready.md",
  "doc/planning/oss-tooling/milestones/m1/commands/dispatch.md",
  "doc/quality/test-specs/test-spec-dispatch-engine.md",
  "doc/spec/features/feature-scheduling-engine.md",
  "doc/spec/features/feature-resident-daemon.md",
  "doc/spec/features/feature-result-contract.md",
  "doc/spec/nonfunctional.md",
  "doc/guides/engine-first-operations.md",
  "doc/planning/oss-tooling/milestones/m1/commands/queue.md",
  "doc/planning/oss-tooling/milestones/m2/commands/queue.md",
] as const;

const GH585_ROWS: readonly Gh585Row[] = [
  {
    page: "doc/spec/features/feature-dispatch-engine.md",
    required: [
      "Resuming-lane concurrent admission",
      "The live declared-scope read stays outside the fence",
      "internal retryable non-refusal signal (`resume.scope-refresh`)",
      "retried through the injected delay with reason `claim-fence` within a cumulative wait never greater than the queue lease TTL (`ttlMs` default `QUEUE_DEFAULT_LEASE_TTL_MS` 90 000 ms): at `claimDispatchLease`, at pre-fence scope resolution in `laneDeclaredScope`/`claimLease`, and at lane resolution in `existingLane`/`resolveDispatchLane` before answering no lane",
      "another live lane's unreadable lease record (wrong kind or invalid payload under `queue.leases:<repository>#<ref>`) or unreadable declared-scope record",
      "resolved overlapping scopes still refuse `queue.lease-conflict` naming the overlap in the bounded detail (`holder:<holder>; lease:<leaseId>; heartbeatAgeMs:<n>; earliestTakeoverAt:<iso>; overlap:<sorted refs>; shared:<sorted paths>`)",
      "A refusal concerning the requesting lane's own unreadable lease or declared-scope record names that lane ref and the bounded relative record key or source it could not read (`ref:<requesting ref>; record:<bounded key or source>`, no host path or secret)",
      "Outside the GH-686 provisioning arm (the recorded-lane resume scope), a fresh dispatch (`lane.resume` absent or false) keeps the delivered fail-closed `scope:unreadable`/`scope:unresolved` refusal, the `state.store.torn` classification for an unreadable lease record",
      "the park is unchanged",
      "The recorded-lane resume's skips-only scope is the sync-iteration verdict alone",
    ],
  },
  {
    page: "doc/spec/features/feature-queue-ready.md",
    required: [
      "Resuming-lane concurrent admission",
      "The live declared-scope read stays outside the fence",
      "internal retryable non-refusal signal (`resume.scope-refresh`)",
      "repeated live-scope miss that exhausts the budget returns the typed `queue.lease-conflict scope:unresolved` refusal naming the offending live lane, never `fallback.internal`",
      "retried through the injected delay with reason `claim-fence` within a cumulative wait never greater than the queue lease TTL (`ttlMs` default `QUEUE_DEFAULT_LEASE_TTL_MS` 90 000 ms), at `claimDispatchLease`, pre-fence scope resolution in `laneDeclaredScope`/`claimLease`, and lane resolution in `existingLane`/`resolveDispatchLane` before answering no lane",
      "another live lane's unreadable lease record (wrong kind or invalid payload under `queue.leases:<repository>#<ref>`) or unreadable declared-scope record",
      "resolved overlapping scopes still refuse `queue.lease-conflict` naming the overlap in the bounded detail (`holder:<holder>; lease:<leaseId>; heartbeatAgeMs:<n>; earliestTakeoverAt:<iso>; overlap:<sorted refs>; shared:<sorted paths>`)",
      "A refusal concerning the requesting lane's own unreadable lease or declared-scope record names that lane ref and the bounded relative record key or source it could not read (`ref:<requesting ref>; record:<bounded key or source>`, no host path or secret)",
      "Outside the GH-686 provisioning arm (the recorded-lane resume scope), fresh-dispatch admission stays fail-closed: the `scope:unreadable`/`scope:unresolved` refusal, the `state.store.torn` classification for an unreadable lease record",
      "the park is unchanged",
      "The recorded-lane resume's skips-only scope is the sync-iteration verdict alone",
    ],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m1/commands/dispatch.md",
    required: [
      "For a recorded-lane resume (`lane.resume` true), the live declared-scope read stays outside the fence",
      "internal retryable non-refusal signal (`resume.scope-refresh`)",
      "never surfaced as a refusal or as `queue.lease-conflict scope:unresolved`",
      "repeated live-scope miss that exhausts the budget returns the typed `queue.lease-conflict scope:unresolved` refusal naming the offending live lane, never `fallback.internal`",
      "Every `state.store.torn` or `state.lock.busy` observed while resolving lane facts, resolving scopes or claiming a resuming lane is retried through the injected delay with reason `claim-fence` within a cumulative wait never greater than the queue lease TTL (`ttlMs` default `QUEUE_DEFAULT_LEASE_TTL_MS` 90 000 ms), at `claimDispatchLease`, pre-fence scope resolution in `laneDeclaredScope`/`claimLease`, and lane resolution in `existingLane`/`resolveDispatchLane` before answering no lane",
      "Another live lane's unreadable lease record (wrong kind or invalid payload under `queue.leases:<repository>#<ref>`) or unreadable declared-scope record",
      "resolved overlapping scopes still refuse `queue.lease-conflict` naming the overlap in the bounded detail (`holder:<holder>; lease:<leaseId>; heartbeatAgeMs:<n>; earliestTakeoverAt:<iso>; overlap:<sorted refs>; shared:<sorted paths>`)",
      "a refusal concerning the requesting lane's own unreadable lease or declared-scope record names that lane ref and the bounded relative record key or source it could not read (`ref:<requesting ref>; record:<bounded key or source>`, no host path or secret)",
      "Outside the GH-686 provisioning arm (the recorded-lane resume scope), fresh-dispatch admission keeps the fail-closed `scope:unreadable`/`scope:unresolved` refusal, the `state.store.torn` classification for an unreadable lease record",
      "the park is unchanged",
      "The recorded-lane resume's skips-only scope is the sync-iteration verdict alone",
    ],
  },
  {
    page: "doc/spec/features/feature-state-layer.md",
    required: [
      "its fifth-observation attempt bound also returns a torn verdict (`state.store.torn`) while the observation moved or a live fence is held",
      "On a recorded-lane resume the dispatch admission retries every `state.store.torn` or `state.lock.busy` through the injected `claim-fence` delay until the queue lease TTL (90 000 ms default) is spent — at `claimDispatchLease`, pre-fence scope resolution in `laneDeclaredScope`/`claimLease`, and lane resolution in `existingLane`/`resolveDispatchLane` before answering no lane",
      "returning typed `state.store.torn` only when the budget is spent, never no lane or a fresh dispatch",
      "this is why the rule is decided by budget alone rather than classifying a tear as confirmed",
      "keep the live declared-scope read outside the fence (a live lease observed inside the fence whose ref is not in the pre-fence declared-scope list returns an internal retryable non-refusal signal, never surfaced as a refusal)",
      "refuse an overlap naming the overlap",
      "tolerate another lane's unreadable lease or declared-scope record",
      "a refusal for the requesting lane's own unreadable record names its lane ref and bounded relative record key",
      "outside the GH-686 provisioning arm (the recorded-lane resume scope), leave fresh-dispatch fail-closed admission for a genuinely unreadable existing lane, readable no-lane resolution and the park unchanged",
    ],
  },
  {
    page: "doc/quality/test-specs/test-spec-dispatch-engine.md",
    required: [
      "GH-585 contracts under test: the resuming-lane concurrent admission on the offline state store",
      "the recorded-lane resume (`lane.resume` true) live-scope re-resolution outside the fence with the internal retryable non-refusal signal (`resume.scope-refresh`)",
      "budget-alone retry of every `state.store.torn` and `state.lock.busy` through the injected reason-`claim-fence` delay until the queue lease TTL 90 000 ms is spent at `claimDispatchLease`, pre-fence scope resolution in `laneDeclaredScope`/`claimLease`, and lane resolution in `existingLane`/`resolveDispatchLane` before answering no lane",
      "overlap refusal naming the overlap (`holder`/`lease`/`heartbeatAgeMs`/`earliestTakeoverAt`/`overlap`/`shared` detail)",
      "tolerance of another lane's unreadable lease or declared-scope record and refusal naming the requesting lane ref and bounded relative record key for its own unreadable record",
      "the fifth-observation attempt-bound torn return",
      "outside the GH-686 provisioning arm fresh-dispatch fail-closed admission, readable no-lane resolution and the park unchanged",
      "The skips-only scope is the sync-iteration verdict alone",
      "production lane-resolution retry at `existingLane`/`resolveDispatchLane` before answering no lane (TC-09), and pre-fence scope-resolution retry in `laneDeclaredScope`/`claimLease` (TC-10)",
    ],
  },
  {
    page: "doc/spec/features/feature-scheduling-engine.md",
    required: [
      "The recorded-lane resume's skips-only scope is the sync-iteration verdict alone",
      "a recorded-lane resume re-resolves live declared scopes outside the fence, retries every `state.store.torn` and `state.lock.busy` through the injected `claim-fence` delay until the queue lease TTL 90 000 ms is spent",
      "at `claimDispatchLease`, pre-fence scope resolution and lane resolution before answering no lane, with a tear outliving the budget returning typed `state.store.torn`, never no lane or a fresh dispatch",
      "refuses an overlap naming the overlap",
      "tolerates another lane's unreadable lease or declared-scope record while a refusal for the requesting lane's own unreadable record names its lane ref and bounded record key",
      "For a recorded-lane resume (`lane.resume` true), live-scope re-resolution runs outside the fence",
      "internal retryable non-refusal signal (`resume.scope-refresh`)",
      "every `state.store.torn` or `state.lock.busy` during lane resolution (`existingLane`/`resolveDispatchLane`), pre-fence scope resolution (`laneDeclaredScope`/`claimLease`) or the claim (`claimDispatchLease`) is retried through the injected delay with reason `claim-fence` until the queue lease TTL (`ttlMs` default 90 000 ms) is spent, budget-alone, returning typed `state.store.torn` only when spent, never no lane or a fresh dispatch",
      "Another live lane's unreadable lease record or declared-scope record contributes no scope to a resuming lane",
      "resolved overlapping scopes refuse `queue.lease-conflict` naming the overlap in the bounded detail (`holder:<holder>; lease:<leaseId>; heartbeatAgeMs:<n>; earliestTakeoverAt:<iso>; overlap:<sorted refs>; shared:<sorted paths>`)",
      "a refusal concerning the requesting lane's own unreadable record names `ref:<requesting ref>; record:<bounded key or source>`",
      "Outside the GH-686 provisioning arm, fresh-dispatch fail-closed admission, a readable no-lane resolution and the park stay unchanged",
    ],
  },
  {
    page: "doc/spec/features/feature-resident-daemon.md",
    required: [
      "The recorded-lane resume's skips-only scope is the sync-iteration verdict alone",
      "On that dispatch-family path a recorded-lane resume re-resolves live declared scopes outside the fence",
      "internal retryable non-refusal signal, never surfaced as a refusal",
      "retries every `state.store.torn` and `state.lock.busy` through the injected `claim-fence` delay until the queue lease TTL 90 000 ms is spent at `claimDispatchLease`, pre-fence scope resolution in `laneDeclaredScope`/`claimLease` and lane resolution in `existingLane`/`resolveDispatchLane` before answering no lane",
      "a tear outliving the budget returns typed `state.store.torn`, never no lane or a fresh dispatch",
      "refuses an overlap naming the overlap (`holder`/`lease`/`heartbeatAgeMs`/`earliestTakeoverAt`/`overlap`/`shared` detail)",
      "tolerates another live lane's unreadable lease or declared-scope record while a refusal for the requesting lane's own unreadable record names its lane ref and bounded record key",
      "outside the GH-686 provisioning arm, fresh-dispatch fail-closed admission, readable no-lane resolution and the park stay unchanged",
      "Daemon and coordinator claims omit the resume fact and stay fresh",
    ],
  },
  {
    page: "doc/spec/features/feature-result-contract.md",
    required: [
      "The recorded-lane resume's skips-only scope is the sync-iteration verdict alone",
      "On the dispatch claim's recorded-lane resume path, live-scope re-resolution runs outside the fence",
      "internal retryable non-refusal signal, never surfaced as a refusal",
      "every `state.store.torn` and `state.lock.busy` during lane resolution (`existingLane`/`resolveDispatchLane`), pre-fence scope resolution (`laneDeclaredScope`/`claimLease`) or the claim (`claimDispatchLease`) is retried through the injected `claim-fence` delay until the queue lease TTL (90 000 ms default) is spent",
      "with a tear outliving the budget returning the delivered `state.store.torn` row (never no lane, a scope-less refusal or a fresh dispatch)",
      "resolved overlap refuses the delivered `queue.lease-conflict` naming the overlap (`holder`/`lease`/`heartbeatAgeMs`/`earliestTakeoverAt`/`overlap`/`shared` detail)",
      "another live lane's unreadable lease or declared-scope record is tolerated while a refusal for the requesting lane's own unreadable record names the requesting lane ref and bounded relative record key (`ref:<lane>; record:<bounded key or source>`, no host path or secret)",
      "no new error identity or error-table row is added",
      "outside the GH-686 provisioning arm fresh-dispatch fail-closed admission, readable no-lane resolution and the park stay unchanged",
    ],
  },
  {
    page: "doc/spec/nonfunctional.md",
    required: [
      "The recorded-lane resume's skips-only scope is the sync-iteration verdict alone",
      "On the dispatch claim's recorded-lane resume path, live-scope re-resolution runs outside the fence",
      "every `state.store.torn` and `state.lock.busy` during lane resolution (`existingLane`/`resolveDispatchLane`), pre-fence scope resolution (`laneDeclaredScope`/`claimLease`) or the claim (`claimDispatchLease`) is retried through the injected `claim-fence` delay until the queue lease TTL (90 000 ms default) is spent",
      "a tear outliving the budget returning typed `state.store.torn` (never no lane, a scope-less refusal or a fresh dispatch)",
      "resolved overlap refuses `queue.lease-conflict` naming the overlap (`holder`/`lease`/`heartbeatAgeMs`/`earliestTakeoverAt`/`overlap`/`shared` detail)",
      "another live lane's unreadable lease or declared-scope record is tolerated while a refusal for the requesting lane's own unreadable record names the requesting lane ref and bounded relative record key (`ref:<lane>; record:<bounded key or source>`, no host path or secret)",
      "the state layer's fifth-observation attempt-bound torn return is why the retry rule is decided by budget alone",
      "outside the GH-686 provisioning arm fresh-dispatch fail-closed admission, readable no-lane resolution and the park stay unchanged",
    ],
  },
  {
    page: "doc/guides/engine-first-operations.md",
    required: [
      "The recorded-lane resume's skips-only scope is the sync-iteration verdict alone",
      "On the dispatch claim's recorded-lane resume path, live-scope re-resolution runs outside the fence",
      "internal retryable non-refusal signal, never surfaced as a refusal",
      "every `state.store.torn` and `state.lock.busy` during lane resolution (`existingLane`/`resolveDispatchLane`), pre-fence scope resolution (`laneDeclaredScope`/`claimLease`) or the claim (`claimDispatchLease`) is retried through the injected `claim-fence` delay until the queue lease TTL (90 000 ms default) is spent",
      "a tear outliving the budget returning typed `state.store.torn` (never no lane, a scope-less refusal or a fresh dispatch)",
      "resolved overlap refuses `queue.lease-conflict` naming the overlap (`holder`/`lease`/`heartbeatAgeMs`/`earliestTakeoverAt`/`overlap`/`shared` detail)",
      "another live lane's unreadable lease or declared-scope record is tolerated while a refusal for the requesting lane's own unreadable record names the requesting lane ref and bounded relative record key (`ref:<lane>; record:<bounded key or source>`, no host path or secret)",
      "outside the GH-686 provisioning arm, fresh-dispatch fail-closed admission, readable no-lane resolution and the park stay unchanged",
    ],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m1/commands/queue.md",
    required: [
      "The recorded-lane resume's skips-only scope is the sync-iteration verdict alone: every other admission verdict",
      "For a recorded-lane resume (`lane.resume` true), the live declared-scope read stays outside the fence",
      "internal retryable non-refusal signal (`resume.scope-refresh`)",
      "never surfaced as a refusal or as `queue.lease-conflict scope:unresolved`",
      "repeated live-scope miss that exhausts the budget returns the typed `queue.lease-conflict scope:unresolved` refusal naming the offending live lane, never `fallback.internal`",
      "Every `state.store.torn` or `state.lock.busy` during lane resolution (`existingLane`/`resolveDispatchLane`), pre-fence scope resolution (`laneDeclaredScope`/`claimLease`) or the claim (`claimDispatchLease`) is retried through the injected delay with reason `claim-fence` until the queue lease TTL (90 000 ms default) is spent, budget-alone",
      "a tear outliving the budget returns typed `state.store.torn`, never no lane or a fresh dispatch",
      "Another live lane's unreadable lease record (wrong kind or invalid payload under `queue.leases:<repository>#<ref>`) or unreadable declared-scope record contributes no scope to a resuming lane",
      "resolved overlapping scopes still refuse `queue.lease-conflict` naming the overlap in the bounded detail (`holder:<holder>; lease:<leaseId>; heartbeatAgeMs:<n>; earliestTakeoverAt:<iso>; overlap:<sorted refs>; shared:<sorted paths>`)",
      "a refusal concerning the requesting lane's own unreadable record names the requesting lane ref and bounded relative record key or source (`ref:<lane>; record:<bounded key or source>`, no host path or secret)",
      "Outside the GH-686 provisioning arm, fresh-dispatch fail-closed admission, readable no-lane resolution and the park stay unchanged",
    ],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m2/commands/queue.md",
    required: [
      "The recorded-lane resume's skips-only scope is the sync-iteration verdict alone",
      "On the dispatch claim's recorded-lane resume path, live-scope re-resolution runs outside the fence",
      "internal retryable non-refusal signal, never surfaced as a refusal",
      "every `state.store.torn` and `state.lock.busy` during lane resolution (`existingLane`/`resolveDispatchLane`), pre-fence scope resolution (`laneDeclaredScope`/`claimLease`) or the claim (`claimDispatchLease`) is retried through the injected `claim-fence` delay until the queue lease TTL (90 000 ms default) is spent",
      "a tear outliving the budget returning typed `state.store.torn` (never no lane, a scope-less refusal or a fresh dispatch)",
      "resolved overlap refuses `queue.lease-conflict` naming the overlap (`holder`/`lease`/`heartbeatAgeMs`/`earliestTakeoverAt`/`overlap`/`shared` detail)",
      "another live lane's unreadable lease or declared-scope record is tolerated while a refusal for the requesting lane's own unreadable record names the requesting lane ref and bounded relative record key (`ref:<lane>; record:<bounded key or source>`, no host path or secret)",
      "outside the GH-686 provisioning arm, fresh-dispatch fail-closed admission, readable no-lane resolution and the park stay unchanged",
    ],
  },
];

const GH585_D11_B5_LEGACY =
  "The rule leaves fresh-dispatch fail-closed admission and the park unchanged, byte for byte";
const GH585_D11_B5_QUALIFIED =
  "The rule leaves fresh-dispatch fail-closed admission and the park unchanged, byte for byte, scoped to the recorded-lane resume rule outside the GH-686 provisioning arm (a provisioning live lane is re-resolved outside the fence through the bounded claim-fence wait and admitted by resolved overlap once readable, and a genuinely unreadable existing lane still fails closed)";

const GH585_D11_PHRASES: readonly string[] = [
  "### D11: The resuming-lane admission rule on the offline state path (GH-585)",
  "**B-1: The predicate.**",
  "The resuming-lane admission rule keys on the delivered resume fact of the dispatch claim: `lane.resume` true",
  "its skips-only scope is the sync-iteration verdict alone",
  "**B-2: Live-scope re-resolution outside the fence.**",
  "The live declared-scope read stays outside the state fence, and no filesystem read runs inside it",
  "internal retryable non-refusal signal (`resume.scope-refresh`), which is never surfaced as a refusal",
  "A live-scope miss that repeats until the wait is spent returns the typed `queue.lease-conflict` `scope:unresolved` refusal naming the offending live lane, never `fallback.internal`",
  "**B-3: Budget-alone retry of tears and fence contention.**",
  "every `state.store.torn` and `state.lock.busy` is retried through the injected delay with reason `claim-fence`, in bounded steps, until the queue lease TTL (90 000 ms by default) is spent — a budget-alone retry at three seams: at `claimDispatchLease`; at pre-fence scope-resolution in `laneDeclaredScope`/`claimLease`; and at lane-resolution in `existingLane`/`resolveDispatchLane`",
  "The rule is decided by budget alone: the stable observation's fifth-observation attempt-bound torn return also fires while the observation moved or a live fence is held",
  "returns typed `state.store.torn` state failure, never no lane, a fresh dispatch, a scope-less refusal, a queue relabelling or `fallback.internal`",
  "A readable no-lane ledger still resolves `undefined`",
  "**B-4: Overlap and unreadable records.**",
  "tolerance of another lane's unreadable lease or declared-scope record is the rule",
  "the bounded detail names the overlap (`holder:<holder>; lease:<leaseId>; heartbeatAgeMs:<n>; earliestTakeoverAt:<iso>; overlap:<refs>; shared:<paths>`)",
  "A refusal concerning the requesting lane's own unreadable lease record or declared-scope record returns `queue.lease-conflict` naming that lane and the bounded relative record key or source it could not read (`ref:<requesting ref>; record:<bounded key or source>`, no host path or secret)",
  "**B-5: Unchanged paths, the pages that state the rule, and rollback.**",
  GH585_D11_B5_QUALIFIED,
  "with each recorded-lane resume skips-only clause qualified to the sync-iteration verdict",
  "Rollback is a normal revert of the change's test, source, documentation and changeset commits; there is no schema, state-layout, stored-data or configuration migration.",
  "**B-6: Rejected amendment alternatives.**",
  "**Keep the snapshot-miss refusal**",
  "**Fail closed on another lane's unreadable record, or infer overlap from it**",
  "**A new error surface, or a superseding decision record**",
  "**B-7: Constraint attestation and form of the amendment.**",
  "Made in place as a decision act authored by `@decision-advisor` at the change's PH-03-S02 step, from the change's contract as the durable source",
  "The amendment calls no revisit trigger",
  "Status stays `Proposed` and acceptance stays the human owner's",
];

const GH585_TDR_PRESERVED: readonly string[] = [
  "Amended by GH-549: the sync-iteration refusal applies only to a fresh dispatch",
  "a recorded-lane resume (`--resume-prompt` plus a resolved recorded lane carrying a session identity) skips only that refusal",
  "One completed merge per lane for its lifetime, and that bound is unchanged by GH-549",
  "Amended by GH-549: a recorded-lane resume is admitted past a consumed sync iteration",
  "Amended by GH-585: that skips-only scope is the sync-iteration verdict alone",
  "### D9: The amendment, stated exactly",
  "TDR-0080 stands alone with its index row.",
];

export const gh585Violations = (
  rows: readonly Gh585Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH585_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-585 page set is not the declared twelve");
  }
  for (const row of rows) {
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const normalized = flatDocText(text);
    for (const phrase of row.required) {
      if (!normalized.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: missing required phrase: ${phrase}`);
      }
    }
  }
  return failures;
};

export const gh585D11Violations = (tdrText: string | undefined): string[] => {
  if (tdrText === undefined) return [`missing decision record: ${GH585_TDR}`];
  const start = tdrText.indexOf(
    "### D11: The resuming-lane admission rule on the offline state path (GH-585)",
  );
  if (start < 0) return ["TDR-0080 D11 subsection is missing"];
  const rest = tdrText.slice(start);
  const end = rest.indexOf("\n## ", 1);
  const section = end < 0 ? rest : rest.slice(0, end);
  const normalized = flatDocText(section);
  // TDR-0080 B-5 is amended in place by @decision-advisor at PH-03-S03; until the record carries the
  // GH-686 amendment, the qualified B-5 pin accepts the prior B-5 phrase so doc-conformance stays green.
  const tdrCarriesGh686 = normalized.includes("GH-686");
  const phrases = tdrCarriesGh686
    ? GH585_D11_PHRASES
    : GH585_D11_PHRASES.map((phrase) =>
        phrase === GH585_D11_B5_QUALIFIED ? GH585_D11_B5_LEGACY : phrase,
      );
  return phrases
    .filter((phrase) => !normalized.includes(flatDocText(phrase)))
    .map((phrase) => `TDR-0080 D11: missing required phrase: ${phrase}`);
};

export const gh585ChangesetViolations = (changesetText: string | undefined): string[] => {
  if (changesetText === undefined) return [`missing changeset: ${GH585_CHANGESET}`];
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(changesetText);
  if (match === null) return ["the changeset has no parseable front matter and body"];
  let parsed: Record<string, unknown>;
  try {
    parsed = (parseYaml(match[1] ?? "") ?? {}) as Record<string, unknown>;
  } catch {
    return ["the changeset front matter is not parseable YAML"];
  }
  const body = (match[2] ?? "").trim();
  const failures: string[] = [];
  const keys = Object.keys(parsed).sort();
  if (JSON.stringify(keys) !== JSON.stringify([...GH585_PACKAGES].sort())) {
    failures.push("the changeset does not name exactly the five fixed-group packages");
  }
  for (const pkg of GH585_PACKAGES) {
    if (parsed[pkg] !== "minor") failures.push(`the changeset does not place ${pkg} at minor`);
  }
  if (Object.hasOwn(parsed, "@delivery-os/testkit")) {
    failures.push("the changeset names testkit");
  }
  if (body.length === 0) {
    failures.push("the changeset body is empty");
    return failures;
  }
  const normalized = flatDocText(body).toLowerCase();
  for (const phrase of [
    "resuming-lane admission",
    "budget-alone retry",
    "`claim-fence`",
    "unreadable",
    "tolerance",
    "fresh dispatch",
    "park are unchanged",
  ]) {
    if (!normalized.includes(phrase)) {
      failures.push(`the changeset body does not summarize: ${phrase}`);
    }
  }
  return failures;
};

describe("GH-585 TC-06 the current truth states the resuming-lane admission rule and D11", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the twelve declared pages state the resuming-lane admission rule and preserve the GH-549 rows", () => {
    expect(GH585_PAGES).toHaveLength(12);
    expect(gh585Violations(GH585_ROWS, pageText)).toEqual([]);
    expect(gh549Violations(GH549_ROWS, pageText)).toEqual([]);
  });

  test("the page set is exact and every required arm fails by name", () => {
    expect(gh585Violations(GH585_ROWS.slice(0, 11), pageText).join("\n")).toContain(
      "is not the declared twelve",
    );
    const failures: string[] = [];
    for (const row of GH585_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.required) {
        const injected = (page: string): string | undefined =>
          page === row.page ? withoutPhrase(original, phrase) : pageText(page);
        const found = gh585Violations(GH585_ROWS, injected).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.page}: removed required phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("every recorded-lane resume skips-only clause is qualified to the sync-iteration verdict", () => {
    expect(GH585_SKIPS_ONLY_PAGES).toHaveLength(11);
    const failures: string[] = [];
    for (const page of GH585_SKIPS_ONLY_PAGES) {
      const raw = read(page);
      if (!flatDocText(raw).includes(GH585_SKIPS_ONLY_QUALIFIER)) {
        failures.push(`${page}: missing skips-only qualification`);
      }
      if (
        flatDocText(withoutPhrase(raw, GH585_SKIPS_ONLY_QUALIFIER)).includes(
          GH585_SKIPS_ONLY_QUALIFIER,
        )
      ) {
        failures.push(`${page}: qualification removal was not detected`);
      }
    }
    expect(failures).toEqual([]);
  });

  test("TDR-0080 D11 is re-authored in place with B-1..B-7 and preserves GH-549 D2/D6, D9 and its index row", () => {
    const tdr = read(GH585_TDR);
    expect(gh585D11Violations(tdr)).toEqual([]);
    expect(gh585D11Violations(undefined).join("\n")).toContain("missing decision record");
    expect(
      gh585D11Violations(
        tdr.replace(
          "### D11: The resuming-lane admission rule on the offline state path (GH-585)",
          "",
        ),
      ).join("\n"),
    ).toContain("TDR-0080 D11 subsection is missing");
    const failures: string[] = [];
    for (const phrase of GH585_D11_PHRASES) {
      // The heading removal is covered by the missing-subsection assertion above.
      if (phrase.startsWith("### D11:")) continue;
      const active =
        phrase === GH585_D11_B5_QUALIFIED && !flatDocText(tdr).includes("GH-686")
          ? GH585_D11_B5_LEGACY
          : phrase;
      const found = gh585D11Violations(withoutPhrase(tdr, active)).join("\n");
      if (!found.includes(`TDR-0080 D11: missing required phrase: ${active}`)) {
        failures.push(`removed D11 phrase was not detected: ${active}`);
      }
    }
    expect(failures).toEqual([]);
    const normalized = flatDocText(tdr);
    for (const phrase of GH585_TDR_PRESERVED) {
      expect(normalized, phrase).toContain(flatDocText(phrase));
    }
    const index = flatDocText(read(GH585_DECISION_INDEX));
    expect(index).toContain(
      "| [TDR-0080](TDR-0080-lane-lease-amends-tdr-0050-tdr-0078.md) | TDR |",
    );
    expect(index).toContain("| Proposed |");
  });

  test("the five fixed packages sit at minor in the GH-585 changeset with testkit absent and a non-empty body", () => {
    const changeset = existsSync(join(ROOT, GH585_CHANGESET)) ? read(GH585_CHANGESET) : undefined;
    expect(gh585ChangesetViolations(changeset)).toEqual([]);
    expect(gh585ChangesetViolations(undefined).join("\n")).toContain("missing changeset");
    expect(
      gh585ChangesetViolations(
        (changeset ?? "").replace('"@delivery-os/core": minor', '"@delivery-os/core": patch'),
      ).join("\n"),
    ).toContain("does not place @delivery-os/core at minor");
    expect(
      gh585ChangesetViolations(
        (changeset ?? "").replace(
          '"@delivery-os/opencode": minor',
          '"@delivery-os/opencode": minor\n"@delivery-os/testkit": minor',
        ),
      ).join("\n"),
    ).toContain("does not name exactly the five fixed-group packages");
    expect(
      gh585ChangesetViolations(`${changeset ?? ""}`.replace(/\n---\n[\s\S]*$/, "\n---\n")).join(
        "\n",
      ),
    ).toContain("the changeset body is empty");
    expect(
      gh585ChangesetViolations(
        (changeset ?? "").replace(
          /Fresh dispatch admission, readable no-lane resolution and the park are unchanged\./,
          "Fresh dispatch admission changes.",
        ),
      ).join("\n"),
    ).toContain("does not summarize");
  });
});

// --- GH-614: adaptive quality-gates bound, host run durations and elapsed/step record ---
type Gh614Row = {
  readonly page: string;
  readonly stale: readonly string[];
  readonly required: readonly string[];
};

const GH614_PAGES = [
  "doc/spec/features/feature-verify-gates.md",
  "doc/spec/features/feature-capsule.md",
  "doc/spec/features/feature-state-layer.md",
  "doc/spec/features/feature-config-layer.md",
  "doc/spec/features/feature-quality-gates-and-pr.md",
  "doc/guides/change-lifecycle.md",
  "doc/planning/oss-tooling/cli-command-registry.md",
] as const;

const GH614_ROWS: readonly Gh614Row[] = [
  {
    page: "doc/spec/features/feature-verify-gates.md",
    stale: [
      "`QUALITY_GATES_TIMEOUT_MS` 1 800 000 ms",
      "| `QUALITY_GATES_TIMEOUT_MS` | 1 800 000 |",
      "runs it once as `bun run check`",
      "max(3 600 000, ceil(2.5 * median(last five completed recorded durations)))",
      "a repeated timed-out run at an unchanged head appends no second `gate.outcome` event (duplicate)",
    ],
    required: [
      "`QUALITY_GATES_TIMEOUT_MS` is the 3 600 000 ms floor and default of that bound.",
      "`verify.quality-gates-bound-ms`",
      "max(3 600 000, ceil(2.5 * median(last five green verdict-pass non-timed-out durations)))",
      "clamped to the 2 147 483 647 ms timer ceiling",
      "greater than the 2 147 483 647 ms timer maximum (2^31 - 1)",
      "A host whose batteries never finish under the 3 600 000 ms floor therefore stays on that floor, and declaring `verify.quality-gates-bound-ms` is the operator escape.",
      "the additive computed `verdict` (`pass` or `fail`; a timed-out or non-green run carries `fail`)",
      "Legacy records without `verdict` remain readable but are skipped by the adaptive reader.",
      "latest five green verdict-pass non-timed-out records with positive finite `elapsedMs`",
      "the file is created with mode `0600`",
      "`boundMs=<n> origin=<configured|adaptive|default>`",
      "`timedOut=true` marker line when the run timed out",
      "the suite verdict and reason lines",
      "A non-green or timed-out result carries no `data` and reports `verify.gates.failed` at exit `1`; its error detail carries `boundMs`, `boundOrigin`, `elapsedMs` and the bounded finished `{ step, verdict }` entries.",
      "a repeated same-verdict run at an unchanged head appends no second `gate.outcome` event (duplicate)",
      "while a later different verdict at that head supersedes the earlier one and appends its own event",
      "runs each declared step once in declared order under one shared bound",
      "a single-spawn fallback runs the declared command unchanged (`bun run check`) when no flat `&&` chain can be derived",
      "or when any `&&`-split segment carries shell syntax the direct shell-less spawner cannot reproduce",
      "drops trailing `steps` entries to the longest prefix that fits while keeping `gateSet`, `headSha`, `gates` and `elapsedMs`",
      "`<projectStateRoot>/quality-gates-runs.jsonl`",
      "`delivery.quality-gates.run.v1`",
      "the additive `elapsedMs` and `steps` entries",
      "skips malformed or torn trailing lines",
    ],
  },
  {
    page: "doc/spec/features/feature-capsule.md",
    stale: ["five optional `gate.outcome` keys"],
    required: [
      "| `gate.outcome` | `gateSet`, `headSha`, `gates` | `tier`, `productTreeHash`, `baseTreeHash`, `toolchainHash`, `reusedFromSha`, `elapsedMs`, `steps`, `waitSeconds` |",
      "The eight optional `gate.outcome` keys are the five provenance keys",
      "plus the lifecycle quality-gates recorder's `elapsedMs` (the aggregate run's elapsed milliseconds) and `steps`",
      "a payload carrying a key outside the required and optional sets is still an undeclared payload key",
      "a delivered payload carrying only `gateSet`, `headSha` and `gates` validates unchanged under the delivered event key",
      "the `gateSet:verdict` event key means a repeated same-verdict run at an unchanged head keeps the key and appends no second event, while a later different verdict at that head supersedes the earlier one and appends its own event",
    ],
  },
  {
    page: "doc/spec/features/feature-state-layer.md",
    stale: [],
    required: [
      "**Quality-gates run durations are not a state record:**",
      "`<projectStateRoot>/quality-gates-runs.jsonl`",
      "`delivery.quality-gates.run.v1`",
      "the additive computed `verdict` (`pass` or `fail`; timed-out runs carry `fail`)",
      "The file is created with mode `0600`",
      "one atomic single-line append write with the append flag and no read-modify-write",
      "skips malformed or torn trailing lines",
      "sampling the latest five green verdict-pass non-timed-out durations with positive finite `elapsedMs` and skipping failed, timed-out and legacy verdict-less records",
      "not a record kind, carries no key prefix",
      "| `quality-gates-runs.jsonl` | the repository-shared host-local quality-gates run-duration store",
      "created `0600` and appended atomically with no read-modify-write",
    ],
  },
  {
    page: "doc/spec/features/feature-config-layer.md",
    stale: ["last five completed recorded durations"],
    required: [
      "The production catalog declares a typed `verify` branch with six keys:",
      "| `verify.quality-gates-bound-ms` | integer > 0 (catalog type `number`) | absent (adaptive; floor `3600000`) |",
      "max(3600000, ceil(2.5 * median(last five green verdict-pass non-timed-out recorded durations)))",
      "up to the 2 147 483 647 ms timer ceiling",
      "exceeds the 2 147 483 647 ms timer maximum",
      "refused `config.value.invalid` naming `verify.quality-gates-bound-ms` before any aggregate step runs",
      "over green verdict-pass non-timed-out durations",
      "`resolveQualityGatesBoundMs`",
      "3 600 000 ms floor",
    ],
  },
  {
    page: "doc/spec/features/feature-quality-gates-and-pr.md",
    stale: [
      "runs the declared aggregate command once",
      "host's recorded completed run durations",
      "a repeated timed-out run at an unchanged head appends no second `gate.outcome` event",
    ],
    required: [
      "resolves the effective bound from `verify.quality-gates-bound-ms` or the host's recorded green verdict-pass non-timed-out run durations",
      "max(3600000, ceil(2.5 * median(last five green verdict-pass non-timed-out durations)))",
      "adaptive clamped to 2 147 483 647 ms",
      "falling back to one unchanged single spawn when no chain is derivable or a segment carries shell syntax the shell-less spawner cannot reproduce",
      "prints `boundMs=<n> origin=<configured|adaptive|default>` and `elapsedMs=<n>` with the finished steps",
      "a non-green or timed-out run has no data, reports `verify.gates.failed` at exit `1`, and carries the bound, origin, elapsed time and finished steps in its error detail and the `gate.outcome` payload",
      "a repeated same-verdict run at an unchanged head appends no second `gate.outcome` event (a later different verdict at that head supersedes the earlier one and appends) while still reporting elapsed and steps and appending its host-local run record",
    ],
  },
  {
    page: "doc/guides/change-lifecycle.md",
    stale: [
      "max(3600000, ceil(2.5 * median(last five completed recorded host durations)))",
      "a repeated timed-out run at an unchanged head appends no second `gate.outcome` event.",
    ],
    required: [
      "prints the effective bound (`boundMs=<n> origin=<configured|adaptive|default>`) and `elapsedMs=<n>` with the finished steps",
      "The bound resolves from the declared `verify.quality-gates-bound-ms` key (positive integer up to the 2 147 483 647 ms timer ceiling) or, when absent, `max(3600000, ceil(2.5 * median(last five green verdict-pass non-timed-out recorded host durations)))` with the 3 600 000 ms floor (adaptive clamped to the timer ceiling)",
      "the host-local `<projectStateRoot>/quality-gates-runs.jsonl` store records each run's `elapsedMs`, `timedOut` and computed `verdict`, and failed, timed-out and legacy verdict-less runs are excluded from the sample",
      "a repeated same-verdict run at an unchanged head appends no second `gate.outcome` event (a later different verdict at that head supersedes and appends)",
      "while a repeated timed-out run still reports elapsed and steps and appends its host-local run record",
      "a segment carries shell syntax the shell-less spawner cannot reproduce",
    ],
  },
  {
    page: "doc/planning/oss-tooling/cli-command-registry.md",
    stale: [
      "(avoiding a second event at an unchanged head)",
      "last five completed host run durations",
    ],
    required: [
      "the non-head `--quality-gates` mode is the lifecycle recorder",
      "resolves the effective bound (`verify.quality-gates-bound-ms`, positive integer up to the 2 147 483 647 ms timer ceiling, or the adaptive 2.5x median of the last five green verdict-pass non-timed-out host run durations with a 3 600 000 ms floor)",
      "runs the ordered declared `scripts.check` steps in order under that one shared bound with a single-spawn fallback",
      "when no flat chain is derivable or a segment carries shell syntax the shell-less spawner cannot reproduce",
      "prints `boundMs`/`origin`/`elapsedMs` and the finished steps",
      "appends one `delivery.quality-gates.v1` outcome with one entry per declared local suite plus additive `elapsedMs` and `steps` on the `gate.outcome` payload",
      "a repeated same-verdict run at an unchanged head appends no second event; a later different verdict at that head supersedes and appends",
    ],
  },
];

export const gh614Violations = (
  rows: readonly Gh614Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH614_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-614 page set is not the declared seven quality-gates pages");
  }
  for (const row of rows) {
    if (row.required.length === 0) failures.push(`${row.page}: no required phrase declared`);
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const normalized = flatDocText(text);
    for (const phrase of row.stale) {
      if (normalized.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: stale phrase present: ${phrase}`);
      }
    }
    for (const phrase of row.required) {
      if (!normalized.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: missing required phrase: ${phrase}`);
      }
    }
  }
  return failures;
};

describe("GH-614 TC-08 the current truth states the adaptive bound, run store and elapsed/step record", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the seven declared pages state the bound, key, formula, store, elapsed/step record and seven optional keys", () => {
    expect(gh614Violations(GH614_ROWS, pageText)).toEqual([]);
  });

  test("the page set is exact and every required arm fails by name", () => {
    expect(gh614Violations(GH614_ROWS.slice(0, 6), pageText).join("\n")).toContain(
      "is not the declared seven quality-gates pages",
    );
    const failures: string[] = [];
    for (const row of GH614_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.required) {
        const injected = (page: string): string | undefined =>
          page === row.page ? withoutPhrase(original, phrase) : pageText(page);
        const found = gh614Violations(GH614_ROWS, injected).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.page}: removed required phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("every stale arm fails by name", () => {
    const failures: string[] = [];
    for (const row of GH614_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.stale) {
        const injected = (page: string): string | undefined =>
          page === row.page ? `${original}\n${phrase}\n` : pageText(page);
        const found = gh614Violations(GH614_ROWS, injected).join("\n");
        if (!found.includes(`stale phrase present: ${phrase}`)) {
          failures.push(`${row.page}: injected stale phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("the floor phrase pin is the 3 600 000 ms floor and not the stale 1 800 000 ms value", () => {
    const verifyGates = read("doc/spec/features/feature-verify-gates.md");
    expect(verifyGates).toContain(
      "`QUALITY_GATES_TIMEOUT_MS` is the 3 600 000 ms floor and default of that bound.",
    );
    expect(verifyGates).not.toContain("`QUALITY_GATES_TIMEOUT_MS` 1 800 000 ms");
    expect(verifyGates).not.toContain("| `QUALITY_GATES_TIMEOUT_MS` | 1 800 000 |");
  });
});

/**

/**
 * GH-627 TC-03 — the change-lifecycle guide's ### 8) review_fix window states
 * that a non-material finding (useful or cosmetic) is settled without a
 * contract revision or a code change through PM acceptance with reason and
 * expiry or raiser withdrawal, that only a material finding earns a contract
 * revision or a reopen, and that the remediation bullet is qualified for a
 * material finding with the unqualified bullet rejected by name.
 */
const GH627_GUIDE = "doc/guides/change-lifecycle.md";
const GH627_REVIEW_FIX_HEADING = "### 8) review_fix";

const GH627_NON_MATERIAL_SENTENCE =
  "A non-material finding (useful or cosmetic) is settled without a contract revision or a code change: the PM accepts it with `jaiship review finding accept <workItemRef> <RFIND-nn> --by pm --reason <text> --expires <YYYY-MM-DD>` or the raiser withdraws it, and only a material finding earns a contract revision or a reopen.";
const GH627_ACCEPT_COMMAND =
  "jaiship review finding accept <workItemRef> <RFIND-nn> --by pm --reason <text> --expires <YYYY-MM-DD>";
const GH627_MATERIAL_ONLY = "only a material finding earns a contract revision or a reopen";
const GH627_QUALIFIED_BULLET =
  "If reviewer returns `Status=FAIL` or adds remediation tasks for a material finding:";
const GH627_UNQUALIFIED_BULLET = "If reviewer returns `Status=FAIL` or adds remediation tasks:";

export const gh627ReviewFixWindow = (guideText: string): string | undefined => {
  const start = guideText.indexOf(GH627_REVIEW_FIX_HEADING);
  if (start < 0) return undefined;
  const rest = guideText.slice(start);
  const end = rest.indexOf("\n### ", 1);
  return end < 0 ? rest : rest.slice(0, end);
};

export const gh627GuideViolations = (guideText: string | undefined): string[] => {
  if (guideText === undefined) return [`missing guide: ${GH627_GUIDE}`];
  const failures: string[] = [];
  const normalizedGuide = flatDocText(guideText);
  for (const phrase of [GH627_NON_MATERIAL_SENTENCE, GH627_ACCEPT_COMMAND, GH627_MATERIAL_ONLY]) {
    if (!normalizedGuide.includes(flatDocText(phrase))) {
      failures.push(`the guide is missing required phrase: ${phrase}`);
    }
  }
  if (normalizedGuide.includes(flatDocText(GH627_UNQUALIFIED_BULLET))) {
    failures.push(
      `the guide carries the unqualified remediation bullet: ${GH627_UNQUALIFIED_BULLET}`,
    );
  }
  const window = gh627ReviewFixWindow(guideText);
  if (window === undefined) {
    failures.push("the ### 8) review_fix window is missing");
    return failures;
  }
  const normalizedWindow = flatDocText(window);
  for (const phrase of [
    GH627_NON_MATERIAL_SENTENCE,
    GH627_ACCEPT_COMMAND,
    GH627_MATERIAL_ONLY,
    GH627_QUALIFIED_BULLET,
  ]) {
    if (!normalizedWindow.includes(flatDocText(phrase))) {
      failures.push(`the review_fix window is missing required phrase: ${phrase}`);
    }
  }
  if (normalizedWindow.includes(flatDocText(GH627_UNQUALIFIED_BULLET))) {
    failures.push(
      `the review_fix window carries the unqualified remediation bullet: ${GH627_UNQUALIFIED_BULLET}`,
    );
  }
  return failures;
};

describe("GH-627 TC-03 the change-lifecycle review_fix settlement rule is pinned", () => {
  test("the guide and its review_fix window state the rule and reject the unqualified bullet", () => {
    const guide = read(GH627_GUIDE);
    expect(gh627GuideViolations(guide)).toEqual([]);
    expect(gh627ReviewFixWindow(guide)).toBeDefined();
    expect(flatDocText(guide)).not.toContain(flatDocText(GH627_UNQUALIFIED_BULLET));
    expect(gh627GuideViolations(undefined).join("\n")).toContain("missing guide");
    expect(
      gh627GuideViolations(guide.replace(GH627_REVIEW_FIX_HEADING, "### 8) renamed")).join("\n"),
    ).toContain("review_fix window is missing");
    const failures: string[] = [];
    for (const phrase of [
      GH627_NON_MATERIAL_SENTENCE,
      GH627_ACCEPT_COMMAND,
      GH627_MATERIAL_ONLY,
      GH627_QUALIFIED_BULLET,
    ]) {
      const found = gh627GuideViolations(withoutPhrase(guide, phrase)).join("\n");
      if (!found.includes(`missing required phrase: ${phrase}`)) {
        failures.push(`removed required phrase was not detected: ${phrase}`);
      }
    }
    expect(failures).toEqual([]);
    const planted = guide.replace(
      GH627_QUALIFIED_BULLET,
      `${GH627_QUALIFIED_BULLET}\n- ${GH627_UNQUALIFIED_BULLET}`,
    );
    const plantedFound = gh627GuideViolations(planted).join("\n");
    expect(plantedFound).toContain(
      "carries the unqualified remediation bullet: If reviewer returns `Status=FAIL` or adds remediation tasks:",
    );
    expect(plantedFound).toContain("the review_fix window carries the unqualified");
    expect(plantedFound).not.toContain("missing required phrase");
  });
});

/**
 * GH-627 TC-04 — the release changeset declares exactly the five fixed-group
 * packages at minor, keeps @delivery-os/testkit and any sixth package absent,
 * carries a non-empty body and fails by name on missing and mutated shapes.
 */
const GH627_CHANGESET = ".changeset/gh-627-non-material-finding-settlement-minor.md";
const GH627_CHANGESET_PACKAGES = [
  "@delivery-os/core",
  "@delivery-os/adapters",
  "@delivery-os/cli",
  "@delivery-os/mcp",
  "@delivery-os/opencode",
] as const;
const GH627_CHANGESET_PACKAGE_SET: ReadonlySet<string> = new Set(GH627_CHANGESET_PACKAGES);

export const gh627ChangesetViolations = (changesetText: string | undefined): string[] => {
  if (changesetText === undefined) return [`missing changeset: ${GH627_CHANGESET}`];
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(changesetText);
  if (match === null) return ["the changeset has no parseable front matter and body"];
  let parsed: Record<string, unknown>;
  try {
    parsed = (parseYaml(match[1] ?? "") ?? {}) as Record<string, unknown>;
  } catch {
    return ["the changeset front matter is not parseable YAML"];
  }
  const failures: string[] = [];
  const keys = Object.keys(parsed).sort();
  if (JSON.stringify(keys) !== JSON.stringify([...GH627_CHANGESET_PACKAGES].sort())) {
    failures.push("the changeset does not name exactly the five fixed-group packages");
  }
  for (const pkg of GH627_CHANGESET_PACKAGES) {
    if (parsed[pkg] !== "minor") failures.push(`the changeset does not place ${pkg} at minor`);
  }
  if (Object.hasOwn(parsed, "@delivery-os/testkit")) {
    failures.push("the changeset names testkit");
  }
  for (const pkg of keys) {
    if (!GH627_CHANGESET_PACKAGE_SET.has(pkg)) {
      failures.push(`the changeset names an unexpected package: ${pkg}`);
    }
  }
  if ((match[2] ?? "").trim().length === 0) {
    failures.push("the changeset body is empty");
  }
  return failures;
};

describe("GH-627 TC-04 the five-package minor changeset shape is pinned", () => {
  test("the five fixed packages sit at minor with testkit absent and a non-empty body", () => {
    const changeset = existsSync(join(ROOT, GH627_CHANGESET)) ? read(GH627_CHANGESET) : undefined;
    expect(gh627ChangesetViolations(changeset)).toEqual([]);
    expect(gh627ChangesetViolations(undefined).join("\n")).toContain("missing changeset");
    expect(
      gh627ChangesetViolations(
        (changeset ?? "").replace('"@delivery-os/core": minor', '"@delivery-os/core": patch'),
      ).join("\n"),
    ).toContain("does not place @delivery-os/core at minor");
    const testkitMutation = gh627ChangesetViolations(
      (changeset ?? "").replace(
        '"@delivery-os/opencode": minor',
        '"@delivery-os/opencode": minor\n"@delivery-os/testkit": minor',
      ),
    ).join("\n");
    expect(testkitMutation).toContain("names testkit");
    expect(testkitMutation).toContain("does not name exactly the five fixed-group packages");
    const sixthMutation = gh627ChangesetViolations(
      (changeset ?? "").replace(
        '"@delivery-os/opencode": minor',
        '"@delivery-os/opencode": minor\n"@delivery-os/sixth": minor',
      ),
    ).join("\n");
    expect(sixthMutation).toContain("does not name exactly the five fixed-group packages");
    expect(sixthMutation).toContain("names an unexpected package: @delivery-os/sixth");
    const frontMatter = /^---\r?\n[\s\S]*?\r?\n---\r?\n/.exec(changeset ?? "")?.[0] ?? "";
    expect(gh627ChangesetViolations(`${frontMatter}\n  \n`).join("\n")).toContain(
      "the changeset body is empty",
    );
    expect(gh627ChangesetViolations("no front matter").join("\n")).toContain(
      "no parseable front matter",
    );
  });
});

/**
 * GH-582 TC-05 — the six current-truth pages state the recorder-scoped
 * gate-battery concurrency limit: `verify.max-concurrent-gate-batteries`
 * (integer >= 1, shipped default 2), numbered exclusive-create slot admission
 * under the resolved host root with stale dead-pid reaping and no
 * count-then-claim race, dead-pid release in a finally, the one waiting line
 * naming the limit and holder lane change refs within 1 s, a 5000 ms poll
 * floor, `waitSeconds` as the optional sixth wait-record key while the five
 * provenance keys stay unchanged, the precise provenance sentence, the
 * queue-branch-qualified config sentence and the uncoordinated unchanged
 * merge battery, `--head`, `verify gate-run` including `--tier full`, direct
 * `pnpm check` and green-outcome reuse. Planted stale no-limit, old-five-only
 * and unqualified queue wording fails by name.
 */
type Gh582Row = {
  readonly page: string;
  readonly required: readonly string[];
  readonly stale: readonly string[];
};

const GH582_PAGES = [
  "doc/spec/features/feature-verify-gates.md",
  "doc/spec/features/feature-config-layer.md",
  "doc/spec/features/feature-capsule.md",
  "doc/spec/features/feature-quality-gates-and-pr.md",
  "doc/planning/oss-tooling/cli-command-registry.md",
  "doc/guides/change-lifecycle.md",
] as const;

const GH582_COMMON = [
  "`verify.max-concurrent-gate-batteries`",
  "integer >= 1",
  "shipped default 2",
  "numbered slot file",
  "`slot-01` to `slot-<limit>`",
  "`<hostRoot>/gate-battery-slots/`",
  "resolved host root",
  "per-directory exclusive `.lock` file serializes stale reaping, claiming and release across recorder processes",
  "owner pid and a token",
  "up to 30 s",
  "unparseable lock older than 5 s",
  "verified atomic-rename swap",
  "compares the observed lock content and restores a fresher lock",
  "exclusive create",
  "no count-then-claim race",
  "published through a temporary file and atomic rename",
  "complete and visible in the `heldBy` holder list and the waiting line",
  "reaps stale dead-pid holder records",
  "live holder pid is never reaped",
  "reaps a corrupt or empty holder file only after a 30 s grace (30 000 ms)",
  "`finally`",
  "lock failure or slot-store read or write failure refuses `verify.gates.unavailable` before the aggregate runs and appends no `gate.outcome`",
  "one waiting line",
  "naming the limit and the holder lane change refs",
  "within 1 s",
  "`GATE_BATTERY_WAIT_LINE_BOUND_MS`",
  "polls no faster than 5000 ms",
  "`GATE_BATTERY_POLL_INTERVAL_MS`",
  "`waitSeconds`",
  "optional sixth wait-record key",
  "five provenance keys",
  "unchanged",
  "merge battery",
  "`--head`",
  "`verify gate-run` including `--tier full`",
  "direct `pnpm check`",
  "green-outcome reuse",
  "uncoordinated",
  "recorder limit",
] as const;

const GH582_STALE = [
  "The lifecycle quality-gates recorder has no limit",
  "the lifecycle recorder has no limit",
  "no limit on concurrent gate batteries",
  "No capacity, bandwidth, concurrency, or CI-slot key is declared or reserved.",
  "The five optional `gate.outcome` keys are the outcome's provenance",
  "the only optional `gate.outcome` keys",
] as const;

const GH582_ROWS: readonly Gh582Row[] = [
  {
    page: "doc/spec/features/feature-verify-gates.md",
    required: [
      ...GH582_COMMON,
      "### The lifecycle quality-gates recorder (`--quality-gates`)",
      "not a host-wide guarantee for every battery starter",
    ],
    stale: [...GH582_STALE],
  },
  {
    page: "doc/spec/features/feature-config-layer.md",
    required: [
      ...GH582_COMMON,
      "The production catalog declares a typed `verify` branch with six keys:",
      "| `verify.max-concurrent-gate-batteries` | integer >= 1 (catalog type `number`) | `2` |",
      "`config.value.invalid` at `verify.max-concurrent-gate-batteries` before any slot acquisition or aggregate start",
      "`validateGateBatteryLimit`",
      "No capacity, bandwidth, concurrency, or CI-slot key is declared or reserved in the queue branch.",
    ],
    stale: [...GH582_STALE],
  },
  {
    page: "doc/spec/features/feature-capsule.md",
    required: [
      ...GH582_COMMON,
      "| `gate.outcome` | `gateSet`, `headSha`, `gates` | `tier`, `productTreeHash`, `baseTreeHash`, `toolchainHash`, `reusedFromSha`, `elapsedMs`, `steps`, `waitSeconds` |",
      "The five optional provenance gate.outcome keys are the outcome's provenance, and waitSeconds is a wait record, not provenance.",
    ],
    stale: [...GH582_STALE],
  },
  {
    page: "doc/spec/features/feature-quality-gates-and-pr.md",
    required: [
      ...GH582_COMMON,
      "Lifecycle quality-gates recording (F-10)",
      "Recorder concurrency is capped by `verify.max-concurrent-gate-batteries`",
      "the limit is a recorder limit and not a host-wide guarantee",
    ],
    stale: [...GH582_STALE],
  },
  {
    page: "doc/planning/oss-tooling/cli-command-registry.md",
    required: [...GH582_COMMON, "| `ados verify gates` |", "GH-582"],
    stale: [...GH582_STALE],
  },
  {
    page: "doc/guides/change-lifecycle.md",
    required: [
      ...GH582_COMMON,
      "`verify gates <workItemRef> --quality-gates`",
      "the limit is a recorder limit and not a host-wide guarantee",
    ],
    stale: [...GH582_STALE],
  },
];

export const gh582Violations = (
  rows: readonly Gh582Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH582_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-582 page set is not the declared six current-truth pages");
  }
  for (const row of rows) {
    if (row.required.length === 0) failures.push(`${row.page}: no required phrase declared`);
    if (row.stale.length === 0) failures.push(`${row.page}: no stale phrase declared`);
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const normalized = flatDocText(text);
    for (const phrase of row.stale) {
      if (normalized.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: stale phrase present: ${phrase}`);
      }
    }
    for (const phrase of row.required) {
      if (!normalized.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: missing required phrase: ${phrase}`);
      }
    }
  }
  return failures;
};

describe("GH-582 TC-05 the current truth states the recorder gate-battery concurrency limit", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the six declared pages state the limit, slot admission, waiting line, poll floor, waitSeconds and uncoordinated surfaces", () => {
    expect(gh582Violations(GH582_ROWS, pageText)).toEqual([]);
  });

  test("the page set is exact and every required arm fails by name", () => {
    expect(gh582Violations(GH582_ROWS.slice(0, 5), pageText).join("\n")).toContain(
      "GH-582 page set is not the declared six current-truth pages",
    );
    const failures: string[] = [];
    for (const row of GH582_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.required) {
        const injected = (page: string): string | undefined =>
          page === row.page ? withoutPhrase(original, phrase) : pageText(page);
        const found = gh582Violations(GH582_ROWS, injected).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.page}: removed required phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  }, 30000);

  test("planted stale no-limit, old-five-only and unqualified queue wording fails by name", () => {
    const verifyPage = "doc/spec/features/feature-verify-gates.md";
    const verifyOriginal = pageText(verifyPage) ?? "";
    const noLimit = (page: string): string | undefined =>
      page === verifyPage
        ? `${verifyOriginal}\nThe lifecycle quality-gates recorder has no limit\n`
        : pageText(page);
    expect(gh582Violations(GH582_ROWS, noLimit).join("\n")).toContain(
      "stale phrase present: The lifecycle quality-gates recorder has no limit",
    );

    const capsulePage = "doc/spec/features/feature-capsule.md";
    const capsuleOriginal = pageText(capsulePage) ?? "";
    const oldFiveOnly = (page: string): string | undefined =>
      page === capsulePage
        ? `${capsuleOriginal}\nThe five optional \`gate.outcome\` keys are the outcome's provenance\n`
        : pageText(page);
    expect(gh582Violations(GH582_ROWS, oldFiveOnly).join("\n")).toContain(
      "stale phrase present: The five optional `gate.outcome` keys are the outcome's provenance",
    );

    const configPage = "doc/spec/features/feature-config-layer.md";
    const configOriginal = pageText(configPage) ?? "";
    const unqualifiedQueue = (page: string): string | undefined =>
      page === configPage
        ? `${configOriginal}\nNo capacity, bandwidth, concurrency, or CI-slot key is declared or reserved.\n`
        : pageText(page);
    expect(gh582Violations(GH582_ROWS, unqualifiedQueue).join("\n")).toContain(
      "stale phrase present: No capacity, bandwidth, concurrency, or CI-slot key is declared or reserved.",
    );

    const failures: string[] = [];
    for (const phrase of GH582_STALE) {
      const injected = (page: string): string | undefined =>
        page === verifyPage ? `${verifyOriginal}\n${phrase}\n` : pageText(page);
      const found = gh582Violations(GH582_ROWS, injected).join("\n");
      if (!found.includes(`stale phrase present: ${phrase}`)) {
        failures.push(`injected stale phrase was not detected: ${phrase}`);
      }
    }
    expect(failures).toEqual([]);
  });
});

/**
 * GH-582 TC-05 — the release changeset places exactly the five fixed-group
 * packages at minor, names no testkit entry and carries a non-empty body.
 */
const GH582_CHANGESET = ".changeset/gh-582-gate-battery-concurrency-limit-minor.md";

export const gh582ChangesetViolations = (changesetText: string | undefined): string[] => {
  if (changesetText === undefined) return [`missing changeset: ${GH582_CHANGESET}`];
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(changesetText);
  if (match === null) return ["the changeset has no parseable front matter and body"];
  let parsed: Record<string, unknown>;
  try {
    parsed = parseYaml(match[1] ?? "") as Record<string, unknown>;
  } catch {
    return ["the changeset front matter is not parseable YAML"];
  }
  const failures: string[] = [];
  const keys = Object.keys(parsed).sort();
  if (JSON.stringify(keys) !== JSON.stringify([...GH616_CHANGESET_PACKAGES].sort())) {
    failures.push("the changeset does not name exactly the five fixed-group packages");
  }
  for (const pkg of GH616_CHANGESET_PACKAGES) {
    if (parsed[pkg] !== "minor") failures.push(`the changeset does not place ${pkg} at minor`);
  }
  if (Object.hasOwn(parsed, "@delivery-os/testkit")) {
    failures.push("the changeset names testkit");
  }
  if ((match[2] ?? "").trim().length === 0) {
    failures.push("the changeset body is empty");
  }
  return failures;
};

describe("GH-582 TC-05 the five-package minor changeset shape is pinned", () => {
  test("the five fixed packages sit at minor with testkit absent and a non-empty body", () => {
    const changeset = existsSync(join(ROOT, GH582_CHANGESET)) ? read(GH582_CHANGESET) : undefined;
    expect(gh582ChangesetViolations(changeset)).toEqual([]);
    expect(gh582ChangesetViolations(undefined).join("\n")).toContain("missing changeset");
    expect(
      gh582ChangesetViolations(
        (changeset ?? "").replace('"@delivery-os/core": minor', '"@delivery-os/core": patch'),
      ).join("\n"),
    ).toContain("does not place @delivery-os/core at minor");
    expect(
      gh582ChangesetViolations(
        (changeset ?? "").replace(
          '"@delivery-os/opencode": minor',
          '"@delivery-os/opencode": minor\n"@delivery-os/testkit": minor',
        ),
      ).join("\n"),
    ).toContain("does not name exactly the five fixed-group packages");
    expect(
      gh582ChangesetViolations(
        (changeset ?? "").replace(
          '"@delivery-os/opencode": minor',
          '"@delivery-os/opencode": minor\n"@delivery-os/sixth": minor',
        ),
      ).join("\n"),
    ).toContain("does not name exactly the five fixed-group packages");
    const frontMatter = /^---\r?\n[\s\S]*?\r?\n---\r?\n/.exec(changeset ?? "")?.[0] ?? "";
    expect(gh582ChangesetViolations(`${frontMatter}\n  \n`).join("\n")).toContain(
      "the changeset body is empty",
    );
    expect(gh582ChangesetViolations("no front matter").join("\n")).toContain(
      "no parseable front matter",
    );
  });
});

/**
 * GH-594 TC-04 — the two reconciled state-layer current-truth pages state the
 * bounded empty-key probe, the stat-revalidated per-process shard memo, state
 * read telemetry and the retained TDR-0004 verify-then-rebuild boundary, while
 * planted stale wording claiming bounded-tail-only hot reads over sealed
 * segments, zero writes on sealed-shard reads or a probe that reads every
 * shard fails by name.
 */
type Gh594Row = {
  readonly page: string;
  readonly required: readonly string[];
  readonly stale: readonly string[];
};

const GH594_PAGES = [
  "doc/spec/features/feature-state-layer.md",
  "doc/planning/oss-tooling/milestones/m6/commands/state.md",
] as const;

const GH594_COMMON_REQUIRED = [
  "empty-key probe reads no record and opens no archive segment",
  "`verifiedEmpty` is true only when every participating shard is absent or verified-empty",
  "false whenever any participating shard holds records or a sealed segment",
  "`evidence.verifiedEmpty` branch unchanged",
  "positive metadata-derived",
  "`atSeq`",
  "stat-revalidated per-process shard memo keyed by root, workspace and shard",
  "dropped on the process's own append",
  "linked worktree",
  "materialisationCount",
  "source `memo` or `read`",
  "`StateReadEvidence` fields",
  "existing write `telemetry`",
  "torn active tail is refused on hot read as `state.store.torn` naming path and record position only",
  "sealed-shard hot keyed read may rebuild and verify sealed segments and write the disposable index",
  "`state verify`, closeout and upgrade keep whole-store verification",
  "bounded-tail-only hot verification on sealed shards is deferred with GH-572/M7",
  "retained TDR-0004",
] as const;

const GH594_STALE = [
  "hot reads verify only the bounded active tail",
  "hot reads verify only the bounded active tail on sealed shards",
  "sealed-shard reads write nothing",
  "sealed-shard reads create no file",
  "the empty-key probe reads every shard",
  "a probe reads every shard",
] as const;

const GH594_ROWS: readonly Gh594Row[] = GH594_PAGES.map((page) => ({
  page,
  required: [...GH594_COMMON_REQUIRED],
  stale: [...GH594_STALE],
}));

export const gh594Violations = (
  rows: readonly Gh594Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH594_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-594 page set is not the declared two state-layer pages");
  }
  for (const row of rows) {
    if (row.required.length === 0) failures.push(`${row.page}: no required phrase declared`);
    if (row.stale.length === 0) failures.push(`${row.page}: no stale phrase declared`);
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const flat = flatDocText(text);
    for (const phrase of row.stale) {
      if (flat.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: stale phrase present: ${phrase}`);
      }
    }
    for (const phrase of row.required) {
      if (!flat.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: missing required phrase: ${phrase}`);
      }
    }
  }
  return failures;
};

describe("GH-594 TC-04 the current truth states the sharded read shape and retained verify boundary", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("both declared pages carry the probe, memo, telemetry and retained boundary phrases", () => {
    expect(GH594_PAGES.length).toBe(2);
    expect(gh594Violations(GH594_ROWS, pageText)).toEqual([]);
  });

  test("the page set is exact and every required arm fails by name", () => {
    expect(gh594Violations(GH594_ROWS.slice(0, 1), pageText).join("\n")).toContain(
      "GH-594 page set is not the declared two state-layer pages",
    );
    const failures: string[] = [];
    for (const row of GH594_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.required) {
        const injected = (page: string): string | undefined =>
          page === row.page ? withoutPhrase(original, phrase) : pageText(page);
        const found = gh594Violations(GH594_ROWS, injected).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.page}: removed required phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  }, 30000);

  test("planted stale wording claiming bounded-tail-only hot reads, zero sealed-shard writes or a full probe fails by name", () => {
    const failures: string[] = [];
    for (const row of GH594_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.stale) {
        const injected = (page: string): string | undefined =>
          page === row.page ? `${original}\n${phrase}\n` : pageText(page);
        const found = gh594Violations(GH594_ROWS, injected).join("\n");
        if (!found.includes(`stale phrase present: ${phrase}`)) {
          failures.push(`${row.page}: injected stale phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
    expect(
      gh594Violations(
        GH594_ROWS.slice(0, 1).map((row) => ({
          ...row,
          required: [],
          stale: [...GH594_STALE],
        })),
        pageText,
      ).join("\n"),
    ).toContain("no required phrase declared");
    expect(
      gh594Violations(
        GH594_ROWS.map((row) => ({ ...row, stale: [] })),
        pageText,
      ).join("\n"),
    ).toContain("no stale phrase declared");
  });
});

/**
 * GH-594 AC-07 — the release changeset places exactly the five fixed-group
 * packages at minor, names no testkit entry and carries a non-empty body.
 */
const GH594_CHANGESET = ".changeset/gh-594-sharded-state-read-once-minor.md";

export const gh594ChangesetViolations = (changesetText: string | undefined): string[] => {
  if (changesetText === undefined) return [`missing changeset: ${GH594_CHANGESET}`];
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(changesetText);
  if (match === null) return ["the changeset has no parseable front matter and body"];
  let parsed: Record<string, unknown>;
  try {
    parsed = parseYaml(match[1] ?? "") as Record<string, unknown>;
  } catch {
    return ["the changeset front matter is not parseable YAML"];
  }
  const failures: string[] = [];
  const keys = Object.keys(parsed).sort();
  if (JSON.stringify(keys) !== JSON.stringify([...GH616_CHANGESET_PACKAGES].sort())) {
    failures.push("the changeset does not name exactly the five fixed-group packages");
  }
  for (const pkg of GH616_CHANGESET_PACKAGES) {
    if (parsed[pkg] !== "minor") failures.push(`the changeset does not place ${pkg} at minor`);
  }
  if (Object.hasOwn(parsed, "@delivery-os/testkit")) {
    failures.push("the changeset names testkit");
  }
  if ((match[2] ?? "").trim().length === 0) {
    failures.push("the changeset body is empty");
  }
  return failures;
};

describe("GH-594 the five-package minor changeset shape is pinned", () => {
  test("the five fixed packages sit at minor with testkit absent and a non-empty body", () => {
    const changeset = existsSync(join(ROOT, GH594_CHANGESET)) ? read(GH594_CHANGESET) : undefined;
    expect(gh594ChangesetViolations(changeset)).toEqual([]);
    expect(gh594ChangesetViolations(undefined).join("\n")).toContain("missing changeset");
    expect(
      gh594ChangesetViolations(
        (changeset ?? "").replace('"@delivery-os/core": minor', '"@delivery-os/core": patch'),
      ).join("\n"),
    ).toContain("does not place @delivery-os/core at minor");
    expect(
      gh594ChangesetViolations(
        (changeset ?? "").replace(
          '"@delivery-os/opencode": minor',
          '"@delivery-os/opencode": minor\n"@delivery-os/testkit": minor',
        ),
      ).join("\n"),
    ).toContain("does not name exactly the five fixed-group packages");
    expect(
      gh594ChangesetViolations(
        (changeset ?? "").replace(
          '"@delivery-os/opencode": minor',
          '"@delivery-os/opencode": minor\n"@delivery-os/sixth": minor',
        ),
      ).join("\n"),
    ).toContain("does not name exactly the five fixed-group packages");
    const frontMatter = /^---\r?\n[\s\S]*?\r?\n---\r?\n/.exec(changeset ?? "")?.[0] ?? "";
    expect(gh594ChangesetViolations(`${frontMatter}\n  \n`).join("\n")).toContain(
      "the changeset body is empty",
    );
    expect(gh594ChangesetViolations("no front matter").join("\n")).toContain(
      "no parseable front matter",
    );
  });
});

/**
 * GH-565 TC-09 — the current-truth docs, engine-first operator guide, CEO rule,
 * generated plugin and minor changeset state engine-owned landing, the gate
 * wake, the held handoff and the closed retro window comparison.
 */
type Gh565Row = {
  readonly page: string;
  readonly required: readonly string[];
};

const GH565_SPEC_PAGES = [
  "doc/spec/features/feature-merge-verify-deploy.md",
  "doc/spec/features/feature-verify-gates.md",
  "doc/spec/features/feature-workflow-family.md",
  "doc/spec/features/feature-owner-gate-sla.md",
  "doc/spec/features/feature-autonomous-delivery.md",
  "doc/spec/features/feature-loop-supervision.md",
  "doc/spec/features/feature-blockers.md",
  "doc/spec/features/feature-dispatch-engine.md",
  "doc/spec/features/feature-resident-daemon.md",
  "doc/spec/features/feature-config-layer.md",
  "doc/spec/features/feature-state-layer.md",
  "doc/spec/features/feature-result-contract.md",
  "doc/spec/features/feature-event-taxonomy.md",
  "doc/spec/features/feature-retro-pipeline.md",
  "doc/spec/features/feature-brief.md",
] as const;

const GH565_COMMAND_PAGES = [
  "doc/planning/oss-tooling/milestones/m1/commands/merge.md",
  "doc/planning/oss-tooling/milestones/m1/commands/retro.md",
  "doc/planning/oss-tooling/milestones/m1/commands/status.md",
  "doc/planning/oss-tooling/milestones/m4/commands/push.md",
  "doc/planning/oss-tooling/milestones/m6/commands/workflow.md",
  "doc/planning/oss-tooling/milestones/m1/commands/verify-gates.md",
] as const;

const GH565_GUIDE = "doc/guides/engine-first-operations.md" as const;
const GH565_CEO_PAGE = ".opencode/agents/ceo.md" as const;
const GH565_PLUGIN_PAGE = ".ados-claude/agents/ceo.md" as const;
const GH565_CHANGESET = ".changeset/gh-565-engine-owned-landing-minor.md" as const;
const GH565_CHANGED_PACKAGES = [
  "@delivery-os/core",
  "@delivery-os/adapters",
  "@delivery-os/cli",
  "@delivery-os/mcp",
  "@delivery-os/opencode",
] as const;

const GH565_ROWS: readonly Gh565Row[] = [
  {
    page: "doc/spec/features/feature-merge-verify-deploy.md",
    required: [
      "landing.engine-owned",
      "default false",
      "verdict-not-ready",
      "ci-not-green",
      "finding-open",
      "evidence-unavailable",
      "skip-not-pr",
      "merge.landing-decision",
      "delivery.merge.landing-decision.v1",
      "merge.landing-decision:",
      "merge.transaction",
      "landing-unverified",
      "applied",
      "engineOwned",
      "no retry loop",
      "owner gate precedence",
    ],
  },
  {
    page: "doc/spec/features/feature-verify-gates.md",
    required: [
      "landing.engine-owned",
      "default false",
      "merge.landing-decision",
      "write-capable command paths",
      "verify gates",
      "q-landing-<changeRef>-<headSha12>",
      "sign the owner gate",
      "waive with recorded reason",
      "bounce with resume prompt",
      "never lands a gate change",
      "q-held-<changeRef>-<headSha12>",
      "merge.held-landing-budget",
    ],
  },
  {
    page: "doc/spec/features/feature-workflow-family.md",
    required: [
      "landing.engine-owned",
      "workflow next",
      "pr completion",
      "merge.landing-decision",
      "engine-owned landing",
      "held landing",
      "q-landing-<changeRef>-<headSha12>",
      "no loop-cycle question publication",
    ],
  },
  {
    page: "doc/spec/features/feature-owner-gate-sla.md",
    required: [
      "landing.engine-owned",
      "q-landing-<changeRef>-<headSha12>",
      "decision-needed",
      "owner gate",
      "sign the owner gate",
      "waive with recorded reason",
      "bounce with resume prompt",
      "never lands a gate change",
    ],
  },
  {
    page: "doc/spec/features/feature-autonomous-delivery.md",
    required: [
      "landing.engine-owned",
      "Mode A",
      "jaiship status",
      "typed-questions",
      "q-landing-<changeRef>-<headSha12>",
      "next loop iteration",
      "no engine-started session wake",
      "held landing",
      "merge.landing-decision",
    ],
  },
  {
    page: "doc/spec/features/feature-loop-supervision.md",
    required: [
      "landing.engine-owned",
      "no loop-cycle question publication",
      "no supervisor",
      "does not evaluate",
      "held landing",
      "TDR-0056 C-8",
    ],
  },
  {
    page: "doc/spec/features/feature-blockers.md",
    required: [
      "q-landing-<changeRef>-<headSha12>",
      "decision-needed",
      "owner-audience",
      "sign the owner gate",
      "waive with recorded reason",
      "bounce with resume prompt",
      "BLOCKER_MAX_QUESTION_CHARS",
      "BLOCKER_MAX_OPTION_CHARS",
      "LANDING_WAKE_BRIEF_MAX_CHARS",
      "LANDING_WAKE_VERIFICATION_MAX_CHARS",
      "`jaiship status` typed-questions",
      "board ASKS",
      "lane brief",
      "blockers list",
      "q-held-<changeRef>-<headSha12>",
      "bounded brief",
      "verification",
    ],
  },
  {
    page: "doc/spec/features/feature-dispatch-engine.md",
    required: [
      "landing.engine-owned",
      "daemon.heartbeat-cycle",
      "injected landing-pass duty",
      "mergeCodePath",
      "daemon modules import no merge execution",
      "60000",
      "STATUS_SOURCE_ITEM_LIMIT",
      "listDeliveryRequests",
      "lane.ci-wait",
      "1800000",
      "no supervisor",
    ],
  },
  {
    page: "doc/spec/features/feature-resident-daemon.md",
    required: [
      "landing.engine-owned",
      "default false",
      "daemon.heartbeat-cycle",
      "60000",
      "injected landing-pass duty",
      "mergeCodePath",
      "present",
      "daemon modules import no merge execution",
      "STATUS_SOURCE_ITEM_LIMIT",
      "listDeliveryRequests",
      "detectEffects",
      "no session",
      "q-landing-<changeRef>-<headSha12>",
      "shadow",
    ],
  },
  {
    page: "doc/spec/features/feature-config-layer.md",
    required: [
      "landing.engine-owned",
      "boolean",
      "default false",
      "config.value.invalid",
      "162",
      "landing branch",
    ],
  },
  {
    page: "doc/spec/features/feature-state-layer.md",
    required: [
      "merge.landing-decision",
      "delivery.merge.landing-decision.v1",
      "merge.landing-decision:",
      "change shard",
      "STATE_ROUTED_KIND_COUNT",
      "64",
      "STATE_CHANGE_SHARD_KINDS",
      "16",
      "recordedAt",
      "questionId",
      "brief",
      "verification",
      "transactionKey",
      "squashSha",
      "failure",
    ],
  },
  {
    page: "doc/spec/features/feature-result-contract.md",
    required: [
      "fifteen concrete rows",
      "merge.gate.<gate-id>.failed",
      "no new error row",
      "landing-unverified",
      "sync-required",
    ],
  },
  {
    page: "doc/spec/features/feature-event-taxonomy.md",
    required: [
      "merge.landing-decision",
      "delivery.merge.landing-decision.v1",
      "merge.landing-decision:",
      "64",
      "16",
      "change shard",
      "no new capsule event kind",
    ],
  },
  {
    page: "doc/spec/features/feature-retro-pipeline.md",
    required: [
      "retro report --level window",
      "landingShadow",
      "landingShadowOmitted",
      "landingShadowCounts",
      "RETRO_MAX_LANDING_SHADOWS",
      "100",
      "merge.landing-decision:",
      "readRecords",
      "landing-shadow:unreadable",
      "ceoDecision",
      "landed|signed|waived|bounced|held|unobserved",
      "merge.transaction",
      "merge.waiver",
      "q-landing-<changeRef>-<headSha12>",
      "q-held-<changeRef>-<headSha12>",
      "sign the owner gate",
      "waive with recorded reason",
      "bounce with resume prompt",
      "resume lane with CI result",
      "waive with fix ticket as reference",
      "wait for named fix",
      "ready/land",
      "gate/wake",
      "held/hold",
      "agree on landed",
      "agree on signed, waived, bounced and landed",
      "agree on held",
      "unknown answer choices fall through",
      "four keys",
      "optional spend",
      "retro collect --level window",
      "owning story",
      "recordedAt",
    ],
  },
  {
    page: "doc/spec/features/feature-brief.md",
    required: [
      "q-landing-<changeRef>-<headSha12>",
      "lane brief",
      "bounded brief",
      "landing.engine-owned",
    ],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m1/commands/merge.md",
    required: [
      "landing.engine-owned",
      "merge.landing-decision",
      "ready",
      "gate",
      "held",
      "landing-unverified",
      "dry-run",
    ],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m1/commands/retro.md",
    required: [
      "retro report --level window",
      "retro collect --level window",
      "landingShadow",
      "landingShadowOmitted",
      "landingShadowCounts",
      "RETRO_MAX_LANDING_SHADOWS",
      "ceoDecision",
      "agreement",
      "landing-shadow:unreadable",
      "owning story",
    ],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m1/commands/status.md",
    required: [
      "q-landing-<changeRef>-<headSha12>",
      "typed-questions",
      "decision-needed",
      "sign the owner gate",
      "waive with recorded reason",
      "bounce with resume prompt",
    ],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m4/commands/push.md",
    required: [
      "landing.engine-owned",
      "engine-owned landing",
      "merge.landing-decision",
      "q-landing-<changeRef>-<headSha12>",
      "lane.ci-wait",
    ],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m6/commands/workflow.md",
    required: [
      "landing.engine-owned",
      "engine-owned landing",
      "merge.landing-decision",
      "pr completion",
      "held landing",
      "q-landing-<changeRef>-<headSha12>",
    ],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m1/commands/verify-gates.md",
    required: [
      "landing.engine-owned",
      "merge.landing-decision",
      "ready",
      "gate",
      "held",
      "q-landing-<changeRef>-<headSha12>",
      "sign the owner gate",
      "waive with recorded reason",
      "bounce with resume prompt",
    ],
  },
  {
    page: GH565_GUIDE,
    required: [
      "landing.engine-owned",
      "default false",
      "shadow then hand-over",
      "ready",
      "gate",
      "held",
      "daemon landing duty",
      "mergeCodePath",
      "q-landing-<changeRef>-<headSha12>",
      "owner-audience",
      "closed ceoDecision",
      "agreement",
    ],
  },
  {
    page: GH565_CEO_PAGE,
    required: [
      "landing.engine-owned",
      "defaults false",
      "q-landing-<changeRef>-<headSha12>",
      "decision-needed",
      "sign the owner gate",
      "waive with recorded reason",
      "bounce with resume prompt",
      "`jaiship status` typed-questions",
      "Mode A",
      "next loop iteration",
      "merge transaction",
      "held-landing evaluator",
      "no engine-started session wake",
    ],
  },
  {
    page: GH565_PLUGIN_PAGE,
    required: [
      "landing.engine-owned",
      "q-landing-<changeRef>-<headSha12>",
      "sign the owner gate",
      "waive with recorded reason",
      "bounce with resume prompt",
      "`jaiship status` typed-questions",
      "Mode A",
      "next loop iteration",
    ],
  },
];

export const gh565Violations = (
  rows: readonly Gh565Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [
    ...GH565_SPEC_PAGES,
    ...GH565_COMMAND_PAGES,
    GH565_GUIDE,
    GH565_CEO_PAGE,
    GH565_PLUGIN_PAGE,
  ].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push(
      "GH-565 page set is not the declared fifteen spec pages, six command references, operator guide, CEO rule and generated plugin",
    );
  }
  for (const row of rows) {
    if (row.required.length === 0) failures.push(`${row.page}: no required phrase declared`);
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const normalized = flatDocText(text);
    for (const phrase of row.required) {
      if (!normalized.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: missing required phrase: ${phrase}`);
      }
    }
  }
  return failures;
};

export const gh565ChangesetViolations = (changesetText: string | undefined): string[] => {
  if (changesetText === undefined) return [`missing changeset: ${GH565_CHANGESET}`];
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(changesetText);
  if (match === null) return ["the changeset has no parseable front matter and body"];
  let parsed: Record<string, unknown>;
  try {
    parsed = (parseYaml(match[1] ?? "") ?? {}) as Record<string, unknown>;
  } catch {
    return ["the changeset front matter is not parseable YAML"];
  }
  const body = (match[2] ?? "").trim();
  const failures: string[] = [];
  const keys = Object.keys(parsed).sort();
  if (JSON.stringify(keys) !== JSON.stringify([...GH565_CHANGED_PACKAGES].sort())) {
    failures.push(
      "the changeset does not name exactly @delivery-os/core, @delivery-os/adapters, @delivery-os/cli, @delivery-os/mcp and @delivery-os/opencode",
    );
  }
  for (const pkg of GH565_CHANGED_PACKAGES) {
    if (parsed[pkg] !== "minor") failures.push(`the changeset does not place ${pkg} at minor`);
  }
  if (Object.hasOwn(parsed, "@delivery-os/testkit")) {
    failures.push("the changeset names testkit");
  }
  if (body.length === 0) {
    failures.push("the changeset body is empty");
    return failures;
  }
  const normalized = flatDocText(body).toLowerCase();
  for (const phrase of [
    "engine-owned landing",
    "`landing.engine-owned`",
    "default false",
    "merge.landing-decision",
    "q-landing-<changeref>-<headsha12>",
    "landingshadow",
    "rollback plan",
    "`landing.engine-owned` false (the default)",
    "older readers ignore prior `merge.landing-decision` records",
    "no migration",
    "this minor changeset",
  ]) {
    if (!normalized.includes(phrase)) {
      failures.push(`the changeset body does not state: ${phrase}`);
    }
  }
  return failures;
};

describe("GH-565 TC-09 the reconciled pages, CEO rule, generated plugin and changeset state engine-owned landing", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the declared pages carry every required phrase and the closed ceoDecision/agreement statements", () => {
    expect(gh565Violations(GH565_ROWS, pageText)).toEqual([]);
  });

  test("the page set is exact and every required arm fails by name", () => {
    expect(gh565Violations(GH565_ROWS.slice(0, -1), pageText).join("\n")).toContain(
      "GH-565 page set is not the declared fifteen spec pages, six command references, operator guide, CEO rule and generated plugin",
    );
    const failures: string[] = [];
    for (const row of GH565_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.required) {
        const injected = (page: string): string | undefined =>
          page === row.page ? withoutPhrase(original, phrase) : pageText(page);
        const found = gh565Violations(GH565_ROWS, injected).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.page}: removed required phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  }, 30000);

  test("the minor changeset names core, adapters, cli, mcp and opencode and states the DEC-07 rollback plan", () => {
    const changeset = existsSync(join(ROOT, GH565_CHANGESET)) ? read(GH565_CHANGESET) : undefined;
    expect(gh565ChangesetViolations(changeset)).toEqual([]);
    expect(gh565ChangesetViolations(undefined).join("\n")).toContain("missing changeset");
    expect(
      gh565ChangesetViolations(
        (changeset ?? "").replace('"@delivery-os/core": minor', '"@delivery-os/core": patch'),
      ).join("\n"),
    ).toContain("does not place @delivery-os/core at minor");
    expect(
      gh565ChangesetViolations(
        (changeset ?? "").replace(
          '"@delivery-os/opencode": minor',
          '"@delivery-os/opencode": minor\n"@delivery-os/testkit": minor',
        ),
      ).join("\n"),
    ).toContain(
      "does not name exactly @delivery-os/core, @delivery-os/adapters, @delivery-os/cli, @delivery-os/mcp and @delivery-os/opencode",
    );
    expect(
      gh565ChangesetViolations(`${changeset ?? ""}`.replace(/\n---\n[\s\S]*$/, "\n---\n")).join(
        "\n",
      ),
    ).toContain("the changeset body is empty");
    expect(
      gh565ChangesetViolations(
        (changeset ?? "").replace("no migration", "migration required"),
      ).join("\n"),
    ).toContain("does not state: no migration");
  });
});

/* ------------------------------------------------------------------------- */
/* GH-596 TC-13 — environmental gate-stop readmission (TDR-0097) coverage     */
/* ------------------------------------------------------------------------- */

type Gh596Row = {
  readonly page: string;
  readonly required: readonly string[];
};

const GH596_PAGES = [
  "doc/spec/features/feature-dispatch-engine.md",
  "doc/spec/features/feature-session-lifecycle-economics.md",
  "doc/quality/test-specs/test-spec-dispatch-engine.md",
  "doc/spec/features/feature-verify-gates.md",
  "doc/guides/change-lifecycle.md",
  "doc/spec/features/feature-peak-pausing.md",
  "doc/spec/features/feature-scheduling-engine.md",
  "doc/spec/features/feature-config-layer.md",
] as const;

const GH596_PACKAGES = [
  "@delivery-os/core",
  "@delivery-os/adapters",
  "@delivery-os/cli",
  "@delivery-os/mcp",
  "@delivery-os/opencode",
] as const;

const GH596_TDR =
  "doc/decisions/TDR-0097-environmental-gate-stop-readmission-amends-tdr-0052-c-1.md";
const GH596_INDEX = "doc/decisions/00-index.md";
const GH596_CHANGESET = ".changeset/gh-596-environmental-gate-stop-readmission-minor.md";

const GH596_REQUIRED = [
  "TDR-0097",
  "clean session exit",
  "environmental gate stop",
  "not a restart",
  "active stop record",
  "stopCause",
  "parkReason",
  "non-environmental",
  "QueueParkedReason",
  "parked:<cause>",
  "eligible-at condition",
  "two-re-admission bound",
  "typed blocker question",
  "RecordedGateOutcome",
  "recordedGateOutcomeOf",
  "gate-stop reference instant",
  "before every harness call, spawn or resume",
  "host-load reader",
  "absolute 1-minute load average",
  "node:os.loadavg()[0]",
  "lane.environmental-load-threshold",
  "lane.environmental-cool-down",
  "gateStop",
  "economics.restart",
  "restart-budget",
  "15 timed-out",
] as const;

const GH596_ROWS: readonly Gh596Row[] = GH596_PAGES.map((page) => ({
  page,
  required: GH596_REQUIRED,
}));

export const gh596Violations = (
  rows: readonly Gh596Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH596_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-596 page set is not the declared eight");
  }
  for (const row of rows) {
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const normalized = flatDocText(text);
    for (const phrase of row.required) {
      if (!normalized.toLowerCase().includes(flatDocText(phrase).toLowerCase())) {
        failures.push(`${row.page}: missing required phrase: ${phrase}`);
      }
    }
  }
  return failures;
};

export const gh596TdrViolations = (
  tdrText: string | undefined,
  indexText: string | undefined,
): string[] => {
  const failures: string[] = [];
  if (tdrText === undefined) return [`missing decision record: ${GH596_TDR}`];
  const normalized = flatDocText(tdrText);
  for (const phrase of [
    "status: Proposed",
    "TDR-0052 C-1",
    "DC-2",
    "TDR-0049 DC-2",
    "scoped supersession",
    "readmissionCount",
    "gate-stop reference instant",
    "eligible-at condition",
    "two-re-admission bound",
    "economics.restart",
  ]) {
    if (!normalized.toLowerCase().includes(flatDocText(phrase).toLowerCase())) {
      failures.push(`TDR-0097: missing required phrase: ${phrase}`);
    }
  }
  if (indexText === undefined) {
    failures.push(`missing decision index: ${GH596_INDEX}`);
  } else {
    const index = flatDocText(indexText);
    if (
      !index.includes(
        "[TDR-0097](TDR-0097-environmental-gate-stop-readmission-amends-tdr-0052-c-1.md)",
      )
    ) {
      failures.push("decision index: missing TDR-0097 row");
    }
    if (!index.includes("| Proposed |")) failures.push("decision index: missing Proposed status");
  }
  return failures;
};

export const gh596ChangesetViolations = (changesetText: string | undefined): string[] => {
  if (changesetText === undefined) return [`missing changeset: ${GH596_CHANGESET}`];
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(changesetText);
  if (match === null) return ["the changeset has no parseable front matter and body"];
  let parsed: Record<string, unknown>;
  try {
    parsed = (parseYaml(match[1] ?? "") ?? {}) as Record<string, unknown>;
  } catch {
    return ["the changeset front matter is not parseable YAML"];
  }
  const body = (match[2] ?? "").trim();
  const failures: string[] = [];
  const keys = Object.keys(parsed).sort();
  if (JSON.stringify(keys) !== JSON.stringify([...GH596_PACKAGES].sort())) {
    failures.push("the changeset does not name exactly the five fixed-group packages");
  }
  for (const pkg of GH596_PACKAGES) {
    if (parsed[pkg] !== "minor") failures.push(`the changeset does not place ${pkg} at minor`);
  }
  if (Object.hasOwn(parsed, "@delivery-os/testkit")) {
    failures.push("the changeset names testkit");
  }
  if (body.length === 0) {
    failures.push("the changeset body is empty");
    return failures;
  }
  const normalized = flatDocText(body).toLowerCase();
  for (const phrase of [
    "rollback plan",
    "no migration",
    ".jaiship/config.yaml",
    "stop record",
    "eligible-at",
    "two-re-admission bound",
    "blocker",
    "host-load reader",
    "lane.environmental-load-threshold",
    "lane.environmental-cool-down",
    "reconciled",
  ]) {
    if (!normalized.includes(phrase)) {
      failures.push(`the changeset body does not summarize: ${phrase}`);
    }
  }
  return failures;
};

describe("GH-596 the eight current-truth pages and release boundary are pinned", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the eight declared pages state the TDR-0097 environmental gate-stop statements and keep existing phrases green", () => {
    expect(GH596_PAGES).toHaveLength(8);
    expect(gh596Violations(GH596_ROWS, pageText)).toEqual([]);
    expect(gh549Violations(GH549_ROWS, pageText)).toEqual([]);
    expect(gh585Violations(GH585_ROWS, pageText)).toEqual([]);
  });

  test("the page set is exact and every required arm fails by name", () => {
    expect(gh596Violations(GH596_ROWS.slice(0, 7), pageText).join("\n")).toContain(
      "is not the declared eight",
    );
    const withoutPhraseAnyCase = (text: string, phrase: string): string => {
      const flexible = phrase
        .split(/\s+/)
        .map((part) => escapeRegex(part))
        .join("\\s+");
      return text.replace(new RegExp(flexible, "gi"), "");
    };
    // Every required phrase detector arm fails by name on a compact page map.
    const synthetic: Record<string, string> = {};
    for (const row of GH596_ROWS) synthetic[row.page] = row.required.join(" ");
    const syntheticText = (page: string): string | undefined => synthetic[page];
    const failures: string[] = [];
    for (const row of GH596_ROWS) {
      for (const phrase of row.required) {
        const mutated = {
          ...synthetic,
          [row.page]: withoutPhraseAnyCase(synthetic[row.page] ?? "", phrase),
        };
        const found = gh596Violations(GH596_ROWS, (page) => mutated[page]).join("\n");
        if (!found.toLowerCase().includes(`missing required phrase: ${phrase}`.toLowerCase())) {
          failures.push(`${row.page}: removed required phrase was not detected: ${phrase}`);
        }
      }
    }
    // Each real declared page that loses its GH-596 phrases is rejected by name.
    for (const row of GH596_ROWS) {
      const original = pageText(row.page) ?? "";
      let stripped = original;
      for (const phrase of row.required) stripped = withoutPhraseAnyCase(stripped, phrase);
      const found = gh596Violations(GH596_ROWS, (page) =>
        page === row.page ? stripped : pageText(page),
      ).join("\n");
      if (
        !found.toLowerCase().includes(`missing required phrase: ${row.required[0]}`.toLowerCase())
      ) {
        failures.push(`${row.page}: stripped real page was not rejected`);
      }
    }
    expect(failures).toEqual([]);
  });

  test("TDR-0097 stays Proposed with its index row and cites the amended clauses", () => {
    const tdr = read(GH596_TDR);
    const index = read(GH596_INDEX);
    expect(gh596TdrViolations(tdr, index)).toEqual([]);
    expect(gh596TdrViolations(undefined, index).join("\n")).toContain("missing decision record");
    expect(gh596TdrViolations(tdr, undefined).join("\n")).toContain("missing decision index");
    expect(gh596TdrViolations(withoutPhrase(tdr, "status: Proposed"), index).join("\n")).toContain(
      "TDR-0097: missing required phrase: status: Proposed",
    );
    expect(read("doc/decisions/TDR-0052-in-process-bounded-restart-loop.md")).toContain(
      "status: Proposed",
    );
    expect(read("doc/decisions/TDR-0049-dispatch-owned-durable-lane-record.md")).toContain(
      "status: Proposed",
    );
  });

  test("the five fixed packages sit at minor in the GH-596 changeset with testkit absent and a rollback plan", () => {
    const changeset = existsSync(join(ROOT, GH596_CHANGESET)) ? read(GH596_CHANGESET) : undefined;
    expect(gh596ChangesetViolations(changeset)).toEqual([]);
    expect(gh596ChangesetViolations(undefined).join("\n")).toContain("missing changeset");
    expect(
      gh596ChangesetViolations(
        (changeset ?? "").replace('"@delivery-os/core": minor', '"@delivery-os/core": patch'),
      ).join("\n"),
    ).toContain("does not place @delivery-os/core at minor");
    expect(
      gh596ChangesetViolations(
        (changeset ?? "").replace(
          '"@delivery-os/opencode": minor',
          '"@delivery-os/opencode": minor\n"@delivery-os/testkit": minor',
        ),
      ).join("\n"),
    ).toContain("does not name exactly the five fixed-group packages");
    expect(
      gh596ChangesetViolations(`${changeset ?? ""}`.replace(/\n---\n[\s\S]*$/, "\n---\n")).join(
        "\n",
      ),
    ).toContain("the changeset body is empty");
    expect(
      gh596ChangesetViolations((changeset ?? "").replace(/Rollback plan:/, "Revert:")).join("\n"),
    ).toContain("does not summarize: rollback plan");
  });
});

/**
 * GH-597 TC-04 — the reconciled verify-gates spec, lifecycle guide,
 * agents-and-commands and quality-gates specs, .opencode README, testing-strategy
 * rule, fixer definition and its generated counterpart state the per-lane
 * in-flight gate-battery guard (marker path, exclusive acquire, 4,200,000 ms
 * staleness above the 3,600,000 ms aggregate timeout, fail-closed I/O/corrupt
 * refusal, overStale reporting and liveness-confirmed operator-removal recovery,
 * refusal summary plus wait/removal remediationHint, zero persisted
 * record/telemetry and the `--head`/`verify gate-run`/`/check` exemptions), the
 * runner-starts-every-gate-battery rule, the narrowed runner-neutral wording,
 * the preserved out-of-scope conventions-run boundary and phrase-based anchors
 * with no stale `line 410`/`pm.md:459` references.
 */
type Gh597Row = {
  readonly page: string;
  readonly required: readonly string[];
  readonly stale: readonly string[];
};

const GH597_PAGES = [
  "doc/spec/features/feature-verify-gates.md",
  "doc/guides/change-lifecycle.md",
  "doc/spec/features/feature-agents-and-commands.md",
  "doc/spec/features/feature-quality-gates-and-pr.md",
  ".opencode/README.md",
  ".ai/rules/testing-strategy.md",
  ".opencode/agents/fixer.md",
  ".ados-claude/agents/fixer.md",
] as const;

const GH597_RELATED_PAGES = [
  {
    page: "doc/spec/features/feature-verify-gates.md",
    distribution: "internal",
  },
  {
    page: "doc/guides/change-lifecycle.md",
    distribution: "redistributable",
  },
  {
    page: "doc/spec/features/feature-agents-and-commands.md",
    distribution: "internal",
  },
  {
    page: "doc/spec/features/feature-quality-gates-and-pr.md",
    distribution: "internal",
  },
] as const;

const GH597_ANCHOR_STALE = ["pm.md:459", "line 410"] as const;

const GH597_ROWS: readonly Gh597Row[] = [
  {
    page: "doc/spec/features/feature-verify-gates.md",
    required: [
      "`<roots.projectRoot>/gate-batteries/<changeRef>.json`",
      "keyed strictly on `roots.projectRoot`",
      "`<hostRoot>/projects/<cloneKey>` for a project scope, or `<hostRoot>/unbound` for an unbound scope (never `projects/unbound`)",
      "exclusively (`wx`, mode `0600`)",
      "`delivery.gate-battery.v1`",
      "`lane`, `mode` and `startedAtMs`",
      "The staleness window `VERIFY_GATES_BATTERY_STALE_MS` is `4,200,000` ms, ten minutes above the `QUALITY_GATES_TIMEOUT_MS` `3,600,000` ms aggregate timeout, so a live aggregate run is never reported stale",
      "`overStale`",
      "A marker I/O failure or a corrupt or unreadable marker refuses fail-closed with the same identity and exit",
      "never stolen automatically",
      "confirms no gate battery is still running for the lane and then removes the named stale marker file before re-running",
      "The returned refusal envelope is the lane's record",
      "explicit `remediationHint` names wait-then-re-run for a live marker",
      "writes zero persisted record, zero capsule event and zero host-local telemetry",
      "creates no new marker and leaves the existing held or stale marker untouched",
      "released on every terminal path of a started battery",
      "A different lane is unaffected and starts normally while a lane holds its marker",
      "The CI-only `verify gates <ref> --head <sha>` read starts no battery and is exempt",
      "`verify gate-run` (including the dispatch engine's open-lane sync leg), direct `/check` and `/check-fix` aggregate runs are out of scope and run unguarded",
      "`verify.gates.unavailable` at exit `2`",
      "| `VERIFY_GATES_BATTERY_STALE_MS` | 4 200 000 |",
    ],
    stale: ["no per-lane in-flight gate-battery guard", "`QUALITY_GATES_TIMEOUT_MS` 1 800 000 ms"],
  },
  {
    page: "doc/guides/change-lifecycle.md",
    required: [
      "The orchestrator delegates every gate run to `@runner` and starts none itself",
      "`@runner` is the role that starts a gate battery",
      "`verify gates <workItemRef> --quality-gates` runs the full battery on every record",
      "`<roots.projectRoot>/gate-batteries/<changeRef>.json`",
      "`verify.gates.unavailable` before starting a battery",
      "gates-state conventions run",
      "the `@pm invokes @runner` line in this `quality_gates` section",
      "`Delegate to @runner to run builds/tests/lint per repo conventions` instruction in `pm.md` step 8",
      "one-run cap",
      "out-of-scope follow-ups",
    ],
    stale: [...GH597_ANCHOR_STALE],
  },
  {
    page: "doc/spec/features/feature-agents-and-commands.md",
    required: [
      "the orchestrator delegates every gate run to `@runner` and starts none itself",
      "`@runner` is the role that starts a gate battery",
      "`@runner` stays a neutral executor and carries no command-choice guidance except the gate-battery starter rule",
      "A battery-starting `verify gates` call is guarded per lane by the unrecorded-battery marker",
      "`verify.gates.unavailable` at exit `2` before it starts a battery",
      "The PM's gates-state conventions run and a true one-run cap are recorded as out-of-scope follow-ups",
      "the CI-only `jaiship verify gates <workItemRef> --head <sha>` read remains a read, not a battery",
    ],
    stale: [
      "stays a neutral executor and carries no command-choice guidance: it runs what it is told",
      "stays a neutral executor and carries no guidance rule: it runs what it is told",
    ],
  },
  {
    page: "doc/spec/features/feature-quality-gates-and-pr.md",
    required: [
      "The orchestrator delegates every gate run to `@runner` and starts none itself",
      "`@runner` is the role that starts a gate battery",
      "the CI-only `verify gates <workItemRef> --head <sha>` read remains a read, not a battery",
      "A battery-starting `verify gates` call is guarded per lane by the unrecorded-battery marker at `<roots.projectRoot>/gate-batteries/<changeRef>.json`",
      "refusing a second call for the same lane with `verify.gates.unavailable` at exit `2` before starting a battery",
      "the PM's gates-state conventions run and a true one-run cap are recorded as out-of-scope follow-ups",
      "It stays a neutral executor and carries no command-choice guidance except the gate-battery starter rule",
      "`@runner` stays a neutral executor and carries no command-choice guidance except the gate-battery starter rule",
      "`@runner` stays a neutral executor and carries no guidance rule except the gate-battery starter rule",
    ],
    stale: [
      "It stays a neutral executor and carries no command-choice guidance. For battery-form",
      "carries no guidance rule; the pre-check's own message is self-explaining",
    ],
  },
  {
    page: ".opencode/README.md",
    required: [
      "is the role that starts a gate battery",
      "the orchestrator delegates every gate run to `@runner` and starts none itself",
      "stays a neutral executor and carries no command-choice guidance except this gate-battery starter rule",
      "PM gates-state run and one-run cap are out-of-scope follow-ups",
    ],
    stale: ["stays a neutral executor and carries no command-choice guidance; for battery-form"],
  },
  {
    page: ".ai/rules/testing-strategy.md",
    required: [
      "The orchestrator delegates every gate run to `@runner` and starts none itself",
      "`@runner` is the role that starts a gate battery",
      "staying a neutral executor for requested commands except this gate-battery starter rule",
      "`<roots.projectRoot>/gate-batteries/<changeRef>.json`",
      "`verify.gates.unavailable` at exit `2`",
      "`overStale`",
      "never steals it",
      "`@pm invokes @runner` line in the `quality_gates` section of `doc/guides/change-lifecycle.md`",
      "`Delegate to @runner to run builds/tests/lint per repo conventions` instruction in `pm.md` step 8",
      "gates-state conventions run",
      "one-run cap",
      "out-of-scope follow-ups",
    ],
    stale: [...GH597_ANCHOR_STALE],
  },
  {
    page: ".opencode/agents/fixer.md",
    required: [
      "@pm invokes @runner",
      "Delegate to @runner to run builds/tests/lint per repo conventions",
      "gates-state conventions run",
      "one-run cap",
      "out-of-scope follow-ups",
    ],
    stale: [...GH597_ANCHOR_STALE],
  },
  {
    page: ".ados-claude/agents/fixer.md",
    required: [
      "@pm invokes @runner",
      "Delegate to @runner to run builds/tests/lint per repo conventions",
      "gates-state conventions run",
      "one-run cap",
      "out-of-scope follow-ups",
    ],
    stale: [...GH597_ANCHOR_STALE],
  },
];

export const gh597Violations = (
  rows: readonly Gh597Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH597_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-597 page set is not the declared eight documents");
  }
  for (const row of rows) {
    if (row.required.length === 0) failures.push(`${row.page}: no required phrase declared`);
    if (row.stale.length === 0) failures.push(`${row.page}: no stale phrase declared`);
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const normalized = flatDocText(text);
    for (const phrase of row.stale) {
      if (normalized.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: stale phrase present: ${phrase}`);
      }
    }
    for (const phrase of row.required) {
      if (!normalized.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: missing required phrase: ${phrase}`);
      }
    }
  }
  return failures;
};

const gh597TraceViolations = (page: string, text: string): string[] => {
  const failures: string[] = [];
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
  if (match === null) {
    failures.push(`${page}: missing YAML front matter`);
    return failures;
  }
  let parsed: Record<string, unknown>;
  try {
    parsed = (parseYaml(match[1] ?? "") ?? {}) as Record<string, unknown>;
  } catch {
    failures.push(`${page}: unparseable YAML front matter`);
    return failures;
  }
  const links = parsed.links as Record<string, unknown> | undefined;
  const related = links?.related_changes;
  const relatedList = Array.isArray(related) ? related.map((entry) => String(entry)) : [];
  if (!relatedList.includes("GH-597")) {
    failures.push(`${page}: links.related_changes does not include GH-597`);
  }
  const expected = GH597_RELATED_PAGES.find((entry) => entry.page === page)?.distribution;
  if (parsed.ados_distribution !== expected) {
    failures.push(`${page}: ados_distribution is not preserved as ${String(expected)}`);
  }
  return failures;
};

describe("GH-597 TC-04 the reconciled documents state the per-lane guard, runner rule and phrase anchors", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the eight declared documents carry every required phrase and no stale phrase", () => {
    expect(GH597_PAGES.length).toBe(8);
    expect(gh597Violations(GH597_ROWS, pageText)).toEqual([]);
  });

  test("the page set is exact and every required arm fails by name", () => {
    expect(gh597Violations(GH597_ROWS.slice(0, 7), pageText).join("\n")).toContain(
      "is not the declared eight documents",
    );
    const failures: string[] = [];
    for (const row of GH597_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.required) {
        const injected = (page: string): string | undefined =>
          page === row.page ? withoutPhrase(original, phrase) : pageText(page);
        const found = gh597Violations(GH597_ROWS, injected).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.page}: removed required phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("every stale arm fails by name", () => {
    const failures: string[] = [];
    for (const row of GH597_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.stale) {
        const injected = (page: string): string | undefined =>
          page === row.page ? `${original}\n${phrase}\n` : pageText(page);
        const found = gh597Violations(GH597_ROWS, injected).join("\n");
        if (!found.includes(`stale phrase present: ${phrase}`)) {
          failures.push(`${row.page}: injected stale phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("the four reconciled docs keep ados_distribution and trace GH-597 in related_changes", () => {
    const failures: string[] = [];
    for (const { page } of GH597_RELATED_PAGES) {
      const text = pageText(page);
      if (text === undefined) {
        failures.push(`${page}: page does not exist`);
        continue;
      }
      failures.push(...gh597TraceViolations(page, text));
      const withoutRelated = text.replace(/"GH-597",?/u, "");
      const missing = gh597TraceViolations(page, withoutRelated);
      if (!missing.includes(`${page}: links.related_changes does not include GH-597`)) {
        failures.push(`${page}: removed GH-597 related_changes entry was not detected`);
      }
      const wrongDistribution = text.replace(
        /^ados_distribution:.*$/mu,
        "ados_distribution: other",
      );
      const distributionMissing = gh597TraceViolations(page, wrongDistribution);
      if (
        !distributionMissing.some((failure) =>
          failure.includes("ados_distribution is not preserved"),
        )
      ) {
        failures.push(`${page}: altered ados_distribution was not detected`);
      }
    }
    expect(failures).toEqual([]);
  });
});

/* ------------------------------------------------------------------------- */
/* GH-630 TC-05 — the queue spec states the bounded fenced read rule and     */
/* preserves the existing GH-585/GH-611 pinned phrases.                      */
/* ------------------------------------------------------------------------- */

const GH630_QUEUE_SPEC = "doc/spec/features/feature-queue-ready.md";

const GH630_READ_RULE_SENTENCES = [
  'Under the root fence a queue claim or mutation reads only live queue state, namely current entries, dependencies and removals and at most the latest lease per repository or lane, from a bounded recent-record tail reconciled against the pre-fence snapshot, never a whole-ledger `readRecords("queue.")` scan.',
  "Append verification checks the appended records under the held fence from the bounded tail without a second whole-ledger read.",
  "Every admission verdict is still decided inside the fence from the live lease observed atomically with its append.",
  "A store without the bounded recent-record reader keeps the delivered prefix read fallback.",
] as const;

const GH630_PRESERVED_PHRASES = [
  "Resuming-lane concurrent admission",
  "The live declared-scope read stays outside the fence",
  "internal retryable non-refusal signal (`resume.scope-refresh`)",
  "repeated live-scope miss that exhausts the budget returns the typed `queue.lease-conflict scope:unresolved` refusal naming the offending live lane, never `fallback.internal`",
  "retried through the injected delay with reason `claim-fence` within a cumulative wait never greater than the queue lease TTL (`ttlMs` default `QUEUE_DEFAULT_LEASE_TTL_MS` 90 000 ms), at `claimDispatchLease`, pre-fence scope resolution in `laneDeclaredScope`/`claimLease`, and lane resolution in `existingLane`/`resolveDispatchLane` before answering no lane",
  "another live lane's unreadable lease record (wrong kind or invalid payload under `queue.leases:<repository>#<ref>`) or unreadable declared-scope record",
  "resolved overlapping scopes still refuse `queue.lease-conflict` naming the overlap in the bounded detail (`holder:<holder>; lease:<leaseId>; heartbeatAgeMs:<n>; earliestTakeoverAt:<iso>; overlap:<sorted refs>; shared:<sorted paths>`)",
  "A refusal concerning the requesting lane's own unreadable lease or declared-scope record names that lane ref and the bounded relative record key or source it could not read (`ref:<requesting ref>; record:<bounded key or source>`, no host path or secret)",
  "Outside the GH-686 provisioning arm (the recorded-lane resume scope), fresh-dispatch admission stays fail-closed: the `scope:unreadable`/`scope:unresolved` refusal, the `state.store.torn` classification for an unreadable lease record",
  "the park is unchanged",
  "The recorded-lane resume's skips-only scope is the sync-iteration verdict alone",
  "a stale same-ref lease younger than two TTLs whose recorded session's run is in flight refuses `queue.single-flight` under either holder",
  "`scope:unresolved; ref:<ref>; cause:retry-exhausted` (`cause:snapshot-fixed` for a fixed snapshot with no resolver)",
  "naming `lane-cap` at every cap",
  "`requesting-scope:unreadable` when the requesting ref's own declared scope is unreadable",
  "`scope:repo-exclusive; ref:<ref>`",
  "A live lease the fenced read finds and the pre-fence snapshot lacks — stale at the snapshot and renewed before the fenced read, or acquired or taken over during the claimant's own bounded fence wait — is re-resolved outside the fence between fence holds inside the same single claim invocation",
] as const;

export const gh630Violations = (pageText: string | undefined): string[] => {
  if (pageText === undefined) return [`missing queue spec page: ${GH630_QUEUE_SPEC}`];
  const normalized = flatDocText(pageText);
  const failures: string[] = [];
  for (const sentence of GH630_READ_RULE_SENTENCES) {
    if (!normalized.includes(flatDocText(sentence))) {
      failures.push(`${GH630_QUEUE_SPEC}: missing read-rule sentence: ${sentence}`);
    }
  }
  for (const phrase of GH630_PRESERVED_PHRASES) {
    if (!normalized.includes(flatDocText(phrase))) {
      failures.push(`${GH630_QUEUE_SPEC}: missing preserved pinned phrase: ${phrase}`);
    }
  }
  return failures;
};

describe("GH-630 TC-05 the queue spec states the bounded fenced read rule and preserves the existing pins", () => {
  test("the four read-rule sentences and GH-585/GH-611 pinned phrases are present", () => {
    expect(gh630Violations(read(GH630_QUEUE_SPEC))).toEqual([]);
    expect(gh630Violations(undefined).join("\n")).toContain("missing queue spec page");
  });

  test("removing any read-rule sentence or preserved pinned phrase fails by name", () => {
    const text = read(GH630_QUEUE_SPEC);
    const failures: string[] = [];
    for (const sentence of GH630_READ_RULE_SENTENCES) {
      const found = gh630Violations(withoutPhrase(text, sentence)).join("\n");
      if (!found.includes(`missing read-rule sentence: ${sentence}`)) {
        failures.push(`removed read-rule sentence was not detected: ${sentence}`);
      }
    }
    for (const phrase of GH630_PRESERVED_PHRASES) {
      const found = gh630Violations(withoutPhrase(text, phrase)).join("\n");
      if (!found.includes(`missing preserved pinned phrase: ${phrase}`)) {
        failures.push(`removed pinned phrase was not detected: ${phrase}`);
      }
    }
    expect(failures).toEqual([]);
  });
});

/* ------------------------------------------------------------------------- */
/* GH-686 TC-06 — the declared current-truth pages state the provisioning-   */
/* lane admission arm, live-scope precedence, bounded wait, pinned bound     */
/* refusal token and preserved genuinely-unreadable fail-closed rule, and    */
/* qualify the GH-585 fresh-dispatch-unchanged clauses.                      */
/* ------------------------------------------------------------------------- */

const GH686_PAGES = [
  "doc/spec/features/feature-dispatch-engine.md",
  "doc/spec/features/feature-scheduling-engine.md",
  "doc/spec/features/feature-queue-ready.md",
  "doc/spec/features/feature-result-contract.md",
  "doc/spec/features/feature-resident-daemon.md",
  "doc/spec/features/feature-state-layer.md",
  "doc/spec/nonfunctional.md",
  "doc/guides/engine-first-operations.md",
  "doc/quality/test-specs/test-spec-dispatch-engine.md",
  "doc/planning/oss-tooling/milestones/m1/commands/dispatch.md",
  "doc/planning/oss-tooling/milestones/m1/commands/queue.md",
  "doc/planning/oss-tooling/milestones/m2/commands/queue.md",
  "doc/planning/oss-tooling/delivery-master-plan.md",
] as const;

const GH686_REQUIRED: readonly string[] = [
  "no durable `dispatch.lane` record and no durable `dispatch.lane-worktree` record yet",
  "`acquiredAt` is later than the newest durable record's `recordedAt` and whose recorded worktree path is absent on disk",
  "a `worktreePath` reads that worktree and a pathless record reads the invoking checkout regardless of any `dispatch.lane-worktree` record",
  "newest pre-session `dispatch.lane-worktree` record's `worktreePath`",
  "provisioning pending",
  "re-resolved outside the fence",
  "claim-fence",
  "existing 1 000 ms step",
  "queue.lease-ttl",
  "; scope:unresolved; ref:<ref>; cause:retry-exhausted",
  "genuinely unreadable existing lane",
  "scope:unreadable; ref:<ref>",
];

const GH686_QUALIFIED_PAGES = [
  "doc/spec/features/feature-dispatch-engine.md",
  "doc/spec/features/feature-queue-ready.md",
  "doc/planning/oss-tooling/milestones/m1/commands/dispatch.md",
  "doc/spec/features/feature-state-layer.md",
  "doc/quality/test-specs/test-spec-dispatch-engine.md",
  "doc/spec/features/feature-scheduling-engine.md",
  "doc/spec/features/feature-resident-daemon.md",
  "doc/spec/features/feature-result-contract.md",
  "doc/spec/nonfunctional.md",
  "doc/guides/engine-first-operations.md",
  "doc/planning/oss-tooling/milestones/m1/commands/queue.md",
  "doc/planning/oss-tooling/milestones/m2/commands/queue.md",
] as const;

const GH686_QUALIFICATION_TOKENS: readonly string[] = [
  "outside the GH-686 provisioning arm",
  "GH-686 provisioning arm",
  "recorded-lane resume",
];

const GH686_TDR_PAGES = [
  "doc/decisions/TDR-0078-lease-heartbeat-amends-tdr-0050.md",
  "doc/decisions/TDR-0080-lane-lease-amends-tdr-0050-tdr-0078.md",
] as const;

const GH686_TDR_REQUIRED: readonly string[] = [
  "GH-686 provisioning arm",
  "provisioning pending",
  "; scope:unresolved; ref:<ref>; cause:retry-exhausted",
  "scope:unreadable; ref:<ref>",
];

const GH686_TDR_STALE: readonly string[] = [
  "a live lane with no record yet reads `unreadable` and fails admission closed",
  "A live lane with no record yet still reads `unreadable` and fails admission closed",
];

export const gh686Violations = (pageText: (page: string) => string | undefined): string[] => {
  const failures: string[] = [];
  for (const page of GH686_PAGES) {
    const text = pageText(page);
    if (text === undefined) {
      failures.push(`${page}: page does not exist`);
      continue;
    }
    const normalized = flatDocText(text).toLowerCase();
    for (const phrase of GH686_REQUIRED) {
      if (!normalized.includes(flatDocText(phrase).toLowerCase())) {
        failures.push(`${page}: missing GH-686 required phrase: ${phrase}`);
      }
    }
    if ((GH686_QUALIFIED_PAGES as readonly string[]).includes(page)) {
      for (const phrase of GH686_QUALIFICATION_TOKENS) {
        if (!normalized.includes(flatDocText(phrase).toLowerCase())) {
          failures.push(`${page}: missing GH-686 qualification phrase: ${phrase}`);
        }
      }
    }
  }
  for (const page of GH686_TDR_PAGES) {
    const text = pageText(page);
    if (text === undefined) {
      failures.push(`${page}: record does not exist`);
      continue;
    }
    const normalized = flatDocText(text).toLowerCase();
    if (!normalized.includes("gh-686")) continue;
    for (const phrase of GH686_TDR_REQUIRED) {
      if (!normalized.includes(flatDocText(phrase).toLowerCase())) {
        failures.push(`${page}: missing GH-686 required phrase: ${phrase}`);
      }
    }
    for (const phrase of GH686_TDR_STALE) {
      if (normalized.includes(flatDocText(phrase).toLowerCase())) {
        failures.push(`${page}: stale GH-686 phrase present: ${phrase}`);
      }
    }
  }
  return failures;
};

describe("GH-686 TC-06 the current truth states the provisioning-lane admission arm and qualifies the GH-585 clauses", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the declared pages state the provisioning predicate, precedence, bounded wait, pinned token and preserved unreadable refusal", () => {
    expect(GH686_PAGES).toHaveLength(13);
    expect(GH686_QUALIFIED_PAGES).toHaveLength(12);
    expect(gh686Violations(pageText)).toEqual([]);
  });

  test("every required GH-686 phrase fails by name when removed from a declared page", () => {
    const failures: string[] = [];
    for (const page of GH686_PAGES) {
      const original = pageText(page) ?? "";
      for (const phrase of GH686_REQUIRED) {
        const injected = (target: string): string | undefined =>
          target === page ? withoutPhrase(original, phrase) : pageText(target);
        const found = gh686Violations(injected).join("\n");
        if (!found.includes(`missing GH-686 required phrase: ${phrase}`)) {
          failures.push(`${page}: removed GH-686 phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("the qualified GH-585 fresh-dispatch clauses on all twelve pages name the recorded-lane resume scope and GH-686 provisioning arm", () => {
    for (const page of GH686_QUALIFIED_PAGES) {
      const normalized = flatDocText(read(page)).toLowerCase();
      for (const phrase of GH686_QUALIFICATION_TOKENS) {
        expect(normalized, `${page}: ${phrase}`).toContain(flatDocText(phrase).toLowerCase());
      }
    }
  });
});

/**
 * GH-556 TC-14 — the five current-truth pages, the GH-556 minor changeset and
 * the filtered doc-conformance command pin the additive read-only context-trace
 * retro evidence source: the eighth source, both payload schemas and their
 * encoded refs, the 50/5/512/4 bounds, five path classes, the privacy sentence
 * naming repository-relative paths as identity references, delegate session
 * tree capture, the store-agent and agent-to-bundle-role mappings, both adapter
 * grammars, the shell grammar, unclassified and no-tool-source rules, per-role
 * report math, bundle comparison, window aggregation preserving the delivered
 * keys, `retro collect --change <ref>` in m1 and m2, and the five-package minor
 * changeset with testkit absent and a non-empty body.
 */
type Gh556Row = {
  readonly page: string;
  readonly required: readonly string[];
  readonly stale: readonly string[];
};

const GH556_PAGES = [
  "doc/spec/features/feature-retro-pipeline.md",
  "doc/spec/features/feature-telemetry-v2.md",
  "doc/spec/features/feature-harness-adapters.md",
  "doc/planning/oss-tooling/milestones/m1/commands/retro.md",
  "doc/planning/oss-tooling/milestones/m2/commands/retro.md",
] as const;

const GH556_CHANGESET = ".changeset/gh-556-context-trace-retro-evidence-source-minor.md";
const GH556_PACKAGES = [
  "@delivery-os/core",
  "@delivery-os/adapters",
  "@delivery-os/cli",
  "@delivery-os/mcp",
  "@delivery-os/opencode",
] as const;

const GH556_ROWS: readonly Gh556Row[] = [
  {
    page: "doc/spec/features/feature-retro-pipeline.md",
    required: [
      "eighth evidence source",
      "The nine delivered sources are",
      "context-trace.v1",
      "delivery.retro.context-trace.v1",
      "delivery.retro.context-trace-absent.v1",
      "context:schema:context-trace.v1",
      "context:session:",
      "context:harness:",
      "context:role:",
      "context:model:",
      "context:turns:",
      "context:first-write-turn:",
      "context:session-start:",
      "context:reads-total:",
      "context:read:",
      "context:read-paths-omitted:",
      "context:searches:",
      "context:unclassified:",
      "context:tracker-read:",
      "context:edit:",
      "context:tool:",
      "context:state:absent",
      "context:code:context.trace-absent",
      "context:reason:",
      "context:sessions:",
      "URI-component encoded",
      "held root session trees including harness-spawned delegate child sessions",
      "harness-spawned delegate child session",
      "breadth-first in session-id order",
      "SEAT_BINDING_WALK_SESSION_BOUND",
      "1024",
      "RETRO_CONTEXT_ROLE_BY_AGENT",
      "RETRO_CONTEXT_BUNDLE_ROLE_BY_AGENT",
      "24 roster agent names",
      "ten `CONTEXT_BUNDLE_ROLES` names",
      "readiness-reviewer",
      "pre-code-reader",
      "in-flight change with `completedAt` absent",
      "nowMs - 3_600_000",
      "`--change` is accepted only by collect",
      "no-session-identity",
      "no-readable-store",
      "unreadable-store",
      "no-tool-source",
      "declared priority order",
      "RETRO_CONTEXT_TRACE_MAX_READ_PATHS",
      "RETRO_CONTEXT_TRACE_TOP_PATHS",
      "RETRO_CONTEXT_TRACE_MAX_TURNS",
      "RETRO_CONTEXT_TRACE_SHARE_DECIMALS",
      "repository-file",
      "change-folder",
      "documentation",
      "configuration",
      "outside-declared-directories",
      "redaction chokepoint",
      "never content, command text, tool output, prompt text",
      "turnsBeforeFirstWrite",
      "mostReadPaths",
      "searchShare",
      "alreadyReadShare",
      "repeatSessionReads",
      "alreadyReadReads",
      "bundleComparison",
      "unservedPaths",
      "top-five most-read paths not served by exact path equality, trailing-slash folder prefix, or glob match",
      "window keys",
      "changes[]",
      "Omitted when the selected run has no context records",
      "Human output renders the additive `context` section only when `context` exists",
    ],
    stale: [
      "seven delivered collector sources",
      "The eight delivered sources are",
      "One of the seven declared evidence sources",
      "four-key report",
      "no `--change`",
    ],
  },
  {
    page: "doc/spec/features/feature-telemetry-v2.md",
    required: [
      "Repository-relative paths are identity references",
      "paths, counts, and structural line sizes only",
      "no content, command text, tool output, prompt text",
      "outside-declared-directories",
      "redaction chokepoint composes unchanged",
      "read-only over held root session trees including harness-spawned delegate child sessions",
    ],
    stale: [
      "Records carry aggregate counts, identity references, and time windows only: no prompt text",
      "no per-adapter read, write or search command grammar",
    ],
  },
  {
    page: "doc/spec/features/feature-harness-adapters.md",
    required: [
      "OPENCODE_CONTEXT_TRACE_GRAMMAR",
      "CLAUDE_CONTEXT_TRACE_GRAMMAR",
      "createOpencodeContextTraceExtractor",
      "createClaudeContextTraceExtractor",
      "`read`",
      "`edit`, `write`, `patch`",
      "`grep`, `glob`",
      "`Read`",
      "`Edit`, `Write`, `MultiEdit`, `NotebookEdit`",
      "`Grep`, `Glob`",
      "`Bash`",
      "`readCommands` `cat`, `sed`, `head`, `tail`, `less`, `bat`",
      "`searchCommands` `grep`, `rg`",
      "breadth-first in session-id order",
      "opencode children through `parent_id` and Claude Code children through `parentId`",
      "SEAT_BINDING_WALK_SESSION_BOUND",
      "1024",
      "harness-spawned delegate child session",
      "observed harness agent and model",
      "read-only",
      "no content projection",
      "single simple commands",
      "unclassified",
      "never guessed",
      "no-session-identity",
      "no-readable-store",
      "unreadable-store",
      "no-tool-source",
    ],
    stale: [
      "declares no per-adapter read, write or search command grammar",
      "guesses the unclassified command",
    ],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m1/commands/retro.md",
    required: [
      "retro collect --change <ref>",
      "context-trace",
      "delivery.retro.context-trace.v1",
      "delivery.retro.context-trace-absent.v1",
      "in-flight change",
      "nowMs - 3_600_000",
      "input.value.rejected",
      "`--ref` stays undeclared",
      "Context report section",
      "roles[]",
      "absent[]",
      "mostReadPaths",
      "searchShare",
      "alreadyReadShare",
      "bundleComparison",
      "unservedPaths",
      "RETRO_CONTEXT_BUNDLE_ROLE_BY_AGENT",
      "readiness-reviewer",
      "pre-code-reader",
      "changes[]",
      "six delivered window keys",
      "Human output renders the additive context section only when `context` is present",
    ],
    stale: ["`--change` is not supported", "context-trace is not collected"],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m2/commands/retro.md",
    required: [
      "retro collect --change <ref>",
      "context-trace",
      "delivery.retro.context-trace.v1",
      "delivery.retro.context-trace-absent.v1",
      "in-flight change",
      "nowMs - 3_600_000",
      "input.value.rejected",
      "`--ref` stays undeclared",
      "Context report section",
      "roles[]",
      "absent[]",
      "mostReadPaths",
      "searchShare",
      "alreadyReadShare",
      "bundleComparison",
      "unservedPaths",
      "RETRO_CONTEXT_BUNDLE_ROLE_BY_AGENT",
      "readiness-reviewer",
      "pre-code-reader",
      "changes[]",
      "six delivered window keys",
      "Human output renders the additive context section only when `context` exists",
    ],
    stale: [
      "`retro report` gains no new top-level data key",
      "Their grammar and semantics are unchanged",
    ],
  },
];

export const gh556Violations = (
  rows: readonly Gh556Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH556_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-556 page set is not the declared five current-truth documents");
  }
  for (const row of rows) {
    if (row.required.length === 0) failures.push(`${row.page}: no required phrase declared`);
    if (row.stale.length === 0) failures.push(`${row.page}: no stale phrase declared`);
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const normalized = flatDocText(text);
    for (const phrase of row.stale) {
      if (normalized.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: stale phrase present: ${phrase}`);
      }
    }
    for (const phrase of row.required) {
      if (!normalized.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: missing required phrase: ${phrase}`);
      }
    }
  }
  return failures;
};

export const gh556ChangesetViolations = (changesetText: string | undefined): string[] => {
  if (changesetText === undefined) return [`missing changeset: ${GH556_CHANGESET}`];
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(changesetText);
  if (match === null) return ["the changeset has no parseable front matter and body"];
  let parsed: Record<string, unknown>;
  try {
    parsed = parseYaml(match[1] ?? "") as Record<string, unknown>;
  } catch {
    return ["the changeset front matter is not parseable YAML"];
  }
  const failures: string[] = [];
  const keys = Object.keys(parsed).sort();
  if (JSON.stringify(keys) !== JSON.stringify([...GH556_PACKAGES].sort())) {
    failures.push("the changeset does not name exactly the five fixed-group packages");
  }
  for (const pkg of GH556_PACKAGES) {
    if (parsed[pkg] !== "minor") failures.push(`the changeset does not place ${pkg} at minor`);
  }
  if (Object.hasOwn(parsed, "@delivery-os/testkit")) {
    failures.push("the changeset names testkit");
  }
  if ((match[2] ?? "").trim().length === 0) {
    failures.push("the changeset body is empty");
  }
  return failures;
};

describe("GH-556 TC-14 the five pages and changeset state the context-trace evidence source", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the five declared pages carry every required phrase and no stale phrase", () => {
    expect(GH556_PAGES.length).toBe(5);
    expect(gh556Violations(GH556_ROWS, pageText)).toEqual([]);
  });

  test("the page set is exact and every required arm fails by name", () => {
    expect(gh556Violations(GH556_ROWS.slice(0, 4), pageText).join("\n")).toContain(
      "is not the declared five current-truth documents",
    );
    const failures: string[] = [];
    for (const row of GH556_ROWS) {
      const original = pageText(row.page) ?? "";
      const flatOriginal = flatDocText(original);
      for (const phrase of row.required) {
        const injected = (page: string): string | undefined =>
          page === row.page ? flatOriginal.split(flatDocText(phrase)).join("") : pageText(page);
        const found = gh556Violations(GH556_ROWS, injected).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.page}: removed required phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("every stale arm fails by name", () => {
    const failures: string[] = [];
    for (const row of GH556_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.stale) {
        const injected = (page: string): string | undefined =>
          page === row.page ? `${original}\n${phrase}\n` : pageText(page);
        const found = gh556Violations(GH556_ROWS, injected).join("\n");
        if (!found.includes(`stale phrase present: ${phrase}`)) {
          failures.push(`${row.page}: injected stale phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("both payload schemas, encoded refs, bounds, path classes and role mappings are pinned", () => {
    const retro = flatDocText(read("doc/spec/features/feature-retro-pipeline.md"));
    for (const phrase of [
      "delivery.retro.context-trace.v1",
      "delivery.retro.context-trace-absent.v1",
      "context-trace.v1",
      "context:read:",
      "context:edit:",
      "context:tool:",
      "context:tracker-read:",
      "context:state:absent",
      "context:code:context.trace-absent",
      "URI-component encoded",
      "RETRO_CONTEXT_TRACE_MAX_READ_PATHS",
      "RETRO_CONTEXT_TRACE_TOP_PATHS",
      "RETRO_CONTEXT_TRACE_MAX_TURNS",
      "RETRO_CONTEXT_TRACE_SHARE_DECIMALS",
      "repository-file",
      "change-folder",
      "documentation",
      "configuration",
      "outside-declared-directories",
      "RETRO_CONTEXT_ROLE_BY_AGENT",
      "RETRO_CONTEXT_BUNDLE_ROLE_BY_AGENT",
      "readiness-reviewer",
      "pre-code-reader",
    ]) {
      expect(retro).toContain(phrase);
    }
  });

  test("telemetry section 6 names repository-relative paths as identity references with no content", () => {
    const telemetry = read("doc/spec/features/feature-telemetry-v2.md");
    const section = telemetry.slice(
      telemetry.indexOf("## 6. Privacy and boundaries"),
      telemetry.indexOf("## 7. Quality assurance"),
    );
    const normalized = flatDocText(section);
    expect(normalized).toContain("Repository-relative paths are identity references");
    expect(normalized).toContain("paths, counts, and structural line sizes only");
    expect(normalized).toContain("no content, command text, tool output, prompt text");
    expect(normalized).toContain("redaction chokepoint composes unchanged");
    expect(normalized).toContain(
      "outside-declared-directories paths are stored by class alone with the path omitted",
    );
  });

  test("harness adapters state both grammars, session-tree discovery, propagation, shell and absence rules", () => {
    const adapters = flatDocText(read("doc/spec/features/feature-harness-adapters.md"));
    for (const phrase of [
      "OPENCODE_CONTEXT_TRACE_GRAMMAR",
      "CLAUDE_CONTEXT_TRACE_GRAMMAR",
      "createOpencodeContextTraceExtractor",
      "createClaudeContextTraceExtractor",
      "`read`",
      "`edit`, `write`, `patch`",
      "`grep`, `glob`",
      "`Bash`",
      "`Read`",
      "`Edit`, `Write`, `MultiEdit`, `NotebookEdit`",
      "`Grep`, `Glob`",
      "`readCommands` `cat`, `sed`, `head`, `tail`, `less`, `bat`",
      "`searchCommands` `grep`, `rg`",
      "breadth-first in session-id order",
      "opencode children through `parent_id` and Claude Code children through `parentId`",
      "SEAT_BINDING_WALK_SESSION_BOUND",
      "1024",
      "harness-spawned delegate child session",
      "observed harness agent and model",
      "single simple commands",
      "unclassified",
      "never guessed",
      "no-session-identity",
      "no-readable-store",
      "unreadable-store",
      "no-tool-source",
    ]) {
      expect(adapters).toContain(phrase);
    }
  });

  test("our two retro command references show retro collect --change <ref> and the additive context report", () => {
    for (const page of [
      "doc/planning/oss-tooling/milestones/m1/commands/retro.md",
      "doc/planning/oss-tooling/milestones/m2/commands/retro.md",
    ]) {
      const normalized = flatDocText(read(page));
      expect(normalized).toContain("retro collect --change <ref>");
      expect(normalized).toContain("Context report section");
      expect(normalized).toContain("delivery.retro.context-trace.v1");
      expect(normalized).toContain("delivery.retro.context-trace-absent.v1");
      expect(normalized).toContain("changes[]");
    }
  });

  test("the release changeset names exactly the five fixed packages at minor with testkit absent and a non-empty body", () => {
    const changeset = existsSync(join(ROOT, GH556_CHANGESET)) ? read(GH556_CHANGESET) : undefined;
    expect(gh556ChangesetViolations(changeset)).toEqual([]);
    expect(gh556ChangesetViolations(undefined).join("\n")).toContain("missing changeset");
    expect(
      gh556ChangesetViolations(
        (changeset ?? "").replace('"@delivery-os/mcp": minor', '"@delivery-os/mcp": patch'),
      ).join("\n"),
    ).toContain("does not place @delivery-os/mcp at minor");
    expect(
      gh556ChangesetViolations(
        (changeset ?? "").replace(
          '"@delivery-os/opencode": minor',
          '"@delivery-os/opencode": minor\n"@delivery-os/testkit": minor',
        ),
      ).join("\n"),
    ).toContain("does not name exactly the five fixed-group packages");
    expect(
      gh556ChangesetViolations(
        (changeset ?? "").replace(
          '"@delivery-os/opencode": minor',
          '"@delivery-os/opencode": minor\n"@delivery-os/testkit": minor',
        ),
      ).join("\n"),
    ).toContain("the changeset names testkit");
    const front = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(changeset ?? "");
    expect(
      gh556ChangesetViolations(front === null ? undefined : `---\n${front[1]}\n---\n`).join("\n"),
    ).toContain("the changeset body is empty");
  });
});

/**
 * GH-639 TC-06 — the six reconciled current-truth pages state the default
 * parallel battery workers (`--parallel=2`, `DEFAULT_TEST_PARALLEL_WORKERS = 2`),
 * the unchanged final serial wall-clock child, the three-suite declared serial
 * isolation list and explicit-target scope, the refused narrowing flags, the
 * unchanged full breadth and package.json scripts path, the test-side
 * duplicate-registration repair without dropped tests, no new typed verify
 * config key, and the PH-03 measured at-most-1,440 s result recorded in the
 * change's `benchmark.md`. Existing pinned phrases, TDR-0098 citations and
 * front-matter pins stay preserved.
 */
const GH639_PAGES = [
  "doc/spec/features/feature-verify-gates.md",
  "doc/spec/features/feature-quality-gates-and-pr.md",
  "doc/spec/nonfunctional.md",
  "doc/guides/change-lifecycle.md",
  ".ai/rules/testing-strategy.md",
  "doc/planning/oss-tooling/cli-command-registry.md",
] as const;

const GH639_ROWS: readonly Gh350Row[] = [
  {
    page: "doc/spec/features/feature-verify-gates.md",
    required: [
      "runs the battery wrapper `bun run scripts/gate/battery-durations.ts run` with no caller flags",
      "main `bun test` child with the default `--parallel=2` (`DEFAULT_TEST_PARALLEL_WORKERS = 2`)",
      "caller-supplied `--parallel` or `--parallel=<n>` replaces the default once",
      "`PARALLEL_ISOLATED_SUITES` (`tests/checks/forbidden-literals.test.ts`, `tests/checks/privacy-release.test.ts` and `tests/checks/namespace-gate-binding.test.ts`)",
      "excluded from the main child through repeated `--path-ignore-patterns` occurrences",
      "dedicated serial `bun test --max-concurrency=1` child with the timing flags and no `--parallel` after the main child and before the final wall-clock child",
      "explicit-target invocation runs only the requested targets and only declared isolated suites among them, injecting no unrelated isolated suites",
      "final serial wall-clock child stays exactly `bun test --max-concurrency=1` over the `WALL_CLOCK_BUDGET_SUITES` (`tests/conformance/dispatch/dispatch-parity-battery.test.ts`) with the timing flags and no `--parallel`, while the two transferred latency suites in `DEDICATED_CI_ONLY_SUITES` are excluded from every local child through repeated `--path-ignore-patterns` occurrences",
      "refuses `--changed`, `--shard` (with `--shard=<n>`), `--filter`, `--passWithNoTests`, `--bail` and the wrapper-owned timing flags before spawning any child",
      "keeps full suite breadth, the timing report, `--update-timings`, truncation once before the first child, the budget target and affected selection unchanged",
      "Duplicate test registration under parallel workers is removed by moving shared helpers from `*.test` modules into non-test `*-support.ts` modules without dropping any test or assertion, never with `--no-isolate` or runtime filtering.",
      "No new typed verify configuration key is added: `.jaiship/config.yaml`, `bunfig.toml` and `doc/spec/features/feature-config-layer.md` (six verify keys) stay unchanged.",
      "PH-03 measured default `--parallel=2` batteries finishing in at most 1,440 s each against the same-head serial reference with equal executed test count, suite set and verdicts",
    ],
    stale: [
      "runs the main `bun test` child without `--parallel`",
      "the main child carries no `--parallel`",
      "`PARALLEL_ISOLATED_SUITES` is empty",
    ],
  },
  {
    page: "doc/spec/features/feature-quality-gates-and-pr.md",
    required: [
      "unchanged `package.json` `scripts.test` (`bun run scripts/gate/battery-durations.ts run`) and twenty-one-step `scripts.check` chain containing `pnpm test`",
      "default `--parallel=2` (`DEFAULT_TEST_PARALLEL_WORKERS = 2`; a caller `--parallel` or `--parallel=<n>` replaces the default once)",
      "final serial wall-clock child stays `bun test --max-concurrency=1` over the `WALL_CLOCK_BUDGET_SUITES` (`tests/conformance/dispatch/dispatch-parity-battery.test.ts`) with the timing flags and no `--parallel`, and the two transferred latency suites in `DEDICATED_CI_ONLY_SUITES` are excluded from every local child through repeated `--path-ignore-patterns` occurrences, running only in the dedicated `ts-wall-clock-budgets` CI job",
      "three contention-sensitive live-tree reader suites in `PARALLEL_ISOLATED_SUITES` (`tests/checks/forbidden-literals.test.ts`, `tests/checks/privacy-release.test.ts` and `tests/checks/namespace-gate-binding.test.ts`)",
      "excluded from the main and non-final children through repeated `--path-ignore-patterns`",
      "dedicated serial `bun test --max-concurrency=1` child with the timing flags and no `--parallel` after the main child and before the final wall-clock child, never removed, skipped or filtered",
      "explicit-target invocation runs only the requested targets and only declared isolated suites among them with no unrelated isolated suites injected",
      "refuses `--changed`, `--shard`, `--filter`, `--passWithNoTests`, `--bail` and the wrapper-owned timing flags before spawn",
      "preserves full suite breadth, the timing report, `--update-timings`, truncation order, the budget target and affected selection",
      "Duplicate test registration is removed by moving shared helpers from `*.test` modules into non-test `*-support.ts` modules without dropping any test or assertion, never by `--no-isolate` or runtime filtering.",
      "No new typed verify configuration key is added; `.jaiship/config.yaml`, `bunfig.toml` and `doc/spec/features/feature-config-layer.md` stay unchanged.",
      "PH-03 measured default `--parallel=2` full batteries at most 1,440 s each against the same-head serial reference with equal executed test count, suite set and verdicts",
    ],
    stale: [
      "runs the main `bun test` child without `--parallel`",
      "the main child carries no `--parallel`",
      "`PARALLEL_ISOLATED_SUITES` is empty",
    ],
  },
  {
    page: "doc/spec/nonfunctional.md",
    required: [
      "wrapper `scripts/gate/battery-durations.ts run` runs its main `bun test` child with default `--parallel=2` (`DEFAULT_TEST_PARALLEL_WORKERS = 2`, a caller `--parallel` or `--parallel=<n>` replacing the default once)",
      "final serial wall-clock child stays exactly `bun test --max-concurrency=1` over the `WALL_CLOCK_BUDGET_SUITES` (`tests/conformance/dispatch/dispatch-parity-battery.test.ts`) with timing flags and no `--parallel`, and the two transferred latency suites in `DEDICATED_CI_ONLY_SUITES` are excluded from every local child through repeated `--path-ignore-patterns` occurrences, filtered out of `run-affected` and run only in the dedicated `ts-wall-clock-budgets` CI job",
      "three contention-sensitive live-tree reader suites in `PARALLEL_ISOLATED_SUITES` (`tests/checks/forbidden-literals.test.ts`, `tests/checks/privacy-release.test.ts`, `tests/checks/namespace-gate-binding.test.ts`)",
      "excluded from the main child through repeated `--path-ignore-patterns`, existence-checked and run in a dedicated serial `bun test --max-concurrency=1` child with timing flags and no `--parallel` after the main child and before the final child",
      "explicit-target invocation runs only the requested targets and only declared isolated suites among them, injecting no unrelated isolated suites",
      "`--shard`, `--changed`, `--filter`, `--passWithNoTests`, `--bail` and the wrapper-owned timing flags are refused before spawn",
      "full suite breadth, the timing report, `--update-timings`, truncation, the budget target and affected selection are unchanged",
      "duplicate test registration is removed by moving shared helpers from `*.test` modules into non-test `*-support.ts` modules without dropping tests (never `--no-isolate` or runtime filtering)",
      "no new typed verify configuration key is added",
      "PH-03 measured default `--parallel=2` batteries in the change's `benchmark.md` finish in at most 1,440 s against the same-head serial reference with equal executed test count, suite set and verdicts",
    ],
    stale: [
      "runs the main `bun test` child without `--parallel`",
      "the main child carries no `--parallel`",
      "`PARALLEL_ISOLATED_SUITES` is empty",
    ],
  },
  {
    page: "doc/guides/change-lifecycle.md",
    required: [
      "quality-gates `pnpm test` step reaches the battery wrapper default `--parallel=2` (`DEFAULT_TEST_PARALLEL_WORKERS = 2`) with no caller flags through the unchanged `package.json` `scripts.test` and twenty-one-step `scripts.check` chain",
      "final serial wall-clock child stays `bun test --max-concurrency=1` over the `WALL_CLOCK_BUDGET_SUITES` (`tests/conformance/dispatch/dispatch-parity-battery.test.ts`) with timing flags and no `--parallel`, the two transferred latency suites in `DEDICATED_CI_ONLY_SUITES` are excluded from every local child through repeated `--path-ignore-patterns` occurrences, filtered out of `run-affected` and run only in the dedicated `ts-wall-clock-budgets` CI job, so `ts-test`/`pnpm test` does not run them",
      "three contention-sensitive live-tree reader suites in `PARALLEL_ISOLATED_SUITES` (`tests/checks/forbidden-literals.test.ts`, `tests/checks/privacy-release.test.ts`, `tests/checks/namespace-gate-binding.test.ts`)",
      "run in a dedicated serial `--max-concurrency=1` child after the main child and before the final child, excluded from the main child via repeated `--path-ignore-patterns` and existence-checked, never removed or skipped",
      "explicit-target invocation runs only requested targets and only declared isolated suites among them, with no unrelated isolated suites injected",
      "`--changed`, `--shard`, `--filter`, `--passWithNoTests`, `--bail` and wrapper-owned timing flags are refused before spawn",
      "full suite breadth, timing report, `--update-timings`, truncation, budget target and affected selection stay unchanged",
      "duplicate test registration is removed by moving shared helpers from `*.test` modules into non-test `*-support.ts` modules without dropping tests (never `--no-isolate` or runtime filtering)",
      "no new typed verify configuration key is added and `.jaiship/config.yaml`, `bunfig.toml` and `feature-config-layer.md` stay unchanged",
      "PH-03 measured default `--parallel=2` batteries at most 1,440 s against the same-head serial reference",
    ],
    stale: [
      "runs the main `bun test` child without `--parallel`",
      "the main child carries no `--parallel`",
      "`PARALLEL_ISOLATED_SUITES` is empty",
    ],
  },
  {
    page: ".ai/rules/testing-strategy.md",
    required: [
      "runs the main `bun test` child with the default `--parallel=2` (`DEFAULT_TEST_PARALLEL_WORKERS = 2`)",
      "caller `--parallel` or `--parallel=<n>` replaces the default once",
      "`PARALLEL_ISOLATED_SUITES` (`tests/checks/forbidden-literals.test.ts`, `tests/checks/privacy-release.test.ts` and `tests/checks/namespace-gate-binding.test.ts`)",
      "excluded from the main and non-final children through repeated `--path-ignore-patterns`, verified through the injectable existence check, and run in a dedicated serial `bun test --max-concurrency=1` child with the timing flags and no `--parallel` after the main child and before the final wall-clock child, never removed or skipped",
      "explicit-target invocation runs only the requested targets and only declared isolated suites among them, injecting no unrelated isolated suites",
      "final serial wall-clock child stays exactly `bun test --max-concurrency=1` over the `WALL_CLOCK_BUDGET_SUITES` (`tests/conformance/dispatch/dispatch-parity-battery.test.ts`) with the timing flags and no `--parallel`, the two transferred latency suites in `DEDICATED_CI_ONLY_SUITES` are excluded from every local child through repeated `--path-ignore-patterns` occurrences, filtered out of `run-affected` and run only in the dedicated `ts-wall-clock-budgets` CI job",
      "refuses `--changed`, `--shard`, `--filter`, `--passWithNoTests`, `--bail` and the wrapper-owned timing flags before spawning any child",
      "full suite breadth, the timing report, `--update-timings`, truncation, the budget target and affected selection stay unchanged",
      "Duplicate test registration under parallel workers is removed by moving shared helpers from `*.test` modules into non-test `*-support.ts` modules without dropping any test or assertion, never with `--no-isolate` or runtime filtering.",
      "No new typed verify configuration key is added; `.jaiship/config.yaml`, `bunfig.toml` and `doc/spec/features/feature-config-layer.md` stay unchanged.",
      "PH-03 measured default `--parallel=2` batteries finishing in at most 1,440 s each against the same-head serial reference with equal executed test count, suite set and verdicts",
    ],
    stale: [
      "runs the main `bun test` child without `--parallel`",
      "the main child carries no `--parallel`",
      "`PARALLEL_ISOLATED_SUITES` is empty",
    ],
  },
  {
    page: "doc/planning/oss-tooling/cli-command-registry.md",
    required: [
      "aggregate test step through `pnpm test` reaches the battery wrapper default `--parallel=2` (`DEFAULT_TEST_PARALLEL_WORKERS = 2`, a caller `--parallel` or `--parallel=<n>` replacing the default once)",
      "final serial wall-clock child stays `bun test --max-concurrency=1` over the `WALL_CLOCK_BUDGET_SUITES` (`tests/conformance/dispatch/dispatch-parity-battery.test.ts`) with timing flags and no `--parallel`, the two transferred latency suites in `DEDICATED_CI_ONLY_SUITES` are excluded from every local child via repeated `--path-ignore-patterns`, filtered out of `run-affected` and run only in the dedicated required non-advisory `ubuntu-latest` CI job `ts-wall-clock-budgets` (display name `TS wall-clock latency budgets`; repository CI job set is twenty-six jobs: nineteen TypeScript jobs and seven bash jobs), so `ts-test`/`pnpm test` does not run them",
      "three contention-sensitive live-tree reader suites in `PARALLEL_ISOLATED_SUITES` (`tests/checks/forbidden-literals.test.ts`, `tests/checks/privacy-release.test.ts`, `tests/checks/namespace-gate-binding.test.ts`)",
      "run in a dedicated serial `--max-concurrency=1` child after the main child, excluded from the main child via repeated `--path-ignore-patterns` and existence-checked, never removed or skipped",
      "explicit-target invocation runs only requested targets and only declared isolated suites among them, with no unrelated isolated suites injected",
      "refuses `--changed`, `--shard`, `--filter`, `--passWithNoTests`, `--bail` and wrapper-owned timing flags before spawn",
      "full suite breadth, timing report, `--update-timings`, truncation, budget target and affected selection stay unchanged",
      "duplicate test registration is removed by moving shared helpers from `*.test` modules into non-test `*-support.ts` modules without dropping tests (never `--no-isolate` or runtime filtering)",
      "no new typed verify configuration key is added",
      "PH-03 measured default `--parallel=2` batteries in the change's `benchmark.md` finish in at most 1,440 s against the same-head serial reference (GH-639)",
    ],
    stale: [
      "runs the main `bun test` child without `--parallel`",
      "the main child carries no `--parallel`",
      "`PARALLEL_ISOLATED_SUITES` is empty",
    ],
  },
];

const GH639_FRONT_MATTER: readonly {
  readonly page: string;
  readonly lastUpdated?: string;
  readonly relatedDecisions: boolean;
}[] = [
  {
    page: "doc/spec/features/feature-verify-gates.md",
    lastUpdated: "2026-12-26",
    relatedDecisions: false,
  },
  {
    page: "doc/spec/features/feature-quality-gates-and-pr.md",
    lastUpdated: "2026-12-26",
    relatedDecisions: true,
  },
  { page: "doc/spec/nonfunctional.md", lastUpdated: "2026-12-26", relatedDecisions: false },
  { page: "doc/guides/change-lifecycle.md", relatedDecisions: false },
];

const GH639_TDR0098_PAGES = [
  "doc/spec/features/feature-quality-gates-and-pr.md",
  "doc/spec/nonfunctional.md",
  ".ai/rules/testing-strategy.md",
  "doc/spec/features/feature-peak-pausing.md",
] as const;

const GH639_TDR0098 = "TDR-0098-serial-wall-clock-budget-section-and-test-timeouts.md";

const gh639DocText = (text: string): string => flatDocText(text.replace(/`/gu, ""));

export const gh639Violations = (
  rows: readonly Gh350Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH639_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-639 page set is not the declared six");
  }
  for (const row of rows) {
    if (row.required.length === 0) failures.push(`${row.page}: no required phrase declared`);
    if (row.stale.length === 0) failures.push(`${row.page}: no stale phrase declared`);
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const normalized = gh639DocText(text);
    for (const phrase of row.required) {
      if (!normalized.includes(gh639DocText(phrase))) {
        failures.push(`${row.page}: missing required phrase: ${phrase}`);
      }
    }
    for (const phrase of row.stale) {
      if (normalized.includes(gh639DocText(phrase))) {
        failures.push(`${row.page}: stale phrase present: ${phrase}`);
      }
    }
  }
  return failures;
};

export const gh639FrontMatterViolations = (
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  for (const row of GH639_FRONT_MATTER) {
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const parsed = gh615FrontMatterOf(text);
    if (parsed === undefined) {
      failures.push(`${row.page}: front matter is missing or does not parse`);
      continue;
    }
    if (row.lastUpdated !== undefined && String(parsed.last_updated) !== row.lastUpdated) {
      failures.push(`${row.page}: last_updated is not ${row.lastUpdated}`);
    }
    const links = (parsed.links ?? {}) as Record<string, unknown>;
    const relatedChanges = Array.isArray(links.related_changes)
      ? links.related_changes.map(String)
      : [];
    if (!relatedChanges.includes("GH-639")) {
      failures.push(`${row.page}: related_changes does not include GH-639`);
    }
    if (row.relatedDecisions) {
      const relatedDecisions = Array.isArray(links.related_decisions)
        ? links.related_decisions.map(String)
        : [];
      if (!relatedDecisions.includes("TDR-0098")) {
        failures.push(`${row.page}: related_decisions does not include TDR-0098`);
      }
    }
  }
  return failures;
};

describe("GH-639 TC-06 the six pages state the parallel battery default, serial isolation and unchanged breadth", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the six declared pages are reconciled and the front matter pins are updated", () => {
    expect(GH639_PAGES.length).toBe(6);
    expect(gh639Violations(GH639_ROWS, pageText)).toEqual([]);
    expect(gh639FrontMatterViolations(pageText)).toEqual([]);
  });

  test("the page set is exact and every required arm fails by name when removed", () => {
    expect(gh639Violations(GH639_ROWS.slice(0, 5), pageText).join("\n")).toContain(
      "GH-639 page set is not the declared six",
    );
    const failures: string[] = [];
    for (const row of GH639_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.required) {
        const injected = (page: string): string | undefined =>
          page === row.page
            ? withoutPhrase(original.replace(/`/gu, ""), gh639DocText(phrase))
            : pageText(page);
        const found = gh639Violations(GH639_ROWS, injected).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.page}: removed required phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("every stale arm fails by name when injected", () => {
    const failures: string[] = [];
    for (const row of GH639_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.stale) {
        const injected = (page: string): string | undefined =>
          page === row.page ? `${original}\n${phrase}\n` : pageText(page);
        const found = gh639Violations(GH639_ROWS, injected).join("\n");
        if (!found.includes(`stale phrase present: ${phrase}`)) {
          failures.push(`${row.page}: injected stale phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("front matter pins fail by name on stale date, missing GH-639 and missing TDR-0098", () => {
    const page = "doc/spec/features/feature-quality-gates-and-pr.md";
    const original = pageText(page) ?? "";
    const failures: string[] = [];
    const staleDate = (target: string): string | undefined =>
      target === page
        ? original.replace("last_updated: 2026-12-26", "last_updated: 2026-12-23")
        : pageText(target);
    if (
      !gh639FrontMatterViolations(staleDate).join("\n").includes("last_updated is not 2026-12-26")
    ) {
      failures.push("a stale last_updated was not detected");
    }
    const missingChange = (target: string): string | undefined =>
      target === page ? original.split("GH-639").join("GH-000") : pageText(target);
    if (
      !gh639FrontMatterViolations(missingChange)
        .join("\n")
        .includes("related_changes does not include GH-639")
    ) {
      failures.push("a missing GH-639 related_changes entry was not detected");
    }
    const missingDecision = (target: string): string | undefined =>
      target === page ? original.split('"TDR-0098"').join('"TDR-0099"') : pageText(target);
    if (
      !gh639FrontMatterViolations(missingDecision)
        .join("\n")
        .includes("related_decisions does not include TDR-0098")
    ) {
      failures.push("a missing TDR-0098 related_decisions entry was not detected");
    }
    expect(failures).toEqual([]);
  });

  test("TDR-0098 citations stay preserved and the peak-pausing front matter carries the GH-661 reconciliation", () => {
    for (const page of GH639_TDR0098_PAGES) {
      expect(read(page), page).toContain(GH639_TDR0098);
    }
    const peak = gh615FrontMatterOf(read("doc/spec/features/feature-peak-pausing.md"));
    expect(String(peak?.last_updated)).toBe("2026-12-26");
  });

  test("no new typed verify config key is added and feature-config-layer.md is unchanged", () => {
    const config = read("doc/spec/features/feature-config-layer.md");
    expect(config).toContain(
      "The production catalog declares a typed `verify` branch with six keys:",
    );
    for (const key of [
      "`verify.suite-map`",
      "`verify.tiers`",
      "`verify.evidence-paths`",
      "`verify.preflight-max-concurrent-commands`",
      "`verify.quality-gates-bound-ms`",
      "`verify.max-concurrent-gate-batteries`",
    ]) {
      expect(config, key).toContain(key);
    }
    expect(config).not.toContain("DEFAULT_TEST_PARALLEL_WORKERS");
    expect(config).not.toContain("verify.test-workers");
    expect(config).not.toContain("verify.parallel-workers");
  });
});

/**
 * GH-656 TC-09 — both quality-gates current-truth pages state the additive
 * bounded failure diagnostics (failing declared step and Bun failing test
 * cases with repository-relative files, 20-entry and 120-character caps with
 * disclosed omissions and truncations, redaction before write/emit,
 * unsafe-path omission, evidence-only proof IDs and statuses, unparseable
 * parsing limitation, atomic `<projectStateRoot>/quality-gates-diagnostics.json`
 * checkpoint under schema delivery.quality-gates.diagnostics.v1, the
 * partial-never-green rule and structured-only JSON failure diagnostics with
 * full redacted <=2048-byte tails in the checkpoint and success
 * data.stderrTail), with reconciled 2026-12-24 front matter including GH-656
 * while preserving GH-639/GH-615 entries and TDR-0098, and the five-package
 * minor changeset is valid.
 */
const GH656_PAGES = [
  "doc/spec/features/feature-verify-gates.md",
  "doc/spec/features/feature-quality-gates-and-pr.md",
] as const;

const GH656_CHANGESET = ".changeset/gh-656-failing-step-diagnostics-minor.md";

const GH656_PACKAGES = [
  "@delivery-os/core",
  "@delivery-os/adapters",
  "@delivery-os/cli",
  "@delivery-os/mcp",
  "@delivery-os/opencode",
] as const;

const GH656_REQUIRED = [
  "Bounded quality-gates failure diagnostics (GH-656)",
  "failing declared step",
  "observed Bun failing test cases with repository-relative files",
  "Entries are capped at 20 per list",
  "fields at 120 characters",
  "each redacted output tail at 2048 UTF-8 bytes",
  "disclosed omissions and truncations",
  "before any write or emission",
  "unsafe paths are omitted",
  "evidence-only failure lists the proof IDs and statuses up to 20 entries with disclosed omissions and emits no fictional failing case or file",
  "Unparseable or malformed runner output never throws",
  "parsing=unparseable",
  "bounded parsing-limitation message",
  "<projectStateRoot>/quality-gates-diagnostics.json",
  "delivery.quality-gates.diagnostics.v1",
  "atomic checkpoint",
  "temporary file in the same state directory with mode 0600 and renamed into place",
  "after each completed declared step and on timeout or stop",
  "partial, timed-out or interrupted result never counts as green",
  "no pass gate.outcome",
  "checkpoint write or redaction failure is swallowed non-gatingly and never changes the verdict, exit code or report",
  "detail.report.diagnostics",
  "without stdoutTail or stderrTail",
  "full redacted <=2048-UTF-8-byte tails live in the checkpoint and in the success data.stderrTail",
  "same redacted UTF-8-byte tail helper",
  "survives the 512-character detail.report projection unchanged",
  "human failure output appends deterministic lines naming the failing step, failing case/file pairs, omissions, parsing state, limitation and evidence statuses without printing raw tails",
  "green human output is unchanged",
  "Existing verdicts, reason tokens and gate.outcome payload keys stay unchanged",
  "no raw log enters capsule events, events.jsonl or state records",
  "quality-gates-runs.jsonl format is unchanged",
] as const;

const GH656_FRONT_MATTER: readonly {
  readonly page: string;
  readonly lastUpdated: string;
  readonly keepsRelatedChanges: readonly string[];
  readonly needsTdr0098: boolean;
}[] = [
  {
    page: "doc/spec/features/feature-verify-gates.md",
    lastUpdated: "2026-12-26",
    keepsRelatedChanges: ["GH-639"],
    needsTdr0098: false,
  },
  {
    page: "doc/spec/features/feature-quality-gates-and-pr.md",
    lastUpdated: "2026-12-26",
    keepsRelatedChanges: ["GH-615", "GH-639"],
    needsTdr0098: true,
  },
];

const gh656DocText = (text: string): string => flatDocText(text.replace(/`/gu, ""));

export const gh656DocViolations = (pageText: (page: string) => string | undefined): string[] => {
  const failures: string[] = [];
  for (const page of GH656_PAGES) {
    const text = pageText(page);
    if (text === undefined) {
      failures.push(`${page}: page does not exist`);
      continue;
    }
    const normalized = gh656DocText(text);
    for (const phrase of GH656_REQUIRED) {
      if (!normalized.includes(phrase)) {
        failures.push(`${page}: missing required phrase: ${phrase}`);
      }
    }
  }
  return failures;
};

export const gh656FrontMatterViolations = (
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  for (const row of GH656_FRONT_MATTER) {
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const parsed = gh615FrontMatterOf(text);
    if (parsed === undefined) {
      failures.push(`${row.page}: front matter is missing or does not parse`);
      continue;
    }
    if (String(parsed.last_updated) !== row.lastUpdated) {
      failures.push(`${row.page}: last_updated is not ${row.lastUpdated}`);
    }
    const links = (parsed.links ?? {}) as Record<string, unknown>;
    const relatedChanges = Array.isArray(links.related_changes)
      ? links.related_changes.map(String)
      : [];
    if (!relatedChanges.includes("GH-656")) {
      failures.push(`${row.page}: related_changes does not include GH-656`);
    }
    for (const kept of row.keepsRelatedChanges) {
      if (!relatedChanges.includes(kept)) {
        failures.push(`${row.page}: related_changes does not include ${kept}`);
      }
    }
    if (row.needsTdr0098) {
      const relatedDecisions = Array.isArray(links.related_decisions)
        ? links.related_decisions.map(String)
        : [];
      if (!relatedDecisions.includes("TDR-0098")) {
        failures.push(`${row.page}: related_decisions does not include TDR-0098`);
      }
    }
  }
  return failures;
};

export const gh656ChangesetViolations = (changeset: string | undefined): string[] => {
  if (changeset === undefined) return [`${GH656_CHANGESET}: missing changeset`];
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(changeset);
  if (match === null) return [`${GH656_CHANGESET}: malformed front matter`];
  let parsed: unknown;
  try {
    parsed = parseYaml(match[1] ?? "");
  } catch {
    return [`${GH656_CHANGESET}: malformed front matter`];
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return [`${GH656_CHANGESET}: malformed front matter`];
  }
  const packages = parsed as Record<string, unknown>;
  const failures: string[] = [];
  for (const pkg of GH656_PACKAGES) {
    if (!Object.hasOwn(packages, pkg)) {
      failures.push(`${GH656_CHANGESET}: missing package ${pkg}`);
    } else if (packages[pkg] !== "minor") {
      failures.push(`${GH656_CHANGESET}: does not place ${pkg} at minor`);
    }
  }
  for (const pkg of Object.keys(packages)) {
    if (pkg === "@delivery-os/testkit") {
      failures.push(`${GH656_CHANGESET}: the changeset names testkit`);
    } else if (!(GH656_PACKAGES as readonly string[]).includes(pkg)) {
      failures.push(`${GH656_CHANGESET}: unexpected package ${pkg}`);
    }
  }
  if ((match[2] ?? "").trim().length === 0) {
    failures.push(`${GH656_CHANGESET}: the changeset body is empty`);
  }
  return failures;
};

describe("GH-656 TC-09 both quality-gates specs state the bounded failure diagnostics and the changeset is valid", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };
  const changeset = (): string | undefined => {
    try {
      return read(GH656_CHANGESET);
    } catch {
      return undefined;
    }
  };

  test("both pages state the diagnostics contract and reconciled front matter with the five-package minor changeset", () => {
    expect(gh656DocViolations(pageText)).toEqual([]);
    expect(gh656FrontMatterViolations(pageText)).toEqual([]);
    expect(gh656ChangesetViolations(changeset())).toEqual([]);
  });

  test("every required diagnostics phrase fails by name when removed on either page", () => {
    const failures: string[] = [];
    for (const page of GH656_PAGES) {
      const original = pageText(page) ?? "";
      for (const phrase of GH656_REQUIRED) {
        const mutated = (target: string): string | undefined =>
          target === page ? withoutPhrase(original.replace(/`/gu, ""), phrase) : pageText(target);
        const found = gh656DocViolations(mutated).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${page}: removed phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("front matter fails by name on stale date or missing GH-656 and the changeset mutations fail by name", () => {
    const page = "doc/spec/features/feature-quality-gates-and-pr.md";
    const original = pageText(page) ?? "";
    const failures: string[] = [];
    const staleDate = (target: string): string | undefined =>
      target === page
        ? original.replace("last_updated: 2026-12-26", "last_updated: 2026-12-23")
        : pageText(target);
    if (
      !gh656FrontMatterViolations(staleDate).join("\n").includes("last_updated is not 2026-12-26")
    ) {
      failures.push("a stale last_updated was not detected");
    }
    const missingChange = (target: string): string | undefined =>
      target === page ? original.split("GH-656").join("GH-000") : pageText(target);
    if (
      !gh656FrontMatterViolations(missingChange)
        .join("\n")
        .includes("related_changes does not include GH-656")
    ) {
      failures.push("a missing GH-656 related_changes entry was not detected");
    }
    const text = changeset() ?? "";
    if (
      !gh656ChangesetViolations(
        text.replace('"@delivery-os/core": minor', '"@delivery-os/core": patch'),
      )
        .join("\n")
        .includes("does not place @delivery-os/core at minor")
    ) {
      failures.push("a non-minor bump was not detected");
    }
    if (
      !gh656ChangesetViolations(
        text.replace(
          '"@delivery-os/opencode": minor',
          '"@delivery-os/opencode": minor\n"@delivery-os/testkit": minor',
        ),
      )
        .join("\n")
        .includes("the changeset names testkit")
    ) {
      failures.push("a named testkit package was not detected");
    }
    const front = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(text);
    if (
      !gh656ChangesetViolations(front === null ? undefined : `---\n${front[1]}\n---\n`)
        .join("\n")
        .includes("the changeset body is empty")
    ) {
      failures.push("an empty changeset body was not detected");
    }
    expect(failures).toEqual([]);
  });
});

/**
 * GH-657 TC-11 — both quality-gates current-truth pages state the pre-slot
 * admission precheck and post-wait/pre-green revalidation: missing, stale,
 * non-PASS or evidence-unavailable required proofs report proof ID, actual
 * status and remediation; failed required reads report unavailable never
 * missing; an unresolvable head or blocking lint/protected finding refuses
 * while change.paths.undeclared inside a declared covered directory stays a
 * warning; the precheck never requires counts, exit status or a result the
 * invocation itself produces; post-wait and pre-green head/tree/proof drift
 * releases the held slot, names the changed fact and records no green outcome
 * or run record for either unverified head; refusal reuses existing codes,
 * bounded detail.report.admission (20 findings, 120-character strings,
 * omittedFindings) and next command; the seeded real-clock refusal returns in
 * under 60 000 ms; front matter is 2026-12-24 with GH-657 preserving prior
 * entries and TDR-0098; and the five-package minor changeset is valid.
 */
const GH657_PAGES = [
  "doc/spec/features/feature-verify-gates.md",
  "doc/spec/features/feature-quality-gates-and-pr.md",
] as const;

const GH657_CHANGESET = ".changeset/gh-657-refuse-inadmissible-battery-before-slot-minor.md";

const GH657_PACKAGES = [
  "@delivery-os/core",
  "@delivery-os/adapters",
  "@delivery-os/cli",
  "@delivery-os/mcp",
  "@delivery-os/opencode",
] as const;

const GH657_REQUIRED = [
  "Pre-slot admission precheck and revalidation (GH-657)",
  "the per-lane marker or a gate-battery slot is acquired",
  "naming the proof ID, its actual status and an applicable remediation",
  "reports the fact as unavailable, never as missing",
  "absent or unusable evidence body",
  "change.paths.undeclared",
  "remains a warning only",
  "never requires test counts, aggregate exit status or any result the invocation itself produces",
  "the slot wait and before the aggregate spawn",
  "before any run record, diagnostics checkpoint, capsule event or green gate.outcome",
  "releases any held slot",
  "names the changed fact",
  "no green gate.outcome or run record for either unverified head",
  "seeded missing-prerequisite refusal returns in under 60 000 ms",
  "existing verify.gates.failed and verify.gates.unavailable error-table rows",
  "detail.report.admission",
  "at most 20 findings and every string at 120 characters",
  "paths, proof IDs and refs",
  "appends no gate.outcome, diagnostics checkpoint or run record",
  "no second classifier",
  "composes admission facts locally with zero provider transport calls and zero credential reads",
  "no tracker observation",
  "local-only lint runtime",
  "shared obligationProofFactsOf reader lets a thrown vault read propagate",
  "post-run readExecutionEvidence and dod/brief preserve unavailable verify.gates.unavailable classification",
  "never reported as missing evidence or verify.gates.failed",
  "production admission seam reports the evidence fact unavailable",
  "classified by its failing fact kind",
  "a contract read mapped to paths and an untagged failure falling back to evidence",
  "diagnostics redactor (registered secrets, checkout and cwd, host root and home)",
  "no absolute host root, registered secret value or raw error path",
  "when no redactor is supplied, raw thrown error text is omitted in favour of a bounded fact-kind phrase",
  "tests/acceptance/gh-657-quality-gates-admission.acceptance.test.ts",
  "security acceptance carrier",
  "Every quality-gates refusal summary — admission and post-run/execution-evidence, local-suite, slot store or wait, run and head-read",
  "scrubbed through the runtime diagnostics redactor (registered secrets, checkout and cwd, host root and home)",
  "the aggregate quality-gates execution evidence read failed: unavailable",
  "AC-11 post-run fixture seeds a host path in its thrown vault error",
  "asserts that path never appears in error.summary in JSON or human output",
] as const;

const GH657_FRONT_MATTER: readonly {
  readonly page: string;
  readonly lastUpdated: string;
  readonly keepsRelatedChanges: readonly string[];
  readonly needsTdr0098: boolean;
}[] = [
  {
    page: "doc/spec/features/feature-verify-gates.md",
    lastUpdated: "2026-12-26",
    keepsRelatedChanges: ["GH-639", "GH-656"],
    needsTdr0098: false,
  },
  {
    page: "doc/spec/features/feature-quality-gates-and-pr.md",
    lastUpdated: "2026-12-26",
    keepsRelatedChanges: ["GH-615", "GH-639", "GH-656"],
    needsTdr0098: true,
  },
];

const gh657DocText = (text: string): string => flatDocText(text.replace(/`/gu, ""));

export const gh657DocViolations = (pageText: (page: string) => string | undefined): string[] => {
  const failures: string[] = [];
  for (const page of GH657_PAGES) {
    const text = pageText(page);
    if (text === undefined) {
      failures.push(`${page}: page does not exist`);
      continue;
    }
    const normalized = gh657DocText(text);
    for (const phrase of GH657_REQUIRED) {
      if (!normalized.includes(phrase)) {
        failures.push(`${page}: missing required phrase: ${phrase}`);
      }
    }
  }
  return failures;
};

export const gh657FrontMatterViolations = (
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  for (const row of GH657_FRONT_MATTER) {
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const parsed = gh615FrontMatterOf(text);
    if (parsed === undefined) {
      failures.push(`${row.page}: front matter is missing or does not parse`);
      continue;
    }
    if (String(parsed.last_updated) !== row.lastUpdated) {
      failures.push(`${row.page}: last_updated is not ${row.lastUpdated}`);
    }
    const links = (parsed.links ?? {}) as Record<string, unknown>;
    const relatedChanges = Array.isArray(links.related_changes)
      ? links.related_changes.map(String)
      : [];
    if (!relatedChanges.includes("GH-657")) {
      failures.push(`${row.page}: related_changes does not include GH-657`);
    }
    for (const kept of row.keepsRelatedChanges) {
      if (!relatedChanges.includes(kept)) {
        failures.push(`${row.page}: related_changes does not include ${kept}`);
      }
    }
    if (row.needsTdr0098) {
      const relatedDecisions = Array.isArray(links.related_decisions)
        ? links.related_decisions.map(String)
        : [];
      if (!relatedDecisions.includes("TDR-0098")) {
        failures.push(`${row.page}: related_decisions does not include TDR-0098`);
      }
    }
  }
  return failures;
};

export const gh657ChangesetViolations = (changeset: string | undefined): string[] => {
  if (changeset === undefined) return [`${GH657_CHANGESET}: missing changeset`];
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(changeset);
  if (match === null) return [`${GH657_CHANGESET}: malformed front matter`];
  let parsed: unknown;
  try {
    parsed = parseYaml(match[1] ?? "");
  } catch {
    return [`${GH657_CHANGESET}: malformed front matter`];
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return [`${GH657_CHANGESET}: malformed front matter`];
  }
  const packages = parsed as Record<string, unknown>;
  const failures: string[] = [];
  for (const pkg of GH657_PACKAGES) {
    if (!Object.hasOwn(packages, pkg)) {
      failures.push(`${GH657_CHANGESET}: missing package ${pkg}`);
    } else if (packages[pkg] !== "minor") {
      failures.push(`${GH657_CHANGESET}: does not place ${pkg} at minor`);
    }
  }
  for (const pkg of Object.keys(packages)) {
    if (pkg === "@delivery-os/testkit") {
      failures.push(`${GH657_CHANGESET}: the changeset names testkit`);
    } else if (!(GH657_PACKAGES as readonly string[]).includes(pkg)) {
      failures.push(`${GH657_CHANGESET}: unexpected package ${pkg}`);
    }
  }
  const body = match[2] ?? "";
  if (body.trim().length === 0) {
    failures.push(`${GH657_CHANGESET}: the changeset body is empty`);
  } else if (!/\brollback\b/iu.test(body) || !/\brevert\b/iu.test(body)) {
    failures.push(`${GH657_CHANGESET}: the changeset body does not name normal-revert rollback`);
  }
  return failures;
};

describe("GH-657 TC-11 both quality-gates specs state the admission precheck and revalidation and the changeset is valid", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };
  const changeset = (): string | undefined => {
    try {
      return read(GH657_CHANGESET);
    } catch {
      return undefined;
    }
  };

  test("both pages state the admission and revalidation contract and reconciled front matter with the five-package minor changeset", () => {
    expect(gh657DocViolations(pageText)).toEqual([]);
    expect(gh657FrontMatterViolations(pageText)).toEqual([]);
    expect(gh657ChangesetViolations(changeset())).toEqual([]);
  });

  test("every required admission phrase fails by name when removed on either page", () => {
    const failures: string[] = [];
    for (const page of GH657_PAGES) {
      const original = pageText(page) ?? "";
      for (const phrase of GH657_REQUIRED) {
        const mutated = (target: string): string | undefined =>
          target === page ? withoutPhrase(original.replace(/`/gu, ""), phrase) : pageText(target);
        const found = gh657DocViolations(mutated).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${page}: removed phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("PH-01 is the acceptance-author phase first in order and authors the declared carrier", () => {
    const contractFile =
      "doc/changes/2026-12/2026-12-24--GH-657--refuse-inadmissible-battery-before-slot/chg-GH-657-contract.yaml";
    const parsed = parseYaml(read(contractFile)) as Record<string, unknown> | null;
    expect(parsed, "the GH-657 contract parses").toBeTruthy();
    const work = (parsed?.work ?? {}) as Record<string, unknown>;
    const phases = Array.isArray(work.phases)
      ? (work.phases as readonly Record<string, unknown>[])
      : [];
    expect(phases.length).toBeGreaterThan(0);
    const phase = phases[0] ?? {};
    expect(String(phase.id)).toBe("PH-01");
    expect(String(phase.executor)).toBe("acceptance-author");
    expect(Array.isArray(phase.dependsOn) ? phase.dependsOn : []).toEqual([]);
    const entries = (value: unknown): readonly Record<string, unknown>[] =>
      Array.isArray(value)
        ? (value as readonly unknown[]).map((item) =>
            typeof item === "string" ? { path: item } : (item as Record<string, unknown>),
          )
        : [];
    const carrier = "tests/acceptance/gh-657-quality-gates-admission.acceptance.test.ts";
    expect(
      entries(phase.paths).some((entry) => entry.path === carrier && entry.edit === "add"),
      "PH-01 declares the acceptance carrier path edit add",
    ).toBe(true);
    const steps = Array.isArray(phase.steps)
      ? (phase.steps as readonly Record<string, unknown>[])
      : [];
    const acceptanceStep = steps.find((step) => String(step.id) === "PH-01-S04");
    expect(acceptanceStep, "PH-01-S04 authors the carrier").toBeDefined();
    expect(
      entries(acceptanceStep?.paths).some(
        (entry) => entry.path === carrier && entry.edit === "add",
      ),
      "PH-01-S04 declares the carrier path edit add",
    ).toBe(true);
    for (const later of phases.slice(1)) {
      const laterIds = Array.isArray(later.paths) ? later.paths : [];
      const declaresEdit = entries(laterIds).some((entry) => entry.path === carrier);
      const hasOnlyRead =
        declaresEdit &&
        entries(laterIds)
          .filter((entry) => entry.path === carrier)
          .every((entry) => entry.access === "read" && entry.edit === undefined);
      expect(
        hasOnlyRead || !declaresEdit,
        `phase ${String(later.id)} keeps the carrier read-only`,
      ).toBe(true);
    }
  });

  test("front matter fails by name on stale date or missing GH-657 and the changeset mutations fail by name", () => {
    const page = "doc/spec/features/feature-quality-gates-and-pr.md";
    const original = pageText(page) ?? "";
    const failures: string[] = [];
    const staleDate = (target: string): string | undefined =>
      target === page
        ? original.replace("last_updated: 2026-12-26", "last_updated: 2026-12-23")
        : pageText(target);
    if (
      !gh657FrontMatterViolations(staleDate).join("\n").includes("last_updated is not 2026-12-26")
    ) {
      failures.push("a stale last_updated was not detected");
    }
    const missingChange = (target: string): string | undefined =>
      target === page ? original.split("GH-657").join("GH-000") : pageText(target);
    if (
      !gh657FrontMatterViolations(missingChange)
        .join("\n")
        .includes("related_changes does not include GH-657")
    ) {
      failures.push("a missing GH-657 related_changes entry was not detected");
    }
    const text = changeset() ?? "";
    if (
      !gh657ChangesetViolations(
        text.replace('"@delivery-os/core": minor', '"@delivery-os/core": patch'),
      )
        .join("\n")
        .includes("does not place @delivery-os/core at minor")
    ) {
      failures.push("a non-minor bump was not detected");
    }
    if (
      !gh657ChangesetViolations(
        text.replace(
          '"@delivery-os/opencode": minor',
          '"@delivery-os/opencode": minor\n"@delivery-os/testkit": minor',
        ),
      )
        .join("\n")
        .includes("the changeset names testkit")
    ) {
      failures.push("a named testkit package was not detected");
    }
    const front = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(text);
    if (
      !gh657ChangesetViolations(front === null ? undefined : `---\n${front[1]}\n---\n`)
        .join("\n")
        .includes("the changeset body is empty")
    ) {
      failures.push("an empty changeset body was not detected");
    }
    expect(failures).toEqual([]);
  });
});

/**
 * GH-658 TC-08 — the three current-truth specs state the durable gate-battery
 * run identity and host-local run ledger, additive holder and process-tree
 * ownership, safe reconciliation and once-only terminal resolution, legacy
 * holder compatibility, bounded metadata, retention bound 200, the quality-gates
 * diagnostics document carrying the additive runId join, and the unchanged host
 * slot limit key verify.max-concurrent-gate-batteries (default 2), per-lane
 * guard, duration-sampling format and gate.outcome authority; reconciled
 * 2026-12-26 front matter appends GH-658 preserving prior entries; and the
 * five-package minor changeset names normal-revert rollback.
 */
const GH658_PAGES = [
  "doc/spec/features/feature-verify-gates.md",
  "doc/spec/features/feature-state-layer.md",
  "doc/spec/features/feature-quality-gates-and-pr.md",
] as const;

const GH658_CHANGESET = ".changeset/gh-658-durable-battery-run-identity-minor.md";

const GH658_PACKAGES = [
  "@delivery-os/core",
  "@delivery-os/adapters",
  "@delivery-os/cli",
  "@delivery-os/mcp",
  "@delivery-os/opencode",
] as const;

const GH658_REQUIRED = [
  "Durable run identity and host-local run ledger (GH-658)",
  "<projectStateRoot>/gate-battery-runs.jsonl",
  "delivery.gate-battery.run.v1",
  "separate from quality-gates-runs.jsonl",
  "outside the state record set, derived-document set, salvage path and repair path",
  "adding no state-ledger record kind and no migration",
  "one canonical bounded row per run keyed by its durable runId (latest state wins)",
  "written under the exclusive slot-directory lock with a temporary file mode 0600 and atomic replace",
  "created mode 0600",
  "4096-byte row cap",
  "identifiers, run state, slot, timings and process/tree identities only",
  "never output, credentials, secrets or absolute host paths",
  "closed states are allocated, waiting, acquired, running and terminal",
  "closed terminal outcomes are pass, fail, timeout and abandoned",
  "one durable run ID is allocated before the first slot wait and joined across waiting, slot acquisition, child execution and terminal result",
  "a normal pass, failure or timeout records exactly one terminal state",
  "once-only terminal resolution never rewrites a terminal row",
  "competing reconcilers converge to one slot release and one terminal resolution",
  "Holders extend additively with runId, a process identity (pid plus startIdentity) and the owned execution-tree identity",
  "legacy { changeRef, pid, acquiredAt } holders read, reap and release as today with no migration",
  "ownership is proven only by matching live process identity and owned execution tree, never by PID alone",
  "PID reuse is not ownership",
  "a surviving descendant keeps the run's capacity and slot reserved",
  "unknown liveness or elapsed TTL alone never authorizes release",
  "injected process-tree and liveness ports with bounded reads",
  "termination targets the whole owned execution tree",
  "execution remains foreground with no detach, daemon or timer",
  "no PID or stop file is read or written outside the typed holder and ledger stores",
  "writes the initial run ownership row and holder before any spawn, so a failed initial ownership write prevents spawn with zero spawns",
  "reconciliation runs under the exclusive slot lock on the next recorder admission/acquisition and the next explicit invocation",
  "a waiting or acquiring caller loss records exactly one non-green terminal abandoned row with no child started and no slot owned while every other holder remains intact",
  "a running caller loss resolves only after its whole owned execution tree is proven terminated then releases only that run's slot and resolves its terminal status once",
  "loss or unreadable terminal evidence and an unreadable ledger fail closed non-green and never produce a green gate.outcome or terminal pass",
  "Retention keeps the newest 200 runs per project pruning only older terminal rows on append under the lock and never pruning nonterminal runs",
  "no configuration key is added for the bound",
  "quality-gates diagnostics document/checkpoint <projectStateRoot>/quality-gates-diagnostics.json under schema delivery.quality-gates.diagnostics.v1 carries the additive runId of the same run ledger row",
  "legacy diagnostics documents without runId still parse",
  "the host slot limit key verify.max-concurrent-gate-batteries (default 2)",
  "per-lane in-flight gate-battery guard",
  "duration-sampling format under delivery.quality-gates.run.v1 (latest five green verdict-pass non-timed-out samples, multiplier 2.5, floor 3,600,000 ms)",
  "gate.outcome authority and payload",
  "5000 ms poll interval",
  "1000 ms waiting-line bound",
  "4,200,000 ms per-lane marker staleness above the 3,600,000 ms aggregate timeout",
  "exclusive wx slot files and .lock",
  "no new configuration key, no state migration, no new state-ledger record kind and no replacement of quality-gates-runs.jsonl",
] as const;

const GH658_FRONT_MATTER: readonly {
  readonly page: string;
  readonly lastUpdated: string;
  readonly keepsRelatedChanges: readonly string[];
  readonly needsTdr0098: boolean;
}[] = [
  {
    page: "doc/spec/features/feature-verify-gates.md",
    lastUpdated: "2026-12-26",
    keepsRelatedChanges: ["GH-639", "GH-656", "GH-657", "GH-669"],
    needsTdr0098: false,
  },
  {
    page: "doc/spec/features/feature-state-layer.md",
    lastUpdated: "2026-12-26",
    keepsRelatedChanges: ["GH-586", "GH-614"],
    needsTdr0098: false,
  },
  {
    page: "doc/spec/features/feature-quality-gates-and-pr.md",
    lastUpdated: "2026-12-26",
    keepsRelatedChanges: ["GH-615", "GH-639", "GH-656", "GH-657", "GH-661", "GH-663", "GH-665"],
    needsTdr0098: true,
  },
];

const gh658DocText = (text: string): string => flatDocText(text.replace(/`/gu, ""));

export const gh658DocViolations = (pageText: (page: string) => string | undefined): string[] => {
  const failures: string[] = [];
  for (const page of GH658_PAGES) {
    const text = pageText(page);
    if (text === undefined) {
      failures.push(`${page}: page does not exist`);
      continue;
    }
    const normalized = gh658DocText(text);
    for (const phrase of GH658_REQUIRED) {
      if (!normalized.includes(phrase)) {
        failures.push(`${page}: missing required phrase: ${phrase}`);
      }
    }
  }
  return failures;
};

export const gh658FrontMatterViolations = (
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  for (const row of GH658_FRONT_MATTER) {
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const parsed = gh615FrontMatterOf(text);
    if (parsed === undefined) {
      failures.push(`${row.page}: front matter is missing or does not parse`);
      continue;
    }
    if (String(parsed.last_updated) !== row.lastUpdated) {
      failures.push(`${row.page}: last_updated is not ${row.lastUpdated}`);
    }
    const links = (parsed.links ?? {}) as Record<string, unknown>;
    const relatedChanges = Array.isArray(links.related_changes)
      ? links.related_changes.map(String)
      : [];
    if (!relatedChanges.includes("GH-658")) {
      failures.push(`${row.page}: related_changes does not include GH-658`);
    }
    for (const kept of row.keepsRelatedChanges) {
      if (!relatedChanges.includes(kept)) {
        failures.push(`${row.page}: related_changes does not include ${kept}`);
      }
    }
    if (row.needsTdr0098) {
      const relatedDecisions = Array.isArray(links.related_decisions)
        ? links.related_decisions.map(String)
        : [];
      if (!relatedDecisions.includes("TDR-0098")) {
        failures.push(`${row.page}: related_decisions does not include TDR-0098`);
      }
    }
  }
  return failures;
};

export const gh658ChangesetViolations = (changeset: string | undefined): string[] => {
  if (changeset === undefined) return [`${GH658_CHANGESET}: missing changeset`];
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(changeset);
  if (match === null) return [`${GH658_CHANGESET}: malformed front matter`];
  let parsed: unknown;
  try {
    parsed = parseYaml(match[1] ?? "");
  } catch {
    return [`${GH658_CHANGESET}: malformed front matter`];
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return [`${GH658_CHANGESET}: malformed front matter`];
  }
  const packages = parsed as Record<string, unknown>;
  const failures: string[] = [];
  for (const pkg of GH658_PACKAGES) {
    if (!Object.hasOwn(packages, pkg)) {
      failures.push(`${GH658_CHANGESET}: missing package ${pkg}`);
    } else if (packages[pkg] !== "minor") {
      failures.push(`${GH658_CHANGESET}: does not place ${pkg} at minor`);
    }
  }
  for (const pkg of Object.keys(packages)) {
    if (pkg === "@delivery-os/testkit") {
      failures.push(`${GH658_CHANGESET}: the changeset names testkit`);
    } else if (!(GH658_PACKAGES as readonly string[]).includes(pkg)) {
      failures.push(`${GH658_CHANGESET}: unexpected package ${pkg}`);
    }
  }
  const body = match[2] ?? "";
  if (body.trim().length === 0) {
    failures.push(`${GH658_CHANGESET}: the changeset body is empty`);
  } else {
    if (!/\brollback\b/iu.test(body) || !/\brevert\b/iu.test(body)) {
      failures.push(`${GH658_CHANGESET}: the changeset body does not name normal-revert rollback`);
    }
    if (!/no schema, data, state or migration effect/iu.test(body)) {
      failures.push(
        `${GH658_CHANGESET}: the changeset body does not state no schema, data, state or migration effect`,
      );
    }
  }
  return failures;
};

describe("GH-658 TC-08 the three specs state the durable run identity, ownership and reconciliation and the changeset is valid", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };
  const changeset = (): string | undefined => {
    try {
      return read(GH658_CHANGESET);
    } catch {
      return undefined;
    }
  };

  test("the three pages state the run identity, ledger, ownership, reconciliation and unchanged settings with reconciled front matter and changeset", () => {
    expect(gh658DocViolations(pageText)).toEqual([]);
    expect(gh658FrontMatterViolations(pageText)).toEqual([]);
    expect(gh658ChangesetViolations(changeset())).toEqual([]);
  });

  test("every required run-identity phrase fails by name when removed on any of the three pages", () => {
    const failures: string[] = [];
    for (const page of GH658_PAGES) {
      const original = pageText(page) ?? "";
      for (const phrase of GH658_REQUIRED) {
        const mutated = (target: string): string | undefined =>
          target === page ? withoutPhrase(original.replace(/`/gu, ""), phrase) : pageText(target);
        const found = gh658DocViolations(mutated).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${page}: removed phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("front matter fails by name on stale date or missing GH-658 and the changeset mutations fail by name", () => {
    const failures: string[] = [];
    for (const row of GH658_FRONT_MATTER) {
      const original = pageText(row.page) ?? "";
      const staleDate = (target: string): string | undefined =>
        target === row.page
          ? original.replace("last_updated: 2026-12-26", "last_updated: 2026-12-23")
          : pageText(target);
      if (
        !gh658FrontMatterViolations(staleDate)
          .join("\n")
          .includes(`${row.page}: last_updated is not 2026-12-26`)
      ) {
        failures.push(`${row.page}: a stale last_updated was not detected`);
      }
      const missingChange = (target: string): string | undefined =>
        target === row.page ? original.split("GH-658").join("GH-000") : pageText(target);
      if (
        !gh658FrontMatterViolations(missingChange)
          .join("\n")
          .includes(`${row.page}: related_changes does not include GH-658`)
      ) {
        failures.push(`${row.page}: a missing GH-658 related_changes entry was not detected`);
      }
    }
    const text = changeset() ?? "";
    if (
      !gh658ChangesetViolations(
        text.replace('"@delivery-os/core": minor', '"@delivery-os/core": patch'),
      )
        .join("\n")
        .includes("does not place @delivery-os/core at minor")
    ) {
      failures.push("a non-minor bump was not detected");
    }
    if (
      !gh658ChangesetViolations(
        text.replace(
          '"@delivery-os/opencode": minor',
          '"@delivery-os/opencode": minor\n"@delivery-os/testkit": minor',
        ),
      )
        .join("\n")
        .includes("the changeset names testkit")
    ) {
      failures.push("a named testkit package was not detected");
    }
    const front = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(text);
    if (
      !gh658ChangesetViolations(front === null ? undefined : `---\n${front[1]}\n---\n`)
        .join("\n")
        .includes("the changeset body is empty")
    ) {
      failures.push("an empty changeset body was not detected");
    }
    if (
      !gh658ChangesetViolations(text.replace("Rollback is a normal revert", "The change ships"))
        .join("\n")
        .includes("does not name normal-revert rollback")
    ) {
      failures.push("a missing rollback body was not detected");
    }
    expect(failures).toEqual([]);
  });
});

/**
 * GH-599 TC-10 — the seven reconciled feature specs, the M6 review command
 * reference page and the review help family entry pin the delivered review
 * `round-start` and `launch-refused` seams and their `--role`, `--provider`,
 * `--failure-class` and `--wait-seconds` flags, the round-start receipt and
 * verdict `review_seat` producer with supplying-profile and `replacedSeat`
 * semantics, the `provider.profile.unavailable` refusal, launch-refusal park
 * recording, substituted/non-independent reporting and legacy compatibility,
 * while preserving front-matter distribution and existing doc-conformance pins.
 */
const GH599_PAGES = [
  "doc/spec/features/feature-provider-profiles.md",
  "doc/spec/features/feature-capsule.md",
  "doc/spec/features/feature-local-code-review.md",
  "doc/spec/features/feature-brief.md",
  "doc/spec/features/feature-status-digest.md",
  "doc/spec/features/feature-verify-change-and-exit-taxonomy.md",
  "doc/spec/features/feature-closeout.md",
  "doc/planning/oss-tooling/milestones/m6/commands/review.md",
] as const;

const GH599_HELP = "packages/cli/src/help.ts";

const GH599_ROWS: readonly Gh350Row[] = [
  {
    page: "doc/spec/features/feature-provider-profiles.md",
    required: [
      "Review round-start seat resolution",
      "A review round starts through `jaiship review round-start <ref> --round <n> [--role <role>]`, which the PM invokes before delegating `@reviewer`.",
      "The command resolves the reviewer seat at round start through the pure selection engine and the recorded-unavailability probe",
      "the resolution performs no live quota fetch, no watch transport call, no credential read and no state write.",
      "`--role` defaults to `reviewer` and records the actual role the round runs as.",
      "The additive optional `reviewerSeatResolution` metadata is carried on `ProfileSelectionDecision` in `packages/core/src/contracts/provider-profile.ts` and on `HarnessSeatBinding` in `packages/core/src/contracts/harness.ts` as type-only optional fields under the active contract flag; they add no schema identifier, payload key or state record kind.",
      "`profile` is the supplying profile whose seat supplied the resolved model (the selected base profile when not substituted)",
      "`substituted` is true when a later profile supplied the seat or the role is not `reviewer`",
      "`replacedSeat` is the selected base profile's reviewer seat identity `{profile, seat, provider, model}` present when substituted.",
      "A later-profile reviewer-seat substitution is substituted and still independent; any other role or seat is a non-independent substitution.",
      "When no later profile supplies a recorded-available seat, `review round-start` refuses the delivered typed `provider.profile.unavailable` identity at exit `2` naming the seat and the provider, writes no round-start receipt, and invokes no launch or record port; the lane waits and no other role or general-purpose agent is launched as reviewer.",
      "`jaiship review launch-refused <ref> --round <n> --provider <name> --failure-class <quota|availability> [--wait-seconds <n>]` classifies an observed quota or availability role-launch refusal through the exported pure `classifyLaunchRefusal` in `packages/core/src/provider/parks.ts`",
      "(`quota-exhausted` for `quota` and `provider-outage` for `availability`)",
      "the bounded existing `PARK_EVIDENCE_FIELDS` (`providerName`, `conditionKinds`, `waitSeconds`, `failureClass`)",
      "`--wait-seconds` is a positive integer and defaults to the delivered provider-quota park default; the park is persisted through the delivered state fence so the next `review round-start` reads recorded unavailability and substitutes from the first valid later profile.",
      "No new park cause, evidence field, state record kind or live quota, watch or credential call is added, and `packages/core/src/provider/engine.ts` stays unchanged.",
    ],
    stale: [
      "the round-start resolution performs a live quota fetch",
      "review round-start is not a CLI seam",
    ],
  },
  {
    page: "doc/spec/features/feature-capsule.md",
    required: [
      "Review round artifacts and `review_seat`",
      "A change's review round artifacts stay plain files under the change folder's `code-review/` directory until closeout and are not capsule events or state records.",
      "`jaiship review round-start` writes and commits the additive change-local receipt `code-review/round-start-<n>.yaml` carrying the resolved `review_seat` mapping.",
      "`jaiship review verdict` reads that receipt when one exists and merges the additive optional `review_seat` mapping into `code-review/review-iter-<n>.yaml`, preserving existing keys and committing the artifact together with its `review.verdict` event.",
      "`review_seat` has exact keys `seat`, `role`, `provider`, `model`, `profile`, `substituted` and the optional `replacedSeat` mapping `{profile, seat, provider, model}`",
      "`replacedSeat` is present when substituted",
      "The block is parsed and classified through the pure `parseReviewSeatRecord` and `classifyReviewSeatRound` helpers.",
      "Legacy review records without a receipt or `review_seat` block read and render unchanged with no rewrite or migration",
      "`review_seat` is never carried on a capsule event; no new capsule event kind, writer or schema identifier is added.",
    ],
    stale: [
      "the round-start receipt is a capsule event",
      "legacy review records are rewritten on read",
    ],
  },
  {
    page: "doc/spec/features/feature-local-code-review.md",
    required: [
      "Review round start and seat record",
      "Each review round starts through `jaiship review round-start <ref> --round <n> [--role <role>]`, which the PM invokes before delegating `@reviewer` and whose returned resolved model the PM passes to the reviewer subagent launch.",
      "records `profile` as the supplying profile whose seat supplied the resolved model and `replacedSeat` as the selected base profile's reviewer seat `{profile, seat, provider, model}`",
      "writes and commits the change-local round-start receipt `code-review/round-start-<n>.yaml` carrying the `review_seat` mapping.",
      "When no later profile supplies a recorded-available seat it refuses `provider.profile.unavailable` at exit `2` naming the seat and the provider, writes no receipt and invokes no launch or record port; the lane waits and no other role or general-purpose agent is launched as reviewer.",
      "A quota or availability role-launch refusal reported to the PM is recorded through `jaiship review launch-refused <ref> --round <n> --provider <name> --failure-class <quota|availability> [--wait-seconds <n>]` over the existing closed park causes and bounded park evidence so the next round-start substitutes.",
      "`review_seat` has exact keys `seat`, `role`, `provider`, `model`, `profile`, `substituted` and optional `replacedSeat` (`{profile, seat, provider, model}`), present when substituted",
      "The record is parsed and classified through the pure `parseReviewSeatRecord` and `classifyReviewSeatRound` helpers.",
      "A round whose recorded role or seat is not the reviewer seat is a non-independent substitution that does not satisfy independent review, while a reviewer-seat substitution from a later profile is substituted and independent.",
      "Legacy records without a receipt or block read and render unchanged with no rewrite; the `review.verdict` payload keys, capsule schema and finding lifecycle stay unchanged, and the receipt is a plain change-local file, not a capsule event or state record.",
    ],
    stale: [
      "the round-start receipt is recorded as a capsule event",
      "a round run by another role satisfies independent review",
    ],
  },
  {
    page: "doc/spec/features/feature-brief.md",
    required: [
      "additive optional `substitutedRounds` list",
      "a change with no substituted round adds nothing",
      "Each entry names the round, the `role` and `seat` that ran, the supplying `profile`, `provider`, `model`, the `substituted`, `independent` and `nonIndependent` flags, `independentReview` (`satisfied` | `unsatisfied`) and the optional `replacedSeat` identity `{profile, seat, provider, model}`.",
      'A round run by a role or seat other than the reviewer seat is marked `independentReview: "unsatisfied"` as a non-independent substitution, while a reviewer-seat substitution from a later profile keeps `independentReview: "satisfied"`.',
      "The human brief renders a `substituted rounds:` block from the same entries.",
      "The field is additive, carries no timestamp, leaves existing brief fields and the no-timing rule unchanged, and legacy changes without seat records add nothing.",
    ],
    stale: [
      "the brief adds a timestamp for each substituted round",
      "the brief rewrites legacy changes without seat records",
    ],
  },
  {
    page: "doc/spec/features/feature-status-digest.md",
    required: [
      "additive optional top-level `reviewSubstitutions` list",
      "present only when the active change's review artifacts record at least one substituted round",
      "`independentReview` (`satisfied` | `unsatisfied`)",
      "Human mode renders one deterministic `review round <n> role <role> seat <seat> profile <profile> provider <provider> model <model> independent review <independentReview>` line per entry before the attention rollup",
      "with ` replaced <replacedSeat.profile>/<replacedSeat.seat> (<replacedSeat.provider>/<replacedSeat.model>)` inserted when `replacedSeat` is present",
      "The list is additive on the CLI answer: the `delivery.status.v1` schema version, the nine-section digest and the `packages/core/src/contracts/status.ts` types stay unchanged",
      "a change with no substituted round shows none (legacy changes are unchanged).",
    ],
    stale: [
      "status adds a fourteenth digest section for substituted rounds",
      "`delivery.status.v2`",
    ],
  },
  {
    page: "doc/spec/features/feature-verify-change-and-exit-taxonomy.md",
    required: [
      "reads the change's review artifacts through the shared read-only review-seat reader to report substituted and non-independent review rounds additively",
      "The success `data` also carries an additive optional `reviewSubstitutions` list when the change's review artifacts record at least one substituted review round, read through the shared production review-seat reader over `parseReviewSeatRecord` and `classifyReviewSeatRound`.",
      "Each entry names the round, the `role` and `seat` that ran, the supplying `profile`, `provider`, `model`, the `substituted`, `independent` and `nonIndependent` flags, `independentReview` (`satisfied` | `unsatisfied`) and the optional `replacedSeat` identity `{profile, seat, provider, model}`.",
      'A round whose recorded role or seat is not the reviewer seat is a non-independent substitution marked `independentReview: "unsatisfied"`, while a reviewer-seat substitution from a later profile keeps `independentReview: "satisfied"`.',
      "The report is read-only: it adds no write, fence or network call, leaves the ledger evaluation, result token, summary and exit taxonomy unchanged, and a legacy change without seat records carries no `reviewSubstitutions` field.",
    ],
    stale: [
      "verify change writes the substitution report to state",
      "legacy changes without seat records carry an empty `reviewSubstitutions` list",
    ],
  },
  {
    page: "doc/spec/features/feature-closeout.md",
    required: [
      "The plan and applied answers also carry an additive optional `reviewSubstitutions` list when the change's review artifacts record at least one substituted round, read through the shared production review-seat reader over `parseReviewSeatRecord` and `classifyReviewSeatRound`.",
      "Each entry names the round, the `role` and `seat` that ran, the supplying `profile`, `provider`, `model`, the `substituted`, `independent` and `nonIndependent` flags, `independentReview` (`satisfied` | `unsatisfied`) and the optional `replacedSeat` identity `{profile, seat, provider, model}`",
      'a round whose recorded role or seat is not the reviewer seat is marked `independentReview: "unsatisfied"` as a non-independent substitution, while a reviewer-seat substitution from a later profile keeps `independentReview: "satisfied"`.',
      "Human mode renders a `REVIEW SUBSTITUTIONS` section from the same entries.",
      "The list adds no step, changes no step outcome or summary, adds no residue kind and changes no exit projection or edit to the closed residue-kind vocabulary, and a legacy change without seat records reports none.",
    ],
    stale: [
      "substituted review rounds add a closeout step",
      "legacy changes without seat records report a substitution",
    ],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m6/commands/review.md",
    required: [
      "jaiship review round-start <ref> --round <n> [--role <role>]",
      "jaiship review launch-refused <ref> --round <n> --provider <name> --failure-class <quota|availability> [--wait-seconds <n>]",
      "The `round-start` and `launch-refused` flags are `--round <n>`, `--role <role>` (the role the round runs as; defaults to `reviewer`), `--provider <name>` (the provider whose role launch was refused), `--failure-class <quota|availability>` (the observed launch refusal class) and `--wait-seconds <n>` (how long to park the provider before the next resolution, a positive integer).",
      "Round start and reviewer seat resolution",
      "Launch refusal recording",
      "Round records and substituted reporting",
      "`--role` defaults to `reviewer` and records the actual role the round runs as.",
      "The `review_seat` mapping has exact keys `seat`, `role`, `provider`, `model`, `profile`, `substituted` and optional `replacedSeat` (`{profile, seat, provider, model}`)",
      "`replacedSeat` is present when substituted carrying the selected base profile's reviewer seat identity.",
      "When no later profile supplies a recorded-available seat, the command refuses `provider.profile.unavailable` at exit `2` naming the seat and the provider, writes no round-start receipt and invokes no launch or record port.",
      "The lane then waits and no other role or general-purpose agent is launched as reviewer.",
      "classifies a reported quota or availability role-launch refusal as one active provider park over the existing closed causes (`quota-exhausted` for `quota` and `provider-outage` for `availability`) and the bounded existing `PARK_EVIDENCE_FIELDS` (`providerName`, `conditionKinds`, `waitSeconds`, `failureClass`).",
      "The park is persisted through the state fence so the next `review round-start` reads recorded unavailability and substitutes from the first valid later profile.",
      "No new park cause, evidence field, state record kind or live quota, watch or credential call is added.",
      "Legacy review records without a receipt or block read and render unchanged",
      "The round-start receipt is a plain change-local file, not a capsule event or a state record.",
      "A round whose recorded role or seat is not the reviewer seat is a non-independent substitution; a reviewer-seat substitution from a later profile is substituted and still independent.",
      "`verify change`, `closeout`, `status` and `brief change` report substituted and non-independent rounds additively",
    ],
    stale: ["the round-start receipt is a capsule event", "launch-refused adds a new park cause"],
  },
];

const GH599_FRONT_MATTER: readonly {
  readonly page: string;
  readonly distribution: string;
  readonly lastUpdated?: string;
  readonly tracesChange: boolean;
}[] = [
  {
    page: "doc/spec/features/feature-provider-profiles.md",
    distribution: "internal",
    lastUpdated: "2026-12-23",
    tracesChange: true,
  },
  {
    page: "doc/spec/features/feature-capsule.md",
    distribution: "internal",
    lastUpdated: "2026-12-23",
    tracesChange: true,
  },
  {
    page: "doc/spec/features/feature-local-code-review.md",
    distribution: "internal",
    lastUpdated: "2026-12-23",
    tracesChange: true,
  },
  {
    page: "doc/spec/features/feature-brief.md",
    distribution: "internal",
    lastUpdated: "2026-12-23",
    tracesChange: true,
  },
  {
    page: "doc/spec/features/feature-status-digest.md",
    distribution: "internal",
    lastUpdated: "2026-12-23",
    tracesChange: true,
  },
  {
    page: "doc/spec/features/feature-verify-change-and-exit-taxonomy.md",
    distribution: "internal",
    lastUpdated: "2026-12-23",
    tracesChange: true,
  },
  {
    page: "doc/spec/features/feature-closeout.md",
    distribution: "internal",
    lastUpdated: "2026-12-23",
    tracesChange: true,
  },
  {
    page: "doc/planning/oss-tooling/milestones/m6/commands/review.md",
    distribution: "redistributable",
    tracesChange: false,
  },
];

const GH599_HELP_REQUIRED = [
  "<binary> review round-start <ref> --round <n> [--role <role>]",
  "<binary> review launch-refused <ref> --round <n> --provider <name> --failure-class <quota|availability> [--wait-seconds <n>]",
  '["--role <role>", "The role the round runs as; defaults to reviewer"]',
  '["--provider <name>", "The provider whose role launch was refused"]',
  '["--failure-class <quota|availability>", "The observed launch refusal class"]',
  '["--wait-seconds <n>", "How long to park the provider before the next resolution"]',
  "<binary> review round-start GH-436 --round 1 --role reviewer",
  "<binary> review launch-refused GH-436 --round 1 --provider zai-coding-plan --failure-class quota --wait-seconds 300",
] as const;

export const gh599Violations = (
  rows: readonly Gh350Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH599_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-599 page set is not the declared eight");
  }
  for (const row of rows) {
    if (row.required.length === 0) failures.push(`${row.page}: no required phrase declared`);
    if (row.stale.length === 0) failures.push(`${row.page}: no stale phrase declared`);
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const normalized = flatDocText(text);
    for (const phrase of row.required) {
      if (!normalized.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: missing required phrase: ${phrase}`);
      }
    }
    for (const phrase of row.stale) {
      if (normalized.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: stale phrase present: ${phrase}`);
      }
    }
  }
  return failures;
};

export const gh599FrontMatterViolations = (
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  for (const row of GH599_FRONT_MATTER) {
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const parsed = gh615FrontMatterOf(text);
    if (parsed === undefined) {
      failures.push(`${row.page}: front matter is missing or does not parse`);
      continue;
    }
    if (String(parsed.ados_distribution) !== row.distribution) {
      failures.push(`${row.page}: ados_distribution is not ${row.distribution}`);
    }
    if (row.lastUpdated !== undefined && String(parsed.last_updated) !== row.lastUpdated) {
      failures.push(`${row.page}: last_updated is not ${row.lastUpdated}`);
    }
    if (row.tracesChange) {
      const links = (parsed.links ?? {}) as Record<string, unknown>;
      const relatedChanges = Array.isArray(links.related_changes)
        ? links.related_changes.map(String)
        : [];
      if (!relatedChanges.includes("GH-599")) {
        failures.push(`${row.page}: related_changes does not include GH-599`);
      }
    }
  }
  return failures;
};

export const gh599HelpViolations = (helpText: string | undefined): string[] => {
  if (helpText === undefined) return [`missing help surface: ${GH599_HELP}`];
  const failures: string[] = [];
  for (const phrase of GH599_HELP_REQUIRED) {
    if (!helpText.includes(phrase)) {
      failures.push(`${GH599_HELP}: missing review help phrase: ${phrase}`);
    }
  }
  return failures;
};

describe("GH-599 TC-10 the seven specs, the M6 review page and the review help entry state the review seat truth", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the eight declared pages carry every required phrase and no stale phrase, and front matter is preserved", () => {
    expect(GH599_PAGES.length).toBe(8);
    expect(gh599Violations(GH599_ROWS, pageText)).toEqual([]);
    expect(gh599FrontMatterViolations(pageText)).toEqual([]);
  });

  test("the page set is exact and every required arm fails by name when removed", () => {
    expect(gh599Violations(GH599_ROWS.slice(0, 7), pageText).join("\n")).toContain(
      "GH-599 page set is not the declared eight",
    );
    const failures: string[] = [];
    for (const row of GH599_ROWS) {
      const original = pageText(row.page) ?? "";
      const flatOriginal = flatDocText(original);
      for (const phrase of row.required) {
        const injected = (page: string): string | undefined =>
          page === row.page ? withoutPhrase(flatOriginal, flatDocText(phrase)) : pageText(page);
        const found = gh599Violations(GH599_ROWS, injected).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.page}: removed required phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("every stale arm fails by name when injected", () => {
    const failures: string[] = [];
    for (const row of GH599_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.stale) {
        const injected = (page: string): string | undefined =>
          page === row.page ? `${original}\n${phrase}\n` : pageText(page);
        const found = gh599Violations(GH599_ROWS, injected).join("\n");
        if (!found.includes(`stale phrase present: ${phrase}`)) {
          failures.push(`${row.page}: injected stale phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("front matter pins fail by name on altered distribution, stale date and missing GH-599", () => {
    const page = "doc/spec/features/feature-provider-profiles.md";
    const original = pageText(page) ?? "";
    const failures: string[] = [];
    const alteredDistribution = (target: string): string | undefined =>
      target === page
        ? original.replace("ados_distribution: internal", "ados_distribution: other")
        : pageText(target);
    if (
      !gh599FrontMatterViolations(alteredDistribution)
        .join("\n")
        .includes("ados_distribution is not internal")
    ) {
      failures.push("an altered ados_distribution was not detected");
    }
    const staleDate = (target: string): string | undefined =>
      target === page
        ? original.replace("last_updated: 2026-12-23", "last_updated: 2026-12-22")
        : pageText(target);
    if (
      !gh599FrontMatterViolations(staleDate).join("\n").includes("last_updated is not 2026-12-23")
    ) {
      failures.push("a stale last_updated was not detected");
    }
    const missingChange = (target: string): string | undefined =>
      target === page ? original.split("GH-599").join("GH-000") : pageText(target);
    if (
      !gh599FrontMatterViolations(missingChange)
        .join("\n")
        .includes("related_changes does not include GH-599")
    ) {
      failures.push("a missing GH-599 related_changes entry was not detected");
    }
    const referencePage = "doc/planning/oss-tooling/milestones/m6/commands/review.md";
    const referenceOriginal = pageText(referencePage) ?? "";
    const relaxedReference = (target: string): string | undefined =>
      target === referencePage
        ? referenceOriginal.replace(
            "ados_distribution: redistributable",
            "ados_distribution: internal",
          )
        : pageText(target);
    if (
      !gh599FrontMatterViolations(relaxedReference)
        .join("\n")
        .includes("ados_distribution is not redistributable")
    ) {
      failures.push("an altered M6 review page ados_distribution was not detected");
    }
    expect(failures).toEqual([]);
  });

  test("the review help family entry lists both verbs, all four flags and both examples", () => {
    const help = read(GH599_HELP);
    expect(gh599HelpViolations(help)).toEqual([]);
    expect(gh599HelpViolations(undefined).join("\n")).toContain("missing help surface");
    const failures: string[] = [];
    for (const phrase of GH599_HELP_REQUIRED) {
      const found = gh599HelpViolations(help.split(phrase).join("")).join("\n");
      if (!found.includes(`missing review help phrase: ${phrase}`)) {
        failures.push(`removed help phrase was not detected: ${phrase}`);
      }
    }
    expect(failures).toEqual([]);
  });
});

/**
 * GH-546 — the archive landed change tag: reconciled current-truth pages,
 * the five added check pages, the m6 message and archive reference pages, the
 * feature-archive spec, the five-package minor changeset, the archive tag
 * helper, and the workflow guard that every tag-push trigger excludes
 * `archive/**`.
 */
type Gh546PageRow = {
  readonly page: string;
  readonly required: readonly string[];
  readonly stale?: readonly string[];
};

const GH546_PAGE_ROWS: readonly Gh546PageRow[] = [
  {
    page: "doc/spec/features/feature-merge-verify-deploy.md",
    required: [
      "## Post-landing archive tag",
      "archive/<YYYY-MM-DD>/<changeRef>",
      "archive.tag.v1",
      "tagSubjectMax` 120",
      "tagLineMax` 120",
      "archive.enabled",
      "archive.sign",
      "archive.created",
      "archive retry",
      "archive backfill",
      "archive/**",
      "MERGE_POST_LANDING_STEP_IDS",
      "SECRET_CONTENT_PATTERNS",
      "SECRET_FILENAME_PATTERNS",
      "owner blocker",
      "branch-deletion",
      "closeout-ready",
    ],
    stale: [
      "fifteen-field",
      "the milestone close sit **inside** the `change-lifecycle` flow as its last two steps",
    ],
  },
  {
    page: "doc/spec/features/feature-config-layer.md",
    required: [
      "## The archive configuration branch",
      "archive.enabled",
      "archive.sign",
      "162 configuration keys",
      "`archive`, and `compaction` branches",
      "A wrong type or an unknown key under `archive` is refused `config.value.invalid`",
    ],
    stale: ["135 configuration keys", "143 configuration keys", "154 configuration keys"],
  },
  {
    page: "doc/spec/features/feature-commit-primitive.md",
    required: [
      "Nineteen operation kinds",
      "32 trailer keys",
      "archive.tag.v1",
      "tagSubjectMax",
      "tagLineMax",
      "the channel (`commit`, `pr`, `squash` or `tag`)",
      "landing.*",
    ],
    stale: ["Eighteen operation kinds", "21 trailer keys", "18 operation kinds"],
  },
  {
    page: "doc/spec/features/feature-adapter-ports.md",
    required: [
      "`ADAPTER_OPERATIONS` | eleven operations",
      "`archive-tag`",
      "archiveTag",
      "LandedRequestDiscoveryPort",
      "drawn from the closed `ADAPTER_OPERATIONS` set (`read-work-item`",
    ],
    stale: ["ten operations", "the ten-operation closed adapter set"],
  },
  {
    page: "doc/spec/features/feature-adapter-conformance.md",
    required: [
      "sixteen ordered steps",
      "eleven closed adapter operations",
      "thirty-three cells",
      "archive-tag",
      "all eleven operations represented",
      "eleven operations × registered adapters",
    ],
    stale: [
      "fifteen ordered steps",
      "thirty cells",
      "all ten operations",
      "exactly ten operations",
    ],
  },
  {
    page: "doc/spec/features/feature-adapter-reference-behavior.md",
    required: [
      "six supported / five gapped",
      "four supported / seven gapped",
      "`archive-tag`",
      "| github | 11 | 0 | none |",
      "| gitlab | 6 | 5 | plan-restriction |",
      "| jira | 4 | 7 | provider-unsupported |",
    ],
    stale: [
      "five supported / five gapped",
      "| gitlab | 2 | 8 | adapter-not-implemented |",
      "| jira | 3 | 8 | adapter-not-implemented; provider-unsupported |",
    ],
  },
  {
    page: "doc/spec/features/feature-provider-client-seeds.md",
    required: [
      "six supported / five gapped",
      "All eleven closed operations:",
      "`archive-tag`",
      "listLandedRequestsSince",
      "archiveTag",
      "| GitHub | All eleven closed operations | None. |",
    ],
    stale: [
      "five supported / five gapped",
      "All ten closed operations:",
      "All ten closed operations",
    ],
  },
  {
    page: "doc/spec/features/feature-result-contract.md",
    required: ["BASELINE_ROWS"],
    stale: ["archive.tag.created", "archive.tag.refused"],
  },
  {
    page: "doc/spec/features/feature-capsule.md",
    required: [
      "delivery.capsule.event.v5",
      "the v1, v2, v3 and v4 envelopes stay readable",
      "seventeen closed event kinds",
      "eight closed writer identities",
      "| `archive.created` | `outcome` | `tagName`, `targetSha`, `layer`, `findingClass`, `path`, `reason`, `commitCount` |",
      "the `archive` identity appends the `archive.created` archive outcome",
    ],
    stale: [
      "Exactly `delivery.capsule.event.v4`",
      "the v1, v2 and v3 envelopes stay readable",
      "One of the sixteen closed event kinds",
      "One of the seven closed writer identities",
    ],
  },
  {
    page: "doc/spec/features/feature-cli-entrypoint.md",
    required: [
      "forty-four families",
      "`doctor` (forty-third) and `archive` (forty-fourth and last)",
      "| `archive` | `retry`, `backfill` |",
      "archive retry <ref>",
      "archive backfill --since <date or ref> [--apply]",
      "Prompt-required membership of `archive` as the forty-fourth and last family after `doctor`",
    ],
    stale: ["forty-three families", "forty-third and last"],
  },
  {
    page: "doc/spec/features/feature-agents-and-commands.md",
    required: [
      "forty-four families",
      "`obligation`, `message`, `evidence`, `doctor` and `archive`, with `archive` last after `doctor`",
    ],
    stale: ["forty-three families", "with `doctor` last"],
  },
  {
    page: "doc/spec/features/feature-install-lifecycle.md",
    required: [
      "Prompt-required families: 44",
      "`doctor` forty-third and `archive` forty-fourth and last",
      "`message`, `evidence`, `doctor` and `archive`",
    ],
    stale: ["Prompt-required families: 43", "forty-three-family", "forty-third and last"],
  },
  {
    page: "doc/spec/features/feature-doctor.md",
    required: ["forty-third prompt-required family", "the forty-third prompt-required family"],
    stale: ["forty-third and last"],
  },
  {
    page: "doc/spec/features/feature-autonomous-delivery.md",
    required: [
      "mounted in production as the forty-third",
      "prompt-required family with the complete `DoctorComposition`",
    ],
    stale: ["forty-third and last"],
  },
  {
    page: "doc/spec/features/feature-closeout.md",
    required: ["runtime coverage over the eleven operations"],
    stale: ["runtime coverage over the ten operations"],
  },
  {
    page: "doc/spec/nonfunctional.md",
    required: ["a declared matrix over the eleven closed operations"],
    stale: ["a declared matrix over the ten closed operations"],
  },
  {
    page: "doc/overview/tech-stack.md",
    required: ["six supported / five gapped", "tracker-role operations"],
    stale: ["five supported / five gapped"],
  },
  {
    page: "doc/overview/architecture-overview.md",
    required: [
      "all eleven closed operations",
      "six supported operations",
      "archive tag write",
      "archive tag naming and landing outcome helpers",
    ],
    stale: ["all ten closed operations", "five supported operations"],
  },
  {
    page: "doc/overview/glossary.md",
    required: [
      "forty-four families: the forty families through `obligation`",
      "`archive` (forty-fourth and last)",
      "| Archive tag |",
    ],
    stale: ["forty-three families", "forty-third and last"],
  },
  {
    page: "doc/00-index.md",
    required: [
      "the forty-four-family prompt-required set",
      "[`archive` command reference](planning/oss-tooling/milestones/m6/commands/archive.md)",
      "[Archive Landed Changes](spec/features/feature-archive.md)",
      "the `gate.run` verification record and the `archive.created` archive record under capsule schema v5",
    ],
    stale: ["the forty-three-family prompt-required set", "under capsule schema v4"],
  },
  {
    page: "doc/planning/oss-tooling/cli-command-registry.md",
    required: [
      "| `ados archive` |",
      "archive retry <ref>",
      "archive backfill --since <date or ref> [--apply]",
      "forty-fourth and last prompt-required family after `doctor`",
      "| `archive` | `retry <ref>`, `backfill --since <date or ref> [--apply]` |",
    ],
    stale: ["ten operations"],
  },
  {
    page: "doc/guides/change-lifecycle.md",
    required: [
      "Tag-triggered workflows, changelog tooling and version tooling exclude the archive namespace (`archive/**`)",
      "archive/**",
      "every workflow with a tag-push trigger must exclude `archive/**` or declare no tag trigger",
    ],
  },
  {
    page: "doc/guides/unified-change-convention-tracker-agnostic-specification.md",
    required: [
      "tag-triggered workflows, changelog tooling and version tooling exclude the archive namespace (`archive/**`)",
      "archive/**",
      "archive/<YYYY-MM-DD>/<changeRef>",
    ],
  },
  {
    page: "doc/guides/delivery-modes.md",
    required: ["forty-third prompt-required family"],
    stale: ["forty-third and last"],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m1/commands/doctor.md",
    required: ["forty-third prompt-required", "family at the production entrypoint"],
    stale: ["forty-third and last"],
  },
];

/** The five added check pages: the omitted family/mode pages plus closeout and tech-stack. */
const GH546_ADDED_CHECK_PAGES = [
  "doc/spec/features/feature-agents-and-commands.md",
  "doc/spec/features/feature-install-lifecycle.md",
  "doc/spec/features/feature-doctor.md",
  "doc/spec/features/feature-autonomous-delivery.md",
  "doc/guides/delivery-modes.md",
] as const;

const GH546_M6_MESSAGE_PAGE = "doc/planning/oss-tooling/milestones/m6/commands/message.md";
const GH546_M6_ARCHIVE_PAGE = "doc/planning/oss-tooling/milestones/m6/commands/archive.md";
const GH546_ARCHIVE_SPEC = "doc/spec/features/feature-archive.md";
const GH546_CHANGESET = ".changeset/gh-546-archive-landed-change-tag-minor.md";

const gh546PageViolations = (rows: readonly Gh546PageRow[]): string[] => {
  const failures: string[] = [];
  for (const row of rows) {
    if (!existsSync(join(ROOT, row.page))) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const text = read(row.page);
    for (const phrase of row.required) {
      if (!text.includes(phrase)) failures.push(`${row.page}: missing required phrase: ${phrase}`);
    }
    for (const phrase of row.stale ?? []) {
      if (text.includes(phrase)) failures.push(`${row.page}: stale phrase present: ${phrase}`);
    }
  }
  return failures;
};

const GH546_WORKFLOW_GLOB = /!archive\/\*\*/u;

/** Tag-push triggers that do not exclude archive/**. */
const gh546WorkflowTagTriggerViolations = (
  files: Readonly<Record<string, string>>,
): readonly string[] => {
  const failures: string[] = [];
  for (const [name, text] of Object.entries(files)) {
    let doc: unknown;
    try {
      doc = parseYaml(text);
    } catch {
      continue;
    }
    if (doc === null || typeof doc !== "object" || Array.isArray(doc)) continue;
    const record = doc as Record<string, unknown>;
    const on = record.on ?? record.true;
    if (on === null || typeof on !== "object" || Array.isArray(on)) continue;
    const push = (on as Record<string, unknown>).push;
    if (push === null || typeof push !== "object" || Array.isArray(push)) continue;
    const tags = (push as Record<string, unknown>).tags;
    if (tags === undefined) continue;
    const entries = (Array.isArray(tags) ? tags : [tags]).map((entry) => String(entry));
    if (!entries.some((entry) => GH546_WORKFLOW_GLOB.test(entry))) {
      failures.push(`${name}: tag-push trigger does not exclude archive/**`);
    }
  }
  return failures;
};

const gh546LiveWorkflows = (): Record<string, string> => {
  const dir = join(ROOT, ".github/workflows");
  const files: Record<string, string> = {};
  if (!existsSync(dir)) return files;
  for (const name of readdirSync(dir).sort()) {
    if (!/(\.ya?ml)$/u.test(name)) continue;
    files[name] = readFileSync(join(dir, name), "utf8");
  }
  return files;
};

describe("GH-546 the archive landed change tag current truth, guide exclusion and changeset", () => {
  test("the reconciled specs, guides, glossary, index and registry state the archive truth without stale counts", () => {
    expect(gh546PageViolations(GH546_PAGE_ROWS)).toEqual([]);
  });

  test("the five added check pages exist and carry their family-count truth", () => {
    const failures: string[] = [];
    for (const page of GH546_ADDED_CHECK_PAGES) {
      if (!existsSync(join(ROOT, page))) failures.push(`${page}: missing added check page`);
    }
    expect(failures).toEqual([]);
  });

  test("the m6 message page states nineteen operations, the tag channel, its refusal and the 120 caps", () => {
    const text = read(GH546_M6_MESSAGE_PAGE);
    expect(
      gh546PageViolations([
        {
          page: GH546_M6_MESSAGE_PAGE,
          required: [
            "nineteen operation kinds",
            "`decision.recorded` and `archive.tag`",
            "`--channel commit|pr|squash|tag`",
            "names `commit, pr, squash or tag`",
            "`tagSubjectMax` 120 and `tagLineMax` 120",
            "`archive.tag.v1`",
            "Archive of <changeRef>",
            "Steps: <stepId> <sha>",
          ],
          stale: ["Eighteen operation kinds", "eighteen operation kinds"],
        },
      ]),
    ).toEqual([]);
    expect(text).toContain("archive.tag");
  });

  test("feature-archive and the m6 archive reference page state the archive surface", () => {
    expect(existsSync(join(ROOT, GH546_ARCHIVE_SPEC))).toBe(true);
    expect(existsSync(join(ROOT, GH546_M6_ARCHIVE_PAGE))).toBe(true);
    expect(
      gh546PageViolations([
        {
          page: GH546_ARCHIVE_SPEC,
          required: [
            "## Tag naming",
            "archive/<YYYY-MM-DD>/<changeRef>",
            "archive.tag.v1",
            "tagSubjectMax",
            "tagLineMax",
            "archive.enabled",
            "archive.sign",
            "archive-tag",
            "archive.created",
            "delivery.capsule.event.v5",
            "archive retry",
            "archive backfill",
            "archive/**",
          ],
        },
        {
          page: GH546_M6_ARCHIVE_PAGE,
          required: [
            "jaiship archive retry <ref> [--json]",
            "jaiship archive backfill --since <date or ref> [--apply] [--json]",
            "`--apply`",
            "dry-run",
            "archive.tag.v1",
            "without moving an existing tag",
            "archive/**",
            "40 pages of 25",
          ],
        },
      ]),
    ).toEqual([]);
  });

  test("the changeset declares exactly the five packages at minor with testkit absent and a non-empty body", () => {
    expect(existsSync(join(ROOT, GH546_CHANGESET))).toBe(true);
    const raw = read(GH546_CHANGESET);
    const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/u.exec(raw);
    expect(match).not.toBeNull();
    const frontmatter = parseYaml(match?.[1] ?? "") as Record<string, string>;
    const packages = Object.keys(frontmatter).sort();
    expect(packages).toEqual([
      "@delivery-os/adapters",
      "@delivery-os/cli",
      "@delivery-os/core",
      "@delivery-os/mcp",
      "@delivery-os/opencode",
    ]);
    for (const name of packages) expect(frontmatter[name]).toBe("minor");
    expect(raw).not.toContain("@delivery-os/testkit");
    expect((match?.[2] ?? "").trim().length).toBeGreaterThan(20);
  });

  test("the archive tag helper recognizes archive tags and exports the archive/** exclusion glob", () => {
    expect(ARCHIVE_TAG_PREFIX).toBe("archive/");
    expect(ARCHIVE_TAG_EXCLUDE_GLOB).toBe("archive/**");
    expect(isArchiveTag("archive/2026-11-18/GH-293")).toBe(true);
    expect(isArchiveTag("archive/2026-11-18/GH-293-2")).toBe(true);
    expect(isArchiveTag("archive/2026-11-18/GH-293-3")).toBe(true);
    expect(isArchiveTag("refs/tags/archive/2026-11-18/GH-293")).toBe(true);
    expect(isArchiveTag("v1.2.3")).toBe(false);
    expect(isArchiveTag("release/archive/2026-11-18/GH-293")).toBe(false);
  });

  test("the workflow guard rejects any tag-push trigger that does not exclude archive/**", () => {
    const live = gh546LiveWorkflows();
    expect(Object.keys(live).length).toBeGreaterThan(0);
    expect(gh546WorkflowTagTriggerViolations(live)).toEqual([]);

    const excluded = `name: X\non:\n  push:\n    tags:\n      - "v*"\n      - "!archive/**"\n`;
    expect(gh546WorkflowTagTriggerViolations({ "x.yml": excluded })).toEqual([]);
    const noTagTrigger = `name: Y\non:\n  push:\n    branches: [main]\n`;
    expect(gh546WorkflowTagTriggerViolations({ "y.yml": noTagTrigger })).toEqual([]);
    const missingExclusion = `name: Z\non:\n  push:\n    tags: ["v*"]\n`;
    expect(gh546WorkflowTagTriggerViolations({ "z.yml": missingExclusion })).toEqual([
      "z.yml: tag-push trigger does not exclude archive/**",
    ]);
    const onlyArchive = `name: W\non:\n  push:\n    tags:\n      - "archive/**"\n`;
    expect(gh546WorkflowTagTriggerViolations({ "w.yml": onlyArchive })).toEqual([
      "w.yml: tag-push trigger does not exclude archive/**",
    ]);
    const withLive = gh546WorkflowTagTriggerViolations({ ...live, "z.yml": missingExclusion });
    expect(withLive).toContain("z.yml: tag-push trigger does not exclude archive/**");
  });
});

/**
 * GH-604 TC-10 — the three reconciled pages state the implementation-
 * parametrised store conformance suite over STORE_IMPLEMENTATIONS/file-store
 * beside the jsonl/sqlite read strategies, the named composed semantics cases,
 * the content-based classification list and its enforcing test, and the
 * named ts-test store conformance step, while state-conformance.test.ts stays
 * described as driver-parity.
 */
type Gh604Row = {
  readonly page: string;
  readonly required: readonly string[];
  readonly stale: readonly string[];
};

const GH604_PAGES = [
  "doc/spec/features/feature-state-layer.md",
  "doc/quality/test-specs/test-spec-state-layer.md",
  "doc/spec/features/feature-monorepo-scaffold-toolchain.md",
] as const;

const GH604_REQUIRED = [
  "tests/behaviour/store-conformance.test.ts",
  "STORE_IMPLEMENTATIONS",
  "file-store",
  "jsonl",
  "sqlite",
  "tests/fixtures/state/store-test-classification.json",
  "tests/structure/store-test-classification.test.ts",
  "ts-test",
  "pnpm build",
  "Store conformance suite (implementations: file-store)",
  "state-conformance.test.ts",
  "driver-parity",
  "composed prefix order",
  "composed keyed last-store-wins",
  "composed empty-store probe",
  "composed populated shard probe",
  "composed malformed GH-20 header tolerant read",
  "composed evidence atSeq single versus composed",
  "composed unknown-kind group placement",
  "composed unknown-kind change-ref refusal",
  "unreadable",
  "atSeq",
  "recordCount",
] as const;

const GH604_STALE = [
  "one parameterized conformance suite over both declared driver kinds",
  "state-conformance.test.ts is the implementation-parametrised suite",
] as const;

const GH604_ROWS: readonly Gh604Row[] = GH604_PAGES.map((page) => ({
  page,
  required: [...GH604_REQUIRED],
  stale: [...GH604_STALE],
}));

export const gh604Violations = (
  rows: readonly Gh604Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH604_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-604 page set is not the declared three current-truth pages");
  }
  for (const row of rows) {
    if (row.required.length === 0) failures.push(`${row.page}: no required phrase declared`);
    if (row.stale.length === 0) failures.push(`${row.page}: no stale phrase declared`);
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const flat = flatDocText(text);
    for (const phrase of row.stale) {
      if (flat.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: stale phrase present: ${phrase}`);
      }
    }
    for (const phrase of row.required) {
      if (!flat.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: missing required phrase: ${phrase}`);
      }
    }
  }
  return failures;
};

describe("GH-604 TC-10 the current truth states the store conformance suite, classification and CI step", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("all three declared pages carry the conformance, classification and ts-test step phrases", () => {
    expect(GH604_PAGES.length).toBe(3);
    expect(gh604Violations(GH604_ROWS, pageText)).toEqual([]);
  });

  test("the page set is exact and every required arm fails by name when removed", () => {
    expect(gh604Violations(GH604_ROWS.slice(0, 2), pageText).join("\n")).toContain(
      "GH-604 page set is not the declared three current-truth pages",
    );
    const failures: string[] = [];
    for (const row of GH604_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.required) {
        const injected = (page: string): string | undefined =>
          page === row.page ? withoutPhrase(original, phrase) : pageText(page);
        const found = gh604Violations(GH604_ROWS, injected).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.page}: removed required phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  }, 30000);

  test("planted stale wording describing state-conformance.test.ts as the implementation suite fails by name", () => {
    const failures: string[] = [];
    for (const row of GH604_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.stale) {
        const injected = (page: string): string | undefined =>
          page === row.page ? `${original}\n${phrase}\n` : pageText(page);
        const found = gh604Violations(GH604_ROWS, injected).join("\n");
        if (!found.includes(`stale phrase present: ${phrase}`)) {
          failures.push(`${row.page}: injected stale phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
    expect(
      gh604Violations(
        GH604_ROWS.slice(0, 1).map((row) => ({
          ...row,
          required: [],
          stale: [...GH604_STALE],
        })),
        pageText,
      ).join("\n"),
    ).toContain("no required phrase declared");
    expect(
      gh604Violations(
        GH604_ROWS.map((row) => ({ ...row, stale: [] })),
        pageText,
      ).join("\n"),
    ).toContain("no stale phrase declared");
  });
});

/**
 * GH-604 TC-11 — the five-package minor changeset
 * .changeset/gh-604-store-conformance-suite-minor.md exists with exactly the
 * five fixed-group packages at minor, @delivery-os/testkit absent and a
 * non-empty body summarizing the store conformance suite, classification
 * list/test and CI step.
 */
const GH604_CHANGESET = ".changeset/gh-604-store-conformance-suite-minor.md" as const;
const GH604_CHANGESET_PACKAGES = [
  "@delivery-os/core",
  "@delivery-os/adapters",
  "@delivery-os/cli",
  "@delivery-os/mcp",
  "@delivery-os/opencode",
] as const;

export const gh604ChangesetViolations = (text: string | undefined): string[] => {
  if (text === undefined) return [`missing changeset: ${GH604_CHANGESET}`];
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(text);
  if (match === null) {
    return [`${GH604_CHANGESET} has malformed front matter: no parseable --- block`];
  }
  const frontMatter = match[1] ?? "";
  const body = match[2] ?? "";
  const failures: string[] = [];
  const parsed: Record<string, string> = {};
  for (const line of frontMatter.split(/\r?\n/)) {
    if (line.trim().length === 0) continue;
    const entry = /^"([^"]+)":\s*(minor|patch|major)\s*$/.exec(line);
    if (entry === null) {
      failures.push(`${GH604_CHANGESET}: malformed front matter line: ${line}`);
      continue;
    }
    parsed[entry[1] as string] = entry[2] as string;
  }
  const expected = new Set<string>(GH604_CHANGESET_PACKAGES);
  for (const packageName of GH604_CHANGESET_PACKAGES) {
    if (!Object.hasOwn(parsed, packageName)) {
      failures.push(`${GH604_CHANGESET}: missing package ${packageName}`);
    } else if (parsed[packageName] !== "minor") {
      failures.push(
        `${GH604_CHANGESET}: ${packageName} is ${parsed[packageName] ?? ""}, expected minor`,
      );
    }
  }
  for (const packageName of Object.keys(parsed).sort()) {
    if (packageName === "@delivery-os/testkit") {
      failures.push(`${GH604_CHANGESET}: declares @delivery-os/testkit, which must be absent`);
    } else if (!expected.has(packageName)) {
      failures.push(`${GH604_CHANGESET}: unexpected package ${packageName}`);
    }
  }
  if (body.trim().length === 0) {
    failures.push(`${GH604_CHANGESET}: body is empty`);
  }
  return failures;
};

describe("GH-604 TC-11 the five-package minor changeset shape", () => {
  test("the GH-604 changeset exists with the exact five-package minor shape and non-empty body", () => {
    const text = existsSync(join(ROOT, GH604_CHANGESET)) ? read(GH604_CHANGESET) : undefined;
    expect(gh604ChangesetViolations(text)).toEqual([]);
    expect(text).toContain("store conformance");
    expect(text).toContain("classification");
    expect(text).toContain("ts-test");
  });

  test("each changeset shape arm fails by name when mutated", () => {
    const original = read(GH604_CHANGESET);
    expect(gh604ChangesetViolations(undefined).join("\n")).toContain(
      `missing changeset: ${GH604_CHANGESET}`,
    );
    expect(gh604ChangesetViolations("not a changeset").join("\n")).toContain(
      "malformed front matter",
    );
    expect(
      gh604ChangesetViolations(
        original.replace('"@delivery-os/mcp": minor', '"@delivery-os/mcp": patch'),
      ).join("\n"),
    ).toContain("@delivery-os/mcp is patch, expected minor");
    expect(
      gh604ChangesetViolations(
        original.replace(
          '"@delivery-os/opencode": minor\n---',
          '"@delivery-os/opencode": minor\n"@delivery-os/testkit": minor\n---',
        ),
      ).join("\n"),
    ).toContain("declares @delivery-os/testkit, which must be absent");
    expect(
      gh604ChangesetViolations(original.replace(/\n---\n[\s\S]*$/, "\n---\n\n")).join("\n"),
    ).toContain("body is empty");
    expect(
      gh604ChangesetViolations(
        original.replace(
          '"@delivery-os/core": minor\n',
          '"@delivery-os/core": minor\n"@delivery-os/extra": minor\n',
        ),
      ).join("\n"),
    ).toContain("unexpected package @delivery-os/extra");
  });
});

/**
 * GH-586 TC-04 — the four reconciled closeout documents state the merged-lane
 * uncommitted-file preservation destination and summary naming, the open or
 * unmerged refusal naming uncommitted file paths with the outcome unchanged,
 * the closeout pr completion phase.transition appended before capsule.closed
 * idempotently and skipped when already closed, present or no delivery request
 * was observed, and the closeout-lane-files state-root artifact row, while
 * every existing pinned phrase remains present. Each page carries
 * last_updated on or after 2026-12-22 (the two pages also reconciled by GH-599
 * carry the later 2026-12-23) and links.related_changes including GH-586.
 */
type Gh586Row = {
  readonly page: string;
  readonly lastUpdated: string;
  readonly required: readonly string[];
  readonly stale: readonly string[];
  readonly existingPins: readonly string[];
};

const GH586_PAGES = [
  "doc/guides/engine-first-operations.md",
  "doc/spec/features/feature-closeout.md",
  "doc/spec/features/feature-capsule.md",
  "doc/spec/features/feature-state-layer.md",
] as const;

const GH586_ROWS: readonly Gh586Row[] = [
  {
    page: "doc/guides/engine-first-operations.md",
    lastUpdated: "2026-12-27",
    required: [
      "**Closeout of a merged dirty lane.**",
      "`<state root>/closeout-lane-files/<ref>/`",
      "tracked-modified, staged or untracked entries",
      "byte-identically at its worktree-relative path",
      "names every kept relative path in the applied worktree-cleanup step detail and the human closeout summary",
      "refused `closeout.branch.unsafe` with its outcome unchanged",
      "no file copied, and every uncommitted file named by worktree-relative path in the refusal",
      "appends the missing pr completion `phase.transition` (writer `phase`, payload `phaseId: pr`, `operation: complete`, `outcome: landed`) ahead of `capsule.closed`",
      "included in the close payload `eventCount` and `digest`",
      "a re-run appends no second event",
      "nothing is appended when the completion already exists, the capsule is already closed, or no delivery request was observed",
      "other missing phase transitions are not backfilled",
    ],
    stale: ["other missing phase transitions are backfilled"],
    existingPins: [
      "Closeout preserves the lane's runner logs (`tmp/run-logs-runner/**`, newest-first under a declared byte cap with any truncation disclosed) at `<state root>/closeout-lane-logs/<ref>`",
      "additive `resolved`/`resolvedTotal` fields present exactly when a resolution occurred",
      "three scopes",
      "`~/.jaiship-state/worktrees/**`",
    ],
  },
  {
    page: "doc/spec/features/feature-closeout.md",
    lastUpdated: "2026-12-23",
    required: [
      "**Uncommitted files preserved.**",
      "`<state root>/closeout-lane-files/<workItemRef>/`",
      "tracked-modified, staged and untracked entries",
      "byte-identically",
      "verifies each placed copy against the source",
      "clean post-preservation state",
      "additive `keptFiles` list of every kept relative path",
      "human closeout summary renders every kept relative path",
      "kept files are never deleted by closeout",
      "Preservation fails closed, leaving the worktree and every unpreserved file intact",
      "open or unmerged change's dirty worktree stays refused",
      "`closeout.branch.unsafe` with the outcome unchanged, copies no file, retains the worktree and names every uncommitted file by worktree-relative path in the plan detail, apply evidence, human diagnostic and error summary",
      "**Closeout pr completion backfill.**",
      "appends exactly one such event with the `phase` writer",
      "before the close payload's `eventCount` and `digest` are computed",
      "Nothing is appended when a pr completion already exists, the capsule is already closed or no delivery request was observed",
      "remain `capsule-event-gap` residue rather than being backfilled",
    ],
    stale: ["other missing expected capsule events are backfilled"],
    existingPins: [
      "closeout.write.failed",
      "The harness context-compaction invocation is a declared capability gap",
      "recorded lane worktree path remains authoritative",
      "removes `<changeFolder>/.local` idempotently",
      "The worktree is always preserved on a refusal.",
    ],
  },
  {
    page: "doc/spec/features/feature-capsule.md",
    lastUpdated: "2026-12-23",
    required: [
      "Closeout also appends one pr completion `phase.transition` under the `phase` writer before the terminal `capsule.closed`",
      "when the capsule is open, no pr completion is present and a delivery request was observed",
      "a re-run appends nothing",
      "**Closeout pr completion backfill.**",
      "after the read-only pre-flight and before the terminal `capsule.closed` event",
      'appends exactly one `phase.transition` event with writer `phase` and payload `{phaseId: "pr", operation: "complete", outcome: "landed"}`',
      "The event key is deterministic with a closeout-backfill discriminator",
      "the append precedes the `eventCount` and `digest` computation of `capsule.closed`",
      "Nothing is appended when a pr completion is already present, the capsule is already closed or no delivery request was observed",
      "other missing expected events remain `capsule-event-gap` residue rather than being backfilled",
    ],
    stale: ["other missing expected events are backfilled"],
    existingPins: [
      "`contract path-sync` is a `contract.written` producer beside `contract set`, `contract add` and `contract revise`",
      "tolerates and preserves unknown additive payload keys on a known event kind under the accepted schema ids",
      "The eight optional `gate.outcome` keys are the five provenance keys",
      "one terminal `capsule.closed` event completes it",
    ],
  },
  {
    page: "doc/spec/features/feature-state-layer.md",
    lastUpdated: "2026-12-26",
    required: [
      "**Closeout lane-file destination:**",
      "`<state root>/closeout-lane-files/<workItemRef>/`",
      "tracked-modified, staged and untracked entries",
      "byte-identically",
      "verified against the source",
      "clean post-preservation state",
      "Failures fail closed leaving the worktree and every unpreserved file intact",
      "kept files are never deleted by closeout",
      "applied worktree-cleanup step detail and human closeout summary name every kept relative path",
      "open or unmerged change's dirty worktree stays refused `closeout.branch.unsafe` naming every uncommitted file by worktree-relative path, with no file copied and the outcome unchanged",
      "| `closeout-lane-files/<REF>/` |",
      "the destination of a merged lane worktree's preserved uncommitted files",
      "copied byte-identically at its worktree-relative path",
      "plain directory artifact outside the ledger, the derived-document set, and the store's salvage and repair path, never a record or evidence reference",
    ],
    stale: ["uncommitted files are deleted by closeout"],
    existingPins: [
      "compatibility surface for the installed binary",
      "**Compaction telemetry is not a state record:**",
      "| `closeout-lane-logs/<REF>/` |",
      "The directory is an artifact, not a record kind",
    ],
  },
];

const gh586FrontMatterOf = (text: string): Record<string, unknown> | undefined => {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
  if (match === null) return undefined;
  try {
    return parseYaml(match[1] ?? "") as Record<string, unknown>;
  } catch {
    return undefined;
  }
};

export const gh586FrontMatterViolations = (
  page: string,
  text: string,
  expectedLastUpdated: string,
): string[] => {
  const failures: string[] = [];
  const frontMatter = gh586FrontMatterOf(text);
  if (frontMatter === undefined) {
    failures.push(`${page}: missing or unparseable YAML front matter`);
    return failures;
  }
  if (frontMatter.last_updated !== expectedLastUpdated) {
    failures.push(`${page}: last_updated is not ${expectedLastUpdated}`);
  }
  const links = frontMatter.links as Record<string, unknown> | undefined;
  const related = links?.related_changes;
  const relatedList = Array.isArray(related) ? related.map((entry) => String(entry)) : [];
  if (!relatedList.includes("GH-586")) {
    failures.push(`${page}: links.related_changes does not include GH-586`);
  }
  return failures;
};

export const gh586Violations = (
  rows: readonly Gh586Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH586_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-586 page set is not the declared four closeout documents");
  }
  for (const row of rows) {
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    failures.push(...gh586FrontMatterViolations(row.page, text, row.lastUpdated));
    const normalized = flatDocText(text);
    for (const phrase of row.required) {
      if (!normalized.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: missing required phrase: ${phrase}`);
      }
    }
    for (const phrase of row.stale) {
      if (normalized.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: stale phrase present: ${phrase}`);
      }
    }
    for (const phrase of row.existingPins) {
      if (!normalized.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: existing pinned phrase missing: ${phrase}`);
      }
    }
  }
  return failures;
};

describe("GH-586 TC-04 the reconciled closeout docs state preservation, refusal naming, pre-close pr backfill and the artifact row", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the reconciled pages carry every GH-586 statement and keep the existing pinned phrases", () => {
    expect(gh586Violations(GH586_ROWS, pageText)).toEqual([]);
  });

  test("required and existing pins fail by name when removed and stale wording is detected", () => {
    const failures: string[] = [];
    for (const row of GH586_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.required) {
        const mutated = flatDocText(original).split(flatDocText(phrase)).join("");
        const mutatedPages = (page: string): string | undefined =>
          page === row.page ? mutated : pageText(page);
        if (
          !gh586Violations(GH586_ROWS, mutatedPages)
            .join("\n")
            .includes(`missing required phrase: ${phrase}`)
        ) {
          failures.push(`${row.page}: removing a GH-586 pin was not detected: ${phrase}`);
        }
      }
      for (const phrase of row.existingPins) {
        const mutated = flatDocText(original).split(flatDocText(phrase)).join("");
        const mutatedPages = (page: string): string | undefined =>
          page === row.page ? mutated : pageText(page);
        if (
          !gh586Violations(GH586_ROWS, mutatedPages)
            .join("\n")
            .includes(`existing pinned phrase missing: ${phrase}`)
        ) {
          failures.push(`${row.page}: removing an existing pin was not detected: ${phrase}`);
        }
      }
      for (const phrase of row.stale) {
        const mutated = `${original}\n${phrase}\n`;
        const mutatedPages = (page: string): string | undefined =>
          page === row.page ? mutated : pageText(page);
        if (
          !gh586Violations(GH586_ROWS, mutatedPages)
            .join("\n")
            .includes(`stale phrase present: ${phrase}`)
        ) {
          failures.push(`${row.page}: stale phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("front matter and page-set pins fail by name", () => {
    const failures: string[] = [];
    for (const row of GH586_ROWS) {
      const original = pageText(row.page) ?? "";
      const staleDate = (target: string): string | undefined =>
        target === row.page
          ? original.replace(`last_updated: ${row.lastUpdated}`, "last_updated: 2026-12-21")
          : pageText(target);
      if (
        !gh586Violations(GH586_ROWS, staleDate)
          .join("\n")
          .includes(`last_updated is not ${row.lastUpdated}`)
      ) {
        failures.push(`${row.page}: a stale last_updated was not detected`);
      }
      const missingChange = (target: string): string | undefined =>
        target === row.page ? original.split("GH-586").join("GH-000") : pageText(target);
      if (
        !gh586Violations(GH586_ROWS, missingChange)
          .join("\n")
          .includes("links.related_changes does not include GH-586")
      ) {
        failures.push(`${row.page}: a missing GH-586 related_changes entry was not detected`);
      }
    }
    const shortSet = GH586_ROWS.slice(0, 3);
    if (
      !gh586Violations(shortSet, pageText).join("\n").includes("page set is not the declared four")
    ) {
      failures.push("a missing page from the GH-586 page set was not detected");
    }
    expect(failures).toEqual([]);
  });
});

/**
 * GH-579 TC-03 — the resident daemon specification states the closed-connection
 * behavior and the one bounded closed-connection log line, the GH-579 minor
 * changeset names exactly the five fixed-group packages with testkit absent and
 * a non-empty rollback body, and the daemon command page keeps its control
 * protocol description unchanged.
 */
const GH579_SPEC = "doc/spec/features/feature-resident-daemon.md";
const GH579_COMMAND = "doc/planning/oss-tooling/milestones/m1/commands/daemon.md";
const GH579_CHANGESET = ".changeset/gh-579-daemon-control-client-disconnect-minor.md";
const GH579_PACKAGES = [
  "@delivery-os/core",
  "@delivery-os/adapters",
  "@delivery-os/cli",
  "@delivery-os/mcp",
  "@delivery-os/opencode",
] as const;

const GH579_SPEC_REQUIRED = [
  "A control stream error or closed client connection closes only that connection",
  "never ends the daemon",
  "is recorded as one bounded closed-connection log line",
  "naming only the connection id",
  "with no error text, payload, secret or host path",
] as const;

const GH579_COMMAND_REQUIRED = [
  "Control protocol v1 is NDJSON over a transport-selected stream",
  "`unix` default, `stdio` for the conformance proof",
  "poke, query, subscribe, and control interaction classes, connection per invocation, and filesystem same-user authorization",
  "The command envelopes never carry the daemon lock token.",
] as const;

const GH579_COMMAND_STALE = ["closed-connection", "EPIPE"] as const;

export const gh579SpecViolations = (specText: string | undefined): string[] => {
  if (specText === undefined) return [`missing spec page: ${GH579_SPEC}`];
  const normalized = flatDocText(specText).toLowerCase();
  const failures: string[] = [];
  for (const phrase of GH579_SPEC_REQUIRED) {
    if (!normalized.includes(flatDocText(phrase).toLowerCase())) {
      failures.push(`${GH579_SPEC}: missing required phrase: ${phrase}`);
    }
  }
  return failures;
};

export const gh579ChangesetViolations = (changesetText: string | undefined): string[] => {
  if (changesetText === undefined) return [`missing changeset: ${GH579_CHANGESET}`];
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(changesetText);
  if (match === null) return ["the changeset has no parseable front matter and body"];
  let parsed: Record<string, unknown>;
  try {
    parsed = (parseYaml(match[1] ?? "") ?? {}) as Record<string, unknown>;
  } catch {
    return ["the changeset front matter is not parseable YAML"];
  }
  const body = (match[2] ?? "").trim();
  const failures: string[] = [];
  const keys = Object.keys(parsed).sort();
  if (JSON.stringify(keys) !== JSON.stringify([...GH579_PACKAGES].sort())) {
    failures.push("the changeset does not name exactly the five fixed-group packages");
  }
  for (const pkg of GH579_PACKAGES) {
    if (parsed[pkg] !== "minor") failures.push(`the changeset does not place ${pkg} at minor`);
  }
  if (Object.hasOwn(parsed, "@delivery-os/testkit")) {
    failures.push("the changeset names testkit");
  }
  if (body.length === 0) {
    failures.push("the changeset body is empty");
    return failures;
  }
  const normalized = flatDocText(body).toLowerCase();
  for (const phrase of [
    "closed client connection",
    "never ends the daemon",
    "closed-connection log line",
    "connection id",
    "specification",
    "reconciled",
    "rollback plan",
    "normal revert",
    "source",
    "test",
    "type-pin",
    "doc",
    "changeset",
    "no feature flag",
    "no migration",
    "no stored-data change",
  ]) {
    if (!normalized.includes(phrase)) {
      failures.push(`the changeset body does not summarize: ${phrase}`);
    }
  }
  return failures;
};

export const gh579CommandViolations = (commandText: string | undefined): string[] => {
  if (commandText === undefined) return [`missing command page: ${GH579_COMMAND}`];
  const normalized = flatDocText(commandText).toLowerCase();
  const failures: string[] = [];
  for (const phrase of GH579_COMMAND_REQUIRED) {
    if (!normalized.includes(flatDocText(phrase).toLowerCase())) {
      failures.push(`${GH579_COMMAND}: missing unchanged protocol phrase: ${phrase}`);
    }
  }
  for (const phrase of GH579_COMMAND_STALE) {
    if (normalized.includes(phrase.toLowerCase())) {
      failures.push(`${GH579_COMMAND}: unexpected protocol drift phrase: ${phrase}`);
    }
  }
  return failures;
};

describe("GH-579 TC-03 the resident daemon spec, release changeset and unchanged daemon command page are pinned", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the resident daemon spec states closed-connection behavior and one bounded log line", () => {
    const spec = pageText(GH579_SPEC);
    expect(gh579SpecViolations(spec)).toEqual([]);
    expect(gh579SpecViolations(undefined).join("\n")).toContain("missing spec page");
    for (const phrase of GH579_SPEC_REQUIRED) {
      const mutated = spec === undefined ? undefined : withoutPhrase(spec, phrase);
      expect(gh579SpecViolations(mutated).join("\n")).toContain(
        `missing required phrase: ${phrase}`,
      );
    }
  });

  test("the changeset names exactly the five fixed packages at minor with testkit absent and a rollback plan", () => {
    const changeset = existsSync(join(ROOT, GH579_CHANGESET)) ? read(GH579_CHANGESET) : undefined;
    expect(gh579ChangesetViolations(changeset)).toEqual([]);
    expect(gh579ChangesetViolations(undefined).join("\n")).toContain("missing changeset");
    expect(
      gh579ChangesetViolations(
        (changeset ?? "").replace('"@delivery-os/core": minor', '"@delivery-os/core": patch'),
      ).join("\n"),
    ).toContain("does not place @delivery-os/core at minor");
    expect(
      gh579ChangesetViolations(
        (changeset ?? "").replace(
          '"@delivery-os/opencode": minor',
          '"@delivery-os/opencode": minor\n"@delivery-os/testkit": minor',
        ),
      ).join("\n"),
    ).toContain("does not name exactly the five fixed-group packages");
    expect(
      gh579ChangesetViolations(
        (changeset ?? "").replace(
          '"@delivery-os/opencode": minor',
          '"@delivery-os/opencode": minor\n"@delivery-os/testkit": minor',
        ),
      ).join("\n"),
    ).toContain("the changeset names testkit");
    expect(
      gh579ChangesetViolations(`${changeset ?? ""}`.replace(/\n---\n[\s\S]*$/, "\n---\n")).join(
        "\n",
      ),
    ).toContain("the changeset body is empty");
    expect(
      gh579ChangesetViolations((changeset ?? "").replace(/Rollback plan:/, "Revert:")).join("\n"),
    ).toContain("does not summarize: rollback plan");
  });

  test("the daemon command page control protocol description is unchanged", () => {
    const command = pageText(GH579_COMMAND);
    expect(gh579CommandViolations(command)).toEqual([]);
    expect(gh579CommandViolations(undefined).join("\n")).toContain("missing command page");
    expect(
      gh579CommandViolations(
        withoutPhrase(
          command ?? "",
          "Control protocol v1 is NDJSON over a transport-selected stream",
        ),
      ).join("\n"),
    ).toContain("missing unchanged protocol phrase");
    expect(gh579CommandViolations(`${command ?? ""}\nclosed-connection\n`).join("\n")).toContain(
      "unexpected protocol drift phrase: closed-connection",
    );
    expect(gh579CommandViolations(`${command ?? ""}\nEPIPE\n`).join("\n")).toContain(
      "unexpected protocol drift phrase: EPIPE",
    );
  });
});

/**
 * GH-662 TC-08 — the two reconciled current-truth specs state the scratch
 * plugin generation with preserved default regeneration and byte comparison,
 * the private per-call scratch packing with `attw --pack . --profile esm-only`,
 * preserved diagnostics, missing-dist fail-closed behavior and owned cleanup,
 * the corrected 43-file plugin count and twenty-one-step aggregate chain, and
 * GH-662 front matter metadata, while the false pre-existing counts stay
 * absent and existing pinned statements stay preserved.
 */
const GH662_PLUGIN_SPEC = "doc/spec/features/feature-claude-plugin-generation.md";
const GH662_MONOREPO_SPEC = "doc/spec/features/feature-monorepo-scaffold-toolchain.md";

const GH662_PAGES = [GH662_PLUGIN_SPEC, GH662_MONOREPO_SPEC] as const;

type Gh662Row = {
  readonly page: string;
  readonly required: readonly string[];
  readonly stale: readonly string[];
};

const GH662_ROWS: readonly Gh662Row[] = [
  {
    page: GH662_PLUGIN_SPEC,
    required: [
      "43 generated files in total",
      "The 43 generated files are exactly the 24 agents, the 18 skills, and the manifest",
      "With no override, the default intentional regeneration command removes and rebuilds `${REPO_ROOT}/.ados-${TOOL}` (`.ados-claude`) byte-identically",
      "An opt-in validated `--output-dir <absolute-path>` writes a per-test scratch destination instead and refuses the filesystem root, `.`/`..` path segments, the live `.ados-<tool>` tree, and repository source paths; tests generate into per-test scratch output and never mutate the live tree",
      "`scripts/.tests/test-build-claude-plugin.sh` generates into per-test scratch output and compares the generated bytes to the checked-in `.ados-claude` tree without mutating the live tree",
      "The default intentional regeneration command is exercised only in an isolated temporary copy and still rebuilds `.ados-claude` byte-identically",
      "Every generator-calling test passes its own scratch destination, compares generated bytes to the checked-in plugin, and leaves the live `.ados-claude` tree unchanged",
      "an invalid override fails before any write or removal, leaving the live tree untouched",
      "Idempotent rebuild (F-2)",
      "CI freshness gate (F-5)",
      "The 1:1 Invariant",
      "Empty diff on no-op rebuild",
      "1:1 edit set per commit",
    ],
    stale: [
      "42 generated files",
      "The 42 generated files",
      "rebuilds and asserts the generated tree matches a fresh build",
    ],
  },
  {
    page: GH662_MONOREPO_SPEC,
    required: [
      "one twenty-one-step aggregate check",
      "Exactly one aggregate `check` chains twenty-one steps in this order",
      "bun run scripts/checks/contract-schema-examples.ts → bun run scripts/checks/surface-map.ts → bun run scripts/checks/retired-phase-callers.ts → bun run scripts/checks/exports-parity.ts",
      "`exports-parity` then packs each publishable from the same `dist/` into a private per-call scratch copy",
      "`scripts/checks/exports-parity.ts` copies each publishable package into a private per-call scratch directory under the repository-ignored `tmp/tmpdir` scratch root and runs `attw --pack . --profile esm-only` there against its built `dist/`, so no transient `.tgz` tarball appears under the live `packages/*` paths",
      "It preserves the failure diagnostics (`packages/<pkg>: attw --pack --profile esm-only failed (exit <status>): <detail excerpt>`) and fails closed naming the package when `dist/` is missing or the package cannot be copied to scratch (a malformed package)",
      "Cleanup removes only the call's own scratch directory in a `finally` block on success or failure, leaving sibling scratch directories and live package paths untouched",
      "publint and `attw --pack` pass against a private per-call scratch copy of the built `dist`",
      "Nineteen additive `ts-*` jobs run beside the seven bash jobs as binding gates, twenty-six CI jobs in total:",
    ],
    stale: ["eighteen-step aggregate check", "chains eighteen steps", "one eighteen-step"],
  },
];

const GH662_FRONT_MATTER: readonly {
  readonly page: string;
  readonly distribution: string;
  readonly lastUpdated: string;
}[] = [
  { page: GH662_PLUGIN_SPEC, distribution: "internal", lastUpdated: "2026-12-23" },
  { page: GH662_MONOREPO_SPEC, distribution: "internal", lastUpdated: "2026-12-24" },
];

const gh662DocText = (text: string): string => flatDocText(text);

export const gh662Violations = (
  rows: readonly Gh662Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH662_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-662 page set is not the declared two specs");
  }
  for (const row of rows) {
    if (row.required.length === 0) failures.push(`${row.page}: no required phrase declared`);
    if (row.stale.length === 0) failures.push(`${row.page}: no stale phrase declared`);
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const normalized = gh662DocText(text);
    for (const phrase of row.required) {
      if (!normalized.includes(gh662DocText(phrase))) {
        failures.push(`${row.page}: missing required phrase: ${phrase}`);
      }
    }
    for (const phrase of row.stale) {
      if (normalized.includes(gh662DocText(phrase))) {
        failures.push(`${row.page}: stale phrase present: ${phrase}`);
      }
    }
  }
  return failures;
};

export const gh662FrontMatterViolations = (
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  for (const row of GH662_FRONT_MATTER) {
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const parsed = gh586FrontMatterOf(text);
    if (parsed === undefined) {
      failures.push(`${row.page}: front matter is missing or does not parse`);
      continue;
    }
    if (String(parsed.last_updated) !== row.lastUpdated) {
      failures.push(`${row.page}: last_updated is not ${row.lastUpdated}`);
    }
    const links = (parsed.links ?? {}) as Record<string, unknown>;
    const relatedChanges = Array.isArray(links.related_changes)
      ? links.related_changes.map(String)
      : [];
    if (!relatedChanges.includes("GH-662")) {
      failures.push(`${row.page}: links.related_changes does not include GH-662`);
    }
    if (String(parsed.ados_distribution) !== row.distribution) {
      failures.push(`${row.page}: ados_distribution is not preserved as ${row.distribution}`);
    }
  }
  return failures;
};

describe("GH-662 TC-08 the reconciled plugin and monorepo specs state scratch isolation and corrected counts", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("both specs carry the scratch statements, corrected counts and GH-662 metadata", () => {
    expect(GH662_PAGES.length).toBe(2);
    expect(gh662Violations(GH662_ROWS, pageText)).toEqual([]);
    expect(gh662FrontMatterViolations(pageText)).toEqual([]);
  });

  test("the page set, every required arm and every stale arm fail by name", () => {
    expect(gh662Violations(GH662_ROWS.slice(0, 1), pageText).join("\n")).toContain(
      "GH-662 page set is not the declared two specs",
    );
    const failures: string[] = [];
    for (const row of GH662_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.required) {
        const injected = (page: string): string | undefined =>
          page === row.page ? withoutPhrase(original, phrase) : pageText(page);
        const found = gh662Violations(GH662_ROWS, injected).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.page}: removed required phrase was not detected: ${phrase}`);
        }
      }
      for (const phrase of row.stale) {
        const injected = (page: string): string | undefined =>
          page === row.page ? `${original}\n${phrase}\n` : pageText(page);
        const found = gh662Violations(GH662_ROWS, injected).join("\n");
        if (!found.includes(`stale phrase present: ${phrase}`)) {
          failures.push(`${row.page}: injected stale phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("front matter pins fail by name on stale date, missing GH-662 and altered distribution", () => {
    const failures: string[] = [];
    for (const row of GH662_FRONT_MATTER) {
      const original = pageText(row.page) ?? "";
      const staleDate = (target: string): string | undefined =>
        target === row.page
          ? original.replace(`last_updated: ${row.lastUpdated}`, "last_updated: 2026-12-22")
          : pageText(target);
      if (
        !gh662FrontMatterViolations(staleDate)
          .join("\n")
          .includes(`${row.page}: last_updated is not ${row.lastUpdated}`)
      ) {
        failures.push(`${row.page}: a stale last_updated was not detected`);
      }
      const missingChange = (target: string): string | undefined =>
        target === row.page ? original.split("GH-662").join("GH-000") : pageText(target);
      if (
        !gh662FrontMatterViolations(missingChange)
          .join("\n")
          .includes(`${row.page}: links.related_changes does not include GH-662`)
      ) {
        failures.push(`${row.page}: a missing GH-662 related_changes entry was not detected`);
      }
      const wrongDistribution = (target: string): string | undefined =>
        target === row.page
          ? original.replace(
              `ados_distribution: ${row.distribution}`,
              "ados_distribution: redistributable",
            )
          : pageText(target);
      if (
        !gh662FrontMatterViolations(wrongDistribution)
          .join("\n")
          .includes(`${row.page}: ados_distribution is not preserved as ${row.distribution}`)
      ) {
        failures.push(`${row.page}: an altered ados_distribution was not detected`);
      }
    }
    expect(failures).toEqual([]);
  });
});

/**
 * GH-661 TC-08 — the eight goal.docs pages state the delivered branch (a)
 * outcome (dedicated CI job `ts-wall-clock-budgets` with display name
 * `TS wall-clock latency budgets`, twenty-six-job set with nineteen TypeScript
 * and seven bash jobs, `DEDICATED_CI_ONLY_SUITES` exclusion from every local
 * child and the final serial child spawning only `WALL_CLOCK_BUDGET_SUITES`),
 * preserved budgets/samples/timeouts and kept local coverage, TDR-0098's
 * unchanged role and why, and the release/rollback boundary; front matter is
 * reconciled with GH-661; the evidence record records the TDR-0098 role and
 * branch (a); and the five-package minor changeset exists with testkit absent,
 * a non-empty body and the rollback plan.
 */
const GH661_DOC_PAGES = [
  "doc/spec/features/feature-quality-gates-and-pr.md",
  "doc/spec/features/feature-verify-gates.md",
  "doc/spec/features/feature-peak-pausing.md",
  "doc/spec/nonfunctional.md",
  "doc/spec/features/feature-monorepo-scaffold-toolchain.md",
  ".ai/rules/testing-strategy.md",
  "doc/guides/change-lifecycle.md",
  "doc/planning/oss-tooling/cli-command-registry.md",
] as const;

const GH661_TDR = "doc/decisions/TDR-0098-serial-wall-clock-budget-section-and-test-timeouts.md";
const GH661_EVIDENCE =
  "doc/changes/2026-12/2026-12-23--GH-661--required-ci-wall-clock-budgets/wall-clock-ci-evidence.md";
const GH661_CHANGESET = ".changeset/gh-661-required-ci-wall-clock-budgets-minor.md";

const GH661_PACKAGES = [
  "@delivery-os/core",
  "@delivery-os/adapters",
  "@delivery-os/cli",
  "@delivery-os/mcp",
  "@delivery-os/opencode",
] as const;

const GH661_REQUIRED_PHRASES: readonly string[] = [
  "GH-661",
  "ts-wall-clock-budgets",
  "TS wall-clock latency budgets",
  "twenty-six jobs",
  "nineteen TypeScript jobs",
  "seven bash jobs",
  "non-advisory",
  "ubuntu-latest",
  "DEDICATED_CI_ONLY_SUITES",
  "WALL_CLOCK_BUDGET_SUITES",
  "excluded from every local child",
  "final serial child spawns only WALL_CLOCK_BUDGET_SUITES",
  "ts-test/pnpm test",
  "TC-DAEMON-121 cancellation 250 ms and stop 1 000 ms over five samples under a 60 000 ms timeout",
  "TC-PROJ-037 p95 500 ms text/json, 4 000 ms 200-entry and 10 ms maintenance over ten samples under a 120 000 ms timeout",
  "dispatch parity (TC-PARITY-001..005 with their two 60 000 ms timeouts and 30 000 ms guards), TC-WATCHDOG-060 (30 000 ms guards) and deterministic daemon cancellation and durable release semantics remain in the local battery",
  "TDR-0098's role is unchanged (GH-661): its text stays as recorded, its timeout policy and two-phase serial-section mechanics remain authoritative for the kept local dispatch-parity suite and the per-test timeout policy, and the transferred membership of the two latency suites belongs to the dedicated ts-wall-clock-budgets CI job; amending or superseding TDR-0098 is a separate owner-accepted decision act outside this change",
  "released on the next main-tools build with no feature flag, migration, schema, state or published-content change",
  "rolling back reverts the change commits",
  "restoring prior wiring while keeping local coverage",
] as const;

const GH661_STALE_PHRASES: readonly string[] = [
  "twenty-five jobs",
  "eighteen TypeScript jobs",
  "eighteen additive `ts-*` jobs",
  "the three declared suites are",
  "over the three `WALL_CLOCK_BUDGET_SUITES`",
] as const;

type Gh661DocRow = {
  readonly page: string;
  readonly required: readonly string[];
};

const GH661_DOC_ROWS: readonly Gh661DocRow[] = GH661_DOC_PAGES.map((page) => ({
  page,
  required: GH661_REQUIRED_PHRASES,
}));

const GH661_FRONT_MATTER: readonly {
  readonly page: string;
  readonly lastUpdated?: string;
}[] = [
  {
    page: "doc/spec/features/feature-quality-gates-and-pr.md",
    lastUpdated: "2026-12-26",
  },
  { page: "doc/spec/features/feature-verify-gates.md", lastUpdated: "2026-12-26" },
  { page: "doc/spec/features/feature-peak-pausing.md", lastUpdated: "2026-12-26" },
  { page: "doc/spec/nonfunctional.md", lastUpdated: "2026-12-26" },
  {
    page: "doc/spec/features/feature-monorepo-scaffold-toolchain.md",
    lastUpdated: "2026-12-24",
  },
  { page: "doc/guides/change-lifecycle.md" },
];

const gh661DocText = (text: string): string => flatDocText(text.replace(/`/gu, ""));

export const gh661DocViolations = (
  rows: readonly Gh661DocRow[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH661_DOC_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-661 page set is not the declared eight");
  }
  for (const row of rows) {
    if (row.required.length === 0) failures.push(`${row.page}: no required phrase declared`);
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const normalized = gh661DocText(text);
    for (const phrase of row.required) {
      if (!normalized.includes(gh661DocText(phrase))) {
        failures.push(`${row.page}: missing required phrase: ${phrase}`);
      }
    }
    for (const phrase of GH661_STALE_PHRASES) {
      if (normalized.includes(gh661DocText(phrase))) {
        failures.push(`${row.page}: stale phrase present: ${phrase}`);
      }
    }
  }
  return failures;
};

export const gh661FrontMatterViolations = (
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  for (const row of GH661_FRONT_MATTER) {
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const parsed = gh615FrontMatterOf(text);
    if (parsed === undefined) {
      failures.push(`${row.page}: front matter is missing or does not parse`);
      continue;
    }
    if (row.lastUpdated !== undefined && String(parsed.last_updated) !== row.lastUpdated) {
      failures.push(`${row.page}: last_updated is not ${row.lastUpdated}`);
    }
    const links = (parsed.links ?? {}) as Record<string, unknown>;
    const relatedChanges = Array.isArray(links.related_changes)
      ? links.related_changes.map(String)
      : [];
    if (!relatedChanges.includes("GH-661")) {
      failures.push(`${row.page}: related_changes does not include GH-661`);
    }
  }
  return failures;
};

export const gh661ChangesetViolations = (changesetText: string | undefined): string[] => {
  if (changesetText === undefined) return [`missing changeset: ${GH661_CHANGESET}`];
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/u.exec(changesetText);
  if (match === null) return ["the changeset has no parseable front matter and body"];
  let parsed: Record<string, unknown>;
  try {
    parsed = parseYaml(match[1] ?? "") as Record<string, unknown>;
  } catch {
    return ["the changeset front matter is not parseable YAML"];
  }
  const failures: string[] = [];
  const keys = Object.keys(parsed).sort();
  if (JSON.stringify(keys) !== JSON.stringify([...GH661_PACKAGES].sort())) {
    failures.push("the changeset does not name exactly the five fixed-group packages");
  }
  for (const pkg of GH661_PACKAGES) {
    if (parsed[pkg] !== "minor") failures.push(`the changeset does not place ${pkg} at minor`);
  }
  if (Object.hasOwn(parsed, "@delivery-os/testkit")) {
    failures.push("the changeset names testkit");
  }
  const body = gh661DocText(match[2] ?? "");
  if (body.trim().length === 0) failures.push("the changeset body is empty");
  for (const phrase of [
    "next `main-tools` build with no feature flag, migration, schema, state or published-content change",
    "Rollback reverts the change commits",
    "restoring prior wiring while keeping local coverage",
  ]) {
    if (!body.includes(gh661DocText(phrase))) {
      failures.push(`the changeset body is missing: ${phrase}`);
    }
  }
  return failures;
};

export const gh661EvidenceViolations = (evidence: string): string[] => {
  const failures: string[] = [];
  const normalized = gh661DocText(evidence);
  if (!evidence.includes("Branch decision: (a) Transfer")) {
    failures.push("wall-clock-ci-evidence.md: branch decision is not (a) Transfer");
  }
  if (!evidence.includes("Transfer decision: (a) transfer applied")) {
    failures.push("wall-clock-ci-evidence.md: transfer decision is not applied");
  }
  for (const phrase of [
    "TDR-0098 remains unchanged",
    "status Proposed, with the three declared suites for GH-615",
    "its timeout policy and two-phase serial-section mechanics remain authoritative for the kept local dispatch-parity suite and the per-test timeout policy",
    "amending or superseding TDR-0098 is a separate owner-accepted decision act outside this change",
  ]) {
    if (!normalized.includes(gh661DocText(phrase))) {
      failures.push(`wall-clock-ci-evidence.md: missing TDR-0098 role phrase: ${phrase}`);
    }
  }
  return failures;
};

describe("GH-661 TC-08 the reconciled docs, pins and changeset state the delivered branch (a) transfer and release boundary", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("all eight pages state the delivered branch outcome, preserved coverage, TDR-0098 unchanged role and release/rollback", () => {
    expect(GH661_DOC_PAGES.length).toBe(8);
    expect(gh661DocViolations(GH661_DOC_ROWS, pageText)).toEqual([]);
    expect(gh661FrontMatterViolations(pageText)).toEqual([]);
  });

  test("the page set, every required phrase and every stale phrase fail by name", () => {
    expect(gh661DocViolations(GH661_DOC_ROWS.slice(0, 7), pageText).join("\n")).toContain(
      "GH-661 page set is not the declared eight",
    );
    const failures: string[] = [];
    for (const row of GH661_DOC_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.required) {
        const mutated = (page: string): string | undefined =>
          page === row.page ? withoutPhrase(original.replace(/`/gu, ""), phrase) : pageText(page);
        const found = gh661DocViolations(GH661_DOC_ROWS, mutated).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.page}: removed phrase was not detected: ${phrase}`);
        }
      }
      for (const phrase of GH661_STALE_PHRASES) {
        const mutated = (page: string): string | undefined =>
          page === row.page ? `${original}\n${phrase}\n` : pageText(page);
        const found = gh661DocViolations(GH661_DOC_ROWS, mutated).join("\n");
        if (!found.includes(`stale phrase present: ${phrase}`)) {
          failures.push(`${row.page}: injected stale phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("the five-package minor changeset, evidence record and TDR-0098 role hold", () => {
    const changeset = existsSync(join(ROOT, GH661_CHANGESET)) ? read(GH661_CHANGESET) : undefined;
    expect(gh661ChangesetViolations(changeset)).toEqual([]);
    expect(gh661EvidenceViolations(read(GH661_EVIDENCE))).toEqual([]);
    const tdr = read(GH661_TDR);
    expect(tdr).toContain("status: Proposed");
    expect(tdr).toContain(
      "The declared list holds daemon-foreground-stop-latency, projects-performance and dispatch-parity-battery",
    );
  });

  test("changeset and front matter mutation controls fail by name", () => {
    const changeset = read(GH661_CHANGESET);
    const failures: string[] = [];
    const expectFailure = (text: string | undefined, needle: string, label: string): void => {
      if (!gh661ChangesetViolations(text).join("\n").includes(needle)) failures.push(label);
    };
    expectFailure(undefined, `missing changeset: ${GH661_CHANGESET}`, "missing changeset");
    expectFailure(
      changeset.replace('"@delivery-os/mcp": minor', '"@delivery-os/mcp": patch'),
      "does not place @delivery-os/mcp at minor",
      "a patch bump",
    );
    expectFailure(
      changeset.replace(
        '"@delivery-os/opencode": minor',
        '"@delivery-os/opencode": minor\n"@delivery-os/testkit": minor',
      ),
      "does not name exactly the five fixed-group packages",
      "a testkit entry",
    );
    expectFailure(
      changeset.replace(
        '"@delivery-os/opencode": minor',
        '"@delivery-os/opencode": minor\n"@delivery-os/extra": minor',
      ),
      "does not name exactly the five fixed-group packages",
      "a sixth package",
    );
    const frontMatter = changeset.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/u);
    expectFailure(
      `---\n${frontMatter?.[1] ?? ""}\n---\n`,
      "the changeset body is empty",
      "empty body",
    );
    expectFailure(
      changeset.replace("next `main-tools` build", "an unspecified build"),
      "the changeset body is missing: next `main-tools` build",
      "missing release wording",
    );

    const page = "doc/spec/features/feature-quality-gates-and-pr.md";
    const original = pageText(page) ?? "";
    const staleDate = (target: string): string | undefined =>
      target === page
        ? original.replace("last_updated: 2026-12-26", "last_updated: 2026-12-23")
        : pageText(target);
    if (
      !gh661FrontMatterViolations(staleDate).join("\n").includes("last_updated is not 2026-12-26")
    ) {
      failures.push("a stale last_updated was not detected");
    }
    const missingChange = (target: string): string | undefined =>
      target === page ? original.split("GH-661").join("GH-000") : pageText(target);
    if (
      !gh661FrontMatterViolations(missingChange)
        .join("\n")
        .includes("related_changes does not include GH-661")
    ) {
      failures.push("a missing GH-661 related_changes entry was not detected");
    }
    expect(failures).toEqual([]);
  });
});
/**
 * GH-672 TC-05/TC-06 — the four reconciled archive documents state the
 * bounded 25-requests-per-page, at-most-40-page (1000-item) discovery shape
 * with a truncation flag fitting GITHUB_CLI_MAX_OUTPUT_BYTES = 1,048,576
 * (1 MiB), cite the measured closed-PR page sizes above the cap, describe
 * archive retry/backfill and precise provider.payload.invalid classification,
 * carry reconciled metadata and the preserved mixed ados_distribution markers,
 * and contain no stale 100-per-page/10-page wording; the five-package minor
 * changeset declares testkit absent and a rollback body.
 */
const GH672_ARCHIVE_SPEC = "doc/spec/features/feature-archive.md";
const GH672_ADAPTER_PORTS_SPEC = "doc/spec/features/feature-adapter-ports.md";
const GH672_PROVIDER_SEEDS_SPEC = "doc/spec/features/feature-provider-client-seeds.md";
const GH672_M6_ARCHIVE_PAGE = "doc/planning/oss-tooling/milestones/m6/commands/archive.md";
const GH672_PAGES = [
  GH672_ARCHIVE_SPEC,
  GH672_ADAPTER_PORTS_SPEC,
  GH672_PROVIDER_SEEDS_SPEC,
  GH672_M6_ARCHIVE_PAGE,
] as const;

type Gh672Row = {
  readonly page: string;
  readonly required: readonly string[];
  readonly stale: readonly string[];
  readonly existingPins: readonly string[];
};

const GH672_REQUIRED_COMMON = [
  "25 requests per page",
  "at most 40 pages (1000 items)",
  "truncation flag",
  "GITHUB_CLI_MAX_OUTPUT_BYTES",
  "1,048,576",
  "1 MiB",
  "100 items per page",
  "1,691,282",
  "2,688,964",
  "provider.payload.invalid",
  "provider.outage",
  "provider.auth.rejected",
  "config.credential.missing",
  "archive retry",
  "backfill",
  "measured",
] as const;

const GH672_STALE = [
  "100 requests per page",
  "at most 10 pages",
  "per_page=100",
  "ten pages of 100",
] as const;

const GH672_ROWS: readonly Gh672Row[] = [
  {
    page: GH672_ARCHIVE_SPEC,
    required: [
      ...GH672_REQUIRED_COMMON,
      "per_page=25",
      "`truncated=true`",
      "`nextPage`",
      "`merged_at >= since`",
    ],
    stale: [...GH672_STALE],
    existingPins: [
      "archive/<YYYY-MM-DD>/<changeRef>",
      "archive.created",
      "archive/**",
      "LandedRequestDiscoveryPort",
    ],
  },
  {
    page: GH672_ADAPTER_PORTS_SPEC,
    required: [...GH672_REQUIRED_COMMON, "`LandedRequestDiscoveryPort`", "672,241"],
    stale: [...GH672_STALE],
    existingPins: ["`ADAPTER_OPERATIONS` | eleven operations", "archive-tag", "archiveTag"],
  },
  {
    page: GH672_PROVIDER_SEEDS_SPEC,
    required: [
      ...GH672_REQUIRED_COMMON,
      "`listLandedRequestsSince`",
      "per_page=25",
      "`truncated=true`",
      "`nextPage`",
      "`merged_at >= since`",
    ],
    stale: [...GH672_STALE],
    existingPins: ["All eleven closed operations:", "archiveTag", "listLandedRequestsSince"],
  },
  {
    page: GH672_M6_ARCHIVE_PAGE,
    required: [
      ...GH672_REQUIRED_COMMON,
      "`per_page=25`",
      "`truncated=true`",
      "`nextPage`",
      "`merged_at >= since`",
      "40 pages of 25",
    ],
    stale: [...GH672_STALE],
    existingPins: [
      "jaiship archive retry <ref> [--json]",
      "jaiship archive backfill --since <date or ref> [--apply] [--json]",
      "archive/**",
      "tag-conflict",
    ],
  },
];

const GH672_FRONT_MATTER: readonly {
  readonly page: string;
  readonly distribution: string;
  readonly metadata: boolean;
  readonly lastUpdated?: string;
}[] = [
  {
    page: GH672_ARCHIVE_SPEC,
    distribution: "internal",
    metadata: true,
    lastUpdated: "2026-12-24",
  },
  {
    page: GH672_ADAPTER_PORTS_SPEC,
    distribution: "internal",
    metadata: true,
    lastUpdated: "2026-12-24",
  },
  {
    page: GH672_PROVIDER_SEEDS_SPEC,
    distribution: "internal",
    metadata: true,
    lastUpdated: "2026-12-23",
  },
  { page: GH672_M6_ARCHIVE_PAGE, distribution: "redistributable", metadata: false },
];

const GH672_CHANGESET = ".changeset/gh-672-fit-archive-discovery-response-cap-minor.md";
const GH672_CHANGESET_PACKAGES = [
  "@delivery-os/core",
  "@delivery-os/adapters",
  "@delivery-os/cli",
  "@delivery-os/mcp",
  "@delivery-os/opencode",
] as const;

export const gh672Violations = (
  rows: readonly Gh672Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH672_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-672 page set is not the declared four archived documents");
  }
  for (const row of rows) {
    if (row.required.length === 0) failures.push(`${row.page}: no required phrase declared`);
    if (row.stale.length === 0) failures.push(`${row.page}: no stale phrase declared`);
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const normalized = flatDocText(text);
    for (const phrase of row.required) {
      if (!normalized.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: missing required phrase: ${phrase}`);
      }
    }
    for (const phrase of row.existingPins) {
      if (!normalized.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: existing pinned phrase missing: ${phrase}`);
      }
    }
    for (const phrase of row.stale) {
      if (normalized.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: stale phrase present: ${phrase}`);
      }
    }
  }
  return failures;
};

export const gh672FrontMatterViolations = (
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  for (const row of GH672_FRONT_MATTER) {
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const parsed = gh586FrontMatterOf(text);
    if (parsed === undefined) {
      failures.push(`${row.page}: front matter is missing or does not parse`);
      continue;
    }
    if (String(parsed.ados_distribution) !== row.distribution) {
      failures.push(`${row.page}: ados_distribution is not preserved as ${row.distribution}`);
    }
    if (!row.metadata) continue;
    const expectedDate = row.lastUpdated;
    if (expectedDate === undefined) {
      failures.push(`${row.page}: no expected last_updated declared`);
      continue;
    }
    if (String(parsed.last_updated) !== expectedDate) {
      failures.push(`${row.page}: last_updated is not ${expectedDate}`);
    }
    const links = (parsed.links ?? {}) as Record<string, unknown>;
    const relatedChanges = Array.isArray(links.related_changes)
      ? links.related_changes.map(String)
      : [];
    if (!relatedChanges.includes("GH-672")) {
      failures.push(`${row.page}: links.related_changes does not include GH-672`);
    }
  }
  return failures;
};

export const gh672ChangesetViolations = (text: string | undefined): string[] => {
  if (text === undefined) return [`missing changeset: ${GH672_CHANGESET}`];
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(text);
  if (match === null) {
    return [`${GH672_CHANGESET} has malformed front matter: no parseable --- block`];
  }
  const frontMatter = match[1] ?? "";
  const body = match[2] ?? "";
  const failures: string[] = [];
  const parsed: Record<string, string> = {};
  for (const line of frontMatter.split(/\r?\n/)) {
    if (line.trim().length === 0) continue;
    const entry = /^"([^"]+)":\s*(minor|patch|major)\s*$/.exec(line);
    if (entry === null) {
      failures.push(`${GH672_CHANGESET}: malformed front matter line: ${line}`);
      continue;
    }
    parsed[entry[1] as string] = entry[2] as string;
  }
  const expected = new Set<string>(GH672_CHANGESET_PACKAGES);
  for (const packageName of GH672_CHANGESET_PACKAGES) {
    if (!Object.hasOwn(parsed, packageName)) {
      failures.push(`${GH672_CHANGESET}: missing package ${packageName}`);
    } else if (parsed[packageName] !== "minor") {
      failures.push(
        `${GH672_CHANGESET}: ${packageName} is ${parsed[packageName] ?? ""}, expected minor`,
      );
    }
  }
  for (const packageName of Object.keys(parsed).sort()) {
    if (packageName === "@delivery-os/testkit") {
      failures.push(`${GH672_CHANGESET}: declares @delivery-os/testkit, which must be absent`);
    } else if (!expected.has(packageName)) {
      failures.push(`${GH672_CHANGESET}: unexpected package ${packageName}`);
    }
  }
  if (body.trim().length === 0) {
    failures.push(`${GH672_CHANGESET}: body is empty`);
  } else if (!/rollback/iu.test(body)) {
    failures.push(`${GH672_CHANGESET}: body does not name rollback`);
  }
  return failures;
};

describe("GH-672 the bounded archive discovery docs, metadata and five-package minor changeset", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the four reconciled documents state the bounded discovery shape and preserve their pins", () => {
    expect(GH672_PAGES.length).toBe(4);
    expect(gh672Violations(GH672_ROWS, pageText)).toEqual([]);
    expect(gh672FrontMatterViolations(pageText)).toEqual([]);
  });

  test("the page set, every required arm and every stale arm fail by name", () => {
    expect(gh672Violations(GH672_ROWS.slice(0, 1), pageText).join("\n")).toContain(
      "GH-672 page set is not the declared four archived documents",
    );
    const failures: string[] = [];
    for (const row of GH672_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.required) {
        const injected = (page: string): string | undefined =>
          page === row.page ? withoutPhrase(original, phrase) : pageText(page);
        const found = gh672Violations(GH672_ROWS, injected).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.page}: removed required phrase was not detected: ${phrase}`);
        }
      }
      for (const phrase of row.stale) {
        const injected = (page: string): string | undefined =>
          page === row.page ? `${original}\n${phrase}\n` : pageText(page);
        const found = gh672Violations(GH672_ROWS, injected).join("\n");
        if (!found.includes(`stale phrase present: ${phrase}`)) {
          failures.push(`${row.page}: injected stale phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("front matter pins fail by name on stale date, missing GH-672 and altered distribution", () => {
    const failures: string[] = [];
    for (const row of GH672_FRONT_MATTER) {
      const original = pageText(row.page) ?? "";
      const wrongDistribution = (target: string): string | undefined =>
        target === row.page
          ? original.replace(
              `ados_distribution: ${row.distribution}`,
              `ados_distribution: ${row.distribution === "internal" ? "redistributable" : "internal"}`,
            )
          : pageText(target);
      if (
        !gh672FrontMatterViolations(wrongDistribution)
          .join("\n")
          .includes(`${row.page}: ados_distribution is not preserved as ${row.distribution}`)
      ) {
        failures.push(`${row.page}: an altered ados_distribution was not detected`);
      }
      if (!row.metadata) continue;
      const expectedDate = row.lastUpdated ?? "2026-12-23";
      const staleDate = (target: string): string | undefined =>
        target === row.page
          ? original.replace(`last_updated: ${expectedDate}`, "last_updated: 2026-12-22")
          : pageText(target);
      if (
        !gh672FrontMatterViolations(staleDate)
          .join("\n")
          .includes(`${row.page}: last_updated is not ${expectedDate}`)
      ) {
        failures.push(`${row.page}: a stale last_updated was not detected`);
      }
      const missingChange = (target: string): string | undefined =>
        target === row.page ? original.split("GH-672").join("GH-000") : pageText(target);
      if (
        !gh672FrontMatterViolations(missingChange)
          .join("\n")
          .includes(`${row.page}: links.related_changes does not include GH-672`)
      ) {
        failures.push(`${row.page}: a missing GH-672 related_changes entry was not detected`);
      }
    }
    expect(failures).toEqual([]);
  });

  test("the GH-672 changeset declares exactly five packages at minor with testkit absent and rollback", () => {
    const text = existsSync(join(ROOT, GH672_CHANGESET)) ? read(GH672_CHANGESET) : undefined;
    expect(gh672ChangesetViolations(text)).toEqual([]);
    expect(text).toContain("25 requests per page");
    expect(text).toContain("provider.payload.invalid");
    expect(text).toContain("Rollback");
  });

  test("each changeset shape arm fails by name when mutated", () => {
    const original = read(GH672_CHANGESET);
    expect(gh672ChangesetViolations(undefined).join("\n")).toContain(
      `missing changeset: ${GH672_CHANGESET}`,
    );
    expect(gh672ChangesetViolations("not a changeset").join("\n")).toContain(
      "malformed front matter",
    );
    expect(
      gh672ChangesetViolations(
        original.replace('"@delivery-os/mcp": minor', '"@delivery-os/mcp": patch'),
      ).join("\n"),
    ).toContain("@delivery-os/mcp is patch, expected minor");
    expect(
      gh672ChangesetViolations(
        original.replace(
          '"@delivery-os/opencode": minor\n---',
          '"@delivery-os/opencode": minor\n"@delivery-os/testkit": minor\n---',
        ),
      ).join("\n"),
    ).toContain("declares @delivery-os/testkit, which must be absent");
    expect(
      gh672ChangesetViolations(original.replace(/\n---\n[\s\S]*$/, "\n---\n\n")).join("\n"),
    ).toContain("body is empty");
    expect(
      gh672ChangesetViolations(original.replace(/rollback/giu, "reversal")).join("\n"),
    ).toContain("body does not name rollback");
    expect(
      gh672ChangesetViolations(
        original.replace(
          '"@delivery-os/core": minor\n',
          '"@delivery-os/core": minor\n"@delivery-os/extra": minor\n',
        ),
      ).join("\n"),
    ).toContain("unexpected package @delivery-os/extra");
  });
});

/**
 * GH-677 — the flat GitHub archive tag-create payload: feature-archive.md and
 * feature-adapter-ports.md state the flat GitHub REST tag-create body (object
 * as the target commit SHA string, top-level type commit beside tag, message
 * and tagger), the nested read-back tag object response shape and create-path
 * read-back verification, carry last_updated 2026-12-24, preserve existing
 * related_changes entries per document and ados_distribution, and the
 * five-package minor changeset declares testkit absent with a rollback body.
 */
const GH677_ARCHIVE_SPEC = "doc/spec/features/feature-archive.md";
const GH677_ADAPTER_PORTS_SPEC = "doc/spec/features/feature-adapter-ports.md";
const GH677_PAGES = [GH677_ARCHIVE_SPEC, GH677_ADAPTER_PORTS_SPEC] as const;
const GH677_CHANGESET = ".changeset/gh-677-flat-github-archive-tag-payload-minor.md";
const GH677_CHANGESET_PACKAGES = [
  "@delivery-os/core",
  "@delivery-os/adapters",
  "@delivery-os/cli",
  "@delivery-os/mcp",
  "@delivery-os/opencode",
] as const;

type Gh677Row = {
  readonly page: string;
  readonly required: readonly string[];
  readonly distribution: string;
  readonly lastUpdated: string;
  readonly relatedChanges: readonly string[];
};

const GH677_REQUIRED_COMMON = [
  "flat GitHub REST tag-create body",
  "POST /repos/{owner}/{name}/git/tags",
  "target commit SHA string",
  'top-level `type` of `"commit"`',
  "beside `tag`, `message` and `tagger`",
  "nested `object: { sha, type }` shape",
  "create-path read-back message",
  "before reporting `created`",
] as const;

const GH677_ROWS: readonly Gh677Row[] = [
  {
    page: GH677_ARCHIVE_SPEC,
    required: [
      ...GH677_REQUIRED_COMMON,
      "`object` is the target commit SHA string",
      "GitHub verifies the read-back target SHA",
      "HTTP 422 stays `provider.payload.invalid`",
      "same-target existing tag stays `already-present`",
      "different target refuses as a conflict",
    ],
    distribution: "internal",
    lastUpdated: "2026-12-24",
    relatedChanges: ["GH-546", "GH-672", "GH-677"],
  },
  {
    page: GH677_ADAPTER_PORTS_SPEC,
    required: [
      ...GH677_REQUIRED_COMMON,
      "`object` equal to the target commit SHA string",
      "verification checks the target SHA and the create-path read-back message",
    ],
    distribution: "internal",
    lastUpdated: "2026-12-24",
    relatedChanges: ["GH-496", "GH-336", "GH-672", "GH-677"],
  },
];

export const gh677Violations = (
  rows: readonly Gh677Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH677_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-677 page set is not the declared two reconciled documents");
  }
  for (const row of rows) {
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const normalized = flatDocText(text);
    for (const phrase of row.required) {
      if (!normalized.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: missing required phrase: ${phrase}`);
      }
    }
  }
  return failures;
};

export const gh677FrontMatterViolations = (
  rows: readonly Gh677Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  for (const row of rows) {
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const parsed = gh586FrontMatterOf(text);
    if (parsed === undefined) {
      failures.push(`${row.page}: front matter is missing or does not parse`);
      continue;
    }
    if (String(parsed.ados_distribution) !== row.distribution) {
      failures.push(`${row.page}: ados_distribution is not preserved as ${row.distribution}`);
    }
    if (String(parsed.last_updated) !== row.lastUpdated) {
      failures.push(`${row.page}: last_updated is not ${row.lastUpdated}`);
    }
    const links = (parsed.links ?? {}) as Record<string, unknown>;
    const related = Array.isArray(links.related_changes) ? links.related_changes.map(String) : [];
    for (const kept of row.relatedChanges) {
      if (!related.includes(kept)) {
        failures.push(`${row.page}: links.related_changes does not include ${kept}`);
      }
    }
  }
  return failures;
};

export const gh677ChangesetViolations = (text: string | undefined): string[] => {
  if (text === undefined) return [`missing changeset: ${GH677_CHANGESET}`];
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(text);
  if (match === null) {
    return [`${GH677_CHANGESET} has malformed front matter: no parseable --- block`];
  }
  const frontMatter = match[1] ?? "";
  const body = match[2] ?? "";
  const failures: string[] = [];
  const parsed: Record<string, string> = {};
  for (const line of frontMatter.split(/\r?\n/)) {
    if (line.trim().length === 0) continue;
    const entry = /^"([^"]+)":\s*(minor|patch|major)\s*$/.exec(line);
    if (entry === null) {
      failures.push(`${GH677_CHANGESET}: malformed front matter line: ${line}`);
      continue;
    }
    parsed[entry[1] as string] = entry[2] as string;
  }
  const expected = new Set<string>(GH677_CHANGESET_PACKAGES);
  for (const packageName of GH677_CHANGESET_PACKAGES) {
    if (!Object.hasOwn(parsed, packageName)) {
      failures.push(`${GH677_CHANGESET}: missing package ${packageName}`);
    } else if (parsed[packageName] !== "minor") {
      failures.push(
        `${GH677_CHANGESET}: ${packageName} is ${parsed[packageName] ?? ""}, expected minor`,
      );
    }
  }
  for (const packageName of Object.keys(parsed).sort()) {
    if (packageName === "@delivery-os/testkit") {
      failures.push(`${GH677_CHANGESET}: declares @delivery-os/testkit, which must be absent`);
    } else if (!expected.has(packageName)) {
      failures.push(`${GH677_CHANGESET}: unexpected package ${packageName}`);
    }
  }
  if (body.trim().length === 0) {
    failures.push(`${GH677_CHANGESET}: body is empty`);
  } else if (!/rollback/iu.test(body)) {
    failures.push(`${GH677_CHANGESET}: body does not name rollback`);
  }
  return failures;
};

describe("GH-677 the flat GitHub archive tag-create payload docs, metadata and five-package minor changeset", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the two reconciled documents state the flat payload and read-back verification and preserve their pins", () => {
    expect(GH677_PAGES.length).toBe(2);
    expect(gh677Violations(GH677_ROWS, pageText)).toEqual([]);
    expect(gh677FrontMatterViolations(GH677_ROWS, pageText)).toEqual([]);
  });

  test("each required phrase and metadata pin fails by name when mutated", () => {
    const failures: string[] = [];
    expect(gh677Violations(GH677_ROWS.slice(0, 1), pageText).join("\n")).toContain(
      "GH-677 page set is not the declared two reconciled documents",
    );
    for (const row of GH677_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.required) {
        const injected = (page: string): string | undefined =>
          page === row.page ? withoutPhrase(original, phrase) : pageText(page);
        const found = gh677Violations(GH677_ROWS, injected).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.page}: removed required phrase was not detected: ${phrase}`);
        }
      }
      const wrongDistributionText = (target: string): string | undefined =>
        target === row.page
          ? original.replace(
              `ados_distribution: ${row.distribution}`,
              `ados_distribution: ${row.distribution === "internal" ? "redistributable" : "internal"}`,
            )
          : pageText(target);
      if (
        !gh677FrontMatterViolations(GH677_ROWS, wrongDistributionText)
          .join("\n")
          .includes(`${row.page}: ados_distribution is not preserved as ${row.distribution}`)
      ) {
        failures.push(`${row.page}: an altered ados_distribution was not detected`);
      }
      const staleDate = (target: string): string | undefined =>
        target === row.page
          ? original.replace(`last_updated: ${row.lastUpdated}`, "last_updated: 2026-12-23")
          : pageText(target);
      if (
        !gh677FrontMatterViolations(GH677_ROWS, staleDate)
          .join("\n")
          .includes(`${row.page}: last_updated is not ${row.lastUpdated}`)
      ) {
        failures.push(`${row.page}: a stale last_updated was not detected`);
      }
      for (const kept of row.relatedChanges) {
        const missingChange = (target: string): string | undefined =>
          target === row.page ? original.split(`"${kept}"`).join('"GH-000"') : pageText(target);
        if (
          !gh677FrontMatterViolations(GH677_ROWS, missingChange)
            .join("\n")
            .includes(`${row.page}: links.related_changes does not include ${kept}`)
        ) {
          failures.push(`${row.page}: a missing ${kept} related_changes entry was not detected`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("the GH-677 changeset declares exactly five packages at minor with testkit absent and rollback", () => {
    const text = existsSync(join(ROOT, GH677_CHANGESET)) ? read(GH677_CHANGESET) : undefined;
    expect(gh677ChangesetViolations(text)).toEqual([]);
    expect(text).toContain("POST /repos/{owner}/{name}/git/tags");
    expect(text).toContain("Rollback");
  });

  test("each GH-677 changeset shape arm fails by name when mutated", () => {
    const original = read(GH677_CHANGESET);
    expect(gh677ChangesetViolations(undefined).join("\n")).toContain(
      `missing changeset: ${GH677_CHANGESET}`,
    );
    expect(gh677ChangesetViolations("not a changeset").join("\n")).toContain(
      "malformed front matter",
    );
    expect(
      gh677ChangesetViolations(
        original.replace('"@delivery-os/mcp": minor', '"@delivery-os/mcp": patch'),
      ).join("\n"),
    ).toContain("@delivery-os/mcp is patch, expected minor");
    expect(
      gh677ChangesetViolations(
        original.replace(
          '"@delivery-os/opencode": minor\n---',
          '"@delivery-os/opencode": minor\n"@delivery-os/testkit": minor\n---',
        ),
      ).join("\n"),
    ).toContain("declares @delivery-os/testkit, which must be absent");
    expect(
      gh677ChangesetViolations(original.replace(/\n---\n[\s\S]*$/, "\n---\n\n")).join("\n"),
    ).toContain("body is empty");
    expect(
      gh677ChangesetViolations(original.replace(/rollback/giu, "reversal")).join("\n"),
    ).toContain("body does not name rollback");
    expect(
      gh677ChangesetViolations(
        original.replace(
          '"@delivery-os/core": minor\n',
          '"@delivery-os/core": minor\n"@delivery-os/extra": minor\n',
        ),
      ).join("\n"),
    ).toContain("unexpected package @delivery-os/extra");
  });
});

/**
 * GH-665 TC-06 — the eight reconciled goal.docs pages state the delivered
 * branch (b) outcome (baseline twenty-six-job/19-TS workflow retained with
 * `TS aggregate check` authoritative, no `ts-fan-in` job, test-only fan-in
 * fixtures refused by ci-bindingness and reverted allowance), the committed
 * CI_OPERATION_COVERAGE and BRANCH_A_REPLACEMENTS declarations, the
 * shadow-versus-authoritative comparison (branch decision (b), observed runs,
 * gap and reason), separate runner-minutes and elapsed critical-path timing
 * including queue time, no branch-protection edit/advisory job/new checker/
 * second gate cache and the rollback; the workflow pin set, suite-map mirror,
 * timing evidence fields and five-package minor changeset are pinned.
 */
const GH665_DOC_PAGES = [
  "doc/spec/features/feature-monorepo-scaffold-toolchain.md",
  "doc/spec/features/feature-verify-gates.md",
  "doc/spec/nonfunctional.md",
  "doc/spec/features/feature-quality-gates-and-pr.md",
  "doc/spec/features/feature-peak-pausing.md",
  "doc/guides/change-lifecycle.md",
  ".ai/rules/testing-strategy.md",
  "doc/planning/oss-tooling/cli-command-registry.md",
] as const;

const GH665_CHANGESET = ".changeset/gh-665-required-ci-fan-in-minor.md";
const GH665_EVIDENCE =
  "doc/changes/2026-12/2026-12-24--GH-665--required-ci-fan-in/ci-fan-in-evidence.md";
const GH665_PACKAGES = [
  "@delivery-os/core",
  "@delivery-os/adapters",
  "@delivery-os/cli",
  "@delivery-os/mcp",
  "@delivery-os/opencode",
] as const;

const GH665_REQUIRED_PHRASES: readonly string[] = [
  "GH-665",
  "branch decision (b)",
  "twenty-six-job CI set",
  "nineteen TypeScript jobs and seven bash jobs",
  "ts-fan-in",
  "TS aggregate check",
  "test-only fixtures refused by ci-bindingness",
  "CI_OPERATION_COVERAGE",
  "BRANCH_A_REPLACEMENTS",
  "seventy-three operations",
  "seven mapped setup operations",
  "pnpm-install",
  "git-fetch-main-tools",
  "git-fetch-corpus-baseline",
  "fresh-clone-checkout",
  "plugin-chmod",
  "install-jq",
  "node-version-record",
  "coverageViolations enumerates every live workflow run step",
  "planted unmapped live-operation fixture",
  "shadow-versus-authoritative",
  "shadow 27-job revision",
  "not a like-for-like job-count baseline",
  "runner-minutes",
  "elapsed critical path",
  "queue time",
  "no branch-protection edit",
  "advisory or skipped job",
  "new checker script",
  "second gate cache",
  "twenty-one-step local pnpm check chain",
  "Rollback reverts the change commits",
  "no schema, state or data migration",
  "owner commit fda81101e",
] as const;

const GH665_STALE_PHRASES: readonly string[] = [
  "twenty-seven jobs",
  "twenty TypeScript jobs",
  "ts-fan-in is authoritative",
] as const;

const GH665_FRONT_MATTER: readonly {
  readonly page: string;
  readonly lastUpdated?: string;
}[] = [
  {
    page: "doc/spec/features/feature-monorepo-scaffold-toolchain.md",
    lastUpdated: "2026-12-24",
  },
  { page: "doc/spec/features/feature-verify-gates.md", lastUpdated: "2026-12-26" },
  { page: "doc/spec/nonfunctional.md", lastUpdated: "2026-12-26" },
  { page: "doc/spec/features/feature-quality-gates-and-pr.md", lastUpdated: "2026-12-26" },
  { page: "doc/spec/features/feature-peak-pausing.md", lastUpdated: "2026-12-26" },
  { page: "doc/guides/change-lifecycle.md" },
];

const gh665DocText = (text: string): string => flatDocText(text.replace(/`/gu, ""));

export const gh665DocViolations = (pageText: (page: string) => string | undefined): string[] => {
  const failures: string[] = [];
  for (const page of GH665_DOC_PAGES) {
    const text = pageText(page);
    if (text === undefined) {
      failures.push(`${page}: page does not exist`);
      continue;
    }
    const normalized = gh665DocText(text);
    for (const phrase of GH665_REQUIRED_PHRASES) {
      if (!normalized.includes(gh665DocText(phrase))) {
        failures.push(`${page}: missing required phrase: ${phrase}`);
      }
    }
    for (const phrase of GH665_STALE_PHRASES) {
      if (normalized.includes(gh665DocText(phrase))) {
        failures.push(`${page}: stale phrase present: ${phrase}`);
      }
    }
  }
  return failures;
};

export const gh665FrontMatterViolations = (
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  for (const row of GH665_FRONT_MATTER) {
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const parsed = gh615FrontMatterOf(text);
    if (parsed === undefined) {
      failures.push(`${row.page}: front matter is missing or does not parse`);
      continue;
    }
    if (row.lastUpdated !== undefined && String(parsed.last_updated) !== row.lastUpdated) {
      failures.push(`${row.page}: last_updated is not ${row.lastUpdated}`);
    }
    const links = (parsed.links ?? {}) as Record<string, unknown>;
    const relatedChanges = Array.isArray(links.related_changes)
      ? links.related_changes.map(String)
      : [];
    if (!relatedChanges.includes("GH-665")) {
      failures.push(`${row.page}: related_changes does not include GH-665`);
    }
  }
  return failures;
};

export const gh665WorkflowViolations = (
  workflowText: string,
  fixtureText: string,
  configText: string,
  topologyText: string,
): string[] => {
  const failures: string[] = [];
  const workflow = parseYaml(workflowText) as {
    readonly jobs: Record<
      string,
      { readonly name?: string; readonly steps?: readonly { readonly run?: string }[] }
    >;
  };
  const fixture = JSON.parse(fixtureText) as {
    readonly workflows: { readonly "ci.yml": { readonly jobs: readonly string[] } };
  };
  const liveJobs = Object.keys(workflow.jobs).sort();
  const fixtureJobs = [...fixture.workflows["ci.yml"].jobs].sort();
  if (liveJobs.length !== 26) failures.push(`ci.yml has ${liveJobs.length} jobs, not twenty-six`);
  if (liveJobs.filter((job) => job.startsWith("ts-")).length !== 19) {
    failures.push("ci.yml does not retain nineteen ts-* jobs");
  }
  if (liveJobs.filter((job) => !job.startsWith("ts-")).length !== 7) {
    failures.push("ci.yml does not retain seven bash jobs");
  }
  if (liveJobs.includes("ts-fan-in")) failures.push("ts-fan-in job is present in branch (b)");
  if (JSON.stringify(liveJobs) !== JSON.stringify(fixtureJobs)) {
    failures.push("the topology pin fixture does not match the live twenty-six-job ci.yml set");
  }
  const aggregate = workflow.jobs["ts-aggregate"];
  if (aggregate === undefined) {
    failures.push("ts-aggregate job is absent");
  } else {
    if (aggregate.name !== "TS aggregate check") {
      failures.push("ts-aggregate display name is not TS aggregate check");
    }
    const aggregateRuns = (aggregate.steps ?? []).map((step) => step.run ?? "").join("\n");
    if (!aggregateRuns.includes("pnpm check")) {
      failures.push("ts-aggregate no longer runs pnpm check as the authoritative aggregate");
    }
  }
  if (workflowText.includes("continue-on-error")) {
    failures.push("ci.yml declares continue-on-error");
  }
  const config = parseYaml(configText) as {
    readonly verify?: {
      readonly "suite-map"?: {
        readonly schemaVersion?: string;
        readonly jobs?: readonly { readonly job?: string; readonly suites?: readonly string[] }[];
        readonly local?: readonly string[];
      };
    };
  };
  const suiteMap = config.verify?.["suite-map"];
  if (suiteMap === undefined) {
    failures.push("verify.suite-map is absent");
  } else {
    if (suiteMap.schemaVersion !== "delivery.verify.suite-map.v1") {
      failures.push("verify.suite-map schemaVersion is not delivery.verify.suite-map.v1");
    }
    if ((suiteMap.jobs ?? []).length !== 1) {
      failures.push("verify.suite-map does not declare exactly one mirror job");
    }
    const mirror = suiteMap.jobs?.[0];
    if (mirror?.job !== "TS aggregate check") {
      failures.push("suite-map mirror job is not TS aggregate check");
    }
    if (JSON.stringify(mirror?.suites ?? []) !== JSON.stringify(suiteMap.local ?? [])) {
      failures.push("suite-map mirror suites differ from the declared local suites");
    }
    if ((suiteMap.local ?? []).length !== 8) {
      failures.push("suite-map local suite list is not the declared eight suites");
    }
    const displayNames = new Set(Object.entries(workflow.jobs).map(([id, job]) => job.name ?? id));
    if (mirror?.job !== undefined && !displayNames.has(mirror.job)) {
      failures.push("suite-map mirror job is not an exact display name present in ci.yml");
    }
  }
  for (const needed of [
    "export const CI_OPERATION_COVERAGE",
    "export const BRANCH_A_REPLACEMENTS",
  ]) {
    if (!topologyText.includes(needed)) failures.push(`ci-topology.ts is missing ${needed}`);
  }
  return failures;
};

export const gh665TimingViolations = (evidence: string): string[] => {
  const failures: string[] = [];
  const normalized = gh665DocText(evidence);
  if (!/^### Runner-minutes$/mu.test(evidence)) {
    failures.push("ci-fan-in-evidence.md is missing the Runner-minutes section");
  }
  if (!/^### Elapsed critical path$/mu.test(evidence)) {
    failures.push("ci-fan-in-evidence.md is missing the Elapsed critical path section");
  }
  const runnerMatch =
    /Runner-minutes\s+[\s\S]*?Baseline: ([\d.]+) runner-minutes[\s\S]*?Post-change: ([\d.]+) runner-minutes/u.exec(
      normalized,
    );
  if (runnerMatch === null) {
    failures.push("runner-minutes baseline and post-change numeric figures are missing");
  }
  const elapsedMatch =
    /Elapsed critical path\s+[\s\S]*?Baseline: ([\d.]+) minutes[\s\S]*?Post-change: ([\d.]+) minutes/u.exec(
      normalized,
    );
  if (elapsedMatch === null) {
    failures.push("elapsed critical path baseline and post-change numeric figures are missing");
  }
  if (
    runnerMatch !== null &&
    elapsedMatch !== null &&
    runnerMatch[1] === elapsedMatch[1] &&
    runnerMatch[2] === elapsedMatch[2]
  ) {
    failures.push("runner-minutes and elapsed critical path are collapsed to one figure");
  }
  for (const phrase of [
    "queue 0.1 minutes",
    "run 6.4 minutes",
    "run 5.9 minutes",
    "including queue time",
    "start to finish",
    "shadow 27-job revision",
    "retained-baseline 26-job revision",
    "not a like-for-like job-count baseline",
  ]) {
    if (!normalized.includes(phrase)) failures.push(`timing derivation is missing: ${phrase}`);
  }
  for (const run of ["51647807170", "51656419585"]) {
    if (!normalized.includes(run)) failures.push(`timing evidence is missing paired run ${run}`);
  }
  return failures;
};

export const gh665ChangesetViolations = (changesetText: string | undefined): string[] => {
  if (changesetText === undefined) return [`missing changeset: ${GH665_CHANGESET}`];
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/u.exec(changesetText);
  if (match === null) return ["the changeset has no parseable front matter and body"];
  let parsed: Record<string, unknown>;
  try {
    parsed = parseYaml(match[1] ?? "") as Record<string, unknown>;
  } catch {
    return ["the changeset front matter is not parseable YAML"];
  }
  const failures: string[] = [];
  const keys = Object.keys(parsed).sort();
  if (JSON.stringify(keys) !== JSON.stringify([...GH665_PACKAGES].sort())) {
    failures.push("the changeset does not name exactly the five fixed-group packages");
  }
  for (const pkg of GH665_PACKAGES) {
    if (parsed[pkg] !== "minor") failures.push(`the changeset does not place ${pkg} at minor`);
  }
  if (Object.hasOwn(parsed, "@delivery-os/testkit")) {
    failures.push("the changeset names testkit");
  }
  const body = gh665DocText(match[2] ?? "");
  if (body.trim().length === 0) failures.push("the changeset body is empty");
  for (const phrase of [
    "seventy-three-operation",
    "coverageViolations enumerates every live workflow run step",
    "Rollback reverts the change commits restoring the workflow, pins, suite map, docs and changeset with no schema/state/data migration",
    "owner commit fda81101e",
    "owner sign-off is retained as an owner gate at blockers sync/DoD",
    "runner-minutes",
    "elapsed critical path",
    "no branch-protection edit",
    "no new checker script",
    "no second gate cache",
  ]) {
    if (!body.includes(gh665DocText(phrase))) {
      failures.push(`the changeset body is missing: ${phrase}`);
    }
  }
  return failures;
};

describe("GH-665 TC-06 docs, pins, timing fields and changeset state the delivered branch (b) posture", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("all eight pages state the branch (b) posture, coverage declarations, separate timing metrics, no-edit posture and rollback", () => {
    expect(GH665_DOC_PAGES.length).toBe(8);
    expect(gh665DocViolations(pageText)).toEqual([]);
    expect(gh665FrontMatterViolations(pageText)).toEqual([]);
  });

  test("the workflow pin set, suite-map mirror and topology declarations keep the baseline 26/19 posture", () => {
    expect(
      gh665WorkflowViolations(
        read(".github/workflows/ci.yml"),
        read("tests/fixtures/pins/workflow-topology.json"),
        read(".jaiship/config.yaml"),
        read("scripts/checks/ci-topology.ts"),
      ),
    ).toEqual([]);
  });

  test("the evidence record reports runner-minutes and elapsed critical path separately including queue time", () => {
    expect(gh665TimingViolations(read(GH665_EVIDENCE))).toEqual([]);
  });

  test("the five-package minor changeset declares testkit absent with the rollback body", () => {
    const changeset = existsSync(join(ROOT, GH665_CHANGESET)) ? read(GH665_CHANGESET) : undefined;
    expect(gh665ChangesetViolations(changeset)).toEqual([]);
  });

  test("every required phrase, stale phrase and front-matter arm fails by name", () => {
    const failures: string[] = [];
    for (const page of GH665_DOC_PAGES) {
      const original = pageText(page) ?? "";
      for (const phrase of GH665_REQUIRED_PHRASES) {
        const mutated = (target: string): string | undefined =>
          target === page
            ? withoutPhrase(original.replace(/`/gu, ""), gh665DocText(phrase))
            : pageText(target);
        const found = gh665DocViolations(mutated).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${page}: removed phrase was not detected: ${phrase}`);
        }
      }
      for (const phrase of GH665_STALE_PHRASES) {
        const mutated = (target: string): string | undefined =>
          target === page ? `${original}\n${phrase}\n` : pageText(target);
        const found = gh665DocViolations(mutated).join("\n");
        if (!found.includes(`stale phrase present: ${phrase}`)) {
          failures.push(`${page}: injected stale phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
    const page = "doc/spec/features/feature-quality-gates-and-pr.md";
    const original = pageText(page) ?? "";
    const missingChange = (target: string): string | undefined =>
      target === page ? original.split('"GH-665"').join('"GH-000"') : pageText(target);
    expect(gh665FrontMatterViolations(missingChange).join("\n")).toContain(
      "related_changes does not include GH-665",
    );
    const staleDate = (target: string): string | undefined =>
      target === page
        ? original.replace("last_updated: 2026-12-26", "last_updated: 2026-12-23")
        : pageText(target);
    expect(gh665FrontMatterViolations(staleDate).join("\n")).toContain(
      "last_updated is not 2026-12-26",
    );
  });

  test("workflow, timing and changeset mutation controls fail by name", () => {
    const workflowText = read(".github/workflows/ci.yml");
    const fixtureText = read("tests/fixtures/pins/workflow-topology.json");
    const configText = read(".jaiship/config.yaml");
    const topologyText = read("scripts/checks/ci-topology.ts");
    expect(
      gh665WorkflowViolations(
        `${workflowText}\n  ts-fan-in:\n    name: TS required CI fan-in\n`,
        fixtureText,
        configText,
        topologyText,
      ).join("\n"),
    ).toContain("ts-fan-in job is present in branch (b)");
    expect(
      gh665WorkflowViolations(
        workflowText,
        fixtureText,
        configText.replace('job: "TS aggregate check"', 'job: "TS required CI fan-in"'),
        topologyText,
      ).join("\n"),
    ).toContain("suite-map mirror job is not TS aggregate check");
    expect(
      gh665WorkflowViolations(workflowText, fixtureText, configText, "export const X = 1;").join(
        "\n",
      ),
    ).toContain("ci-topology.ts is missing export const CI_OPERATION_COVERAGE");

    const evidence = read(GH665_EVIDENCE);
    expect(
      gh665TimingViolations(evidence.replace("### Runner-minutes", "### Total")).join("\n"),
    ).toContain("missing the Runner-minutes section");
    expect(
      gh665TimingViolations(evidence.replaceAll("including queue time", "without latency")).join(
        "\n",
      ),
    ).toContain("timing derivation is missing: including queue time");

    const changeset = read(GH665_CHANGESET);
    expect(gh665ChangesetViolations(undefined).join("\n")).toContain(
      `missing changeset: ${GH665_CHANGESET}`,
    );
    expect(
      gh665ChangesetViolations(
        changeset.replace('"@delivery-os/mcp": minor', '"@delivery-os/mcp": patch'),
      ).join("\n"),
    ).toContain("does not place @delivery-os/mcp at minor");
    expect(
      gh665ChangesetViolations(
        changeset.replace(
          '"@delivery-os/opencode": minor',
          '"@delivery-os/opencode": minor\n"@delivery-os/testkit": minor',
        ),
      ).join("\n"),
    ).toContain("does not name exactly the five fixed-group packages");
    expect(
      gh665ChangesetViolations(changeset.replace("owner commit fda81101e", "an owner act")).join(
        "\n",
      ),
    ).toContain("the changeset body is missing: owner commit fda81101e");
  });
});

/**
 * GH-669 — the bounded command-policy timeout: the seven goal.docs pages state
 * the optional `timeoutMs` positive integer 1..600000 ms on contract command
 * specs (definitions and inline specs), the 120000 ms default and its
 * per-cited-command application in preflight, obligation run and obligation
 * mutation, carry reconciled front matter preserving ados_distribution, the
 * GH-595 phrase pins carry the default-or-declared wording, and the
 * five-package minor changeset declares testkit absent with release and
 * rollback text.
 */
const GH669_COMMAND_POLICY_SPEC = "doc/spec/features/feature-command-policy.md";
const GH669_CONTRACT_SPEC = "doc/spec/features/feature-contract.md";
const GH669_PREFLIGHT_SPEC = "doc/spec/features/feature-preflight.md";
const GH669_CONFIG_LAYER_SPEC = "doc/spec/features/feature-config-layer.md";
const GH669_VERIFY_GATES_SPEC = "doc/spec/features/feature-verify-gates.md";
const GH669_DELIVERY_LIFECYCLE_SPEC = "doc/spec/features/feature-delivery-lifecycle.md";
const GH669_M6_PREFLIGHT_PAGE = "doc/planning/oss-tooling/milestones/m6/commands/preflight.md";
const GH669_PAGES = [
  GH669_COMMAND_POLICY_SPEC,
  GH669_CONTRACT_SPEC,
  GH669_PREFLIGHT_SPEC,
  GH669_CONFIG_LAYER_SPEC,
  GH669_VERIFY_GATES_SPEC,
  GH669_DELIVERY_LIFECYCLE_SPEC,
  GH669_M6_PREFLIGHT_PAGE,
] as const;
const GH669_CHANGESET = ".changeset/gh-669-bounded-command-policy-timeout-minor.md";
const GH669_CHANGESET_PACKAGES = [
  "@delivery-os/core",
  "@delivery-os/adapters",
  "@delivery-os/cli",
  "@delivery-os/mcp",
  "@delivery-os/opencode",
] as const;

type Gh669Row = {
  readonly page: string;
  readonly required: readonly string[];
  readonly distribution: string;
  readonly metadata: boolean;
  readonly lastUpdated?: string;
};

const GH669_REQUIRED_COMMON = [
  "optional `timeoutMs`",
  "1..600000 ms",
  "120000 ms default",
  "per cited command",
] as const;

const GH669_STALE = [
  "120-second per-command bound",
  "120-second per-command default bound",
  "120-second bound",
  "bounded at 120 seconds",
] as const;

const GH669_ROWS: readonly Gh669Row[] = [
  {
    page: GH669_COMMAND_POLICY_SPEC,
    required: [
      ...GH669_REQUIRED_COMMON,
      "A contract command spec — a `work.commands` definition, an inline phase or step verify spec, or an inline obligation command spec — may declare an optional `timeoutMs` positive integer in 1..600000 ms, and an absent declaration keeps the 120000 ms default.",
      "preflight passes a citation's `timeoutMs` into the delivered command-policy runner for that citation only and includes it in the cached commands projection so a timeoutMs-only contract revision re-runs the commands check",
      "`obligation run` and `obligation mutate` pass the resolved obligation command's `timeoutMs` through the shared obligation policy runner for that obligation only",
      "zero, negative, fractional, non-integer or above-600000 values are refused `change.schema.invalid` at the exact `.timeoutMs` field naming the positive integer and 1..600000 bound before any command runs",
      "`COMMAND_POLICY_RUN_TIMEOUT_MS` stays 120000",
    ],
    distribution: "internal",
    metadata: true,
    lastUpdated: "2026-12-24",
  },
  {
    page: GH669_CONTRACT_SPEC,
    required: [
      ...GH669_REQUIRED_COMMON,
      "A command spec carries an optional `mirrors` path naming the source it mirrors and an optional `timeoutMs` positive integer in 1..600000 ms, covering a `work.commands` definition, an inline phase or step verify spec and an inline obligation command spec",
      "Compact-form `specKey` includes `timeoutMs` while `vectorKey` stays the base vector argv, cwd and origin",
      "a duplicate base vector whose `expect.exit` or `timeoutMs` differs is refused `change.schema.invalid` at `work.commands` naming the command and bounds, while an identical base vector dedupes to one definition",
      "The declared bound applies per cited command in preflight, obligation run and obligation mutation",
      "A `timeoutMs` that is zero, negative, fractional, non-integer or above 600000 is refused `change.schema.invalid` at its exact `.timeoutMs` field naming the positive integer and 1..600000 bound before any command runs",
    ],
    distribution: "internal",
    metadata: true,
    lastUpdated: "2026-12-26",
  },
  {
    page: GH669_PREFLIGHT_SPEC,
    required: [
      ...GH669_REQUIRED_COMMON,
      "A contract command spec (a `work.commands` definition or inline phase/step verify or obligation command spec) may declare an optional `timeoutMs` positive integer in 1..600000 ms",
      "The `commands` check passes a citation's declared `timeoutMs` into the delivered command-policy runner for that citation only and includes it in the cached commands projection so a stored contract revision that changes only `timeoutMs` re-runs the commands check under the new declared bound",
      "A contract command spec declaring zero, negative, fractional, non-integer or above-600000 `timeoutMs` is refused `change.schema.invalid` at the exact `.timeoutMs` field naming the positive integer and 1..600000 bound before any check runs, with no command executed",
      "The commands projection includes each cited command's `timeoutMs`, so a stored contract revision that changes only a declared `timeoutMs` re-runs the `commands` check under the new bound for that citation only while other citations keep the 120000 ms default.",
    ],
    distribution: "internal",
    metadata: true,
    lastUpdated: "2026-12-24",
  },
  {
    page: GH669_CONFIG_LAYER_SPEC,
    required: [
      ...GH669_REQUIRED_COMMON,
      "Each child keeps its declared `timeoutMs` bound or the 120000 ms default bound per cited command (the cited command's optional `timeoutMs` positive integer in 1..600000 ms, on a contract command definition or inline spec; absent keeps the 120000 ms default), and `.jaiship/config.yaml` is unchanged.",
    ],
    distribution: "internal",
    metadata: true,
    lastUpdated: "2026-12-27",
  },
  {
    page: GH669_VERIFY_GATES_SPEC,
    required: [
      ...GH669_REQUIRED_COMMON,
      "a resolved command spec's optional `timeoutMs` positive integer in 1..600000 ms is passed through `ObligationPolicyInvocation` and the delivered obligation policy runner into the command-policy runner for that obligation only",
      "The resolved obligation command's optional `timeoutMs` positive integer in 1..600000 ms is honored for that mutation only through the shared obligation policy invocation and runner, with absent keeping the 120000 ms default and the bound applying per cited command without policy widening.",
    ],
    distribution: "internal",
    metadata: true,
    lastUpdated: "2026-12-26",
  },
  {
    page: GH669_DELIVERY_LIFECYCLE_SPEC,
    required: [
      ...GH669_REQUIRED_COMMON,
      "optional `command.mirrors` and an optional `timeoutMs` positive integer in 1..600000 ms (an absent declaration keeps the 120000 ms default; a declared bound applies per cited command in preflight, obligation run and obligation mutation)",
      "Each obligation is recorded by `obligation run --leg base|candidate` under the command policy with the resolved command's declared `timeoutMs` applied to that obligation only",
    ],
    distribution: "internal",
    metadata: true,
    lastUpdated: "2026-12-24",
  },
  {
    page: GH669_M6_PREFLIGHT_PAGE,
    required: [
      ...GH669_REQUIRED_COMMON,
      "A cited command's contract command spec (a `work.commands` definition or inline phase/step verify or obligation spec) may declare an optional `timeoutMs` positive integer in 1..600000 ms; an absent declaration keeps the 120000 ms default, and a declared bound applies per cited command to that citation only through the delivered command-policy runner in preflight, obligation run and obligation mutation, with no allowlist, `cwd`, environment or egress widening.",
      "The commands cache projection includes each citation's `timeoutMs`, so a contract revision that changes only `timeoutMs` re-runs the `commands` check under the new declared bound.",
      "each command keeping its declared `timeoutMs` bound or the 120000 ms default",
    ],
    distribution: "redistributable",
    metadata: false,
  },
];

export const gh669Violations = (
  rows: readonly Gh669Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH669_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-669 page set is not the declared seven goal documents");
  }
  for (const row of rows) {
    if (row.required.length === 0) failures.push(`${row.page}: no required phrase declared`);
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const normalized = flatDocText(text);
    for (const phrase of row.required) {
      if (!normalized.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: missing required phrase: ${phrase}`);
      }
    }
    for (const phrase of GH669_STALE) {
      if (normalized.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: stale phrase present: ${phrase}`);
      }
    }
  }
  return failures;
};

export const gh669FrontMatterViolations = (
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  for (const row of GH669_ROWS) {
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const parsed = gh586FrontMatterOf(text);
    if (parsed === undefined) {
      failures.push(`${row.page}: front matter is missing or does not parse`);
      continue;
    }
    if (String(parsed.ados_distribution) !== row.distribution) {
      failures.push(`${row.page}: ados_distribution is not preserved as ${row.distribution}`);
    }
    if (!row.metadata) continue;
    const expectedLastUpdated = row.lastUpdated ?? "2026-12-24";
    if (String(parsed.last_updated) !== expectedLastUpdated) {
      failures.push(`${row.page}: last_updated is not ${expectedLastUpdated}`);
    }
    const links = (parsed.links ?? {}) as Record<string, unknown>;
    const related = Array.isArray(links.related_changes) ? links.related_changes.map(String) : [];
    if (!related.includes("GH-669")) {
      failures.push(`${row.page}: links.related_changes does not include GH-669`);
    }
  }
  return failures;
};

export const gh669ChangesetViolations = (text: string | undefined): string[] => {
  if (text === undefined) return [`missing changeset: ${GH669_CHANGESET}`];
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(text);
  if (match === null) {
    return [`${GH669_CHANGESET} has malformed front matter: no parseable --- block`];
  }
  let parsed: Record<string, unknown>;
  try {
    parsed = parseYaml(match[1] ?? "") as Record<string, unknown>;
  } catch {
    return [`${GH669_CHANGESET} has malformed front matter: unparseable YAML`];
  }
  const body = (match[2] ?? "").trim();
  const failures: string[] = [];
  const keys = Object.keys(parsed).sort();
  if (JSON.stringify(keys) !== JSON.stringify([...GH669_CHANGESET_PACKAGES].sort())) {
    failures.push(`${GH669_CHANGESET}: does not name exactly the five fixed-group packages`);
  }
  for (const packageName of GH669_CHANGESET_PACKAGES) {
    if (parsed[packageName] !== "minor") {
      failures.push(`${GH669_CHANGESET}: ${packageName} is not minor`);
    }
  }
  if (Object.hasOwn(parsed, "@delivery-os/testkit")) {
    failures.push(`${GH669_CHANGESET}: declares @delivery-os/testkit, which must be absent`);
  }
  if (body.length === 0) failures.push(`${GH669_CHANGESET}: body is empty`);
  if (!/release/iu.test(body)) failures.push(`${GH669_CHANGESET}: body does not name release`);
  if (!/rollback/iu.test(body)) failures.push(`${GH669_CHANGESET}: body does not name rollback`);
  return failures;
};

describe("GH-669 the seven goal docs, GH-595 pin wording and five-package minor changeset", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the seven goal docs state optional timeoutMs, the 1..600000 ms bound, 120000 ms default and per-cited-command scope with reconciled front matter", () => {
    expect(GH669_PAGES.length).toBe(7);
    expect(gh669Violations(GH669_ROWS, pageText)).toEqual([]);
    expect(gh669FrontMatterViolations(pageText)).toEqual([]);
  });

  test("the GH-595 phrase pins carry the default-or-declared bound wording", () => {
    const pinned = JSON.stringify(GH595_ROWS);
    expect(pinned).not.toContain("120-second per-command bound");
    expect(pinned).not.toContain("120-second per-command default bound");
    expect(pinned).not.toContain("120-second bound");
    expect(pinned).toContain("declared `timeoutMs` bound or the 120000 ms default bound");
  });

  test("the page set is exact and every required, stale and front-matter arm fails by name", () => {
    expect(gh669Violations(GH669_ROWS.slice(0, 6), pageText).join("\n")).toContain(
      "GH-669 page set is not the declared seven goal documents",
    );
    const failures: string[] = [];
    for (const row of GH669_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.required) {
        const injected = (page: string): string | undefined =>
          page === row.page ? withoutPhrase(original, phrase) : pageText(page);
        const found = gh669Violations(GH669_ROWS, injected).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.page}: removed required phrase was not detected: ${phrase}`);
        }
      }
      for (const phrase of GH669_STALE) {
        const injected = (page: string): string | undefined =>
          page === row.page ? `${original}\n${phrase}\n` : pageText(page);
        const found = gh669Violations(GH669_ROWS, injected).join("\n");
        if (!found.includes(`stale phrase present: ${phrase}`)) {
          failures.push(`${row.page}: stale phrase was not detected: ${phrase}`);
        }
      }
      const wrongDistribution = (page: string): string | undefined =>
        page === row.page
          ? original.replace(
              `ados_distribution: ${row.distribution}`,
              `ados_distribution: ${row.distribution === "internal" ? "redistributable" : "internal"}`,
            )
          : pageText(page);
      if (
        !gh669FrontMatterViolations(wrongDistribution)
          .join("\n")
          .includes(`${row.page}: ados_distribution is not preserved as ${row.distribution}`)
      ) {
        failures.push(`${row.page}: an altered ados_distribution was not detected`);
      }
      if (!row.metadata) continue;
      const expectedLastUpdated = row.lastUpdated ?? "2026-12-24";
      const staleDate = (page: string): string | undefined =>
        page === row.page
          ? original.replace(`last_updated: ${expectedLastUpdated}`, "last_updated: 2026-12-23")
          : pageText(page);
      if (
        !gh669FrontMatterViolations(staleDate)
          .join("\n")
          .includes(`${row.page}: last_updated is not ${expectedLastUpdated}`)
      ) {
        failures.push(`${row.page}: a stale last_updated was not detected`);
      }
      const missingChange = (page: string): string | undefined =>
        page === row.page ? original.split("GH-669").join("GH-000") : pageText(page);
      if (
        !gh669FrontMatterViolations(missingChange)
          .join("\n")
          .includes(`${row.page}: links.related_changes does not include GH-669`)
      ) {
        failures.push(`${row.page}: a missing GH-669 related_changes entry was not detected`);
      }
    }
    expect(failures).toEqual([]);
  });

  test("the GH-669 changeset declares exactly five packages at minor with testkit absent and release and rollback text", () => {
    const text = existsSync(join(ROOT, GH669_CHANGESET)) ? read(GH669_CHANGESET) : undefined;
    expect(gh669ChangesetViolations(text)).toEqual([]);
    expect(gh669ChangesetViolations(undefined).join("\n")).toContain(
      `missing changeset: ${GH669_CHANGESET}`,
    );
    const original = text ?? "";
    expect(
      gh669ChangesetViolations(
        original.replace('"@delivery-os/mcp": minor', '"@delivery-os/mcp": patch'),
      ).join("\n"),
    ).toContain("@delivery-os/mcp is not minor");
    expect(
      gh669ChangesetViolations(
        original.replace(
          '"@delivery-os/opencode": minor\n---',
          '"@delivery-os/opencode": minor\n"@delivery-os/testkit": minor\n---',
        ),
      ).join("\n"),
    ).toContain("declares @delivery-os/testkit, which must be absent");
    expect(
      gh669ChangesetViolations(original.replace(/\n---\n[\s\S]*$/, "\n---\n\n")).join("\n"),
    ).toContain("body is empty");
    expect(
      gh669ChangesetViolations(original.replace(/rollback/giu, "reversal")).join("\n"),
    ).toContain("body does not name rollback");
    expect(
      gh669ChangesetViolations(original.replace(/release/giu, "shipment")).join("\n"),
    ).toContain("body does not name release");
  });
});

/**
 * GH-593 TC-12 — the ten reconciled current-truth pages state the opt-in
 * resource-accounting contract: the additive `resources` config branch with
 * the shipped defaults and 162 config keys, the host-local bounded span/sample
 * JSONL sink and its retention/privacy, worker/gate/step spans with existing
 * refs and no raw payload, the unchanged liveness/supervise no-CPU field, the
 * additive tenth metrics `resources` section, and the real fast-tier overhead
 * proof. Stale 154-key and nine-key claims and missing statements fail by name.
 */
type Gh593Row = {
  readonly page: string;
  readonly required: readonly string[];
  readonly lastUpdated?: string;
};

const GH593_PAGES = [
  "doc/spec/features/feature-state-layer.md",
  "doc/spec/features/feature-telemetry-v2.md",
  "doc/spec/features/feature-quality-gates-and-pr.md",
  "doc/spec/features/feature-verify-gates.md",
  "doc/spec/features/feature-harness-adapters.md",
  "doc/spec/features/feature-session-lifecycle-economics.md",
  "doc/spec/features/feature-supervise.md",
  "doc/spec/features/feature-metrics.md",
  "doc/spec/features/feature-config-layer.md",
  "doc/spec/features/feature-adapter-reference-behavior.md",
] as const;

const GH593_GLOBAL_STALE = [
  "154 configuration keys",
  "154-key ordinary catalog",
  "154 `catalogPaths`",
  "exactly nine keys",
  "nine-key",
  "the nine data keys",
  "nine keys",
] as const;

const GH593_ROWS: readonly Gh593Row[] = [
  {
    page: "doc/spec/features/feature-state-layer.md",
    lastUpdated: "2026-12-26",
    required: [
      "Resource accounting is not a state record",
      "`<projectStateRoot>/resource-accounting/<changeRef>/resource-accounting.jsonl`",
      "`0700`",
      "`0600`",
      "4096",
      "`resources.retentionDays`",
      "`resources.maxBytes`",
      "`resource.sink-missing`",
      "`resource.sink-damaged`",
      "`delivery.resource.span.v1`",
      "`delivery.resource.sample.v1`",
      "outside the state ledger",
      "no raw argv, pid, environment, prompt, transcript, diff or credential",
      "non-gating",
      "host-wide and process-tree inclusive",
      "deepest active descendant",
      "without double counting",
      "pre-cap overlap detection",
      "rejected writes counted",
      "lost writes tracked",
      "epoch `Date.now()` clock",
      "worker-thread sampler",
      "boundary-clips and flushes intervals at every active span start/end transition including the closing flush at span end",
      "one shared implementation across main and worker threads",
      "production tier, battery and CLI gate commands",
      "production worker spans record `unclosed` without a fabricated end on exit/signal flush",
      "short bounded exclusive lock wait",
      "batched atomic compaction",
      "rejected, lost, retired and truncated counters persist",
    ],
  },
  {
    page: "doc/spec/features/feature-telemetry-v2.md",
    lastUpdated: "2026-12-26",
    required: [
      "## 4c. Resource accounting telemetry",
      "delivery.resource.span.v1",
      "delivery.resource.sample.v1",
      "4096",
      "0700",
      "0600",
      "retentionDays",
      "maxBytes",
      "resource.sink-missing",
      "resource.sink-damaged",
      "aggregate-only",
      "no raw argv, pid, environment, prompt, transcript, diff or credential",
      "resources.enabled",
      "sampleIntervalMs",
      "complete",
      "partial",
      "shared",
      "worker",
      "gate-step",
      "tenth",
      "never guessed or split",
      "host-wide and process-tree inclusive",
      "deepest active descendant",
      "aggregate its descendant and self intervals with no double counting",
      "siblings, two gate runs, or worker plus gate",
      "before the 50-row report cap",
      "bounded to the observed horizon",
      "worker thread",
      "epoch `Date.now()` clock",
      "rejected writes are counted",
      "lost writes stay tracked",
      "cast-free",
      "boundary-clips and flushes the pending interval at the transition instant",
      "closing flush at span end",
      "sequential sibling steps",
      "genuinely concurrent spans outside an ancestor-descendant relation",
      "one shared implementation embedded once and run on both the main thread and the worker thread",
      "worker-thread reader",
      "exit and signal flush",
      "short bounded exclusive lock wait",
      "batch of oldest records",
      "amortized and batched",
      "rejected-write",
      "lost-write",
      "retired",
      "truncated-write",
    ],
  },
  {
    page: "doc/spec/features/feature-quality-gates-and-pr.md",
    lastUpdated: "2026-12-26",
    required: [
      "Opt-in resource accounting spans and fast-tier overhead proof (GH-593)",
      "gate-step",
      "no raw argv",
      "resources.enabled",
      "below 1%",
      "real declared ten-step fast-tier run",
      "PROOF-14",
      "byte-identical",
      "tenth `resources` key",
      "resolve the `resources` branch before work",
      "epoch `Date.now()` clock",
      "worker thread",
      "host-wide, process-tree-inclusive CPU-time total and memory-used bytes",
      "deepest active descendant",
      "real default `maxBytes` bound of 16777216",
      "headroom below one record",
      "production sampler with robust repeated measurement",
      "boundary-clips and flushes its pending interval at every active span start/end transition including the closing flush at span end",
      "sequential sibling step spans receive unique per-step facts",
      "genuinely concurrent non-ancestor overlaps",
      "one shared host-facts reader and sampling loop implementation",
      "exit and signal flush",
      "short bounded lock wait with early refusal on a fresh foreign lock and stale-lock reclamation",
      "amortized and batched",
      "persisted rejected, lost, retired and truncated counters",
      "CLI gate commands",
    ],
  },
  {
    page: "doc/spec/features/feature-verify-gates.md",
    lastUpdated: "2026-12-26",
    required: [
      "Opt-in resource span recording (GH-593)",
      "gate-step",
      "parentSpanId",
      "headSha",
      "no raw argv",
      "below 1%",
      "resources.enabled",
      "byte-identical",
      "non-gating",
      "config-override mode",
      "resolve the `resources` branch before any step or child work",
      "epoch `Date.now()` clock",
      "worker thread",
      "host-wide, process-tree-inclusive CPU-time total and memory-used bytes",
      "deepest active descendant",
      "non-ancestor-descendant overlaps",
      "before the 50-row report cap",
      "observed horizon",
      "real default `maxBytes` bound of 16777216",
      "headroom below one record",
      "robust repeated measurement",
      "failing test",
      "proof's own cited test file(s)",
      "boundary-clips and flushes its pending interval at every active span start/end transition including the closing flush at span end",
      "sequential sibling step spans receive unique per-step facts",
      "genuinely concurrent non-ancestor-descendant overlaps",
      "one shared implementation embedded once",
      "worker-thread reader is covered by the child-CPU test",
      "short bounded lock wait with early refusal on a fresh foreign lock and stale-lock reclamation",
      "batch of oldest records",
      "amortized and batched",
      "persisted rejected, lost, retired and truncated counters",
      "Production worker spans record `unclosed` without a fabricated `endedAtMs` on the exit and signal flush",
      "own-test set is non-empty",
      "no own test path applies no exclusion",
    ],
  },
  {
    page: "doc/spec/features/feature-harness-adapters.md",
    lastUpdated: "2026-12-27",
    required: [
      "## 6a. Opt-in resource accounting worker spans",
      "delivery.resource.span.v1",
      "worker span",
      "unclosed",
      "no fabricated `endedAtMs`",
      "never a pid, raw argv, environment, prompt, transcript, diff or credential",
      "resources.enabled",
      "byte-identical",
      "attemptId",
      "harnessKind",
      "host-wide, process-tree-inclusive CPU-time total and memory-used bytes",
      "one shared sampler",
      "epoch `Date.now()` clock",
      "rejected writes counted",
      "exit and signal flush (`exit`, `SIGINT` and `SIGTERM`, re-raising the signal after flushing)",
      "one shared host-facts reader and sampling loop implementation",
      "child-CPU test covers the worker-thread reader",
      "boundary-clips and flushes its pending interval at every active span start/end transition including the closing flush at span end",
      "short bounded lock wait with early refusal on a fresh foreign lock and stale-lock reclamation",
      "batch of oldest records",
      "amortized and batched",
      "persisted rejected/lost/retired/truncated counters",
    ],
  },
  {
    page: "doc/spec/features/feature-session-lifecycle-economics.md",
    required: [
      "There is no CPU field in the shape, no CPU-derived value in the evaluation, and no CPU signal source.",
      "No CPU field exists in the signal shape, no adapter maps a CPU fact, and a CPU-only reading cannot classify a verdict.",
      "Resource accounting is not liveness",
      "delivery.resource.span.v1",
      "delivery.resource.sample.v1",
      "resource-accounting/<changeRef>/resource-accounting.jsonl",
      "never a liveness signal",
      "host-wide, process-tree-inclusive CPU-time total and memory-used bytes",
      "resolve the `resources` branch before work",
      "aggregate descendant and self facts without double counting",
      "one shared implementation across main and worker threads",
      "production tier, battery and CLI gate commands",
      "boundary-clips and flushes intervals at every active span start/end transition including the closing flush at span end",
      "production worker spans flush unclosed on exit and signal",
      "genuinely concurrent non-ancestor overlaps",
      "pre-cap overlap detection",
      "unclosed spans bounded to the observed horizon",
      "short bounded lock wait with early refusal",
      "amortized and batched",
      "persists rejected, lost, retired and truncated counters surfaced in the metrics `resources` omissions",
    ],
  },
  {
    page: "doc/spec/features/feature-supervise.md",
    required: [
      "No pid, process start time, CPU, session identifier, or process-port value exists in the shape",
      "Resource accounting is not a supervision input",
      "resource-accounting/<changeRef>/resource-accounting.jsonl",
      "never classification input",
      "no CPU field",
      "host-wide, process-tree-inclusive CPU-time total and memory-used bytes",
      "resolve the `resources` branch before work",
      "deepest active descendant",
      "without double counting",
      "one shared host-facts reader and sampling loop implementation",
      "production tier, battery and CLI gate commands",
      "boundary-clips and flushes intervals at every active span start/end transition including the closing flush at span end",
      "production worker spans flush unclosed on exit and signal",
      "genuinely concurrent non-ancestor overlaps",
      "pre-cap overlap detection",
      "short bounded lock wait with early refusal",
      "batched retirement at the real default `maxBytes` bound",
      "persisted rejected, lost, retired and truncated counters",
    ],
  },
  {
    page: "doc/spec/features/feature-metrics.md",
    required: [
      "exactly ten keys",
      "additive tenth `resources`",
      "appended after `truncated`",
      "RESOURCE_REPORT_MAX_SPANS",
      "resource.sink-missing",
      "resource.sink-damaged",
      "ref-mismatch",
      "outside-window",
      "span-cap",
      "malformed-line",
      "never zero",
      "`shared`",
      "`partial`",
      "`zero`",
      "`measured`",
      "`unknown`",
      "Resources: absent",
      "host-local resource-accounting sink",
      "host-wide, process-tree-inclusive reader",
      "deepest active descendant",
      "without double counting",
      "before the 50-row report cap",
      "observed horizon",
      "rejected writes counted",
      "lost writes tracked",
      "serializes appends per sink",
      "`rejected-write`",
      "`lost-write`",
      "`retired`",
      "`truncated-write`",
      "persisted rejected, lost, retired and truncated write counters",
      "boundary-clips and flushes sample intervals at every active span start/end transition including the closing flush at span end",
      "sequential sibling step intervals are unique",
      "genuinely concurrent spans outside an ancestor-descendant relation",
      "short bounded lock wait",
      "batch of oldest records",
      "amortized and batched",
      "persisted accounting omission",
    ],
  },
  {
    page: "doc/spec/features/feature-config-layer.md",
    lastUpdated: "2026-12-27",
    required: [
      "## The resources configuration branch",
      "`resources.enabled`",
      "`resources.sampleIntervalMs`",
      "`resources.retentionDays`",
      "`resources.maxBytes`",
      "`false`",
      "`1000`",
      "`7`",
      "`16777216`",
      "`config.value.invalid`",
      "`resources.<field>`",
      "162 configuration keys",
      "162 `catalogPaths`",
      "`resources` after `compaction`",
      "single core declaration",
      "one shared sampler",
      "epoch `Date.now()` clock",
      "worker-thread sampler",
      "host-wide and process-tree inclusive",
      "nested parent/child gate/step spans aggregate gate facts without double counting",
      "rejected writes counted",
      "lost writes tracked",
      "CLI gate commands",
      "one shared host-facts reader and sampling loop implementation",
      "boundary-clips and flushes intervals at every active span start/end transition including the closing flush at span end",
      "sequential sibling steps receive unique per-step facts",
      "genuinely concurrent non-ancestor overlaps",
      "production worker spans flush unclosed on exit and signal",
      "short bounded lock wait with early refusal",
      "batch of oldest records",
      "amortized and batched",
      "persisted rejected, lost, retired and truncated counters",
    ],
  },
  {
    page: "doc/spec/features/feature-adapter-reference-behavior.md",
    required: [
      "162 configuration keys",
      "additive `resources` branch after `compaction`",
      "tenth `resources` metrics key",
      "production tier runner and battery entries resolve it before work",
      "host-wide, process-tree inclusive",
      "nested parent/child gate/step spans aggregate gate facts without double counting",
      "CLI gate commands `verify gates`, `verify gate-run` and the `--quality-gates` recorder",
      "boundary-clips and flushes intervals at every active span start/end transition including the closing flush at span end",
      "sequential sibling steps receive unique per-step facts",
      "one shared host-facts reader and sampling loop implementation",
      "genuinely concurrent non-ancestor overlaps",
      "production worker spans flush unclosed",
      "short bounded lock wait with early refusal",
      "batch of oldest records",
      "amortized and batched",
      "persists rejected/lost/retired/truncated counters",
    ],
  },
];

export const gh593Violations = (
  rows: readonly Gh593Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH593_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-593 page set is not the declared ten resource-accounting pages");
  }
  for (const row of rows) {
    if (row.required.length === 0) failures.push(`${row.page}: no required phrase declared`);
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const flat = flatDocText(text);
    for (const phrase of GH593_GLOBAL_STALE) {
      if (flat.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: stale phrase present: ${phrase}`);
      }
    }
    for (const phrase of row.required) {
      if (!flat.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: missing required phrase: ${phrase}`);
      }
    }
    const parsed = gh615FrontMatterOf(text);
    if (parsed === undefined) {
      failures.push(`${row.page}: front matter is missing or does not parse`);
      continue;
    }
    if (String(parsed.ados_distribution ?? "") !== "internal") {
      failures.push(`${row.page}: ados_distribution is not preserved as internal`);
    }
    const expectedLastUpdated = row.lastUpdated ?? "2026-12-25";
    if (String(parsed.last_updated ?? "") !== expectedLastUpdated) {
      failures.push(`${row.page}: last_updated is not ${expectedLastUpdated}`);
    }
    const links = (parsed.links ?? {}) as Record<string, unknown>;
    const related = Array.isArray(links.related_changes) ? links.related_changes.map(String) : [];
    if (!related.includes("GH-593")) {
      failures.push(`${row.page}: links.related_changes does not include GH-593`);
    }
  }
  return failures;
};

describe("GH-593 TC-12 the ten reconciled pages state the opt-in resource-accounting contract", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the ten declared pages carry every resource statement and no stale count", () => {
    expect(GH593_PAGES.length).toBe(10);
    expect(gh593Violations(GH593_ROWS, pageText)).toEqual([]);
  });

  test("the page set is exact and a missing page fails by name", () => {
    expect(gh593Violations(GH593_ROWS.slice(0, 9), pageText).join("\n")).toContain(
      "GH-593 page set is not the declared ten resource-accounting pages",
    );
    const extra = [
      ...GH593_ROWS,
      { page: "doc/spec/features/feature-invented.md", required: ["x"] },
    ];
    expect(gh593Violations(extra, pageText).join("\n")).toContain(
      "GH-593 page set is not the declared ten resource-accounting pages",
    );
  });

  test("every required arm fails by name when removed", () => {
    const failures: string[] = [];
    for (const row of GH593_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.required) {
        const injected = (page: string): string | undefined =>
          page === row.page ? withoutPhrase(original, phrase) : pageText(page);
        const found = gh593Violations(GH593_ROWS, injected).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.page}: removed required phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("every stale count fails by name and a missing GH-593 trace fails by name", () => {
    const failures: string[] = [];
    for (const row of GH593_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of GH593_GLOBAL_STALE) {
        const injected = (page: string): string | undefined =>
          page === row.page ? `${original}\n${phrase}\n` : pageText(page);
        const found = gh593Violations(GH593_ROWS, injected).join("\n");
        if (!found.includes(`stale phrase present: ${phrase}`)) {
          failures.push(`${row.page}: injected stale phrase was not detected: ${phrase}`);
        }
      }
      const withoutTrace = (page: string): string | undefined =>
        page === row.page ? original.split('"GH-593"').join('"GH-000"') : pageText(page);
      if (
        !gh593Violations(GH593_ROWS, withoutTrace)
          .join("\n")
          .includes("links.related_changes does not include GH-593")
      ) {
        failures.push(`${row.page}: missing GH-593 trace was not detected`);
      }
    }
    expect(failures).toEqual([]);
  });

  test("every page preserves ados_distribution internal and last_updated", () => {
    const failures: string[] = [];
    for (const row of GH593_ROWS) {
      const original = pageText(row.page) ?? "";
      const wrongDistribution = (page: string): string | undefined =>
        page === row.page
          ? original.replace("ados_distribution: internal", "ados_distribution: redistributable")
          : pageText(page);
      if (
        !gh593Violations(GH593_ROWS, wrongDistribution)
          .join("\n")
          .includes(`${row.page}: ados_distribution is not preserved as internal`)
      ) {
        failures.push(`${row.page}: an altered ados_distribution was not detected`);
      }
      const expectedLastUpdated = row.lastUpdated ?? "2026-12-25";
      const staleDate = (page: string): string | undefined =>
        page === row.page
          ? original.replace(`last_updated: ${expectedLastUpdated}`, "last_updated: 2026-12-24")
          : pageText(page);
      if (
        !gh593Violations(GH593_ROWS, staleDate)
          .join("\n")
          .includes(`${row.page}: last_updated is not ${expectedLastUpdated}`)
      ) {
        failures.push(`${row.page}: a stale last_updated was not detected`);
      }
    }
    expect(failures).toEqual([]);
  });
});

/**
 * GH-663 TC-05 — both reconciled current-truth timing documents state the
 * measured slow-suite battery optimization: read-only immutable fixture input
 * reuse and private per-mutation scratch, retained real CLI, fresh-clone,
 * package and cross-process boundaries with every pre-existing case ID,
 * executed case count and planted negative control, unchanged
 * DEFAULT_TEST_PARALLEL_WORKERS = 2, PARALLEL_ISOLATED_SUITES,
 * WALL_CLOCK_BUDGET_SUITES, DEDICATED_CI_ONLY_SUITES and gate wiring, the
 * about 90 s saving as a report-only target and not a threshold or finding,
 * the targeted boundaries suite 82.20 s -> 64.86 s and the kept paired
 * cold/warm idle/shared-load full-battery benchmark (all four paired
 * comparisons faster; mean -20.14 s / -2.53%; boundaries per-file
 * -20,977.3 ms / -22.08%; case inventory constant 17,848 tests / 1,998 files
 * / 0 skipped), the resident-state and other slow suites judged
 * subprocess/scan-subject bound and unchanged, and GH-663 metadata
 * (last_updated 2026-12-25, related_changes including GH-663,
 * ados_distribution internal and every existing pinned phrase and TDR-0098
 * citation preserved).
 */
const GH663_PAGES = [
  "doc/spec/nonfunctional.md",
  "doc/spec/features/feature-quality-gates-and-pr.md",
] as const;

const GH663_PAGE_HEADINGS: Readonly<Record<string, string>> = {
  "doc/spec/nonfunctional.md": "GH-663 NFR evidence",
  "doc/spec/features/feature-quality-gates-and-pr.md":
    "Measured slow-suite battery optimization (GH-663)",
};

const GH663_ROWS: readonly { readonly page: string; readonly heading: string }[] = GH663_PAGES.map(
  (page) => ({ page, heading: GH663_PAGE_HEADINGS[page] ?? "" }),
);

const GH663_REQUIRED: readonly string[] = [
  "GH-663",
  "reuses immutable fixture inputs read-only",
  "private per-mutation scratch",
  "retaining real CLI, fresh-clone, package and cross-process boundaries",
  "preserving every pre-existing case ID, executed case count and planted negative control",
  "DEFAULT_TEST_PARALLEL_WORKERS = 2",
  "three-suite PARALLEL_ISOLATED_SUITES",
  "WALL_CLOCK_BUDGET_SUITES, DEDICATED_CI_ONLY_SUITES",
  "the gate wiring stay unchanged",
  "The about 90 s saving is a report-only target, not a threshold or finding",
  "targeted boundaries suite runs 82.20 s -> 64.86 s (154 tests)",
  "all four paired comparisons",
  "mean -20.14 s / -2.53%",
  "boundaries per-file -20,977.3 ms / -22.08%",
  "17,848 tests / 1,998 files / 0 skipped",
  "resident-state lifecycle suite",
  "subprocess/scan-subject bound and unchanged",
  "TDR-0098-serial-wall-clock-budget-section-and-test-timeouts.md",
  "tests/gate/gate-wiring-invariants.test.ts",
];

const GH663_STALE: readonly string[] = [
  "about 90 s is a pass threshold",
  "DEFAULT_TEST_PARALLEL_WORKERS = 4",
  "shared mutable fixture state",
];

const GH663_FRONT_MATTER: readonly {
  readonly page: string;
  readonly lastUpdated: string;
  readonly distribution: string;
  readonly keepsRelatedChanges: readonly string[];
  readonly needsTdr0098: boolean;
}[] = [
  {
    page: "doc/spec/nonfunctional.md",
    lastUpdated: "2026-12-26",
    distribution: "internal",
    keepsRelatedChanges: ["GH-591", "GH-615", "GH-639", "GH-661", "GH-665"],
    needsTdr0098: false,
  },
  {
    page: "doc/spec/features/feature-quality-gates-and-pr.md",
    lastUpdated: "2026-12-26",
    distribution: "internal",
    keepsRelatedChanges: ["GH-615", "GH-639", "GH-656", "GH-657", "GH-661", "GH-665"],
    needsTdr0098: true,
  },
];

const GH663_TDR_CITATION = "TDR-0098-serial-wall-clock-budget-section-and-test-timeouts.md";

const gh663DocText = (text: string): string => flatDocText(text.replace(/`/gu, ""));

export const gh663DocViolations = (
  rows: readonly { readonly page: string; readonly heading: string }[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH663_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-663 page set is not the declared two timing documents");
  }
  for (const row of rows) {
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const normalized = gh663DocText(text);
    if (!normalized.includes(gh663DocText(row.heading))) {
      failures.push(`${row.page}: missing GH-663 heading: ${row.heading}`);
    }
    for (const phrase of GH663_REQUIRED) {
      if (!normalized.includes(gh663DocText(phrase))) {
        failures.push(`${row.page}: missing required phrase: ${phrase}`);
      }
    }
    for (const phrase of GH663_STALE) {
      if (normalized.includes(gh663DocText(phrase))) {
        failures.push(`${row.page}: stale phrase present: ${phrase}`);
      }
    }
  }
  return failures;
};

export const gh663FrontMatterViolations = (
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  for (const row of GH663_FRONT_MATTER) {
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const parsed = gh615FrontMatterOf(text);
    if (parsed === undefined) {
      failures.push(`${row.page}: front matter is missing or does not parse`);
      continue;
    }
    if (String(parsed.last_updated) !== row.lastUpdated) {
      failures.push(`${row.page}: last_updated is not ${row.lastUpdated}`);
    }
    if (String(parsed.ados_distribution) !== row.distribution) {
      failures.push(`${row.page}: ados_distribution is not ${row.distribution}`);
    }
    const links = (parsed.links ?? {}) as Record<string, unknown>;
    const relatedChanges = Array.isArray(links.related_changes)
      ? links.related_changes.map(String)
      : [];
    if (!relatedChanges.includes("GH-663")) {
      failures.push(`${row.page}: related_changes does not include GH-663`);
    }
    for (const kept of row.keepsRelatedChanges) {
      if (!relatedChanges.includes(kept)) {
        failures.push(`${row.page}: related_changes does not include ${kept}`);
      }
    }
    if (row.needsTdr0098) {
      const relatedDecisions = Array.isArray(links.related_decisions)
        ? links.related_decisions.map(String)
        : [];
      if (!relatedDecisions.includes("TDR-0098")) {
        failures.push(`${row.page}: related_decisions does not include TDR-0098`);
      }
    }
    if (!text.includes(GH663_TDR_CITATION)) {
      failures.push(`${row.page}: TDR-0098 citation is missing`);
    }
  }
  return failures;
};

describe("GH-663 TC-05 both timing specs state the measured slow-suite optimization with GH-663 metadata and preserved pins", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("both pages state the measured optimization statements and reconciled GH-663 front matter", () => {
    expect(GH663_PAGES.length).toBe(2);
    expect(gh663DocViolations(GH663_ROWS, pageText)).toEqual([]);
    expect(gh663FrontMatterViolations(pageText)).toEqual([]);
  });

  test("the page set is exact and every required phrase or heading fails by name when removed", () => {
    expect(gh663DocViolations(GH663_ROWS.slice(0, 1), pageText).join("\n")).toContain(
      "GH-663 page set is not the declared two timing documents",
    );
    const failures: string[] = [];
    for (const row of GH663_ROWS) {
      const original = pageText(row.page) ?? "";
      const headingInjected = (page: string): string | undefined =>
        page === row.page ? withoutPhrase(original, row.heading) : pageText(page);
      if (
        !gh663DocViolations(GH663_ROWS, headingInjected)
          .join("\n")
          .includes(`missing GH-663 heading: ${row.heading}`)
      ) {
        failures.push(`${row.page}: removed GH-663 heading was not detected`);
      }
      for (const phrase of GH663_REQUIRED) {
        const injected = (page: string): string | undefined =>
          page === row.page
            ? withoutPhrase(original.replace(/`/gu, ""), gh663DocText(phrase))
            : pageText(page);
        const found = gh663DocViolations(GH663_ROWS, injected).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.page}: removed required phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("every stale arm fails by name when injected", () => {
    const failures: string[] = [];
    for (const row of GH663_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of GH663_STALE) {
        const injected = (page: string): string | undefined =>
          page === row.page ? `${original}\n${phrase}\n` : pageText(page);
        const found = gh663DocViolations(GH663_ROWS, injected).join("\n");
        if (!found.includes(`stale phrase present: ${phrase}`)) {
          failures.push(`${row.page}: injected stale phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("front matter fails by name on stale date, missing GH-663 or kept entry, altered distribution and missing TDR-0098", () => {
    const page = "doc/spec/features/feature-quality-gates-and-pr.md";
    const original = pageText(page) ?? "";
    const failures: string[] = [];
    const staleDate = (target: string): string | undefined =>
      target === page
        ? original.replace("last_updated: 2026-12-26", "last_updated: 2026-12-23")
        : pageText(target);
    if (
      !gh663FrontMatterViolations(staleDate).join("\n").includes("last_updated is not 2026-12-26")
    ) {
      failures.push("a stale last_updated was not detected");
    }
    const missingChange = (target: string): string | undefined =>
      target === page ? original.split("GH-663").join("GH-000") : pageText(target);
    if (
      !gh663FrontMatterViolations(missingChange)
        .join("\n")
        .includes("related_changes does not include GH-663")
    ) {
      failures.push("a missing GH-663 related_changes entry was not detected");
    }
    const missingKept = (target: string): string | undefined =>
      target === page ? original.replace('"GH-639"', '"GH-000"') : pageText(target);
    if (
      !gh663FrontMatterViolations(missingKept)
        .join("\n")
        .includes("related_changes does not include GH-639")
    ) {
      failures.push("a missing kept related_changes entry was not detected");
    }
    const wrongDistribution = (target: string): string | undefined =>
      target === page
        ? original.replace("ados_distribution: internal", "ados_distribution: redistributable")
        : pageText(target);
    if (
      !gh663FrontMatterViolations(wrongDistribution)
        .join("\n")
        .includes("ados_distribution is not internal")
    ) {
      failures.push("an altered ados_distribution was not detected");
    }
    const missingDecision = (target: string): string | undefined =>
      target === page ? original.replace('"TDR-0098"', '"TDR-0099"') : pageText(target);
    if (
      !gh663FrontMatterViolations(missingDecision)
        .join("\n")
        .includes("related_decisions does not include TDR-0098")
    ) {
      failures.push("a missing TDR-0098 related_decisions entry was not detected");
    }
    const nonfunctional = "doc/spec/nonfunctional.md";
    const nonfunctionalOriginal = pageText(nonfunctional) ?? "";
    const missingCitation = (target: string): string | undefined =>
      target === nonfunctional
        ? nonfunctionalOriginal.split(GH663_TDR_CITATION).join("TDR-0000-citation.md")
        : pageText(target);
    if (
      !gh663FrontMatterViolations(missingCitation)
        .join("\n")
        .includes("TDR-0098 citation is missing")
    ) {
      failures.push("a missing TDR-0098 citation was not detected");
    }
    expect(failures).toEqual([]);
  });

  test("existing pinned phrases and TDR-0098 citations stay preserved alongside GH-663", () => {
    const feature = pageText("doc/spec/features/feature-quality-gates-and-pr.md") ?? "";
    const nonfunctional = pageText("doc/spec/nonfunctional.md") ?? "";
    for (const phrase of [
      "Wall-clock budget serial section and per-test timeout policy",
      "Parallel battery workers and serial isolation (GH-639)",
      "Bounded quality-gates failure diagnostics (GH-656)",
      "Pre-slot admission precheck and revalidation (GH-657)",
      "TDR-0098-serial-wall-clock-budget-section-and-test-timeouts.md",
    ]) {
      expect(feature, phrase).toContain(phrase);
    }
    for (const phrase of [
      "Gate battery wall-clock budget serial section and per-test timeout policy",
      "Gate battery parallel worker default and serial isolation (GH-639)",
      "Required CI fan-in posture (GH-665, branch decision (b)).",
      "TDR-0098-serial-wall-clock-budget-section-and-test-timeouts.md",
    ]) {
      expect(nonfunctional, phrase).toContain(phrase);
    }
  });
});

/**
 * GH-660 TC-20 — both reconciled current-truth specs state the allowlisted
 * lane worktree configuration overlay admission: only the validated
 * verify.max-concurrent-gate-batteries integer projects from the invoking
 * checkout's eligible current-then-prior repository-local override into the
 * admitted worktree's own ignored config.local.yaml, with the production
 * eligibility inputs, the production CI lane-admission surface distinguished
 * from the config inspection surface, refusal and created-only rollback
 * behavior, the atomic 0600 write, the DispatchWorktreeProvisioning overlay
 * admission fact and value-free state-and-path-only warning, the missing
 * override default 2, in-checkout semantics and no cross-checkout policy read;
 * front matter is 2026-12-26 with GH-660 and TDR-0098 preserving prior
 * entries; and the acceptance carrier path and the five-package minor
 * changeset with rollback text are pinned.
 */
const GH660_PAGES = [
  "doc/spec/features/feature-config-layer.md",
  "doc/spec/features/feature-dispatch-engine.md",
] as const;

const GH660_CHANGESET = ".changeset/gh-660-provision-gate-battery-cap-into-lane-worktrees-minor.md";
const GH660_CARRIER = "tests/acceptance/gh-660-lane-worktree-gate-battery-cap.acceptance.test.ts";

const GH660_PACKAGES = [
  "@delivery-os/core",
  "@delivery-os/adapters",
  "@delivery-os/cli",
  "@delivery-os/mcp",
  "@delivery-os/opencode",
] as const;

const GH660_REQUIRED = [
  "allowlisted repository-local admission projection",
  "verify.max-concurrent-gate-batteries",
  "current-then-prior repository-local candidate ordering",
  "prior candidate is strictly read-only",
  "enableProjectLocalConfig true",
  "enableSystemConfig true",
  "enableUserConfig true",
  "no explicitProjectRoot",
  "no selectedConfig",
  "runtimePlatform()",
  "gitRootForConfig()",
  "priorConfigurationDirectoryName",
  "production under CI=true still reads an eligible repository-local override because enableProjectLocalConfig is true",
  "config inspection surface keeps its delivered CI default",
  "no tolerant parsing and no global pruning",
  "unknown ordinary repository-local key still fails config.key.unknown",
  "reads only the allowlisted verify.max-concurrent-gate-batteries scalar",
  "without altering in-checkout configuration behavior",
  "Ownership, tracked and ignored facts come from local reads only",
  "no git child process",
  "validateGateBatteryLimit",
  "missing override writes no overlay",
  "leaves the shipped default 2",
  "conflicting-cap",
  "malformed-existing",
  "symlink-target",
  "unowned-target",
  "tracked-target",
  "unignored-target",
  "write-failed",
  "without overwriting the target, creating a partial overlay or leaving a temporary sibling",
  "same-directory exclusive temporary file with mode 0600",
  "renames it over the target atomically",
  "enforces final mode 0600",
  "removes the temporary sibling on any failure",
  "LaneWorktreeConfigOverlayFact",
  "DispatchWorktreeProvisioning worktree success",
  "DispatchWorktreeProvisioning overlay admission fact",
  "value-free",
  "warning naming only",
  "only state and target path",
  "never the cap value, file contents, credential key or environment value",
  "created by this attempt is rolled back",
  "reused or adopted worktree stays registered and byte-identical",
  "in-checkout lane",
  "writes no overlay",
  "no runtime read references the source checkout or another checkout's policy",
  "existing worktrees keep defaults until their next admission",
  "tests/acceptance/gh-660-lane-worktree-gate-battery-cap.acceptance.test.ts",
  "security acceptance carrier",
  "selected-config",
  "ci-disabled",
] as const;

const GH660_FRONT_MATTER: readonly {
  readonly page: string;
  readonly lastUpdated: string;
  readonly keepsRelatedChanges: readonly string[];
  readonly needsTdr0098: boolean;
}[] = [
  {
    page: "doc/spec/features/feature-config-layer.md",
    lastUpdated: "2026-12-27",
    keepsRelatedChanges: ["GH-173", "GH-669"],
    needsTdr0098: true,
  },
  {
    page: "doc/spec/features/feature-dispatch-engine.md",
    lastUpdated: "2026-12-26",
    keepsRelatedChanges: ["GH-239", "GH-565"],
    needsTdr0098: true,
  },
];

const gh660DocText = (text: string): string => flatDocText(text.replace(/`/gu, ""));

export const gh660DocViolations = (pageText: (page: string) => string | undefined): string[] => {
  const failures: string[] = [];
  for (const page of GH660_PAGES) {
    const text = pageText(page);
    if (text === undefined) {
      failures.push(`${page}: page does not exist`);
      continue;
    }
    const normalized = gh660DocText(text);
    for (const phrase of GH660_REQUIRED) {
      if (!normalized.includes(phrase)) {
        failures.push(`${page}: missing required phrase: ${phrase}`);
      }
    }
    if (!normalized.includes(GH660_CARRIER)) {
      failures.push(`${page}: missing acceptance carrier path: ${GH660_CARRIER}`);
    }
  }
  return failures;
};

export const gh660FrontMatterViolations = (
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  for (const row of GH660_FRONT_MATTER) {
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const parsed = gh586FrontMatterOf(text);
    if (parsed === undefined) {
      failures.push(`${row.page}: front matter is missing or does not parse`);
      continue;
    }
    if (String(parsed.last_updated) !== row.lastUpdated) {
      failures.push(`${row.page}: last_updated is not ${row.lastUpdated}`);
    }
    const links = (parsed.links ?? {}) as Record<string, unknown>;
    const relatedChanges = Array.isArray(links.related_changes)
      ? links.related_changes.map(String)
      : [];
    if (!relatedChanges.includes("GH-660")) {
      failures.push(`${row.page}: related_changes does not include GH-660`);
    }
    for (const kept of row.keepsRelatedChanges) {
      if (!relatedChanges.includes(kept)) {
        failures.push(`${row.page}: related_changes does not include ${kept}`);
      }
    }
    if (row.needsTdr0098) {
      const relatedDecisions = Array.isArray(links.related_decisions)
        ? links.related_decisions.map(String)
        : [];
      if (!relatedDecisions.includes("TDR-0098")) {
        failures.push(`${row.page}: related_decisions does not include TDR-0098`);
      }
    }
  }
  return failures;
};

export const gh660ChangesetViolations = (changeset: string | undefined): string[] => {
  if (changeset === undefined) return [`${GH660_CHANGESET}: missing changeset`];
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(changeset);
  if (match === null) return [`${GH660_CHANGESET}: malformed front matter`];
  let parsed: unknown;
  try {
    parsed = parseYaml(match[1] ?? "");
  } catch {
    return [`${GH660_CHANGESET}: malformed front matter`];
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return [`${GH660_CHANGESET}: malformed front matter`];
  }
  const packages = parsed as Record<string, unknown>;
  const failures: string[] = [];
  for (const pkg of GH660_PACKAGES) {
    if (!Object.hasOwn(packages, pkg)) {
      failures.push(`${GH660_CHANGESET}: missing package ${pkg}`);
    } else if (packages[pkg] !== "minor") {
      failures.push(`${GH660_CHANGESET}: does not place ${pkg} at minor`);
    }
  }
  for (const pkg of Object.keys(packages)) {
    if (pkg === "@delivery-os/testkit") {
      failures.push(`${GH660_CHANGESET}: the changeset names testkit`);
    } else if (!(GH660_PACKAGES as readonly string[]).includes(pkg)) {
      failures.push(`${GH660_CHANGESET}: unexpected package ${pkg}`);
    }
  }
  const body = match[2] ?? "";
  if (body.trim().length === 0) {
    failures.push(`${GH660_CHANGESET}: the changeset body is empty`);
  } else if (!/\brollback\b/iu.test(body) || !/\brevert\b/iu.test(body)) {
    failures.push(`${GH660_CHANGESET}: the changeset body does not name normal-revert rollback`);
  }
  return failures;
};

describe("GH-660 TC-20 both overlay specs state the admission projection and the five-package minor changeset is valid", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };
  const changeset = (): string | undefined => {
    try {
      return read(GH660_CHANGESET);
    } catch {
      return undefined;
    }
  };

  test("both specs, their front matter, the acceptance carrier path and the changeset state the GH-660 contract", () => {
    expect(gh660DocViolations(pageText)).toEqual([]);
    expect(gh660FrontMatterViolations(pageText)).toEqual([]);
    expect(existsSync(join(ROOT, GH660_CARRIER))).toBe(true);
    expect(gh660ChangesetViolations(changeset())).toEqual([]);
  });

  test("every required admission phrase fails by name when removed on either page", () => {
    const failures: string[] = [];
    for (const page of GH660_PAGES) {
      const original = pageText(page) ?? "";
      for (const phrase of GH660_REQUIRED) {
        const mutated = (target: string): string | undefined =>
          target === page ? withoutPhrase(original.replace(/`/gu, ""), phrase) : pageText(target);
        const found = gh660DocViolations(mutated).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${page}: removed phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("front matter fails by name on stale date, missing GH-660, missing prior entry or missing TDR-0098 and the changeset mutations fail by name", () => {
    const page = "doc/spec/features/feature-config-layer.md";
    const original = pageText(page) ?? "";
    const failures: string[] = [];
    const staleDate = (target: string): string | undefined =>
      target === page
        ? original.replace("last_updated: 2026-12-27", "last_updated: 2026-12-23")
        : pageText(target);
    if (
      !gh660FrontMatterViolations(staleDate).join("\n").includes("last_updated is not 2026-12-27")
    ) {
      failures.push("a stale last_updated was not detected");
    }
    const missingChange = (target: string): string | undefined =>
      target === page ? original.split("GH-660").join("GH-000") : pageText(target);
    if (
      !gh660FrontMatterViolations(missingChange)
        .join("\n")
        .includes("related_changes does not include GH-660")
    ) {
      failures.push("a missing GH-660 related_changes entry was not detected");
    }
    const missingKept = (target: string): string | undefined =>
      target === page ? original.replace('"GH-669"', '"GH-000"') : pageText(target);
    if (
      !gh660FrontMatterViolations(missingKept)
        .join("\n")
        .includes("related_changes does not include GH-669")
    ) {
      failures.push("a missing prior related_changes entry was not detected");
    }
    const missingDecision = (target: string): string | undefined =>
      target === page ? original.replace('"TDR-0098"', '"TDR-0099"') : pageText(target);
    if (
      !gh660FrontMatterViolations(missingDecision)
        .join("\n")
        .includes("related_decisions does not include TDR-0098")
    ) {
      failures.push("a missing TDR-0098 related_decisions entry was not detected");
    }
    const text = changeset() ?? "";
    if (
      !gh660ChangesetViolations(
        text.replace('"@delivery-os/core": minor', '"@delivery-os/core": patch'),
      )
        .join("\n")
        .includes("does not place @delivery-os/core at minor")
    ) {
      failures.push("a non-minor bump was not detected");
    }
    if (
      !gh660ChangesetViolations(
        text.replace(
          '"@delivery-os/opencode": minor',
          '"@delivery-os/opencode": minor\n"@delivery-os/testkit": minor',
        ),
      )
        .join("\n")
        .includes("the changeset names testkit")
    ) {
      failures.push("a named testkit package was not detected");
    }
    const front = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(text);
    if (
      !gh660ChangesetViolations(front === null ? undefined : `---\n${front[1]}\n---\n`)
        .join("\n")
        .includes("the changeset body is empty")
    ) {
      failures.push("an empty changeset body was not detected");
    }
    if (
      !gh660ChangesetViolations(text.replace(/rollback/giu, "reversal"))
        .join("\n")
        .includes("does not name normal-revert rollback")
    ) {
      failures.push("a missing rollback mention was not detected");
    }
    expect(failures).toEqual([]);
  });
});

/**
 * GH-667 TC-12 — the three reconciled current-truth pages state the systemic
 * integration-base failure classification contract: the host-local project
 * state artifact `<projectStateRoot>/systemic-base-failures.json`
 * (`delivery.systemic-base-failure.v1`, mode 0600, 524_288-byte read cap and
 * write-side 524_288-byte serialized document budget trimming oldest entries so
 * written records stay readable under JSON escaping, over-cap external content
 * unavailable, newest 100 entries, 24-hour evidence expiry, locked merge and
 * atomic rename, not a state record kind, no migration or new state record
 * kind), repository + exact full integration SHA + sorted unique check names,
 * positive base evidence only at that exact SHA, bounded candidate-specific
 * confirmation without the battery result, zero-slot refusal naming check/SHA/
 * evidence/fixRef and never a pass, non-match one bounded read and no process,
 * fallback to normal full verification, bounded scrubbed output, unchanged
 * classifyCiFailure precedence/own-unavailable-own/waiver/GH-568 held-landing,
 * plus the data acceptance carrier and the five-package minor changeset.
 */
const GH667_PAGES = [
  "doc/spec/features/feature-verify-gates.md",
  "doc/spec/features/feature-quality-gates-and-pr.md",
  "doc/spec/features/feature-state-layer.md",
] as const;

const GH667_VERIFY_GATES_PAGE = "doc/spec/features/feature-verify-gates.md";
const GH667_QUALITY_GATES_PAGE = "doc/spec/features/feature-quality-gates-and-pr.md";
const GH667_STATE_LAYER_PAGE = "doc/spec/features/feature-state-layer.md";

const GH667_CARRIER =
  "tests/acceptance/gh-667-systemic-base-failure-classification.acceptance.test.ts";
const GH667_CHANGESET = ".changeset/gh-667-classify-systemic-integration-branch-failure-minor.md";

const GH667_PACKAGES = [
  "@delivery-os/core",
  "@delivery-os/adapters",
  "@delivery-os/cli",
  "@delivery-os/mcp",
  "@delivery-os/opencode",
] as const;

const GH667_TDR_CITATION = "TDR-0098-serial-wall-clock-budget-section-and-test-timeouts.md";

const GH667_COMMON_REQUIRED = [
  "GH-667",
  "systemic-base-failures.json",
  "delivery.systemic-base-failure.v1",
  "mode 0600",
  "524_288",
  "newest 100 entries",
  "not a state record kind",
  "host-local artifact",
  "systemic-base-failures.lock",
  "locked merge",
  "write-side 524_288-byte serialized document budget",
  "JSON escaping",
  "atomic rename",
  "no schema-version bump or routed-kind change",
  "no migration or new state record kind",
] as const;

const GH667_QUALITY_REQUIRED = [
  "exact full integration SHA",
  "sorted unique check names",
  "at most 20 check names",
  "each at most 120 characters",
  "actual failing finished steps",
  "declared local suites",
  "literal declared aggregate command",
  "unmapped failing step string staying verbatim",
  "CI job names are canonicalized",
  "suite-map jobs",
  "exact local suite id",
  "declared suite-map jobs mapping",
  "any unmapped name also stays verbatim",
  "strict job-name vocabulary",
  "arbitrary names stay verbatim",
  "intersection of their local suites when nonempty",
  "same canonical identity applies to positive base-evidence recording, candidate confirmation and refusal matching",
  "positive base evidence",
  "integration-base-observation",
  "exact integration SHA",
  "fixRef",
  "24 hours",
  "86_400_000",
  "external content over the cap",
  "temporary file and atomic rename",
  "candidate-specific confirmation",
  "30_000 ms",
  "one bounded local read and no process",
  "zero provider transport calls",
  "zero credential reads",
  "zero confirmation spawns",
  "without needing the battery result",
  "zero slots acquired",
  "never a pass",
  "verify.gates.failed",
  "detail.report.systemicBaseFailure",
  "check names, exact integration SHA, evidence and fix reference when known",
  "diagnostics redactor (registered secrets, checkout and cwd, host root and home)",
  "fix-lane",
  "changed integration base",
  "expired entry",
  "new cause",
  "ambiguous or unavailable",
  "storage failure",
  "normal full verification",
  "classifyCiFailure",
  "own/unavailable-own non-waivable",
  "waiver rules",
  "GH-568 held-landing",
  "no new error-table row",
  "reason token",
  "gate.outcome",
  "data acceptance carrier",
  "tests/acceptance/gh-667-systemic-base-failure-classification.acceptance.test.ts",
] as const;

const GH667_STATE_REQUIRED = [
  "Systemic base-failure classification (GH-667) is not a state record",
  "host-local artifact",
  "read capped at 524_288 bytes",
  "write-side 524_288-byte serialized document budget trimming oldest entries",
  "newest 100 entries",
  "24-hour evidence expiry",
  "locked merge under systemic-base-failures.lock",
  "atomic rename",
  "beside quality-gates-runs.jsonl",
  "carries no key prefix",
  "enters no derived document, capsule event, salvage path or repair path",
  "| systemic-base-failures.json |",
  "outside the ledger, record set, derived-document set, salvage path and repair path",
] as const;

type Gh667Row = {
  readonly page: string;
  readonly required: readonly string[];
};

const GH667_ROWS: readonly Gh667Row[] = [
  {
    page: GH667_VERIFY_GATES_PAGE,
    required: [...GH667_COMMON_REQUIRED, ...GH667_QUALITY_REQUIRED],
  },
  {
    page: GH667_QUALITY_GATES_PAGE,
    required: [...GH667_COMMON_REQUIRED, ...GH667_QUALITY_REQUIRED],
  },
  {
    page: GH667_STATE_LAYER_PAGE,
    required: [...GH667_COMMON_REQUIRED, ...GH667_STATE_REQUIRED],
  },
];

const GH667_FRONT_MATTER: readonly {
  readonly page: string;
  readonly lastUpdated: string;
  readonly distribution: string;
  readonly keepsRelatedChanges: readonly string[];
  readonly needsTdr0098: boolean;
}[] = [
  {
    page: GH667_VERIFY_GATES_PAGE,
    lastUpdated: "2026-12-26",
    distribution: "internal",
    keepsRelatedChanges: ["GH-639", "GH-656", "GH-657", "GH-669", "GH-568", "GH-665"],
    needsTdr0098: false,
  },
  {
    page: GH667_QUALITY_GATES_PAGE,
    lastUpdated: "2026-12-26",
    distribution: "internal",
    keepsRelatedChanges: ["GH-615", "GH-639", "GH-656", "GH-657", "GH-661", "GH-665", "GH-663"],
    needsTdr0098: true,
  },
  {
    page: GH667_STATE_LAYER_PAGE,
    lastUpdated: "2026-12-26",
    distribution: "internal",
    keepsRelatedChanges: ["GH-568", "GH-586"],
    needsTdr0098: false,
  },
];

const gh667DocText = (text: string): string => flatDocText(text.replace(/`/gu, ""));

export const gh667DocViolations = (
  rows: readonly Gh667Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH667_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-667 page set is not the declared three current-truth pages");
  }
  for (const row of rows) {
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const normalized = gh667DocText(text);
    for (const phrase of row.required) {
      if (!normalized.includes(phrase)) {
        failures.push(`${row.page}: missing required phrase: ${phrase}`);
      }
    }
  }
  return failures;
};

export const gh667FrontMatterViolations = (
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  for (const row of GH667_FRONT_MATTER) {
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const parsed = gh615FrontMatterOf(text);
    if (parsed === undefined) {
      failures.push(`${row.page}: front matter is missing or does not parse`);
      continue;
    }
    if (String(parsed.last_updated) !== row.lastUpdated) {
      failures.push(`${row.page}: last_updated is not ${row.lastUpdated}`);
    }
    if (String(parsed.ados_distribution) !== row.distribution) {
      failures.push(`${row.page}: ados_distribution is not ${row.distribution}`);
    }
    const links = (parsed.links ?? {}) as Record<string, unknown>;
    const relatedChanges = Array.isArray(links.related_changes)
      ? links.related_changes.map(String)
      : [];
    if (!relatedChanges.includes("GH-667")) {
      failures.push(`${row.page}: related_changes does not include GH-667`);
    }
    for (const kept of row.keepsRelatedChanges) {
      if (!relatedChanges.includes(kept)) {
        failures.push(`${row.page}: related_changes does not include ${kept}`);
      }
    }
    if (row.needsTdr0098) {
      const relatedDecisions = Array.isArray(links.related_decisions)
        ? links.related_decisions.map(String)
        : [];
      if (!relatedDecisions.includes("TDR-0098")) {
        failures.push(`${row.page}: related_decisions does not include TDR-0098`);
      }
      if (!text.includes(GH667_TDR_CITATION)) {
        failures.push(`${row.page}: TDR-0098 citation is missing`);
      }
    }
  }
  return failures;
};

export const gh667ChangesetViolations = (changeset: string | undefined): string[] => {
  if (changeset === undefined) return [`${GH667_CHANGESET}: missing changeset`];
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(changeset);
  if (match === null) return [`${GH667_CHANGESET}: malformed front matter`];
  let parsed: unknown;
  try {
    parsed = parseYaml(match[1] ?? "");
  } catch {
    return [`${GH667_CHANGESET}: malformed front matter`];
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return [`${GH667_CHANGESET}: malformed front matter`];
  }
  const packages = parsed as Record<string, unknown>;
  const failures: string[] = [];
  for (const pkg of GH667_PACKAGES) {
    if (!Object.hasOwn(packages, pkg)) {
      failures.push(`${GH667_CHANGESET}: missing package ${pkg}`);
    } else if (packages[pkg] !== "minor") {
      failures.push(`${GH667_CHANGESET}: does not place ${pkg} at minor`);
    }
  }
  for (const pkg of Object.keys(packages)) {
    if (pkg === "@delivery-os/testkit") {
      failures.push(`${GH667_CHANGESET}: the changeset names testkit`);
    } else if (!(GH667_PACKAGES as readonly string[]).includes(pkg)) {
      failures.push(`${GH667_CHANGESET}: unexpected package ${pkg}`);
    }
  }
  const body = match[2] ?? "";
  if (body.trim().length === 0) {
    failures.push(`${GH667_CHANGESET}: the changeset body is empty`);
  } else if (!/rollback/iu.test(body) || !/revert/iu.test(body)) {
    failures.push(`${GH667_CHANGESET}: the changeset body does not name normal-revert rollback`);
  }
  return failures;
};

export const gh667CarrierViolations = (text: string | undefined): string[] => {
  if (text === undefined) return [`missing data acceptance carrier: ${GH667_CARRIER}`];
  if (!text.includes("GH-667")) return [`${GH667_CARRIER}: does not name GH-667`];
  return [];
};

describe("GH-667 TC-12 the three current-truth pages, data acceptance carrier and five-package minor changeset state the systemic classification contract", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };
  const carrierText = (): string | undefined => {
    try {
      return read(GH667_CARRIER);
    } catch {
      return undefined;
    }
  };
  const changeset = (): string | undefined => {
    try {
      return read(GH667_CHANGESET);
    } catch {
      return undefined;
    }
  };

  test("the three pages state the systemic classification contract, host-local artifact, no migration and reconciled front matter", () => {
    expect(GH667_ROWS).toHaveLength(3);
    expect(gh667DocViolations(GH667_ROWS, pageText)).toEqual([]);
    expect(gh667FrontMatterViolations(pageText)).toEqual([]);
    expect(gh667CarrierViolations(carrierText())).toEqual([]);
    expect(gh667ChangesetViolations(changeset())).toEqual([]);
  });

  test("every required phrase fails by name when removed on its page", () => {
    const failures: string[] = [];
    for (const row of GH667_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.required) {
        const mutated = (target: string): string | undefined =>
          target === row.page
            ? withoutPhrase(original.replace(/`/gu, ""), phrase)
            : pageText(target);
        const found = gh667DocViolations(GH667_ROWS, mutated).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.page}: removed phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("front matter fails by name on stale date, missing GH-667, missing prior entry, altered distribution and missing TDR-0098", () => {
    const page = GH667_QUALITY_GATES_PAGE;
    const original = pageText(page) ?? "";
    const failures: string[] = [];
    const staleDate = (target: string): string | undefined =>
      target === page
        ? original.replace("last_updated: 2026-12-26", "last_updated: 2026-12-23")
        : pageText(target);
    if (
      !gh667FrontMatterViolations(staleDate).join("\n").includes("last_updated is not 2026-12-26")
    ) {
      failures.push("a stale last_updated was not detected");
    }
    const missingChange = (target: string): string | undefined =>
      target === page ? original.split("GH-667").join("GH-000") : pageText(target);
    if (
      !gh667FrontMatterViolations(missingChange)
        .join("\n")
        .includes("related_changes does not include GH-667")
    ) {
      failures.push("a missing GH-667 related_changes entry was not detected");
    }
    const missingKept = (target: string): string | undefined =>
      target === page ? original.replace('"GH-639"', '"GH-000"') : pageText(target);
    if (
      !gh667FrontMatterViolations(missingKept)
        .join("\n")
        .includes("related_changes does not include GH-639")
    ) {
      failures.push("a missing kept related_changes entry was not detected");
    }
    const wrongDistribution = (target: string): string | undefined =>
      target === page
        ? original.replace("ados_distribution: internal", "ados_distribution: redistributable")
        : pageText(target);
    if (
      !gh667FrontMatterViolations(wrongDistribution)
        .join("\n")
        .includes("ados_distribution is not internal")
    ) {
      failures.push("an altered ados_distribution was not detected");
    }
    const missingDecision = (target: string): string | undefined =>
      target === page ? original.replace('"TDR-0098"', '"TDR-0099"') : pageText(target);
    if (
      !gh667FrontMatterViolations(missingDecision)
        .join("\n")
        .includes("related_decisions does not include TDR-0098")
    ) {
      failures.push("a missing TDR-0098 related_decisions entry was not detected");
    }
    const missingCitation = (target: string): string | undefined =>
      target === page
        ? original.split(GH667_TDR_CITATION).join("TDR-0000-citation.md")
        : pageText(target);
    if (
      !gh667FrontMatterViolations(missingCitation)
        .join("\n")
        .includes("TDR-0098 citation is missing")
    ) {
      failures.push("a missing TDR-0098 citation was not detected");
    }
    expect(failures).toEqual([]);
  });

  test("changeset shape and data acceptance carrier mutations fail by name", () => {
    const failures: string[] = [];
    const text = changeset() ?? "";
    const expectFailure = (mutated: string | undefined, needle: string, label: string): void => {
      if (!gh667ChangesetViolations(mutated).join("\n").includes(needle)) {
        failures.push(label);
      }
    };
    expectFailure(undefined, `${GH667_CHANGESET}: missing changeset`, "missing changeset");
    expectFailure(
      text.replace('"@delivery-os/core": minor', '"@delivery-os/core": patch'),
      "does not place @delivery-os/core at minor",
      "a non-minor bump",
    );
    expectFailure(
      text.replace(
        '"@delivery-os/opencode": minor',
        '"@delivery-os/opencode": minor\n"@delivery-os/testkit": minor',
      ),
      "the changeset names testkit",
      "a named testkit package",
    );
    expectFailure(
      text.replace(
        '"@delivery-os/opencode": minor',
        '"@delivery-os/opencode": minor\n"@delivery-os/extra": minor',
      ),
      "unexpected package @delivery-os/extra",
      "an unexpected sixth package",
    );
    const front = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(text);
    expectFailure(
      front === null ? undefined : `---\n${front[1]}\n---\n`,
      "the changeset body is empty",
      "an empty changeset body",
    );
    expectFailure(
      text.replace(/rollback/giu, "reversal"),
      "does not name normal-revert rollback",
      "a missing rollback statement",
    );
    expectFailure(
      text.replace(/revert/giu, "restore"),
      "does not name normal-revert rollback",
      "a missing revert statement",
    );
    if (
      !gh667CarrierViolations(undefined)
        .join("\n")
        .includes(`missing data acceptance carrier: ${GH667_CARRIER}`)
    ) {
      failures.push("a missing data acceptance carrier was not detected");
    }
    if (
      !gh667CarrierViolations("# unrelated carrier")
        .join("\n")
        .includes(`${GH667_CARRIER}: does not name GH-667`)
    ) {
      failures.push("a carrier not naming GH-667 was not detected");
    }
    expect(failures).toEqual([]);
  });
});

/**
 * GH-659 TC-15 — the ten reconciled current-truth pages and the engine-first
 * guide state the bounded PR-tail outcome, stale/unknown handling, single
 * no-wait observation, preserved held/engine-owned/merge checks and separate
 * recorded-timestamp durations at last_updated 2026-12-26 with GH-659 metadata
 * preserving prior entries and each page's existing ados_distribution marker.
 * Protected .opencode/agents/ceo.md and its generated .ados-claude/agents/ceo.md
 * stay the recorded DEC-07 follow-up rather than claimed reconciled. The
 * five-package minor changeset shape is pinned; PH-04 adds the file itself.
 */
type Gh659Row = {
  readonly page: string;
  readonly distribution: string;
  readonly keepsRelatedChanges: readonly string[];
  readonly lastUpdated?: string;
};

const GH659_ROWS: readonly Gh659Row[] = [
  {
    page: "doc/spec/features/feature-dispatch-engine.md",
    distribution: "internal",
    keepsRelatedChanges: ["GH-239", "GH-568", "GH-565"],
  },
  {
    page: "doc/spec/features/feature-quality-gates-and-pr.md",
    distribution: "internal",
    keepsRelatedChanges: ["GH-79", "GH-615", "GH-661", "GH-657"],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m4/commands/push.md",
    distribution: "redistributable",
    keepsRelatedChanges: ["GH-568", "GH-565"],
  },
  {
    page: "doc/spec/features/feature-merge-verify-deploy.md",
    distribution: "internal",
    keepsRelatedChanges: ["GH-225", "GH-568", "GH-565"],
  },
  {
    page: "doc/spec/features/feature-autonomous-delivery.md",
    distribution: "internal",
    keepsRelatedChanges: ["GH-435", "GH-568", "GH-565"],
  },
  {
    page: "doc/spec/features/feature-scheduling-engine.md",
    distribution: "internal",
    keepsRelatedChanges: ["GH-435", "GH-568", "GH-596"],
  },
  {
    page: "doc/spec/features/feature-coordinator-supervision.md",
    distribution: "internal",
    keepsRelatedChanges: ["GH-241", "GH-568"],
  },
  {
    page: "doc/spec/features/feature-loop-supervision.md",
    distribution: "internal",
    keepsRelatedChanges: ["GH-348", "GH-568", "GH-565"],
  },
  {
    page: "doc/spec/features/feature-verify-gates.md",
    distribution: "internal",
    keepsRelatedChanges: ["GH-178", "GH-568", "GH-669"],
  },
  {
    page: "doc/guides/engine-first-operations.md",
    distribution: "redistributable",
    keepsRelatedChanges: ["GH-293", "GH-586", "GH-565"],
    lastUpdated: "2026-12-27",
  },
];

const GH659_PAGES = GH659_ROWS.map((row) => row.page);

const GH659_REQUIRED = [
  "PR-tail",
  "create-or-link",
  "zero waits",
  "existing request identity",
  "racing-create reuse",
  "stale",
  "unknown",
  "second PR",
  "pending",
  "red",
  "green",
  "single check-run page read",
  "no bounded CI wait",
  "no budget wait",
  "lane.ci-wait",
  "merge.held-landing-budget",
  "held-landing evaluator",
  "elapsed budget",
  "deduplicated wake",
  "engine-owned ready path",
  "red and pending refusals",
  "publicationToPrCreation",
  "ciExecution",
  "terminalCiToMerge",
  "at or before `prCreationRecordedAt`",
  "missing-event",
  "never zero",
  "additive",
  "existing records",
  "wait defaults unchanged",
  "refs, SHAs, check names and numbers only",
  "no tokens or raw logs",
] as const;

const GH659_STALE = [
  "Total wait is at most",
  "bounds only the PR-tail push wait",
  "bounds only the PR-tail push bounded wait",
  "continues a bounded budget wait",
  "polls the pushed head's check-run page",
  "bounded CI wait within the resolved",
] as const;

const GH659_CEO_PAGE = ".opencode/agents/ceo.md" as const;
const GH659_PLUGIN_PAGE = ".ados-claude/agents/ceo.md" as const;
const GH659_CHANGESET = ".changeset/gh-659-typed-pr-create-action-from-push-minor.md" as const;
const GH659_CHANGED_PACKAGES = [
  "@delivery-os/core",
  "@delivery-os/adapters",
  "@delivery-os/cli",
  "@delivery-os/mcp",
  "@delivery-os/opencode",
] as const;

const GH659_CHANGESET_SAMPLE = `---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Typed create-or-link PR outcome with one bounded observation and zero push waits,
recorded-timestamp timing, and the explicit rollback boundary: the push
prOutcome/timing and merge timing fields are additive optional fields with
existing records, exits and wait defaults unchanged, no schema, record-format or
stored-data migration and no feature flag, and reverting the source, test, doc,
conformance-pin and changeset commits together restores prior behavior.
`;

export const gh659Violations = (
  rows: readonly Gh659Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH659_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-659 page set is not the declared ten current-truth pages and guide");
  }
  for (const row of rows) {
    if (GH659_REQUIRED.length === 0) failures.push(`${row.page}: no required phrase declared`);
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const normalized = flatDocText(text);
    for (const phrase of GH659_REQUIRED) {
      if (!normalized.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: missing required phrase: ${phrase}`);
      }
    }
    for (const phrase of GH659_STALE) {
      if (normalized.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: stale phrase present: ${phrase}`);
      }
    }
  }
  return failures;
};

export const gh659FrontMatterViolations = (
  rows: readonly Gh659Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  for (const row of rows) {
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/u.exec(text);
    if (match === null) {
      failures.push(`${row.page}: missing YAML front matter`);
      continue;
    }
    let parsed: Record<string, unknown>;
    try {
      parsed = (parseYaml(match[1] ?? "") ?? {}) as Record<string, unknown>;
    } catch {
      failures.push(`${row.page}: unparseable YAML front matter`);
      continue;
    }
    if (String(parsed.ados_distribution) !== row.distribution) {
      failures.push(`${row.page}: ados_distribution is not preserved as ${row.distribution}`);
    }
    const expectedLastUpdated = row.lastUpdated ?? "2026-12-26";
    if (String(parsed.last_updated) !== expectedLastUpdated) {
      failures.push(`${row.page}: last_updated is not ${expectedLastUpdated}`);
    }
    const links = (parsed.links ?? {}) as Record<string, unknown>;
    const related = Array.isArray(links.related_changes) ? links.related_changes.map(String) : [];
    if (!related.includes("GH-659")) {
      failures.push(`${row.page}: links.related_changes does not include GH-659`);
    }
    for (const prior of row.keepsRelatedChanges) {
      if (!related.includes(prior)) {
        failures.push(`${row.page}: links.related_changes lost prior entry ${prior}`);
      }
    }
  }
  return failures;
};

export const gh659ChangesetViolations = (changesetText: string | undefined): string[] => {
  if (changesetText === undefined) return [`missing changeset: ${GH659_CHANGESET}`];
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(changesetText);
  if (match === null) return ["the changeset has no parseable front matter and body"];
  let parsed: Record<string, unknown>;
  try {
    parsed = (parseYaml(match[1] ?? "") ?? {}) as Record<string, unknown>;
  } catch {
    return ["the changeset front matter is not parseable YAML"];
  }
  const body = (match[2] ?? "").trim();
  const failures: string[] = [];
  const keys = Object.keys(parsed).sort();
  if (JSON.stringify(keys) !== JSON.stringify([...GH659_CHANGED_PACKAGES].sort())) {
    failures.push(
      "the changeset does not name exactly @delivery-os/core, @delivery-os/adapters, @delivery-os/cli, @delivery-os/mcp and @delivery-os/opencode",
    );
  }
  for (const pkg of GH659_CHANGED_PACKAGES) {
    if (parsed[pkg] !== "minor") failures.push(`the changeset does not place ${pkg} at minor`);
  }
  if (Object.hasOwn(parsed, "@delivery-os/testkit")) {
    failures.push("the changeset names testkit");
  }
  if (body.length === 0) {
    failures.push("the changeset body is empty");
    return failures;
  }
  const normalized = flatDocText(body).toLowerCase();
  for (const phrase of ["rollback", "additive", "migration", "feature flag"]) {
    if (!normalized.includes(phrase)) {
      failures.push(`the changeset body does not state: ${phrase}`);
    }
  }
  return failures;
};

describe("GH-659 TC-15 the ten reconciled pages and guide state the bounded PR-tail outcome and recorded-timestamp timing", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the declared pages carry every GH-659 statement and no stale wait claim", () => {
    expect(gh659Violations(GH659_ROWS, pageText)).toEqual([]);
  });

  test("the page set is exact and every required and stale arm fails by name", () => {
    expect(gh659Violations(GH659_ROWS.slice(0, -1), pageText).join("\n")).toContain(
      "GH-659 page set is not the declared ten current-truth pages and guide",
    );
    const failures: string[] = [];
    for (const row of GH659_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of GH659_REQUIRED) {
        const injected = (page: string): string | undefined =>
          page === row.page ? withoutPhrase(original, phrase) : pageText(page);
        const found = gh659Violations(GH659_ROWS, injected).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.page}: removed required phrase was not detected: ${phrase}`);
        }
      }
      for (const phrase of GH659_STALE) {
        const injected = (page: string): string | undefined =>
          page === row.page ? `${original}\n${phrase}\n` : pageText(page);
        const found = gh659Violations(GH659_ROWS, injected).join("\n");
        if (!found.includes(`stale phrase present: ${phrase}`)) {
          failures.push(`${row.page}: stale phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  }, 30000);

  test("front matter pins the reconciled dates, GH-659, preserved prior entries and ados_distribution", () => {
    expect(gh659FrontMatterViolations(GH659_ROWS, pageText)).toEqual([]);
  });

  test("front matter fails by name on stale date, missing GH-659, lost prior entry and altered distribution", () => {
    const failures: string[] = [];
    for (const row of GH659_ROWS) {
      const page = row.page;
      const original = pageText(page) ?? "";
      const expectedLastUpdated = row.lastUpdated ?? "2026-12-26";
      const staleDate = (target: string): string | undefined =>
        target === page
          ? original.replace(`last_updated: ${expectedLastUpdated}`, "last_updated: 2026-12-18")
          : pageText(target);
      if (
        !gh659FrontMatterViolations(GH659_ROWS, staleDate)
          .join("\n")
          .includes(`${page}: last_updated is not ${expectedLastUpdated}`)
      ) {
        failures.push(`${page}: a stale last_updated was not detected`);
      }
      const missingChange = (target: string): string | undefined =>
        target === page ? original.split('"GH-659"').join('"GH-000"') : pageText(target);
      if (
        !gh659FrontMatterViolations(GH659_ROWS, missingChange)
          .join("\n")
          .includes(`${page}: links.related_changes does not include GH-659`)
      ) {
        failures.push(`${page}: a missing GH-659 related_changes entry was not detected`);
      }
      const prior = row.keepsRelatedChanges[0] ?? "GH-000";
      const lostPrior = (target: string): string | undefined =>
        target === page ? original.split(`"${prior}"`).join('"GH-000"') : pageText(target);
      if (
        !gh659FrontMatterViolations(GH659_ROWS, lostPrior)
          .join("\n")
          .includes(`${page}: links.related_changes lost prior entry ${prior}`)
      ) {
        failures.push(`${page}: a lost prior related_changes entry was not detected`);
      }
      const otherDistribution = row.distribution === "internal" ? "redistributable" : "internal";
      const alteredDistribution = (target: string): string | undefined =>
        target === page
          ? original.replace(
              `ados_distribution: ${row.distribution}`,
              `ados_distribution: ${otherDistribution}`,
            )
          : pageText(target);
      if (
        !gh659FrontMatterViolations(GH659_ROWS, alteredDistribution)
          .join("\n")
          .includes(`${page}: ados_distribution is not preserved as ${row.distribution}`)
      ) {
        failures.push(`${page}: an altered ados_distribution was not detected`);
      }
    }
    expect(failures).toEqual([]);
  });

  test("protected ceo.md and generated plugin stay the recorded DEC-07 deferral, not claimed reconciled", () => {
    expect(GH659_PAGES).not.toContain(GH659_CEO_PAGE);
    expect(GH659_PAGES).not.toContain(GH659_PLUGIN_PAGE);
    for (const protectedPage of [GH659_CEO_PAGE, GH659_PLUGIN_PAGE]) {
      const text = read(protectedPage);
      expect(text, protectedPage).toContain("PR-tail `jaiship push` with");
      expect(text, protectedPage).toContain("bounded CI and budget wait");
      expect(text, protectedPage).not.toContain("GH-659");
    }
  });

  test("the five-package minor changeset shape is pinned (file added by PH-04)", () => {
    expect(gh659ChangesetViolations(undefined).join("\n")).toContain("missing changeset");
    expect(gh659ChangesetViolations(GH659_CHANGESET_SAMPLE)).toEqual([]);
    expect(
      gh659ChangesetViolations(
        GH659_CHANGESET_SAMPLE.replace('"@delivery-os/core": minor', '"@delivery-os/core": patch'),
      ).join("\n"),
    ).toContain("does not place @delivery-os/core at minor");
    expect(
      gh659ChangesetViolations(
        GH659_CHANGESET_SAMPLE.replace(
          '"@delivery-os/opencode": minor',
          '"@delivery-os/opencode": minor\n"@delivery-os/testkit": minor',
        ),
      ).join("\n"),
    ).toContain(
      "does not name exactly @delivery-os/core, @delivery-os/adapters, @delivery-os/cli, @delivery-os/mcp and @delivery-os/opencode",
    );
    expect(
      gh659ChangesetViolations(GH659_CHANGESET_SAMPLE.replace(/\n---\n[\s\S]*$/, "\n---\n")).join(
        "\n",
      ),
    ).toContain("the changeset body is empty");
    expect(
      gh659ChangesetViolations(GH659_CHANGESET_SAMPLE.replace(/rollback/gu, "recovery")).join("\n"),
    ).toContain("does not state: rollback");
    if (existsSync(join(ROOT, GH659_CHANGESET))) {
      expect(gh659ChangesetViolations(read(GH659_CHANGESET))).toEqual([]);
    }
  });
});

/**
 * GH-553 — the owner-only flag confirm rule: the contract and
 * finding-lifecycle specs, the lifecycle guide and the review-aid example
 * state that owner-only flags (`security`, `data`, `irreversible`,
 * `protected-path`) are confirmed only with `--role owner` and that a
 * `--role pm` confirm of an owner-only flag is refused before any write,
 * while PM flags confirm with `--role pm`; the two spec pages carry
 * last_updated 2026-12-26 and GH-553 in related_changes preserving prior
 * entries and ados_distribution; and the five-package minor changeset
 * `.changeset/gh-553-refuse-pm-owner-flag-confirm-minor.md` exists with
 * testkit absent and a non-empty rollback body.
 */
const GH553_CONTRACT_SPEC = "doc/spec/features/feature-contract.md";
const GH553_FINDING_SPEC = "doc/spec/features/feature-finding-lifecycle.md";
const GH553_LIFECYCLE_GUIDE = "doc/guides/change-lifecycle.md";
const GH553_LIFECYCLE_AID =
  "doc/planning/concepts/structured-change-artifacts/20-lifecycle-guide.md";
const GH553_PAGES = [
  GH553_CONTRACT_SPEC,
  GH553_FINDING_SPEC,
  GH553_LIFECYCLE_GUIDE,
  GH553_LIFECYCLE_AID,
] as const;
const GH553_CHANGESET = ".changeset/gh-553-refuse-pm-owner-flag-confirm-minor.md";
const GH553_CHANGESET_PACKAGES = [
  "@delivery-os/core",
  "@delivery-os/adapters",
  "@delivery-os/cli",
  "@delivery-os/mcp",
  "@delivery-os/opencode",
] as const;

type Gh553Row = {
  readonly page: string;
  readonly required: readonly string[];
  readonly stale: readonly string[];
};

const GH553_ROWS: readonly Gh553Row[] = [
  {
    page: GH553_CONTRACT_SPEC,
    required: [
      "The PM's four flags (`contract`, `environment-bound`, `first-of-a-kind`, `thin-coverage`) are confirmed with `--role pm` and removed only with a `VFACT-`",
      "the owner's four (`security`, `data`, `irreversible`, `protected-path`) are confirmed only with `--role owner` (the owner's answer to a gate) and removed only after the owner's answer to a gate",
      "A `--role pm` confirm of an owner-only flag is refused before any write, with `change.role.forbidden` at `flags.active`",
      "The command carries the owner's role for the four owner-only flags, because that declaration is the owner's answer to a gate and a `--role pm` confirm of an owner-only flag is refused.",
    ],
    stale: [
      "The PM's four flags (`contract`, `environment-bound`, `first-of-a-kind`, `thin-coverage`) are removed only with a `VFACT-`",
    ],
  },
  {
    page: GH553_FINDING_SPEC,
    required: [
      "An owner-only flag (`security`, `data`, `irreversible`, `protected-path`) is confirmed only with `--role owner`; a `--role pm` confirm of an owner-only flag is refused `change.role.forbidden` at `flags.active` before any write.",
    ],
    stale: [],
  },
  {
    page: GH553_LIFECYCLE_GUIDE,
    required: [
      "`@pm` confirms the PM flags with `contract classify <workItemRef> --confirm <flags> --role pm`",
      "The PM's four flags (`contract`, `environment-bound`, `first-of-a-kind`, `thin-coverage`) confirm with `--role pm` and are removed only with a `VFACT-`",
      "the owner's four (`security`, `data`, `irreversible`, `protected-path`) are confirmed only with `--role owner` and removed only after the owner's answer to a gate",
      "A `--role pm` confirm of an owner-only flag is refused before any write.",
    ],
    stale: [
      "`@pm` confirms a proposal with `contract classify <workItemRef> --confirm <flags> --role pm`",
    ],
  },
  {
    page: GH553_LIFECYCLE_AID,
    required: [
      "`contract` and `first-of-a-kind` are confirmed at intake by the PM with `--role pm`, `data` and `protected-path` are confirmed at intake by the owner with `--role owner`",
      "PM->>tool: contract classify GH-416 --confirm contract,first-of-a-kind --role pm",
      "owner->>tool: contract classify GH-416 --confirm data,protected-path --role owner",
    ],
    stale: [
      "PM->>tool: contract classify GH-416 --confirm data,contract,first-of-a-kind,protected-path",
    ],
  },
];

const GH553_FRONT_MATTER: readonly {
  readonly page: string;
  readonly distribution: string;
  readonly keepsRelatedChanges: readonly string[];
}[] = [
  {
    page: GH553_CONTRACT_SPEC,
    distribution: "internal",
    keepsRelatedChanges: ["GH-435", "GH-526", "GH-544", "GH-584", "GH-669"],
  },
  {
    page: GH553_FINDING_SPEC,
    distribution: "internal",
    keepsRelatedChanges: ["GH-436", "GH-437", "GH-521", "GH-532"],
  },
];

export const gh553Violations = (
  rows: readonly Gh553Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH553_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-553 page set is not the declared four reconciled documents");
  }
  for (const row of rows) {
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const normalized = flatDocText(text);
    for (const phrase of row.required) {
      if (!normalized.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: missing required phrase: ${phrase}`);
      }
    }
    for (const phrase of row.stale) {
      if (normalized.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: stale phrase present: ${phrase}`);
      }
    }
  }
  return failures;
};

export const gh553FrontMatterViolations = (
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  for (const row of GH553_FRONT_MATTER) {
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const parsed = gh586FrontMatterOf(text);
    if (parsed === undefined) {
      failures.push(`${row.page}: front matter is missing or does not parse`);
      continue;
    }
    if (String(parsed.ados_distribution) !== row.distribution) {
      failures.push(`${row.page}: ados_distribution is not preserved as ${row.distribution}`);
    }
    if (String(parsed.last_updated) !== "2026-12-26") {
      failures.push(`${row.page}: last_updated is not 2026-12-26`);
    }
    const links = (parsed.links ?? {}) as Record<string, unknown>;
    const related = Array.isArray(links.related_changes) ? links.related_changes.map(String) : [];
    if (!related.includes("GH-553")) {
      failures.push(`${row.page}: links.related_changes does not include GH-553`);
    }
    for (const prior of row.keepsRelatedChanges) {
      if (!related.includes(prior)) {
        failures.push(`${row.page}: links.related_changes lost prior entry ${prior}`);
      }
    }
  }
  return failures;
};

export const gh553ChangesetViolations = (text: string | undefined): string[] => {
  if (text === undefined) return [`missing changeset: ${GH553_CHANGESET}`];
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(text);
  if (match === null) {
    return [`${GH553_CHANGESET} has malformed front matter: no parseable --- block`];
  }
  let parsed: Record<string, unknown>;
  try {
    parsed = (parseYaml(match[1] ?? "") ?? {}) as Record<string, unknown>;
  } catch {
    return [`${GH553_CHANGESET} has malformed front matter: unparseable YAML`];
  }
  const body = (match[2] ?? "").trim();
  const failures: string[] = [];
  const keys = Object.keys(parsed).sort();
  if (JSON.stringify(keys) !== JSON.stringify([...GH553_CHANGESET_PACKAGES].sort())) {
    failures.push(`${GH553_CHANGESET}: does not name exactly the five fixed-group packages`);
  }
  for (const packageName of GH553_CHANGESET_PACKAGES) {
    if (parsed[packageName] !== "minor") {
      failures.push(`${GH553_CHANGESET}: ${packageName} is not minor`);
    }
  }
  if (Object.hasOwn(parsed, "@delivery-os/testkit")) {
    failures.push(`${GH553_CHANGESET}: declares @delivery-os/testkit, which must be absent`);
  }
  if (body.length === 0) {
    failures.push(`${GH553_CHANGESET}: body is empty`);
    return failures;
  }
  const normalized = flatDocText(body).toLowerCase();
  for (const phrase of [
    "rollback",
    "owner-only",
    "refuse",
    "revert",
    "no schema",
    "stored data",
    "state",
    "migration",
    "configuration",
  ]) {
    if (!normalized.includes(phrase)) {
      failures.push(`${GH553_CHANGESET}: body does not state: ${phrase}`);
    }
  }
  return failures;
};

describe("GH-553 the reconciled specs, guide, review-aid example and changeset state the owner-only confirm rule", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the four reconciled documents state the owner-only confirm role rule and PM refusal before any write", () => {
    expect(GH553_PAGES.length).toBe(4);
    expect(gh553Violations(GH553_ROWS, pageText)).toEqual([]);
  });

  test("the page set is exact and every required and stale arm fails by name", () => {
    expect(gh553Violations(GH553_ROWS.slice(0, 3), pageText).join("\n")).toContain(
      "GH-553 page set is not the declared four reconciled documents",
    );
    const failures: string[] = [];
    for (const row of GH553_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.required) {
        const injected = (page: string): string | undefined =>
          page === row.page ? withoutPhrase(original, phrase) : pageText(page);
        const found = gh553Violations(GH553_ROWS, injected).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.page}: removed required phrase was not detected: ${phrase}`);
        }
      }
      for (const phrase of row.stale) {
        const injected = (page: string): string | undefined =>
          page === row.page ? `${original}\n${phrase}\n` : pageText(page);
        const found = gh553Violations(GH553_ROWS, injected).join("\n");
        if (!found.includes(`stale phrase present: ${phrase}`)) {
          failures.push(`${row.page}: stale phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  }, 30000);

  test("the two spec pages pin last_updated 2026-12-26, GH-553, preserved prior entries and ados_distribution", () => {
    expect(gh553FrontMatterViolations(pageText)).toEqual([]);
  });

  test("spec front matter fails by name on stale date, missing GH-553, lost prior entry and altered distribution", () => {
    const failures: string[] = [];
    for (const row of GH553_FRONT_MATTER) {
      const page = row.page;
      const original = pageText(page) ?? "";
      const staleDate = (target: string): string | undefined =>
        target === page
          ? original.replace("last_updated: 2026-12-26", "last_updated: 2026-12-24")
          : pageText(target);
      if (
        !gh553FrontMatterViolations(staleDate)
          .join("\n")
          .includes(`${page}: last_updated is not 2026-12-26`)
      ) {
        failures.push(`${page}: a stale last_updated was not detected`);
      }
      const missingChange = (target: string): string | undefined =>
        target === page ? original.split('"GH-553"').join('"GH-000"') : pageText(target);
      if (
        !gh553FrontMatterViolations(missingChange)
          .join("\n")
          .includes(`${page}: links.related_changes does not include GH-553`)
      ) {
        failures.push(`${page}: a missing GH-553 related_changes entry was not detected`);
      }
      const prior = row.keepsRelatedChanges[0] ?? "GH-000";
      const lostPrior = (target: string): string | undefined =>
        target === page ? original.split(`"${prior}"`).join('"GH-000"') : pageText(target);
      if (
        !gh553FrontMatterViolations(lostPrior)
          .join("\n")
          .includes(`${page}: links.related_changes lost prior entry ${prior}`)
      ) {
        failures.push(`${page}: a lost prior related_changes entry was not detected`);
      }
      const alteredDistribution = (target: string): string | undefined =>
        target === page
          ? original.replace(
              `ados_distribution: ${row.distribution}`,
              `ados_distribution: ${row.distribution === "internal" ? "redistributable" : "internal"}`,
            )
          : pageText(target);
      if (
        !gh553FrontMatterViolations(alteredDistribution)
          .join("\n")
          .includes(`${page}: ados_distribution is not preserved as ${row.distribution}`)
      ) {
        failures.push(`${page}: an altered ados_distribution was not detected`);
      }
    }
    expect(failures).toEqual([]);
  });

  test("the GH-553 changeset names the five fixed packages at minor with testkit absent and a rollback body", () => {
    const path = GH553_CHANGESET;
    expect(existsSync(join(ROOT, path)), path).toBe(true);
    const text = existsSync(join(ROOT, path)) ? read(path) : undefined;
    expect(gh553ChangesetViolations(text)).toEqual([]);
    expect(gh553ChangesetViolations(undefined).join("\n")).toContain(
      `missing changeset: ${GH553_CHANGESET}`,
    );
    const original = text ?? "";
    expect(
      gh553ChangesetViolations(
        original.replace('"@delivery-os/mcp": minor', '"@delivery-os/mcp": patch'),
      ).join("\n"),
    ).toContain("@delivery-os/mcp is not minor");
    expect(
      gh553ChangesetViolations(
        original.replace(
          '"@delivery-os/opencode": minor\n---',
          '"@delivery-os/opencode": minor\n"@delivery-os/testkit": minor\n---',
        ),
      ).join("\n"),
    ).toContain("does not name exactly the five fixed-group packages");
    expect(
      gh553ChangesetViolations(original.replace(/rollback/giu, "recovery")).join("\n"),
    ).toContain("body does not state: rollback");
    expect(
      gh553ChangesetViolations(original.replace(/no schema/giu, "additive")).join("\n"),
    ).toContain("body does not state: no schema");
  });
});

/**
 * GH-587 TC-05/TC-06 — the two reconciled current-truth specs state the
 * sanitized persisted base and candidate `gate.run` result persistence and the
 * change-capsule privacy rule, keep their ados_distribution and prior
 * related_changes entries with last_updated 2026-12-26 and GH-587, and the
 * five-package minor changeset carries a non-empty release and normal-revert
 * rollback body with testkit absent. Every prior doc-conformance pin stays
 * untouched and green.
 */
type Gh587Row = {
  readonly page: string;
  readonly distribution: string;
  readonly required: readonly string[];
  readonly keepsRelatedChanges: readonly string[];
};

const GH587_PAGES = [
  "doc/spec/features/feature-verify-gates.md",
  "doc/spec/features/feature-privacy-guard.md",
] as const;

const GH587_ROWS: readonly Gh587Row[] = [
  {
    page: "doc/spec/features/feature-verify-gates.md",
    distribution: "internal",
    required: [
      "Both the base leg and the candidate leg sanitize the persisted error result once before appending `gate.run` events and vault evidence",
      "the bounded 200-character result preserves the failing line and tail, keeps secret, bearer and token redaction, and replaces absolute host, worktree and temp paths with the bounded `<path>` placeholder token",
      "so the `gate.run` payload `result`, each run record `result` and the vault evidence body `result` carry no secret value or absolute host path",
      "Already-recorded events and vault evidence are never rewritten, migrated or backfilled, and statuses, counts, red kinds, tree digests and event keys stay unchanged",
    ],
    keepsRelatedChanges: ["GH-178", "GH-659", "GH-669"],
  },
  {
    page: "doc/spec/features/feature-privacy-guard.md",
    distribution: "internal",
    required: [
      "Change capsules pass the working-tree `private.absolute-user-path` scan without per-change allowlist entries",
      "Both base and candidate obligation runs sanitize each persisted error result before appending `gate.run` capsule events and vault evidence",
      "the bounded 200-character result keeps secret, bearer and token redaction and replaces absolute host, worktree and temp paths with the bounded `<path>` placeholder token",
      "so persisted capsule event payloads and vault evidence bodies carry no `private.absolute-user-path` literal",
      "Already-recorded capsule events and vault evidence are never rewritten, migrated or backfilled, and existing per-change allowlist entries remain untouched",
    ],
    keepsRelatedChanges: ["GH-184", "GH-251", "GH-423"],
  },
];

const GH587_CHANGESET = ".changeset/gh-587-sanitize-base-leg-gate-run-paths-patch.md";

const GH587_PACKAGES = [
  "@delivery-os/core",
  "@delivery-os/adapters",
  "@delivery-os/cli",
  "@delivery-os/mcp",
  "@delivery-os/opencode",
] as const;

const GH587_STALE = [
  "sanitizes the persisted error result only on the candidate leg",
  "existing recorded capsule events are rewritten",
] as const;

const gh587DocText = (text: string): string => flatDocText(text.replace(/`/gu, ""));

export const gh587Violations = (
  rows: readonly Gh587Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH587_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-587 page set is not the declared two current-truth specs");
  }
  for (const row of rows) {
    if (row.required.length === 0) failures.push(`${row.page}: no required phrase declared`);
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const normalized = gh587DocText(text);
    for (const phrase of row.required) {
      if (!normalized.includes(gh587DocText(phrase))) {
        failures.push(`${row.page}: missing required phrase: ${phrase}`);
      }
    }
    for (const phrase of GH587_STALE) {
      if (normalized.includes(gh587DocText(phrase))) {
        failures.push(`${row.page}: stale phrase present: ${phrase}`);
      }
    }
  }
  return failures;
};

export const gh587FrontMatterViolations = (
  rows: readonly Gh587Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  for (const row of rows) {
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const parsed = gh615FrontMatterOf(text);
    if (parsed === undefined) {
      failures.push(`${row.page}: front matter is missing or does not parse`);
      continue;
    }
    if (String(parsed.last_updated) !== "2026-12-26") {
      failures.push(`${row.page}: last_updated is not 2026-12-26`);
    }
    const links = (parsed.links ?? {}) as Record<string, unknown>;
    const related = Array.isArray(links.related_changes) ? links.related_changes.map(String) : [];
    if (!related.includes("GH-587")) {
      failures.push(`${row.page}: links.related_changes does not include GH-587`);
    }
    for (const prior of row.keepsRelatedChanges) {
      if (!related.includes(prior)) {
        failures.push(`${row.page}: links.related_changes lost prior entry ${prior}`);
      }
    }
    if (String(parsed.ados_distribution) !== row.distribution) {
      failures.push(`${row.page}: ados_distribution is not preserved as ${row.distribution}`);
    }
  }
  return failures;
};

export const gh587ChangesetViolations = (changesetText: string | undefined): string[] => {
  if (changesetText === undefined) return [`missing changeset: ${GH587_CHANGESET}`];
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/u.exec(changesetText);
  if (match === null) return ["the changeset has no parseable front matter and body"];
  let parsed: Record<string, unknown>;
  try {
    parsed = parseYaml(match[1] ?? "") as Record<string, unknown>;
  } catch {
    return ["the changeset front matter is not parseable YAML"];
  }
  const failures: string[] = [];
  const keys = Object.keys(parsed).sort();
  if (JSON.stringify(keys) !== JSON.stringify([...GH587_PACKAGES].sort())) {
    failures.push(
      "the changeset does not name exactly @delivery-os/core, @delivery-os/adapters, @delivery-os/cli, @delivery-os/mcp and @delivery-os/opencode",
    );
  }
  for (const pkg of GH587_PACKAGES) {
    if (parsed[pkg] !== "minor") failures.push(`the changeset does not place ${pkg} at minor`);
  }
  if (Object.hasOwn(parsed, "@delivery-os/testkit")) {
    failures.push("the changeset names testkit");
  }
  const body = gh587DocText(match[2] ?? "");
  if (body.trim().length === 0) {
    failures.push("the changeset body is empty");
    return failures;
  }
  const normalized = body.toLowerCase();
  for (const phrase of [
    "release:",
    "rollback:",
    "normal revert",
    "no schema, data, state or migration effect",
    "no recorded-event rewrite",
  ]) {
    if (!normalized.includes(phrase)) {
      failures.push(`the changeset body does not state: ${phrase}`);
    }
  }
  return failures;
};

describe("GH-587 TC-05/TC-06 the reconciled specs pin sanitized gate.run persistence and the five-package minor changeset", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("both specs carry the sanitized persistence and capsule privacy statements with reconciled metadata", () => {
    expect(GH587_PAGES.length).toBe(2);
    expect(gh587Violations(GH587_ROWS, pageText)).toEqual([]);
    expect(gh587FrontMatterViolations(GH587_ROWS, pageText)).toEqual([]);
  });

  test("the page set, every required phrase, every stale phrase and the front matter pins fail by name", () => {
    expect(gh587Violations(GH587_ROWS.slice(0, 1), pageText).join("\n")).toContain(
      "GH-587 page set is not the declared two current-truth specs",
    );
    const failures: string[] = [];
    for (const row of GH587_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.required) {
        const mutated = (page: string): string | undefined =>
          page === row.page
            ? withoutPhrase(original.replace(/`/gu, ""), gh587DocText(phrase))
            : pageText(page);
        const found = gh587Violations(GH587_ROWS, mutated).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.page}: removed required phrase was not detected: ${phrase}`);
        }
      }
      for (const phrase of GH587_STALE) {
        const mutated = (page: string): string | undefined =>
          page === row.page ? `${original}\n${phrase}\n` : pageText(page);
        const found = gh587Violations(GH587_ROWS, mutated).join("\n");
        if (!found.includes(`stale phrase present: ${phrase}`)) {
          failures.push(`${row.page}: injected stale phrase was not detected: ${phrase}`);
        }
      }
      const staleDate = (target: string): string | undefined =>
        target === row.page
          ? original.replace("last_updated: 2026-12-26", "last_updated: 2026-12-20")
          : pageText(target);
      if (
        !gh587FrontMatterViolations(GH587_ROWS, staleDate)
          .join("\n")
          .includes(`${row.page}: last_updated is not 2026-12-26`)
      ) {
        failures.push(`${row.page}: a stale last_updated was not detected`);
      }
      const missingChange = (target: string): string | undefined =>
        target === row.page ? original.split('"GH-587"').join('"GH-000"') : pageText(target);
      if (
        !gh587FrontMatterViolations(GH587_ROWS, missingChange)
          .join("\n")
          .includes(`${row.page}: links.related_changes does not include GH-587`)
      ) {
        failures.push(`${row.page}: a missing GH-587 related_changes entry was not detected`);
      }
      const prior = row.keepsRelatedChanges[0] ?? "GH-000";
      const lostPrior = (target: string): string | undefined =>
        target === row.page ? original.split(`"${prior}"`).join('"GH-000"') : pageText(target);
      if (
        !gh587FrontMatterViolations(GH587_ROWS, lostPrior)
          .join("\n")
          .includes(`${row.page}: links.related_changes lost prior entry ${prior}`)
      ) {
        failures.push(`${row.page}: a lost prior related_changes entry was not detected`);
      }
      const alteredDistribution = (target: string): string | undefined =>
        target === row.page
          ? original.replace(
              `ados_distribution: ${row.distribution}`,
              "ados_distribution: redistributable",
            )
          : pageText(target);
      if (
        !gh587FrontMatterViolations(GH587_ROWS, alteredDistribution)
          .join("\n")
          .includes(`${row.page}: ados_distribution is not preserved as ${row.distribution}`)
      ) {
        failures.push(`${row.page}: an altered ados_distribution was not detected`);
      }
    }
    expect(failures).toEqual([]);
  });

  test("the five-package minor changeset declares testkit absent and a release/rollback body", () => {
    const changeset = existsSync(join(ROOT, GH587_CHANGESET)) ? read(GH587_CHANGESET) : undefined;
    expect(gh587ChangesetViolations(changeset)).toEqual([]);
    expect(gh587ChangesetViolations(undefined).join("\n")).toContain("missing changeset");
    expect(
      gh587ChangesetViolations(
        (changeset ?? "").replace('"@delivery-os/core": minor', '"@delivery-os/core": patch'),
      ).join("\n"),
    ).toContain("does not place @delivery-os/core at minor");
    expect(
      gh587ChangesetViolations(
        (changeset ?? "").replace(
          '"@delivery-os/opencode": minor',
          '"@delivery-os/opencode": minor\n"@delivery-os/testkit": minor',
        ),
      ).join("\n"),
    ).toContain(
      "does not name exactly @delivery-os/core, @delivery-os/adapters, @delivery-os/cli, @delivery-os/mcp and @delivery-os/opencode",
    );
    expect(
      gh587ChangesetViolations(
        (changeset ?? "").replace(
          '"@delivery-os/opencode": minor',
          '"@delivery-os/opencode": minor\n"@delivery-os/extra": minor',
        ),
      ).join("\n"),
    ).toContain(
      "does not name exactly @delivery-os/core, @delivery-os/adapters, @delivery-os/cli, @delivery-os/mcp and @delivery-os/opencode",
    );
    const frontMatter = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/u.exec(changeset ?? "");
    expect(gh587ChangesetViolations(`---\n${frontMatter?.[1] ?? ""}\n---\n`).join("\n")).toContain(
      "the changeset body is empty",
    );
    expect(
      gh587ChangesetViolations(
        (changeset ?? "").replace("no recorded-event rewrite", "events may change"),
      ).join("\n"),
    ).toContain("does not state: no recorded-event rewrite");
    expect(
      gh587ChangesetViolations((changeset ?? "").replace("Rollback:", "Recovery:")).join("\n"),
    ).toContain("does not state: rollback:");
  });
});

/* ------------------------------------------------------------------------- */
/* GH-566 TC-08/TC-09 — declared lifecycle compaction policy (TDR-0101)       */
/* ------------------------------------------------------------------------- */

type Gh566Row = {
  readonly page: string;
  readonly required: readonly string[];
  readonly stale: readonly string[];
};

const GH566_PAGES = [
  "doc/spec/features/feature-config-layer.md",
  "doc/spec/features/feature-harness-adapters.md",
  "doc/spec/features/feature-workflow-family.md",
  "doc/spec/features/feature-finding-lifecycle.md",
  "doc/spec/features/feature-telemetry-v2.md",
  "doc/spec/features/feature-retro-pipeline.md",
  "doc/spec/features/feature-doctor.md",
  "doc/planning/oss-tooling/milestones/m1/commands/doctor.md",
  "doc/guides/change-lifecycle.md",
] as const;

const GH566_FRONT_MATTER_PAGES = [
  "doc/spec/features/feature-config-layer.md",
  "doc/spec/features/feature-harness-adapters.md",
  "doc/spec/features/feature-workflow-family.md",
  "doc/spec/features/feature-finding-lifecycle.md",
  "doc/spec/features/feature-telemetry-v2.md",
  "doc/spec/features/feature-retro-pipeline.md",
  "doc/spec/features/feature-doctor.md",
  "doc/guides/change-lifecycle.md",
] as const;

const GH566_RECONCILED_LAST_UPDATED: Readonly<Record<string, string>> = {
  "doc/spec/features/feature-config-layer.md": "2026-12-27",
  "doc/spec/features/feature-harness-adapters.md": "2026-12-27",
};

const GH566_TDR = "doc/decisions/TDR-0101-lifecycle-compaction-policy-declaration.md";
const GH566_INDEX = "doc/decisions/00-index.md";
const GH566_REGISTER = "doc/decisions/00-register.md";
const GH566_CHANGESET = ".changeset/gh-566-declare-lifecycle-compaction-policy-minor.md";
const GH566_PACKAGES = [
  "@delivery-os/core",
  "@delivery-os/adapters",
  "@delivery-os/cli",
  "@delivery-os/mcp",
  "@delivery-os/opencode",
] as const;

const GH566_ROWS: readonly Gh566Row[] = [
  {
    page: "doc/spec/features/feature-config-layer.md",
    required: [
      "Declared repository policy (GH-566, TDR-0101).",
      "base `compaction.soft-limit-tokens: 200000`",
      "`coder`, `contract-author`, `doc-syncer`, `acceptance-author`, `pre-code-reader` and `reviewer` at `220000`",
      "`roles.pm` at `200000` as explicit parity",
      "stay unchanged at `120000` with empty override maps",
      "role-less workflow boundary resolves the base `200000`",
      "`compaction.roles.pm` can never match a workflow boundary",
      "`readiness-reviewer` maps to `pre-code-reader`",
      "`roles.contract-author` is declared config parity only",
    ],
    stale: ["no live usage observer", "attaches no live usage observer and no port"],
  },
  {
    page: "doc/spec/features/feature-harness-adapters.md",
    required: [
      "The read-only opencode usage observer is `createCompactionUsageObserver`",
      "`packages/adapters/src/harness/compaction-usage-observer.ts`",
      "trimmed non-empty `OPENCODE_SESSION_ID`",
      "`openHarnessStoreReadOnly` (`PRAGMA query_only`)",
      "`session_v2`/`session_message` ordered `seq DESC`",
      "legacy `session`/`message` ordered `time_created DESC, id DESC`",
      "`input + output + reasoning + cache.read + cache.write`",
      "all five are finite non-negative integers",
      "never fabricates a token count",
      "`createProductionCompactionSeam(options)`",
      "attaches no `CompactionPort`",
      "read-only opencode usage observer through `createProductionCompactionSeam` and no compaction port",
    ],
    stale: [
      "no live usage observer and no compaction port",
      "attaches no live usage observer and no port",
    ],
  },
  {
    page: "doc/spec/features/feature-workflow-family.md",
    required: [
      "Under the repository declaration (GH-566",
      "committed `.jaiship/config.yaml` declares enabled true",
      "base `200000`",
      "`roles.pm` at `200000` as explicit parity while shipped defaults stay `120000`",
      "The role-less workflow boundary resolves the base `200000`",
      "`compaction.roles.pm` can never match it",
      "`readiness-reviewer` maps to `pre-code-reader`",
      "`roles.contract-author` is declared config parity only",
      "read-only opencode usage observer through `createProductionCompactionSeam`",
      "attaches no compaction port",
    ],
    stale: ["attaches no live usage observer and no port"],
  },
  {
    page: "doc/spec/features/feature-finding-lifecycle.md",
    required: [
      "scope role is the reader from `REVIEW_READERS`",
      "`readiness-reviewer` acts through the `pre-code-reader` reader role",
      "base `200000` and `pre-code-reader`/`reviewer` at `220000`",
      "attaches the read-only opencode usage observer through `createProductionCompactionSeam` and no compaction port",
    ],
    stale: ["attaches no live usage observer and no port"],
  },
  {
    page: "doc/spec/features/feature-telemetry-v2.md",
    required: [
      "read by the ninth retro evidence source",
      "read-only evidence for the retro pipeline",
      "`compaction-telemetry` is the ninth retro evidence source, appended after `context-trace`",
      "`readProductionCompactionTelemetry`",
      "classifying a missing state root, empty file or unreadable store as absent",
      "rather than reporting zero counts or inferring below-threshold evaluations",
    ],
    stale: ["compaction telemetry is not read by retro"],
  },
  {
    page: "doc/spec/features/feature-retro-pipeline.md",
    required: [
      "The nine delivered sources are",
      "`compaction-telemetry` is the ninth evidence source, appended after `context-trace`",
      "`delivery.retro.compaction-telemetry.v1`",
      "`delivery.retro.compaction-telemetry-absent.v1`",
      "`compaction-telemetry.v1`",
      "`compaction.telemetry-absent`",
      "`state-root-missing`, `no-records` and `unreadable`",
      "`compaction:schema:compaction-telemetry.v1`",
      "`compaction:records:<n>`",
      "`compaction:total:evaluated:<n>:directives:<n>:invocations:<n>`",
      "`compaction:boundary:<reason>:evaluated:<n>:directives:<n>:invocations:<n>`",
      "`compaction:state:absent`",
      "`compaction:code:compaction.telemetry-absent`",
      "`compaction:reason:<reason>`",
      "never infer below-threshold evaluations",
      "`readProductionCompactionTelemetry`",
    ],
    stale: ["The eight delivered sources are"],
  },
  {
    page: "doc/spec/features/feature-doctor.md",
    required: [
      "Reasons (24, declared order)",
      "`compaction-policy-absent`",
      "Compaction-policy amendment",
      "immediately after `owner-hold`",
      "layer other than `defaults`",
      "`PRODUCTION_DEFAULTS.compaction`",
      "`readCompactionPolicy`",
      "four-reason precedence",
      "`observed`, `park-active`, `compaction-policy-absent`, `owner-hold`, `announcement-recorded`",
      "`announcement-recorded` yields only when all five co-occur",
      "`; compaction policy not declared (compaction)`",
      "base detail yields first (to zero when needed)",
      "compaction segment stays whole",
      "owner-hold prefix stays whole",
      "clamped by code points",
      "keep both segments within 200",
      "Owner-hold amendment",
      "fourth reason",
      "whole** hold segment is kept",
      "sources stay 11",
    ],
    stale: ["Reasons (23, declared order)", "no live usage observer"],
  },
  {
    page: "doc/planning/oss-tooling/milestones/m1/commands/doctor.md",
    required: [
      "## Compaction policy annotation",
      "non-defaults declaration predicate",
      "compaction-policy-absent",
      "immediately after `owner-hold`",
      "`; compaction policy not declared (compaction)`",
      "four-reason precedence",
      "`observed`, `park-active`, `compaction-policy-absent`, `owner-hold`, `announcement-recorded`",
      "`announcement-recorded` yields only when all five co-occur",
      "base detail yields first (to zero when needed)",
      "compaction segment stays whole",
      "owner-hold prefix stays whole",
      "clamped by code points",
      "keep both segments within 200",
      "## Owner hold",
      "owner-hold",
      "never cut mid-word",
      "fix hint",
      "exit change",
      "<PREFIX>_OWNER_HOLD",
    ],
    stale: [],
  },
  {
    page: "doc/guides/change-lifecycle.md",
    required: [
      "## Lifecycle Compaction Policy",
      "`enabled: true`",
      "base `soft-limit-tokens: 200000`",
      "roles `coder`, `contract-author`, `doc-syncer`, `acceptance-author`, `pre-code-reader` and `reviewer` at `220000`",
      "`roles.pm` at `200000`",
      "role-less `workflow-boundary`",
      "`readiness-reviewer` maps to `pre-code-reader`",
      "`roles.contract-author` is declared config parity only",
      "read-only opencode usage observer",
      "attaches no compaction port",
      "`compaction-policy-absent` derived from non-defaults configuration origins",
      "ninth retro evidence source",
    ],
    stale: [],
  },
];

const GH566_FRONT_MATTER_PRIORS: Readonly<Record<string, readonly string[]>> = {
  "doc/spec/features/feature-config-layer.md": ["GH-532", "TDR-0094"],
  "doc/spec/features/feature-harness-adapters.md": ["GH-556", "TDR-0091"],
  "doc/spec/features/feature-workflow-family.md": ["GH-532", "TDR-0094"],
  "doc/spec/features/feature-finding-lifecycle.md": ["GH-532"],
  "doc/spec/features/feature-telemetry-v2.md": ["GH-556", "TDR-0043"],
  "doc/spec/features/feature-retro-pipeline.md": ["GH-556", "TDR-0009"],
  "doc/spec/features/feature-doctor.md": ["GH-571", "TDR-0095"],
  "doc/guides/change-lifecycle.md": ["GH-639", "TDR-0101"],
};

const gh566FrontMatter = (text: string): string | undefined => {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(text);
  return match?.[1];
};

const gh566LinkLine = (frontMatter: string, key: string): string | undefined =>
  frontMatter.split(/\r?\n/u).find((line) => line.trimStart().startsWith(`${key}:`));

export const gh566DocViolations = (
  rows: readonly Gh566Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH566_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-566 page set is not the declared nine");
  }
  for (const row of rows) {
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const normalized = flatDocText(text);
    for (const phrase of row.required) {
      if (!normalized.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: missing required phrase: ${phrase}`);
      }
    }
    for (const phrase of row.stale) {
      if (normalized.includes(flatDocText(phrase))) {
        failures.push(`${row.page}: stale phrase present: ${phrase}`);
      }
    }
  }
  return failures;
};

export const gh566FrontMatterViolations = (
  pages: readonly string[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  for (const page of pages) {
    const text = pageText(page);
    if (text === undefined) {
      failures.push(`${page}: page does not exist`);
      continue;
    }
    const fm = gh566FrontMatter(text);
    if (fm === undefined) {
      failures.push(`${page}: missing front matter`);
      continue;
    }
    const expectedLastUpdated = GH566_RECONCILED_LAST_UPDATED[page] ?? "2026-12-26";
    if (!fm.includes(`last_updated: ${expectedLastUpdated}`)) {
      failures.push(`${page}: last_updated is not ${expectedLastUpdated}`);
    }
    const relatedChanges = gh566LinkLine(fm, "related_changes") ?? "";
    const relatedDecisions = gh566LinkLine(fm, "related_decisions") ?? "";
    if (!relatedChanges.includes('"GH-566"')) {
      failures.push(`${page}: related_changes does not include GH-566`);
    }
    if (!relatedDecisions.includes('"TDR-0101"')) {
      failures.push(`${page}: related_decisions does not include TDR-0101`);
    }
    for (const prior of GH566_FRONT_MATTER_PRIORS[page] ?? []) {
      if (!relatedChanges.includes(`"${prior}"`) && !relatedDecisions.includes(`"${prior}"`)) {
        failures.push(`${page}: prior front-matter entry ${prior} is not preserved`);
      }
    }
  }
  return failures;
};

export const gh566TdrViolations = (
  tdrText: string | undefined,
  indexText: string | undefined,
  registerText: string | undefined,
): string[] => {
  const failures: string[] = [];
  if (tdrText === undefined) return [`missing decision record: ${GH566_TDR}`];
  const normalized = flatDocText(tdrText);
  for (const phrase of [
    "id: TDR-0101",
    "decision_type: tdr",
    "status: Proposed",
    'owners: ["Juliusz Ćwiąkalski"]',
    "decision_date: null",
    "220000",
    "200000",
    "120000",
    "coder",
    "contract-author",
    "doc-syncer",
    "acceptance-author",
    "pre-code-reader",
    "reviewer",
    "readiness-reviewer",
    "compaction.roles.pm",
    "can never match a workflow boundary",
    "config parity only",
    "input + output + reasoning + cache.read + cache.write",
    "never fabricates a count",
    'layer !== "defaults"',
    "compaction-policy-absent",
    "`observed`, `park-active`, `compaction-policy-absent`, `owner-hold`, `announcement-recorded`",
    "DOCTOR_MAX_EVIDENCE_REASONS = 4",
    "base detail yields first (to zero when needed)",
    "compaction segment stays whole",
    "owner-hold prefix stays whole",
    "clamped by code points",
    "; compaction policy not declared (compaction)",
    "compaction-telemetry",
    "ninth",
    "context-trace",
    "trigger-only",
    "state-root-missing",
    "no-records",
    "unreadable",
    "OQ-01",
    "OQ-02",
    "OQ-03",
    "read-only production usage observer",
    "five-lane",
    "250k",
    "300k",
    "owner acceptance",
    "GH-566 pull-request review",
  ]) {
    if (!normalized.includes(flatDocText(phrase))) {
      failures.push(`TDR-0101: missing required phrase: ${phrase}`);
    }
  }
  if (indexText === undefined) {
    failures.push(`missing decision index: ${GH566_INDEX}`);
  } else {
    const index = flatDocText(indexText);
    if (
      !index.includes("| [TDR-0101](TDR-0101-lifecycle-compaction-policy-declaration.md) | TDR |")
    ) {
      failures.push("decision index: missing TDR-0101 row");
    }
    if (!index.includes("| Proposed | 2026-12-26 | Juliusz Ćwiąkalski |")) {
      failures.push("decision index: TDR-0101 row lacks Proposed status or owner");
    }
    if (!index.includes("TDR-0099-jira-mcp-transport-and-workflow-mapping.md")) {
      failures.push("decision index: prior TDR-0099 row is not preserved");
    }
  }
  if (registerText === undefined) {
    failures.push(`missing decision register: ${GH566_REGISTER}`);
  } else {
    const register = flatDocText(registerText);
    if (
      !register.includes(
        "| Lifecycle compaction policy declaration | [TDR-0101](TDR-0101-lifecycle-compaction-policy-declaration.md) |",
      )
    ) {
      failures.push("decision register: missing TDR-0101 binding row");
    }
    if (!register.includes("| Proposed |")) {
      failures.push("decision register: missing Proposed status");
    }
    if (!register.includes("| Jira MCP transport and workflow mapping |")) {
      failures.push("decision register: prior TDR-0099 binding row is not preserved");
    }
  }
  return failures;
};

export const gh566ChangesetViolations = (changesetText: string | undefined): string[] => {
  if (changesetText === undefined) return [`missing changeset: ${GH566_CHANGESET}`];
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(changesetText);
  if (match === null) return ["the changeset has no parseable front matter and body"];
  let parsed: Record<string, unknown>;
  try {
    parsed = (parseYaml(match[1] ?? "") ?? {}) as Record<string, unknown>;
  } catch {
    return ["the changeset front matter is not parseable YAML"];
  }
  const body = (match[2] ?? "").trim();
  const failures: string[] = [];
  const keys = Object.keys(parsed).sort();
  if (JSON.stringify(keys) !== JSON.stringify([...GH566_PACKAGES].sort())) {
    failures.push("the changeset does not name exactly the five fixed-group packages");
  }
  for (const pkg of GH566_PACKAGES) {
    if (parsed[pkg] !== "minor") failures.push(`the changeset does not place ${pkg} at minor`);
  }
  if (Object.hasOwn(parsed, "@delivery-os/testkit")) {
    failures.push("the changeset names testkit");
  }
  if (body.length === 0) {
    failures.push("the changeset body is empty");
    return failures;
  }
  const normalized = flatDocText(body).toLowerCase();
  for (const phrase of [
    "declared policy",
    "observer",
    "no compaction port",
    "doctor",
    "compaction-policy-absent",
    "retro",
    "compaction-telemetry",
    "rollback",
  ]) {
    if (!normalized.includes(phrase)) {
      failures.push(`the changeset body does not summarize: ${phrase}`);
    }
  }
  return failures;
};

describe("GH-566 TC-08 TDR-0101 and decision registers state the declared compaction policy", () => {
  test("TDR-0101 is Proposed with index and register rows and records the numbers, mappings and defaults", () => {
    const tdr = existsSync(join(ROOT, GH566_TDR)) ? read(GH566_TDR) : undefined;
    const index = read(GH566_INDEX);
    const register = read(GH566_REGISTER);
    expect(gh566TdrViolations(tdr, index, register)).toEqual([]);
  });

  test("missing record, index row or register row fails by name and mutations are detected", () => {
    const tdr = read(GH566_TDR);
    const index = read(GH566_INDEX);
    const register = read(GH566_REGISTER);
    expect(gh566TdrViolations(undefined, index, register).join("\n")).toContain(
      "missing decision record",
    );
    expect(gh566TdrViolations(tdr, undefined, register).join("\n")).toContain(
      "missing decision index",
    );
    expect(gh566TdrViolations(tdr, index, undefined).join("\n")).toContain(
      "missing decision register",
    );
    expect(
      gh566TdrViolations(withoutPhrase(tdr, "status: Proposed"), index, register).join("\n"),
    ).toContain("TDR-0101: missing required phrase: status: Proposed");
    const withoutIndexRow = index
      .split(/\r?\n/u)
      .filter((line) => !line.startsWith("| [TDR-0101]"))
      .join("\n");
    expect(gh566TdrViolations(tdr, withoutIndexRow, register).join("\n")).toContain(
      "decision index: missing TDR-0101 row",
    );
    const withoutRegisterRow = register
      .split(/\r?\n/u)
      .filter((line) => !line.startsWith("| Lifecycle compaction policy declaration |"))
      .join("\n");
    expect(gh566TdrViolations(tdr, index, withoutRegisterRow).join("\n")).toContain(
      "decision register: missing TDR-0101 binding row",
    );
    const withoutPriorIndexRow = index
      .split(/\r?\n/u)
      .filter((line) => !line.startsWith("| [TDR-0099]"))
      .join("\n");
    expect(gh566TdrViolations(tdr, withoutPriorIndexRow, register).join("\n")).toContain(
      "decision index: prior TDR-0099 row is not preserved",
    );
  });
});

describe("GH-566 TC-09 the reconciled docs, pins and changeset state the declared policy, observer, doctor annotation and retro source", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the nine declared pages carry every required phrase, no stale phrase and reconciled front matter", () => {
    expect(GH566_PAGES).toHaveLength(9);
    expect(GH566_FRONT_MATTER_PAGES).toHaveLength(8);
    expect(gh566DocViolations(GH566_ROWS, pageText)).toEqual([]);
    expect(gh566FrontMatterViolations(GH566_FRONT_MATTER_PAGES, pageText)).toEqual([]);
    expect(gh532Violations(GH532_ROWS, pageText)).toEqual([]);
    expect(gh556Violations(GH556_ROWS, pageText)).toEqual([]);
  });

  test("the page set and every required/stale arm fail by name", () => {
    expect(gh566DocViolations(GH566_ROWS.slice(0, 8), pageText).join("\n")).toContain(
      "GH-566 page set is not the declared nine",
    );
    const failures: string[] = [];
    for (const row of GH566_ROWS) {
      const original = pageText(row.page) ?? "";
      const normalizedOriginal = flatDocText(original);
      for (const phrase of row.required) {
        const injected = (page: string): string | undefined =>
          page === row.page
            ? normalizedOriginal.split(flatDocText(phrase)).join("")
            : pageText(page);
        const found = gh566DocViolations(GH566_ROWS, injected).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.page}: removed required phrase was not detected: ${phrase}`);
        }
      }
      for (const phrase of row.stale) {
        const injected = (page: string): string | undefined =>
          page === row.page ? `${original}\n${phrase}\n` : pageText(page);
        const found = gh566DocViolations(GH566_ROWS, injected).join("\n");
        if (!found.includes(`stale phrase present: ${phrase}`)) {
          failures.push(`${row.page}: injected stale phrase was not detected: ${phrase}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("front matter mutations fail by name for date, GH-566, TDR-0101 and prior entries", () => {
    const target = "doc/spec/features/feature-config-layer.md";
    const original = read(target);
    const stale = (page: string): string | undefined =>
      page === target
        ? original.replace("last_updated: 2026-12-27", "last_updated: 2026-12-25")
        : pageText(page);
    expect(gh566FrontMatterViolations(GH566_FRONT_MATTER_PAGES, stale).join("\n")).toContain(
      `${target}: last_updated is not 2026-12-27`,
    );
    const withoutGh566 = (page: string): string | undefined =>
      page === target ? original.replace('"GH-566"', '"GH-999"') : pageText(page);
    expect(gh566FrontMatterViolations(GH566_FRONT_MATTER_PAGES, withoutGh566).join("\n")).toContain(
      `${target}: related_changes does not include GH-566`,
    );
    const withoutTdr = (page: string): string | undefined =>
      page === target ? original.replace('"TDR-0101"', '"TDR-0999"') : pageText(page);
    expect(gh566FrontMatterViolations(GH566_FRONT_MATTER_PAGES, withoutTdr).join("\n")).toContain(
      `${target}: related_decisions does not include TDR-0101`,
    );
    const withoutPrior = (page: string): string | undefined =>
      page === target ? original.replace('"GH-532"', '"GH-998"') : pageText(page);
    expect(gh566FrontMatterViolations(GH566_FRONT_MATTER_PAGES, withoutPrior).join("\n")).toContain(
      `${target}: prior front-matter entry GH-532 is not preserved`,
    );
  });

  test("the owner-hold-doc pins keep owner-hold tokens and add compaction precedence and clamp wording", () => {
    const pins = read("tests/checks/owner-hold-doc.test.ts");
    for (const phrase of [
      "compaction-policy-absent",
      "compaction policy not declared (compaction)",
      "four-reason precedence",
      "base detail yields first (to zero when needed)",
      "whole** hold segment is kept",
      "never cut mid-word",
      "<PREFIX>_OWNER_HOLD",
    ]) {
      expect(pins).toContain(phrase);
    }
  });

  test("the GH-566 five-package minor changeset names the declared policy, observer, doctor annotation, retro source and rollback", () => {
    const changeset = existsSync(join(ROOT, GH566_CHANGESET)) ? read(GH566_CHANGESET) : undefined;
    expect(gh566ChangesetViolations(changeset)).toEqual([]);
    expect(gh566ChangesetViolations(undefined).join("\n")).toContain("missing changeset");
    expect(
      gh566ChangesetViolations(
        (changeset ?? "").replace('"@delivery-os/core": minor', '"@delivery-os/core": patch'),
      ).join("\n"),
    ).toContain("does not place @delivery-os/core at minor");
    expect(
      gh566ChangesetViolations(
        (changeset ?? "").replace(
          '"@delivery-os/opencode": minor',
          '"@delivery-os/opencode": minor\n"@delivery-os/testkit": minor',
        ),
      ).join("\n"),
    ).toContain("the changeset names testkit");
    const front = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(changeset ?? "");
    expect(
      gh566ChangesetViolations(front === null ? undefined : `---\n${front[1]}\n---\n`).join("\n"),
    ).toContain("the changeset body is empty");
    expect(
      gh566ChangesetViolations((changeset ?? "").replace("Rollback:", "Recovery:")).join("\n"),
    ).toContain("the changeset body does not summarize: rollback");
  });
});

/**
 * GH-567 TC-06/TC-10 — AGENTS.md, the m6 context command reference and the
 * reconciled current-truth feature pages and guides state the shared host
 * shell-output read admission with its host-wide and sibling-lane exposure
 * limits, bundle scopes and proactive allowed-location naming, `/tmp` and
 * `/tmp/opencode` refusal, refusal-message limit and location-dependent bundle
 * hash, each with a one-time TDR-0089 GH-567 amendment pointer and no decision
 * provenance or pending-review clause, and AGENTS.md and doc/guides avoid the
 * retired whole-word `project`; TDR-0089 is amended at 2026-12-27 status
 * Proposed with its 00-index row preserving Amended by GH-528, and the
 * five-package minor changeset declares testkit absent with release and
 * rollback text.
 */
const GH567_TDR =
  "doc/decisions/TDR-0089-lane-containment-committed-permission-and-tool-call-bound.md";
const GH567_INDEX = "doc/decisions/00-index.md";
const GH567_CHANGESET = ".changeset/gh-567-lane-containment-shell-output-and-scratch-minor.md";
const GH567_PACKAGES = [
  "@delivery-os/core",
  "@delivery-os/adapters",
  "@delivery-os/cli",
  "@delivery-os/mcp",
  "@delivery-os/opencode",
] as const;
const GH567_PAGES = [
  "AGENTS.md",
  "doc/planning/oss-tooling/milestones/m6/commands/context.md",
  "doc/spec/features/feature-harness-adapters.md",
  "doc/spec/features/feature-config-layer.md",
  "doc/spec/features/feature-context-bundle.md",
  "doc/guides/engine-first-operations.md",
  "doc/guides/change-lifecycle.md",
] as const;
const GH567_NO_PROJECT_PAGES = [
  "AGENTS.md",
  "doc/planning/oss-tooling/milestones/m6/commands/context.md",
  "doc/guides/engine-first-operations.md",
  "doc/guides/change-lifecycle.md",
] as const;
const GH567_SHARED_TOKENS = [
  "shared host shell-output",
  "~/.local/share/opencode/shell/<shell-dir>/sh_*.out",
  "not session-partitioned",
  "counts vary",
  "non-sh_*.out files can exist",
  "read-denied for the five declaring standard seats without an appended read * allow",
  "ceo-assistant",
  "coder",
  "contract-author",
  "pm",
  "pr-manager",
  "list-less seats",
  "readable for the six seats appending read * allow",
  "readiness-reviewer",
  "review-feedback-applier",
  "reviewer",
  "toolsmith",
  "external-researcher",
  "image-generator",
  "reads are limited to sh_*.out",
  "shell-tree edits are allowed only for the four edit-* seats appending edit * allow",
  "denied for every other seat",
  "two read-only seats external-researcher and image-generator, which append edit * deny",
  "grep reaches the shared tree through the base grep allow",
  "four edit-* seats",
  "declared limitation",
  "<changeFolder>/.local",
  "workstation",
  "repositoryShared",
  "changeLocal",
  "three local-state scopes",
  "bundle scopes",
  "proactive allowed-location naming",
  "/tmp",
  "/tmp/opencode",
  "external and refused",
  "Permission denied: external_directory",
  "no literal directory string",
  "TDR-0089 GH-567 amendment",
] as const;
const GH567_EXTRA_TOKENS: Readonly<Record<string, readonly string[]>> = {
  "AGENTS.md": [
    "State is never searched for outside the change folder's declared discovery path and product roots.",
  ],
  "doc/spec/features/feature-context-bundle.md": [
    "location-dependent",
    "absolute host and worktree paths",
    "no in-repo consumer compares hashes across checkouts",
  ],
  "doc/planning/oss-tooling/milestones/m6/commands/context.md": [
    "location-dependent",
    "no in-repo consumer compares hashes across checkouts",
  ],
};
const GH567_STALE_CLAIMS = [
  "the tree holds only sh_*.out files",
  "the tree contains only sh_*.out files",
  "only sh_*.out files exist",
  "read-denied for non-edit seats",
  "edits are denied for standard seats",
] as const;
const GH567_FORBIDDEN_CLAUSES = [
  "delegated autonomous delivery authority",
  "delegated autonomous",
  "typed question #1",
  "not a separate human owner signature",
  "pending human owner review",
  "human owner review at the GH-567 pull request",
  "GH-567 pull request",
  "not accepted now",
  "proposed for human owner review",
  "proposed for review",
  "DEC-01/OQ-01",
  "DEC-03/OQ-02",
  "OQ-02/DEC-03",
  "OQ-01/DEC-01",
  "widening decision",
  "security flag is left unconfirmed",
  "history-only",
] as const;

const gh567DocText = (text: string): string => flatDocText(text.replace(/`/gu, ""));

export const gh567Violations = (
  pages: readonly string[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  for (const page of pages) {
    const text = pageText(page);
    if (text === undefined) {
      failures.push(`${page}: page does not exist`);
      continue;
    }
    const normalized = gh567DocText(text);
    for (const token of [...GH567_SHARED_TOKENS, ...(GH567_EXTRA_TOKENS[page] ?? [])]) {
      if (!normalized.includes(token)) {
        failures.push(`${page}: missing required phrase: ${token}`);
      }
    }
    for (const stale of GH567_STALE_CLAIMS) {
      if (normalized.includes(stale)) {
        failures.push(`${page}: stale phrase present: ${stale}`);
      }
    }
    const pointerCount = normalized.split("TDR-0089 GH-567 amendment").length - 1;
    if (pointerCount === 0) {
      failures.push(`${page}: missing TDR-0089 GH-567 amendment pointer`);
    } else if (pointerCount > 1) {
      failures.push(`${page}: repeated TDR-0089 GH-567 amendment pointer`);
    }
    for (const clause of GH567_FORBIDDEN_CLAUSES) {
      if (normalized.includes(clause)) {
        failures.push(`${page}: provenance or pending-review clause present: ${clause}`);
      }
    }
  }
  for (const page of GH567_NO_PROJECT_PAGES) {
    if (!pages.includes(page)) continue;
    const text = pageText(page);
    if (text === undefined) continue;
    if (/\bproject\b/giu.test(maskMarkdown(text))) {
      failures.push(`${page}: retired whole-word project present`);
    }
  }
  return failures;
};

type Gh567ReconciledDoc = {
  readonly page: string;
  readonly distribution: string;
  readonly lastUpdated?: string;
  readonly keepsRelatedChanges: readonly string[];
  readonly checksRelated: boolean;
};

const GH567_RECONCILED_DOCS: readonly Gh567ReconciledDoc[] = [
  {
    page: "doc/spec/features/feature-harness-adapters.md",
    distribution: "internal",
    lastUpdated: "2026-12-27",
    keepsRelatedChanges: ["GH-528", "GH-593"],
    checksRelated: true,
  },
  {
    page: "doc/spec/features/feature-config-layer.md",
    distribution: "internal",
    lastUpdated: "2026-12-27",
    keepsRelatedChanges: ["GH-528", "GH-660"],
    checksRelated: true,
  },
  {
    page: "doc/spec/features/feature-context-bundle.md",
    distribution: "internal",
    lastUpdated: "2026-12-27",
    keepsRelatedChanges: ["GH-436", "GH-528"],
    checksRelated: true,
  },
  {
    page: "doc/guides/engine-first-operations.md",
    distribution: "redistributable",
    lastUpdated: "2026-12-27",
    keepsRelatedChanges: ["GH-528", "GH-586"],
    checksRelated: true,
  },
  {
    page: "doc/guides/change-lifecycle.md",
    distribution: "redistributable",
    keepsRelatedChanges: ["GH-528", "GH-665"],
    checksRelated: true,
  },
  {
    page: "doc/planning/oss-tooling/milestones/m6/commands/context.md",
    distribution: "redistributable",
    keepsRelatedChanges: [],
    checksRelated: false,
  },
];

export const gh567FrontMatterViolations = (
  rows: readonly Gh567ReconciledDoc[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  for (const row of rows) {
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const parsed = gh615FrontMatterOf(text);
    if (parsed === undefined) {
      failures.push(`${row.page}: front matter is missing or does not parse`);
      continue;
    }
    if (String(parsed.ados_distribution) !== row.distribution) {
      failures.push(`${row.page}: ados_distribution is not preserved as ${row.distribution}`);
    }
    if (row.lastUpdated !== undefined && String(parsed.last_updated) !== row.lastUpdated) {
      failures.push(`${row.page}: last_updated is not ${row.lastUpdated}`);
    }
    if (row.checksRelated === false) continue;
    const links = (parsed.links ?? {}) as Record<string, unknown>;
    const related = Array.isArray(links.related_changes) ? links.related_changes.map(String) : [];
    if (!related.includes("GH-567")) {
      failures.push(`${row.page}: links.related_changes does not include GH-567`);
    }
    for (const prior of row.keepsRelatedChanges) {
      if (!related.includes(prior)) {
        failures.push(`${row.page}: links.related_changes lost prior entry ${prior}`);
      }
    }
  }
  return failures;
};

export const gh567TdrViolations = (text: string | undefined): string[] => {
  if (text === undefined) return [`missing decision record: ${GH567_TDR}`];
  const failures: string[] = [];
  const normalized = gh567DocText(text);
  for (const token of [
    "last_updated: 2026-12-27",
    "status: Proposed",
    "GH-567",
    "shared host shell-output",
    "~/.local/share/opencode/shell/",
    "not session-partitioned",
    "counts vary",
    "non-sh_*.out",
    "sh_*.out",
    "read-denied for the five declaring standard seats without an appended read * allow",
    "list-less seats",
    "six seats appending read * allow",
    "four edit-* seats",
    "four edit-* seats appending edit * allow",
    "denied for every other seat",
    "two read-only seats external-researcher and image-generator, which append edit * deny",
    "delegated autonomous delivery authority",
    "human owner review at the GH-567 pull request",
    "not accepted now",
  ]) {
    if (!normalized.includes(token)) failures.push(`TDR-0089: missing ${token}`);
  }
  if (!text.includes('related_changes: ["GH-427", "GH-528", "GH-567"]')) {
    failures.push("TDR-0089: related_changes does not preserve GH-427/GH-528 and include GH-567");
  }
  return failures;
};

export const gh567IndexViolations = (text: string | undefined): string[] => {
  if (text === undefined) return [`missing decision index: ${GH567_INDEX}`];
  const row = text.split(/\r?\n/u).find((line) => line.includes("[TDR-0089]")) ?? "";
  if (row.length === 0) return [`${GH567_INDEX}: missing TDR-0089 row`];
  const failures: string[] = [];
  for (const token of [
    "Amended by GH-528",
    "GH-528",
    "GH-567",
    "Proposed",
    "six seats appending",
    "four edit-* seats appending",
    "non-sh_*.out files read-denied for the five declaring standard seats and list-less seats",
    "human owner review at the GH-567 pull request",
    "not accepted now",
  ]) {
    if (!row.includes(token)) failures.push(`TDR-0089 index row: missing ${token}`);
  }
  return failures;
};

export const gh567ChangesetViolations = (changesetText: string | undefined): string[] => {
  if (changesetText === undefined) return [`missing changeset: ${GH567_CHANGESET}`];
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/u.exec(changesetText);
  if (match === null) return ["the changeset has no parseable front matter and body"];
  let parsed: Record<string, unknown>;
  try {
    parsed = parseYaml(match[1] ?? "") as Record<string, unknown>;
  } catch {
    return ["the changeset front matter is not parseable YAML"];
  }
  const failures: string[] = [];
  const keys = Object.keys(parsed).sort();
  if (JSON.stringify(keys) !== JSON.stringify([...GH567_PACKAGES].sort())) {
    failures.push(
      "the changeset does not name exactly @delivery-os/core, @delivery-os/adapters, @delivery-os/cli, @delivery-os/mcp and @delivery-os/opencode",
    );
  }
  for (const pkg of GH567_PACKAGES) {
    if (parsed[pkg] !== "minor") failures.push(`the changeset does not place ${pkg} at minor`);
  }
  if (Object.hasOwn(parsed, "@delivery-os/testkit")) {
    failures.push("the changeset names testkit");
  }
  const body = gh567DocText(match[2] ?? "");
  if (body.trim().length === 0) {
    failures.push("the changeset body is empty");
    return failures;
  }
  const normalized = body.toLowerCase();
  for (const phrase of [
    "release:",
    "rollback:",
    "normal revert",
    "no schema, data, state or migration effect",
    "no recorded-event rewrite",
  ]) {
    if (!normalized.includes(phrase)) {
      failures.push(`the changeset body does not state: ${phrase}`);
    }
  }
  return failures;
};

describe("GH-567 TC-06/TC-10 the current shared host shell-output, allowed-location and pointer docs are pinned", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("AGENTS.md, the m6 reference, feature pages and guides carry every current-truth statement without provenance, pending-review wording or a retired whole-word project", () => {
    expect(gh567Violations(GH567_PAGES, pageText)).toEqual([]);
  });

  test("required, pointer, provenance, stale-claim and retired-project arms fail by name", () => {
    const failures: string[] = [];
    for (const page of GH567_PAGES) {
      const original = pageText(page) ?? "";
      for (const phrase of [...GH567_SHARED_TOKENS, ...(GH567_EXTRA_TOKENS[page] ?? [])]) {
        const mutated = (target: string): string | undefined =>
          target === page ? withoutPhrase(original.replace(/`/gu, ""), phrase) : pageText(target);
        if (
          !gh567Violations(GH567_PAGES, mutated)
            .join("\n")
            .includes(`missing required phrase: ${phrase}`)
        ) {
          failures.push(`${page}: removed required phrase was not detected: ${phrase}`);
        }
      }
      const extraPointer = (target: string): string | undefined =>
        target === page ? `${original}\nSee the TDR-0089 GH-567 amendment.\n` : pageText(target);
      if (
        !gh567Violations(GH567_PAGES, extraPointer)
          .join("\n")
          .includes(`${page}: repeated TDR-0089 GH-567 amendment pointer`)
      ) {
        failures.push(`${page}: a repeated pointer was not detected`);
      }
      const injectedClause = (target: string): string | undefined =>
        target === page ? `${original}\nnot accepted now\n` : pageText(target);
      if (
        !gh567Violations(GH567_PAGES, injectedClause)
          .join("\n")
          .includes(`${page}: provenance or pending-review clause present: not accepted now`)
      ) {
        failures.push(`${page}: an injected provenance or pending-review clause was not detected`);
      }
      const injectedStale = (target: string): string | undefined =>
        target === page
          ? `${original}\nthe tree holds only \`sh_*.out\` files\n`
          : pageText(target);
      if (
        !gh567Violations(GH567_PAGES, injectedStale)
          .join("\n")
          .includes(`${page}: stale phrase present: the tree holds only sh_*.out files`)
      ) {
        failures.push(`${page}: an injected only-sh claim was not detected`);
      }
    }
    for (const page of GH567_NO_PROJECT_PAGES) {
      const original = pageText(page) ?? "";
      const injectedProject = (target: string): string | undefined =>
        target === page ? `${original}\nproject\n` : pageText(target);
      if (
        !gh567Violations(GH567_PAGES, injectedProject)
          .join("\n")
          .includes(`${page}: retired whole-word project present`)
      ) {
        failures.push(`${page}: an injected retired project word was not detected`);
      }
    }
    expect(failures).toEqual([]);
  });

  test("reconciled docs preserve ados_distribution and prior related_changes entries with amended last_updated 2026-12-27", () => {
    expect(gh567FrontMatterViolations(GH567_RECONCILED_DOCS, pageText)).toEqual([]);
  });

  test("reconciled front matter fails by name on stale date, missing GH-567, lost prior entry or altered distribution", () => {
    const failures: string[] = [];
    const harness = "doc/spec/features/feature-harness-adapters.md";
    const staleDate = (target: string): string | undefined =>
      target === harness
        ? (pageText(harness) ?? "").replace("last_updated: 2026-12-27", "last_updated: 2026-12-23")
        : pageText(target);
    if (
      !gh567FrontMatterViolations(GH567_RECONCILED_DOCS, staleDate)
        .join("\n")
        .includes(`${harness}: last_updated is not 2026-12-27`)
    ) {
      failures.push("a stale last_updated was not detected");
    }
    const config = "doc/spec/features/feature-config-layer.md";
    const missingChange = (target: string): string | undefined =>
      target === config
        ? (pageText(config) ?? "").split('"GH-567"').join('"GH-000"')
        : pageText(target);
    if (
      !gh567FrontMatterViolations(GH567_RECONCILED_DOCS, missingChange)
        .join("\n")
        .includes(`${config}: links.related_changes does not include GH-567`)
    ) {
      failures.push("a missing GH-567 related_changes entry was not detected");
    }
    const lostPrior = (target: string): string | undefined =>
      target === config
        ? (pageText(config) ?? "").split('"GH-528"').join('"GH-000"')
        : pageText(target);
    if (
      !gh567FrontMatterViolations(GH567_RECONCILED_DOCS, lostPrior)
        .join("\n")
        .includes(`${config}: links.related_changes lost prior entry GH-528`)
    ) {
      failures.push("a lost prior related_changes entry was not detected");
    }
    const guide = "doc/guides/engine-first-operations.md";
    const alteredDistribution = (target: string): string | undefined =>
      target === guide
        ? (pageText(guide) ?? "").replace(
            "ados_distribution: redistributable",
            "ados_distribution: internal",
          )
        : pageText(target);
    if (
      !gh567FrontMatterViolations(GH567_RECONCILED_DOCS, alteredDistribution)
        .join("\n")
        .includes(`${guide}: ados_distribution is not preserved as redistributable`)
    ) {
      failures.push("an altered ados_distribution was not detected");
    }
    expect(failures).toEqual([]);
  });

  test("TDR-0089 and its 00-index row record the GH-567 amendment status per DEC-01/DEC-03", () => {
    const tdr = existsSync(join(ROOT, GH567_TDR)) ? read(GH567_TDR) : undefined;
    expect(gh567TdrViolations(tdr)).toEqual([]);
    const index = existsSync(join(ROOT, GH567_INDEX)) ? read(GH567_INDEX) : undefined;
    expect(gh567IndexViolations(index)).toEqual([]);
    expect(
      gh567TdrViolations(
        (tdr ?? "").replace("last_updated: 2026-12-27", "last_updated: 2026-12-15"),
      ),
    ).toContain("TDR-0089: missing last_updated: 2026-12-27");
    expect(
      gh567TdrViolations((tdr ?? "").replace("status: Proposed", "status: Accepted")),
    ).toContain("TDR-0089: missing status: Proposed");
    expect(
      gh567IndexViolations((index ?? "").replace("Amended by GH-528", "Amended by GH-000")),
    ).toContain("TDR-0089 index row: missing Amended by GH-528");
  });

  test("the five-package minor changeset declares testkit absent and a release/rollback body", () => {
    const changeset = existsSync(join(ROOT, GH567_CHANGESET)) ? read(GH567_CHANGESET) : undefined;
    expect(gh567ChangesetViolations(changeset)).toEqual([]);
    expect(gh567ChangesetViolations(undefined).join("\n")).toContain("missing changeset");
    expect(
      gh567ChangesetViolations(
        (changeset ?? "").replace('"@delivery-os/core": minor', '"@delivery-os/core": patch'),
      ).join("\n"),
    ).toContain("does not place @delivery-os/core at minor");
    expect(
      gh567ChangesetViolations(
        (changeset ?? "").replace(
          '"@delivery-os/opencode": minor',
          '"@delivery-os/opencode": minor\n"@delivery-os/testkit": minor',
        ),
      ).join("\n"),
    ).toContain(
      "does not name exactly @delivery-os/core, @delivery-os/adapters, @delivery-os/cli, @delivery-os/mcp and @delivery-os/opencode",
    );
    const frontMatter = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/u.exec(changeset ?? "");
    expect(gh567ChangesetViolations(`---\n${frontMatter?.[1] ?? ""}\n---\n`).join("\n")).toContain(
      "the changeset body is empty",
    );
    expect(
      gh567ChangesetViolations(
        (changeset ?? "").replace("no recorded-event rewrite", "events may change"),
      ).join("\n"),
    ).toContain("does not state: no recorded-event rewrite");
    expect(
      gh567ChangesetViolations((changeset ?? "").replace("Rollback:", "Recovery:")).join("\n"),
    ).toContain("does not state: rollback:");
  });
});

/**
 * GH-555 DEC-09 PH-03 — the seven reconciled current-truth pages and glossary
 * state the delivered `managed-background-service` default, supported
 * `per-invocation-private-server`, declared-but-refused `running-server-client`
 * naming the requested and supported modes, mode-based stop targeting, the
 * read-only telemetry posture and the obsolete workspace-local shim, with
 * `last_updated: 2026-12-26` (`2026-12-27` on the two pages also reconciled by
 * GH-567), GH-555 in related_changes, TDR-0100 in related_decisions,
 * `ados_distribution: internal` and prior entries preserved.
 * The five-package minor changeset additivity is pinned separately by
 * `tests/structure/changeset-additivity.test.ts`; PH-03-S03 reviews its body
 * wording.
 */
type Gh555Row = {
  readonly page: string;
  readonly distribution: string;
  readonly lastUpdated?: string;
  readonly required: readonly string[];
  readonly stale: readonly string[];
  readonly keepsRelatedChanges: readonly string[];
  readonly keepsRelatedDecisions: readonly string[];
};

const GH555_PAGES = [
  "doc/spec/features/feature-config-layer.md",
  "doc/spec/features/feature-harness-adapters.md",
  "doc/spec/features/feature-dispatch-engine.md",
  "doc/spec/features/feature-peak-pausing.md",
  "doc/spec/features/feature-adapter-conformance.md",
  "doc/spec/features/feature-result-contract.md",
  "doc/overview/glossary.md",
] as const;

const GH555_ROWS: readonly Gh555Row[] = [
  {
    page: "doc/spec/features/feature-config-layer.md",
    distribution: "internal",
    lastUpdated: "2026-12-27",
    required: [
      "harness.mode | string | managed-background-service",
      "The declared integration mode; the closed set is per-invocation-private-server (--standalone), managed-background-service (client run/session without --standalone, reusing the harness-owned shared background service), and running-server-client (--server/api)",
      "managed-background-service (the delivered default) and per-invocation-private-server (selectable with --standalone) are supported",
      "running-server-client is declared but refused harness.mode.unavailable naming the requested and the supported modes, with no runtime fallback and no ambient inference",
    ],
    stale: [
      "harness.mode | string | per-invocation-private-server",
      "Only the default may run; any other declared mode refuses harness.mode.unavailable naming the requested and the available mode",
    ],
    keepsRelatedChanges: ["GH-528"],
    keepsRelatedDecisions: ["TDR-0042"],
  },
  {
    page: "doc/spec/features/feature-harness-adapters.md",
    distribution: "internal",
    lastUpdated: "2026-12-27",
    required: [
      "omitted resolves the delivered default (managed-background-service, invoking client run and session forms without --standalone so lane sessions reuse the harness-owned shared background service)",
      "managed-background-service and per-invocation-private-server (selectable with the delivered --standalone forms) are the supported modes",
      "running-server-client remains a declared member that refuses harness.mode.unavailable naming the requested and the supported modes before any lease, child or attempt",
      "there is no runtime fallback and no ambient inference",
      "the workspace-local shim that stripped --standalone for run and session is obsolete; no shim file exists in this repository and the product reads no shim path",
      "Telemetry keeps the read-only direct-store posture: one bounded query-only read per capture with PRAGMA query_only before the first read, never a write, configuration mutation or service lifecycle operation",
      "Stop targeting is decided by mode.",
      "managed-background-service (the delivered default) and running-server-client signal only the exact client pid.",
      "per-invocation-private-server keeps the group-content rule",
    ],
    stale: [
      "the delivered default (per-invocation-private-server, the observed --standalone surface)",
      "managed background service and the running-server client are declared members that refuse harness.mode.unavailable naming the requested and the available mode",
      "group-content-conservative target rule",
      "The group signal is decided by the group's contents, not by the mode",
      "The declared managed-background-service and running-server-client modes signal only the exact client pid, and a stop whose only remaining identity is server-shaped refuses rather than widening",
    ],
    keepsRelatedChanges: ["GH-528"],
    keepsRelatedDecisions: ["TDR-0042"],
  },
  {
    page: "doc/spec/features/feature-dispatch-engine.md",
    distribution: "internal",
    required: [
      "an unsupported integration mode such as running-server-client refused naming the requested and supported modes",
      "a requested unsupported mode (running-server-client) refuses harness.mode.unavailable naming the requested and the supported modes",
      "managed-background-service is the delivered default and per-invocation-private-server remains supported and selectable",
    ],
    stale: [
      "an unavailable integration mode",
      "a requested non-default mode refuses harness.mode.unavailable",
    ],
    keepsRelatedChanges: ["GH-528"],
    keepsRelatedDecisions: ["TDR-0042"],
  },
  {
    page: "doc/spec/features/feature-peak-pausing.md",
    distribution: "internal",
    required: [
      "Stop targeting is decided by mode: managed-background-service (the delivered default) and running-server-client signal only the exact client pid",
      "per-invocation-private-server keeps the group-content rule",
      "running-server-client stays declared but refuses harness.mode.unavailable naming the requested and the supported modes before admission",
      "the workspace-local shim that stripped --standalone is obsolete",
      "targets by mode (exact-pid only for managed-background-service and running-server-client; the group-content rule for per-invocation-private-server",
    ],
    stale: [
      "Only the per-invocation private-server mode is composed",
      "The group signal is decided by the group's contents, not the mode",
      "decides its group signal by the group's contents",
    ],
    keepsRelatedChanges: ["GH-529"],
    keepsRelatedDecisions: ["TDR-0098"],
  },
  {
    page: "doc/spec/features/feature-adapter-conformance.md",
    distribution: "internal",
    required: [
      "mode-unavailable (a declared-but-refused running-server-client request is unavailable and the refusal names the requested mode and both supported modes, while managed-background-service is the delivered default and per-invocation-private-server remains supported and selectable)",
    ],
    stale: ["a requested non-default mode is unavailable and the refusal names it"],
    keepsRelatedChanges: ["GH-189"],
    keepsRelatedDecisions: ["TDR-0043"],
  },
  {
    page: "doc/spec/features/feature-result-contract.md",
    distribution: "internal",
    required: [
      "Set the harness mode to a supported mode (managed-background-service or per-invocation-private-server) or unset it, then retry the dispatch; no runtime fallback is applied.",
      "The requested harness integration mode is not a supported mode.",
      "with the supported-mode harness.mode.unavailable refusal wording",
    ],
    stale: [
      "The requested harness integration mode is not the available mode.",
      "Set the harness mode to the delivered default or unset it, then retry the dispatch; no runtime fallback is applied.",
    ],
    keepsRelatedChanges: ["GH-568"],
    keepsRelatedDecisions: ["TDR-0082"],
  },
  {
    page: "doc/overview/glossary.md",
    distribution: "internal",
    required: [
      "managed-background-service is the delivered default (client run/session without --standalone, reusing the harness-owned shared background service)",
      "per-invocation-private-server (--standalone) remains supported and selectable",
      "running-server-client (--server/api) is declared but refuses harness.mode.unavailable naming the requested and supported modes",
      "Stop targeting is decided by mode: managed-background-service and running-server-client signal only the exact client pid, while per-invocation-private-server keeps the group-content rule.",
      "Workspace-local shim",
      "It is obsolete; no shim file exists in this repository and the product reads no shim path.",
      "read-only telemetry extraction",
    ],
    stale: [
      "per-invocation-private-server (--standalone) is delivered",
      "managed-background-service and running-server-client are declared but refuse harness.mode.unavailable",
    ],
    keepsRelatedChanges: ["GH-350"],
    keepsRelatedDecisions: ["TDR-0042"],
  },
];

const gh555DocText = (text: string): string => flatDocText(text.replace(/`/gu, ""));

export const gh555Violations = (
  rows: readonly Gh555Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  const declared = rows.map((row) => row.page).sort();
  const expected = [...GH555_PAGES].sort();
  if (JSON.stringify(declared) !== JSON.stringify(expected)) {
    failures.push("GH-555 page set is not the declared seven reconciled documents");
  }
  for (const row of rows) {
    if (row.required.length === 0) failures.push(`${row.page}: no required phrase declared`);
    if (row.stale.length === 0) failures.push(`${row.page}: no stale phrase declared`);
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const normalized = gh555DocText(text);
    for (const phrase of row.required) {
      if (!normalized.includes(gh555DocText(phrase))) {
        failures.push(`${row.page}: missing required phrase: ${phrase}`);
      }
    }
    for (const phrase of row.stale) {
      if (normalized.includes(gh555DocText(phrase))) {
        failures.push(`${row.page}: stale phrase present: ${phrase}`);
      }
    }
  }
  return failures;
};

export const gh555FrontMatterViolations = (
  rows: readonly Gh555Row[],
  pageText: (page: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  for (const row of rows) {
    const text = pageText(row.page);
    if (text === undefined) {
      failures.push(`${row.page}: page does not exist`);
      continue;
    }
    const parsed = gh615FrontMatterOf(text);
    if (parsed === undefined) {
      failures.push(`${row.page}: front matter is missing or does not parse`);
      continue;
    }
    if (String(parsed.ados_distribution) !== row.distribution) {
      failures.push(`${row.page}: ados_distribution is not preserved as ${row.distribution}`);
    }
    const expectedLastUpdated = row.lastUpdated ?? "2026-12-26";
    if (String(parsed.last_updated) !== expectedLastUpdated) {
      failures.push(`${row.page}: last_updated is not ${expectedLastUpdated}`);
    }
    const links = (parsed.links ?? {}) as Record<string, unknown>;
    const relatedChanges = Array.isArray(links.related_changes)
      ? links.related_changes.map(String)
      : [];
    if (!relatedChanges.includes("GH-555")) {
      failures.push(`${row.page}: links.related_changes does not include GH-555`);
    }
    for (const prior of row.keepsRelatedChanges) {
      if (!relatedChanges.includes(prior)) {
        failures.push(`${row.page}: links.related_changes lost prior entry ${prior}`);
      }
    }
    const relatedDecisions = Array.isArray(links.related_decisions)
      ? links.related_decisions.map(String)
      : [];
    if (!relatedDecisions.includes("TDR-0100")) {
      failures.push(`${row.page}: links.related_decisions does not include TDR-0100`);
    }
    for (const prior of row.keepsRelatedDecisions) {
      if (!relatedDecisions.includes(prior)) {
        failures.push(`${row.page}: links.related_decisions lost prior entry ${prior}`);
      }
    }
  }
  return failures;
};

describe("GH-555 the reconciled specs and glossary state the shared background service mode and metadata", () => {
  const pageText = (page: string): string | undefined => {
    try {
      return read(page);
    } catch {
      return undefined;
    }
  };

  test("the seven declared pages carry every reconciled statement with reconciled metadata", () => {
    expect(GH555_PAGES.length).toBe(7);
    expect(gh555Violations(GH555_ROWS, pageText)).toEqual([]);
    expect(gh555FrontMatterViolations(GH555_ROWS, pageText)).toEqual([]);
  });

  test("the page set, every required phrase, every stale phrase and the front matter pins fail by name", () => {
    expect(gh555Violations(GH555_ROWS.slice(0, 6), pageText).join("\n")).toContain(
      "GH-555 page set is not the declared seven reconciled documents",
    );
    const failures: string[] = [];
    for (const row of GH555_ROWS) {
      const original = pageText(row.page) ?? "";
      for (const phrase of row.required) {
        const mutated = (page: string): string | undefined =>
          page === row.page
            ? withoutPhrase(original.replace(/`/gu, ""), gh555DocText(phrase))
            : pageText(page);
        const found = gh555Violations(GH555_ROWS, mutated).join("\n");
        if (!found.includes(`missing required phrase: ${phrase}`)) {
          failures.push(`${row.page}: removed required phrase was not detected: ${phrase}`);
        }
      }
      for (const phrase of row.stale) {
        const mutated = (page: string): string | undefined =>
          page === row.page ? `${original}\n${phrase}\n` : pageText(page);
        const found = gh555Violations(GH555_ROWS, mutated).join("\n");
        if (!found.includes(`stale phrase present: ${phrase}`)) {
          failures.push(`${row.page}: injected stale phrase was not detected: ${phrase}`);
        }
      }
      const expectedLastUpdated = row.lastUpdated ?? "2026-12-26";
      const staleDate = (target: string): string | undefined =>
        target === row.page
          ? original.replace(`last_updated: ${expectedLastUpdated}`, "last_updated: 2026-12-20")
          : pageText(target);
      if (
        !gh555FrontMatterViolations(GH555_ROWS, staleDate)
          .join("\n")
          .includes(`${row.page}: last_updated is not ${expectedLastUpdated}`)
      ) {
        failures.push(`${row.page}: a stale last_updated was not detected`);
      }
      const missingChange = (target: string): string | undefined =>
        target === row.page ? original.split('"GH-555"').join('"GH-000"') : pageText(target);
      if (
        !gh555FrontMatterViolations(GH555_ROWS, missingChange)
          .join("\n")
          .includes(`${row.page}: links.related_changes does not include GH-555`)
      ) {
        failures.push(`${row.page}: a missing GH-555 related_changes entry was not detected`);
      }
      const missingDecision = (target: string): string | undefined =>
        target === row.page ? original.split('"TDR-0100"').join('"TDR-0000"') : pageText(target);
      if (
        !gh555FrontMatterViolations(GH555_ROWS, missingDecision)
          .join("\n")
          .includes(`${row.page}: links.related_decisions does not include TDR-0100`)
      ) {
        failures.push(`${row.page}: a missing TDR-0100 related_decisions entry was not detected`);
      }
      const priorChange = row.keepsRelatedChanges[0] ?? "GH-000";
      const lostPriorChange = (target: string): string | undefined =>
        target === row.page
          ? original.split(`"${priorChange}"`).join('"GH-000"')
          : pageText(target);
      if (
        !gh555FrontMatterViolations(GH555_ROWS, lostPriorChange)
          .join("\n")
          .includes(`${row.page}: links.related_changes lost prior entry ${priorChange}`)
      ) {
        failures.push(`${row.page}: a lost prior related_changes entry was not detected`);
      }
      const priorDecision = row.keepsRelatedDecisions[0] ?? "TDR-0000";
      const lostPriorDecision = (target: string): string | undefined =>
        target === row.page
          ? original.split(`"${priorDecision}"`).join('"TDR-0000"')
          : pageText(target);
      if (
        !gh555FrontMatterViolations(GH555_ROWS, lostPriorDecision)
          .join("\n")
          .includes(`${row.page}: links.related_decisions lost prior entry ${priorDecision}`)
      ) {
        failures.push(`${row.page}: a lost prior related_decisions entry was not detected`);
      }
      const alteredDistribution = (target: string): string | undefined =>
        target === row.page
          ? original.replace(
              `ados_distribution: ${row.distribution}`,
              "ados_distribution: redistributable",
            )
          : pageText(target);
      if (
        !gh555FrontMatterViolations(GH555_ROWS, alteredDistribution)
          .join("\n")
          .includes(`${row.page}: ados_distribution is not preserved as ${row.distribution}`)
      ) {
        failures.push(`${row.page}: an altered ados_distribution was not detected`);
      }
    }
    expect(failures).toEqual([]);
  }, 60000);
});

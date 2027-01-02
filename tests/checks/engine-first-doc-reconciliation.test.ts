/**
 * TC-ENGINE-040/041/042/060..065 — the documentation phase's contract.
 *
 * Every subject is resolved by heading or by a declared marker and asserted as
 * text: the hold/window effect-surface mapping, the corrected lanes-read claim
 * and its declared limitation, the two absences (no window read, no
 * `QueueLane.providerProfile`), the operator guide and its four topics, the six
 * reconciled feature pages, the planning corpus and its restatements, the landed
 * decision record, the bounded lifecycle prose, and the operator stop's mounted
 * surface, repository resolution, and production-composition coverage.
 */
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const read = (relative: string): string => readFileSync(join(ROOT, relative), "utf8");
const normalized = (text: string): string => text.replace(/\s+/gu, " ").trim();

const page = (name: string): string => read(`doc/spec/features/${name}`);

const section = (text: string, heading: string): string => {
  const start = text.indexOf(heading);
  if (start < 0) throw new Error(`heading not found: ${heading}`);
  const rest = text.slice(start + heading.length);
  const next = rest.search(/\n## /u);
  return rest.slice(0, next < 0 ? rest.length : next);
};

const guideFiles = (): readonly string[] =>
  readdirSync(join(ROOT, "doc/guides"))
    .filter((name) => name.endsWith(".md"))
    .map((name) => `doc/guides/${name}`);

const ENGINE_GUIDE = "doc/guides/engine-first-operations.md";

describe("TC-ENGINE-040 the hold and window effect-surface mapping", () => {
  test("both rows are stated with every declared surface and the absent read", () => {
    const peak = page("feature-peak-pausing.md");
    const mapping = normalized(section(peak, "### Effect-surface mapping"));
    expect(mapping.length).toBeGreaterThan(0);
    const lower = mapping.toLowerCase();
    for (const token of [
      "owner hold",
      "admission",
      "queue blocking",
      "status.ownerhold",
      "ownerhold",
    ]) {
      expect(lower, token).toContain(token);
    }
    expect(lower, "peak window").toContain("peak window");
    for (const token of [
      "peak-window",
      "status.laneParks",
      "until",
      "preservation",
      "peakEnforcement",
      "window-scoped spend",
      "stop",
      "parked",
    ]) {
      expect(mapping, token).toContain(token);
    }
    expect(mapping.toLowerCase()).toContain("no read surface");
  });

  test("the composing features name the same surfaces", () => {
    const dispatch = normalized(page("feature-dispatch-engine.md"));
    const daemon = normalized(page("feature-resident-daemon.md"));
    for (const text of [dispatch, daemon]) {
      expect(text).toContain("status.laneParks");
      expect(text).toContain("peak-window");
    }
  });
});

describe("TC-ENGINE-041 the lanes-read over-claim is corrected", () => {
  test("the old claim is gone, the carrying surfaces are named, and the limitation is declared", () => {
    const peak = normalized(page("feature-peak-pausing.md"));
    expect(peak).not.toContain("the lanes read, and the records agree");
    expect(peak).not.toContain("the lanes read carries the nomination");
    for (const token of [
      "attempt history",
      "daemon lane records",
      "status.laneParks",
      "PARKED",
      "spend evidence",
    ]) {
      expect(peak, token).toContain(token);
    }
    expect(peak).toContain("Known limitation");
    expect(peak).toContain("cannot attribute a running lane to a provider profile");
    expect(peak).not.toContain("lanes read carries `providerProfile`");
  });

  test("no reconciled page re-introduces the lanes-nomination claim", () => {
    const pages = [
      "feature-peak-pausing.md",
      "feature-dispatch-engine.md",
      "feature-resident-daemon.md",
      "feature-merge-verify-deploy.md",
      "feature-projects.md",
      "feature-autonomous-delivery.md",
    ];
    expect(pages.length).toBeGreaterThan(0);
    for (const name of pages) {
      expect(normalized(page(name))).not.toContain("lanes read, and the records agree");
    }
  });
});

describe("TC-ENGINE-042 the declared absences hold", () => {
  test("no window/hold read was added and QueueLane carries no providerProfile", () => {
    const queueContracts = read("packages/core/src/contracts/queue.ts");
    const lane = section(queueContracts, "export type QueueLane = {");
    expect(lane.length).toBeGreaterThan(0);
    for (const field of [
      "id",
      "ref",
      "state",
      "reason",
      "lease",
      "leaseScope",
      "leaseHolder",
      "until",
      "restarts",
      "amplification",
      "amplificationWarning",
      "weightClass",
    ]) {
      expect(lane, field).toContain(field);
    }
    expect(lane).not.toContain("providerProfile");
    // No new window/hold verb exists in the prompt-required command inventory.
    const inventory = read("packages/cli/src/help/prompt-required-commands.ts");
    for (const forbidden of ['"windows"', '"holds"', '"peak"', '"gate-evaluate"']) {
      expect(inventory).not.toContain(forbidden);
    }
    const guide = normalized(read(ENGINE_GUIDE));
    expect(guide).toContain("no read surface");
  });
});

describe("TC-ENGINE-060 the operator guide declares its marker and four topics", () => {
  test("exactly one guide carries the operating content with a redistributable marker", () => {
    const candidates = guideFiles().filter((path) =>
      normalized(read(path)).includes("Engine-first delivery operations"),
    );
    expect(candidates).toEqual([ENGINE_GUIDE]);
    const guide = read(ENGINE_GUIDE);
    expect(guide).toContain("ados_distribution: redistributable");
    const body = normalized(guide);
    for (const token of [
      "dispatch <ref>",
      "verify gates <ref>",
      "merge <ref>",
      "conditions",
      "cleanDispatches",
      "handoverGate",
      "verdict",
      "dispatch handover <host/owner/name>",
      "--revert",
      "reversible",
      "five-key",
      "pointer",
      "dual-run",
    ]) {
      expect(body, token).toContain(token);
    }
    expect(body).toContain("The regular path is the engine");
    expect(body).toContain("documented fallback");
    expect(body).toContain("separate owner act");
    expect(body).toContain("declared residual");
    expect(body).toContain("`verify deploy`");
    expect(body).toContain("profile-blind");
  });
});

describe("TC-ENGINE-061 the six feature pages state the declared contracts", () => {
  test("the dispatch page states the summary/handover additions, the host, the exemption, and no-flip", () => {
    const text = normalized(page("feature-dispatch-engine.md"));
    for (const token of [
      "cleanDispatches",
      "consecutiveCleanDispatches",
      "conditions",
      "reversible",
      "repos list",
      "production",
      "Declared exemption",
      "revert noop",
      "No-flip operating definition",
    ]) {
      expect(text, token).toContain(token);
    }
  });

  test("the projects page states the row contract, the binding, the scope, and the alias", () => {
    const text = normalized(page("feature-projects.md"));
    for (const token of [
      "reversible",
      "handoverGate",
      "countedDeliveries",
      "cleanDispatches",
      "truncation",
      "host/owner/name",
      "production",
      "repos.state-unavailable",
      "five columns",
      "projects list --flat",
      "byte-compatible",
    ]) {
      expect(text, token).toContain(token);
    }
  });

  test("the merge page states the composition, the seams, and the residual", () => {
    const text = normalized(page("feature-merge-verify-deploy.md"));
    for (const token of [
      "MERGE_COMPOSITION_EMITTABLE_CODES",
      "owner principal",
      "provider-resolved repository owner",
      "config.credential.missing",
      "fallback.internal",
      "real",
      "Declared residual",
      "verify deploy",
    ]) {
      expect(text, token).toContain(token);
    }
  });

  test("the autonomous and daemon pages carry the engine-first and fallback wording", () => {
    const autonomous = normalized(page("feature-autonomous-delivery.md"));
    expect(autonomous).toContain("typed engine");
    expect(autonomous).toContain("still-executable fallback");
    const daemon = normalized(page("feature-resident-daemon.md"));
    expect(daemon).toContain("documented fallback");
    expect(daemon).toContain("daemon-hosted periodic gate evaluation");
    expect(daemon).toContain("supervise-only");
  });

  test("the phase-7 test-spec handoff is stated and no test-spec entry was added", () => {
    const guide = normalized(read(ENGINE_GUIDE));
    expect(guide).toContain("test-spec-dispatch-engine.md");
    expect(guide).toContain("system_spec_update");
    const peak = normalized(page("feature-peak-pausing.md"));
    expect(peak).not.toContain("reconciled during test planning");
    const entries = readdirSync(join(ROOT, "doc/quality/test-specs")).sort();
    expect(entries).toContain("test-spec-dispatch-engine.md");
    expect(entries).toContain("test-spec-merge-verify-deploy.md");
    // No new test-spec entry was created by this change (DEC-11).
    expect(entries.filter((name) => name.includes("engine-first"))).toEqual([]);
  });
});

describe("TC-ENGINE-066 the operator stop mount, its repository resolution, and its coverage", () => {
  test("the dispatch page states the mounted surface and the ref-derived resolution rule", () => {
    const text = normalized(page("feature-dispatch-engine.md"));
    for (const token of [
      "mounts `dispatch stop` on the same `dispatch` runtime",
      "One stop-composition factory composes that runtime's `stop` member and the inner run composition's `stop` member",
      "The automatic in-lane peak watch composes its own stop closure inside the run path, separate from that factory and unchanged",
      "the operator stop is a second caller of the same engine, not a re-plumbing of the watch",
      "resolves the repository from the ref's own durable fact, through the identity `dispatch status` reports",
      "a lane record for the ref under the resolved identity, or a queued entry for the ref",
      "the repository identity is unresolvable",
      "harness configuration rejected (",
    ]) {
      expect(text, token).toContain(token);
    }
  });

  test("the test spec names the production-composition stop coverage", () => {
    const text = normalized(read("doc/quality/test-specs/test-spec-dispatch-engine.md"));
    expect(text).toContain("production-composition stop coverage");
    expect(text).toContain("dispatch-production-worktree.test.ts");
    expect(text).toContain("the repository identity is unresolvable");
    expect(text).toContain("harness configuration rejected (");
  });
});

describe("TC-ENGINE-062 the planning corpus carries the delivery", () => {
  test("progress line, status addendum, scenario row, and both restatements", () => {
    const backlog = normalized(read("doc/planning/oss-tooling/milestones/m2/backlog.md"));
    expect(backlog).toContain("Progress: GH-293 delivered the engine-first evaluation surfaces");
    for (const token of [
      "cleanDispatches",
      "handoverGate",
      "production",
      "No repository was flipped",
    ]) {
      expect(backlog, token).toContain(token);
    }

    const status = normalized(read("doc/planning/oss-tooling/status.md"));
    expect(status).toContain("Engine-first evaluation surfaces delivered (GH-293, M2-S16)");

    const readme = normalized(read("doc/planning/oss-tooling/milestones/m2/README.md"));
    expect(readme).toContain("SC-M2-S16-01, SC-M2-S16-02, SC-M2-S16-03");

    const scenarios = normalized(read("doc/planning/oss-tooling/milestones/m2/test-scenarios.md"));
    for (const token of [
      "countedDeliveries` grows by one",
      "at most one per dispatch",
      "at most eleven",
      "cleanDispatches` grows by one",
      "five-key tail unchanged",
      "repos list",
      "per-repository isolation",
    ]) {
      expect(scenarios, token).toContain(token);
    }
    expect(scenarios).not.toContain("`data.coverage` grows with it");
    expect(scenarios).not.toContain("reports `data.reversible == true`");
  });

  test("planning truth still holds", () => {
    const scenarios = read("doc/planning/oss-tooling/milestones/m2/test-scenarios.md");
    expect(scenarios).toContain("SC-M2-S16-01");
    expect(scenarios).toContain("SC-M2-S16-02");
    expect(scenarios).toContain("SC-M2-S16-03");
  });
});

describe("TC-ENGINE-063 the restatements are traceable and no AC is weakened", () => {
  test("the spec's Appendix B carries both rows with forcing facts and preserved ACs", () => {
    const spec = normalized(
      read("doc/changes/2026-11/2026-11-17--GH-293--engine-first-operations/chg-GH-293-spec.md"),
    );
    expect(spec).toContain("Appendix B: Scenario restatements");
    expect(spec).toContain("countedDeliveries` grows by one per counted dispatch");
    expect(spec).toContain("cleanDispatches` grows by one per corroborated dispatch");
    expect(spec).toContain("AC1 (corroborated outcomes accrue)");
    expect(spec).toContain("AC3 (shell usable and documented)");
    expect(spec).toContain("AC4 (per-repository reversible flip)");
    expect(spec).toContain("eleven-token");
    expect(spec).toContain("five-key");
    expect(spec).toContain("No story AC is weakened");

    const scenarios = normalized(read("doc/planning/oss-tooling/milestones/m2/test-scenarios.md"));
    expect(scenarios).toContain("Restated by GH-293");
    expect(scenarios).toContain("No story AC is weakened");
    expect(scenarios).toContain("coverage is the eleven-token exposure");
    expect(scenarios).toContain("pinned five-key");
  });
});

describe("TC-ENGINE-064 TDR-0031 is landed, indexed, and carried by the change", () => {
  test("the record, its index row, its clauses, and the five-outcome table", () => {
    const record = read("doc/decisions/TDR-0031-engine-first-evaluation-surfaces.md");
    expect(record).toContain("id: TDR-0031");
    expect(record).toContain("decision_type: tdr");
    expect(record).toContain("status: Proposed");
    for (const clause of ["D1 —", "D2 —", "D3 —", "D4 —", "D5 —", "D6 —", "D7 —"]) {
      expect(record, clause).toContain(clause);
    }
    for (const clause of ["D8 —", "D9 —", "D10 —", "D11 —"]) {
      expect(record, clause).toContain(clause);
    }
    expect(record).toContain("MERGE_COMPOSITION_EMITTABLE_CODES");
    expect(record).toContain("provider-resolved repository owner");
    expect(record).toContain("read-only and non-persisting");
    expect(record).toContain("production");

    const tableStart = record.indexOf("| Outcome |");
    expect(tableStart).toBeGreaterThan(0);
    const table = record.slice(tableStart, record.indexOf("\n\n", tableStart));
    const rows = table
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.startsWith("|"));
    // Header, separator, and the five declared outcomes.
    expect(rows).toHaveLength(7);
    const exempt = rows.filter((line) => line.includes("Idempotent revert noop"));
    expect(exempt).toHaveLength(1);
    expect(exempt[0]).toContain("absent");
    expect(exempt[0]).toContain("`false`");
    expect(exempt[0]).toContain("exit `0`");
    const evidenceReading = rows.filter(
      (line) => line.includes("Recorded flip") || line.includes("Recorded revert"),
    );
    expect(evidenceReading).toHaveLength(2);
    for (const row of evidenceReading) expect(row).toContain("four entries, declared order");

    const index = read("doc/decisions/00-index.md");
    expect(index).toContain("[TDR-0031](TDR-0031-engine-first-evaluation-surfaces.md)");
    expect(index).toContain("Proposed");
    const spec = read(
      "doc/changes/2026-11/2026-11-17--GH-293--engine-first-operations/chg-GH-293-spec.md",
    );
    expect(spec).toContain("TDR-0031-engine-first-evaluation-surfaces.md");
    expect(record).toContain("feature-dispatch-engine.md");
    expect(record).toContain("feature-projects.md");
    expect(record).toContain("feature-peak-pausing.md");
  });
});

describe("TC-ENGINE-065 the lifecycle prose names the engine and the fallback", () => {
  test("both documents state the claim, the fallback, and no flip; the old claim is gone", () => {
    const agents = read("AGENTS.md");
    const lifecycle = read("doc/guides/change-lifecycle.md");
    for (const [name, text] of [
      ["AGENTS.md", agents],
      ["change-lifecycle.md", lifecycle],
    ] as const) {
      const body = normalized(text);
      expect(body, name).toContain("The typed engine is the regular delivery path");
      expect(body, name).toContain("dispatch <ref>");
      expect(body, name).toContain("still-executable fallback");
      expect(body, name).toContain("dispatch handover <repo> --revert");
      expect(body, name).toContain("owner act");
      expect(body, name.toLowerCase(), name).not.toContain("retained primary entry points");
      expect(body, name.toLowerCase()).not.toContain("primary delivery path");
      expect(body, name).not.toContain("deprecated in `dual-run`");
      expect(body, name).not.toContain("unsupported in `dual-run`");
    }
    // AGENTS.md is a root document and carries no distribution marker.
    expect(agents.split("\n---").length).toBeGreaterThan(0);
    expect(agents.includes("ados_distribution:")).toBe(false);
    const lifecycleHead = lifecycle.slice(0, lifecycle.indexOf("\n---", 4));
    expect(lifecycleHead).toContain("ados_distribution: redistributable");
    expect(lifecycle.split("ados_distribution:").length).toBe(2);

    // The bounded edit: the surrounding sections still carry their headings.
    for (const heading of [
      "## Delivery process",
      "## Agent team",
      "## Commands",
      "## Change artifacts",
    ]) {
      expect(agents, heading).toContain(heading);
    }
    for (const heading of ["### Commit Primitive Routing", "### Pure-Writer Agents"]) {
      expect(lifecycle, heading).toContain(heading);
    }
  });
});

describe("TC-ENGINE-067 the managed worktree hierarchy and scoped local state are reconciled", () => {
  const render = (relative: string): string => {
    const text = read(relative);
    expect(relative).toMatch(/\S/);
    expect(text.length).toBeGreaterThan(0);
    return normalized(text);
  };

  const tokens: readonly (readonly [string, readonly string[]])[] = [
    [
      "doc/spec/features/feature-config-layer.md",
      [
        "<worktree-root>/<cloneKey>/<ref>",
        "<hostRoot>/worktrees",
        "lane.worktree-root",
        "three local-state scopes",
        "~/.jaiship-state/projects/*/local/**",
        "read *.env",
        "`read *.env.example`",
      ],
    ],
    [
      "doc/spec/features/feature-dispatch-engine.md",
      [
        "<worktree-root>/<cloneKey>/<ref>",
        "<hostRoot>/worktrees",
        "Recorded worktree paths remain authoritative",
        "jaiship context scopes <ref>",
        "<hostRoot>/projects/<cloneKey>/local",
        "doc/changes/**/.local/",
        "doc/changes/.+/\\.local/",
        "sibling worktrees",
        "`.env`",
      ],
    ],
    [
      "doc/spec/features/feature-state-layer.md",
      [
        "Three local-state scopes",
        "workstation scope",
        "repository-shared scope",
        "per-change scope",
        "jaiship context scopes <ref>",
        'data.arm: "context"',
        "workstation",
        "repositoryShared",
        "changeLocal",
        "`~/.jaiship-state/worktrees/*`",
        "`~/.jaiship-state/worktrees/**`",
        "`~/.jaiship-state/projects/*/local/*`",
        "`~/.jaiship-state/projects/*/local/**`",
        "`read *.env` ask",
        "`read *.env.*` ask",
        "`read *.env.example` allow",
        "four edit-* seats",
        "inside another state-root subtree",
        "removed idempotently",
      ],
    ],
    [
      "doc/spec/features/feature-closeout.md",
      [
        "recorded lane worktree path remains authoritative",
        "<changeFolder>/.local",
        "removes `<changeFolder>/.local` idempotently",
        "repository-shared local scope",
        "refusal arm",
        "doc/changes/**/.local/",
      ],
    ],
    [
      "doc/spec/features/feature-context-bundle.md",
      [
        "jaiship context scopes <ref>",
        'data.arm: "context"',
        "workstation",
        "repositoryShared",
        "changeLocal",
        "<projectStateRoot>/local",
        "appends no read record",
      ],
    ],
    [
      "doc/spec/features/feature-harness-adapters.md",
      [
        "`~/.jaiship-state/worktrees/*`",
        "`~/.jaiship-state/worktrees/**`",
        "`~/.jaiship-state/projects/*/local/*`",
        "`~/.jaiship-state/projects/*/local/**`",
        "`read *.env` ask",
        "`read *.env.*` ask",
        "`read *.env.example` allow",
        "edit-* seats",
        "explicit `lane.worktree-root`",
        "inside another state-root subtree",
      ],
    ],
    [
      "doc/spec/features/feature-cli-entrypoint.md",
      [
        "context scopes",
        "workstation",
        "repositoryShared",
        "changeLocal",
        "per-change `.local` cleanup",
        "`bundle`, `get`, `scopes`",
      ],
    ],
    [
      "doc/spec/features/feature-commit-primitive.md",
      ["doc/changes/**/.local/", "doc/changes/.+/\\.local/", "COMMIT_FORBIDDEN_PATH_PATTERNS"],
    ],
    [
      "doc/spec/features/feature-agents-and-commands.md",
      [
        "jaiship context scopes <ref>",
        "workstation scope",
        "repository-shared scope",
        "per-change scope",
        "`.ai/local/**` is checkout-local scratch only",
        ".ados-claude/agents/*.md",
      ],
    ],
    [
      "AGENTS.md",
      [
        "three scopes",
        "jaiship context scopes <ref>",
        "`.ai/local/**` is checkout-local scratch only",
        "<worktree-root>/<cloneKey>/<ref>",
        "<hostRoot>/worktrees",
        "doc/changes/**/.local/",
        "~/.jaiship-state/projects/<cloneKey>/local",
      ],
    ],
    [
      "doc/guides/engine-first-operations.md",
      [
        "<worktree-root>/<cloneKey>/<ref>",
        "<hostRoot>/worktrees",
        "recorded worktree path remains authoritative",
        "three scopes",
        "jaiship context scopes <ref>",
        "`~/.jaiship-state/worktrees/**`",
        "`read *.env` ask",
        "edit-denied for coder/pm/contract-author",
      ],
    ],
    [
      "doc/guides/change-lifecycle.md",
      [
        "three scopes",
        "jaiship context scopes <ref>",
        "<worktree-root>/<cloneKey>/<ref>",
        "<hostRoot>/worktrees",
        "doc/changes/**/.local/",
        "removes it idempotently",
        "`.env`/`.env.*` secret ask",
      ],
    ],
    [
      "doc/planning/oss-tooling/milestones/m6/commands/context.md",
      [
        "jaiship context scopes <ref>",
        "Three verbs",
        "Local-state scopes",
        "scopes.workstation",
        "scopes.repositoryShared",
        "scopes.changeLocal",
        'data.arm: "context"',
        "appends no read-telemetry record",
      ],
    ],
    [
      "doc/quality/test-specs/test-spec-dispatch-engine.md",
      [
        "<worktree-root>/<cloneKey>/<ref>",
        "<hostRoot>/worktrees",
        "harness-lane-containment.test.ts",
        "sibling worktrees external-denied",
        "shared-local edit",
        "`read *.env` ask",
      ],
    ],
    [
      "doc/quality/test-specs/test-spec-state-layer.md",
      [
        "resolveLocalStateScopes",
        "workstation",
        "repositoryShared",
        "changeLocal",
        "context scopes",
        "harness-lane-containment.test.ts",
        "per-change `.local`",
      ],
    ],
    [
      "doc/planning/oss-tooling/cli-command-registry.md",
      [
        "context scopes",
        "workstation",
        "repositoryShared",
        "changeLocal",
        "per-change `<changeFolder>/.local`",
      ],
    ],
    [
      "doc/decisions/TDR-0089-lane-containment-committed-permission-and-tool-call-bound.md",
      [
        "last_updated: 2026-12-27",
        "status: Proposed",
        "GH-528",
        "GH-567",
        "DEC-06",
        "DEC-07",
        "`external_directory` denies on `~/.jaiship-state/worktrees/*`",
        "`~/.jaiship-state/projects/*/local/*`",
        "`read *.env` ask",
        "four edit-* seats",
        "explicit `lane.worktree-root`",
        "three local-state scopes",
      ],
    ],
    ["doc/decisions/00-index.md", ["Amended by GH-528", "GH-528", "GH-567", "TDR-0089"]],
  ];

  test("every declared current-truth document and the decision record carry the new statements", () => {
    expect(tokens.length).toBeGreaterThanOrEqual(17);
    for (const [path, required] of tokens) {
      expect(required.length).toBeGreaterThan(0);
      const text = render(path);
      for (const token of required) {
        expect({ path, token, present: text.includes(token) }).toEqual({
          path,
          token,
          present: true,
        });
      }
    }
  });

  test("stale sibling-default and old placement claims are gone from the reconciled docs", () => {
    for (const path of [
      "doc/spec/features/feature-config-layer.md",
      "doc/spec/features/feature-dispatch-engine.md",
      "doc/quality/test-specs/test-spec-dispatch-engine.md",
      "doc/guides/engine-first-operations.md",
    ]) {
      const text = render(path);
      expect({ path, stale: text.includes("<checkout-basename>-<ref>") }).toEqual({
        path,
        stale: false,
      });
      expect({ path, stale: text.includes("sibling-of-main-checkout") }).toEqual({
        path,
        stale: false,
      });
    }
  });

  test("the five-package minor changeset exists and names the delivered surface", () => {
    const path = ".changeset/gh-528-managed-worktree-root-scoped-local-state-minor.md";
    const text = render(path);
    for (const pkg of [
      '"@delivery-os/core": minor',
      '"@delivery-os/adapters": minor',
      '"@delivery-os/cli": minor',
      '"@delivery-os/mcp": minor',
      '"@delivery-os/opencode": minor',
    ]) {
      expect({ pkg, present: text.includes(pkg) }).toEqual({ pkg, present: true });
    }
    for (const token of [
      "<worktree-root>/<cloneKey>/<ref>",
      "<hostRoot>/worktrees",
      "jaiship context scopes <ref>",
      "~/.jaiship-state/projects/*/local/**",
      "doc/changes/**/.local/",
    ]) {
      expect({ token, present: text.includes(token) }).toEqual({ token, present: true });
    }
  });

  test("the changeset and reconciled docs reference GH-528 where supported", () => {
    expect(read("doc/spec/features/feature-config-layer.md")).toContain('"GH-528"');
    expect(read("doc/spec/features/feature-harness-adapters.md")).toContain('"GH-528"');
    expect(
      read("doc/decisions/TDR-0089-lane-containment-committed-permission-and-tool-call-bound.md"),
    ).toContain('related_changes: ["GH-427", "GH-528", "GH-567"]');
  });
});

/**
 * GH-567 TC-08 — the engineering docs and m6 reference state the shared host
 * shell-output read admission, its host-wide exposure limits, bundle scopes,
 * proactive allowed-location naming, `/tmp` refusal, refusal-message limit and
 * location-dependent bundle hash with a one-time TDR-0089 GH-567 amendment
 * pointer and no decision provenance or pending-review clause; TDR-0089 is
 * amended at 2026-12-27 status Proposed, its 00-index row preserves Amended by
 * GH-528 with the GH-567 amendment status, and the five-package changeset
 * declares testkit absent with a release and rollback body.
 */
const GH567_TDR =
  "doc/decisions/TDR-0089-lane-containment-committed-permission-and-tool-call-bound.md";
const GH567_INDEX = "doc/decisions/00-index.md";
const GH567_CHANGESET = ".changeset/gh-567-lane-containment-shell-output-and-scratch-minor.md";
const GH567_DOCS = [
  "AGENTS.md",
  "doc/planning/oss-tooling/milestones/m6/commands/context.md",
  "doc/spec/features/feature-harness-adapters.md",
  "doc/spec/features/feature-config-layer.md",
  "doc/spec/features/feature-context-bundle.md",
  "doc/guides/engine-first-operations.md",
  "doc/guides/change-lifecycle.md",
] as const;
const GH567_DOC_TOKENS = [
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
const GH567_AMENDED_DATED_DOCS: readonly (readonly [string, string])[] = [
  ["doc/spec/features/feature-harness-adapters.md", "2026-12-29"],
  ["doc/spec/features/feature-config-layer.md", "2026-12-30"],
  ["doc/spec/features/feature-context-bundle.md", "2026-12-27"],
  ["doc/guides/engine-first-operations.md", "2026-12-29"],
  [GH567_TDR, "2026-12-27"],
];
const GH567_TDR_TOKENS = [
  "last_updated: 2026-12-27",
  "status: Proposed",
  'related_changes: ["GH-427", "GH-528", "GH-567"]',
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
] as const;
const GH567_INDEX_TOKENS = [
  "TDR-0089",
  "Amended by GH-528",
  "GH-528",
  "GH-567",
  "six seats appending",
  "four edit-* seats appending",
  "non-sh_*.out files read-denied for the five declaring standard seats and list-less seats",
  "human owner review at the GH-567 pull request",
  "not accepted now",
] as const;

const gh567Text = (relative: string): string => normalized(read(relative)).replace(/`/gu, "");

const gh567FrontMatter = (text: string): string => {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/u.exec(text);
  return match?.[1] ?? "";
};

describe("GH-567 TC-08 the engineering docs, TDR amendment, index row and changeset pin the delivered behaviour", () => {
  test("the engineering docs, m6 reference and AGENTS.md carry the shared-tree, allowed-location and pointer statements without provenance or pending-review clauses", () => {
    for (const page of GH567_DOCS) {
      const text = gh567Text(page);
      for (const token of GH567_DOC_TOKENS) {
        expect({ page, token, present: text.includes(token) }).toEqual({
          page,
          token,
          present: true,
        });
      }
      const pointerCount = text.split("TDR-0089 GH-567 amendment").length - 1;
      expect({ page, pointerCount }).toEqual({ page, pointerCount: 1 });
      for (const clause of GH567_FORBIDDEN_CLAUSES) {
        expect({ page, clause, present: text.includes(clause) }).toEqual({
          page,
          clause,
          present: false,
        });
      }
    }
    const agents = gh567Text("AGENTS.md");
    expect(
      agents.includes(
        "State is never searched for outside the change folder's declared discovery path and product roots.",
      ),
    ).toBe(true);
    for (const page of [
      "doc/spec/features/feature-context-bundle.md",
      "doc/planning/oss-tooling/milestones/m6/commands/context.md",
    ]) {
      const text = gh567Text(page);
      for (const token of [
        "location-dependent",
        "no in-repo consumer compares hashes across checkouts",
      ]) {
        expect({ page, token, present: text.includes(token) }).toEqual({
          page,
          token,
          present: true,
        });
      }
    }
  });

  test("amended docs with last_updated fields carry their reconciled date and GH-567 in related_changes while preserving prior entries", () => {
    for (const [page, date] of GH567_AMENDED_DATED_DOCS) {
      const frontMatter = gh567FrontMatter(read(page));
      expect({ page, dated: frontMatter.includes(`last_updated: ${date}`) }).toEqual({
        page,
        dated: true,
      });
      expect({ page, related: frontMatter.includes('"GH-567"') }).toEqual({ page, related: true });
    }
    const lifecycle = gh567FrontMatter(read("doc/guides/change-lifecycle.md"));
    expect(lifecycle.includes('"GH-567"')).toBe(true);
    // GH-442 re-reconciled the guide (2027-01-01) after the GH-567 amendment;
    // the GH-567 tokens stay pinned beside the newer date.
    expect(lifecycle).toContain("last_updated: 2027-01-01");
    expect(read("doc/spec/features/feature-harness-adapters.md")).toContain(
      "last_updated: 2026-12-29",
    );
    expect(read("doc/spec/features/feature-config-layer.md")).toContain("last_updated: 2026-12-30");
    expect(read("doc/spec/features/feature-context-bundle.md")).toContain(
      "last_updated: 2026-12-27",
    );
    expect(read("doc/guides/engine-first-operations.md")).toContain("last_updated: 2026-12-29");
  });

  test("TDR-0089 and its 00-index row record the GH-567 amendment status preserving GH-528 tokens", () => {
    const tdr = gh567Text(GH567_TDR);
    for (const token of GH567_TDR_TOKENS) {
      expect({ token, present: tdr.includes(token) }).toEqual({ token, present: true });
    }
    const index = gh567Text(GH567_INDEX);
    for (const token of GH567_INDEX_TOKENS) {
      expect({ token, present: index.includes(token) }).toEqual({ token, present: true });
    }
  });

  test("the GH-567 five-package minor changeset declares testkit absent with release and rollback text", () => {
    const text = read(GH567_CHANGESET);
    const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/u.exec(text);
    expect(match).not.toBeNull();
    const frontMatter = match?.[1] ?? "";
    for (const pkg of [
      "@delivery-os/core",
      "@delivery-os/adapters",
      "@delivery-os/cli",
      "@delivery-os/mcp",
      "@delivery-os/opencode",
    ]) {
      expect({ pkg, minor: frontMatter.includes(`"${pkg}": minor`) }).toEqual({
        pkg,
        minor: true,
      });
    }
    expect(frontMatter.includes("@delivery-os/testkit")).toBe(false);
    const body = normalized(match?.[2] ?? "").toLowerCase();
    expect(body.length).toBeGreaterThan(0);
    for (const phrase of [
      "release:",
      "rollback:",
      "normal revert",
      "no schema, data, state or migration effect",
      "no recorded-event rewrite",
    ]) {
      expect({ phrase, present: body.includes(phrase) }).toEqual({ phrase, present: true });
    }
  });
});

/**
 * GH-468 TC-07 — the reconciled current-truth feature pages, guides, root
 * AGENTS.md and `.opencode/README.md` state the committed lane-containment
 * plugin guard and per-tool-call bound with truthful limits and a one-time
 * TDR-0105 pointer, remove the stale #468 residual claims, keep prior GH-567
 * tokens and pointer, and TDR-0089 stays Proposed with GH-468 in
 * related_changes and a one-time TDR-0105 pointer.
 */
const GH468_TDR0105 =
  "doc/decisions/TDR-0105-lane-containment-plugin-shell-glob-and-tool-call-bound.md";
const GH468_TDR0089 =
  "doc/decisions/TDR-0089-lane-containment-committed-permission-and-tool-call-bound.md";
const GH468_DOCS = [
  "AGENTS.md",
  ".opencode/README.md",
  "doc/spec/features/feature-harness-adapters.md",
  "doc/spec/features/feature-state-layer.md",
  "doc/spec/features/feature-config-layer.md",
  "doc/spec/features/feature-agents-and-commands.md",
  "doc/guides/engine-first-operations.md",
  "doc/guides/migrating-to-per-repository-state.md",
  "doc/guides/local-install.md",
] as const;
const GH468_BRACED_HOME = "$" + "{HOME}";
const GH468_DOC_TOKENS = [
  ".opencode/plugin/lane-containment.ts",
  "TDR-0105",
  "best-effort",
  "not a sandbox",
  "permission.evaluate",
  "tool.transform",
  "2,700,000 ms",
  "0 disables",
  "the factory is the only override",
  "guarantees the session-visible error, not that the underlying work stopped",
  "(token: <token>)",
  "operator-like",
  "slash-only",
  "~<user>",
  GH468_BRACED_HOME,
  "token-read-as-a-path",
] as const;
const GH468_EXTRA_TOKENS: Readonly<Record<string, readonly string[]>> = {
  ".opencode/README.md": ["LANE_BOUNDARY(GH-468)", "LANE_TOOL_CALL_BOUND(GH-468)", "no list tool"],
  "doc/spec/features/feature-harness-adapters.md": [
    "LANE_BOUNDARY(GH-468)",
    "LANE_TOOL_CALL_BOUND(GH-468)",
    "no list tool",
    "shell tool is named shell",
    "2.6.7",
    "2.3/2.2",
    "unprobed",
    "runtime-built path",
    "nested interpreter",
    "obfuscation",
    "symlink",
    "native code",
  ],
  "doc/spec/features/feature-state-layer.md": [
    "plugin hook",
    "bound source",
    "not a store read",
    "no lane.tool-call-bound key",
  ],
  "doc/spec/features/feature-config-layer.md": [
    "no configuration key",
    "environment variable",
    "flag",
    "no product package",
    "no lane.tool-call-bound key",
  ],
  "doc/spec/features/feature-agents-and-commands.md": [
    "LANE_BOUNDARY(GH-468)",
    "runtime-built path",
    "nested interpreter",
    "obfuscation",
    "symlink",
    "native code",
    "role boundary, not a sandbox",
  ],
  "doc/guides/engine-first-operations.md": [
    "LANE_BOUNDARY(GH-468)",
    "LANE_TOOL_CALL_BOUND(GH-468)",
    "no list tool",
    "2.6.7",
    "2.3/2.2",
    "unprobed",
    "runtime-built path",
    "nested interpreter",
    "obfuscation",
    "symlink",
    "native code",
  ],
  "doc/guides/migrating-to-per-repository-state.md": ["LANE_BOUNDARY(GH-468)", "Plugin API v2"],
  "doc/guides/local-install.md": [
    "Plugin API v2",
    "not installed by the installer",
    "checkout that carries",
  ],
};
const GH468_STALE_CLAIMS = [
  "#468",
  "Declared residuals (#468)",
  "Declared containment residuals (#468)",
  "Shell, glob and list are not contained",
  "shell is not contained (#468)",
  "Shell, glob, list and the bound's live source are not contained",
  "the withdrawn tool-call bound",
  "withdrawn lane.tool-call-bound",
] as const;
const GH468_FORBIDDEN_CLAUSES = [
  "GH-468 pull request",
  "GH-468 pull-request review",
  "owner accepts at the GH-468",
  "pending human owner review",
  "human owner review at the GH-468",
  "not accepted now",
  "proposed for human owner review",
  "proposed for review",
  "decision provenance",
] as const;

const normalizeEmphasis = (text: string): string => text.replace(/\*\*([^*]+)\*\*/gu, "$1");
const gh468Text = (relative: string): string =>
  normalized(normalizeEmphasis(read(relative))).replace(/`/gu, "");
const gh468Body = (relative: string): string =>
  normalized(
    normalizeEmphasis(read(relative).replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/u, "")),
  ).replace(/`/gu, "");

describe("GH-468 TC-07 reconciled pages state the plugin guard and bound and drop stale #468 residuals", () => {
  test("the reconciled pages carry plugin mechanism, limits and a one-time TDR-0105 pointer without provenance", () => {
    for (const page of GH468_DOCS) {
      const text = gh468Text(page);
      for (const token of [...GH468_DOC_TOKENS, ...(GH468_EXTRA_TOKENS[page] ?? [])]) {
        expect({ page, token, present: text.includes(token) }).toEqual({
          page,
          token,
          present: true,
        });
      }
      const body = gh468Body(page);
      const pointerCount = body.split("TDR-0105").length - 1;
      expect({ page, pointerCount }).toEqual({ page, pointerCount: 1 });
      for (const stale of GH468_STALE_CLAIMS) {
        expect({ page, stale, present: text.includes(stale) }).toEqual({
          page,
          stale,
          present: false,
        });
      }
      for (const clause of GH468_FORBIDDEN_CLAUSES) {
        expect({ page, clause, present: text.includes(clause) }).toEqual({
          page,
          clause,
          present: false,
        });
      }
    }
  });

  test("prior GH-567 pointers and tokens stay single and preserved on the reconciled pages", () => {
    for (const page of [
      "AGENTS.md",
      "doc/spec/features/feature-harness-adapters.md",
      "doc/spec/features/feature-config-layer.md",
      "doc/guides/engine-first-operations.md",
    ]) {
      const text = gh468Text(page);
      const pointerCount = text.split("TDR-0089 GH-567 amendment").length - 1;
      expect({ page, pointerCount }).toEqual({ page, pointerCount: 1 });
      for (const token of ["shared host shell-output", "<changeFolder>/.local"]) {
        expect({ page, token, present: text.includes(token) }).toEqual({
          page,
          token,
          present: true,
        });
      }
    }
  });

  test("TDR-0089 stays Proposed, preserves its decision text and adds GH-468 with a one-time TDR-0105 pointer", () => {
    const raw = read(GH468_TDR0089);
    expect(raw).toContain("status: Proposed");
    expect(raw).toContain("Adopt **ALT-3**");
    const relatedLine =
      raw.split(/\r?\n/u).find((line) => line.trim().startsWith("related_changes:")) ?? "";
    for (const ref of ['"GH-427"', '"GH-528"', '"GH-567"', '"GH-468"']) {
      expect({ ref, present: relatedLine.includes(ref) }).toEqual({ ref, present: true });
    }
    const text = gh468Text(GH468_TDR0089);
    for (const token of [
      "Adopt ALT-3",
      "Shell, glob, list and the tool-call bound are explicit residuals tracked by #468",
    ]) {
      expect({ token, present: text.includes(token) }).toEqual({ token, present: true });
    }
    const pointerCount = gh468Body(GH468_TDR0089).split("TDR-0105").length - 1;
    expect({ pointerCount }).toEqual({ pointerCount: 1 });
  });

  test("TDR-0105 is present as authored, Proposed with decision_date null and GH-468 related", () => {
    const raw = read(GH468_TDR0105);
    for (const token of [
      "id: TDR-0105",
      "status: Proposed",
      "decision_date: null",
      "not a sandbox",
      "2,700,000 ms",
    ]) {
      expect({ token, present: raw.includes(token) }).toEqual({ token, present: true });
    }
    const relatedLine =
      raw.split(/\r?\n/u).find((line) => line.trim().startsWith("related_changes:")) ?? "";
    expect(relatedLine.includes('"GH-468"')).toBe(true);
  });
});

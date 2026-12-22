/**
 * Root dependency-cruiser configuration — ADR-0003 DEC-2 enforcement.
 *
 * Adapted from marksync-for-confluence/.dependency-cruiser.cjs (MIT License,
 * source path: marksync-for-confluence/.dependency-cruiser.cjs) for the resolver
 * options block. Rule names, scopes, and allowed sets come from ADR-0003 DEC-2
 * (and are mirrored verbatim in chg-GH-170-test-plan.md §4.1).
 *
 * @type {import('dependency-cruiser').IConfiguration}
 */
const RELATIVE_IMPORTERS = ["core", "adapters", "cli", "mcp", "opencode", "testkit"];

module.exports = {
  forbidden: [
    // --- DEC-2 package matrix: one rule per importer row (testkit edges owned below).
    {
      name: "matrix-core-importer",
      severity: "error",
      comment: "ADR-0003 DEC-2 package matrix: core must not import adapters, cli, mcp, or opencode.",
      from: { path: "^packages/core/" },
      to: { path: "^packages/(adapters|cli|mcp|opencode)/" },
    },
    {
      name: "matrix-adapters-importer",
      severity: "error",
      comment:
        "ADR-0003 DEC-2 package matrix: adapters must not import cli, mcp, or opencode (alias and relative forms resolve here).",
      from: { path: "^packages/adapters/" },
      to: { path: "^packages/(cli|mcp|opencode)/" },
    },
    {
      name: "matrix-cli-importer",
      severity: "error",
      comment: "ADR-0003 DEC-2 package matrix: cli must not import mcp or opencode.",
      from: { path: "^packages/cli/" },
      to: { path: "^packages/(mcp|opencode)/" },
    },
    {
      name: "matrix-mcp-importer",
      severity: "error",
      comment: "ADR-0003 DEC-2 package matrix: mcp must not import cli or opencode.",
      from: { path: "^packages/mcp/" },
      to: { path: "^packages/(cli|opencode)/" },
    },
    {
      name: "matrix-opencode-importer",
      severity: "error",
      comment: "ADR-0003 DEC-2 package matrix: opencode must not import cli or mcp.",
      from: { path: "^packages/opencode/" },
      to: { path: "^packages/(cli|mcp)/" },
    },

    // --- DEC-2 core subpath permissions for the adapters importer.
    // Package-name specifiers resolve through each manifest's `exports` to its
    // built `dist` target in production, so the to-path covers both resolution
    // forms: source (`src`) in-tree and built (`dist`) for package-name imports.
    {
      name: "subpath-adapters-core-state",
      severity: "error",
      comment: "ADR-0003 DEC-2 subpath table: adapters may not import core ./state.",
      from: { path: "^packages/adapters/" },
      to: { path: "^packages/core/(src|dist)/state/" },
    },
    {
      name: "subpath-adapters-core-branding",
      severity: "error",
      comment: "ADR-0003 DEC-2 subpath table: adapters may not import core ./branding.",
      from: { path: "^packages/adapters/" },
      to: { path: "^packages/core/(src|dist)/branding/" },
    },
    {
      name: "subpath-undeclared",
      severity: "error",
      comment:
        "ADR-0003 DEC-2 subpath preamble: adapters do not declare the core package root `.` (whole-package undeclared import).",
      from: { path: "^packages/adapters/" },
      to: { path: "^packages/core/(src|dist)/index\\.(ts|js)$" },
    },
    {
      name: "subpath-undeclared",
      severity: "error",
      comment:
        "ADR-0003 DEC-2 subpath preamble: testkit declares only core `.` and ./contracts; any other core subpath is undeclared (subpath-level).",
      from: { path: "^packages/testkit/" },
      to: { path: "^packages/core/(src|dist)/(state|branding)/" },
    },

    // --- DEC-2 Additional rules bullet 7: no deep package imports.
    {
      name: "no-deep-package-import",
      severity: "error",
      comment:
        "ADR-0003 DEC-2: deep imports into another package's src/ or dist/ are forbidden; declared name + declared subpath only.",
      from: { path: "^packages/" },
      to: { couldNotResolve: true, path: "^@delivery-os/[^/]+/(src|dist)/" },
    },
    // --- DEC-2 subpath preamble: a package-name import must resolve. In a
    // pre-build workspace (no `dist` yet) an undeclared @delivery-os/* specifier
    // is unresolvable; failing it by name keeps the rule live before the build.
    {
      name: "workspace-import-must-resolve",
      severity: "error",
      comment:
        "ADR-0003 DEC-2 subpath preamble: every @delivery-os/* import must resolve to a declared workspace package and subpath; an unresolvable specifier fails by name.",
      from: {},
      to: { couldNotResolve: true, path: "^@delivery-os/" },
    },
    // --- DEC-2 Additional rules bullet 7: no relative path escaping the package root.
    ...RELATIVE_IMPORTERS.map((importer) => ({
      name: "no-relative-cross-package-import",
      severity: "error",
      comment:
        "ADR-0003 DEC-2: no package may import another package through a relative path that escapes its own root.",
      from: { path: `^packages/${importer}/` },
      to: {
        path: "^packages/",
        pathNot: `^packages/${importer}/`,
        dependencyTypes: ["local"],
        dependencyTypesNot: ["aliased"],
      },
    })),

    // --- DEC-2 core tier matrix (form-independent: alias and relative both resolve here).
    {
      name: "tier-domain-only-contracts",
      severity: "error",
      comment: "ADR-0003 DEC-2: domain may import ./contracts only.",
      from: { path: "^packages/core/src/domain/" },
      to: { path: "^packages/core/src/(app|config|branding|state)/" },
    },
    {
      name: "tier-domain-not-provider",
      severity: "error",
      comment:
        "ADR-0003 DEC-2 (GH-294 F-6; GH-382): the domain tier reads no provider module. The one declared exception is the shared UTC peak-window boundary arithmetic in provider/peak.js (peakWindowOpenSeconds/peakWindowEndSeconds/utcSecondsOfDay and the shared day predicate peakDayGoverns) — the contracts tier is data-only, so the move-or-matrix decision landed the matrix half; a firing negative fixture registers the edge (TC-SCAFFOLD-011).",
      from: { path: "^packages/core/src/domain/" },
      to: {
        path: "^packages/core/src/provider/",
        pathNot: "^packages/core/src/provider/peak\\.(ts|js)$",
      },
    },
    {
      name: "tier-config-only-contracts",
      severity: "error",
      comment: "ADR-0003 DEC-2: config may import ./contracts only.",
      from: { path: "^packages/core/src/config/" },
      to: { path: "^packages/core/src/(domain|app|branding|state)/" },
    },
    {
      name: "tier-branding-only-contracts",
      severity: "error",
      comment: "ADR-0003 DEC-2: branding may import ./contracts only.",
      from: { path: "^packages/core/src/branding/" },
      to: { path: "^packages/core/src/(domain|app|config|state)/" },
    },
    {
      name: "tier-app-allowed-set",
      severity: "error",
      comment:
        "ADR-0003 DEC-2: app may import domain, config, and ./contracts; branding and state are forbidden at scaffold (A-T7).",
      from: { path: "^packages/core/src/app/" },
      to: { path: "^packages/core/src/(branding|state)/" },
    },
    {
      name: "tier-state-allowed-set",
      severity: "error",
      comment: "ADR-0003 DEC-2: state may import ./contracts only.",
      from: { path: "^packages/core/src/state/" },
      to: { path: "^packages/core/src/(domain|app|config|branding)/" },
    },

    // --- DEC-2 dev-edge table.
    {
      name: "testkit-no-production-import",
      severity: "error",
      comment:
        "ADR-0003 DEC-2 dev-edge row 1: packages/*/src must not import testkit; package test dirs use devDependencies.",
      from: { path: "^packages/(core|adapters|cli|mcp|opencode)/src/" },
      to: { path: "^packages/testkit/" },
    },
    {
      name: "testkit-no-surface-import",
      severity: "error",
      comment:
        "ADR-0003 DEC-2 dev-edge row 4: testkit may import core and adapters, never cli, mcp, or opencode.",
      from: { path: "^packages/testkit/" },
      to: { path: "^packages/(cli|mcp|opencode)/" },
    },

    // --- GH-172 result-contract boundaries: one serialization entry point and
    // a CLI-only exit projection. Both ship with failing fixtures + clean controls.
    {
      name: "surface-serializer-entry-only",
      severity: "error",
      comment:
        "GH-172: only the CLI surface entry may import the serialization module; command modules must not write streams.",
      from: {
        path: "^packages/cli/src/",
        pathNot: "^packages/cli/src/index\\.ts$",
      },
      to: { path: "^packages/cli/(src|dist)/output/serialize\\." },
    },
    {
      name: "surface-projection-cli-only",
      severity: "error",
      comment:
        "GH-172: the exit-code projection may not be imported from core, adapters, mcp, or opencode; the standalone CLI owns it.",
      from: { path: "^packages/(core|adapters|mcp|opencode)/" },
      to: { path: "^packages/cli/(src|dist)/projection\\." },
    },

    // --- GH-238 F-17: structural absence of a merge code path in the daemon.
    // The from-set covers the core daemon app/domain modules, the CLI daemon
    // surface, and the adapters daemon subpath. Only source-level imports are
    // proven; runtime injection of a merge executor adds no import edge.
    {
      name: "daemon-merge-absence",
      severity: "error",
      comment:
        "GH-238 F-17: no daemon path may import merge execution; the daemon may read readiness and rank a merge-ready entry but cannot invoke the transaction or evaluate a gate.",
      from: {
        path: "^packages/(core/src/(app|domain)/daemon|cli/src/(daemon|commands/daemon)|adapters/src/daemon/)",
      },
      to: { path: "^packages/(core/src/(domain/merge-|state/merge)|cli/src/commands/merge)" },
    },

    // --- GH-239 F-9 / NFR-9: structural absence of a merge code path in dispatch.
    // The from-set covers the dispatch-named core modules and the CLI dispatch
    // surface only; the CLI edge composes merge for other commands and is
    // deliberately out of scope. Only source-level imports are proven.
    {
      name: "dispatch-merge-absence",
      severity: "error",
      comment:
        "GH-239 F-9: no dispatch path may import merge execution; dispatch never fires a merge and `merged` is already-merged detection only.",
      from: {
        path: "^packages/(core/src/(app|domain)/dispatch|cli/src/(commands/dispatch|output/dispatch-text|dispatch[^/]*))",
      },
      to: { path: "^packages/(core/src/(domain/merge-|state/merge)|cli/src/commands/merge)" },
    },

    // --- DEC-2 Additional rules bullet 6: runtime-API confinement.
    // Allowlist (ADR verbatim): the `core ./state` driver code, the adapter I/O
    // subpaths, the CLI build, and the OpenCode host integration. Nothing else.
    // The adapter I/O subpaths are ADR DEC-6's I/O modules
    // (repo|file|host|session|legacy) plus the credential implementation;
    // ADR-0005 refines that reading for provider client subpaths that perform
    // network I/O. Each provider entry is exact-path and reason-bearing.
    // --- GH-350 F-5/DEC-4 (TC-SIM-009): the simulation fixture is a
    // verification input, never a production policy source. The adapter module is
    // the only reader; the CLI edge is the only composer; every other package,
    // command, and composition is forbidden to reach it (the boundary harness
    // materialises this rule and its failing fixture by name).
    {
      name: "provider-fixture-read-only-simulate",
      severity: "error",
      comment:
        "GH-350 F-5, DEC-4 (TC-SIM-009): the simulation fixture reader is reachable only from the simulate composition. No other composition may read a fixture path.",
      from: {
        path: "^packages/",
        pathNot:
          "^(packages/adapters/src/file/(index|provider-simulate-fixture)\\.ts|packages/cli/src/edge\\.ts)$",
      },
      to: {
        path: "^packages/adapters/src/file/provider-simulate-fixture\\.ts$",
        reachable: true,
      },
    },
    // --- GH-350 F-6 (TC-MIG-004): the legacy migration reads data only. No
    // child-process, shell, VM, or worker capability may be reachable from the
    // migration module; the boundary harness materialises this rule and its
    // failing fixture by name, and the module's own closure scan asserts the
    // ambient forms (Bun.$, eval, new Function).
    {
      name: "provider-migrate-no-shell",
      severity: "error",
      comment:
        "GH-350 F-6 (TC-MIG-004): provider migrate legacy never executes, sources, or shells out. No child-process, shell, VM, or worker import is reachable from the migration module.",
      from: { path: "^packages/core/src/provider/migrate\\.ts$" },
      to: { path: "^(node:)?(child_process|vm|worker_threads)(/|$)" },
    },
    {
      name: "runtime-apis-confinement",
      severity: "error",
      comment:
        "ADR-0003 DEC-2 allowlist: runtime APIs are permitted only in the `core ./state` driver edge, the adapter I/O subpaths, the CLI build, and the OpenCode host integration (GH-174 tightened the state allowance from the whole state tree to the driver edge; ADR-0005 refines the adapter edge for provider client subpaths).",
      from: {
        path: "^packages/",
        pathNot: [
          "^packages/core/src/state/driver/",
          "^packages/adapters/src/(repo|file|host|session|legacy|credentials)/",
          // GH-233 — the harness adapter I/O subpath: read-only telemetry
          // extraction (node:fs reads, read-only SQLite). Exact path only.
          "^packages/adapters/src/harness/",
          // ADR-0005 C-2, refined by TDR-0032 item 9 — `github` provider client
          // subpath: network I/O for the GitHub client, plus the one bounded,
          // fixed-argv, no-shell `gh api` child invocation the CLI transport
          // owns (exact path only; no wildcard, no new entry).
          "^packages/adapters/src/github/",
          // ADR-0005 C-2, refined by TDR-0085 decision item 9 — `gitlab`
          // provider client subpath: network I/O for the GitLab client plus the
          // one bounded, fixed-argv, no-shell `glab api` child invocation the
          // CLI transport owns. Exact path only; no wildcard, no new entry, and
          // no other provider subpath carries a process edge.
          "^packages/adapters/src/gitlab/",
          // ADR-0005 C-2, refined by GH-336 — `jira` provider client subpath:
          // network I/O for the Jira read slice and backlog adapter plus the
          // one bounded, fixed-argv, no-shell `uvx mcp-atlassian` MCP stdio
          // child invocation the MCP transport owns. Exact path only; no
          // wildcard, no new entry.
          "^packages/adapters/src/jira/",
          // ADR-0005 (GH-182): the provider quota transport is the one declared
          // network-I/O edge for the quota-aware routing engine. Exact path only.
          // GH-234: the coding-plan, DeepSeek-balance, and OpenAI-usage
          // snapshot normalizers live inside this same exact-path edge; their
          // text mapping is pure and adds no runtime surface.
          "^packages/adapters/src/provider-quota/",
          // ADR-0005 (GH-183): the dedicated git branch/checkout seam is the
          // only spawn surface for closeout local branch operations. Exact path.
          "^packages/adapters/src/git/",
          // ADR-0005 C-2 (GH-227): the inference transport is the declared
          // network-I/O edge for the commit primitive's one constrained call.
          // Exact path only.
          "^packages/adapters/src/inference/",
          // GH-227: the dev-only testkit commit harness builds real temporary
          // git repositories; it is excluded from every production graph.
          // Exact path only.
          "^packages/testkit/src/commit/",
          // GH-238: the adapters daemon subpath is the declared non-provider
          // local-I/O edge (unix/stdio transports, detached supervisor, event
          // log tail, clock). Exact path only.
          "^packages/adapters/src/daemon/",
          // GH-489: the adapters service subpath is the declared local-I/O edge
          // for the resident state service (positioned append and flush, atomic
          // snapshot, single-instance lock, local-only unix socket). Exact path.
          "^packages/adapters/src/service/",
          // GH-231: the mcp serve composition root is the one Node stdio edge
          // and the single startup configuration-environment read. Exact path
          // only; every other mcp module stays runtime-neutral.
          "^packages/mcp/src/serve\\.ts$",
          "^packages/cli/",
          "^packages/opencode/",
        ],
      },
      to: { dependencyTypes: ["core"] },
    },
  ],

  options: {
    // `dist` is not followed, but it is intentionally NOT excluded: production
    // package-name imports resolve through `exports` to `dist`, and an excluded
    // target is dropped from the cruise (inert package-name rules). Excluding it
    // from the cruise would only hide exactly the edges DEC-2 must police.
    doNotFollow: { path: "node_modules|(^|/)dist/" },
    exclude: { path: "(^|/)node_modules/|(^|/)coverage/" },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default"],
      extensions: [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".json"],
      mainFields: ["module", "main"],
    },
    tsPreCompilationDeps: true,
    combinedDependencies: false,
    moduleSystems: ["es6", "cjs"],
  },
};

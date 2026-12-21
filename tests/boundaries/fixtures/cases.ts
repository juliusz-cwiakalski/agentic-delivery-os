/**
 * Fixture case definitions for TC-SCAFFOLD-008..015.
 *
 * Every case materialises in a temp workspace (see `harness.ts`); the probe is
 * injected only after the clean cruise. Case ids are the registry keys.
 */
import type { PackageName } from "./harness";

export type Expectation = "violation" | "clean";

export type RuleCase = {
  id: string;
  tc: string;
  rule: string;
  expect: Expectation;
  packages: PackageName[];
  probe: string;
  source: string;
  extraFiles?: Record<string, string>;
  wholePackage?: boolean;
};

const dep = (
  id: string,
  tc: string,
  rule: string,
  packages: PackageName[],
  probe: string,
  source: string,
  extra: Partial<RuleCase> = {},
): RuleCase => ({ id, tc, rule, expect: "violation", packages, probe, source, ...extra });

const clean = (
  id: string,
  tc: string,
  packages: PackageName[],
  probe: string,
  source: string,
  extra: Partial<RuleCase> = {},
): RuleCase => ({ id, tc, rule: "", expect: "clean", packages, probe, source, ...extra });

export const RULE_CASES: RuleCase[] = [
  // --- TC-008 package matrix (7 forbidden + 5 allowed-cell controls)
  dep(
    "matrix-cli-mcp",
    "TC-SCAFFOLD-008",
    "matrix-cli-importer",
    ["cli", "mcp"],
    "packages/cli/src/probe.ts",
    'import "@delivery-os/mcp";\n',
  ),
  dep(
    "matrix-mcp-opencode",
    "TC-SCAFFOLD-008",
    "matrix-mcp-importer",
    ["mcp", "opencode"],
    "packages/mcp/src/probe.ts",
    'import "@delivery-os/opencode";\n',
  ),
  dep(
    "matrix-core-adapters",
    "TC-SCAFFOLD-008",
    "matrix-core-importer",
    ["core", "adapters"],
    "packages/core/src/probe.ts",
    'import "@delivery-os/adapters/registry";\n',
  ),
  dep(
    "matrix-core-config-adapters",
    "TC-SCAFFOLD-008",
    "matrix-core-importer",
    ["core", "adapters"],
    "packages/core/src/config/probe.ts",
    'import "@delivery-os/adapters/file";\n',
  ),
  dep(
    "matrix-opencode-cli",
    "TC-SCAFFOLD-008",
    "matrix-opencode-importer",
    ["opencode", "cli"],
    "packages/opencode/src/probe.ts",
    'import "@delivery-os/cli";\n',
  ),
  dep(
    "matrix-adapters-cli-alias",
    "TC-SCAFFOLD-008",
    "matrix-adapters-importer",
    ["adapters", "cli"],
    "packages/adapters/src/probe.ts",
    'import "@delivery-os/cli";\n',
  ),
  dep(
    "matrix-adapters-opencode-alias",
    "TC-SCAFFOLD-008",
    "matrix-adapters-importer",
    ["adapters", "opencode"],
    "packages/adapters/src/probe.ts",
    'import "@delivery-os/opencode";\n',
  ),
  dep(
    "matrix-adapters-mcp-relative",
    "TC-SCAFFOLD-008",
    "matrix-adapters-importer",
    ["adapters", "mcp"],
    "packages/adapters/src/probe.ts",
    'import "../../mcp/src/index.ts";\n',
  ),

  clean(
    "matrix-control-adapters-core-contracts",
    "TC-SCAFFOLD-008",
    ["adapters", "core"],
    "packages/adapters/src/probe.ts",
    'import "@delivery-os/core/contracts";\n',
  ),
  clean(
    "matrix-control-cli-adapters",
    "TC-SCAFFOLD-008",
    ["cli", "adapters"],
    "packages/cli/src/probe.ts",
    'import "@delivery-os/adapters/registry";\n',
  ),
  clean(
    "matrix-control-mcp-adapters",
    "TC-SCAFFOLD-008",
    ["mcp", "adapters"],
    "packages/mcp/src/probe.ts",
    'import "@delivery-os/adapters/registry";\n',
  ),
  clean(
    "matrix-control-opencode-adapters",
    "TC-SCAFFOLD-008",
    ["opencode", "adapters"],
    "packages/opencode/src/probe.ts",
    'import "@delivery-os/adapters/registry";\n',
  ),
  clean(
    "matrix-control-testkit-adapters",
    "TC-SCAFFOLD-008",
    ["testkit", "adapters"],
    "packages/testkit/src/probe.ts",
    'import "@delivery-os/adapters/registry";\n',
  ),

  // --- TC-009 core subpath permissions (4 forbidden forms + controls)
  dep(
    "subpath-adapters-core-state",
    "TC-SCAFFOLD-009",
    "subpath-adapters-core-state",
    ["adapters", "core"],
    "packages/adapters/src/probe.ts",
    'import "@delivery-os/core/state";\n',
  ),
  dep(
    "subpath-adapters-core-branding",
    "TC-SCAFFOLD-009",
    "subpath-adapters-core-branding",
    ["adapters", "core"],
    "packages/adapters/src/probe.ts",
    'import "@delivery-os/core/branding";\n',
  ),
  dep(
    "subpath-adapters-core-root",
    "TC-SCAFFOLD-009",
    "subpath-undeclared",
    ["adapters", "core"],
    "packages/adapters/src/probe.ts",
    'import "@delivery-os/core";\n',
    { wholePackage: true },
  ),
  dep(
    "subpath-testkit-core-state",
    "TC-SCAFFOLD-009",
    "subpath-undeclared",
    ["testkit", "core"],
    "packages/testkit/src/probe.ts",
    'import "@delivery-os/core/state";\n',
  ),

  clean(
    "subpath-control-adapters-contracts",
    "TC-SCAFFOLD-009",
    ["adapters", "core"],
    "packages/adapters/src/probe.ts",
    'import "@delivery-os/core/contracts";\n',
  ),
  clean(
    "subpath-control-cli-core",
    "TC-SCAFFOLD-009",
    ["cli", "core"],
    "packages/cli/src/probe.ts",
    'import "@delivery-os/core";\nimport "@delivery-os/core/contracts";\nimport "@delivery-os/core/state";\nimport "@delivery-os/core/branding";\n',
  ),
  clean(
    "subpath-control-mcp-core",
    "TC-SCAFFOLD-009",
    ["mcp", "core"],
    "packages/mcp/src/probe.ts",
    'import "@delivery-os/core";\nimport "@delivery-os/core/contracts";\nimport "@delivery-os/core/state";\nimport "@delivery-os/core/branding";\n',
  ),
  clean(
    "subpath-control-opencode-core",
    "TC-SCAFFOLD-009",
    ["opencode", "core"],
    "packages/opencode/src/probe.ts",
    'import "@delivery-os/core";\nimport "@delivery-os/core/contracts";\nimport "@delivery-os/core/state";\nimport "@delivery-os/core/branding";\n',
  ),
  clean(
    "subpath-control-testkit-core",
    "TC-SCAFFOLD-009",
    ["testkit", "core"],
    "packages/testkit/src/probe.ts",
    'import "@delivery-os/core";\nimport "@delivery-os/core/contracts";\n',
  ),

  // --- TC-010 deep and relative cross-package imports
  dep(
    "deep-import",
    "TC-SCAFFOLD-010",
    "no-deep-package-import",
    ["cli", "core"],
    "packages/cli/src/probe.ts",
    'import "@delivery-os/core/src/domain/x";\n',
  ),
  // A missing export in a pre-build workspace is unresolvable; the rule fails
  // it by name instead of letting the package-name edge silently pass.
  dep(
    "workspace-import-unresolved",
    "TC-SCAFFOLD-009",
    "workspace-import-must-resolve",
    ["cli", "core"],
    "packages/cli/src/probe.ts",
    'import "@delivery-os/core/nonexistent";\n',
  ),
  dep(
    "relative-escape-core",
    "TC-SCAFFOLD-010",
    "no-relative-cross-package-import",
    ["cli", "core"],
    "packages/cli/src/probe.ts",
    'import "../../core/src/domain/index.ts";\n',
  ),
  dep(
    "relative-escape-adapters",
    "TC-SCAFFOLD-010",
    "no-relative-cross-package-import",
    ["opencode", "adapters"],
    "packages/opencode/src/probe.ts",
    'import "../../adapters/src/registry/index.ts";\n',
  ),

  // --- TC-011 core tier violations, alias form
  dep(
    "tier-domain-app",
    "TC-SCAFFOLD-011",
    "tier-domain-only-contracts",
    ["core"],
    "packages/core/src/domain/probe.ts",
    'import "#app/index";\n',
  ),
  // GH-294 F-6: the declared domain->provider edge. The negative fixture
  // proves every provider module EXCEPT the peak boundary helpers is refused;
  // the clean control proves the peak.js exception itself fires no violation.
  dep(
    "tier-domain-provider",
    "TC-SCAFFOLD-011",
    "tier-domain-not-provider",
    ["core"],
    "packages/core/src/domain/probe.ts",
    'import "../provider/index.js";\n',
  ),
  clean(
    "tier-domain-provider-peak-boundary",
    "TC-SCAFFOLD-011",
    ["core"],
    "packages/core/src/domain/probe.ts",
    'import "../provider/peak.js";\nexport const consumed = peakWindowOpenSeconds;\n',
  ),
  // GH-382: "closed except by name" holds for a SECOND provider module too.
  // The day predicate lives in peak.js, so peak-rules.js is refused by name.
  dep(
    "tier-domain-provider-peak-rules",
    "TC-SCAFFOLD-011",
    "tier-domain-not-provider",
    ["core"],
    "packages/core/src/domain/probe.ts",
    'import "../provider/peak-rules.js";\nexport const consumed = parseProfilePeakWindows;\n',
    {
      extraFiles: {
        "packages/core/src/provider/peak-rules.ts": "export const parseProfilePeakWindows = 1;\n",
      },
    },
  ),
  dep(
    "tier-domain-state",
    "TC-SCAFFOLD-011",
    "tier-domain-only-contracts",
    ["core"],
    "packages/core/src/domain/probe.ts",
    'import "#state/index";\n',
  ),
  dep(
    "tier-config-domain",
    "TC-SCAFFOLD-011",
    "tier-config-only-contracts",
    ["core"],
    "packages/core/src/config/probe.ts",
    'import "#domain/index";\n',
  ),
  dep(
    "tier-config-branding",
    "TC-SCAFFOLD-011",
    "tier-config-only-contracts",
    ["core"],
    "packages/core/src/config/probe.ts",
    'import "#branding/index";\n',
  ),
  dep(
    "tier-branding-app",
    "TC-SCAFFOLD-011",
    "tier-branding-only-contracts",
    ["core"],
    "packages/core/src/branding/probe.ts",
    'import "#app/index";\n',
  ),
  dep(
    "tier-app-branding",
    "TC-SCAFFOLD-011",
    "tier-app-allowed-set",
    ["core"],
    "packages/core/src/app/probe.ts",
    'import "#branding/index";\n',
  ),
  dep(
    "tier-app-state",
    "TC-SCAFFOLD-011",
    "tier-app-allowed-set",
    ["core"],
    "packages/core/src/app/probe.ts",
    'import "#state/index";\n',
  ),
  dep(
    "tier-state-domain",
    "TC-SCAFFOLD-011",
    "tier-state-allowed-set",
    ["core"],
    "packages/core/src/state/probe.ts",
    'import "#domain/index";\n',
  ),

  clean(
    "tier-control-domain-contracts",
    "TC-SCAFFOLD-011",
    ["core"],
    "packages/core/src/domain/probe.ts",
    'import "#contracts";\n',
  ),
  clean(
    "tier-control-state-contracts",
    "TC-SCAFFOLD-011",
    ["core"],
    "packages/core/src/state/probe.ts",
    'import "#contracts";\n',
  ),
  clean(
    "matrix-control-cli-command-core-contracts",
    "TC-SCAFFOLD-008",
    ["cli", "core"],
    "packages/cli/src/commands/probe.ts",
    'import "@delivery-os/core/contracts";\n',
  ),
  clean(
    "tier-control-app-domain",
    "TC-SCAFFOLD-011",
    ["core"],
    "packages/core/src/app/probe.ts",
    'import "#domain/index";\n',
  ),

  // --- TC-012 core tier violations, relative form (same rule names)
  dep(
    "tier-relative-domain-app",
    "TC-SCAFFOLD-012",
    "tier-domain-only-contracts",
    ["core"],
    "packages/core/src/domain/probe.ts",
    'import "../app/index.ts";\n',
  ),
  dep(
    "tier-relative-domain-state",
    "TC-SCAFFOLD-012",
    "tier-domain-only-contracts",
    ["core"],
    "packages/core/src/domain/probe.ts",
    'import "../state/index.ts";\n',
  ),
  dep(
    "tier-relative-config-domain",
    "TC-SCAFFOLD-012",
    "tier-config-only-contracts",
    ["core"],
    "packages/core/src/config/probe.ts",
    'import "../domain/index.ts";\n',
  ),
  dep(
    "tier-relative-branding-app",
    "TC-SCAFFOLD-012",
    "tier-branding-only-contracts",
    ["core"],
    "packages/core/src/branding/probe.ts",
    'import "../app/index.ts";\n',
  ),
  dep(
    "tier-relative-app-branding",
    "TC-SCAFFOLD-012",
    "tier-app-allowed-set",
    ["core"],
    "packages/core/src/app/probe.ts",
    'import "../branding/index.ts";\n',
  ),
  dep(
    "tier-relative-app-state",
    "TC-SCAFFOLD-012",
    "tier-app-allowed-set",
    ["core"],
    "packages/core/src/app/probe.ts",
    'import "../state/index.ts";\n',
  ),
  dep(
    "tier-relative-state-domain",
    "TC-SCAFFOLD-012",
    "tier-state-allowed-set",
    ["core"],
    "packages/core/src/state/probe.ts",
    'import "../domain/index.ts";\n',
  ),

  // --- TC-013 testkit dev edges (8 forbidden + 2 passing controls)
  dep(
    "testkit-prod-core",
    "TC-SCAFFOLD-013",
    "testkit-no-production-import",
    ["core", "testkit"],
    "packages/core/src/probe.ts",
    'import "@delivery-os/testkit";\n',
  ),
  dep(
    "testkit-prod-adapters",
    "TC-SCAFFOLD-013",
    "testkit-no-production-import",
    ["adapters", "testkit"],
    "packages/adapters/src/probe.ts",
    'import "@delivery-os/testkit";\n',
  ),
  dep(
    "testkit-prod-cli",
    "TC-SCAFFOLD-013",
    "testkit-no-production-import",
    ["cli", "testkit"],
    "packages/cli/src/probe.ts",
    'import "@delivery-os/testkit";\n',
  ),
  dep(
    "testkit-prod-mcp",
    "TC-SCAFFOLD-013",
    "testkit-no-production-import",
    ["mcp", "testkit"],
    "packages/mcp/src/probe.ts",
    'import "@delivery-os/testkit";\n',
  ),
  dep(
    "testkit-prod-opencode",
    "TC-SCAFFOLD-013",
    "testkit-no-production-import",
    ["opencode", "testkit"],
    "packages/opencode/src/probe.ts",
    'import "@delivery-os/testkit";\n',
  ),
  dep(
    "testkit-surface-cli",
    "TC-SCAFFOLD-013",
    "testkit-no-surface-import",
    ["testkit", "cli"],
    "packages/testkit/src/probe.ts",
    'import "@delivery-os/cli";\n',
  ),
  dep(
    "testkit-surface-mcp",
    "TC-SCAFFOLD-013",
    "testkit-no-surface-import",
    ["testkit", "mcp"],
    "packages/testkit/src/probe.ts",
    'import "@delivery-os/mcp";\n',
  ),
  dep(
    "testkit-surface-opencode",
    "TC-SCAFFOLD-013",
    "testkit-no-surface-import",
    ["testkit", "opencode"],
    "packages/testkit/src/probe.ts",
    'import "@delivery-os/opencode";\n',
  ),

  clean(
    "testkit-control-package-test",
    "TC-SCAFFOLD-013",
    ["core", "testkit"],
    "packages/core/test/probe.test.ts",
    'import "@delivery-os/testkit";\n',
  ),
  clean(
    "testkit-control-root-e2e",
    "TC-SCAFFOLD-013",
    ["testkit"],
    "e2e/m0.test.ts",
    'import "@delivery-os/testkit";\n',
    {
      extraFiles: { "bdd/m0.test.ts": 'import "@delivery-os/testkit";\n' },
    },
  ),

  // --- TC-014 runtime-API confinement (3 forbidden + 2 controls)
  dep(
    "runtime-node-fs-domain",
    "TC-SCAFFOLD-014",
    "runtime-apis-confinement",
    ["core"],
    "packages/core/src/domain/probe.ts",
    'import fs from "node:fs";\nexport const value = fs;\n',
  ),
  dep(
    "runtime-bun-config",
    "TC-SCAFFOLD-014",
    "runtime-apis-confinement",
    ["core"],
    "packages/core/src/config/probe.ts",
    'import { test } from "bun:test";\nexport const value = test;\n',
  ),
  dep(
    "runtime-node-sqlite-app",
    "TC-SCAFFOLD-014",
    "runtime-apis-confinement",
    ["core"],
    "packages/core/src/app/probe.ts",
    'import { DatabaseSync } from "node:sqlite";\nexport const value = DatabaseSync;\n',
  ),
  // Provider/registry subpaths outside the ADR-0005 admission stay banned:
  // only `github`, `gitlab`, and `jira` perform admitted provider network I/O.
  dep(
    "runtime-node-fs-adapter-registry",
    "TC-SCAFFOLD-014",
    "runtime-apis-confinement",
    ["adapters"],
    "packages/adapters/src/registry/probe.ts",
    'import fs from "node:fs";\nexport const value = fs;\n',
  ),
  // GH-233 (F-5): a node:child_process import outside the declared spawn
  // allowlist fails the confinement rule, which is the boundary counterpart of
  // the exact site-set equality in tests/structure/harness-imports.test.ts.
  dep(
    "runtime-child-process-adapter-registry",
    "TC-HARN-014",
    "runtime-apis-confinement",
    ["adapters"],
    "packages/adapters/src/registry/probe.ts",
    'import { execFile } from "node:child_process";\nexport const value = execFile;\n',
  ),
  dep(
    "runtime-node-fs-adapter-io",
    "TC-SCAFFOLD-014",
    "runtime-apis-confinement",
    ["adapters"],
    "packages/adapters/src/io/probe.ts",
    'import fs from "node:fs";\nexport const value = fs;\n',
  ),
  dep(
    "runtime-node-fs-adapter-azure",
    "TC-BOUNDARY-001",
    "runtime-apis-confinement",
    ["adapters"],
    "packages/adapters/src/azure/probe.ts",
    'import fs from "node:fs";\nexport const value = fs;\n',
  ),
  dep(
    "runtime-node-fs-adapter-ci",
    "TC-BOUNDARY-001",
    "runtime-apis-confinement",
    ["adapters"],
    "packages/adapters/src/ci/probe.ts",
    'import fs from "node:fs";\nexport const value = fs;\n',
  ),

  // GH-189: testkit conformance source is not a runtime-API location.
  dep(
    "runtime-node-testkit-conformance",
    "TC-CONF-029",
    "runtime-apis-confinement",
    ["testkit"],
    "packages/testkit/src/conformance/probe.ts",
    'import fs from "node:fs";\nexport const value = fs;\n',
  ),

  dep(
    "runtime-node-fs-state-facade",
    "TC-STATE-022",
    "runtime-apis-confinement",
    ["core"],
    "packages/core/src/state/probe.ts",
    'import fs from "node:fs";\nexport const value = fs;\n',
  ),
  dep(
    "runtime-node-fs-mcp-non-serve",
    "TC-MCP-018",
    "runtime-apis-confinement",
    ["mcp"],
    "packages/mcp/src/commands/probe.ts",
    'import fs from "node:fs";\nexport const value = fs;\n',
  ),
  clean(
    "runtime-control-mcp-serve",
    "TC-MCP-018",
    ["mcp"],
    "packages/mcp/src/serve.ts",
    'import fs from "node:fs";\nexport const value = fs;\n',
  ),
  clean(
    "runtime-control-state-driver",
    "TC-STATE-022",
    ["core"],
    "packages/core/src/state/driver/probe.ts",
    'import fs from "node:fs";\nexport const value = fs;\n',
  ),
  clean(
    "runtime-control-adapter-io",
    "TC-SCAFFOLD-014",
    ["adapters"],
    "packages/adapters/src/file/probe.ts",
    'import fs from "node:fs";\nexport const value = fs;\n',
  ),
  clean(
    "runtime-control-adapter-credentials",
    "TC-SCAFFOLD-014",
    ["adapters"],
    "packages/adapters/src/credentials/probe.ts",
    'import fs from "node:fs";\nexport const value = fs;\n',
  ),
  // ADR-0005 (GH-188): the three provider client subpaths are admitted as exact,
  // reason-bearing runtime-I/O entries.
  clean(
    "runtime-node-fs-adapter-git",
    "TC-CLOSE-008",
    ["adapters"],
    "packages/adapters/src/git/probe.ts",
    'import fs from "node:fs";\nexport const value = fs;\n',
  ),
  dep(
    "runtime-node-fs-adapter-git-suffix",
    "TC-CLOSE-008",
    "runtime-apis-confinement",
    ["adapters"],
    "packages/adapters/src/git-probe/probe.ts",
    'import fs from "node:fs";\nexport const value = fs;\n',
  ),
  clean(
    "runtime-control-provider-quota",
    "TC-PROV-006",
    ["adapters"],
    "packages/adapters/src/provider-quota/probe.ts",
    'import fs from "node:fs";\nexport const value = fs;\n',
  ),
  // ADR-0005 C-2 (GH-227): the inference transport is an exact-path,
  // reason-bearing runtime-I/O entry; a sibling path stays denied.
  clean(
    "runtime-control-commit-inference",
    "TC-TIER-003",
    ["adapters"],
    "packages/adapters/src/inference/probe.ts",
    'import fs from "node:fs";\nexport const value = fs;\n',
  ),
  dep(
    "runtime-node-fs-adapter-inference-suffix",
    "TC-TIER-003",
    "runtime-apis-confinement",
    ["adapters"],
    "packages/adapters/src/inference-probe/probe.ts",
    'import fs from "node:fs";\nexport const value = fs;\n',
  ),
  dep(
    "runtime-node-fs-core-provider",
    "TC-PROV-006",
    "runtime-apis-confinement",
    ["core"],
    "packages/core/src/provider/probe.ts",
    'import fs from "node:fs";\nexport const value = fs;\n',
  ),
  clean(
    "runtime-control-adapter-repo",
    "TC-PROV-006",
    ["adapters"],
    "packages/adapters/src/repo/probe.ts",
    'import fs from "node:fs";\nexport const value = fs;\n',
  ),
  clean(
    "runtime-control-adapter-host",
    "TC-PROV-006",
    ["adapters"],
    "packages/adapters/src/host/probe.ts",
    'import fs from "node:fs";\nexport const value = fs;\n',
  ),
  clean(
    "runtime-control-adapter-session",
    "TC-PROV-006",
    ["adapters"],
    "packages/adapters/src/session/probe.ts",
    'import fs from "node:fs";\nexport const value = fs;\n',
  ),
  clean(
    "runtime-control-adapter-legacy",
    "TC-PROV-006",
    ["adapters"],
    "packages/adapters/src/legacy/probe.ts",
    'import fs from "node:fs";\nexport const value = fs;\n',
  ),
  clean(
    "runtime-control-provider-github",
    "TC-BOUNDARY-001",
    ["adapters"],
    "packages/adapters/src/github/probe.ts",
    'import fs from "node:fs";\nexport const value = fs;\n',
  ),
  // TDR-0032 item 9: the `github` subpath's ADR-0005 admission now covers the
  // one bounded fixed-argv child invocation the CLI transport owns.
  clean(
    "runtime-control-provider-github-cli-transport",
    "TC-BOUNDARY-001",
    ["adapters"],
    "packages/adapters/src/github/probe.ts",
    'import { execFile } from "node:child_process";\nexport const value = execFile;\n',
  ),
  clean(
    "runtime-control-provider-gitlab",
    "TC-BOUNDARY-001",
    ["adapters"],
    "packages/adapters/src/gitlab/probe.ts",
    'import fs from "node:fs";\nexport const value = fs;\n',
  ),
  // TDR-0085 decision item 9: the `gitlab` subpath's ADR-0005 admission covers
  // the one bounded fixed-argv child invocation the CLI transport owns.
  clean(
    "runtime-control-provider-gitlab-cli-transport",
    "TC-GLB-GATE-002",
    ["adapters"],
    "packages/adapters/src/gitlab/probe.ts",
    'import { execFile } from "node:child_process";\nexport const value = execFile;\n',
  ),
  clean(
    "runtime-control-provider-jira",
    "TC-BOUNDARY-001",
    ["adapters"],
    "packages/adapters/src/jira/probe.ts",
    'import fs from "node:fs";\nexport const value = fs;\n',
  ),
  // GH-336: the `jira` subpath's ADR-0005 admission now covers the one bounded
  // fixed-argv, no-shell MCP stdio child invocation the MCP transport owns.
  clean(
    "runtime-control-provider-jira-mcp-transport",
    "TC-BOUNDARY-001",
    ["adapters"],
    "packages/adapters/src/jira/probe.ts",
    'import { execFile } from "node:child_process";\nexport const value = execFile;\n',
  ),

  // --- GH-172 serialization entry point and CLI-only projection
  dep(
    "surface-serializer-command-import",
    "TC-BOUNDARY-002",
    "surface-serializer-entry-only",
    ["cli"],
    "packages/cli/src/commands/probe.ts",
    'import "../output/serialize.ts";\n',
    {
      extraFiles: {
        "packages/cli/src/output/serialize.ts": 'export const serialize = (): string => "";\n',
      },
    },
  ),
  clean(
    "surface-serializer-entry-clean",
    "TC-BOUNDARY-002",
    ["cli"],
    "packages/cli/src/index.ts",
    'import "./output/serialize.ts";\n',
    {
      extraFiles: {
        "packages/cli/src/output/serialize.ts": 'export const serialize = (): string => "";\n',
      },
    },
  ),
  dep(
    "surface-projection-mcp-import",
    "TC-EXIT-003",
    "surface-projection-cli-only",
    ["mcp", "cli"],
    "packages/mcp/src/probe.ts",
    'import "../../cli/src/projection.ts";\n',
    {
      extraFiles: {
        "packages/cli/src/projection.ts": "export const projectExitCode = (): number => 0;\n",
      },
    },
  ),
  dep(
    "surface-projection-opencode-import",
    "TC-EXIT-003",
    "surface-projection-cli-only",
    ["opencode", "cli"],
    "packages/opencode/src/probe.ts",
    'import "../../cli/src/projection.ts";\n',
    {
      extraFiles: {
        "packages/cli/src/projection.ts": "export const projectExitCode = (): number => 0;\n",
      },
    },
  ),
  dep(
    "surface-projection-adapters-import",
    "TC-EXIT-003",
    "surface-projection-cli-only",
    ["adapters", "cli"],
    "packages/adapters/src/probe.ts",
    'import "../../cli/src/projection.ts";\n',
    {
      extraFiles: {
        "packages/cli/src/projection.ts": "export const projectExitCode = (): number => 0;\n",
      },
    },
  ),
  clean(
    "surface-projection-command-clean",
    "TC-EXIT-003",
    ["cli"],
    "packages/cli/src/commands/probe.ts",
    'import "../projection.ts";\n',
    {
      extraFiles: {
        "packages/cli/src/projection.ts": "export const projectExitCode = (): number => 0;\n",
      },
    },
  ),
  // --- GH-238 F-17: daemon merge absence (four from-paths; one clean control).
  dep(
    "daemon-core-app-merge",
    "TC-MERGEABS-001",
    "daemon-merge-absence",
    ["core"],
    "packages/core/src/app/daemon-merge-probe.ts",
    'import "../domain/merge-transaction";\n',
    {
      extraFiles: {
        "packages/core/src/domain/merge-transaction.ts": "export {};\n",
      },
    },
  ),
  dep(
    "daemon-core-domain-merge",
    "TC-MERGEABS-001",
    "daemon-merge-absence",
    ["core"],
    "packages/core/src/domain/daemon-merge-probe.ts",
    'import "./merge-proposal";\n',
    {
      extraFiles: {
        "packages/core/src/domain/merge-proposal.ts": "export {};\n",
      },
    },
  ),
  dep(
    "daemon-cli-merge",
    "TC-MERGEABS-001",
    "daemon-merge-absence",
    ["cli"],
    "packages/cli/src/daemon-compose.ts",
    'import "./commands/merge";\n',
    {
      extraFiles: {
        "packages/cli/src/commands/merge.ts": "export {};\n",
      },
    },
  ),
  dep(
    "dispatch-core-app-merge",
    "TC-MERGEABS-002",
    "dispatch-merge-absence",
    ["core"],
    "packages/core/src/app/dispatch-merge-probe.ts",
    'import "../domain/merge-transaction";\n',
    {
      extraFiles: {
        "packages/core/src/domain/merge-transaction.ts": "export {};\n",
      },
    },
  ),
  dep(
    "dispatch-core-domain-merge",
    "TC-MERGEABS-002",
    "dispatch-merge-absence",
    ["core"],
    "packages/core/src/domain/dispatch-merge-probe.ts",
    'import "./merge-proposal";\n',
    {
      extraFiles: {
        "packages/core/src/domain/merge-proposal.ts": "export {};\n",
      },
    },
  ),
  dep(
    "dispatch-cli-merge",
    "TC-MERGEABS-002",
    "dispatch-merge-absence",
    ["cli"],
    "packages/cli/src/commands/dispatch.ts",
    'import "./merge";\n',
    {
      extraFiles: {
        "packages/cli/src/commands/merge.ts": "export {};\n",
      },
    },
  ),
  clean(
    "dispatch-clean-contracts",
    "TC-MERGEABS-002",
    ["core"],
    "packages/core/src/app/dispatch-compose-probe.ts",
    'import "@delivery-os/core/contracts";\n',
  ),
  dep(
    "daemon-adapters-merge",
    "TC-MERGEABS-001",
    "daemon-merge-absence",
    ["core", "adapters"],
    "packages/adapters/src/daemon/probe.ts",
    'import "../../../core/src/state/merge";\n',
    {
      extraFiles: {
        "packages/core/src/state/merge.ts": "export {};\n",
      },
    },
  ),
  clean(
    "daemon-clean-contracts",
    "TC-MERGEABS-001",
    ["core"],
    "packages/core/src/app/daemon-clean.ts",
    'import "../contracts/index";\n',
  ),
  // GH-350 TC-MIG-004: the migration module may not import a child-process,
  // shell, VM, or worker capability. The import fails by name.
  dep(
    "provider-migrate-shell-import",
    "TC-MIG-004",
    "provider-migrate-no-shell",
    ["core"],
    "packages/core/src/provider/migrate.ts",
    'import { spawn } from "node:child_process";\nexport const run = spawn;\n',
  ),
  // GH-350 TC-SIM-009: the simulation fixture reader is reachable only from the
  // simulate composition. A composition that reads a fixture path fails by name.
  dep(
    "provider-fixture-reader-reachable",
    "TC-SIM-009",
    "provider-fixture-read-only-simulate",
    ["adapters", "cli"],
    "packages/cli/src/production.ts",
    'import { readProviderSimulateFixture } from "../../adapters/src/file/provider-simulate-fixture.js";\nexport const read = readProviderSimulateFixture;\n',
    {
      extraFiles: {
        "packages/adapters/src/file/provider-simulate-fixture.ts":
          "export const readProviderSimulateFixture = (): number => 1;\n",
      },
    },
  ),
];

export type AmbientCase = {
  id: string;
  tc: string;
  rule: string;
  expect: Expectation;
  probe: string;
  source: string;
};

const ambient = (
  id: string,
  rule: string,
  probe: string,
  source: string,
  expect: Expectation = "violation",
): AmbientCase => ({ id, tc: "TC-SCAFFOLD-015", rule, expect, probe, source });

const GLOBALS: Record<string, string> = {
  process: "export const value = process;\n",
  bun: "export const value = Bun;\n",
  deno: "export const value = Deno;\n",
  "set-timeout": "export const value = setTimeout;\n",
  "set-interval": "export const value = setInterval;\n",
  "date-now": "export const value = Date.now();\n",
  "math-random": "export const value = Math.random();\n",
  fetch: "export const value = fetch;\n",
};

const NEUTRAL_TIERS = ["domain", "app", "config", "branding"] as const;

export const AMBIENT_CASES: AmbientCase[] = [
  ambient(
    "ambient-branding-process-env",
    "ambient-env-branding",
    "packages/core/src/branding/probe.ts",
    "export const value = process.env.EXAMPLE;\n",
  ),
  ambient(
    "ambient-branding-bun-env",
    "ambient-env-branding",
    "packages/core/src/branding/probe.ts",
    "export const value = Bun.env.EXAMPLE;\n",
  ),
  ambient(
    "ambient-contracts-process-env",
    "ambient-globals-neutral-tiers",
    "packages/core/src/contracts/result.ts",
    "export const value = process.env.EXAMPLE;\n",
  ),
  ambient(
    "ambient-index-process-env",
    "ambient-globals-neutral-tiers",
    "packages/core/src/index.ts",
    "export const value = process.env.EXAMPLE;\n",
  ),
  ambient(
    "ambient-index-fetch",
    "ambient-globals-neutral-tiers",
    "packages/core/src/index.ts",
    "export const value = fetch;\n",
  ),
  // GH-350: provider policy receives zone facts through the injected port and
  // never reads Intl in the neutral tier (ADR-0013 as revised).
  ambient(
    "ambient-provider-intl",
    "ambient-globals-neutral-tiers",
    "packages/core/src/provider/probe.ts",
    'export const zone = new Intl.DateTimeFormat("en-US", { timeZone: "UTC" });\n',
  ),
  // GH-350 rule 4: a provider-shaped environment name is refused, not
  // projected. Provider policy is configuration data; the provider tier declares
  // no environment source, so a provider-shaped read is a boundary violation.
  ambient(
    "ambient-provider-environment",
    "ambient-globals-neutral-tiers",
    "packages/core/src/provider/probe.ts",
    "export const enabled = process.env.JAISHIP_PROVIDER__ENTRIES__DEFAULT__ENABLED;\n",
  ),
  ...Object.entries(GLOBALS).flatMap(([globalName, source]) =>
    NEUTRAL_TIERS.map((tier) =>
      ambient(
        `ambient-sweep-${tier}-${globalName}`,
        "ambient-globals-neutral-tiers",
        `packages/core/src/${tier}/probe.ts`,
        source,
      ),
    ),
  ),
  ambient(
    "ambient-control-cli-surface",
    "",
    "packages/cli/src/probe.ts",
    "export const a = process.env.EXAMPLE;\nexport const b = fetch;\nexport const c = Date.now();\n",
    "clean",
  ),
  ambient(
    "ambient-control-core-state",
    "",
    "packages/core/src/state/probe.ts",
    "export const a = process.env.EXAMPLE;\nexport const b = fetch;\nexport const c = Date.now();\n",
    "clean",
  ),
];

export const ALL_RULE_CASES = RULE_CASES;
export const DEPCRUISE_VIOLATION_CASES = RULE_CASES.filter((entry) => entry.expect === "violation");
export const AMBIENT_VIOLATION_CASES = AMBIENT_CASES.filter(
  (entry) => entry.expect === "violation",
);

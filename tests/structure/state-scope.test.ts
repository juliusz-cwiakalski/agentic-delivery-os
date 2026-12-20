/**
 * TC-STATE-023 — the state tier has no configuration/branding import, and its
 * consumers are confined to the documented GH-179 surface (the CLI edge and the
 * phase command). Seeded violations prove the scan is live.
 */
import { describe, expect, test } from "bun:test";
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ts from "typescript";

import { selectHostStateRoot } from "../../packages/core/src/app/state-scope";
import { exercise, repairTerminalTail } from "../fixtures/state/consumer";
import {
  ledgerPath,
  makeIdentity,
  makeTempRoot,
  openStore,
  removeRoot,
  withinFence,
} from "../fixtures/state/harness";

const ROOT = process.cwd();
const STATE_ROOT = "packages/core/src/state";

const importSpecifiers = (source: string): string[] => {
  const file = ts.createSourceFile(
    "probe.ts",
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const specifiers: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      specifiers.push(node.moduleSpecifier.text);
    } else if (
      ts.isExportDeclaration(node) &&
      node.moduleSpecifier !== undefined &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      specifiers.push(node.moduleSpecifier.text);
    } else if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) && node.expression.text === "require"))
    ) {
      const argument = node.arguments[0];
      if (argument !== undefined && ts.isStringLiteral(argument)) {
        specifiers.push(argument.text);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return specifiers;
};

const listStateFiles = (root: string): string[] => {
  const results: string[] = [];
  const walk = (current: string): void => {
    for (const entry of readdirSync(join(root, current), { withFileTypes: true })) {
      const next = `${current}/${entry.name}`;
      if (entry.isDirectory()) walk(next);
      else if (entry.name.endsWith(".ts")) results.push(next);
    }
  };
  walk(STATE_ROOT);
  return results.sort();
};

export const stateConfigViolations = (root: string): string[] => {
  const failures: string[] = [];
  for (const file of listStateFiles(root)) {
    for (const specifier of importSpecifiers(readFileSync(join(root, file), "utf8"))) {
      if (
        specifier.startsWith("#branding") ||
        specifier.startsWith("#config") ||
        specifier.includes("/config/") ||
        specifier.startsWith("@delivery-os/core/config")
      ) {
        failures.push(`${file}: ${specifier}`);
      }
    }
  }
  return failures;
};

/**
 * The documented GH-179 consumers (C-5, D3): the CLI edge composes the store and
 * the phase command folds verified transitions. GH-616 adds the CLI envelope
 * projection in index.ts. Every other package/file stays outside the state
 * surface.
 */
export const STATE_CONSUMERS = [
  "packages/cli/src/commands/blockers.ts",
  "packages/cli/src/commands/board.ts",
  "packages/cli/src/commands/coordinator-loop.ts",
  "packages/cli/src/commands/phase.ts",
  "packages/cli/src/commands/steer.ts",
  "packages/cli/src/commands/workflow.ts",
  "packages/cli/src/daemon-compose.ts",
  "packages/cli/src/edge.ts",
  "packages/cli/src/entrypoint.ts",
  "packages/cli/src/index.ts",
  "packages/cli/src/production.ts",
  "packages/cli/src/service-main.ts",
  "packages/mcp/src/serve.ts",
] as const;

export const stateConsumerFiles = (root: string): string[] => {
  const found: string[] = [];
  const packages = ["adapters", "cli", "mcp", "opencode", "testkit"];
  for (const packageName of packages) {
    if (!existsSync(join(root, `packages/${packageName}/src`))) continue;
    const walk = (current: string): void => {
      for (const entry of readdirSync(join(root, current), { withFileTypes: true })) {
        const next = `${current}/${entry.name}`;
        if (entry.isDirectory()) walk(next);
        else if (entry.name.endsWith(".ts")) {
          if (readFileSync(join(root, next), "utf8").includes("@delivery-os/core/state")) {
            found.push(next);
          }
        }
      }
    };
    walk(`packages/${packageName}/src`);
  }
  return found.sort();
};

/**
 * The DECLARED state-command surface (GH-434 AC-F5-1: the `state repair`
 * surface). A state-family file or registration outside this set is a failure, so
 * the pin still catches a second, undeclared state command.
 */
export const STATE_COMMAND_SURFACE = {
  implementation: "state.ts",
  registryKey: "state",
  reason: "AC-F5-1: the `state repair` surface over the change-folder store",
} as const;

export const cliStateCommandViolations = (root: string): string[] => {
  const failures: string[] = [];
  const commands = readFileSync(join(root, "packages/cli/src/commands/index.ts"), "utf8");
  const registeredStateNames = [...commands.matchAll(/["']([a-z][a-z0-9-]*)["']\s*:/gu)].map(
    (match) => match[1],
  );
  const stateRegistrations = registeredStateNames.filter((name) => /state/iu.test(name ?? ""));
  for (const name of stateRegistrations) {
    if (name !== STATE_COMMAND_SURFACE.registryKey) {
      failures.push(
        `packages/cli/src/commands/index.ts: undeclared state command "${String(name)}" registered`,
      );
    }
  }
  const stateFiles = readdirSync(join(root, "packages/cli/src/commands")).filter((name) =>
    /state/iu.test(name),
  );
  // GH-489 PH-02 adds the `state service` subcommand handlers beside the
  // declared `state` surface; both are admitted, a third is still refused.
  const allowedStateFiles = new Set([STATE_COMMAND_SURFACE.implementation, "state-service.ts"]);
  for (const file of stateFiles) {
    if (!allowedStateFiles.has(file)) {
      failures.push(`packages/cli/src/commands/${file}: undeclared state command implemented`);
    }
  }
  if (!stateFiles.includes(STATE_COMMAND_SURFACE.implementation)) {
    failures.push(
      `packages/cli/src/commands/${STATE_COMMAND_SURFACE.implementation}: the declared state surface is missing`,
    );
  }
  return failures;
};

const cloneCommandRegistry = (): string => {
  const root = mkdtempSync(join(tmpdir(), "scope-seed-"));
  return root;
};

const seedStateTier = (): string => {
  const root = cloneCommandRegistry();
  mkdirSync(join(root, "packages/core/src/state"), { recursive: true });
  return root;
};

describe("TC-STATE-023 foundation scope", () => {
  test("the state CLI command is admitted as the declared surface only", () => {
    expect(cliStateCommandViolations(ROOT)).toEqual([]);
    expect(STATE_COMMAND_SURFACE.reason).toContain("AC-F5-1");
  });

  test("a planted second, undeclared state command fails by name", () => {
    const root = mkdtempSync(join(tmpdir(), "scope-state-command-"));
    try {
      mkdirSync(join(root, "packages/cli/src/commands"), { recursive: true });
      copyFileSync(
        join(ROOT, "packages/cli/src/commands/index.ts"),
        join(root, "packages/cli/src/commands/index.ts"),
      );
      copyFileSync(
        join(ROOT, "packages/cli/src/commands/state.ts"),
        join(root, "packages/cli/src/commands/state.ts"),
      );
      writeFileSync(
        join(root, "packages/cli/src/commands/state-secret.ts"),
        "export const x = 1;\n",
      );
      const failures = cliStateCommandViolations(root);
      expect(failures.join("\n")).toContain(
        "state-secret.ts: undeclared state command implemented",
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("the state tier has no configuration or branding import", () => {
    expect(stateConfigViolations(ROOT)).toEqual([]);
  });

  test("state consumers are exactly the documented GH-179 surface", () => {
    expect(stateConsumerFiles(ROOT)).toEqual([...STATE_CONSUMERS].sort());
  });

  test("a synthetic consumer exercises every public operation without config or branding", () => {
    const root = makeTempRoot("scope-consumer");
    try {
      const report = exercise(root);
      expect(report.steps).toEqual([
        "open",
        "fence-acquire",
        "append",
        "replace-document",
        "integrity",
        "fence-release",
        "read-with-key-set",
        "recover",
        "append-after-recovery",
      ]);
      expect(report.values).toEqual({ phase: { phase: "deliver" } });
      expect(report.recovered).toBe(true);
    } finally {
      removeRoot(root);
    }
  });

  test("the synthetic consumer repairs a terminal torn tail through the port", () => {
    const root = makeTempRoot("scope-repair");
    try {
      const identity = makeIdentity(root, { workspaceId: "repair" });
      const { store } = openStore(identity);
      withinFence(store, "writer", (handle) => {
        store.append(handle, {
          kind: "consumer-record",
          recordKey: "phase",
          payload: { phase: "deliver" },
        });
      });
      appendFileSync(ledgerPath(identity), '{"schemaVersion":"delivery.state.v1","kind":"partial"');
      const report = repairTerminalTail(root);
      expect(report.repaired).toBe(true);
      expect(report.values).toEqual({ phase: { phase: "deliver" } });
    } finally {
      removeRoot(root);
    }
  });

  test("a temp commands/verify.ts importing core/state fails the consumer list", () => {
    const root = cloneCommandRegistry();
    try {
      mkdirSync(join(root, "packages/cli/src/commands"), { recursive: true });
      writeFileSync(
        join(root, "packages/cli/src/commands/verify.ts"),
        'export * from "@delivery-os/core/state";\n',
      );
      const found = stateConsumerFiles(root);
      expect(found).toContain("packages/cli/src/commands/verify.ts");
      expect([...STATE_CONSUMERS]).not.toContain("packages/cli/src/commands/verify.ts");
    } finally {
      removeRoot(root);
    }
  });

  test("seeded violations prove the scope scans are live", () => {
    const cliRoot = cloneCommandRegistry();
    try {
      mkdirSync(join(cliRoot, "packages/cli/src/commands"), { recursive: true });
      writeFileSync(
        join(cliRoot, "packages/cli/src/commands/index.ts"),
        'export const commands = { "state": { handler: () => null } };\n',
      );
      writeFileSync(join(cliRoot, "packages/cli/src/commands/state.ts"), "export const x = 1;\n");
      writeFileSync(
        join(cliRoot, "packages/cli/src/commands/state-secret.ts"),
        "export const y = 1;\n",
      );
      const violations = cliStateCommandViolations(cliRoot);
      expect(violations).toEqual([
        "packages/cli/src/commands/state-secret.ts: undeclared state command implemented",
      ]);
    } finally {
      removeRoot(cliRoot);
    }

    const consumerRoot = cloneCommandRegistry();
    try {
      mkdirSync(join(consumerRoot, "packages/mcp/src"), { recursive: true });
      writeFileSync(
        join(consumerRoot, "packages/mcp/src/probe.ts"),
        'export * from "@delivery-os/core/state";\n',
      );
      expect(stateConsumerFiles(consumerRoot)).toContain("packages/mcp/src/probe.ts");
      expect([...STATE_CONSUMERS]).not.toContain("packages/mcp/src/probe.ts");
    } finally {
      removeRoot(consumerRoot);
    }

    const stateRoot = seedStateTier();
    try {
      writeFileSync(
        join(stateRoot, `${STATE_ROOT}/index.ts`),
        [
          'import { resolveConfig } from "#config/resolver";',
          'export * from "#branding/index";',
          "export { resolveConfig };",
        ].join("\n"),
      );
      expect(stateConfigViolations(stateRoot)).toEqual([
        `${STATE_ROOT}/index.ts: #config/resolver`,
        `${STATE_ROOT}/index.ts: #branding/index`,
      ]);
    } finally {
      removeRoot(stateRoot);
    }
  });
});

/**
 * GH-320 TC-BIN-034 — the prior identity's environment names are never read:
 * the one `<PREFIX>_STATE_DIR` read is the invoking identity's, and a prior-prefix
 * override cannot silently cross identities.
 */
describe("TC-BIN-034 prior-prefix overrides are never read", () => {
  const countingEnvironment = (
    record: Record<string, string | undefined>,
  ): { readonly environment: Record<string, string | undefined>; readonly reads: string[] } => {
    const reads: string[] = [];
    const environment = new Proxy(record, {
      get(target, property) {
        if (typeof property === "string") reads.push(property);
        return target[property];
      },
      has(target, property) {
        if (typeof property === "string") reads.push(property);
        return property in target;
      },
    });
    return { environment, reads };
  };

  test("only the invoking identity's override name is consulted", () => {
    const { environment, reads } = countingEnvironment({
      HOME: "/srv/operator",
      JAISHIP_STATE_DIR: "/srv/current",
      DELIVERY_OS_STATE_DIR: "/srv/prior",
    });
    const selected = selectHostStateRoot({
      environment,
      environmentPrefix: "JAISHIP_",
      stateDirectoryName: ".jaiship-state",
      priorStateDirectoryName: ".delivery-os-state",
      homeDirectory: "/srv/operator",
      defaultRootExists: { current: false, prior: true },
    });
    expect(selected.ok).toBe(true);
    if (selected.ok) expect(selected.value.root).toBe("/srv/current");
    expect(reads).toContain("JAISHIP_STATE_DIR");
    expect(reads).not.toContain("DELIVERY_OS_STATE_DIR");
  });

  test("the alias reads its own prefix and never the new identity's", () => {
    const { environment, reads } = countingEnvironment({
      HOME: "/srv/operator",
      JAISHIP_STATE_DIR: "/srv/next",
      DELIVERY_OS_STATE_DIR: "/srv/alias",
    });
    const selected = selectHostStateRoot({
      environment,
      environmentPrefix: "DELIVERY_OS_",
      stateDirectoryName: ".delivery-os-state",
      homeDirectory: "/srv/operator",
    });
    expect(selected.ok).toBe(true);
    if (selected.ok) expect(selected.value.root).toBe("/srv/alias");
    expect(reads).not.toContain("JAISHIP_STATE_DIR");
  });
});

describe("TC-ACTION-034 the action-registry prefixes are a declared sibling scope", () => {
  test("the two prefixes live under the retro family and stay disjoint from the delivered ones", async () => {
    const {
      RETRO_ACTION_CLOSURE_RECORD_KEY_PREFIX,
      RETRO_ACTION_RECORD_KEY_PREFIX,
      RETRO_LEVEL_RECORD_KEY_PREFIX,
      RETRO_RUN_RECORD_KEY_PREFIX,
      RETRO_TRIGGER_RECORD_KEY_PREFIX,
      retroActionClosureRecordKey,
      retroActionRecordKey,
    } = await import("../../packages/core/src/contracts/index");
    expect(retroActionRecordKey("action-1")).toBe("retro.actions:action-1");
    expect(retroActionClosureRecordKey("closure-1")).toBe("retro.action-closures:closure-1");
    for (const prefix of [RETRO_ACTION_RECORD_KEY_PREFIX, RETRO_ACTION_CLOSURE_RECORD_KEY_PREFIX]) {
      expect(prefix.startsWith("retro.")).toBe(true);
      expect(prefix.startsWith(RETRO_LEVEL_RECORD_KEY_PREFIX)).toBe(false);
      expect(prefix.startsWith(RETRO_RUN_RECORD_KEY_PREFIX)).toBe(false);
      expect(prefix.startsWith(RETRO_TRIGGER_RECORD_KEY_PREFIX)).toBe(false);
    }
  });
});

/**
 * TC-IDENT-001 (GH-404 F-9, DM-5, AC-F9-1) — the state-scope policy over a
 * linked worktree: the identity and state root derive from the common
 * directory's marker, so the worktree resolves the SAME project identity and
 * state location as its main checkout; the placement helper derives the lane
 * worktree placement from the clone's PHYSICAL location only, and its other
 * resolutions are untouched.
 */
import {
  type CloneScopeOutcome,
  resolveLaneWorktreePlacement,
  resolveLocalStateScopes,
  scopeProjectKey,
} from "../../packages/core/src/app/state-scope";

const scopeOutcomeOf = (
  scope:
    | Extract<CloneScopeOutcome["scope"], { readonly kind: "project" }>
    | Extract<CloneScopeOutcome["scope"], { readonly kind: "unbound" }>,
  outcome: CloneScopeOutcome["outcome"],
): CloneScopeOutcome => ({
  outcome,
  hostRootSelection: {
    root: scope.hostRoot,
    kind: "current",
    currentDefaultRoot: scope.hostRoot,
    currentDefaultRootExists: true,
    priorDefaultRootExists: false,
  },
  scope,
});

describe("TC-IDENT-001 the linked worktree resolves the shared identity and state root", () => {
  test("the managed lane worktree placement derives from host root and clone key only", () => {
    const placement = resolveLaneWorktreePlacement({
      hostRoot: "/home/u/.jaiship-state",
      cloneKey: "repo-abc123",
      ref: "GH-404",
    });
    // GH-528 DEC-01: `<hostRoot>/worktrees/<cloneKey>/<ref>`; the placement is
    // DETACHED (AC-F2-1, Decision 1): no lane branch member exists.
    expect(placement.worktreeRoot).toBe("/home/u/.jaiship-state/worktrees");
    expect(placement.worktreePath).toBe("/home/u/.jaiship-state/worktrees/repo-abc123/GH-404");
    expect(Object.hasOwn(placement, "branch")).toBe(false);
    // The explicit setting wins over the managed default and nests the same
    // clone-key and ref segments under the configured root.
    const explicit = resolveLaneWorktreePlacement({
      hostRoot: "/home/u/.jaiship-state",
      cloneKey: "repo-abc123",
      configuredWorktreeRoot: "/elsewhere",
      ref: "GH-404",
    });
    expect(explicit.worktreeRoot).toBe("/elsewhere");
    expect(explicit.worktreePath).toBe("/elsewhere/repo-abc123/GH-404");
    // Outside project scope the literal `unbound` key names the segment.
    const unbound = resolveLaneWorktreePlacement({
      hostRoot: "/home/u/.jaiship-state",
      cloneKey: "unbound",
      ref: "GH-405",
    });
    expect(unbound.worktreePath).toBe("/home/u/.jaiship-state/worktrees/unbound/GH-405");
  });

  test("the three local-state scopes resolve distinctly and the project key preserves unbound", () => {
    const project = scopeOutcomeOf(
      {
        kind: "project",
        hostRoot: "/home/u/.jaiship-state",
        cloneKey: "repo-abc123",
        projectIdentifier: "0123456789abcdef0123456789abcdef",
        checkoutRoot: "/repos/repo",
        stateLocation: "/home/u/.jaiship-state/projects/repo-abc123",
      },
      "existing",
    );
    const scopes = resolveLocalStateScopes({
      scope: project,
      changeFolder: "/repos/repo/doc/changes/2026-12/2026-12-15--GH-528--scoped",
    });
    expect(scopes).toEqual({
      workstation: "/home/u/.jaiship-state",
      repositoryShared: "/home/u/.jaiship-state/projects/repo-abc123/local",
      changeLocal: "/repos/repo/doc/changes/2026-12/2026-12-15--GH-528--scoped/.local",
    });
    expect(new Set(Object.values(scopes)).size).toBe(3);
    expect(scopeProjectKey(project)).toBe("repo-abc123");

    const unbound = scopeOutcomeOf(
      {
        kind: "unbound",
        hostRoot: "/home/u/.jaiship-state",
        stateLocation: "/home/u/.jaiship-state/unbound",
      },
      "unbound",
    );
    expect(scopeProjectKey(unbound)).toBe("unbound");
    expect(
      resolveLocalStateScopes({ scope: unbound, changeFolder: "/repos/none/folder" })
        .repositoryShared,
    ).toBe("/home/u/.jaiship-state/unbound/local");
  });
});

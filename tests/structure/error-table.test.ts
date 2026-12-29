/**
 * TC-TABLE-001..004 and TC-BOUNDARY-001 — row shape, fallback containment,
 * identity hygiene, single-source/runtime-neutral declarations, and the ambient
 * guard's coverage of the new contracts files.
 */
import { describe, expect, test } from "bun:test";
import {
  cpSync,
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
import {
  classifyDomainKind,
  classifyThrown,
  resolveAppErrorCode,
} from "../../packages/cli/src/classify";
import {
  BOARD_COLLECTOR_ERROR_PREFIX,
  BOARD_COLLECTOR_ERROR_SUFFIX,
  BOARD_COLLECTOR_IDS,
  DOMAIN_KINDS,
  ERROR_TABLE,
  ERROR_TABLE_FAMILIES,
  type ErrorTableEntry,
  FALLBACK_INTERNAL_CODE,
  FALLBACK_INVOCATION_CODE,
  PM_NOTES_LINT_CODES,
} from "../../packages/core/src/contracts/index";
import { scan, scopedFiles } from "../../scripts/checks/ambient-globals";

const ROOT = process.cwd();
const CONTRACTS_DIR = "packages/core/src/contracts";
const ALLOWLIST = JSON.parse(
  readFileSync(join(ROOT, "tests/fixtures/result/unknown-consequence-allowlist.json"), "utf8"),
) as { baseline: string[]; allowed: string[] };
const RESULT_SHAPE = JSON.parse(
  readFileSync(join(ROOT, "tests/fixtures/result/result-shape.json"), "utf8"),
) as {
  resultType: string;
  okTrue: string;
  okFalse: string;
  commandResultType: string;
};

const entries = ERROR_TABLE as readonly ErrorTableEntry[];
const REQUIRED_KEYS = [
  "code",
  "domainKind",
  "category",
  "retryable",
  "consequence",
  "remediationHint",
  "projectionClass",
] as const;
const CATEGORIES = ["user", "platform", "transient", "permanent"];
const CONSEQUENCES = ["landed", "not_landed", "unknown"];
const PROJECTION_CLASSES = ["success", "user-validation", "platform-provider"];
const CODE_PATTERN = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*){2,}$/;

const RESERVED_TWO_SEGMENT_CODES = new Set([
  "provider.outage",
  "watchdog.checkout-dirty",
  "watchdog.checkout-non-base",
  "watchdog.signals-absent",
  "blockers.invalid-type",
  "blockers.unknown-id",
  "blockers.credential-value-rejected",
  "blockers.audience-mismatch",
  // GH-235 pins the sourced-stall and dispatch economics identities exactly.
  "watchdog.liveness-stalled",
  "dispatch.restart-budget-exceeded",
  "dispatch.resume-uneconomical",
  "dispatch.state-unverified",
  "dispatch.resume-parked",
  // GH-227 pins these three commit identities exactly; they remain exact
  // declared codes, not a pattern widening.
  "commit.staging-blocked-untracked",
  "commit.commitlint-failed",
  "commit.atomic-abort",
  // GH-225 pins the merge identities exactly; they are two-segment codes.
  "merge.gates-stale",
  "merge.waiver-unauthorized",
  "merge.owner-gate-override-without-waiver",
  "merge.rebase-conflict",
  "merge.state-unverified",
  "merge.landing-unverified",
  "merge.transaction-aborted",
  // GH-349 adds the two merge sync/mergeability rows; they are kind-first
  // two-segment codes, so they join the exact allowlist with no wildcard.
  "merge.sync-required",
  "merge.mergeability-unknown",
  // GH-366 adds the three refusal-identity rows; they are kind-first
  // two-segment codes, so they join the exact allowlist with no wildcard.
  "merge.branch-unresolved",
  "merge.request-unresolved",
  "merge.work-item-unresolved",
  // GH-445 adds the landing-subject refusal identity; it is a kind-first
  // two-segment code, so it joins the exact allowlist with no wildcard.
  "merge.landing-subject-unusable",
  // GH-496 adds the two delivery-metadata refusal identities; both are
  // kind-first two-segment codes, so the exact allowlist grows by two.
  "merge.landing-metadata-divergent",
  "merge.delivery-metadata-unreadable",
  // GH-240 pins the capsule-invalid identity exactly; it is a two-segment code.
  "closeout.capsule-invalid",
  // GH-236 pins the spend read-side identity exactly; it is a two-segment code.
  "spend.telemetry-absent",
  // GH-237 pins the four two-segment queue identities exactly.
  "queue.dependency-cycle",
  "queue.lease-conflict",
  "queue.park-condition-stuck",
  "queue.entry.unobserved",
  // GH-292 pins the two new two-segment queue identities exactly.
  "queue.reason-missing",
  "queue.single-flight",
  // GH-412 pins the two admission identities and the multi-repository refusal
  // exactly; all three are kind-first two-segment codes, no wildcard.
  "queue.budget-unmet",
  "queue.sync-budget-exhausted",
  "dispatch.multi-repository-unsupported",
  // GH-426 pins the not-observed resume refusal exactly; it is a kind-first
  // two-segment code beside the delivered resume-parked, no wildcard.
  "dispatch.resume-not-started",
  // GH-238 pins the eight resident-daemon identities exactly.
  "daemon.already-running",
  "daemon.takeover-refused",
  "daemon.heartbeat-stale",
  "daemon.state-recovery-failed",
  "daemon.protocol.unsupported",
  "daemon.socket-unreachable",
  "daemon.subscriber-degraded",
  "daemon.supervisor-unsupported",
  // GH-241 pins the two two-segment coordinator identities exactly; the other
  // four coordinator identities are three-segment.
  "coordinator.already-running",
  "coordinator.restart-budget-exhausted",
  // GH-346 pins the one kind-first two-segment install identity exactly; the
  // other ten install rows are three-segment.
  "install.dev-build",
  // GH-300 pins the narrowed-scope identity exactly; it is a two-segment code.
  "verify.narrowed-scope",
  // GH-288 pins the three projects host-overview identities exactly; the
  // kind-first codes are two-segment, so they join the exact allowlist.
  "projects.identity-unreadable",
  "projects.registry-corrupt",
  "projects.state-unavailable",
  // GH-309 pins the three group-surface identities exactly; they are
  // kind-first two-segment codes, so they join the exact allowlist.
  "projects.config-invalid",
  "projects.unknown-group",
  "projects.scope-unavailable",
  // GH-309 moves the three flat-record-set identities to the flat surface's
  // own kind; they are kind-first two-segment codes.
  "repos.identity-unreadable",
  "repos.registry-corrupt",
  "repos.state-unavailable",
  // GH-290 pins the three events-surface identities exactly; they are
  // kind-first two-segment codes.
  "events.topic-unknown",
  "events.verb-unknown",
  "events.taxonomy-unavailable",
  // GH-296 pins the ceremony note identity exactly; it is kind-first and
  // two-segment, while the declaration identity keeps three segments.
  "ceremony.note-invalid",
  // GH-297 pins the two board identities exactly (DEC-20, C-16); the board
  // family stays closed to these two members.
  "board.repository-unknown",
  "board.state-unavailable",
  // GH-287 pins the three additive action-registry identities exactly; they are
  // kind-first two-segment codes under the delivered retro domain kind.
  "retro.action-incomplete",
  "retro.closure-incomplete",
  "retro.wip-limit-exceeded",
  // GH-298 pins the three steer identities exactly (DEC-8, C-16); the steer
  // family stays closed to these three members with no pattern widening.
  "steer.unknown-id",
  "steer.credential-value-rejected",
  "steer.queue-unavailable",
  // GH-295 pins the two supervise identities exactly (DEC-6, DEC-8); the
  // supervise family stays closed to these two members with no widening.
  "supervise.duplicate-supervision",
  "supervise.evidence-absent",
  // GH-299 pins the one metrics read-side identity exactly (DEC-8, DM-7); the
  // metrics family stays closed to this single member with no pattern widening.
  "metrics.baseline-unreadable",
]);

const isValidCode = (code: string): boolean =>
  code === FALLBACK_INVOCATION_CODE ||
  code === FALLBACK_INTERNAL_CODE ||
  RESERVED_TWO_SEGMENT_CODES.has(code) ||
  CODE_PATTERN.test(code);

const contractsFiles = (): string[] =>
  readdirSync(join(ROOT, CONTRACTS_DIR))
    .filter((entry) => entry.endsWith(".ts"))
    .map((entry) => `${CONTRACTS_DIR}/${entry}`)
    .sort();

const parse = (root: string, relative: string): ts.SourceFile =>
  ts.createSourceFile(
    relative,
    readFileSync(join(root, relative), "utf8"),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );

const listTypeScriptFiles = (root: string, relativeDir: string): string[] => {
  const results: string[] = [];
  const walk = (relative: string): void => {
    for (const entry of readdirSync(join(root, relative), { withFileTypes: true })) {
      const next = `${relative}/${entry.name}`;
      if (entry.isDirectory()) {
        if (entry.name === "dist" || entry.name === "node_modules") continue;
        walk(next);
      } else if (entry.name.endsWith(".ts")) results.push(next);
    }
  };
  walk(relativeDir);
  return results.sort();
};

const ALLOWED_DECLARATIONS = new Set<number>([
  ts.SyntaxKind.TypeAliasDeclaration,
  ts.SyntaxKind.InterfaceDeclaration,
  ts.SyntaxKind.ImportDeclaration,
  ts.SyntaxKind.ExportDeclaration,
  ts.SyntaxKind.VariableStatement,
  ts.SyntaxKind.EndOfFileToken,
]);

const declarationViolations = (root: string, relative: string): string[] => {
  const violations: string[] = [];
  const source = parse(root, relative);
  for (const statement of source.statements) {
    if (!ALLOWED_DECLARATIONS.has(statement.kind)) {
      violations.push(`${relative}: executable statement ${ts.SyntaxKind[statement.kind]}`);
    }
  }
  return violations;
};

const runtimeImportViolations = (root: string, relative: string): string[] => {
  const violations: string[] = [];
  const source = parse(root, relative);
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement)) continue;
    if (!ts.isStringLiteral(statement.moduleSpecifier)) continue;
    const specifier = statement.moduleSpecifier.text;
    if (specifier.startsWith("node:") || specifier.startsWith("bun:")) {
      violations.push(`${relative}: runtime import ${specifier}`);
    }
  }
  return violations;
};

const makeTempContractsFile = (content: string): string => {
  const root = mkdtempSync(join(tmpdir(), "contracts-probe-"));
  const path = join(root, CONTRACTS_DIR, "probe.ts");
  mkdirSync(join(root, CONTRACTS_DIR), { recursive: true });
  writeFileSync(path, content);
  return root;
};

describe("TC-TABLE-001 full row shape", () => {
  test("every entry declares every required column with valid enums", () => {
    expect(entries.length).toBeGreaterThan(0);
    for (const entry of entries) {
      for (const key of REQUIRED_KEYS) {
        expect(Object.hasOwn(entry, key), `${entry.code} missing ${key}`).toBe(true);
      }
      expect(typeof entry.code).toBe("string");
      expect(typeof entry.domainKind).toBe("string");
      expect(CATEGORIES).toContain(entry.category);
      expect(typeof entry.retryable).toBe("boolean");
      expect(CONSEQUENCES).toContain(entry.consequence);
      expect(typeof entry.remediationHint).toBe("string");
      expect(entry.remediationHint.length).toBeGreaterThan(0);
      expect(PROJECTION_CLASSES).toContain(entry.projectionClass);
      if (entry.summary !== undefined) {
        expect(typeof entry.summary).toBe("string");
        expect(entry.summary.length).toBeGreaterThan(0);
      }
    }
  });

  test("the four bound seed entries exist and no hint carries a planted marker", () => {
    const codes = entries.map((entry) => entry.code);
    expect(codes).toContain(FALLBACK_INVOCATION_CODE);
    expect(codes).toContain(FALLBACK_INTERNAL_CODE);
    expect(codes).toContain("provider.quota.exceeded");
    expect(codes).toContain("input.value.rejected");
    for (const entry of entries) {
      expect(entry.remediationHint).not.toContain("planted-fake-");
      expect(entry.summary ?? "").not.toContain("planted-fake-");
    }
  });

  test("every entry states consequence explicitly", () => {
    for (const entry of entries) {
      expect(Object.hasOwn(entry, "consequence")).toBe(true);
      expect(CONSEQUENCES).toContain(entry.consequence);
    }
  });
});

describe("TC-TABLE-002 fallback containment", () => {
  test("exactly two containment entries, no third fallback member", () => {
    const fallback = entries.filter((entry) => entry.code.startsWith("fallback."));
    expect(fallback.map((entry) => entry.code).sort()).toEqual(
      [FALLBACK_INTERNAL_CODE, FALLBACK_INVOCATION_CODE].sort(),
    );
  });

  test("DEC-13 fields are fixed", () => {
    const invocation = entries.find((entry) => entry.code === FALLBACK_INVOCATION_CODE);
    const internal = entries.find((entry) => entry.code === FALLBACK_INTERNAL_CODE);
    expect(invocation).toMatchObject({
      category: "user",
      retryable: false,
      consequence: "unknown",
      projectionClass: "user-validation",
    });
    expect(internal).toMatchObject({
      category: "platform",
      retryable: false,
      consequence: "unknown",
      projectionClass: "platform-provider",
    });
    expect(invocation?.remediationHint.length ?? 0).toBeGreaterThan(0);
    expect(internal?.remediationHint.length ?? 0).toBeGreaterThan(0);
  });

  test("unknown consequence is allowlisted outside the baseline", () => {
    const unknown = entries
      .filter((entry) => entry.consequence === "unknown")
      .map((entry) => entry.code);
    const baseline = new Set(ALLOWLIST.baseline);
    const allowed = new Set(ALLOWLIST.allowed);
    for (const code of unknown) {
      if (baseline.has(code)) continue;
      expect(allowed.has(code), `${code} must be allowlisted or justified`).toBe(true);
    }
    expect([...baseline].sort()).toEqual([FALLBACK_INTERNAL_CODE, FALLBACK_INVOCATION_CODE].sort());
  });

  test("both fallback codes resolve through the ordinary path", () => {
    for (const code of [FALLBACK_INVOCATION_CODE, FALLBACK_INTERNAL_CODE]) {
      const resolution = resolveAppErrorCode(code);
      expect(resolution.ok).toBe(true);
      if (resolution.ok) expect(resolution.entry.code).toBe(code);
    }
  });
});

describe("TC-TABLE-003 code identity", () => {
  test("all config discriminants are declared once with a matching namespace", () => {
    const config = entries.filter((entry) => entry.domainKind === "config");
    expect(config).toHaveLength(10);
    const declared = [
      ...readFileSync(join(ROOT, CONTRACTS_DIR, "config.ts"), "utf8").matchAll(
        /\| "(config\.[a-z]+\.[a-z]+)"|= "(config\.[a-z]+\.[a-z]+)"/g,
      ),
      // The credential port carries the `config`-kind identity it surfaces.
      ...readFileSync(join(ROOT, CONTRACTS_DIR, "credentials.ts"), "utf8").matchAll(
        /= "(config\.[a-z]+\.[a-z]+)"/g,
      ),
    ].map((match) => match[1] ?? match[2]);
    expect(declared.sort()).toEqual(config.map((entry) => entry.code).sort());
    for (const entry of config) {
      expect(entry.code.startsWith("config.")).toBe(true);
      expect(entry.category).toBe("user");
      expect(entry.retryable).toBe(false);
      expect(entry.consequence).toBe("not_landed");
      expect(entry.projectionClass).toBe("user-validation");
    }
  });
  test("codes are well-formed and unique", () => {
    const codes = entries.map((entry) => entry.code);
    for (const code of codes) expect(isValidCode(code), code).toBe(true);
    expect(new Set(codes).size).toBe(codes.length);
  });

  test("resolution is total and functional", () => {
    for (const entry of entries) {
      const resolution = resolveAppErrorCode(entry.code);
      expect(resolution.ok).toBe(true);
      if (resolution.ok) expect(resolution.entry).toEqual(entry);
    }
  });

  test("negative identity forms are rejected", () => {
    for (const code of [
      "404",
      "provider.quota",
      "Provider.Quota.Exceeded",
      "1provider.quota.exceeded",
      "https://example.invalid/error",
      "HTTP_404",
      "fallback.legacy",
    ]) {
      expect(isValidCode(code), code).toBe(false);
    }
  });

  test("an unknown code is reported as unresolvable, not contained", () => {
    const resolution = resolveAppErrorCode("input.unknown.value");
    expect(resolution.ok).toBe(false);
    if (!resolution.ok) expect(resolution.reason).toBe("unresolvable");
  });
});

describe("TC-TABLE-004 single declaration and runtime neutrality", () => {
  test("the table is declared once and never in the CLI", () => {
    const cliFiles = listTypeScriptFiles(ROOT, "packages/cli/src");
    for (const file of cliFiles) {
      const text = readFileSync(join(ROOT, file), "utf8");
      expect(text.includes("ERROR_TABLE ="), `${file} must not declare the table`).toBe(false);
    }
    const declarations = contractsFiles().filter((file) =>
      readFileSync(join(ROOT, file), "utf8").includes("export const ERROR_TABLE"),
    );
    expect(declarations).toEqual([`${CONTRACTS_DIR}/error-table.ts`]);
  });

  test("fixtures reference codes but do not declare entry-shaped rows", () => {
    const walk = (relative: string): string[] => {
      const results: string[] = [];
      for (const entry of readdirSync(join(ROOT, relative), { withFileTypes: true })) {
        const next = `${relative}/${entry.name}`;
        if (entry.isDirectory()) results.push(...walk(next));
        else if (entry.name.endsWith(".json")) results.push(next);
      }
      return results;
    };
    const isEntryShaped = (value: unknown): boolean =>
      typeof value === "object" &&
      value !== null &&
      !Array.isArray(value) &&
      REQUIRED_KEYS.every((key) => Object.hasOwn(value, key));
    for (const file of walk("tests/fixtures")) {
      const parsed = JSON.parse(readFileSync(join(ROOT, file), "utf8")) as unknown;
      const visit = (value: unknown): boolean => {
        if (isEntryShaped(value)) return true;
        if (Array.isArray(value)) return value.some(visit);
        if (typeof value === "object" && value !== null) {
          return Object.values(value).some(visit);
        }
        return false;
      };
      expect(visit(parsed), `${file} must not declare an entry-shaped row`).toBe(false);
    }
  });

  test("contracts declarations are types and also data only", () => {
    for (const file of contractsFiles()) {
      expect(declarationViolations(ROOT, file), file).toEqual([]);
      expect(runtimeImportViolations(ROOT, file), file).toEqual([]);
    }
  });

  test("Result is unchanged and CommandResult is a separate declaration", () => {
    const source = readFileSync(join(ROOT, CONTRACTS_DIR, "index.ts"), "utf8");
    expect(source).toContain(RESULT_SHAPE.resultType);
    expect(source).toContain(RESULT_SHAPE.okTrue);
    expect(source).toContain(RESULT_SHAPE.okFalse);
    const resultDeclarations = contractsFiles().filter((file) =>
      readFileSync(join(ROOT, file), "utf8").includes(RESULT_SHAPE.resultType),
    );
    expect(resultDeclarations).toEqual([`${CONTRACTS_DIR}/index.ts`]);
    const commandDeclarations = contractsFiles().filter((file) =>
      readFileSync(join(ROOT, file), "utf8").includes(RESULT_SHAPE.commandResultType),
    );
    expect(commandDeclarations).toEqual([`${CONTRACTS_DIR}/result.ts`]);
  });
});

describe("TC-BOUNDARY-001 contracts ambient coverage", () => {
  test("new contracts files are inside the ambient scan scope", () => {
    const scoped = scopedFiles(ROOT);
    expect(scoped).toContain(`${CONTRACTS_DIR}/result.ts`);
    expect(scoped).toContain(`${CONTRACTS_DIR}/error-table.ts`);
    expect(scoped).toContain(`${CONTRACTS_DIR}/pm-notes.ts`);
    expect(scoped).toContain(`${CONTRACTS_DIR}/registry.ts`);
    expect(scan(ROOT)).toEqual([]);
  });

  test("temp-copy ambient probes fail naming file, line, and kind", () => {
    const probes: Array<[string, string]> = [
      ["export const value = Date.now();\n", "Date.now"],
      ["export const value = Math.random();\n", "Math.random"],
      ["export const value = process.env.EXAMPLE;\n", "process.env"],
    ];
    for (const [source, detail] of probes) {
      const root = makeTempContractsFile(source);
      try {
        const violations = scan(root);
        expect(violations.length, source).toBeGreaterThan(0);
        expect(violations[0]?.file).toBe(`${CONTRACTS_DIR}/probe.ts`);
        expect(violations[0]?.line).toBe(1);
        expect(violations[0]?.detail).toContain(detail);
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    }
  });

  test("temp-copy runtime imports fail naming the file and specifier", () => {
    const root = makeTempContractsFile('import { readFileSync } from "node:fs";\n');
    try {
      const violations = runtimeImportViolations(root, `${CONTRACTS_DIR}/probe.ts`);
      expect(violations.some((message) => message.includes("node:fs"))).toBe(true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("TC-STATE-018 state rows join the declared kind set", () => {
  test("state is a declared multi-row domain kind and never singleton-classified", () => {
    expect(DOMAIN_KINDS).toContain("state");
    const state = entries.filter((entry) => entry.domainKind === "state");
    expect(state).toHaveLength(12);
    for (const entry of state) {
      expect(entry.code.startsWith("state.")).toBe(true);
      expect(entry.consequence).toBe("not_landed");
      expect(entry.remediationHint.length).toBeGreaterThan(0);
      expect(entry.summary ?? "").not.toContain("planted-");
    }
  });

  test("the documented and machine state rows agree row for row", () => {
    const doc = readFileSync(join(ROOT, "doc/spec/features/feature-result-contract.md"), "utf8");
    for (const entry of entries.filter((candidate) => candidate.domainKind === "state")) {
      const row = `| ${entry.code} | state | ${entry.category} | ${entry.retryable} | ${entry.consequence} | ${entry.remediationHint} | ${entry.projectionClass} | ${entry.summary ?? ""} |`;
      expect(doc, entry.code).toContain(row);
    }
  });
});

const LINT_ROWS = [
  [
    "lint.notes.malformed",
    "Correct the document so it conforms to the pm-notes schema (syntax, structure, and value types) and retry.",
    "The pm-notes document is malformed.",
  ],
  [
    "lint.keys.missing",
    "Add the named required key(s) with a conforming value and retry.",
    "A required pm-notes key is missing.",
  ],
  [
    "lint.variant.unknown",
    "Set `variant` to `full` or `lite` and retry.",
    "The pm-notes variant is unknown.",
  ],
  [
    "lint.phases.incomplete",
    "Add the named missing required phase(s) of the declared variant or correct the declared variant.",
    "A required phase of the declared variant is missing.",
  ],
  [
    "lint.target.missing",
    "pm-notes target only: initialize pm-notes for the named change ref or correct the reference (an absent registry target is a verified-empty pass, C-3).",
    "The pm-notes target is missing.",
  ],
] as const;

describe("TC-SYNC-007 lint rows are exact and additive", () => {
  test("lint is a declared multi-row kind with the five conformance rows, the unreadable row, and the divergence row", () => {
    expect(DOMAIN_KINDS).toContain("lint");
    const lint = entries.filter((entry) => entry.domainKind === "lint");
    expect(lint).toHaveLength(7);
    expect(lint.map((entry) => entry.code)).toEqual([
      ...LINT_ROWS.map(([code]) => code),
      "lint.document.unreadable",
      "lint.phases.divergent",
    ]);
    for (const [code, hint, summary] of LINT_ROWS) {
      expect(classifyDomainKind("lint", code)).toMatchObject({
        code,
        domainKind: "lint",
        category: "user",
        retryable: false,
        consequence: "not_landed",
        projectionClass: "user-validation",
        remediationHint: hint,
        summary,
      });
    }
    expect(classifyDomainKind("lint", "lint.document.unreadable")).toMatchObject({
      category: "platform",
      retryable: false,
      consequence: "not_landed",
      projectionClass: "platform-provider",
      summary: "A lint target document could not be read or decoded.",
    });
  });

  test("lint codes round-trip exactly through returned and thrown classification", () => {
    for (const [code] of LINT_ROWS) {
      const row = classifyDomainKind("lint", code);
      expect(resolveAppErrorCode(code)).toEqual({ ok: true, entry: row });
      expect(classifyThrown({ kind: "lint", code })).toEqual(row);
      expect(classifyThrown({ kind: "lint", code, summary: "UNTRUSTED-CANARY" })).toEqual(row);
    }
  });

  test("the documented and machine lint rows agree row for row, exactly once", () => {
    const doc = readFileSync(join(ROOT, "doc/spec/features/feature-result-contract.md"), "utf8");
    for (const [code, hint, summary] of LINT_ROWS) {
      const row = `| ${code} | lint | user | false | not_landed | ${hint} | user-validation | ${summary} |`;
      expect(doc.split(row).length - 1, code).toBe(1);
    }
    const unreadable = classifyDomainKind("lint", "lint.document.unreadable");
    const unreadableRow = `| ${unreadable.code} | lint | ${unreadable.category} | ${unreadable.retryable} | ${unreadable.consequence} | ${unreadable.remediationHint} | ${unreadable.projectionClass} | ${unreadable.summary ?? ""} |`;
    expect(doc.split(unreadableRow).length - 1).toBe(1);
  });

  test("existing provider, input, config and state rows are unchanged", () => {
    expect(classifyDomainKind("provider", "provider.quota.exceeded").code).toBe(
      "provider.quota.exceeded",
    );
    expect(() => classifyDomainKind("provider")).toThrow();
    expect(classifyDomainKind("input").code).toBe("input.value.rejected");
    expect(entries.filter((entry) => entry.domainKind === "config")).toHaveLength(10);
    expect(entries.filter((entry) => entry.domainKind === "state")).toHaveLength(12);
    expect(() => classifyDomainKind("config")).toThrow();
    expect(() => classifyDomainKind("state")).toThrow();
  });
});

const PROVIDER_ROWS = [
  [
    "provider.quota.exceeded",
    "transient",
    true,
    "not_landed",
    "Wait for the quota window to reset, then retry the operation.",
    "platform-provider",
    "The provider quota was exceeded.",
  ],
  [
    "provider.outage",
    "transient",
    true,
    "not_landed",
    "Retry after the provider becomes reachable; consult the announcement and park for the resume time.",
    "platform-provider",
    "The provider is unreachable.",
  ],
  [
    "provider.auth.rejected",
    "user",
    false,
    "not_landed",
    "Correct or replace the declared credential and retry.",
    "user-validation",
    "The provider rejected the credential.",
  ],
  [
    "provider.chain.empty",
    "user",
    false,
    "not_landed",
    "Declare a non-empty provider chain (or select one) and retry.",
    "user-validation",
    "No provider chain is declared.",
  ],
  [
    "provider.chain.invalid",
    "user",
    false,
    "not_landed",
    "Correct the named chain entries, ordering, or references and retry.",
    "user-validation",
    "The provider chain is invalid.",
  ],
  [
    "provider.profile.absent",
    "user",
    false,
    "not_landed",
    "Declare provider profiles and a preference chain in configuration, then retry; no model is invented when nothing is declared.",
    "user-validation",
    "No provider profile or preference chain is declared.",
  ],
  [
    "provider.profile.invalid",
    "user",
    false,
    "not_landed",
    "Correct the named profile, tier, seat, chain entry, or pacing value and retry; the profile configuration is validated fail-closed.",
    "user-validation",
    "The provider profile configuration is invalid.",
  ],
  [
    "provider.profile.capability-denied",
    "user",
    false,
    "not_landed",
    "Assign a seat whose declared capability matches the task (for example vision-capable) and retry; the gate reads declared descriptors only.",
    "user-validation",
    "A profile seat was refused by the hard capability gate.",
  ],
  [
    "provider.profile.unavailable",
    "transient",
    true,
    "not_landed",
    "Wait for a named provider condition to clear or declare another eligible profile, then retry; the decision is parked with reasons.",
    "platform-provider",
    "No provider profile is eligible under the current conditions.",
  ],
  [
    "provider.env-record.unauthorized",
    "user",
    false,
    "not_landed",
    "Use a model-environment name that matches the configured allowlist and retry; the record was rejected as a whole.",
    "user-validation",
    "The env record names a variable outside the allowlist.",
  ],
  [
    "provider.env-record.duplicate",
    "user",
    false,
    "not_landed",
    "Remove the duplicated env-record name and retry; the record was rejected as a whole.",
    "user-validation",
    "The env record declares a name more than once.",
  ],
  [
    "provider.env-record.malformed",
    "user",
    false,
    "not_landed",
    "Correct the env-record header, line grammar, name shape, or final line feed and retry; the record was rejected as a whole.",
    "user-validation",
    "The env record does not conform to the data-v1 grammar.",
  ],
  [
    "provider.env-record.oversized",
    "user",
    false,
    "not_landed",
    "Reduce the env-record file, line, or record count below the configured limits and retry.",
    "user-validation",
    "The env record exceeds a configured size limit.",
  ],
  [
    "provider.peak.zone-unknown",
    "user",
    false,
    "not_landed",
    "Correct the zone name, or run where zone data is available; a UTC declaration needs no zone data.",
    "user-validation",
    "The declared peak-window zone cannot be resolved at runtime.",
  ],
  [
    "provider.budget.exceeded",
    "user",
    false,
    "not_landed",
    "Raise or clear the ceiling, or start a new ticket; the ceiling cannot reopen.",
    "user-validation",
    "A ticket-scope budget ceiling was crossed with no honest resume instant.",
  ],
  [
    "provider.migrate.refused",
    "user",
    false,
    "not_landed",
    "Read the named reason, file, and line; hand-author the policy, or correct the source and re-run.",
    "user-validation",
    "The legacy provider migration refused the whole run.",
  ],
] as const;

describe("TC-PROV-045 provider rows are exact and synced", () => {
  test("the sixteen provider rows carry their declared fields", () => {
    const provider = entries.filter((entry) => entry.domainKind === "provider");
    expect(provider.map((entry) => entry.code)).toEqual(PROVIDER_ROWS.map(([code]) => code));
    for (const [
      code,
      category,
      retryable,
      consequence,
      hint,
      projectionClass,
      summary,
    ] of PROVIDER_ROWS) {
      expect(classifyDomainKind("provider", code)).toMatchObject({
        code,
        domainKind: "provider",
        category,
        retryable,
        consequence,
        remediationHint: hint,
        projectionClass,
        summary,
      });
    }
  });

  test("the documented provider rows agree exactly once", () => {
    const doc = readFileSync(join(ROOT, "doc/spec/features/feature-result-contract.md"), "utf8");
    for (const [code, , , , hint, projectionClass, summary] of PROVIDER_ROWS) {
      const row = `| ${code} | provider | ${PROVIDER_ROWS.find(([candidate]) => candidate === code)?.[1]} | ${String(PROVIDER_ROWS.find(([candidate]) => candidate === code)?.[2])} | not_landed | ${hint} | ${projectionClass} | ${summary} |`;
      expect(doc.split(row).length - 1, code).toBe(1);
    }
  });
});

const VERIFY_HINT =
  "Complete the named required phases of the declared variant through the phase command, or correct the declaration, then re-run verify.";
const VERIFY_SUMMARY = "The declared variant's required phases are not all completed.";

describe("TC-VERIFY-019 verify kind and row", () => {
  test("verify is a declared single-row kind with the exact C-8 fields", () => {
    expect(DOMAIN_KINDS).toContain("verify");
    const verify = entries.filter((entry) => entry.domainKind === "verify");
    expect(verify).toHaveLength(7);
    expect(verify[0]).toMatchObject({
      code: "verify.ledger.incomplete",
      domainKind: "verify",
      category: "user",
      retryable: false,
      consequence: "not_landed",
      projectionClass: "user-validation",
      remediationHint: VERIFY_HINT,
      summary: VERIFY_SUMMARY,
    });
    expect(verify[1]).toMatchObject({
      code: "verify.gates.failed",
      domainKind: "verify",
      category: "user",
      retryable: false,
      consequence: "not_landed",
      projectionClass: "user-validation",
      remediationHint:
        "Resolve the named failing gate evidence (lifecycle, CI, push parity, owner gate, or squash preflight) and re-run the gates.",
      summary: "One or more merge gates did not pass.",
    });
    expect(verify[2]).toMatchObject({
      code: "verify.gates.unavailable",
      domainKind: "verify",
      category: "platform",
      retryable: false,
      consequence: "not_landed",
      projectionClass: "platform-provider",
      remediationHint:
        "Restore access to the named gate-evidence source and re-run the gates; the gates were not fully evaluated.",
      summary: "Merge-gate evidence could not be read.",
    });
  });

  test("both gate identities classify exactly and the ledger row is unchanged", () => {
    expect(resolveAppErrorCode("verify.gates.failed").ok).toBe(true);
    expect(resolveAppErrorCode("verify.gates.unavailable").ok).toBe(true);
    expect(() => classifyDomainKind("verify", "verify.gates.unknown")).toThrow();
    const ledger = entries.find((entry) => entry.code === "verify.ledger.incomplete");
    expect(ledger?.projectionClass).toBe("user-validation");
    expect(ledger?.remediationHint).toBe(VERIFY_HINT);
  });

  test("the verify row round-trips through returned, thrown, and exact-code selection", () => {
    const row = classifyDomainKind("verify", "verify.ledger.incomplete");
    expect(row.code).toBe("verify.ledger.incomplete");
    expect(resolveAppErrorCode("verify.ledger.incomplete")).toEqual({ ok: true, entry: row });
    expect(classifyThrown({ kind: "verify", code: "verify.ledger.incomplete" })).toEqual(row);
    expect(
      classifyThrown({ kind: "verify", code: "verify.ledger.incomplete", summary: "x" }),
    ).toEqual(row);
    expect(() => classifyDomainKind("verify", "lint.notes.malformed")).toThrow();
  });

  test("the documented row appears exactly once and matches column-for-column", () => {
    const doc = readFileSync(join(ROOT, "doc/spec/features/feature-result-contract.md"), "utf8");
    const row = `| verify.ledger.incomplete | verify | user | false | not_landed | ${VERIFY_HINT} | user-validation | ${VERIFY_SUMMARY} |`;
    expect(doc.split(row).length - 1).toBe(1);
    const declaredKinds =
      "`provider`, `input`, `config`, `state`, `lint`, `verify`, `db`, `closeout`, `plan`, `watchdog`, `commit`, `status`, `blockers`, `doctor`, `merge`, `harness`, `retro`, `spend`, `ceremony`, `dispatch`, `queue`, and `daemon`";
    expect(doc).toContain(declaredKinds);
    expect(doc).toContain("`verify.ledger.incomplete`");
    expect(doc).toContain("`db.opencode.unavailable`");
  });

  test("existing kinds keep their rows and the provider, verify, and db additions are present", () => {
    expect(entries.filter((entry) => entry.domainKind === "provider")).toHaveLength(16);
    expect(entries.filter((entry) => entry.domainKind === "input")).toHaveLength(1);
    expect(entries.filter((entry) => entry.domainKind === "config")).toHaveLength(10);
    expect(entries.filter((entry) => entry.domainKind === "state")).toHaveLength(12);
    expect(entries.filter((entry) => entry.domainKind === "lint")).toHaveLength(7);
    expect(entries.filter((entry) => entry.domainKind === "db")).toHaveLength(4);
    expect(entries.filter((entry) => entry.domainKind === "watchdog")).toHaveLength(4);
    expect(entries.filter((entry) => entry.domainKind === "doctor")).toHaveLength(1);
    expect(entries.filter((entry) => entry.domainKind === "merge")).toHaveLength(15);
    expect(entries.filter((entry) => entry.domainKind === "blockers")).toHaveLength(4);
    expect(entries.filter((entry) => entry.domainKind === "spend")).toHaveLength(1);
    expect(entries.filter((entry) => entry.domainKind === "daemon")).toHaveLength(8);
    expect(entries.filter((entry) => entry.domainKind === "coordinator")).toHaveLength(6);
    expect(entries.filter((entry) => entry.domainKind === "dispatch")).toHaveLength(7);
    expect(entries).toHaveLength(231);
  });
});

const DB_ROWS = [
  [
    "db.opencode.unavailable",
    "platform",
    false,
    "not_landed",
    "Install or repair the opencode CLI so opencode db path resolves.",
    "platform-provider",
    "The opencode session database is unavailable.",
  ],
  [
    "db.query.failed",
    "platform",
    true,
    "not_landed",
    "Retry the failed query and verify the session store is readable.",
    "platform-provider",
    "A session database query failed.",
  ],
  [
    "db.delete.failed",
    "transient",
    true,
    "not_landed",
    "Retry the prune; failed rows remain and are selected again.",
    "platform-provider",
    "A session delete did not land.",
  ],
  [
    "db.reboot.live",
    "transient",
    true,
    "not_landed",
    "Wait until the live window is empty or stop the opencode host, then retry.",
    "platform-provider",
    "A live session is using the database.",
  ],
] as const;

describe("TC-DB-003 four db identities round-trip and contain", () => {
  test("db is a declared multi-row kind with exactly the four pinned rows", () => {
    expect(DOMAIN_KINDS).toContain("db");
    const db = entries.filter((entry) => entry.domainKind === "db");
    expect(db.map((entry) => entry.code)).toEqual(DB_ROWS.map(([code]) => code));
    for (const [
      code,
      category,
      retryable,
      consequence,
      hint,
      projectionClass,
      summary,
    ] of DB_ROWS) {
      expect(classifyDomainKind("db", code)).toMatchObject({
        code,
        domainKind: "db",
        category,
        retryable,
        consequence,
        projectionClass,
        remediationHint: hint,
        summary,
      });
      expect(resolveAppErrorCode(code)).toEqual({
        ok: true,
        entry: classifyDomainKind("db", code),
      });
      expect(classifyThrown({ kind: "db", code })).toEqual(classifyDomainKind("db", code));
      expect(classifyThrown({ kind: "db", code, summary: "UNTRUSTED-CANARY" })).toEqual(
        classifyDomainKind("db", code),
      );
    }
    expect(entries).toHaveLength(231);
    expect(db).toHaveLength(4);
  });

  test("kind-only db is ambiguous and contains; it never selects the first row", () => {
    expect(() => classifyDomainKind("db")).toThrow();
    expect(classifyThrown({ kind: "db" }).code).toBe(FALLBACK_INTERNAL_CODE);
    const firstRowClassifier = (kind: string) =>
      (ERROR_TABLE as readonly ErrorTableEntry[]).find((entry) => entry.domainKind === kind);
    expect(firstRowClassifier("db")?.code).toBe("db.opencode.unavailable");
  });

  test("wrong, unknown, missing, mismatched and non-string db codes contain", () => {
    for (const failure of [
      { kind: "db", code: "db.other.unknown" },
      { kind: "db", code: "state.store.torn" },
      { kind: "db" },
      { kind: "db", code: 42 },
      { kind: "db", code: null },
      { kind: "state", code: "db.query.failed" },
    ]) {
      expect(classifyThrown(failure).code).toBe(FALLBACK_INTERNAL_CODE);
    }
    expect(() => classifyDomainKind("db", "input.value.rejected")).toThrow();
  });

  test("the documented db rows agree exactly once and match every column", () => {
    const doc = readFileSync(join(ROOT, "doc/spec/features/feature-result-contract.md"), "utf8");
    for (const [
      code,
      category,
      retryable,
      consequence,
      hint,
      projectionClass,
      summary,
    ] of DB_ROWS) {
      const row = `| ${code} | db | ${category} | ${String(retryable)} | ${consequence} | ${hint} | ${projectionClass} | ${summary} |`;
      expect(doc.split(row).length - 1, code).toBe(1);
    }
  });
});

const CLOSEOUT_ROWS = [
  [
    "closeout.target.unobserved",
    "user",
    false,
    "not_landed",
    "Verify the work item ref; a provider not-found means the item does not exist. A payload/parse failure is `provider.payload.invalid`, and access or credential failures keep their own identities.",
    "user-validation",
    "The closeout target work item was not observed (provider not-found).",
  ],
  [
    "closeout.target.ambiguous",
    "user",
    false,
    "not_landed",
    "Disambiguate the delivery request or local branch for the work item, then retry.",
    "user-validation",
    "More than one closeout target matched.",
  ],
  [
    "closeout.write.failed",
    "transient",
    true,
    "unknown",
    "Inspect the failed operation evidence and retry; completed operations are persisted and idempotent.",
    "platform-provider",
    "A closeout provider write did not land.",
  ],
  [
    "closeout.branch.unsafe",
    "user",
    false,
    "not_landed",
    "Resolve the named checkout, worktree, protected-ref, or merged-head condition, then retry.",
    "user-validation",
    "Branch cleanup or checkout restore was refused for safety.",
  ],
  [
    "closeout.capsule-invalid",
    "user",
    false,
    "not_landed",
    "Repair the capsule damage named in the evidence (torn tail, duplicate key, sequence gap, post-close line, or candidate schema failure) and retry; closeout never repairs or truncates the capsule.",
    "user-validation",
    "The change capsule is damaged and no promotion write landed.",
  ],
] as const;

describe("TC-CLOSE-003 five closeout identities round-trip and contain", () => {
  test("closeout is a declared multi-row kind with exactly the five pinned rows", () => {
    expect(DOMAIN_KINDS).toContain("closeout");
    const closeout = entries.filter((entry) => entry.domainKind === "closeout");
    expect(closeout.map((entry) => entry.code)).toEqual(CLOSEOUT_ROWS.map(([code]) => code));
    for (const [
      code,
      category,
      retryable,
      consequence,
      hint,
      projectionClass,
      summary,
    ] of CLOSEOUT_ROWS) {
      expect(classifyDomainKind("closeout", code)).toMatchObject({
        code,
        domainKind: "closeout",
        category,
        retryable,
        consequence,
        projectionClass,
        remediationHint: hint,
        summary,
      });
      expect(resolveAppErrorCode(code)).toEqual({
        ok: true,
        entry: classifyDomainKind("closeout", code),
      });
      expect(classifyThrown({ kind: "closeout", code })).toEqual(
        classifyDomainKind("closeout", code),
      );
      expect(classifyThrown({ kind: "closeout", code, summary: "UNTRUSTED-CANARY" })).toEqual(
        classifyDomainKind("closeout", code),
      );
    }
    expect(closeout).toHaveLength(5);
  });

  test("kind-only closeout is ambiguous and contains; it never selects the first row", () => {
    expect(() => classifyDomainKind("closeout")).toThrow();
    expect(classifyThrown({ kind: "closeout" }).code).toBe(FALLBACK_INTERNAL_CODE);
    const firstRowClassifier = (kind: string) =>
      (ERROR_TABLE as readonly ErrorTableEntry[]).find((entry) => entry.domainKind === kind);
    expect(firstRowClassifier("closeout")?.code).toBe("closeout.target.unobserved");
  });

  test("wrong, unknown, missing, mismatched and non-string closeout codes contain", () => {
    for (const failure of [
      { kind: "closeout", code: "closeout.other.unknown" },
      { kind: "closeout", code: "state.store.torn" },
      { kind: "closeout" },
      { kind: "closeout", code: 42 },
      { kind: "closeout", code: null },
      { kind: "state", code: "closeout.write.failed" },
    ]) {
      expect(classifyThrown(failure).code).toBe(FALLBACK_INTERNAL_CODE);
    }
    expect(() => classifyDomainKind("closeout", "input.value.rejected")).toThrow();
  });

  test("the documented closeout rows agree exactly once and match every column", () => {
    const doc = readFileSync(join(ROOT, "doc/spec/features/feature-result-contract.md"), "utf8");
    for (const [
      code,
      category,
      retryable,
      consequence,
      hint,
      projectionClass,
      summary,
    ] of CLOSEOUT_ROWS) {
      const row = `| ${code} | closeout | ${category} | ${String(retryable)} | ${consequence} | ${hint} | ${projectionClass} | ${summary} |`;
      expect(doc.split(row).length - 1, code).toBe(1);
    }
  });
});

const WATCHDOG_ROWS = [
  [
    "watchdog.checkout-dirty",
    "user",
    false,
    "not_landed",
    "Commit or discard the named uncommitted changes, then re-run the lane preflight.",
    "user-validation",
    "The lane checkout is dirty.",
  ],
  [
    "watchdog.checkout-non-base",
    "user",
    false,
    "not_landed",
    "Check out the lane's declared base (or correct the declaration), then re-run the lane preflight.",
    "user-validation",
    "The lane checkout is not on its declared base.",
  ],
  [
    "watchdog.signals-absent",
    "platform",
    true,
    "not_landed",
    "Restore the declared progress-signal sources, then retry; without them the answer is unknown.",
    "platform-provider",
    "No liveness signal sources are available; the answer is unknown.",
  ],
  [
    "watchdog.liveness-stalled",
    "user",
    false,
    "not_landed",
    "Inspect the corroborated stall evidence, then apply the budget-governed restart response for the lane.",
    "user-validation",
    "The lane is stalled and fully corroborated by the declared progress signals.",
  ],
] as const;

describe("TC-WATCHDOG-003 the watchdog kind has exactly four rows and round-trips", () => {
  test("watchdog is a declared multi-row kind with exactly the five pinned identities", () => {
    expect(DOMAIN_KINDS).toContain("watchdog");
    const watchdog = entries.filter((entry) => entry.domainKind === "watchdog");
    expect(watchdog).toHaveLength(4);
    expect(watchdog.map((entry) => entry.code)).toEqual(WATCHDOG_ROWS.map(([code]) => code));
    for (const [
      code,
      category,
      retryable,
      consequence,
      hint,
      projectionClass,
      summary,
    ] of WATCHDOG_ROWS) {
      expect(classifyDomainKind("watchdog", code)).toMatchObject({
        code,
        domainKind: "watchdog",
        category,
        retryable,
        consequence,
        projectionClass,
        remediationHint: hint,
        summary,
      });
      expect(String(hint).length).toBeGreaterThan(0);
    }
    expect(entries).toHaveLength(231);
  });

  test("the two refusal rows project user-validation and signals-absent platform-provider", () => {
    expect(classifyDomainKind("watchdog", "watchdog.checkout-dirty").projectionClass).toBe(
      "user-validation",
    );
    expect(classifyDomainKind("watchdog", "watchdog.checkout-non-base").projectionClass).toBe(
      "user-validation",
    );
    expect(classifyDomainKind("watchdog", "watchdog.signals-absent").projectionClass).toBe(
      "platform-provider",
    );
    expect(classifyDomainKind("watchdog", "watchdog.liveness-stalled").projectionClass).toBe(
      "user-validation",
    );
  });

  test("watchdog codes round-trip exactly through returned and thrown classification", () => {
    for (const [code] of WATCHDOG_ROWS) {
      const row = classifyDomainKind("watchdog", code);
      expect(resolveAppErrorCode(code)).toEqual({ ok: true, entry: row });
      expect(classifyThrown({ kind: "watchdog", code })).toEqual(row);
      expect(classifyThrown({ kind: "watchdog", code, summary: "UNTRUSTED-CANARY" })).toEqual(row);
    }
  });

  test("kind-only watchdog is ambiguous and contains; a wrong code contains", () => {
    expect(() => classifyDomainKind("watchdog")).toThrow();
    expect(classifyThrown({ kind: "watchdog" }).code).toBe(FALLBACK_INTERNAL_CODE);
    expect(classifyThrown({ kind: "watchdog", code: "state.store.torn" }).code).toBe(
      FALLBACK_INTERNAL_CODE,
    );
    expect(() => classifyDomainKind("watchdog", "input.value.rejected")).toThrow();
  });

  test("the documented watchdog rows agree exactly once and match every column", () => {
    const doc = readFileSync(join(ROOT, "doc/spec/features/feature-result-contract.md"), "utf8");
    for (const [
      code,
      category,
      retryable,
      consequence,
      hint,
      projectionClass,
      summary,
    ] of WATCHDOG_ROWS) {
      const row = `| ${code} | watchdog | ${category} | ${String(retryable)} | ${consequence} | ${hint} | ${projectionClass} | ${summary} |`;
      expect(doc.split(row).length - 1, code).toBe(1);
    }
    expect(doc).toContain("`watchdog` kind carries exactly the four lane-safety identities");
  });

  test("pre-existing provider, input, config, state, lint, verify, db and closeout rows are unchanged", () => {
    expect(entries.filter((entry) => entry.domainKind === "provider")).toHaveLength(16);
    expect(entries.filter((entry) => entry.domainKind === "input")).toHaveLength(1);
    expect(entries.filter((entry) => entry.domainKind === "config")).toHaveLength(10);
    expect(entries.filter((entry) => entry.domainKind === "state")).toHaveLength(12);
    expect(entries.filter((entry) => entry.domainKind === "lint")).toHaveLength(7);
    expect(entries.filter((entry) => entry.domainKind === "verify")).toHaveLength(7);
    expect(entries.filter((entry) => entry.domainKind === "merge")).toHaveLength(15);
    expect(entries.filter((entry) => entry.domainKind === "db")).toHaveLength(4);
    expect(entries.filter((entry) => entry.domainKind === "closeout")).toHaveLength(5);
  });
});

const COMMIT_ROWS = [
  [
    "commit.staging-blocked-untracked",
    "user",
    false,
    "not_landed",
    "Stage or remove the pending material outside the declared scope, or expand the change scope, then retry the commit.",
    "user-validation",
    "Nothing stageable remains for the requested commit.",
  ],
  [
    "commit.commitlint-failed",
    "user",
    false,
    "not_landed",
    "Reconcile the repository commitlint configuration with the commit type table (or correct the message), then retry.",
    "user-validation",
    "Neither the generated message nor the deterministic template satisfied commitlint.",
  ],
  [
    "commit.safety.secret-suspected",
    "user",
    false,
    "not_landed",
    "Review the named finding class and path, remove or gitignore the suspected material, then retry; never blind-retry.",
    "user-validation",
    "The secret scan flagged candidate content or a filename on suspicion.",
  ],
  [
    "commit.safety.scan-unavailable",
    "platform",
    true,
    "not_landed",
    "Restore the deterministic safety scanner and retry; nothing was staged or committed.",
    "platform-provider",
    "The deterministic safety scan could not run.",
  ],
  [
    "commit.atomic-abort",
    "platform",
    true,
    "not_landed",
    "Retry the completion; the clean abort restored both the ledger and the commit to neither-landed, and a re-run converges.",
    "platform-provider",
    "The atomic phase completion aborted and restored both sides.",
  ],
  [
    "commit.path.hard-locked",
    "user",
    false,
    "not_landed",
    "Wait for the live lane holding the hard lock on the named path to release it, or remove the path from the candidate staging set, then retry the commit; nothing was staged or committed.",
    "user-validation",
    "A candidate commit path is hard-locked by a same-repository live lane.",
  ],
] as const;

describe("TC-TABLE-005 the commit kind declares exactly six rows", () => {
  test("the commit kind carries the six pinned identities and classifications", () => {
    expect(DOMAIN_KINDS).toContain("commit");
    const commit = entries.filter((entry) => entry.domainKind === "commit");
    expect(commit.map((entry) => entry.code)).toEqual(COMMIT_ROWS.map(([code]) => code));
    for (const [
      code,
      category,
      retryable,
      consequence,
      hint,
      projectionClass,
      summary,
    ] of COMMIT_ROWS) {
      expect(classifyDomainKind("commit", code)).toMatchObject({
        code,
        domainKind: "commit",
        category,
        retryable,
        consequence,
        remediationHint: hint,
        projectionClass,
        summary,
      });
      expect(resolveAppErrorCode(code)).toEqual({
        ok: true,
        entry: classifyDomainKind("commit", code),
      });
      expect(classifyThrown({ kind: "commit", code })).toEqual(classifyDomainKind("commit", code));
      expect(String(hint).length).toBeGreaterThan(0);
    }
    expect(commit).toHaveLength(6);
    expect(entries.some((entry) => entry.code.includes("template-fallback"))).toBe(false);
  });

  test("kind-only commit is ambiguous and contains; wrong codes contain", () => {
    expect(() => classifyDomainKind("commit")).toThrow();
    expect(classifyThrown({ kind: "commit" }).code).toBe(FALLBACK_INTERNAL_CODE);
    expect(classifyThrown({ kind: "commit", code: "state.store.torn" }).code).toBe(
      FALLBACK_INTERNAL_CODE,
    );
    expect(() => classifyDomainKind("commit", "input.value.rejected")).toThrow();
  });

  test("the documented commit rows agree exactly once and match every column", () => {
    const doc = readFileSync(join(ROOT, "doc/spec/features/feature-result-contract.md"), "utf8");
    for (const [
      code,
      category,
      retryable,
      consequence,
      hint,
      projectionClass,
      summary,
    ] of COMMIT_ROWS) {
      const row = `| ${code} | commit | ${category} | ${String(retryable)} | ${consequence} | ${hint} | ${projectionClass} | ${summary} |`;
      expect(doc.split(row).length - 1, code).toBe(1);
    }
    expect(doc).toContain("`commit` kind carries exactly the six commit-primitive identities");
  });

  test("template fallback is success evidence, never a failure identity", () => {
    const doc = readFileSync(join(ROOT, "doc/spec/features/feature-result-contract.md"), "utf8");
    expect(doc).toContain("template fallback is success evidence");
    const commit = entries.filter((entry) => entry.domainKind === "commit");
    expect(commit.every((entry) => entry.category !== "success")).toBe(true);
  });
});

describe("TC-BRIEF-013 brief adds no error identity", () => {
  test("no brief code, no brief domain kind, and no undeclared status code exists", () => {
    expect(entries.some((entry) => entry.code.startsWith("brief."))).toBe(false);
    expect(
      entries.filter((entry) => entry.code.startsWith("status.")).map((entry) => entry.code),
    ).toEqual(
      BOARD_COLLECTOR_IDS.map(
        (id) => `${BOARD_COLLECTOR_ERROR_PREFIX}${id}${BOARD_COLLECTOR_ERROR_SUFFIX}`,
      ),
    );
    expect((DOMAIN_KINDS as readonly string[]).includes("brief")).toBe(false);
  });

  test("the brief source modules reference only existing identities", () => {
    const codes = new Set<string>(entries.map((entry) => entry.code));
    for (const file of [
      "packages/core/src/contracts/brief.ts",
      "packages/core/src/domain/brief.ts",
      "packages/cli/src/commands/brief.ts",
    ]) {
      const text = readFileSync(join(ROOT, file), "utf8");
      expect(text.includes("status.collector.")).toBe(false);
      for (const match of text.matchAll(/\b(?:brief|status)\.[a-z][a-z0-9_.]*/g)) {
        expect(codes.has(match[0]), match[0]).toBe(false);
      }
    }
  });
});

const BLOCKERS_ROWS = [
  "blockers.invalid-type",
  "blockers.unknown-id",
  "blockers.credential-value-rejected",
  "blockers.audience-mismatch",
] as const;

describe("TC-BLK-007 blockers family is closed, synced, and exit-1 projected", () => {
  test("exactly one blockers kind and exactly four rows", () => {
    expect(DOMAIN_KINDS.filter((kind) => kind === "blockers")).toHaveLength(1);
    const blockers = entries.filter((entry) => entry.domainKind === "blockers");
    expect(blockers).toHaveLength(4);
    expect(blockers.map((entry) => entry.code)).toEqual([...BLOCKERS_ROWS]);
    for (const entry of blockers) {
      expect(entry).toMatchObject({
        domainKind: "blockers",
        category: "user",
        retryable: false,
        consequence: "not_landed",
        projectionClass: "user-validation",
      });
      expect(entry.remediationHint.length).toBeGreaterThan(0);
      expect(entry.summary?.length ?? 0).toBeGreaterThan(0);
    }
  });

  test("every blockers code resolves and classifies; near-misses do not", () => {
    for (const code of BLOCKERS_ROWS) {
      const resolved = resolveAppErrorCode(code);
      expect(resolved.ok).toBe(true);
      if (resolved.ok) expect(resolved.entry.code).toBe(code);
      expect(classifyThrown({ kind: "blockers", code }).code).toBe(code);
      expect(isValidCode(code)).toBe(true);
    }
    for (const nearMiss of [
      "blockers.invalid_type",
      "blockers.unknown",
      "blocker.invalid-type",
      "blockers.extra-code",
    ]) {
      expect(isValidCode(nearMiss), nearMiss).toBe(false);
      expect(resolveAppErrorCode(nearMiss).ok, nearMiss).toBe(false);
    }
    expect(resolveAppErrorCode("blockers.invalid-type.extra").ok).toBe(false);
    expect(() => classifyDomainKind("blockers")).toThrow();
  });

  test("the documented table carries the four blockers rows exactly once", () => {
    const doc = readFileSync(join(ROOT, "doc/spec/features/feature-result-contract.md"), "utf8");
    for (const entry of entries.filter((candidate) => candidate.domainKind === "blockers")) {
      const row = `| ${entry.code} | blockers | ${entry.category} | ${String(entry.retryable)} | ${entry.consequence} | ${entry.remediationHint} | ${entry.projectionClass} | ${entry.summary ?? ""} |`;
      expect(doc.split(row).length - 1, entry.code).toBe(1);
    }
    expect(doc).toContain("The `blockers` kind carries exactly the four typed-question-channel");
  });

  test("the reserved allowlist is the four exact blockers codes, not a wildcard", () => {
    for (const code of BLOCKERS_ROWS) expect(RESERVED_TWO_SEGMENT_CODES.has(code)).toBe(true);
    const blockersReserved = [...RESERVED_TWO_SEGMENT_CODES].filter((code) =>
      code.startsWith("blockers."),
    );
    expect(blockersReserved.sort()).toEqual([...BLOCKERS_ROWS].sort());
    expect([...RESERVED_TWO_SEGMENT_CODES]).toHaveLength(79);
  });
});

describe("TC-DOCTOR-020 the doctor kind has exactly one row and leaves the table intact", () => {
  const DOCTOR_HINT = "Resolve each named failing check using its fix hint, then re-run doctor.";
  const DOCTOR_SUMMARY = "One or more wiring checks failed.";

  test("doctor is declared exactly once and carries exactly one row", () => {
    expect((DOMAIN_KINDS as readonly string[]).filter((kind) => kind === "doctor")).toHaveLength(1);
    const doctor = entries.filter((entry) => entry.domainKind === "doctor");
    expect(doctor).toHaveLength(1);
    expect(doctor[0]).toEqual({
      code: "doctor.check.failed",
      domainKind: "doctor",
      category: "user",
      retryable: false,
      consequence: "not_landed",
      remediationHint: DOCTOR_HINT,
      projectionClass: "user-validation",
      summary: DOCTOR_SUMMARY,
    });
  });

  test("the doctor row round-trips through returned and thrown classification", () => {
    const row = classifyDomainKind("doctor", "doctor.check.failed");
    expect(row.projectionClass).toBe("user-validation");
    expect(resolveAppErrorCode("doctor.check.failed")).toEqual({ ok: true, entry: row });
    expect(classifyThrown({ kind: "doctor", code: "doctor.check.failed" })).toEqual(row);
    expect(classifyThrown({ kind: "doctor", code: "doctor.check.failed", summary: "x" })).toEqual(
      row,
    );
    expect(() => classifyDomainKind("doctor", "state.store.torn")).toThrow();
    expect(() => classifyDomainKind("doctor", "doctor.check.repo.unreachable")).toThrow();
  });

  test("a check-level cause is never promoted to an error identity", () => {
    const codes = new Set<string>(entries.map((entry) => entry.code));
    for (const condition of [
      "doctor.check.repo.unreachable",
      "doctor.check.tracker.unreachable",
      "doctor.check.provider.unreachable",
      "doctor.check.state.unreachable",
      "doctor.check.ci.unreachable",
    ]) {
      expect(codes.has(condition)).toBe(false);
    }
  });

  test("the documented doctor row appears exactly once and matches column-for-column", () => {
    const doc = readFileSync(join(ROOT, "doc/spec/features/feature-result-contract.md"), "utf8");
    const row = `| doctor.check.failed | doctor | user | false | not_landed | ${DOCTOR_HINT} | user-validation | ${DOCTOR_SUMMARY} |`;
    expect(doc.split(row).length - 1).toBe(1);
    expect(doc).toContain(
      "`status`, `blockers`, `doctor`, `merge`, `harness`, `retro`, `dispatch`, `spend`, and `queue`",
    );
  });

  test("fallback remains the reserved two-segment namespace", () => {
    expect(FALLBACK_INTERNAL_CODE).toBe("fallback.internal");
    expect(FALLBACK_INVOCATION_CODE).toBe("fallback.invocation");
    expect(entries.filter((entry) => entry.domainKind === "fallback")).toHaveLength(2);
  });
});

const RETRO_ROWS = [
  [
    "retro.evidence.malformed-entry",
    "platform",
    false,
    "not_landed",
    "Inspect the named evidence position and repair or explicitly salvage the affected artifact, then re-run the retro command; valid entries were preserved.",
    "user-validation",
    "An evidence entry is malformed and was classified in band.",
  ],
  [
    "retro.evidence.tamper-flagged",
    "platform",
    false,
    "not_landed",
    "Inspect the named domain and record positions; do not trust altered evidence. Restore the unaltered artifact or record an explicit salvage before re-running.",
    "user-validation",
    "A keyed evidence chain failed verification.",
  ],
  [
    "retro.truth.vacuous-run",
    "user",
    false,
    "not_landed",
    "Verify the declared collector sources and their windows, then re-run retro collect; a collection that executes must produce collector records.",
    "user-validation",
    "A collection run executed and produced no collector records.",
  ],
  [
    "retro.evidence.denied",
    "platform",
    false,
    "not_landed",
    "Write evidence only through the collector seam; the sidecar is collector-owned and the attempted write did not land.",
    "platform-provider",
    "A write outside the collector seam was refused.",
  ],
  // GH-287: the three additive exact two-segment action-registry rows (DEC-5).
  [
    "retro.action-incomplete",
    "user",
    false,
    "not_landed",
    "Supply the named contract member — a named agent-role or human owner, a verb from add/remove/change/test/deploy, a measurable outcome, a real tracker entry, a due date, a verification artifact, an outcome-verifier window, and a rollback condition — within its declared bound, then re-file; nothing landed.",
    "user-validation",
    "An action filing is incomplete or violates its contract rule.",
  ],
  [
    "retro.closure-incomplete",
    "user",
    false,
    "not_landed",
    "Supply the named missing closure member — an explicit decision plus an artifact (done), a reason (deprioritized), a successor (superseded), or in-window verifier evidence (outcome) — or target a plane that is still open; nothing landed.",
    "user-validation",
    "A closure decision is incomplete or targets an already-closed plane.",
  ],
  [
    "retro.wip-limit-exceeded",
    "user",
    false,
    "not_landed",
    "Close an open action in the named window on the deprioritized or superseded route, or file into another window, then retry; the window refuses filing at its declared limit and nothing landed.",
    "user-validation",
    "An improvement window is at its declared WIP limit.",
  ],
] as const;

describe("TC-RETRO-004 four retro identities round-trip and contain", () => {
  test("retro is a declared multi-row kind with exactly the seven pinned rows", () => {
    expect(DOMAIN_KINDS).toContain("retro");
    const retro = entries.filter((entry) => entry.domainKind === "retro");
    expect(retro).toHaveLength(7);
    expect(retro.map((entry) => entry.code)).toEqual(RETRO_ROWS.map(([code]) => code));
    for (const [
      code,
      category,
      retryable,
      consequence,
      hint,
      projectionClass,
      summary,
    ] of RETRO_ROWS) {
      expect(classifyDomainKind("retro", code)).toMatchObject({
        code,
        domainKind: "retro",
        category,
        retryable,
        consequence,
        projectionClass,
        remediationHint: hint,
        summary,
      });
      expect(resolveAppErrorCode(code)).toEqual({
        ok: true,
        entry: classifyDomainKind("retro", code),
      });
      expect(classifyThrown({ kind: "retro", code })).toEqual(classifyDomainKind("retro", code));
      expect(classifyThrown({ kind: "retro", code, summary: "UNTRUSTED-CANARY" })).toEqual(
        classifyDomainKind("retro", code),
      );
    }
    expect(retro.find((entry) => entry.code === "retro.evidence.denied")?.projectionClass).toBe(
      "platform-provider",
    );
  });

  test("kind-only retro is ambiguous and contains; wrong, unknown, missing and non-string codes contain", () => {
    expect(() => classifyDomainKind("retro")).toThrow();
    expect(classifyThrown({ kind: "retro" }).code).toBe(FALLBACK_INTERNAL_CODE);
    for (const failure of [
      { kind: "retro", code: "retro.other.unknown" },
      { kind: "retro", code: "state.store.torn" },
      { kind: "retro" },
      { kind: "retro", code: 42 },
      { kind: "retro", code: null },
      { kind: "state", code: "retro.evidence.denied" },
    ]) {
      expect(classifyThrown(failure).code).toBe(FALLBACK_INTERNAL_CODE);
    }
    expect(() => classifyDomainKind("retro", "input.value.rejected")).toThrow();
  });

  test("the documented retro rows agree exactly once and match every column", () => {
    const doc = readFileSync(join(ROOT, "doc/spec/features/feature-result-contract.md"), "utf8");
    for (const [
      code,
      category,
      retryable,
      consequence,
      hint,
      projectionClass,
      summary,
    ] of RETRO_ROWS) {
      const row = `| ${code} | retro | ${category} | ${String(retryable)} | ${consequence} | ${hint} | ${projectionClass} | ${summary} |`;
      expect(doc.split(row).length - 1, code).toBe(1);
    }
    expect(doc).toContain("`retro`");
  });

  test("store-level conditions still resolve through existing state rows and no seventh retro row is invented", () => {
    expect(resolveAppErrorCode("state.store.torn").ok).toBe(true);
    expect(resolveAppErrorCode("state.keys.missing").ok).toBe(true);
    expect(resolveAppErrorCode("state.permission.denied").ok).toBe(true);
    expect(entries.filter((entry) => entry.domainKind === "retro")).toHaveLength(7);
    expect(entries.filter((entry) => entry.code.startsWith("retro."))).toHaveLength(7);
  });
});

const DISPATCH_ROWS = [
  [
    "dispatch.restart-budget-exceeded",
    "user",
    false,
    "not_landed",
    "Request a fresh restart budget through the coordinator or operator, then retry the resume.",
    "user-validation",
    "The delivery's restart budget is exhausted.",
  ],
  [
    "dispatch.resume-uneconomical",
    "user",
    false,
    "not_landed",
    "Change the harness capability to attach-and-continue, or re-evaluate and accept the prefill re-pay cost, then retry the resume.",
    "user-validation",
    "The resume path would re-pay prefill and is uneconomical.",
  ],
  [
    "dispatch.session.spawn-failed",
    "user",
    false,
    "not_landed",
    "Read the refusal detail: a lane-worktree provisioning or resume-verification refusal names the worktree and the failing step and records NO attempt; fix the named cause — an install or build failure recovers the environment and re-runs the dispatch, a worktree-missing or branch-mismatch refusal needs the recorded worktree restored or the lane closed out — then retry. A harness spawn failure keeps its recorded attempt.",
    "user-validation",
    "The dispatch failed before a session existed; a lane-worktree provisioning or resume-verification refusal records no attempt.",
  ],
  [
    "dispatch.state-unverified",
    "platform",
    false,
    "not_landed",
    "Repair the named unreadable ledger, tracker, artifact, or state read and re-run the dispatch; a verdict requires readable truth.",
    "platform-provider",
    "Dispatch truth could not be read, so no verdict was derived.",
  ],
  [
    "dispatch.resume-parked",
    "transient",
    true,
    "not_landed",
    "Resume after the park's recorded `until`; the park stands and nothing was written.",
    "platform-provider",
    "A resume was refused because the lane's standing park has not expired.",
  ],
  [
    "dispatch.multi-repository-unsupported",
    "user",
    false,
    "not_landed",
    "Dispatch a single-repository work item using the run-form work-item reference grammar; a multi-repository work item has no worktree until a later change, so correct the plan to a single member.",
    "user-validation",
    "The work item declares more than one member repository.",
  ],
  [
    "dispatch.resume-not-started",
    "user",
    true,
    "not_landed",
    "Check `dispatch status` for `sessionActivity`; re-issue the resume only once it reads `idle`, and raise `lane.resume-start-bound` for a provider start slower than the declared bound.",
    "user-validation",
    "A resume was returned before the resumed run's start was observed.",
  ],
] as const;

describe("TC-ECON-003 the dispatch kind carries the two economics rows plus the three dispatch rows (GH-239, GH-413)", () => {
  test("dispatch is a declared kind with exactly the five pinned identities in order", () => {
    expect(DOMAIN_KINDS).toContain("dispatch");
    // GH-241 appends the coordinator kind after daemon; GH-309 appends the
    // `repos` kind beside `projects`. Dispatch itself is unchanged. GH-299
    // appends the `metrics` kind after `steer` and GH-295 appends `supervise`
    // between them, so the delivered tail keeps its order four positions earlier.
    // GH-346 appends `install`, GH-434 appends `change` and GH-521 appends
    // `message` as the last kinds, so each delivered tail offset moves three
    // positions earlier.
    expect(DOMAIN_KINDS[DOMAIN_KINDS.length - 13]).toBe("dispatch");
    expect(DOMAIN_KINDS[DOMAIN_KINDS.length - 12]).toBe("daemon");
    expect(DOMAIN_KINDS[DOMAIN_KINDS.length - 11]).toBe("coordinator");
    expect(DOMAIN_KINDS[DOMAIN_KINDS.length - 10]).toBe("projects");
    expect(DOMAIN_KINDS[DOMAIN_KINDS.length - 9]).toBe("repos");
    expect(DOMAIN_KINDS[DOMAIN_KINDS.length - 8]).toBe("events");
    expect(DOMAIN_KINDS[DOMAIN_KINDS.length - 7]).toBe("board");
    expect(DOMAIN_KINDS[DOMAIN_KINDS.length - 6]).toBe("steer");
    expect(DOMAIN_KINDS[DOMAIN_KINDS.length - 5]).toBe("supervise");
    expect(DOMAIN_KINDS[DOMAIN_KINDS.length - 4]).toBe("metrics");
    expect(DOMAIN_KINDS[DOMAIN_KINDS.length - 3]).toBe("install");
    expect(DOMAIN_KINDS[DOMAIN_KINDS.length - 2]).toBe("change");
    expect(DOMAIN_KINDS[DOMAIN_KINDS.length - 1]).toBe("message");
    const dispatch = entries.filter((entry) => entry.domainKind === "dispatch");
    expect(dispatch.map((entry) => entry.code)).toEqual(DISPATCH_ROWS.map(([code]) => code));
    for (const [
      code,
      category,
      retryable,
      consequence,
      hint,
      projectionClass,
      summary,
    ] of DISPATCH_ROWS) {
      expect(classifyDomainKind("dispatch", code)).toEqual({
        code,
        domainKind: "dispatch",
        category,
        retryable,
        consequence,
        remediationHint: hint,
        projectionClass,
        summary,
      });
      expect(String(hint).length).toBeGreaterThan(0);
    }
  });

  test("the dispatch economics and spawn-failure rows project user-validation and the state-unverified row projects platform-provider", () => {
    for (const [code, , , , , projectionClass] of DISPATCH_ROWS) {
      expect(classifyDomainKind("dispatch", code).projectionClass).toBe(projectionClass);
    }
    expect(classifyDomainKind("dispatch", "dispatch.state-unverified").projectionClass).toBe(
      "platform-provider",
    );
    expect(classifyDomainKind("watchdog", "watchdog.liveness-stalled").projectionClass).toBe(
      "user-validation",
    );
    const newCodes = [
      "dispatch.restart-budget-exceeded",
      "dispatch.resume-uneconomical",
      "dispatch.session.spawn-failed",
      "dispatch.state-unverified",
      "watchdog.liveness-stalled",
    ];
    for (const code of newCodes) {
      const resolved = resolveAppErrorCode(code);
      expect(resolved.ok).toBe(true);
      if (resolved.ok) {
        expect(resolved.entry.consequence).not.toBe("unknown");
      }
    }
    expect(resolveAppErrorCode("dispatch.session.spawn-failed")).toMatchObject({
      ok: true,
      entry: { projectionClass: "user-validation", category: "user" },
    });
    expect(resolveAppErrorCode("dispatch.state-unverified")).toMatchObject({
      ok: true,
      entry: { projectionClass: "platform-provider", category: "platform" },
    });
  });

  test("dispatch codes round-trip and contain invalid shapes", () => {
    for (const [code] of DISPATCH_ROWS) {
      const row = classifyDomainKind("dispatch", code);
      expect(resolveAppErrorCode(code)).toEqual({ ok: true, entry: row });
      expect(classifyThrown({ kind: "dispatch", code })).toEqual(row);
      expect(classifyThrown({ kind: "dispatch", code, summary: "UNTRUSTED-CANARY" })).toEqual(row);
    }
    expect(() => classifyDomainKind("dispatch")).toThrow();
    expect(classifyThrown({ kind: "dispatch" }).code).toBe(FALLBACK_INTERNAL_CODE);
    expect(classifyThrown({ kind: "dispatch", code: "state.store.torn" }).code).toBe(
      FALLBACK_INTERNAL_CODE,
    );
    expect(classifyThrown({ kind: "watchdog", code: "dispatch.resume-uneconomical" }).code).toBe(
      FALLBACK_INTERNAL_CODE,
    );
  });

  test("the documented dispatch rows agree exactly once and match every column", () => {
    const doc = readFileSync(join(ROOT, "doc/spec/features/feature-result-contract.md"), "utf8");
    for (const [
      code,
      category,
      retryable,
      consequence,
      hint,
      projectionClass,
      summary,
    ] of DISPATCH_ROWS) {
      const row = `| ${code} | dispatch | ${category} | ${String(retryable)} | ${consequence} | ${hint} | ${projectionClass} | ${summary} |`;
      expect(doc.split(row).length - 1, code).toBe(1);
    }
    expect(doc).toContain("`dispatch` kind carries exactly seven identities");
  });

  test("the three economics additions land and the delivered rows stay byte-identical", () => {
    expect(entries).toHaveLength(231);
    expect(entries.filter((entry) => entry.domainKind === "dispatch")).toHaveLength(7);
    expect(entries.filter((entry) => entry.domainKind === "watchdog")).toHaveLength(4);
    // The delivered watchdog rows retain their exact declared columns.
    expect(entries.filter((entry) => entry.domainKind === "watchdog").slice(0, 3)).toEqual(
      WATCHDOG_ROWS.slice(0, 3).map(
        ([code, category, retryable, consequence, hint, projectionClass, summary]) => ({
          code,
          domainKind: "watchdog",
          category,
          retryable,
          consequence,
          remediationHint: hint,
          projectionClass,
          summary,
        }),
      ),
    );
    expect(ALLOWLIST.allowed.some((code) => code.startsWith("dispatch."))).toBe(false);
  });
});

describe("TC-CAP-053 closeout step family", () => {
  test("every effective twelve-step slot resolves and unknown or empty slots do not", async () => {
    const { resolveAppErrorCode } = await import("../../packages/cli/src/classify");
    const { CLOSEOUT_STEP_IDS } = await import("../../packages/core/src/contracts/index");
    for (const stepId of CLOSEOUT_STEP_IDS) {
      const resolved = resolveAppErrorCode(`closeout.step.${stepId}.failed`);
      expect(resolved.ok, stepId).toBe(true);
      if (resolved.ok) {
        expect(resolved.entry.domainKind).toBe("closeout");
        expect(resolved.entry.projectionClass).toBe("user-validation");
        expect(resolved.entry.consequence).toBe("not_landed");
        expect(resolved.entry.retryable).toBe(false);
        expect(resolved.entry.summary).toBe("A closeout step failed.");
      }
    }
    expect(resolveAppErrorCode("closeout.step.unknown-step.failed").ok).toBe(false);
    expect(resolveAppErrorCode("closeout.step..failed").ok).toBe(false);
    expect(resolveAppErrorCode("closeout.step.Capsule.failed").ok).toBe(false);
    expect(resolveAppErrorCode("closeout.step.capsule_failed").ok).toBe(false);
  });
});

const SPEND_HINT =
  "Capture harness telemetry (session-group and capture-outcome records) for the selected work item at closeout, then re-run spend.";
const SPEND_SUMMARY = "No captured harness telemetry exists for the selected work item.";

describe("TC-SPEND-009 one spend row, exit projection and table sync", () => {
  const spend = entries.filter((entry) => entry.domainKind === "spend");

  test("spend declares exactly one row with the pinned identity", () => {
    expect(DOMAIN_KINDS).toContain("spend");
    expect(spend).toHaveLength(1);
    expect(spend[0]).toEqual({
      code: "spend.telemetry-absent",
      domainKind: "spend",
      category: "user",
      retryable: false,
      consequence: "not_landed",
      remediationHint: SPEND_HINT,
      projectionClass: "user-validation",
      summary: SPEND_SUMMARY,
    });
    expect(spend[0]?.projectionClass).toBe("user-validation");
  });

  test("the row round-trips through returned and thrown classification", () => {
    const row = classifyDomainKind("spend", "spend.telemetry-absent");
    expect(resolveAppErrorCode("spend.telemetry-absent")).toEqual({ ok: true, entry: row });
    expect(classifyThrown({ kind: "spend", code: "spend.telemetry-absent" })).toEqual(row);
    expect(
      classifyThrown({ kind: "spend", code: "spend.telemetry-absent", summary: "GH-236" }),
    ).toEqual(row);
  });

  test("kind-only spend is exact-code only and contains; wrong codes contain", () => {
    expect(() => classifyDomainKind("spend")).toThrow();
    expect(classifyThrown({ kind: "spend" }).code).toBe(FALLBACK_INTERNAL_CODE);
    for (const failure of [
      { kind: "spend", code: "spend.other.unknown" },
      { kind: "spend", code: "state.store.torn" },
      { kind: "state", code: "spend.telemetry-absent" },
      { kind: "spend", code: 42 },
      { kind: "spend", code: null },
    ]) {
      expect(classifyThrown(failure).code).toBe(FALLBACK_INTERNAL_CODE);
    }
    expect(() => classifyDomainKind("spend", "input.value.rejected")).toThrow();
  });

  test("no delivered row is re-projected by the spend addition", () => {
    const delivered = entries.filter((entry) => entry.domainKind !== "spend");
    expect(delivered).toHaveLength(230);
    expect(entries.filter((entry) => entry.domainKind === "state")).toHaveLength(12);
    expect(entries.filter((entry) => entry.domainKind === "input")).toHaveLength(1);
    expect(resolveAppErrorCode("state.store.torn")).toEqual({
      ok: true,
      entry: classifyDomainKind("state", "state.store.torn"),
    });
    expect(classifyDomainKind("state", "state.store.torn").projectionClass).toBe(
      "platform-provider",
    );
    expect(classifyDomainKind("state", "state.permission.denied").projectionClass).toBe(
      "user-validation",
    );
  });

  test("the documented spend row agrees exactly once and matches every column", () => {
    const doc = readFileSync(join(ROOT, "doc/spec/features/feature-result-contract.md"), "utf8");
    const row = `| spend.telemetry-absent | spend | user | false | not_landed | ${SPEND_HINT} | user-validation | ${SPEND_SUMMARY} |`;
    expect(doc.split(row).length - 1).toBe(1);
    expect(doc).toContain("231 identities");
  });

  test("the documented table is complete in both directions", () => {
    const doc = readFileSync(join(ROOT, "doc/spec/features/feature-result-contract.md"), "utf8");
    for (const entry of spend) expect(doc).toContain(`| ${entry.code} |`);
    expect(doc.split("| spend.telemetry-absent |").length - 1).toBe(1);
  });
});

/**
 * TC-VOCAB-002 (GH-237): the `queue` kind declares the Appendix F rows, each
 * synced into the documented table, and the collector-id set grew by exactly
 * one id without touching the family shape. GH-292 appends the two lifecycle
 * identities after the delivered five, which stay byte-identical.
 */
describe("TC-VOCAB-002 the queue kind declares exactly seven rows", () => {
  const QUEUE_ROWS = [
    [
      "queue.dependency-cycle",
      "user",
      false,
      "Remove the named cycle-creating dependency edge (the existing path is named) and retry; nothing was appended.",
      "The dependency edge would close a directed cycle.",
    ],
    [
      "queue.lease-conflict",
      "transient",
      true,
      "Wait for the named holder to release the repository lease with confirmed-finish, kernel-identity-absent or service-manager-report evidence, or for the effect owner to record terminal applied or failed provider evidence for an external-operation lease; the lease was not taken over and capacity stays quarantined until evidence.",
      "The repository is leased by another holder.",
    ],
    [
      "queue.park-condition-stuck",
      "platform",
      false,
      "Inspect the named park whose condition cleared without recovery, restore the recovery append path, then retry; reads report the same identity as a report-only finding.",
      "A cleared park stayed active without a recovery record.",
    ],
    [
      "queue.entry.unobserved",
      "user",
      false,
      "Declare the named ref with `queue add` or correct the reference, then retry; no entry was fabricated.",
      "The requested queue entry does not exist.",
    ],
    [
      "queue.precondition.unmet",
      "user",
      false,
      "Resolve the named blocking precondition (an operator hold, readiness, active park, outranking action, or weight class) and retry; repository exclusivity is reported as a lease conflict, never this identity.",
      "A claim precondition was not met.",
    ],
    [
      "queue.reason-missing",
      "user",
      false,
      "Supply `--reason` with one of the declared values (landed, abandoned, superseded, reconciled) and retry; nothing was appended.",
      "A queue removal requires a declared reason.",
    ],
    [
      "queue.single-flight",
      "transient",
      true,
      "Wait for the named holder's lane to end, then retry; no session, lease record, attempt, or event was created.",
      "The requested ref already has an active lane.",
    ],
    [
      "queue.budget-unmet",
      "user",
      false,
      "Declare `lane.paid-balance` at least `lane.min-paid-balance-per-lane` times the live-lane count plus one, or lower the floor, then retry; nothing was appended.",
      "The declared budget cannot fund the requested lane.",
    ],
    [
      "queue.sync-budget-exhausted",
      "user",
      false,
      "Wait for the named live lane's delivery to finish and its sync iteration to stop standing, or correct why it needed a second one, then retry; nothing was appended.",
      "A live lane already consumed its one sync iteration.",
    ],
  ] as const;

  test("the seven rows carry their declared classification and round-trip", () => {
    expect(DOMAIN_KINDS).toContain("queue");
    const queue = entries.filter((entry) => entry.domainKind === "queue");
    expect(queue.map((entry) => entry.code)).toEqual(QUEUE_ROWS.map(([code]) => code));
    for (const [code, category, retryable, hint, summary] of QUEUE_ROWS) {
      expect(classifyDomainKind("queue", code)).toMatchObject({
        code,
        domainKind: "queue",
        category,
        retryable,
        consequence: "not_landed",
        projectionClass: "user-validation",
        remediationHint: hint,
        summary,
      });
      expect(resolveAppErrorCode(code)).toEqual({
        ok: true,
        entry: classifyDomainKind("queue", code),
      });
      expect(classifyThrown({ kind: "queue", code })).toEqual(classifyDomainKind("queue", code));
    }
    expect(() => classifyDomainKind("queue")).toThrow();
    expect(classifyThrown({ kind: "queue" }).code).toBe(FALLBACK_INTERNAL_CODE);
    expect(classifyThrown({ kind: "queue", code: "state.store.torn" }).code).toBe(
      FALLBACK_INTERNAL_CODE,
    );
  });

  test("the documented queue rows agree exactly once and match every column", () => {
    const doc = readFileSync(join(ROOT, "doc/spec/features/feature-result-contract.md"), "utf8");
    for (const [code, category, retryable, hint, summary] of QUEUE_ROWS) {
      const row = `| ${code} | queue | ${category} | ${String(retryable)} | not_landed | ${hint} | user-validation | ${summary} |`;
      expect(doc.split(row).length - 1, code).toBe(1);
    }
  });

  test("the collector-id set extends by exactly the lanes id", () => {
    expect([...BOARD_COLLECTOR_IDS]).toEqual(["tracker", "lanes"]);
    expect(
      entries.filter((entry) => entry.code.startsWith("status.")).map((entry) => entry.code),
    ).toEqual(
      BOARD_COLLECTOR_IDS.map(
        (id) => `${BOARD_COLLECTOR_ERROR_PREFIX}${id}${BOARD_COLLECTOR_ERROR_SUFFIX}`,
      ),
    );
  });
});

/**
 * TC-COORD-081 (GH-241): the `coordinator` kind declares exactly the six
 * Appendix F rows, the two two-segment identities join the exact reserved
 * allowlist, and a near-miss is still rejected.
 */
describe("TC-COORD-081 the coordinator kind declares exactly six rows", () => {
  const COORDINATOR_ROWS = [
    ["coordinator.already-running", "user", false, "not_landed", "platform-provider"],
    ["coordinator.restart-budget-exhausted", "user", false, "not_landed", "user-validation"],
    ["coordinator.process.capability-gap", "platform", false, "not_landed", "platform-provider"],
    ["coordinator.session.kill-failed", "platform", true, "unknown", "platform-provider"],
    ["coordinator.escalation.publish-failed", "platform", true, "unknown", "platform-provider"],
    ["coordinator.wake.delivery-failed", "platform", true, "unknown", "platform-provider"],
  ] as const;

  test("exactly six rows in order with their declared class fields", () => {
    expect(DOMAIN_KINDS.filter((kind) => kind === "coordinator")).toHaveLength(1);
    const coordinator = entries.filter((entry) => entry.domainKind === "coordinator");
    expect(coordinator.map((entry) => entry.code)).toEqual(COORDINATOR_ROWS.map(([code]) => code));
    for (const [code, category, retryable, consequence, projectionClass] of COORDINATOR_ROWS) {
      expect(classifyDomainKind("coordinator", code)).toEqual({
        code,
        domainKind: "coordinator",
        category,
        retryable,
        consequence,
        remediationHint: classifyDomainKind("coordinator", code).remediationHint,
        projectionClass,
        summary: classifyDomainKind("coordinator", code).summary,
      });
    }
  });

  test("exactly two codes are two-segment and the other four are three-segment", () => {
    const coordinator = entries
      .filter((entry) => entry.domainKind === "coordinator")
      .map((entry) => entry.code);
    const twoSegment = coordinator.filter((code) => code.split(".").length === 2);
    expect(twoSegment.sort()).toEqual([
      "coordinator.already-running",
      "coordinator.restart-budget-exhausted",
    ]);
    expect(coordinator.filter((code) => code.split(".").length > 2)).toHaveLength(4);
    for (const code of twoSegment) expect(RESERVED_TWO_SEGMENT_CODES.has(code)).toBe(true);
  });

  test("a coordinator near-miss is rejected and no wildcard is admitted", () => {
    expect(isValidCode("coordinator.already-running")).toBe(true);
    expect(isValidCode("coordinator.restart-budget-exhausted")).toBe(true);
    expect(isValidCode("coordinator.alreadyrunning")).toBe(false);
    expect(isValidCode("coordinator.unknown-code")).toBe(false);
    expect(() => classifyDomainKind("coordinator", "coordinator.unknown-code")).toThrow();
    expect(
      (ERROR_TABLE as readonly ErrorTableEntry[]).some((entry) => entry.code.includes("*")),
    ).toBe(false);
  });
});

/**
 * TC-PROJ-031 (GH-288, extended by GH-309): the `projects` kind declares the
 * three host-overview rows plus the three group-surface rows, each a two-segment
 * exact allowlist code. The four platform identities project to exit 2 while the
 * three user refusals project to exit 1.
 */
describe("TC-PROJ-031 the projects kind declares exactly six rows", () => {
  const PROJECTS_ROWS = [
    ["projects.identity-unreadable", "user", false, "not_landed", "user-validation"],
    ["projects.registry-corrupt", "platform", false, "not_landed", "platform-provider"],
    ["projects.state-unavailable", "platform", false, "not_landed", "platform-provider"],
    ["projects.config-invalid", "user", false, "not_landed", "user-validation"],
    ["projects.unknown-group", "user", false, "not_landed", "user-validation"],
    ["projects.scope-unavailable", "platform", false, "not_landed", "platform-provider"],
  ] as const;

  test("exactly six rows in order with their declared class fields", () => {
    expect(DOMAIN_KINDS.filter((kind) => kind === "projects")).toHaveLength(1);
    const projects = entries.filter((entry) => entry.domainKind === "projects");
    expect(projects.map((entry) => entry.code)).toEqual(PROJECTS_ROWS.map(([code]) => code));
    for (const [code, category, retryable, consequence, projectionClass] of PROJECTS_ROWS) {
      expect(classifyDomainKind("projects", code)).toMatchObject({
        code,
        domainKind: "projects",
        category,
        retryable,
        consequence,
        projectionClass,
      });
    }
  });

  test("all six are exact two-segment allowlist codes and a near-miss is rejected", () => {
    for (const [code] of PROJECTS_ROWS) {
      expect(code.split(".")).toHaveLength(2);
      expect(RESERVED_TWO_SEGMENT_CODES.has(code)).toBe(true);
      expect(isValidCode(code)).toBe(true);
    }
    expect(isValidCode("projects.unknown-code")).toBe(false);
    expect(classifyThrown({ kind: "projects", code: "projects.identity-unreadable" }).code).toBe(
      "projects.identity-unreadable",
    );
    expect(classifyThrown({ kind: "projects", code: "projects.unknown-code" }).code).toBe(
      FALLBACK_INTERNAL_CODE,
    );
    expect(() => classifyDomainKind("projects", "projects.unknown-code")).toThrow();
  });

  test("the four platform identities project to exit 2 and the three refusals to exit 1", () => {
    const exitOf = (code: string): number => {
      const entry = classifyDomainKind("projects", code);
      return entry.projectionClass === "user-validation"
        ? 1
        : entry.projectionClass === "platform-provider"
          ? 2
          : 0;
    };
    expect(exitOf("projects.identity-unreadable")).toBe(1);
    expect(exitOf("projects.registry-corrupt")).toBe(2);
    expect(exitOf("projects.state-unavailable")).toBe(2);
    expect(exitOf("projects.config-invalid")).toBe(1);
    expect(exitOf("projects.unknown-group")).toBe(1);
    expect(exitOf("projects.scope-unavailable")).toBe(2);
  });
});

/**
 * TC-GRPREN-002 (GH-309, error-table half): the flat record set's identities
 * moved to their own `repos` kind — exactly the three declared rows, each a
 * two-segment exact allowlist code with unchanged exit meanings.
 */
describe("TC-GRPREN-002 the repos kind declares exactly three flat identities", () => {
  const REPOS_ROWS = [
    ["repos.identity-unreadable", "user", false, "not_landed", "user-validation"],
    ["repos.registry-corrupt", "platform", false, "not_landed", "platform-provider"],
    ["repos.state-unavailable", "platform", false, "not_landed", "platform-provider"],
  ] as const;

  test("exactly three rows in order with their declared class fields", () => {
    expect(DOMAIN_KINDS.filter((kind) => kind === "repos")).toHaveLength(1);
    const repos = entries.filter((entry) => entry.domainKind === "repos");
    expect(repos.map((entry) => entry.code)).toEqual(REPOS_ROWS.map(([code]) => code));
    for (const [code, category, retryable, consequence, projectionClass] of REPOS_ROWS) {
      expect(classifyDomainKind("repos", code)).toMatchObject({
        code,
        domainKind: "repos",
        category,
        retryable,
        consequence,
        projectionClass,
      });
    }
  });

  test("all three are exact two-segment allowlist codes and near-misses are rejected", () => {
    for (const [code] of REPOS_ROWS) {
      expect(code.split(".")).toHaveLength(2);
      expect(RESERVED_TWO_SEGMENT_CODES.has(code)).toBe(true);
      expect(isValidCode(code)).toBe(true);
    }
    expect(isValidCode("repos.unknown-code")).toBe(false);
    expect(classifyThrown({ kind: "repos", code: "repos.registry-corrupt" }).code).toBe(
      "repos.registry-corrupt",
    );
    expect(classifyThrown({ kind: "repos", code: "repos.unknown-code" }).code).toBe(
      FALLBACK_INTERNAL_CODE,
    );
    expect(() => classifyDomainKind("repos", "repos.unknown-code")).toThrow();
  });

  test("the identity refuses at exit 1 and the two platform rows project to exit 2", () => {
    const exitOf = (code: string): number => {
      const entry = classifyDomainKind("repos", code);
      return entry.projectionClass === "user-validation"
        ? 1
        : entry.projectionClass === "platform-provider"
          ? 2
          : 0;
    };
    expect(exitOf("repos.identity-unreadable")).toBe(1);
    expect(exitOf("repos.registry-corrupt")).toBe(2);
    expect(exitOf("repos.state-unavailable")).toBe(2);
  });

  test("the documented table carries the three repos rows exactly once", () => {
    const doc = readFileSync(join(ROOT, "doc/spec/features/feature-result-contract.md"), "utf8");
    for (const entry of entries.filter((candidate) => candidate.domainKind === "repos")) {
      const row = `| ${entry.code} | repos | ${entry.category} | ${String(entry.retryable)} | ${entry.consequence} | ${entry.remediationHint} | ${entry.projectionClass} | ${entry.summary ?? ""} |`;
      expect(doc.split(row).length - 1, entry.code).toBe(1);
    }
    expect(doc).toContain("The `repos` kind carries exactly the three flat-record-set identities");
  });
});

/**
 * TC-EVT-072 (GH-290) — the error-table delta is exactly +3 rows in one new
 * `events` kind, no delivered row is touched, and the kind resolves by code.
 */
describe("TC-EVT-072 the events kind and its three identities", () => {
  const baseline = JSON.parse(
    readFileSync(join(ROOT, "tests/fixtures/events/error-table-baseline.json"), "utf8"),
  ) as { readonly rows: readonly string[] };
  const events = entries.filter((entry) => entry.domainKind === "events");
  const rowOf = (code: string): ErrorTableEntry => {
    const entry = events.find((candidate) => candidate.code === code);
    if (entry === undefined) throw new Error(`missing events row ${code}`);
    return entry;
  };
  const exitOf = (code: string): number => {
    const resolution = resolveAppErrorCode(code);
    if (!resolution.ok) throw new Error(`${code} did not resolve`);
    return resolution.entry.projectionClass === "user-validation"
      ? 1
      : resolution.entry.projectionClass === "platform-provider"
        ? 2
        : 0;
  };

  test("the events kind carries exactly the three declared rows", () => {
    expect(events.map((entry) => entry.code).sort()).toEqual([
      "events.taxonomy-unavailable",
      "events.topic-unknown",
      "events.verb-unknown",
    ]);
    expect(DOMAIN_KINDS).toContain("events");
  });

  test("each row carries its declared class and projection", () => {
    expect(rowOf("events.topic-unknown")).toMatchObject({
      category: "user",
      retryable: false,
      consequence: "not_landed",
      projectionClass: "user-validation",
    });
    expect(rowOf("events.verb-unknown")).toMatchObject({
      category: "user",
      retryable: false,
      consequence: "not_landed",
      projectionClass: "user-validation",
    });
    expect(rowOf("events.taxonomy-unavailable")).toMatchObject({
      category: "platform",
      retryable: false,
      consequence: "not_landed",
      projectionClass: "platform-provider",
    });
    expect(exitOf("events.topic-unknown")).toBe(1);
    expect(exitOf("events.verb-unknown")).toBe(1);
    expect(exitOf("events.taxonomy-unavailable")).toBe(2);
  });

  test("the delivered rows outside the additive action rows are byte-identical to the captured baseline", () => {
    // GH-287 declares three additive retro rows (D-1/D-2); GH-350 adds three
    // declared provider-policy rows; GH-366 adds three refusal-identity rows
    // and amends the abort and state rows at their delivered values. This
    // oracle pins that no other delivered row moved when they landed.
    const additive = new Set(RETRO_ROWS.slice(4).map(([code]) => code));
    const gh366Additive = new Set([
      "merge.branch-unresolved",
      "merge.request-unresolved",
      "merge.work-item-unresolved",
    ]);
    const gh413Additive = new Set(["dispatch.resume-parked"]);
    // GH-412 adds the three admission/refusal rows; they are declared
    // additive and the captured baseline is never edited for them.
    const gh412Additive = new Set([
      "queue.budget-unmet",
      "queue.sync-budget-exhausted",
      "dispatch.multi-repository-unsupported",
    ]);
    const gh350Additive = new Set([
      "provider.peak.zone-unknown",
      "provider.budget.exceeded",
      "provider.migrate.refused",
    ]);
    // GH-445 adds the landing-subject refusal row; it is declared additive and
    // the captured baseline is never edited for it.
    const gh445Additive = new Set(["merge.landing-subject-unusable"]);
    // GH-426 adds the one not-observed resume refusal row; it is declared
    // additive and the captured baseline is never edited for it.
    const gh426Additive = new Set(["dispatch.resume-not-started"]);
    // GH-496 adds the two delivery-metadata refusal rows; they are declared
    // additive and the captured baseline is never edited for them.
    const gh496Additive = new Set([
      "merge.landing-metadata-divergent",
      "merge.delivery-metadata-unreadable",
    ]);
    // GH-489 adds the two state-service refusal rows; they are declared
    // additive and the captured baseline is never edited for them.
    const gh489Additive = new Set(["state.service.unavailable", "state.service.at-seq"]);
    // GH-490 adds the outbox-full refusal row; it is declared additive and the
    // captured baseline is never edited for it.
    const gh490Additive = new Set(["state.outbox.full"]);
    // GH-439 adds the path-fence refusal row; it is declared additive and the
    // captured baseline is never edited for it.
    const gh439Additive = new Set(["commit.path.hard-locked"]);
    const delivered = entries
      .filter(
        (entry) =>
          entry.domainKind !== "events" &&
          entry.domainKind !== "install" &&
          entry.domainKind !== "change" &&
          entry.domainKind !== "message" &&
          !additive.has(entry.code) &&
          !gh350Additive.has(entry.code) &&
          !gh366Additive.has(entry.code) &&
          !gh413Additive.has(entry.code) &&
          !gh412Additive.has(entry.code) &&
          !gh445Additive.has(entry.code) &&
          !gh426Additive.has(entry.code) &&
          !gh496Additive.has(entry.code) &&
          !gh489Additive.has(entry.code) &&
          !gh490Additive.has(entry.code) &&
          !gh439Additive.has(entry.code),
      )
      .sort((left, right) => (left.code < right.code ? -1 : 1));
    const captured = baseline.rows
      .map((row) => JSON.parse(row) as Record<string, unknown>)
      .sort((left, right) => (String(left.code) < String(right.code) ? -1 : 1));
    expect(delivered).toEqual(captured);
    const retroOnly = entries.filter(
      (entry) => entry.domainKind === "retro" && !additive.has(entry.code),
    );
    expect(retroOnly).toHaveLength(4);
  });

  test("kind-only events lookup finds the three rows and contains on classification", () => {
    const viaKind = entries.filter((entry) => entry.domainKind === "events");
    expect(viaKind).toHaveLength(3);
    expect(classifyThrown({ kind: "events" }).code).toBe(FALLBACK_INTERNAL_CODE);
  });

  test("a delivered identity outside events keeps its own class", () => {
    expect(exitOf("projects.registry-corrupt")).toBe(2);
    expect(exitOf("queue.entry.unobserved")).toBe(1);
    expect(exitOf("state.store.torn")).toBe(2);
  });

  test("the documented table lists each events row exactly once", () => {
    const doc = readFileSync(join(ROOT, "doc/spec/features/feature-result-contract.md"), "utf8");
    for (const entry of events) expect(doc.split(`| ${entry.code} |`).length - 1).toBe(1);
  });
});

/**
 * TC-CEREMONY-049 (GH-296) — two additive `ceremony` identities, one new domain
 * kind, one reserved two-segment allowlist entry, and zero delivered rows
 * changed.
 */
describe("TC-CEREMONY-049 the ceremony kind and its two identities", () => {
  const ceremony = entries.filter((entry) => entry.domainKind === "ceremony");
  const rowOf = (code: string): ErrorTableEntry => {
    const entry = ceremony.find((candidate) => candidate.code === code);
    if (entry === undefined) throw new Error(`missing ceremony row ${code}`);
    return entry;
  };

  test("the kind is declared and carries exactly the two additive rows", () => {
    expect(DOMAIN_KINDS).toContain("ceremony");
    expect(ceremony.map((entry) => entry.code).sort()).toEqual([
      "ceremony.declaration.invalid",
      "ceremony.note-invalid",
    ]);
    expect(entries).toHaveLength(231);
  });

  test("both rows carry the declared class and project to exit 1", () => {
    for (const code of ["ceremony.note-invalid", "ceremony.declaration.invalid"]) {
      expect(rowOf(code)).toMatchObject({
        category: "user",
        retryable: false,
        consequence: "not_landed",
        projectionClass: "user-validation",
      });
      const resolution = resolveAppErrorCode(code);
      expect(resolution.ok).toBe(true);
      if (resolution.ok) expect(resolution.entry.projectionClass).toBe("user-validation");
    }
  });

  test("the two-segment note identity is on the exact allowlist", () => {
    expect(RESERVED_TWO_SEGMENT_CODES.has("ceremony.note-invalid")).toBe(true);
    expect(RESERVED_TWO_SEGMENT_CODES.has("ceremony.declaration.invalid")).toBe(false);
    expect([...RESERVED_TWO_SEGMENT_CODES]).toHaveLength(79);
  });

  test("a kind-only ceremony lookup is contained by fallback.internal", () => {
    expect(classifyThrown({ kind: "ceremony" }).code).toBe(FALLBACK_INTERNAL_CODE);
  });

  test("the documented table carries each ceremony row exactly once", () => {
    const doc = readFileSync(join(ROOT, "doc/spec/features/feature-result-contract.md"), "utf8");
    for (const entry of ceremony) {
      const row = `| ${entry.code} | ceremony | ${entry.category} | ${String(entry.retryable)} | ${entry.consequence} | ${entry.remediationHint} | ${entry.projectionClass} | ${entry.summary ?? ""} |`;
      expect(doc.split(row).length - 1, entry.code).toBe(1);
    }
    expect(doc).toContain(
      "The `ceremony` kind carries exactly the two additive ceremony-runner identities",
    );
    expect(doc).toContain("231 machine identities");
  });
});

/**
 * TC-BOARD-053 — the board kind, its two rows, the exact two-segment allowlist
 * widening, all Appendix D count pins, the repo-wide no-leftover scan, and
 * four-way classifier/check/mirror/carrier agreement (AC-F8-3, DEC-20, C-16).
 *
 * The legacy count tokens are assembled from fragments so this file is itself
 * clean under the repo-wide no-leftover scan it performs.
 */

const LEGACY_TOKENS = [
  // The bare "138" token retired when GH-366 moved the sync-suite arithmetic;
  // the stale-total wording forms for 138 live in LEGACY_ENTRY_138_FORMS below.
  "13" + "7",
  "5" + "3",
  "5" + "2",
  "5" + "5",
  "5" + "4",
  "14" + "0",
  "5" + "6",
  // GH-295 folds the pre-change supervise move tokens into the same scan and
  // GH-299 adds the pre-change delivered-row and allowlist counts its
  // registration moves.
  "14" + "6",
  "14" + "5",
  "14" + "7",
  // The pre-change entry count stays contextual where it is the post-change
  // delivered-row pin, so it is detected only in its entries wording below.
  "6" + "2",
  // GH-349 moves the identity total and the delivered-row count: both
  // pre-change numbers join the full legacy scan, the delivered-row pin is the
  // post-change delivered count, and the post-change total is the live count.
  "14" + "9",
  "14" + "8",
  // GH-346's install rows and GH-349's three additive rows both moved the
  // totals, so the two outgoing pairs join the same full scan.
  // GH-436/GH-426 moved the arithmetic tail and GH-496 moved it again, so the outgoing bare form
  // RETIRES: the number becomes the live arithmetic tail, and its stale-total
  // wordings stay declared in LEGACY_ENTRY_170_FORMS below.
  "16" + "4",
  "16" + "3",
  "15" + "6",
  "15" + "5",
  // GH-366 moves the totals again: the outgoing pair joins the same full scan.
  // The bare "138" form RETIRES from this list in the same commit: the number
  // becomes the sync-suite arithmetic tail, and its stale-total detection moves
  // to the declared wording forms below, which the arithmetic phrase does not
  // contain.
  // GH-426 adds the one not-observed resume refusal and GH-436 the one
  // `change.event.time.forbidden` row, so the bare "169" form RETIRES: the
  // number becomes the sync-suite arithmetic tail
  // (BASELINE_ROWS.length + 197), so a bare token would flag the live
  // arithmetic; its stale-total wordings stay declared in
  // LEGACY_ENTRY_169_FORMS below.
  // The bare "168" form RETIRES in the same way at GH-435: the number becomes
  // the sync-suite arithmetic tail, so a bare
  // token would flag the live arithmetic; its stale delivered-row wordings stay
  // declared in LEGACY_ENTRY_168_FORMS below.
] as const;
const LEGACY_ARITHMETIC = `+ ${"10" + "2"}`;
const LEGACY_ARITHMETIC_PREVIOUS = `+ ${"10" + "6"}`;
const LEGACY_ARITHMETIC_SUPERVISE = `+ ${"11" + "2"}`;
const LEGACY_ARITHMETIC_MOVED = `+ ${"11" + "2"}`;
const LEGACY_ARITHMETIC_MERGED_PREVIOUS = `+ ${"11" + "4"}`;
const LEGACY_ARITHMETIC_MERGED_OTHER = `+ ${"11" + "3"}`;
/** The pre-change delivered-row arithmetic of the sync suite's baseline sum. */
const LEGACY_ARITHMETIC_DELIVERED = `+ ${"11" + "5"}`;
/** The outgoing sync-suite arithmetic base GH-346 moved to the new total. */
const LEGACY_ARITHMETIC_OUTGOING = `+ ${"11" + "5"}`;
/** The outgoing GH-346 arithmetic base (GH-350 moved +130 -> +133). */
const LEGACY_ARITHMETIC_GH346 = `+ ${"13" + "0"}`;
/** The outgoing bases the two merged lines carried before this merge. */
const LEGACY_ARITHMETIC_PRE_MERGE = `+ ${"12" + "2"}`;
const LEGACY_ARITHMETIC_PRE_MERGE_INSTALL = `+ ${"13" + "0"}`;
/** The outgoing GH-350 arithmetic base (the GH-349 merge moved +132 -> +135). */
const LEGACY_ARITHMETIC_PRE_MERGE_GH350 = `+ ${"13" + "3"}`;
/** The outgoing GH-366 arithmetic base (the GH-366 move rotated the tail by three). */
const LEGACY_ARITHMETIC_GH366 = `+ ${"13" + "5"}`;
/** The outgoing arithmetic before GH-413 added the one authorised row. */
const LEGACY_ARITHMETIC_GH413_PREVIOUS = `+ ${"13" + "8"}`;
/** The outgoing GH-434 arithmetic before GH-435 moved the tail from +152 to +168. */
const LEGACY_ARITHMETIC_GH435_PREVIOUS = `+ ${"15" + "2"}`;
/** The pre-change entry-count forms: detected only in their entries wording. */
const LEGACY_ENTRY_146_FORMS = [
  "14" + "6 entries",
  "14" + "6 identities",
  "14" + "6 machine identities",
  "14" + "6 documented",
  "entries).toHaveLength(14" + "6",
] as const;
/** The outgoing identity-total forms the install family retired. */
const LEGACY_ENTRY_149_FORMS = [
  "14" + "9 entries",
  "14" + "9 identities",
  "14" + "9 machine identities",
  "14" + "9 documented",
  "entries).toHaveLength(14" + "9",
  "toHaveLength(14" + "9)",
] as const;
/** The outgoing delivered-row forms the install family retired. */
const LEGACY_ENTRY_148_FORMS = [
  "14" + "8 entries",
  "14" + "8 identities",
  "14" + "8 machine identities",
  "14" + "8 documented",
  "entries).toHaveLength(14" + "8",
] as const;
/** The pre-change delivered-row forms, detected only in their entries wording. */
const LEGACY_ENTRY_152_FORMS = [
  "15" + "2 entries",
  "15" + "2 identities",
  "15" + "2 machine identities",
  "15" + "2 documented",
  "entries).toHaveLength(15" + "2",
] as const;
/**
 * The outgoing identity-total forms the previous arithmetic tail retired. Each entry
 * is a WORDING, so the declared delta line survives while a page or suite states
 * the outgoing total as current.
 */
const LEGACY_ENTRY_170_FORMS = [
  "17" + "0 entries",
  "17" + "0 identities",
  "17" + "0 machine identities",
  "17" + "0 documented",
  "entries).toHaveLength(17" + "0",
  "toBe(17" + "0)",
] as const;
/**
 * The outgoing GH-434 identity-total forms (GH-435 appended the sixteen
 * `change` rows, so 186 -> 205). Each entry is a WORDING, so the declared delta
 * line survives while a page or suite states the outgoing total as current.
 */
const LEGACY_ENTRY_186_FORMS = [
  "18" + "6 entries",
  "18" + "6 identities",
  "18" + "6 machine identities",
  "18" + "6 documented",
  "entries).toHaveLength(18" + "6",
  "toHaveLength(18" + "6)",
  "toBe(18" + "6)",
] as const;
/** The outgoing GH-434 delivered-row forms (185 -> 202). */
const LEGACY_ENTRY_185_FORMS = [
  "18" + "5 delivered",
  "18" + "5 delivered rows",
  "de" + "livered: 18" + "5",
  "toHaveLength(18" + "5",
  "toBe(18" + "5",
  "18" + "6 entries / 18" + "5 delivered",
  "(18" + "6 / 18" + "5",
] as const;
/**
 * The outgoing GH-346 total forms (GH-350 moved 164 -> 167). Each entry is a
 * WORDING, never a bare token, so the declared delta line `164 -> 167` survives
 * the scan while a page or suite still states the outgoing total as current.
 */
const LEGACY_ENTRY_164_FORMS = [
  "16" + "4 entries",
  "16" + "4 identities",
  "16" + "4 machine identities",
  "16" + "4 documented",
  "entries).toHaveLength(16" + "4",
  "toHaveLength(16" + "4",
  "toBe(16" + "4",
  "entries: 16" + "4, documented: 16" + "4",
  "documented: 16" + "4",
  "de" + "livered: 16" + "4",
] as const;
/** The outgoing GH-350 totals (the GH-349 merge moved 167/166 -> 169/168). */
const LEGACY_ENTRY_167_FORMS = [
  "16" + "7 entries",
  "16" + "7 identities",
  "16" + "7 machine identities",
  "16" + "7 documented",
  "entries).toHaveLength(16" + "7",
  "toHaveLength(16" + "7",
  "toBe(16" + "7",
  "entries: 16" + "7, documented: 16" + "7",
  "documented: 16" + "7",
] as const;
const LEGACY_ENTRY_166_FORMS = [
  "16" + "6 delivered",
  "16" + "6 delivered rows",
  "de" + "livered: 16" + "6",
  "toHaveLength(16" + "6",
  "toBe(16" + "6",
  "16" + "7 entries / 16" + "6 delivered",
  "(16" + "7 / 16" + "6",
] as const;
/** The outgoing delivered-row forms (GH-350 moved 163 -> 166). */
const LEGACY_ENTRY_163_FORMS = [
  "16" + "3 delivered",
  "16" + "3 delivered rows",
  "de" + "livered: 16" + "3",
  "toHaveLength(16" + "3",
  "toBe(16" + "3",
  "16" + "4 entries / 16" + "3 delivered",
  "(16" + "4 / 16" + "3",
] as const;
/**
 * The retired 138 total forms (the bare token retired when GH-366's arithmetic
 * tail became `+ 139`; the arithmetic phrase contains none of these wordings).
 */
const LEGACY_ENTRY_138_FORMS = [
  "13" + "8 entries",
  "13" + "8 identities",
  "13" + "8 machine identities",
  "13" + "8 documented",
  "toHaveLength(13" + "8",
  "toBe(13" + "8",
] as const;
/** The outgoing GH-366 totals (GH-366 moved 169/168 -> 173/172). */
const LEGACY_ENTRY_169_FORMS = [
  "16" + "9 entries",
  "16" + "9 identities",
  "16" + "9 machine identities",
  "16" + "9 documented",
  "entries).toHaveLength(16" + "9",
  "toHaveLength(16" + "9",
  "toBe(16" + "9",
  "entries: 16" + "9, documented: 16" + "9",
  "documented: 16" + "9",
] as const;
const LEGACY_ENTRY_168_FORMS = [
  "16" + "8 delivered",
  "16" + "8 delivered rows",
  "de" + "livered: 16" + "8",
  "toHaveLength(16" + "8",
  "toBe(16" + "8",
  "16" + "9 entries / 16" + "8 delivered",
  "(16" + "9 / 16" + "8",
] as const;
/**
 * The outgoing GH-434 totals (185/184 replaced 177/176). Each entry is a
 * WORDING, so the declared delta line survives while a page or suite still
 * states the outgoing total as current; the bare token is never scanned
 * because `GH-177` legitimately carries it.
 */
const LEGACY_ENTRY_177_FORMS = [
  "17" + "7 entries",
  "17" + "7 identities",
  "17" + "7 machine identities",
  "17" + "7 documented",
  "entries).toHaveLength(17" + "7",
  "toHaveLength(17" + "7",
  "toBe(17" + "7",
  "entries: 17" + "7, documented: 17" + "7",
  "documented: 17" + "7",
] as const;
/** The outgoing GH-445 totals (177/176 replaced 176/175; then GH-434 moved them again). */
const LEGACY_ENTRY_176_FORMS = [
  "17" + "6 entries",
  "17" + "6 identities",
  "17" + "6 machine identities",
  "17" + "6 documented",
  "entries).toHaveLength(17" + "6",
  "toBe(17" + "6",
  "entries: 17" + "6, documented: 17" + "6",
  "documented: 17" + "6",
] as const;
const LEGACY_ENTRY_175_FORMS = [
  "17" + "5 delivered",
  "17" + "5 delivered rows",
  "de" + "livered: 17" + "5",
  "toHaveLength(17" + "5",
  "toBe(17" + "5",
  "17" + "6 entries / 17" + "5 delivered",
  "(17" + "6 / 17" + "5",
] as const;
/** The outgoing GH-445 arithmetic base (the row moved the tail to +143). */
const LEGACY_ARITHMETIC_GH445_PREVIOUS = `+ ${"14" + "2"}`;
/** The outgoing arithmetic base GH-434 moved from +143 to +151. */
const LEGACY_ARITHMETIC_GH434_PREVIOUS = `+ ${"14" + "3"}`;
/**
 * The pre-change allowlist forms: the bare number stays valid in unrelated
 * declared bounds, so a stale allowlist size is detected only in its own
 * wording or mirror pin.
 */
const LEGACY_ALLOWLIST_FORMS = [
  ...[
    `${"6"}${"3"}`,
    `${"6"}${"4"}`,
    `${"6"}${"5"}`,
    `${"6"}${"6"}`,
    `${"6"}${"7"}`,
    `${"6"}${"8"}`,
    `${"6"}${"9"}`,
    `${"7"}${"0"}`,
    `${"7"}${"1"}`,
    `${"7"}${"2"}`,
    `${"7"}${"3"}`,
    `${"7"}${"4"}`,
    `${"7"}${"5"}`,
    `${"7"}${"6"}`,
    `${"7"}${"7"}`,
    `${"7"}${"8"}`,
  ].flatMap((count) => [
    `${count} members`,
    `${count}-member`,
    `allowlist of ${count}`,
    `${count} declared identities`,
    `toHaveLength(${count})`,
    `size).toBe(${count})`,
  ]),
] as const;
/** The outgoing GH-426 identity-total forms (205 replaced 202). */
const LEGACY_ENTRY_202_FORMS = [
  "20" + "2 entries",
  "20" + "2 identities",
  "20" + "2 machine identities",
  "20" + "2 documented",
  "entries).toHaveLength(20" + "2",
  "toBe(20" + "2)",
  "entries: 20" + "2, documented: 20" + "2",
  "documented: 20" + "2",
] as const;
/** The outgoing GH-426 delivered-row forms (202 replaced 201). */
const LEGACY_ENTRY_201_FORMS = [
  "20" + "1 delivered",
  "20" + "1 delivered rows",
  "de" + "livered: 20" + "1",
  "toHaveLength(20" + "1",
  "toBe(20" + "1",
  "20" + "2 entries / 20" + "1 delivered",
  "(20" + "2 / 20" + "1",
] as const;
/** The outgoing arithmetic base GH-426 moved from +168 to +169. */
const LEGACY_ARITHMETIC_GH426_PREVIOUS = `+ ${"16" + "8"}`;
/**
 * The outgoing GH-496 totals (204/203 replaced 206/205; the arithmetic tail
 * moved +170 -> +172). Each entry is a WORDING, so the declared delta line
 * survives while a page or suite states the outgoing total as current.
 */
const LEGACY_ENTRY_204_FORMS = [
  "20" + "4 entries",
  "20" + "4 identities",
  "20" + "4 machine identities",
  "20" + "4 documented",
  "entries).toHaveLength(20" + "4",
  "toBe(20" + "4)",
  "entries: 20" + "4, documented: 20" + "4",
  "documented: 20" + "4",
] as const;
const LEGACY_ENTRY_203_FORMS = [
  "20" + "3 delivered",
  "20" + "3 delivered rows",
  "de" + "livered: 20" + "3",
  "toHaveLength(20" + "3",
  "toBe(20" + "3",
  "20" + "4 entries / 20" + "3 delivered",
  "(20" + "4 / 20" + "3",
] as const;
/** The outgoing pre-merge totals: 206/205 replaced 229/228 by the GH-489 merge. */
const LEGACY_ENTRY_206_FORMS = [
  "20" + "6 entries",
  "20" + "6 identities",
  "20" + "6 machine identities",
  "20" + "6 documented",
  "entries).toHaveLength(20" + "6",
  "toBe(20" + "6)",
  "entries: 20" + "6, documented: 20" + "6",
  "documented: 20" + "6",
] as const;
const LEGACY_ENTRY_205_FORMS = [
  "20" + "5 delivered",
  "20" + "5 delivered rows",
  "de" + "livered: 20" + "5",
  "toHaveLength(20" + "5",
  "toBe(20" + "5",
  "20" + "6 entries / 20" + "5 delivered",
  "(20" + "6 / 20" + "5",
] as const;
/** The outgoing arithmetic base the GH-489 merge moved +172 -> +195. */
const LEGACY_ENTRY_229_FORMS = [
  "22" + "9 entries",
  "22" + "9 identities",
  "22" + "9 machine identities",
  "22" + "9 documented",
  "entries).toHaveLength(22" + "9",
  "toBe(22" + "9)",
  "entries: 22" + "9, documented: 22" + "9",
  "documented: 22" + "9",
] as const;
const LEGACY_ENTRY_228_FORMS = [
  "22" + "8 delivered",
  "22" + "8 delivered rows",
  "de" + "livered: 22" + "8",
  "toHaveLength(22" + "8",
  "toBe(22" + "8",
  "22" + "9 entries / 22" + "8 delivered",
  "(22" + "9 / 22" + "8",
] as const;
/** The outgoing arithmetic base GH-544 moved +195 -> +196. */
const LEGACY_ARITHMETIC_GH544_PREVIOUS = `+ ${"19" + "5"}`;
/** The outgoing arithmetic base GH-439 moved +196 -> +197. */
const LEGACY_ARITHMETIC_GH439_PREVIOUS = `+ ${"19" + "6"}`;
/** The outgoing GH-439 totals (230/229 replaced 231/230). */
const LEGACY_ENTRY_230_FORMS = [
  "23" + "0 entries",
  "23" + "0 identities",
  "23" + "0 machine identities",
  "23" + "0 documented",
  "entries).toHaveLength(23" + "0",
  "toBe(23" + "0)",
  "entries: 23" + "0, documented: 23" + "0",
  "documented: 23" + "0",
] as const;
const LEGACY_DELIVERED_229_FORMS = [
  "22" + "9 delivered",
  "22" + "9 delivered rows",
  "de" + "livered: 22" + "9",
  "toHaveLength(22" + "9",
  "toBe(22" + "9",
  "23" + "0 entries / 22" + "9 delivered",
  "(23" + "0 / 22" + "9",
] as const;
const LEGACY_ARITHMETIC_PRE_MERGE_GH489 = `+ ${"17" + "2"}`;
/** The outgoing arithmetic base GH-496 moved +170 -> +172. */
const LEGACY_ARITHMETIC_GH496_PREVIOUS = `+ ${"17" + "0"}`;
/** The outgoing arithmetic base the GH-436/GH-426 merge moved to its previous arithmetic base. */
const LEGACY_ARITHMETIC_PRE_MERGE_GH436 = `+ ${"16" + "9"}`;
const LEGACY_FORM_ALTERNATION = [
  ...LEGACY_ENTRY_146_FORMS,
  ...LEGACY_ENTRY_148_FORMS,
  ...LEGACY_ENTRY_149_FORMS,
  ...LEGACY_ENTRY_152_FORMS,
  ...LEGACY_ENTRY_170_FORMS,
  ...LEGACY_ENTRY_186_FORMS,
  ...LEGACY_ENTRY_185_FORMS,
  ...LEGACY_ENTRY_202_FORMS,
  ...LEGACY_ENTRY_201_FORMS,
  ...LEGACY_ENTRY_204_FORMS,
  ...LEGACY_ENTRY_203_FORMS,
  ...LEGACY_ENTRY_206_FORMS,
  ...LEGACY_ENTRY_205_FORMS,
  ...LEGACY_ENTRY_229_FORMS,
  ...LEGACY_ENTRY_230_FORMS,
  ...LEGACY_DELIVERED_229_FORMS,
  ...LEGACY_ENTRY_228_FORMS,
  ...LEGACY_ENTRY_164_FORMS,
  ...LEGACY_ENTRY_167_FORMS,
  ...LEGACY_ENTRY_166_FORMS,
  ...LEGACY_ENTRY_163_FORMS,
  ...LEGACY_ENTRY_138_FORMS,
  ...LEGACY_ENTRY_169_FORMS,
  ...LEGACY_ENTRY_168_FORMS,
  ...LEGACY_ENTRY_177_FORMS,
  ...LEGACY_ENTRY_176_FORMS,
  ...LEGACY_ENTRY_175_FORMS,
  ...LEGACY_ALLOWLIST_FORMS,
]
  .map((form) => form.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&"))
  .join("|");
const LEGACY_PATTERN = new RegExp(
  `\\b(${LEGACY_TOKENS.join("|")})\\b|\\${LEGACY_ARITHMETIC}|\\${LEGACY_ARITHMETIC_PREVIOUS}|\\${LEGACY_ARITHMETIC_SUPERVISE}|\\${LEGACY_ARITHMETIC_MOVED}|\\${LEGACY_ARITHMETIC_MERGED_PREVIOUS}|\\${LEGACY_ARITHMETIC_MERGED_OTHER}|\\${LEGACY_ARITHMETIC_OUTGOING}|\\${LEGACY_ARITHMETIC_GH346}|\\${LEGACY_ARITHMETIC_PRE_MERGE}|\\${LEGACY_ARITHMETIC_PRE_MERGE_INSTALL}|\\${LEGACY_ARITHMETIC_PRE_MERGE_GH350}|\\${LEGACY_ARITHMETIC_GH366}|\\${LEGACY_ARITHMETIC_GH413_PREVIOUS}|\\${LEGACY_ARITHMETIC_GH445_PREVIOUS}|\\${LEGACY_ARITHMETIC_GH434_PREVIOUS}|\\${LEGACY_ARITHMETIC_GH435_PREVIOUS}|\\${LEGACY_ARITHMETIC_GH426_PREVIOUS}|\\${LEGACY_ARITHMETIC_PRE_MERGE_GH436}|\\${LEGACY_ARITHMETIC_GH496_PREVIOUS}|\\${LEGACY_ARITHMETIC_PRE_MERGE_GH489}|\\${LEGACY_ARITHMETIC_GH544_PREVIOUS}|\\${LEGACY_ARITHMETIC_GH439_PREVIOUS}|${LEGACY_FORM_ALTERNATION}`,
  "u",
);

const APPENDIX_D_FILES = [
  "tests/structure/error-table.test.ts",
  "tests/structure/dispatch-attempts-taxonomy.test.ts",
  "tests/structure/verify-gates-suite-map-contract.test.ts",
  "tests/structure/ceremony-contract.test.ts",
  "tests/behaviour/ceremony-nonregression.test.ts",
  "tests/checks/error-table-sync.test.ts",
  "doc/spec/features/feature-result-contract.md",
  "doc/spec/features/feature-ceremony-runner.md",
  // GH-346's count-bearing-page class: the metrics page and the supervision
  // page restate the same numbers and move in the same edit-set.
  "doc/spec/features/feature-metrics.md",
  "doc/spec/features/feature-supervise.md",
  // GH-350 declares the install-lifecycle page a table-total-only count-bearing
  // page: it restates the total and carries no delivered-rows metric.
  "doc/spec/features/feature-install-lifecycle.md",
] as const;

/**
 * A declared delta line (`163 -> 166`, `+132 → +135`) states a move, not a
 * current value, so it survives the scan in either arrow spelling. The merged
 * legacy set carries both sides' outgoing totals as bare tokens, which is why
 * the exemption is required for a page that records the move as history.
 */
const isDeclaredDelta = (line: string): boolean => /(?:\d|\+)\s*(?:->|→)\s*(?:\d|\+)/u.test(line);

const leftoverPins = (text: string): string[] =>
  text
    .split("\n")
    .map((line, index) => ({ line, number: index + 1 }))
    .filter(({ line }) => !isDeclaredDelta(line) && LEGACY_PATTERN.test(line))
    .map(({ number }) => `line ${String(number)}`);

describe("TC-BOARD-053 board identities and Appendix D", () => {
  test("exactly two board rows under one declared kind", () => {
    const boardRows = (ERROR_TABLE as readonly { domainKind: string; code: string }[]).filter(
      (entry) => entry.domainKind === "board",
    );
    expect(boardRows.map((row) => row.code).sort()).toEqual([
      "board.repository-unknown",
      "board.state-unavailable",
    ]);
    expect([...DOMAIN_KINDS].filter((kind) => kind === "board")).toHaveLength(1);
  });

  test("the closed two-segment allowlist holds exactly 79 members with two board codes, three steer codes, two supervise codes, one metrics code, and three retro codes", () => {
    expect([...RESERVED_TWO_SEGMENT_CODES]).toHaveLength(79);
    const board = [...RESERVED_TWO_SEGMENT_CODES].filter((code) => code.startsWith("board."));
    expect(board.sort()).toEqual(["board.repository-unknown", "board.state-unavailable"]);
  });

  test("a near-miss two-segment or three-segment lookalike is not recognized", () => {
    for (const code of [
      "board.repository-unknowns",
      "board.state",
      "board.state-unavailable.extra",
      "board.other.thing",
    ]) {
      expect(resolveAppErrorCode(code).ok, code).toBe(false);
    }
    expect(resolveAppErrorCode("board.repository-unknown").ok).toBe(true);
    expect(resolveAppErrorCode("board.state-unavailable").ok).toBe(true);
  });

  test("the four surfaces agree on 231 entries / 230 delivered / 79 allowlist / 2 board / 3 steer / 2 supervise / 1 metrics / 3 retro / and 173 documented", () => {
    const tableEntries = ERROR_TABLE as readonly { domainKind: string }[];
    expect(tableEntries).toHaveLength(231);
    const delivered = tableEntries.filter((entry) => entry.domainKind !== "spend");
    expect(delivered).toHaveLength(230);
    expect(tableEntries.filter((entry) => entry.domainKind === "board")).toHaveLength(2);
    expect(tableEntries.filter((entry) => entry.domainKind === "steer")).toHaveLength(3);
    expect(tableEntries.filter((entry) => entry.domainKind === "supervise")).toHaveLength(2);
    expect(tableEntries.filter((entry) => entry.domainKind === "metrics")).toHaveLength(1);
    expect([...RESERVED_TWO_SEGMENT_CODES]).toHaveLength(79);
    const carrier = readFileSync(
      join(ROOT, "doc/spec/features/feature-result-contract.md"),
      "utf8",
    );
    expect(carrier).toContain("231 machine identities");
    expect(carrier).toContain("the same 231 identities");
    expect(carrier).toContain("exact two-segment allowlist of 79 declared identities");
  });

  test("the repo-wide no-leftover scan reports no legacy count pin across the declared files", () => {
    for (const file of APPENDIX_D_FILES) {
      const text = readFileSync(join(ROOT, file), "utf8");
      expect(leftoverPins(text), file).toEqual([]);
      expect(text).not.toContain(`BASELINE_ROWS.length ${LEGACY_ARITHMETIC}`);
      expect(text).not.toContain(`BASELINE_ROWS.length ${LEGACY_ARITHMETIC_OUTGOING}`);
      expect(text).not.toContain(`BASELINE_ROWS.length ${LEGACY_ARITHMETIC_GH346}`);
      expect(text).not.toContain(`BASELINE_ROWS.length ${LEGACY_ARITHMETIC_GH366}`);
    }
  });

  test("mutation arms E and F: a stale non-mirror site or drifted mirror is detected", () => {
    // Arm E: a stale non-mirror site is caught by the scan.
    expect(leftoverPins(` * the registry stays at ${"17"}0 identities`)).toEqual(["line 1"]);
    expect(leftoverPins(`green at ${"16"}7 entries`)).toEqual(["line 1"]);
    expect(leftoverPins(`green at ${"13"}7 entries`)).toEqual(["line 1"]);
    expect(leftoverPins(`at ${"13"}8 identities`)).toEqual(["line 1"]);
    expect(leftoverPins(`toEqual(BASELINE_ROWS.length ${LEGACY_ARITHMETIC})`)).toEqual(["line 1"]);
    // Arm F: a mirror drift (allowlist back to an old size, or an entry pin) is caught.
    expect(leftoverPins(`toHaveLength(${"5"}3);`)).toEqual(["line 1"]);
    expect(leftoverPins(`toHaveLength(${"5"}4);`)).toEqual(["line 1"]);
    expect(leftoverPins(`toHaveLength(${"5"}5);`)).toEqual(["line 1"]);
    expect(leftoverPins(`toHaveLength(${"16"}${"7"});`)).toEqual(["line 1"]);
  });
});

/**
 * TC-STEER-074/075/076 (GH-298) — the `steer` kind, its three exact identities,
 * the declared allowlist widening, every Appendix D count pin,
 * the no-leftover scan, and four-way classifier/sync/mirror/carrier agreement.
 */
describe("TC-STEER-074/075/076 the steer kind and its three identities", () => {
  const steerRows = entries.filter((entry) => entry.domainKind === "steer");
  const rowOf = (code: string): ErrorTableEntry => {
    const row = steerRows.find((candidate) => candidate.code === code);
    if (row === undefined) throw new Error(`missing steer row ${code}`);
    return row;
  };

  test("exactly three rows carry the declared category, consequence, and projection", () => {
    expect(DOMAIN_KINDS).toContain("steer");
    expect(steerRows.map((entry) => entry.code).sort()).toEqual([
      "steer.credential-value-rejected",
      "steer.queue-unavailable",
      "steer.unknown-id",
    ]);
    expect(rowOf("steer.unknown-id")).toMatchObject({
      category: "user",
      retryable: false,
      consequence: "not_landed",
      projectionClass: "user-validation",
    });
    expect(rowOf("steer.credential-value-rejected")).toMatchObject({
      category: "user",
      retryable: false,
      consequence: "not_landed",
      projectionClass: "user-validation",
    });
    expect(rowOf("steer.queue-unavailable")).toMatchObject({
      category: "platform",
      retryable: false,
      consequence: "not_landed",
      projectionClass: "platform-provider",
    });
    for (const code of [
      "steer.unknown-id",
      "steer.credential-value-rejected",
      "steer.queue-unavailable",
    ]) {
      expect(resolveAppErrorCode(code)).toEqual({ ok: true, entry: rowOf(code) });
      expect(classifyThrown({ kind: "steer", code })).toEqual(rowOf(code));
    }
  });

  test("the entry and delivered counts moved exactly once and no delivered row changed", () => {
    expect(entries).toHaveLength(231);
    expect(entries.filter((entry) => entry.domainKind !== "spend")).toHaveLength(230);
    expect(entries.filter((entry) => entry.domainKind === "board")).toHaveLength(2);
    expect(entries.filter((entry) => entry.domainKind === "ceremony")).toHaveLength(2);
    expect(entries.filter((entry) => entry.domainKind === "steer")).toHaveLength(3);
    expect(entries.find((entry) => entry.code === "board.repository-unknown")?.category).toBe(
      "user",
    );
    expect(entries.find((entry) => entry.code === "ceremony.note-invalid")?.projectionClass).toBe(
      "user-validation",
    );
  });

  test("the closed allowlist is exactly 79 members including the three steer, two supervise, one metrics, and three retro codes", () => {
    expect([...RESERVED_TWO_SEGMENT_CODES]).toHaveLength(79);
    const steer = [...RESERVED_TWO_SEGMENT_CODES].filter((code) => code.startsWith("steer."));
    expect(steer.sort()).toEqual([
      "steer.credential-value-rejected",
      "steer.queue-unavailable",
      "steer.unknown-id",
    ]);
    expect(
      [...RESERVED_TWO_SEGMENT_CODES].filter((code) => code.startsWith("board.")),
    ).toHaveLength(2);
  });

  test("near-miss steer lookalikes are rejected, never family-matched", () => {
    for (const code of [
      "steer.unknown-ids",
      "steer.queue",
      "steer.state-unavailable",
      "steer.credential-value-rejected.extra",
      "steer.a.b",
    ]) {
      expect(resolveAppErrorCode(code).ok, code).toBe(false);
      expect(classifyThrown({ kind: "steer", code }).code, code).toBe(FALLBACK_INTERNAL_CODE);
    }
    expect(() => classifyDomainKind("steer")).toThrow();
  });

  test("the carrier documents the three rows and the moved counts", () => {
    const doc = readFileSync(join(ROOT, "doc/spec/features/feature-result-contract.md"), "utf8");
    for (const entry of steerRows) {
      const row = `| ${entry.code} | steer | ${entry.category} | ${String(entry.retryable)} | ${entry.consequence} | ${entry.remediationHint} | ${entry.projectionClass} | ${entry.summary ?? ""} |`;
      expect(doc.split(row).length - 1, entry.code).toBe(1);
    }
    expect(doc).toContain("The `steer` kind carries exactly the three steering identities");
    expect(doc).toContain("231 machine identities");
    expect(doc).toContain("the same 231 identities");
    expect(doc).toContain("exact two-segment allowlist of 79 declared identities");
  });

  test("four surfaces agree on the same tuple read from one tree", async () => {
    const { runSyncCheck } = await import("../../scripts/checks/error-table-sync");
    const result = await runSyncCheck({ root: ROOT });
    expect(result.failures).toEqual([]);
    const tuple = {
      entries: result.counts.sourceEntries,
      documented: result.counts.documentedRows,
      deliverd: entries.filter((entry) => entry.domainKind !== "spend").length,
      allowlist: RESERVED_TWO_SEGMENT_CODES.size,
      board: entries.filter((entry) => entry.domainKind === "board").length,
      steer: entries.filter((entry) => entry.domainKind === "steer").length,
      metrics: entries.filter((entry) => entry.domainKind === "metrics").length,
    };
    expect(tuple).toEqual({
      entries: 231,
      documented: 231,
      deliverd: 230,
      allowlist: 79,
      board: 2,
      steer: 3,
      metrics: 1,
    });
  });
});

/**
 * TC-METRICS-090/091/092 — the metrics registration is exactly one row, the
 * allowlist widens by exactly one declared code, every Appendix D site moved in
 * the same commit, and the four surfaces read one tuple from one tree.
 */
describe("TC-METRICS-090 the metrics kind and its one row", () => {
  const METRICS_CODE = "metrics.baseline-unreadable";
  const metricsRows = entries.filter((entry) => entry.domainKind === "metrics");

  test("DOMAIN_KINDS declares metrics once and the kind carries exactly one row", () => {
    expect((DOMAIN_KINDS as readonly string[]).filter((kind) => kind === "metrics")).toHaveLength(
      1,
    );
    expect(metricsRows).toHaveLength(1);
    expect(metricsRows[0]?.code).toBe(METRICS_CODE);
  });

  test("the row carries the declared class fields and projects platform-provider", () => {
    expect(metricsRows[0]).toMatchObject({
      domainKind: "metrics",
      category: "platform",
      retryable: false,
      consequence: "not_landed",
      projectionClass: "platform-provider",
    });
    expect(metricsRows[0]?.summary ?? "").toContain("baseline");
  });

  test("the identity resolves by exact code and through classification", () => {
    const resolved = resolveAppErrorCode(METRICS_CODE);
    expect(resolved.ok).toBe(true);
    expect(resolved.ok ? resolved.entry : undefined).toEqual(metricsRows[0]);
    expect(classifyThrown({ kind: "metrics", code: METRICS_CODE })).toEqual(metricsRows[0]);
  });

  test("the entry and delivered-row counts moved and every other kind is unchanged", () => {
    expect(entries).toHaveLength(231);
    expect(entries.filter((entry) => entry.domainKind !== "spend")).toHaveLength(230);
    expect(entries.filter((entry) => entry.domainKind === "board")).toHaveLength(2);
    expect(entries.filter((entry) => entry.domainKind === "steer")).toHaveLength(3);
    expect(entries.filter((entry) => entry.domainKind === "retro")).toHaveLength(7);
    expect(entries.filter((entry) => entry.domainKind === "ceremony")).toHaveLength(2);
    expect(entries.filter((entry) => entry.domainKind === "spend")).toHaveLength(1);
  });

  test("the carrier documents the row and the moved totals", () => {
    const doc = readFileSync(join(ROOT, "doc/spec/features/feature-result-contract.md"), "utf8");
    const row = metricsRows[0];
    if (row === undefined) throw new Error("metrics row missing");
    const documented = `| ${row.code} | metrics | ${row.category} | ${String(row.retryable)} | ${row.consequence} | ${row.remediationHint} | ${row.projectionClass} | ${row.summary ?? ""} |`;
    expect(doc.split(documented).length - 1).toBe(1);
    expect(doc).toContain("231 machine identities");
    expect(doc).toContain("the same 231 identities");
    expect(doc).toContain("exact two-segment allowlist of 79 declared identities");
  });
});

describe("TC-METRICS-091 the allowlist widens by exactly one declared code", () => {
  const METRICS_CODE = "metrics.baseline-unreadable";

  test("the mirror allowlist has 79 members and exactly one metrics code", () => {
    expect(RESERVED_TWO_SEGMENT_CODES.size).toBe(79);
    const metricsCodes = [...RESERVED_TWO_SEGMENT_CODES].filter((code) =>
      code.startsWith("metrics."),
    );
    expect(metricsCodes).toEqual([METRICS_CODE]);
  });

  test("near-miss metrics lookalikes are rejected, never family-matched", () => {
    for (const code of [
      "metrics.baseline-unreadable.extra",
      "metrics.baseline",
      "metrics.unreadable",
      "metrics.baseline-unreadables",
      "metrics.a.b",
      "metrics.baseline-unreadablex",
    ]) {
      expect(resolveAppErrorCode(code).ok, code).toBe(false);
      expect(classifyThrown({ kind: "metrics", code }).code, code).toBe(FALLBACK_INTERNAL_CODE);
    }
  });

  test("kind-only metrics lookup is contained by fallback.internal", () => {
    expect(() => classifyDomainKind("metrics")).toThrow();
    expect(classifyThrown({ kind: "metrics" }).code).toBe(FALLBACK_INTERNAL_CODE);
  });

  test("no checker carries a metrics prefix rule", () => {
    const prefix = `metrics${"."}`;
    const sync = readFileSync(join(ROOT, "scripts/checks/error-table-sync.ts"), "utf8");
    expect(sync).not.toContain(`${prefix}*`);
    expect(sync).not.toContain(`/^${prefix}/`);
    expect(sync).not.toContain(`startsWith("${prefix}")`);
    // The mirror's exact-set membership is asserted above; the only admitted
    // metrics member is the single declared code.
    expect([...RESERVED_TWO_SEGMENT_CODES].filter((code) => code.startsWith(prefix))).toEqual([
      METRICS_CODE,
    ]);
  });
});

describe("TC-METRICS-092 every Appendix D site moved and four surfaces agree", () => {
  test("both allowlist copies are set-equal and hold the moved arithmetic", async () => {
    const { runSyncCheck } = await import("../../scripts/checks/error-table-sync");
    const result = await runSyncCheck({ root: ROOT });
    expect(result.failures).toEqual([]);
    expect(result.counts.sourceEntries).toBe(231);
    expect(result.counts.documentedRows).toBe(231);
    expect(RESERVED_TWO_SEGMENT_CODES.size).toBe(79);
    const syncSource = readFileSync(join(ROOT, "scripts/checks/error-table-sync.ts"), "utf8");
    expect(syncSource).toContain('"metrics.baseline-unreadable"');
    expect(syncSource).not.toContain(`metrics${"."}*`);
  });

  test("the repo-wide no-leftover scan is clean across every Appendix D file", () => {
    for (const file of APPENDIX_D_FILES) {
      const text = readFileSync(join(ROOT, file), "utf8");
      expect(leftoverPins(text), file).toEqual([]);
      expect(text, file).not.toContain(`BASELINE_ROWS.length ${LEGACY_ARITHMETIC_MOVED}`);
    }
  });

  test("the scan's detection power is proven on planted stale lines", () => {
    expect(leftoverPins(`expect(entries).toHaveLength(${"14"}${"6"});`)).toEqual(["line 1"]);
    expect(leftoverPins(`the registry holds ${"14"}${"6"}${" "}entries`)).toEqual(["line 1"]);
    expect(leftoverPins(`expect(delivered).toHaveLength(${"14"}${"5"});`)).toEqual(["line 1"]);
    expect(leftoverPins(`toHaveLength(${"6"}${"2"});`)).toEqual(["line 1"]);
    expect(leftoverPins(`toEqual(BASELINE_ROWS.length ${LEGACY_ARITHMETIC_MOVED});`)).toEqual([
      "line 1",
    ]);
    expect(leftoverPins(`the table declares ${"14"}${"6"} machine identities`)).toEqual(["line 1"]);
  });

  test("the four surfaces agree on the post-change tuple read from one tree", async () => {
    const { runSyncCheck } = await import("../../scripts/checks/error-table-sync");
    const result = await runSyncCheck({ root: ROOT });
    const tuple = {
      entries: result.counts.sourceEntries,
      documented: result.counts.documentedRows,
      delivered: entries.filter((entry) => entry.domainKind !== "spend").length,
      allowlist: RESERVED_TWO_SEGMENT_CODES.size,
      metrics: entries.filter((entry) => entry.domainKind === "metrics").length,
    };
    expect(tuple).toEqual({
      entries: 231,
      documented: 231,
      delivered: 230,
      allowlist: 79,
      metrics: 1,
    });
  });
});

/**
 * TC-SYNC-001 — the identity total moves on both tables and all seven pin sites
 * together, the legacy-token scan admits the pre-change numbers with two
 * planted-stale controls, `PM_NOTES_LINT_CODES` stays five, and the two
 * identity-count pages carry the moved numbers (AC-F2-5, DM-2, DM-8, NFR-6).
 *
 * The operation-count pages belong to TC-SYNC-010 (the documentation phase) and
 * the delivered-check-bound reference-behavior table to TC-SYNC-009 (the
 * milestone phase), so this case names neither.
 */
const IDENTITY_TOTAL = 231;
const DELIVERED_TOTAL = 230;
const ALLOWLIST_TOTAL = 79;
/** The live sync-suite arithmetic; the pre-change form is a legacy token. */
const LIVE_ARITHMETIC = `+ ${"19" + "7"}`;
/** The same arithmetic as the pages spell it inside a slash-separated tuple. */
const LIVE_ARITHMETIC_COMPACT = `+${"19" + "7"}`;
/** The pre-change values, assembled so this file is clean under its own scan. */
const STALE_TOTAL = `${"16"}${"4"}`;
const STALE_DELIVERED = `${"16"}${"3"}`;
const STALE_TOTAL_GH349 = `${"15"}${"6"}`;
const STALE_DELIVERED_GH349 = `${"15"}${"5"}`;
const STALE_TOTAL_GH366 = `${"16"}${"9"}`;
const STALE_DELIVERED_GH366 = `${"16"}${"8"}`;
const STALE_TOTAL_GH445 = `${"17"}${"6"}`;
const STALE_DELIVERED_GH445 = `${"17"}${"5"}`;
const STALE_ALLOWLIST_GH445 = `${"7"}${"5"}`;
const STALE_ARITHMETIC_GH445 = `+ ${"14"}${"2"}`;
/** The GH-434 outgoing pair and arithmetic GH-435 moved (186/185/+152). */
const STALE_TOTAL_GH434 = `${"18"}${"6"}`;
const STALE_DELIVERED_GH434 = `${"18"}${"5"}`;
const STALE_ARITHMETIC_GH434 = LEGACY_ARITHMETIC_GH435_PREVIOUS;

const IDENTITY_PIN_SITES = [
  "tests/checks/error-table-sync.test.ts",
  "tests/checks/supervision-error-socialization.test.ts",
  "tests/structure/error-table.test.ts",
  "tests/structure/dispatch-attempts-taxonomy.test.ts",
  "tests/structure/verify-gates-suite-map-contract.test.ts",
  "tests/structure/ceremony-contract.test.ts",
  "tests/behaviour/ceremony-nonregression.test.ts",
] as const;

const IDENTITY_COUNT_PAGES = [
  "doc/spec/features/feature-metrics.md",
  "doc/spec/features/feature-ceremony-runner.md",
] as const;

/** The three GH-349 additive rows: two `merge` identities and one cross-surface `lint`. */
const ADDITIVE_ROWS = [
  ["merge.sync-required", "merge"],
  ["merge.mergeability-unknown", "merge"],
  ["lint.phases.divergent", "lint"],
] as const;

/** The three GH-366 additive refusal-identity rows (all exact two-segment codes). */
const GH366_ADDITIVE_ROWS = [
  ["merge.branch-unresolved", "merge"],
  ["merge.request-unresolved", "merge"],
  ["merge.work-item-unresolved", "merge"],
] as const;

/** The delivered merge rows that stay declared verbatim. */
const DELIVERED_MERGE_ROWS = [
  "merge.gates-stale",
  "merge.waiver-unauthorized",
  "merge.owner-gate-override-without-waiver",
  "merge.rebase-conflict",
  "merge.state-unverified",
  "merge.landing-unverified",
  "merge.transaction-aborted",
] as const;

/** One temp-tree copy for the both-direction sync controls. */
const makeSyncRoot = (edit?: (root: string) => void): string => {
  const root = mkdtempSync(join(tmpdir(), "gh349-sync-"));
  cpSync(join(ROOT, CONTRACTS_DIR), join(root, CONTRACTS_DIR), { recursive: true });
  cpSync(join(ROOT, "packages/cli/src"), join(root, "packages/cli/src"), { recursive: true });
  cpSync(join(ROOT, "tests/fixtures/result"), join(root, "tests/fixtures/result"), {
    recursive: true,
  });
  mkdirSync(join(root, "doc/spec/features"), { recursive: true });
  cpSync(join(ROOT, "doc/spec/features/feature-result-contract.md"), join(root, DOC_PATH));
  edit?.(root);
  return root;
};

const SYNCS = (root: string): Promise<{ failures: readonly string[]; counts: unknown }> =>
  import("../../scripts/checks/error-table-sync").then((module) => module.runSyncCheck({ root }));

const DOC_PATH = "doc/spec/features/feature-result-contract.md";

describe("TC-SYNC-001 the identity total moves to 231 with the merged additive rows", () => {
  test("both tables agree at 231 and the delta is exactly the merged additive rows", async () => {
    const result = await SYNCS(ROOT);
    expect(result.failures).toEqual([]);
    const counts = result.counts as { sourceEntries: number; documentedRows: number };
    expect(counts.sourceEntries).toBe(IDENTITY_TOTAL);
    expect(counts.documentedRows).toBe(IDENTITY_TOTAL);

    const doc = readFileSync(join(ROOT, DOC_PATH), "utf8");
    for (const [code, kind] of ADDITIVE_ROWS) {
      const machine = entries.filter((entry) => entry.code === code);
      expect(machine, code).toHaveLength(1);
      expect(machine[0]?.domainKind, code).toBe(kind);
      expect(doc.split(`| ${code} |`).length - 1, code).toBe(1);
    }
    // The delivered merge rows are not removed, retyped, or reworded.
    for (const code of DELIVERED_MERGE_ROWS) {
      expect(
        entries.filter((entry) => entry.code === code),
        code,
      ).toHaveLength(1);
    }
    expect(entries.filter((entry) => entry.domainKind === "merge")).toHaveLength(15);
    expect(entries.filter((entry) => entry.domainKind === "lint")).toHaveLength(7);
  });

  test("the family declarations are unchanged: no pattern widening", () => {
    const families = ERROR_TABLE_FAMILIES as readonly {
      template: string;
      slotPrefix: string;
      slotSuffix: string;
    }[];
    expect(families.map((family) => family.template)).toEqual([
      "merge.gate.<gate-id>.failed",
      "closeout.step.<id>.failed",
    ]);
    expect(families[0]).toMatchObject({
      slotPrefix: "merge.gate.",
      slotSuffix: ".failed",
    });
    // The two additive rows are exact declared codes, never family instances.
    for (const [code] of ADDITIVE_ROWS) {
      expect(families.some((family) => code.startsWith(family.slotPrefix))).toBe(false);
    }
  });

  test("the added merge rows are exact two-segment allowlist members", () => {
    expect(RESERVED_TWO_SEGMENT_CODES.has("merge.sync-required")).toBe(true);
    expect(RESERVED_TWO_SEGMENT_CODES.has("merge.mergeability-unknown")).toBe(true);
    for (const [code] of GH366_ADDITIVE_ROWS) {
      expect(RESERVED_TWO_SEGMENT_CODES.has(code), code).toBe(true);
    }
    const mergeAllowlist = [...RESERVED_TWO_SEGMENT_CODES]
      .filter((code) => code.startsWith("merge."))
      .sort();
    expect(mergeAllowlist).toEqual(
      [
        ...DELIVERED_MERGE_ROWS,
        "merge.sync-required",
        "merge.mergeability-unknown",
        ...GH366_ADDITIVE_ROWS.map(([code]) => code),
        "merge.landing-subject-unusable",
        "merge.landing-metadata-divergent",
        "merge.delivery-metadata-unreadable",
      ].sort(),
    );
    expect(RESERVED_TWO_SEGMENT_CODES.size).toBe(ALLOWLIST_TOTAL);
  });
});

describe("TC-SYNC-001 all seven pin sites carry 231 and none carries the stale total", () => {
  test("every pin site reads 231 and no pre-change count survives", () => {
    for (const site of IDENTITY_PIN_SITES) {
      const text = readFileSync(join(ROOT, site), "utf8");
      expect(text, site).toContain(String(IDENTITY_TOTAL));
      expect(leftoverPins(text), site).toEqual([]);
    }
  });

  test("the delivered-row pin is 230 on the surface that states it", () => {
    const text = readFileSync(join(ROOT, "tests/structure/error-table.test.ts"), "utf8");
    expect(text).toContain(String(DELIVERED_TOTAL));
    expect(entries.filter((entry) => entry.domainKind !== "spend")).toHaveLength(DELIVERED_TOTAL);
  });

  test("the two identity-count pages carry the moved numbers and no stale one", () => {
    const [metricsPage, ceremonyPage] = IDENTITY_COUNT_PAGES;
    const metrics = readFileSync(join(ROOT, metricsPage), "utf8");
    expect(metrics).toContain(
      `${IDENTITY_TOTAL} entries, ${DELIVERED_TOTAL} delivered rows, and ${ALLOWLIST_TOTAL} allowlisted two-segment codes`,
    );
    expect(metrics).toContain(`BASELINE_ROWS.length ${LIVE_ARITHMETIC}`);
    expect(metrics).toContain(
      `${IDENTITY_TOTAL} entries / ${DELIVERED_TOTAL} delivered / ${ALLOWLIST_TOTAL} allowlist / ${LIVE_ARITHMETIC_COMPACT}`,
    );
    expect(metrics).toContain(
      `${IDENTITY_TOTAL} / ${DELIVERED_TOTAL} / ${ALLOWLIST_TOTAL} / ${LIVE_ARITHMETIC_COMPACT}`,
    );
    expect(metrics, metricsPage).not.toContain(`${STALE_TOTAL} entries`);
    expect(metrics, metricsPage).not.toContain(`${STALE_DELIVERED} delivered`);

    const ceremony = readFileSync(join(ROOT, ceremonyPage), "utf8");
    expect(ceremony.split(`${IDENTITY_TOTAL} identities`).length - 1).toBe(3);
    expect(ceremony.split(`${ALLOWLIST_TOTAL}-entry`).length - 1).toBe(3);
    expect(ceremony, ceremonyPage).not.toContain(`${STALE_TOTAL} identities`);
  });
});

describe("TC-SYNC-001 the legacy-token set admits the pre-change numbers, non-vacuously", () => {
  test("a stale total, a stale delivered count and stale arithmetic are each detected", () => {
    // Planted controls: each pre-change number must be caught by name.
    expect(leftoverPins(`expect(entries).toHaveLength(${STALE_TOTAL});`)).toEqual(["line 1"]);
    expect(leftoverPins(`expect(delivered).toHaveLength(${STALE_DELIVERED});`)).toEqual(["line 1"]);
    expect(leftoverPins(`toEqual(BASELINE_ROWS.length ${LEGACY_ARITHMETIC_DELIVERED});`)).toEqual([
      "line 1",
    ]);
    expect(leftoverPins(`the registry holds ${STALE_TOTAL} identities`)).toEqual(["line 1"]);
    // Both merged lines' outgoing pairs are caught by name too.
    expect(leftoverPins(`the registry holds ${STALE_TOTAL_GH349} identities`)).toEqual(["line 1"]);
    expect(leftoverPins(`expect(delivered).toHaveLength(${STALE_DELIVERED_GH349});`)).toEqual([
      "line 1",
    ]);
    expect(leftoverPins(`toEqual(BASELINE_ROWS.length ${LEGACY_ARITHMETIC_PRE_MERGE})`)).toEqual([
      "line 1",
    ]);
    expect(
      leftoverPins(`toEqual(BASELINE_ROWS.length ${LEGACY_ARITHMETIC_PRE_MERGE_INSTALL})`),
    ).toEqual(["line 1"]);
    expect(leftoverPins(`an allowlist of ${"6"}${"6"} declared identities`)).toEqual(["line 1"]);
    expect(
      leftoverPins(`an allowlist of ${String(ALLOWLIST_TOTAL - 1)} declared identities`),
    ).toEqual(["line 1"]);
    // The GH-434 outgoing pair and its outgoing arithmetic are caught by name.
    expect(leftoverPins(`expect(entries).toHaveLength(${STALE_TOTAL_GH434});`)).toEqual(["line 1"]);
    expect(leftoverPins(`expect(delivered).toHaveLength(${STALE_DELIVERED_GH434});`)).toEqual([
      "line 1",
    ]);
    expect(leftoverPins(`the table declares ${STALE_TOTAL_GH434} machine identities`)).toEqual([
      "line 1",
    ]);
    expect(leftoverPins(`toEqual(BASELINE_ROWS.length ${STALE_ARITHMETIC_GH434})`)).toEqual([
      "line 1",
    ]);
    // The GH-366 outgoing pair and its outgoing arithmetic are caught by name.
    expect(leftoverPins(`the registry holds ${STALE_TOTAL_GH366} identities`)).toEqual(["line 1"]);
    expect(leftoverPins(`expect(delivered).toHaveLength(${STALE_DELIVERED_GH366});`)).toEqual([
      "line 1",
    ]);
    expect(leftoverPins(`toEqual(BASELINE_ROWS.length ${LEGACY_ARITHMETIC_GH366})`)).toEqual([
      "line 1",
    ]);
    expect(leftoverPins(`the table declares 13${"8"} machine identities`)).toEqual(["line 1"]);
  });

  test("the live total, the delivered-row pin and the live arithmetic are not legacy tokens", () => {
    expect(leftoverPins(`expect(entries).toHaveLength(${String(IDENTITY_TOTAL)});`)).toEqual([]);
    expect(leftoverPins(`expect(delivered).toHaveLength(${String(DELIVERED_TOTAL)});`)).toEqual([]);
    expect(leftoverPins(`toEqual(BASELINE_ROWS.length ${LIVE_ARITHMETIC});`)).toEqual([]);
  });

  test("the scan is clean across every declared file and the extension is present", () => {
    for (const file of APPENDIX_D_FILES) {
      const text = readFileSync(join(ROOT, file), "utf8");
      expect(leftoverPins(text), file).toEqual([]);
    }
    const scanSource = readFileSync(join(ROOT, "tests/structure/error-table.test.ts"), "utf8");
    expect(scanSource).toContain('"14" + "9"');
    expect(scanSource).toContain('"14" + "8"');
    expect(scanSource).toContain('"18" + "6"');
    expect(scanSource).toContain('"18" + "5"');
    expect(scanSource).toContain("LEGACY_ARITHMETIC_DELIVERED");
    expect(scanSource).toContain("LEGACY_ARITHMETIC_GH435_PREVIOUS");
  });
});

describe("TC-SYNC-001 the lint row set moves while PM_NOTES_LINT_CODES stays five", () => {
  test("the pm-notes-only constant keeps exactly five members", () => {
    expect([...PM_NOTES_LINT_CODES]).toHaveLength(5);
    expect([...PM_NOTES_LINT_CODES]).not.toContain("lint.phases.divergent");
    for (const code of PM_NOTES_LINT_CODES) {
      expect(
        entries.filter((entry) => entry.code === code),
        code,
      ).toHaveLength(1);
    }
  });

  test("the documented pm-notes set reads six and the machine lint rows seven", () => {
    const doc = readFileSync(join(ROOT, DOC_PATH), "utf8");
    for (const code of [...PM_NOTES_LINT_CODES, "lint.phases.divergent"]) {
      expect(doc.split(`| ${code} |`).length - 1, code).toBe(1);
    }
    expect(doc).toContain("carries the six pm-notes lint identities");
    expect(entries.filter((entry) => entry.domainKind === "lint")).toHaveLength(7);
  });
});

describe("TC-SYNC-001 both sync directions fail naming the code and the side", () => {
  test("dropping the machine divergence row fails documented-to-machine", async () => {
    const root = makeSyncRoot((directory) => {
      const path = join(directory, CONTRACTS_DIR, "error-table.ts");
      const text = readFileSync(path, "utf8");
      const start = text.indexOf('    code: "lint.phases.divergent",');
      if (start === -1) throw new Error("divergence row is missing");
      const end = text.indexOf("\n  },\n", start);
      writeFileSync(path, `${text.slice(0, start)}${text.slice(end + 3)}`);
    });
    try {
      const result = await SYNCS(root);
      expect(result.failures.join("\n")).toContain(
        "documented code lint.phases.divergent has no source entry",
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("dropping a merge row from the documented table fails machine-to-documented", async () => {
    const root = makeSyncRoot((directory) => {
      const path = join(directory, DOC_PATH);
      const text = readFileSync(path, "utf8");
      const line = text
        .split("\n")
        .find((candidate) => candidate.startsWith("| merge.sync-required |"));
      if (line === undefined) throw new Error("documented merge row is missing");
      writeFileSync(path, text.replace(`${line}\n`, ""));
    });
    try {
      const result = await SYNCS(root);
      expect(result.failures.join("\n")).toContain(
        "source entry merge.sync-required is undocumented",
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

/**
 * TC-HARNESS-035 — the four new pre-session harness refusal identities: one row
 * each, the delivered nine untouched, no telemetry-absence identity anywhere,
 * and no code for the unassigned named agent (it reuses the delivered
 * `provider.profile.invalid`).
 */
describe("TC-HARNESS-035 GH-335 harness refusal identities", () => {
  const GH335_ROWS: readonly (readonly [string, string, string])[] = [
    [
      "harness.version.unsupported",
      "Declare harness.versionWindow in the repository-local configuration overlay, or install a harness line inside the effective window, then retry the dispatch.",
      "The installed harness version is outside the supported window.",
    ],
    [
      "harness.version.unknown",
      "Verify the harness answers its version surface with the declared product line, then retry the dispatch; no version was fabricated.",
      "The installed harness version could not be determined.",
    ],
    [
      "harness.mode.unavailable",
      "Set the harness mode to a supported mode (managed-background-service or per-invocation-private-server) or unset it, then retry the dispatch; no runtime fallback is applied.",
      "The requested harness integration mode is not a supported mode.",
    ],
    [
      "harness.profile.model-unrepresentable",
      "Declare the named seat's model as provider/model[#variant] within the adapter's declared bound, then retry the dispatch.",
      "A seat's resolved model cannot be expressed on the honoured surface.",
    ],
  ];

  test("the harness kind carries exactly the thirteen declared rows", () => {
    const harness = ERROR_TABLE.filter((entry) => entry.domainKind === "harness");
    expect(harness).toHaveLength(13);
    const codes = harness.map((entry) => entry.code).sort();
    expect(codes).toEqual(
      [
        "harness.capability.gap",
        "harness.listing.invalid-output",
        "harness.mode.unavailable",
        "harness.profile.model-unrepresentable",
        "harness.session.unknown",
        "harness.spawn.invalid-output",
        "harness.spawn.refused",
        "harness.spawn.variable-missing",
        "harness.telemetry.extraction-failed",
        "harness.telemetry.invalid-identity",
        "harness.telemetry.unattributable",
        "harness.version.unknown",
        "harness.version.unsupported",
      ].sort(),
    );
  });

  test("each new row is a non-retryable user-validation refusal at exit 1", () => {
    for (const [code, hint, summary] of GH335_ROWS) {
      const rows = ERROR_TABLE.filter((entry) => entry.code === code);
      expect(rows, code).toHaveLength(1);
      const row = rows[0];
      expect(row).toMatchObject({
        domainKind: "harness",
        category: "user",
        retryable: false,
        consequence: "not_landed",
        projectionClass: "user-validation",
        remediationHint: hint,
        summary,
      });
      expect(resolveAppErrorCode(code).ok).toBe(true);
    }
  });

  test("every new row is documented exactly once and matches column-for-column", () => {
    const doc = readFileSync(join(ROOT, "doc/spec/features/feature-result-contract.md"), "utf8");
    for (const [code, hint, summary] of GH335_ROWS) {
      const row = `| ${code} | harness | user | false | not_landed | ${hint} | user-validation | ${summary} |`;
      expect(doc.split(row).length - 1, code).toBe(1);
    }
    expect(doc).toContain(
      "The `harness` kind carries exactly the thirteen harness-primitive identities",
    );
  });

  test("no telemetry-absence identity and no unassigned-agent code exist anywhere", () => {
    const codes = ERROR_TABLE.map((entry) => entry.code);
    expect(codes).not.toContain("harness.telemetry.absent");
    expect(codes.filter((code) => code.includes("telemetry-absence"))).toEqual([]);
    // The unassigned named agent reuses the delivered provider-profile identity.
    expect(codes.filter((code) => code.startsWith("harness.profile."))).toEqual([
      "harness.profile.model-unrepresentable",
    ]);
    expect(codes).toContain("provider.profile.invalid");
    const doc = readFileSync(join(ROOT, "doc/spec/features/feature-result-contract.md"), "utf8");
    expect(doc).not.toContain("harness.telemetry.absent");
  });

  test("the nine delivered harness rows keep their delivered projections", () => {
    const delivered: readonly (readonly [string, string])[] = [
      ["harness.spawn.invalid-output", "user-validation"],
      ["harness.spawn.refused", "user-validation"],
      ["harness.spawn.variable-missing", "user-validation"],
      ["harness.session.unknown", "user-validation"],
      ["harness.capability.gap", "user-validation"],
      ["harness.listing.invalid-output", "user-validation"],
      ["harness.telemetry.unattributable", "user-validation"],
      ["harness.telemetry.invalid-identity", "user-validation"],
      ["harness.telemetry.extraction-failed", "platform-provider"],
    ];
    for (const [code, projection] of delivered) {
      const row = ERROR_TABLE.find((entry) => entry.code === code);
      expect(row?.projectionClass, code).toBe(projection);
    }
  });
});

/**
 * GH-350 — the provider kind grows 13 -> 16 with the three declared policy rows,
 * the whole table moves 163 -> 169 (documented 169), the delivered-rows metric
 * 163 -> 169, the arithmetic +130 -> +135, and the allowlist is 68 (GH-349 added
 * two reserved codes beside the delivered set), and the
 * repo-wide scan catches a surviving outgoing count as a current value.
 */
describe("GH-350 the provider rows and the moved counts", () => {
  const NEW_CODES = [
    "provider.peak.zone-unknown",
    "provider.budget.exceeded",
    "provider.migrate.refused",
  ] as const;

  test("the provider kind holds exactly sixteen rows including the three declared policy identities", () => {
    const providerRows = entries.filter((entry) => entry.domainKind === "provider");
    expect(providerRows).toHaveLength(16);
    for (const code of NEW_CODES) {
      const row = providerRows.find((entry) => entry.code === code);
      expect(row, code).toBeDefined();
      expect(row).toMatchObject({
        category: "user",
        retryable: false,
        consequence: "not_landed",
        projectionClass: "user-validation",
      });
      expect((row?.remediationHint ?? "").length, code).toBeGreaterThan(0);
      expect(row?.code, code).toMatch(CODE_PATTERN);
    }
  });

  test("the table, the documented table, the delivered-rows metric and the allowlist agree", () => {
    expect(entries).toHaveLength(231);
    expect(entries.filter((entry) => entry.domainKind !== "spend")).toHaveLength(230);
    expect([...RESERVED_TWO_SEGMENT_CODES]).toHaveLength(79);
    const carrier = readFileSync(
      join(ROOT, "doc/spec/features/feature-result-contract.md"),
      "utf8",
    );
    expect(carrier).toContain("231 machine identities");
    expect(carrier).toContain("the same 231 identities");
    expect(carrier).toContain("delivered-rows metric");
    expect(carrier).toContain("BASELINE_ROWS.length + 197");
    expect(carrier).toContain("exact two-segment allowlist of 79 declared identities");
  });

  test("a current-value outgoing count fails the scan; a declared delta line survives", () => {
    for (const line of [
      `the table declares ${"16"}${"4"} entries`,
      `the table declares ${"16"}${"4"} machine identities`,
      `the page keeps ${"16"}${"3"} delivered rows`,
      `the page keeps ${"16"}${"6"} delivered rows and ${"16"}${"4"} entries / ${"16"}${"3"} delivered`,
      `expect(entries).toHaveLength(${"16"}${"4"});`,
      `expect(delivered).toHaveLength(${"16"}${"3"});`,
      `expect(tuple).toEqual({ entries: ${"16"}${"4"}, documented: ${"16"}${"4"}, delivered: ${"16"}${"3"} });`,
    ]) {
      expect(leftoverPins(line), line).toEqual(["line 1"]);
    }
    for (const delta of [
      "the total moves 164 -> 167",
      "the delivered metric moves 163 -> 166",
      "the total moves 166 -> 169",
      "the delivered metric moves 166 -> 168",
      "the arithmetic moves +132 -> +135",
      "the family count moves 26 -> 27",
      "the total moves 164 → 167",
      "the delivered metric moves 163 → 166",
    ]) {
      expect(leftoverPins(delta), delta).toEqual([]);
    }
  });
});

/**
 * TC-30 (GH-436, AC-30) — one new failure identity, `change.event.time.forbidden`,
 * lands in the machine table and its documented table with a named producer, and
 * both row counts move by exactly one.
 */
describe("TC-30 change.event.time.forbidden joins the change kind and both tables", () => {
  const ROW = {
    code: "change.event.time.forbidden",
    domainKind: "change",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint:
      "Remove the caller-supplied time and retry; the capsule append runtime stamps every event from its injected clock in UTC RFC 3339 with milliseconds, and nothing landed.",
    projectionClass: "user-validation",
    summary: "The capsule append runtime refused an event append carrying a caller-supplied time.",
  } as const;

  test("the machine row carries exactly the declared columns and a named producer", () => {
    const row = entries.find((entry) => entry.code === ROW.code);
    expect(row).toEqual(ROW);
    expect(row?.summary ?? "").toContain("capsule append runtime");
    expect(resolveAppErrorCode(ROW.code)).toEqual({ ok: true, entry: ROW });
    expect(classifyDomainKind("change", ROW.code)).toEqual(ROW);
    expect(classifyThrown({ kind: "change", code: ROW.code })).toEqual(ROW);
  });

  test("the change kind gains exactly this row and both table counts move", async () => {
    expect(entries.filter((entry) => entry.domainKind === "change")).toHaveLength(27);
    const result = await import("../../scripts/checks/error-table-sync").then((module) =>
      module.runSyncCheck({ root: ROOT }),
    );
    expect(result.failures).toEqual([]);
    expect(result.counts.sourceEntries).toBe(231);
    expect(result.counts.documentedRows).toBe(231);
  });

  test("the documented row appears exactly once and matches every column", () => {
    const doc = readFileSync(join(ROOT, "doc/spec/features/feature-result-contract.md"), "utf8");
    const documented = `| ${ROW.code} | change | ${ROW.category} | ${String(ROW.retryable)} | ${ROW.consequence} | ${ROW.remediationHint} | ${ROW.projectionClass} | ${ROW.summary} |`;
    expect(doc.split(documented).length - 1).toBe(1);
  });
});

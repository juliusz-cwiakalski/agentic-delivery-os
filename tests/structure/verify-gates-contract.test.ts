/**
 * TC-VGATES-001 — one data contract owns gate order, verdicts, closed reasons,
 * sources/outcomes, counts, name kinds, constants, and bounds.
 */
import { describe, expect, test } from "bun:test";
import {
  GATE_SET_FAST,
  GATE_SET_FULL,
  PRODUCT_TREE_CHANGESET_PREFIX,
  PRODUCT_TREE_HASH_CHARS,
  type ProductTreeEntry,
  STATUS_CI_RESULTS,
  STATUS_OWNER_ATTENTION_LABELS,
  VERIFY_GATES_CI_RUN_LIMIT,
  VERIFY_GATES_CI_WORKFLOW_PATH,
  VERIFY_GATES_COUNT_NAMES,
  VERIFY_GATES_FAILURE_CLASSES,
  VERIFY_GATES_GATE_COUNTS,
  VERIFY_GATES_GATE_NAME_KINDS,
  VERIFY_GATES_GATE_ORDER,
  VERIFY_GATES_GATE_REASONS,
  VERIFY_GATES_GATE_SOURCES,
  VERIFY_GATES_INTEGRATION_BASE,
  VERIFY_GATES_MAX_CITATION_NAMES,
  VERIFY_GATES_MAX_EXPECTED_JOB_NAME_CHARS,
  VERIFY_GATES_MAX_EXPECTED_JOBS,
  VERIFY_GATES_MAX_MACHINE_BYTES,
  VERIFY_GATES_MAX_NAME_CHARS,
  VERIFY_GATES_MAX_REF_CHARS,
  VERIFY_GATES_MAX_SUMMARY_BYTES,
  VERIFY_GATES_MAX_SUMMARY_LINES,
  VERIFY_GATES_NAME_KINDS,
  VERIFY_GATES_OPEN_PR_LIMIT,
  VERIFY_GATES_REASONS,
  VERIFY_GATES_SCHEMA_VERSION,
  VERIFY_GATES_SOURCE_NAMES,
  VERIFY_GATES_SOURCE_OUTCOMES,
  VERIFY_GATES_VERDICTS,
  VERIFY_GATES_WORKFLOW_MAX_BYTES,
} from "../../packages/core/src/contracts/index";
import {
  decideGateReuse,
  evaluateVerifyGates,
  mergeBaseProductTreeIdentity,
  productTreeIdentity,
  toolchainIdentity,
} from "../../packages/core/src/domain/index";
import { baseFacts } from "../fixtures/verify-gates/cases/facts";

const validatesOrder = (order: readonly string[]): boolean =>
  JSON.stringify(order) === JSON.stringify(VERIFY_GATES_GATE_ORDER);

const isOrderedSubset = (actual: readonly string[], declared: readonly string[]): boolean => {
  let cursor = 0;
  for (const value of actual) {
    const index = declared.indexOf(value, cursor);
    if (index < 0) return false;
    cursor = index + 1;
  }
  return true;
};

type CitationLike = {
  readonly sources: ReadonlyArray<{
    readonly name: string;
    readonly outcome: string;
    readonly failureCode?: string;
    readonly failureClass?: string;
  }>;
  readonly identity: unknown;
  readonly counts: ReadonlyArray<{ readonly name: string; readonly value: number }>;
  readonly names: ReadonlyArray<{
    readonly kind: string;
    readonly values: readonly string[];
    readonly omitted: number;
  }>;
  readonly reasons: readonly string[];
};

const sourceOutcomes: readonly string[] = VERIFY_GATES_SOURCE_OUTCOMES;
const failureClasses: readonly string[] = VERIFY_GATES_FAILURE_CLASSES;

const citationViolations = (
  gateId: keyof typeof VERIFY_GATES_GATE_SOURCES,
  citation: CitationLike,
): string[] => {
  const violations: string[] = [];
  const sources = VERIFY_GATES_GATE_SOURCES[gateId];
  const counts = VERIFY_GATES_GATE_COUNTS[gateId];
  const kinds = VERIFY_GATES_GATE_NAME_KINDS[gateId];
  const reasons = VERIFY_GATES_GATE_REASONS[gateId];

  if (citation.sources.length < 1 || citation.sources.length > 3) {
    violations.push("sources outside 1..3");
  }
  if (
    !isOrderedSubset(
      citation.sources.map((source) => source.name),
      sources,
    )
  ) {
    violations.push("sources out of declared order or unknown");
  }
  for (const source of citation.sources) {
    if (!sourceOutcomes.includes(source.outcome)) {
      violations.push(`unknown source outcome ${source.outcome}`);
    }
    if (source.failureClass !== undefined && !failureClasses.includes(source.failureClass)) {
      violations.push(`free-form failureClass ${source.failureClass}`);
    }
    if (source.failureCode !== undefined && source.failureClass !== undefined) {
      violations.push("source carries both failureCode and failureClass");
    }
  }

  if (citation.counts.length > VERIFY_GATES_MAX_CITATION_NAMES) {
    violations.push("too many counts");
  }
  if (
    !isOrderedSubset(
      citation.counts.map((entry) => entry.name),
      counts,
    )
  ) {
    violations.push("counts out of declared order or unknown");
  }
  for (const entry of citation.counts) {
    if (!Number.isInteger(entry.value) || entry.value < 0) {
      violations.push(`non-integer count ${entry.name}=${entry.value}`);
    }
  }

  if (citation.names.length > 3) violations.push("too many name lists");
  if (
    !isOrderedSubset(
      citation.names.map((entry) => entry.kind),
      kinds,
    )
  ) {
    violations.push("name lists out of declared order or unknown");
  }
  for (const entry of citation.names) {
    if (entry.values.length > VERIFY_GATES_MAX_CITATION_NAMES) {
      violations.push(`${entry.kind} exceeds the citation name cap`);
    }
    if (entry.values.some((value) => value.length > VERIFY_GATES_MAX_NAME_CHARS)) {
      violations.push(`${entry.kind} has an over-long name`);
    }
    if (entry.omitted < 0 || !Number.isInteger(entry.omitted)) {
      violations.push(`${entry.kind} has an invalid omitted count`);
    }
    if (entry.kind === "squash-signals" && entry.values.length > 0) {
      const [draft, mergeable] = entry.values;
      if (
        entry.values.length !== 2 ||
        !draft?.startsWith("draft=") ||
        !mergeable?.startsWith("mergeable=")
      ) {
        violations.push("squash-signals are not the two ordered tokens");
      }
    }
  }

  if (citation.reasons.length < 1 || citation.reasons.length > 4) {
    violations.push("reasons outside 1..4");
  }
  if (!citation.reasons.every((reason) => reasons.includes(reason))) {
    violations.push("reason outside the gate's closed set");
  }
  return violations;
};

describe("TC-VGATES-001 gate vocabulary", () => {
  test("gate order, verdicts, schema, and closed reasons are exact", () => {
    expect(VERIFY_GATES_GATE_ORDER).toEqual([
      "lifecycle-finalization",
      "ci-green",
      "push-parity",
      "owner-gate",
      "squash-preflight",
    ]);
    expect(new Set(VERIFY_GATES_GATE_ORDER).size).toBe(5);
    expect(VERIFY_GATES_VERDICTS).toEqual(["pass", "fail", "unknown"]);
    expect(VERIFY_GATES_SCHEMA_VERSION).toBe("delivery.verify-gates.v1");
    expect(VERIFY_GATES_REASONS).toHaveLength(35);
    expect(new Set(VERIFY_GATES_REASONS).size).toBe(35);
  });

  test("each gate declares its sources, reasons, counts, and name kinds", () => {
    for (const id of VERIFY_GATES_GATE_ORDER) {
      expect(VERIFY_GATES_GATE_SOURCES[id].length).toBeGreaterThanOrEqual(1);
      expect(VERIFY_GATES_GATE_SOURCES[id].length).toBeLessThanOrEqual(3);
      expect(VERIFY_GATES_GATE_REASONS[id].length).toBeGreaterThan(0);
      expect(VERIFY_GATES_GATE_COUNTS[id].length).toBeGreaterThan(0);
      for (const source of VERIFY_GATES_GATE_SOURCES[id]) {
        expect(VERIFY_GATES_SOURCE_NAMES).toContain(source);
      }
      for (const reason of VERIFY_GATES_GATE_REASONS[id]) {
        expect(VERIFY_GATES_REASONS).toContain(reason);
      }
      for (const count of VERIFY_GATES_GATE_COUNTS[id]) {
        expect(VERIFY_GATES_COUNT_NAMES).toContain(count);
      }
      for (const kind of VERIFY_GATES_GATE_NAME_KINDS[id]) {
        expect(VERIFY_GATES_NAME_KINDS).toContain(kind);
      }
    }
    expect(VERIFY_GATES_SOURCE_OUTCOMES).toEqual([
      "read",
      "observed-empty",
      "failed",
      "absent",
      "unresolved",
      "not-attempted",
    ]);
    expect(VERIFY_GATES_FAILURE_CLASSES).toEqual([
      "provider.payload.invalid",
      "provider.not-found",
    ]);
  });

  test("GH-421 squash-preflight carries the additive substituted-seats name kind with no new reason", () => {
    expect(VERIFY_GATES_NAME_KINDS).toContain("substituted-seats");
    expect(VERIFY_GATES_GATE_NAME_KINDS["squash-preflight"]).toEqual([
      "squash-signals",
      "substituted-seats",
    ]);
    expect(VERIFY_GATES_REASONS).toHaveLength(35);
    expect(VERIFY_GATES_GATE_REASONS["squash-preflight"]).not.toContain("second-review");
    expect(VERIFY_GATES_GATE_ORDER).toEqual([
      "lifecycle-finalization",
      "ci-green",
      "push-parity",
      "owner-gate",
      "squash-preflight",
    ]);
  });

  test("constants and bounds match Appendix C", () => {
    expect(VERIFY_GATES_INTEGRATION_BASE).toBe("main-tools");
    expect(VERIFY_GATES_CI_WORKFLOW_PATH).toBe(".github/workflows/ci.yml");
    expect(VERIFY_GATES_OPEN_PR_LIMIT).toBe(100);
    expect(VERIFY_GATES_CI_RUN_LIMIT).toBe(100);
    expect(VERIFY_GATES_MAX_EXPECTED_JOBS).toBe(200);
    expect(VERIFY_GATES_MAX_EXPECTED_JOB_NAME_CHARS).toBe(120);
    expect(VERIFY_GATES_WORKFLOW_MAX_BYTES).toBe(262144);
    expect(VERIFY_GATES_MAX_CITATION_NAMES).toBe(8);
    expect(VERIFY_GATES_MAX_NAME_CHARS).toBe(120);
    expect(VERIFY_GATES_MAX_REF_CHARS).toBe(120);
    expect(VERIFY_GATES_MAX_SUMMARY_LINES).toBe(6);
    expect(VERIFY_GATES_MAX_SUMMARY_BYTES).toBe(4096);
    expect(VERIFY_GATES_MAX_MACHINE_BYTES).toBe(65536);
  });

  test("reused status constants are referenced, not redeclared", () => {
    expect(STATUS_OWNER_ATTENTION_LABELS).toEqual(["hand-back", "human-input-needed"]);
    expect(STATUS_CI_RESULTS).toContain("none");
    expect(STATUS_CI_RESULTS).toContain("unknown");
    expect(STATUS_CI_RESULTS[4]).toBe("none");
  });

  test("negative control: a reversed order is a violation", () => {
    expect(validatesOrder(VERIFY_GATES_GATE_ORDER)).toBe(true);
    expect(validatesOrder([...VERIFY_GATES_GATE_ORDER].reverse())).toBe(false);
  });
});

describe("TC-VGATES-040/041 citation shape and negative controls", () => {
  const byId = (id: string): CitationLike => {
    const record = evaluateVerifyGates(baseFacts()).gates.find((entry) => entry.id === id);
    if (record === undefined) throw new Error(`missing gate ${id}`);
    return record.citation;
  };

  test("every real citation satisfies the declared shape", () => {
    for (const id of VERIFY_GATES_GATE_ORDER) {
      expect(citationViolations(id, byId(id)), id).toEqual([]);
    }
  });

  test("a citation carrying substituted-seats satisfies the declared shape", () => {
    const facts = baseFacts();
    const citation = evaluateVerifyGates({
      ...facts,
      substitutedSeats: [
        {
          seat: "pm",
          fromProvider: "coding-plan",
          fromModel: "coding-plan/claude-opus",
          toProvider: "deepseek",
          toModel: "deepseek/deepseek-reasoner",
          toProfile: "backup",
          cause: "peak-window",
          durationSeconds: 120,
        },
      ],
    }).gates.find((entry) => entry.id === "squash-preflight")?.citation;
    if (citation === undefined) throw new Error("missing squash-preflight citation");
    expect(citationViolations("squash-preflight", citation)).toEqual([]);
    expect(citation.names.map((entry) => entry.kind)).toEqual([
      "squash-signals",
      "substituted-seats",
    ]);
  });

  test("out-of-order counts and name kinds are rejected", () => {
    const citation = byId("ci-green");
    const reversedCounts = { ...citation, counts: [...citation.counts].reverse() };
    expect(citationViolations("ci-green", reversedCounts).length).toBeGreaterThan(0);
    const reversedNames = { ...citation, names: [...citation.names].reverse() };
    expect(citationViolations("ci-green", reversedNames).length).toBeGreaterThan(0);
  });

  test("a free-form failureClass and a dual failure identity are rejected", () => {
    const citation = byId("ci-green");
    const freeForm = {
      ...citation,
      sources: [
        {
          name: "repository-ci-workflow" as const,
          outcome: "failed" as const,
          failureClass: "provider.something-else",
        },
      ],
    };
    expect(citationViolations("ci-green", freeForm)).toContain(
      "free-form failureClass provider.something-else",
    );
    const dual = {
      ...citation,
      sources: [
        {
          name: "repository-ci-workflow" as const,
          outcome: "failed" as const,
          failureCode: "provider.payload.invalid",
          failureClass: "provider.payload.invalid",
        },
      ],
    };
    expect(citationViolations("ci-green", dual)).toContain(
      "source carries both failureCode and failureClass",
    );
  });

  test("non-integer counts, over-cap names, and free-form reasons are rejected", () => {
    const citation = byId("ci-green");
    const badCounts = {
      ...citation,
      counts: [{ name: "expected", value: Number.NaN }],
    };
    expect(citationViolations("ci-green", badCounts)).toContain("non-integer count expected=NaN");
    const longName = "x".repeat(VERIFY_GATES_MAX_NAME_CHARS + 1);
    const badNames = {
      ...citation,
      names: [{ kind: "missing-jobs", values: [longName], omitted: 0 }],
    };
    expect(citationViolations("ci-green", badNames)).toContain(
      "missing-jobs has an over-long name",
    );
    const badReasons = { ...citation, reasons: ["free-form-reason"] };
    expect(citationViolations("ci-green", badReasons)).toContain(
      "reason outside the gate's closed set",
    );
  });
});

const CHANGE_FOLDER =
  "doc/changes/2026-12/2026-12-13--GH-520--gate-outcome-reuse-fast-tier-ci-dedupe";
const CHANGE_REF = "GH-520";
const CONTRACT_PATH = `${CHANGE_FOLDER}/chg-${CHANGE_REF}-contract.yaml`;

const entry = (path: string, overrides: Partial<ProductTreeEntry> = {}): ProductTreeEntry => ({
  path,
  mode: "100644",
  type: "blob",
  blobSha: "a".repeat(40),
  ...overrides,
});

const identityOf = (entries: readonly ProductTreeEntry[], evidencePaths?: readonly string[]) =>
  productTreeIdentity({
    entries,
    changeFolder: CHANGE_FOLDER,
    changeRef: CHANGE_REF,
    ...(evidencePaths === undefined ? {} : { evidencePaths }),
  });

const baseTree = (): readonly ProductTreeEntry[] => [
  entry(CONTRACT_PATH),
  entry("packages/core/src/index.ts"),
  entry("package.json", { blobSha: "b".repeat(40) }),
];

const EVIDENCE_PATHS = [
  `${CHANGE_FOLDER}/chg-${CHANGE_REF}-pm-notes.yaml`,
  `${CHANGE_FOLDER}/chg-${CHANGE_REF}-open-items.yaml`,
  `${CHANGE_FOLDER}/chg-${CHANGE_REF}-handovers.yaml`,
  `${CHANGE_FOLDER}/events.jsonl`,
  `${CHANGE_FOLDER}/measurements.md`,
  `${CHANGE_FOLDER}/candidates/fact-1.yaml`,
  `${CHANGE_FOLDER}/readiness-review/readiness-iter-1.md`,
  ".changeset/gh-520-gate-outcome-reuse-minor.md",
];

describe("TC-03 product tree identity (AC-06, API-2)", () => {
  test("the digest is deterministic over mode, type and blob sha and is path-ordered", () => {
    const first = identityOf(baseTree());
    const reversed = identityOf([...baseTree()].reverse());
    expect(first.digest).toBe(reversed.digest);
    expect(first.digest).toHaveLength(PRODUCT_TREE_HASH_CHARS);
    expect(first.digest).toMatch(/^[0-9a-f]{64}$/u);
    const mode = identityOf([entry(CONTRACT_PATH, { mode: "100755" }), ...baseTree().slice(1)]);
    const type = identityOf([entry(CONTRACT_PATH, { type: "commit" }), ...baseTree().slice(1)]);
    const blob = identityOf([
      entry(CONTRACT_PATH, { blobSha: "c".repeat(40) }),
      ...baseTree().slice(1),
    ]);
    expect(mode.digest).not.toBe(first.digest);
    expect(type.digest).not.toBe(first.digest);
    expect(blob.digest).not.toBe(first.digest);
  });

  test("every declared evidence artifact and .changeset/ leaves the digest identical", () => {
    const base = identityOf(baseTree());
    const extended = identityOf([...baseTree(), ...EVIDENCE_PATHS.map((path) => entry(path))]);
    expect(extended.digest).toBe(base.digest);
    expect(extended.excludedPathCount).toBe(EVIDENCE_PATHS.length);
    expect(extended.excludedPrefixes[0]).toBe(PRODUCT_TREE_CHANGESET_PREFIX);
  });

  test("an edit to the change's own contract moves the identity", () => {
    const base = identityOf(baseTree());
    const edited = identityOf([
      entry(CONTRACT_PATH, { blobSha: "d".repeat(40) }),
      ...baseTree().slice(1),
    ]);
    expect(edited.digest).not.toBe(base.digest);
    expect(edited.excludedPrefixes).not.toContain(`${CHANGE_FOLDER}/`);
  });

  test("every product class in the AC-06 table moves the identity", () => {
    const base = identityOf(baseTree()).digest;
    const classes = [
      "packages/core/src/domain/new.ts",
      "tests/structure/new.test.ts",
      "scripts/checks/new.ts",
      ".opencode/agents/new.md",
      ".jaiship/config.yaml",
      ".github/workflows/ci.yml",
      "pnpm-lock.yaml",
      "packages/core/package.json",
      "bunfig.toml",
    ];
    for (const path of classes) {
      const edited = identityOf([...baseTree(), entry(path, { blobSha: "e".repeat(40) })]);
      expect(edited.digest, path).not.toBe(base);
    }
  });

  test("a declared evidence prefix is applied under the exclusion rule", () => {
    const declared = "doc/archive/";
    const withDeclared = identityOf([...baseTree(), entry(`${declared}evidence.md`)], [declared]);
    expect(withDeclared.digest).toBe(identityOf(baseTree()).digest);
    expect(withDeclared.excludedPathCount).toBe(1);
    expect(withDeclared.excludedPrefixes.at(-1)).toBe(declared);
  });

  test("the merge-base identity uses the same computation at the base entries", () => {
    const baseEntries = baseTree();
    const baseIdentity = mergeBaseProductTreeIdentity({
      entries: baseEntries,
      changeFolder: CHANGE_FOLDER,
      changeRef: CHANGE_REF,
    });
    expect(baseIdentity).toEqual(identityOf(baseEntries));
    const movedBase = mergeBaseProductTreeIdentity({
      entries: [...baseEntries, entry("packages/core/src/moved.ts")],
      changeFolder: CHANGE_FOLDER,
      changeRef: CHANGE_REF,
    });
    expect(movedBase.digest).not.toBe(baseIdentity.digest);
  });

  test("the toolchain identity moves for any changed pin and is deterministic", () => {
    const pins = {
      bunVersion: "1.4.4",
      packageManager: "pnpm@10.0.0",
      lockfileSha: "f".repeat(64),
    };
    const identity = toolchainIdentity(pins);
    expect(identity.digest).toHaveLength(PRODUCT_TREE_HASH_CHARS);
    expect(toolchainIdentity(pins).digest).toBe(identity.digest);
    for (const changed of [
      { ...pins, bunVersion: "1.4.5" },
      { ...pins, packageManager: "pnpm@10.1.0" },
      { ...pins, lockfileSha: "0".repeat(64) },
    ]) {
      expect(toolchainIdentity(changed).digest).not.toBe(identity.digest);
    }
  });
});

describe("TC-04 the reuse decision refuses every invalidation and never answers a red outcome green", () => {
  const head = "1".repeat(40);
  const previous = "2".repeat(40);
  const identity = {
    productTreeHash: "a".repeat(64),
    baseTreeHash: "b".repeat(64),
    toolchainHash: "c".repeat(64),
  };
  const greenFull = {
    gateSet: GATE_SET_FULL,
    headSha: previous,
    gates: [{ gate: "ts-aggregate", verdict: "pass" }],
    tier: "full" as const,
    ...identity,
  };
  const decide = (
    identityOverride: Partial<typeof identity>,
    recorded: readonly (typeof greenFull)[] = [greenFull],
    dirty = false,
  ) =>
    decideGateReuse({
      tier: "full",
      headSha: head,
      identity: { ...identity, ...identityOverride },
      dirty,
      recorded,
    });

  test("each product, base, toolchain and dirty invalidation answers run with its reason", () => {
    const classes = [
      "packages/core/src/domain/x.ts",
      "tests/structure/x.test.ts",
      "scripts/checks/x.ts",
      ".opencode/agents/x.md",
      ".jaiship/config.yaml",
      ".github/workflows/ci.yml",
      "pnpm-lock.yaml",
    ];
    for (const path of classes) {
      const decision = decide({ productTreeHash: "d".repeat(64) });
      expect(decision, path).toEqual({ kind: "run", reason: "product-tree-mismatch" });
    }
    expect(decide({ baseTreeHash: "e".repeat(64) })).toEqual({
      kind: "run",
      reason: "base-tree-mismatch",
    });
    expect(decide({ toolchainHash: "f".repeat(64) })).toEqual({
      kind: "run",
      reason: "toolchain-mismatch",
    });
    expect(decide({}, [greenFull], true)).toEqual({ kind: "run", reason: "dirty-tree" });
  });

  test("only the green full-tier outcome with all three identities equal is reusable", () => {
    expect(decide({})).toEqual({
      kind: "reuse",
      recordedHeadSha: previous,
      append: true,
      outcome: greenFull,
    });
    const atHead = { ...greenFull, headSha: head };
    expect(decide({}, [atHead])).toEqual({
      kind: "reuse",
      recordedHeadSha: head,
      append: false,
      outcome: atHead,
    });
    expect(decide({}, [])).toEqual({ kind: "run", reason: "no-recorded-outcome" });
  });

  test("a fast-tier outcome never answers a full-tier question", () => {
    const fast = { ...greenFull, gateSet: GATE_SET_FAST, tier: "fast" as const };
    expect(decide({}, [fast])).toEqual({
      kind: "run",
      reason: "fast-tier-outcome-never-full",
    });
  });

  test("a red outcome at the current head and identity answers red, never reuse", () => {
    const redAtHead = {
      ...greenFull,
      headSha: head,
      gates: [{ gate: "ts-aggregate", verdict: "fail" }],
    };
    expect(decide({}, [redAtHead])).toEqual({ kind: "red", outcome: redAtHead });
  });
});

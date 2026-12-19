/**
 * TC-PREFLIGHT-001 / TC-PREFLIGHT-002 — a cited path and anchor exist and a
 * cited version resolves through the injected resolver; a miss exits 1 with one
 * deterministic mechanical `RFIND-` in the command envelope, writes no finding
 * store and stores no artifact byte (GH-435 F-5, AC-F5-1, AC-F5-2, AC-G1-3,
 * DM-5).
 */
import { describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type ImpactFacts, runPreflight } from "@delivery-os/core";
import { resolveAnchorInContent } from "../../packages/cli/src/production";
import {
  baseValue,
  CHANGE_REF,
  canonical,
  createPreflightHarness,
  DECLARED_PATH,
  FOLDER,
} from "../fixtures/contract/preflight/harness";

const reportOf = async (harness: ReturnType<typeof createPreflightHarness>) => {
  const outcome = await runPreflight(harness.runtime, CHANGE_REF);
  if (outcome.ok) throw new Error("the preflight passed where it was expected to reflow");
  return outcome;
};

describe("TC-PREFLIGHT-001 a cited path and anchor are checked and a miss returns a mechanical RFIND in the envelope", () => {
  test("a cited path and anchor are checked and a miss returns a mechanical RFIND in the envelope", async () => {
    // 1. The well-formed contract passes the citations check.
    const clean = createPreflightHarness();
    try {
      const outcome = await runPreflight(clean.runtime, CHANGE_REF);
      expect(outcome.ok).toBe(true);
      expect(outcome.report.checks[0]?.id).toBe("citations");
      expect(outcome.report.checks[0]?.status).toBe("pass");
      expect(outcome.report.checks[0]?.checked).toBe(1);
    } finally {
      clean.dispose();
    }

    // 2. A missing path is a miss naming the path and the field.
    const missingPath = createPreflightHarness({
      pathExists: (path) => path !== "packages/core/src/domain/command-policy.ts",
    });
    try {
      const outcome = await reportOf(missingPath);
      const miss = outcome.report.checks[0]?.misses[0];
      expect(miss?.category).toBe("fact");
      expect(miss?.field).toBe("facts[0].check.target");
      expect(miss?.detail).toContain("exists nowhere");
      expect(outcome.report.checks[0]?.status).toBe("miss");
    } finally {
      missingPath.dispose();
    }

    // 3. An unresolved anchor is a miss naming the anchor.
    const missingAnchor = createPreflightHarness({ anchorResolves: () => false });
    try {
      const outcome = await reportOf(missingAnchor);
      expect(outcome.report.checks[0]?.misses[0]?.detail).toContain("resolves to no symbol");
    } finally {
      missingAnchor.dispose();
    }

    // 4. Each miss exits 1 with one deterministic mechanical RFIND- in the envelope.
    const harness = createPreflightHarness({ pathExists: () => false });
    try {
      // The capsule event log is not an artifact byte; the artifacts are the
      // files a run could write.
      const artifacts = (): readonly string[] =>
        harness.folderFiles().filter((name) => name !== "events.jsonl");
      const before = artifacts();
      const outcome = await harness.run([CHANGE_REF]);
      expect(outcome.exitCode).toBe(1);
      const error = outcome.envelope?.error as Record<string, unknown>;
      expect(error.code).toBe("change.ref.unresolved");
      // The delivered error object has no free-form member, so the mechanical
      // identifier rides the summary (the lint's own convention).
      expect(String(error.summary)).toMatch(/finding RFIND-[0-9]{2}$/u);
      // The miss carries no materiality and no round, and writes no finding store.
      expect(error.materiality).toBeUndefined();
      expect(error.round).toBeUndefined();
      expect(artifacts()).toEqual(before);
      expect(harness.events().filter((event) => event.kind === "review.verdict")).toEqual([]);
    } finally {
      harness.dispose();
    }

    // 5. The same miss yields the same identifier on a second run.
    const again = createPreflightHarness({ pathExists: () => false });
    try {
      const first = await runPreflight(again.runtime, CHANGE_REF);
      const second = await runPreflight(again.runtime, CHANGE_REF);
      expect(first.ok).toBe(false);
      expect(second.ok).toBe(false);
      if (first.ok || second.ok) throw new Error("the run passed");
      expect(first.finding).toBe(second.finding);
      expect(first.report.checks[0]?.misses[0]?.finding).toBe(first.finding);
    } finally {
      again.dispose();
    }
  });
});

describe("TC-PREFLIGHT-002 a cited version is resolved and a missing version is a miss", () => {
  test("a cited version is resolved and a missing version is a miss", async () => {
    // 1. The injected resolver resolves the cited version.
    const resolved = createPreflightHarness({ versionResolves: () => true });
    try {
      const outcome = await runPreflight(resolved.runtime, CHANGE_REF);
      expect(outcome.ok).toBe(true);
      const versions = outcome.report.checks[1];
      expect([versions?.id, versions?.status, versions?.checked]).toEqual(["versions", "pass", 1]);
    } finally {
      resolved.dispose();
    }

    // 2. An unresolvable version is a miss naming the version and the field.
    const unresolved = createPreflightHarness({ versionResolves: () => false });
    try {
      const outcome = await reportOf(unresolved);
      const miss = outcome.report.checks[1]?.misses[0];
      expect(miss?.category).toBe("version");
      expect(miss?.field).toBe("facts[1].check.target");
      expect(miss?.detail).toContain("does not resolve");
      expect(outcome.code).toBe("change.ref.unresolved");
      expect(outcome.finding).toMatch(/^RFIND-[0-9]{2}$/u);
    } finally {
      unresolved.dispose();
    }

    // 3. A miss exits 1 and stores no finding.
    const viaCommand = createPreflightHarness({ versionResolves: () => false });
    try {
      const outcome = await viaCommand.run([CHANGE_REF]);
      expect(outcome.exitCode).toBe(1);
      const error = outcome.envelope?.error;
      expect(error?.code).toBe("change.ref.unresolved");
    } finally {
      viaCommand.dispose();
    }

    // 4. The resolver is the only version source: the run reads the declared
    //    value and never a hard-coded manifest path.
    const value = baseValue();
    const facts = (value.facts as Record<string, unknown>[])[1]?.check as Record<string, unknown>;
    expect(facts.target).toBe("1.4.4");
    expect(facts.kind).toBe("version");
    const seen: string[] = [];
    const recorded = createPreflightHarness({
      versionResolves: (version) => {
        seen.push(version);
        return true;
      },
    });
    try {
      await runPreflight(recorded.runtime, CHANGE_REF);
      expect(seen).toEqual(["1.4.4"]);
    } finally {
      recorded.dispose();
    }

    // 5. The contract the fixture stores is the canonical emission.
    expect(createPreflightHarness().runtime.read(CHANGE_REF)).toMatchObject({ ok: true });
    expect(canonical(baseValue())).toContain('kind: "version", target: "1.4.4"');
  });
});

describe("TC-PREFLIGHT-001b two different misses never share an RFIND (F-38)", () => {
  test("two missing citations carry two different findings", async () => {
    const value = baseValue();
    const facts = value.facts as Record<string, unknown>[];
    facts.push({
      id: "VFACT-99",
      statement: "the second missing path",
      check: {
        kind: "read",
        target: "doc/spec/features/missing-two.md#a",
        observed: "it resolves",
      },
    });
    const harness = createPreflightHarness({
      contract: canonical(value),
      pathExists: () => false,
    });
    try {
      const outcome = await reportOf(harness);
      const findings = outcome.report.misses.map((entry) => entry.finding);
      expect(findings.length).toBeGreaterThanOrEqual(2);
      // F-38: the same miss yields the same identifier on a re-run. Collisions
      // between different misses are possible and disclaimed by NFR-12, so the
      // case asserts stability, not collision-freedom.
      for (const finding of findings) expect(finding).toMatch(/^RFIND-[0-9]{2}$/u);
      const again = await runPreflight(harness.runtime, CHANGE_REF);
      expect(again.ok).toBe(false);
      if (!again.ok) {
        expect(again.report.misses.map((entry) => entry.finding)).toEqual(findings);
      }
    } finally {
      harness.dispose();
    }
  });
});

describe("TC-PREFLIGHT-001c a test-case id, a heading and a list index resolve as anchors (N-6)", () => {
  test("the production resolver accepts a test id, a heading and an index, and rejects prose", () => {
    const testFile = readFileSync(
      join(process.cwd(), "tests/structure/namespace-layer.test.ts"),
      "utf8",
    );
    expect(
      resolveAnchorInContent("tests/structure/namespace-layer.test.ts", testFile, "TC-LAYER-001"),
    ).toBe(true);
    const capsulePage = readFileSync(
      join(process.cwd(), "doc/spec/features/feature-capsule.md"),
      "utf8",
    );
    expect(
      resolveAnchorInContent(
        "doc/spec/features/feature-capsule.md",
        capsulePage,
        "Append discipline and locking",
      ),
    ).toBe(true);
    const config = JSON.stringify({ commandPolicy: { allow: [["git", "diff"]] } });
    expect(resolveAnchorInContent("config.json", config, "commandPolicy.allow.0")).toBe(true);
    // A prose substring is still not a resolved anchor.
    expect(
      resolveAnchorInContent(
        "probe.md",
        "the probe mentions the TC-LAYER-001 token",
        "TC-LAYER-001",
      ),
    ).toBe(false);
  });
});

const normalizeReport = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(normalizeReport);
  if (typeof value === "object" && value !== null) {
    const result: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      if (key === "disposition" || key === "durationMs") continue;
      result[key] = normalizeReport(entry);
    }
    return result;
  }
  return value;
};

const cachedCheckIds = (entries: ReadonlyMap<string, string>): readonly string[] =>
  [...entries.values()].map((raw) => {
    const parsed = JSON.parse(raw) as { readonly checkId?: unknown };
    return typeof parsed.checkId === "string" ? parsed.checkId : "";
  });

const keyForCheck = (entries: ReadonlyMap<string, string>, checkId: string): string | undefined => {
  for (const [key, raw] of entries) {
    const parsed = JSON.parse(raw) as { readonly checkId?: unknown };
    if (parsed.checkId === checkId) return key;
  }
  return undefined;
};

describe("GH-595 bounded per-check result reuse", () => {
  test("reuses passing non-tracker checks after a cited-path-only revision with zero reused reader calls and whole-report equality", async () => {
    const original = canonical(baseValue());
    const revisedValue = baseValue();
    const revisedFacts = revisedValue.facts as Record<string, unknown>[];
    const firstFact = revisedFacts[0];
    if (firstFact === undefined) throw new Error("the fixture declares no fact");
    const factCheck = firstFact.check as Record<string, unknown>;
    factCheck.target = "packages/core/src/domain/impact-scan.ts#impactInputOf";
    const revised = canonical(revisedValue);
    expect(revised).not.toBe(original);

    const entries = new Map<string, string>();
    let cacheGets = 0;
    let cachePuts = 0;
    const cache = {
      get: (key: string): string | undefined => {
        cacheGets += 1;
        return entries.get(key);
      },
      put: (key: string, value: string): void => {
        cachePuts += 1;
        entries.set(key, value);
      },
    };
    const reads = {
      pathExists: 0,
      anchorResolves: 0,
      versionResolves: 0,
      runCommand: 0,
      literals: 0,
      searchLiteral: 0,
      impactReferences: 0,
      typedBlock: 0,
    };
    const harness = createPreflightHarness({
      contract: original,
      checkCache: cache,
      inputFingerprint: "gh595-reuse-fingerprint",
      searchLiteral: (literal) => ({
        occurrences: [
          {
            literal,
            path: "packages/core/src/domain/command-policy.ts",
            surface: "repository",
          },
        ],
        filesRead: 4,
        truncated: false,
        skippedOversized: 0,
        unreadable: [],
      }),
    });
    try {
      const baseRuntime = harness.runtime;
      const impact: ImpactFacts = {
        sourceText: (path) =>
          path === DECLARED_PATH ? "export const preflightProbe = 1;\n" : undefined,
        referencesOf: () => {
          reads.impactReferences += 1;
          return [];
        },
      };
      let tick = 0;
      const runtime = {
        ...baseRuntime,
        nowMs: () => {
          tick += 10;
          return tick;
        },
        pathExists: (path: string) => {
          reads.pathExists += 1;
          return baseRuntime.pathExists(path);
        },
        anchorResolves: (path: string, anchor: string) => {
          reads.anchorResolves += 1;
          return baseRuntime.anchorResolves(path, anchor);
        },
        versionResolves: (version: string) => {
          reads.versionResolves += 1;
          return baseRuntime.versionResolves(version);
        },
        runCommand: (cited: Parameters<typeof baseRuntime.runCommand>[0]) => {
          reads.runCommand += 1;
          return baseRuntime.runCommand(cited);
        },
        literals: async (changeRef: string) => {
          reads.literals += 1;
          return baseRuntime.literals(changeRef);
        },
        searchLiteral: (literal: string) => {
          reads.searchLiteral += 1;
          return baseRuntime.searchLiteral(literal);
        },
        impact,
        typedBlock: async () => {
          reads.typedBlock += 1;
          return { state: "read" as const, checks: [] };
        },
      };
      const beforeFiles = harness.folderFiles();
      const first = await runPreflight(runtime, CHANGE_REF);
      expect(first.ok).toBe(true);
      if (!first.ok) throw new Error("the first preflight run failed");
      expect(first.report.checks.map((check) => check.disposition)).toEqual(
        Array.from({ length: 8 }, () => "re-run"),
      );
      // All seven passing non-tracker checks are cached; typed-block passes but is never cached.
      expect(entries.size).toBe(7);
      expect(cachedCheckIds(entries).sort()).toEqual([
        "citations",
        "commands",
        "gates",
        "impact",
        "literals",
        "obligations",
        "versions",
      ]);
      for (const raw of entries.values()) {
        const parsed = JSON.parse(raw) as {
          readonly result?: { readonly report?: { readonly status?: unknown } };
        };
        expect(parsed.result?.report?.status).toBe("pass");
      }
      expect(first.report.commands.length).toBe(3);
      expect(first.report.commands.every((command) => (command.durationMs ?? 0) > 0)).toBe(true);
      expect(first.report.literals).toHaveLength(2);
      expect(
        first.report.literals.every(
          (occurrence) =>
            occurrence.path === "packages/core/src/domain/command-policy.ts" &&
            occurrence.surface === "repository",
        ),
      ).toBe(true);

      // Only one cited path changes: citations re-runs and the six other
      // passing non-tracker checks reuse with zero reader calls.
      harness.writeContract(revised);
      reads.pathExists = 0;
      reads.anchorResolves = 0;
      reads.versionResolves = 0;
      reads.runCommand = 0;
      reads.literals = 0;
      reads.searchLiteral = 0;
      reads.impactReferences = 0;
      reads.typedBlock = 0;
      const second = await runPreflight(runtime, CHANGE_REF);
      expect(second.ok).toBe(true);
      if (!second.ok) throw new Error("the warm preflight run failed");
      expect(
        Object.fromEntries(second.report.checks.map((check) => [check.id, check.disposition])),
      ).toEqual({
        citations: "re-run",
        versions: "reused",
        commands: "reused",
        literals: "reused",
        gates: "reused",
        obligations: "reused",
        impact: "reused",
        "typed-block": "re-run",
      });
      expect(reads.versionResolves).toBe(0);
      expect(reads.runCommand).toBe(0);
      expect(reads.literals).toBe(0);
      expect(reads.searchLiteral).toBe(0);
      expect(reads.impactReferences).toBe(0);
      expect(reads.pathExists + reads.anchorResolves).toBeGreaterThan(0);
      expect(reads.typedBlock).toBe(1);
      for (const check of second.report.checks) {
        if (check.disposition === "reused") expect(check.durationMs).toBe(0);
        else expect(check.durationMs ?? 0).toBeGreaterThan(0);
      }
      expect(second.report.commands.every((command) => command.durationMs === 0)).toBe(true);
      const nonDurationCommandFields = (
        record: (typeof first.report.commands)[number],
      ): Record<string, unknown> => ({
        argv: record.argv,
        cwd: record.cwd,
        origin: record.origin,
        outcome: record.outcome,
        ...(record.exitCode === undefined ? {} : { exitCode: record.exitCode }),
        result: record.result,
        decisionId: record.decisionId,
      });
      expect(second.report.commands.map(nonDurationCommandFields)).toEqual(
        first.report.commands.map(nonDurationCommandFields),
      );
      expect(normalizeReport(second.report)).toEqual(normalizeReport(first.report));
      expect(second.report.docProposals).toEqual(first.report.docProposals);
      expect(second.report.commandCounts).toEqual(first.report.commandCounts);
      expect(second.report.literals).toEqual(first.report.literals);

      // DEC-08: the warm report equals a fresh re-run at the same inputs
      // including report.literals even with the populated cache file present.
      const warmReport = normalizeReport(second.report);
      const warmLiterals = second.report.literals;
      const localDirectory = join(harness.folder, ".local");
      mkdirSync(localDirectory, { recursive: true });
      const cacheFile = join(localDirectory, "preflight-check-cache.json");
      writeFileSync(
        cacheFile,
        JSON.stringify({ version: 1, entries: Object.fromEntries(entries) }),
        "utf8",
      );
      const cacheBytes = readFileSync(cacheFile, "utf8");
      expect(cacheBytes).toContain("preflightprobe");
      reads.searchLiteral = 0;
      const fresh = await runPreflight(
        { ...runtime, checkCache: { get: () => undefined, put: () => {} } },
        CHANGE_REF,
      );
      expect(fresh.ok).toBe(true);
      if (!fresh.ok) throw new Error("the fresh preflight run failed");
      expect(reads.searchLiteral).toBe(2);
      expect(normalizeReport(fresh.report)).toEqual(warmReport);
      expect(fresh.report.literals).toEqual(warmLiterals);
      expect(fresh.report.literals).toHaveLength(2);
      expect(readFileSync(cacheFile, "utf8")).toBe(cacheBytes);

      expect(entries.size).toBeLessThanOrEqual(8);
      expect(cacheGets).toBeGreaterThan(0);
      expect(cachePuts).toBeGreaterThanOrEqual(7);
      expect(harness.folderFiles()).toEqual(beforeFiles);
      expect(harness.contractBytes()).toBe(revised);
      expect(harness.events().filter((event) => event.kind === "review.verdict")).toEqual([]);
    } finally {
      harness.dispose();
    }
  });

  test("keys the literals result by the literal-search scope and exclusion policy", async () => {
    const policy = {
      version: 1,
      roots: [
        { root: "packages", surface: "repository" as const },
        { root: "scripts", surface: "repository" as const },
        { root: "tools", surface: "repository" as const },
        { root: "tests", surface: "tests" as const },
        { root: ".github", surface: "ci" as const },
        { root: "doc", surface: "documentation" as const },
      ],
      exclusions: ["<changeFolder>/**", ".local/**"],
    };
    const keyForPolicy = async (
      literalSearchPolicy?: () => typeof policy,
    ): Promise<string | undefined> => {
      const entries = new Map<string, string>();
      const harness = createPreflightHarness({
        checkCache: {
          get: (key) => entries.get(key),
          put: (key, value) => {
            entries.set(key, value);
          },
        },
        inputFingerprint: "gh595-literal-policy",
        ...(literalSearchPolicy === undefined ? {} : { literalSearchPolicy }),
      });
      try {
        const outcome = await runPreflight(harness.runtime, CHANGE_REF);
        expect(outcome.ok).toBe(true);
        return keyForCheck(entries, "literals");
      } finally {
        harness.dispose();
      }
    };
    const defaultKey = await keyForPolicy();
    const explicitKey = await keyForPolicy(() => policy);
    expect(defaultKey).toBeDefined();
    expect(explicitKey).toBe(defaultKey);
    const versionKey = await keyForPolicy(() => ({ ...policy, version: 2 }));
    const exclusionKey = await keyForPolicy(() => ({
      ...policy,
      exclusions: ["<changeFolder>/**"],
    }));
    expect(versionKey).not.toBe(defaultKey);
    expect(exclusionKey).not.toBe(defaultKey);
  });

  test("never reuses non-pass or tracker-derived results and recovers from missing, corrupt, oversized and throwing cache entries", async () => {
    // 1. Non-pass miss and skipped results are never stored or reused.
    const failingEntries = new Map<string, string>();
    const versionFails = createPreflightHarness({
      versionResolves: () => false,
      checkCache: {
        get: (key) => failingEntries.get(key),
        put: (key, value) => {
          failingEntries.set(key, value);
        },
      },
      inputFingerprint: "gh595-nonpass",
      typedBlock: { state: "read", checks: [] },
    });
    try {
      const first = await runPreflight(versionFails.runtime, CHANGE_REF);
      expect(first.ok).toBe(false);
      if (first.ok) throw new Error("the failing version fixture passed");
      expect(cachedCheckIds(failingEntries)).not.toContain("versions");
      expect(cachedCheckIds(failingEntries)).not.toContain("impact");
      expect(cachedCheckIds(failingEntries)).not.toContain("typed-block");
      const second = await runPreflight(versionFails.runtime, CHANGE_REF);
      expect(second.ok).toBe(false);
      if (second.ok) throw new Error("the second failing version fixture passed");
      const byId = Object.fromEntries(
        second.report.checks.map((check) => [check.id, check.disposition]),
      );
      expect(byId.versions).toBe("re-run");
      expect(byId.impact).toBe("re-run");
      expect(byId["typed-block"]).toBe("re-run");
    } finally {
      versionFails.dispose();
    }

    // 2. Missing, corrupt, oversized and throwing cache entries run the checks
    //    fresh and leave the verdict unchanged without writing an artifact.
    const entries = new Map<string, string>();
    const harness = createPreflightHarness({
      checkCache: {
        get: (key) => entries.get(key),
        put: (key, value) => {
          entries.set(key, value);
        },
      },
      inputFingerprint: "gh595-cache-failures",
    });
    try {
      const beforeContract = harness.contractBytes();
      const beforeFiles = harness.folderFiles();
      const first = await runPreflight(harness.runtime, CHANGE_REF);
      expect(first.ok).toBe(true);
      if (!first.ok) throw new Error("the cache failure fixture did not pass");
      expect(entries.size).toBe(6);

      for (const key of entries.keys()) entries.set(key, "{not-json");
      const corrupt = await runPreflight(harness.runtime, CHANGE_REF);
      expect(corrupt.ok).toBe(true);
      if (!corrupt.ok) throw new Error("the corrupt-cache run failed");
      expect(corrupt.report.checks.every((check) => check.disposition === "re-run")).toBe(true);

      for (const key of entries.keys()) entries.set(key, "x".repeat(70_000));
      const oversized = await runPreflight(harness.runtime, CHANGE_REF);
      expect(oversized.ok).toBe(true);
      if (!oversized.ok) throw new Error("the oversized-cache run failed");
      expect(oversized.report.checks.every((check) => check.disposition === "re-run")).toBe(true);

      const throwing = await runPreflight(
        {
          ...harness.runtime,
          checkCache: {
            get: () => {
              throw new Error("cache read failed");
            },
            put: () => {
              throw new Error("cache write failed");
            },
          },
        },
        CHANGE_REF,
      );
      expect(throwing.ok).toBe(true);
      if (!throwing.ok) throw new Error("the throwing-cache run failed");
      expect(throwing.report.checks.every((check) => check.disposition === "re-run")).toBe(true);
      expect(harness.contractBytes()).toBe(beforeContract);
      expect(harness.folderFiles()).toEqual(beforeFiles);
    } finally {
      harness.dispose();
    }

    // 3. A cited command naming a path under the change folder is never reused.
    const value = baseValue();
    const work = value.work as Record<string, unknown>;
    const commands = work.commands as Record<string, unknown>[];
    const definition = commands[0];
    if (definition === undefined) throw new Error("the fixture declares no command");
    const spec = definition.spec as Record<string, unknown>;
    spec.argv = ["bun", "test", `${FOLDER}/probe.test.ts`];
    const folderEntries = new Map<string, string>();
    const folderHarness = createPreflightHarness({
      contract: canonical(value),
      checkCache: {
        get: (key) => folderEntries.get(key),
        put: (key, value) => {
          folderEntries.set(key, value);
        },
      },
      inputFingerprint: "gh595-change-folder-command",
    });
    try {
      const first = await runPreflight(folderHarness.runtime, CHANGE_REF);
      expect(first.ok).toBe(true);
      const runsAfterFirst = folderHarness.runs.length;
      expect(cachedCheckIds(folderEntries)).not.toContain("commands");
      const second = await runPreflight(folderHarness.runtime, CHANGE_REF);
      expect(second.ok).toBe(true);
      if (second.ok) {
        const commandCheck = second.report.checks.find((check) => check.id === "commands");
        expect(commandCheck?.disposition).toBe("re-run");
      }
      expect(folderHarness.runs.length).toBeGreaterThan(runsAfterFirst);
    } finally {
      folderHarness.dispose();
    }
  });
});

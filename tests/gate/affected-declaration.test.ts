/**
 * TC-DECL-001..008 — the affected-file declaration.
 *
 * The local git reads and the map reads are injected; no case runs a real
 * `git diff` against a moving base and no case starts a test run.
 */
import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import {
  type AffectedMap,
  type AffectedResult,
  type ChildRunInput,
  DATA_FILE_RELATIVE,
  type DeclarationOptions,
  declareAffected,
  evaluateDeclaration,
  type GitReader,
  loadMap,
  type MapEntry,
  parseBaseArguments,
  planSelection,
  resolveAffected,
  runAffected,
} from "../../scripts/gate/battery-durations";

const ROOT = process.cwd();
const BASE = "refs/heads/example-base";
const MAP = (name: string): string => `tests/fixtures/gate/maps/${name}`;
const PATHS = (name: string): string => `tests/fixtures/gate/changed-paths/${name}`;

const fixtureText = (relativePath: string): string =>
  readFileSync(join(ROOT, relativePath), "utf8");

const pathList = (name: string): string[] =>
  fixtureText(PATHS(name))
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

const mapText = (name: string): string => fixtureText(MAP(name));

const loadMapFixture = (name: string): AffectedMap => {
  const loaded = loadMap({ path: DATA_FILE_RELATIVE, text: mapText(name) });
  if ("kind" in loaded) throw new Error(`unexpected refusal ${loaded.code} for ${name}`);
  return loaded;
};

const loadMapOf =
  (text: string | undefined) =>
  (path: string): string | undefined =>
    path === DATA_FILE_RELATIVE ? text : undefined;

type GitScript = {
  committed?: string[];
  working?: string[];
  committedStatus?: number;
  workingStatus?: number;
};

const scriptedGit =
  (script: GitScript, calls: string[][]): GitReader =>
  (arguments_) => {
    calls.push([...arguments_]);
    const target = arguments_[2] ?? "";
    const isCommittedRange = target.endsWith("...HEAD");
    const status = isCommittedRange ? (script.committedStatus ?? 0) : (script.workingStatus ?? 0);
    if (status !== 0) return { status, stdout: "" };
    const paths = isCommittedRange ? (script.committed ?? []) : (script.working ?? []);
    return { status: 0, stdout: paths.length === 0 ? "" : `${paths.join("\n")}\n` };
  };

const undeliverableGit =
  (calls: string[][]): GitReader =>
  (arguments_) => {
    calls.push([...arguments_]);
    return undefined;
  };

const undecidedGit: GitReader = () => ({ status: 0, stdout: "" });

type DeclarationRun = {
  readonly result: ReturnType<typeof declareAffected>;
  readonly out: string;
  readonly calls: string[][];
};

const runDeclaration = (
  script: GitScript,
  map: string | undefined,
  base = BASE,
): DeclarationRun => {
  const calls: string[][] = [];
  const lines: string[] = [];
  const result = declareAffected({
    base,
    git: scriptedGit(script, calls),
    loadMap: loadMapOf(map),
    write: (line) => lines.push(line),
    writeDiagnostic: () => undefined,
  });
  return { result, out: lines.join("\n"), calls };
};

const sortedUnique = (values: readonly string[]): string[] =>
  [...new Set(values)].sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));

const resolveWith = (paths: readonly string[], entries: readonly MapEntry[]): AffectedResult =>
  resolveAffected({ changedPaths: paths, entries });

const yamlOf = (entries: readonly MapEntry[]): string =>
  [
    "version: 1",
    "budgetMs: 300000",
    "entries:",
    ...entries.flatMap((entry) => [
      `  - prefix: ${JSON.stringify(entry.prefix)}`,
      `    suites: [${entry.suites.map((suite) => JSON.stringify(suite)).join(", ")}]`,
    ]),
    "",
  ].join("\n");

const mkScratch = (): string => mkdtempSync(join(ROOT, "tmp/tmpdir/gate-424-decl-"));

const rmScratch = (root: string): void => {
  rmSync(root, { recursive: true, force: true });
};

const writeEmptyDocument = (root: string, timingPath: string): void => {
  const absolute = resolve(root, timingPath);
  mkdirSync(dirname(absolute), { recursive: true });
  writeFileSync(absolute, '{"version":1,"files":{}}', "utf8");
};

describe("TC-DECL-001 the declaration prints changed paths and affected test files", () => {
  test("every changed path, the working-tree path, the sorted affected set, and no test", () => {
    const committed = pathList("mixed.txt").slice(0, 4);
    const working = ["tests/checks/example-wt.test.ts"];
    const { result, out, calls } = runDeclaration({ committed, working }, mapText("valid.yaml"));
    expect(result.exitCode).toBe(0);
    for (const path of [...committed, ...working]) expect(out).toContain(path);
    expect(result.affected).toEqual(
      sortedUnique([
        "tests/structure",
        "tests/behaviour",
        "tests/boundaries",
        "tests/checks",
        "tests/gate",
        "tests/checks/example-wt.test.ts",
      ]),
    );
    expect(result.affected).toEqual(sortedUnique(result.affected));
    expect(new Set(result.affected).size).toBe(result.affected.length);
    expect(out).toContain(`base: ${BASE}`);
    expect(out).not.toContain("Per-file test durations");
    expect(calls.length).toBe(2);
  });
});

describe("TC-DECL-002 placement is the longest matching prefix with sorted suites", () => {
  const entries = (): readonly MapEntry[] => loadMapFixture("precedence.yaml").entries;

  test("a longer prefix wins over a shorter one", () => {
    const checks = resolveWith(["scripts/checks/new-code-naming.ts"], entries());
    expect(checks.placed[0]?.prefix).toBe("scripts/checks/");
    expect(checks.placed[0]?.suites).toEqual(["tests/checks"]);
    const gate = resolveWith(["scripts/gate/battery-durations.ts"], entries());
    expect(gate.placed[0]?.prefix).toBe("scripts/gate/");
    expect(gate.placed[0]?.suites).toEqual(["tests/gate"]);
  });

  test("the equality boundary and the separator boundary both hold", () => {
    const exact = resolveWith(["scripts/checks"], entries());
    expect(exact.placed[0]?.prefix).toBe("scripts/checks/");
    const extra = resolveWith(["scripts/checks-extra/file.ts"], entries());
    expect(extra.placed[0]?.prefix).toBe("scripts/");
    expect(extra.placed[0]?.suites).toEqual([]);
    const cheats = resolveWith(["scripts/cheats/x.ts"], entries());
    expect(cheats.placed[0]?.prefix).toBe("scripts/");
    const lookalike = resolveWith(["package.json.bak"], entries());
    expect(lookalike.placed.length).toBe(0);
    expect(lookalike.unplaced).toEqual(["package.json.bak"]);
  });

  test("the suites array is sorted, deduplicated, and independent of the entry order", () => {
    const pairs = ["packages/core/src/example.ts", "package.json"];
    const valid = loadMapFixture("valid.yaml").entries;
    const resolved = resolveWith(pairs, valid);
    expect(resolved.suites).toEqual(sortedUnique(resolved.suites));
    expect(new Set(resolved.suites).size).toBe(resolved.suites.length);
    expect(resolved.suites).toEqual(["tests/behaviour", "tests/boundaries", "tests/structure"]);

    const reversed = resolveWith(pairs, [...valid].reverse());
    expect(reversed.suites).toEqual(resolved.suites);

    const forward = runDeclaration({ committed: pairs }, yamlOf(valid));
    const backward = runDeclaration({ committed: pairs }, yamlOf([...valid].reverse()));
    expect(backward.out).toBe(forward.out);
  });
});

describe("TC-DECL-003 a documentation-only change states no test file is affected", () => {
  test("the changed paths are listed and the wording is explicit", () => {
    const { result, out } = runDeclaration(
      { committed: pathList("docs-only.txt") },
      mapText("valid.yaml"),
    );
    expect(result.exitCode).toBe(0);
    expect(out).toContain("no test file affected");
    expect(out).toContain("doc/example.md");
    expect(out).toContain("doc/templates/example.md");
    expect(out).not.toContain("run pending");
    expect(out).not.toContain("no tests selected yet");
    expect(out).not.toContain("pending");
    expect(out).not.toContain("unplaced paths");
    expect(result.unplaced).toEqual([]);
    expect(planSelection({ declared: result.affected, executed: [] }).nothingSelected).toBe(true);
  });
});

describe("TC-DECL-004 an unplaced path is named and fails open at exit 0", () => {
  test("the unplaced paths are named and the whole battery is announced", () => {
    const committed = [...pathList("unplaced.txt"), "doc/example.md"];
    const { result, out } = runDeclaration({ committed }, mapText("docs-only.yaml"));
    expect(result.exitCode).toBe(0);
    expect(result.exitCode).not.toBe(2);
    expect(out).toContain("unplaced paths");
    expect(out).toContain("Makefile");
    expect(out).toContain("packages/core/README.md");
    expect(out).toContain("whole battery will run");
    expect(out).toContain("doc/example.md");
    expect(result.unplaced).toEqual(["Makefile", "packages/core/README.md"]);
    expect(result.failOpen).toBe("unplaced-path");
  });
});

describe("TC-DECL-005 a broken or missing map never yields a narrow selection", () => {
  test("an absent map is refused by name and fails open", () => {
    const { result, out } = runDeclaration({ committed: ["doc/example.md"] }, undefined);
    expect(result.exitCode).toBe(0);
    expect(result.failOpen).toBe("absent-map");
    expect(out).toContain(DATA_FILE_RELATIVE);
    expect(out).toContain("was not found");
    expect(out).toContain("whole battery");
    expect(out).not.toContain("affected test files");
  });

  test("an unparseable map is refused by name and fails open", () => {
    const { result, out } = runDeclaration(
      { committed: ["doc/example.md"] },
      mapText("unparseable.yaml"),
    );
    expect(result.failOpen).toBe("unparseable-map");
    expect(out).toContain(DATA_FILE_RELATIVE);
    expect(out).toContain("not valid YAML");
    expect(out).not.toContain("affected test files");
  });

  test("an unknown version names the observed and supported versions", () => {
    const { result, out } = runDeclaration(
      { committed: ["doc/example.md"] },
      mapText("unknown-version.yaml"),
    );
    expect(result.failOpen).toBe("unknown-version");
    expect(out).toContain("2");
    expect(out).toContain("1");
    expect(out).toContain(DATA_FILE_RELATIVE);
  });

  test("a map missing a required key is refused, never read as empty", () => {
    const missingBudget = loadMap({ path: DATA_FILE_RELATIVE, text: mapText("missing-key.yaml") });
    expect("kind" in missingBudget).toBe(true);
    if ("kind" in missingBudget) {
      expect(missingBudget.code).toBe("map.missing-key");
      expect(missingBudget.detail).toContain("budgetMs");
    }
    const noEntries = loadMap({
      path: DATA_FILE_RELATIVE,
      text: "version: 1\nbudgetMs: 300000\n",
    });
    expect("kind" in noEntries).toBe(true);
    if ("kind" in noEntries) expect(noEntries.code).toBe("map.missing-key");
    const { out } = runDeclaration({ committed: ["doc/example.md"] }, mapText("missing-key.yaml"));
    expect(out).toContain("whole battery");
    expect(out).not.toContain("affected test files");
  });
});

describe("TC-DECL-006 an unresolvable base fails open at 0; a malformed invocation exits 2", () => {
  test("a git failure names the base and makes no second attempt", () => {
    const calls: string[][] = [];
    const lines: string[] = [];
    const result = declareAffected({
      base: BASE,
      git: undeliverableGit(calls),
      loadMap: loadMapOf(mapText("valid.yaml")),
      write: (line) => lines.push(line),
      writeDiagnostic: () => undefined,
    });
    expect(result.exitCode).toBe(0);
    expect(result.failOpen).toBe("unresolvable-base");
    expect(lines.join("\n")).toContain(BASE);
    expect(lines.join("\n")).toContain("could not be resolved");
    expect(lines.join("\n")).toContain("whole battery");
    expect(lines.join("\n")).not.toContain("changed paths");
    expect(calls.length).toBe(1);
  });

  test("a non-zero git status is the same fail-open arm", () => {
    const { result, out } = runDeclaration({ committedStatus: 128 }, mapText("valid.yaml"));
    expect(result.exitCode).toBe(0);
    expect(result.failOpen).toBe("unresolvable-base");
    expect(out).toContain("128");
  });

  test("a malformed invocation exits 2 with a diagnostic and no declaration", () => {
    const lines: string[] = [];
    const diagnostics: string[] = [];
    const result = declareAffected({
      base: undefined,
      git: undecidedGit,
      loadMap: loadMapOf(mapText("valid.yaml")),
      write: (line) => lines.push(line),
      writeDiagnostic: (line) => diagnostics.push(line),
    });
    expect(result.exitCode).toBe(2);
    expect(diagnostics.join("\n")).toContain("--base");
    expect(lines.length).toBe(0);
    expect(result.changedPaths).toEqual([]);
  });

  test("a flag-like --base value exits 2 before any git read", () => {
    const calls: string[][] = [];
    const lines: string[] = [];
    const diagnostics: string[] = [];
    const result = declareAffected({
      base: "--not-a-ref",
      git: scriptedGit({ committed: ["doc/example.md"] }, calls),
      loadMap: loadMapOf(mapText("valid.yaml")),
      write: (line) => lines.push(line),
      writeDiagnostic: (line) => diagnostics.push(line),
    });
    expect(result.exitCode).toBe(2);
    expect(calls.length).toBe(0);
    expect(lines.length).toBe(0);
    expect(diagnostics.join("\n")).toContain("--not-a-ref");
    expect(diagnostics.join("\n")).toContain("not a usable base reference");

    const parsed = parseBaseArguments(["--base", "-x"]);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.detail).toContain("-x");
    expect(parseBaseArguments(["--base", "refs/heads/example-base"]).ok).toBe(true);
  });
});

describe("TC-DECL-007 the declaration is read-only and executes no test", () => {
  test("only the two declared git reads and one map read occur, and no child seam is touched", () => {
    const calls: string[][] = [];
    const mapReads: string[] = [];
    let childCalls = 0;
    const options: DeclarationOptions & { readonly childRunner?: () => void } = {
      base: BASE,
      git: scriptedGit({ committed: ["doc/example.md"], working: [] }, calls),
      loadMap: (path) => {
        mapReads.push(path);
        return mapText("valid.yaml");
      },
      write: () => undefined,
      writeDiagnostic: () => undefined,
      childRunner: () => {
        childCalls += 1;
      },
    };
    const result = declareAffected(options);
    expect(result.exitCode).toBe(0);
    expect(childCalls).toBe(0);
    expect(calls.length).toBe(2);
    expect(calls[0]).toEqual(["diff", "--name-only", `${BASE}...HEAD`]);
    expect(calls[1]).toEqual(["diff", "--name-only", BASE]);
    expect(mapReads).toEqual([DATA_FILE_RELATIVE]);
  });
});

describe("TC-DECL-008 self-selection covers changed test files and fixtures stay unplaced", () => {
  test("Arm A: a changed *.test.ts self-selects and is never unplaced", () => {
    const committed = pathList("self-selection.txt");
    const { result, out } = runDeclaration({ committed }, mapText("valid.yaml"));
    expect(result.exitCode).toBe(0);
    expect(result.affected).toContain("tests/behaviour/example-a.test.ts");
    expect(
      result.affected.filter((suite) => suite === "tests/behaviour/example-a.test.ts").length,
    ).toBe(1);
    expect(result.affected).toEqual(
      sortedUnique([
        "tests/behaviour/example-a.test.ts",
        "tests/structure",
        "tests/behaviour",
        "tests/boundaries",
      ]),
    );
    expect(result.unplaced).toEqual([]);
    expect(out).not.toContain("unplaced paths");
    expect(out).not.toContain("whole battery");
  });

  test("Arm A: the selective plan runs the self-selected file when --changed selects nothing", async () => {
    const root = mkScratch();
    try {
      const calls: string[][] = [];
      const outcome = await runAffected({
        base: BASE,
        root,
        git: scriptedGit({ committed: pathList("self-selection.txt") }, []),
        loadMap: loadMapOf(mapText("valid.yaml")),
        pathExists: () => true,
        childRunner: (input: ChildRunInput) => {
          calls.push([...input.arguments]);
          if (input.arguments.some((token) => token.startsWith("--changed="))) {
            writeEmptyDocument(root, input.timingPath);
          }
          return { code: 0 };
        },
        write: () => undefined,
        writeDiagnostic: () => undefined,
      });
      expect(calls.length).toBe(2);
      const stepTwo = calls[1] ?? [];
      expect(stepTwo).toContain("tests/behaviour/example-a.test.ts");
      expect(stepTwo).not.toContain("--changed");
      expect(
        calls.some(
          (call) =>
            call.includes("tests/behaviour/daemon-foreground-stop-latency.test.ts") ||
            call.includes("tests/behaviour/projects-performance.test.ts"),
        ),
      ).toBe(false);
      expect(outcome.exitCode).toBe(0);
      expect(outcome.remainder).toContain("tests/behaviour/example-a.test.ts");
    } finally {
      rmScratch(root);
    }
  });

  test("Arm A negative control: a non-test file under tests/ is unplaced", () => {
    const resolved = resolveWith(["tests/gate/helpers.ts"], loadMapFixture("valid.yaml").entries);
    expect(resolved.placed.length).toBe(0);
    expect(resolved.unplaced).toEqual(["tests/gate/helpers.ts"]);
  });

  test("Arm B: a changed fixture is unplaced and runs the whole battery", async () => {
    const { out, result } = runDeclaration(
      { committed: pathList("fixture-only.txt") },
      mapText("valid.yaml"),
    );
    expect(result.unplaced).toEqual(["tests/fixtures/gate/data/example.json"]);
    expect(out).toContain("whole battery will run");
    expect(out).not.toContain("affected test files");
    expect(result.affected).toEqual([]);

    const root = mkScratch();
    try {
      const invocations: string[][] = [];
      const outcome = await runAffected({
        base: BASE,
        root,
        git: scriptedGit({ committed: pathList("fixture-only.txt") }, []),
        loadMap: loadMapOf(mapText("valid.yaml")),
        pathExists: () => true,
        childRunner: (input: ChildRunInput) => {
          invocations.push([...input.arguments]);
          return { code: 0 };
        },
        write: () => undefined,
        writeDiagnostic: () => undefined,
      });
      expect(invocations.length).toBe(3);
      expect(invocations[0]).not.toContain("--changed");
      expect(invocations[1]).toContain("--max-concurrency=1");
      expect(invocations[1]).not.toContain("--parallel");
      expect(invocations[1]).toContain("tests/checks/forbidden-literals.test.ts");
      expect(invocations[1]).toContain("tests/checks/privacy-release.test.ts");
      expect(invocations[1]).toContain("tests/checks/namespace-gate-binding.test.ts");
      expect(invocations[2]).toContain("--max-concurrency=1");
      expect(invocations[2]).not.toContain("--parallel");
      expect(invocations[2]).not.toContain(
        "tests/behaviour/daemon-foreground-stop-latency.test.ts",
      );
      expect(invocations[2]).not.toContain("tests/behaviour/projects-performance.test.ts");
      expect(invocations[2]).toContain(
        "tests/conformance/dispatch/dispatch-parity-battery.test.ts",
      );
      expect(outcome.failOpen).toBe("unplaced-path");
      expect(outcome.exitCode).toBe(0);
    } finally {
      rmScratch(root);
    }
  });
});

describe("evaluateDeclaration is the non-printing seam", () => {
  test("it returns the same evaluation without writing", () => {
    const evaluation = evaluateDeclaration({
      base: BASE,
      git: scriptedGit({ committed: ["doc/example.md"], working: [] }, []),
      loadMap: loadMapOf(mapText("valid.yaml")),
    });
    expect(evaluation.changedPaths).toEqual(["doc/example.md"]);
    expect(evaluation.affected).toEqual([]);
    expect(evaluation.failOpen).toBeUndefined();
  });
});

/**
 * TC-SCAFFOLD-018 / 024 / 037 / 038 — CI check mutations.
 *
 * Each check passes on the live tree and fails on a mutated temp copy, naming
 * the diverging location (pins), the injected construct (bindingness), the
 * floating ref (supply chain), or the advisory (vulnerability gate).
 */
import { describe, expect, test } from "bun:test";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { parse as parseYaml } from "yaml";
import { readCiWorkflowJobNames } from "../../packages/adapters/src/file/ci-workflow";
import {
  DEDICATED_CI_ONLY_SUITES,
  WALL_CLOCK_BUDGET_SUITES,
} from "../../scripts/gate/battery-durations";
import {
  scanText as scanBindingness,
  validate as validateBindingness,
} from "../../scripts/checks/ci-bindingness";
import {
  scanText as scanSupplyChain,
  validate as validateSupplyChain,
} from "../../scripts/checks/ci-supply-chain";
import {
  BASH_JOBS,
  BRANCH_A_REPLACEMENTS,
  CI_OPERATION_COVERAGE,
  CONCURRENCY_CANCEL_EXPRESSION,
  CONCURRENCY_GROUP,
  FAN_IN_DISPLAY_NAME,
  FAN_IN_EVALUATOR_STEP,
  FAN_IN_JOB_ID,
  LOCAL_CHECK_STEPS,
  MAPPED_EXECUTION_JOBS,
  REQUIRED_OPERATIONS,
  collectWorkflowWiring,
  concurrencyFailures,
  coverageViolations,
  fanInJobFailures,
  removedLineViolations,
  TS_JOBS,
  validate as validateTopology,
} from "../../scripts/checks/ci-topology";
import { runSyncCheck } from "../../scripts/checks/error-table-sync";
import { validate as validateSeatBinding } from "../../scripts/checks/harness-seat-binding";
import { validate as validatePins } from "../../scripts/checks/pin-equality";
import { validate as validateScriptSurface } from "../../scripts/checks/script-surface";
import {
  classifyAuditOutput,
  evaluateReport,
  loadAccepted,
  validateFixture,
  validate as validateVulnerabilities,
} from "../../scripts/checks/vulnerability-gate";

const ROOT = process.cwd();
const PIN_FILES = [
  ".bun-version",
  "package.json",
  ".github/workflows/ci.yml",
  ".github/workflows/release.yml",
];

const GH665_EVIDENCE_PATH =
  "doc/changes/2026-12/2026-12-24--GH-665--required-ci-fan-in/ci-fan-in-evidence.md";

const gh665BranchDecision = (): "a" | "b" => {
  const match = /branch decision:\s*\(([ab])\)/i.exec(
    readFileSync(join(ROOT, GH665_EVIDENCE_PATH), "utf8"),
  );
  const token = match?.[1]?.toLowerCase();
  if (token !== "a" && token !== "b") throw new Error("GH-665 branch decision is missing");
  return token;
};

const GH665_FAN_IN_EVALUATOR_SCRIPT = [
  "set -euo pipefail",
  "node <<'NODE'",
  'const needs = JSON.parse(process.env.NEEDS_JSON ?? "{}");',
  'const expected = (process.env.EXPECTED_MEMBERS ?? "").split(/\\s+/).filter(Boolean);',
  'const sha = process.env.EVALUATED_SHA ?? "";',
  "if (!/^[0-9a-f]{40}$/.test(sha)) {",
  '  console.error(`ts-fan-in: evaluated SHA ${sha || "(missing)"} is not a full commit`);',
  "  process.exit(1);",
  "}",
  "const missing = [];",
  "const failed = [];",
  "for (const member of expected) {",
  "  if (!(member in needs)) {",
  "    missing.push(member);",
  "    continue;",
  "  }",
  "  const result = needs[member]?.result;",
  '  if (result !== "success") failed.push(`${member}(${result ?? "unknown"})`);',
  "}",
  "if (missing.length > 0 || failed.length > 0) {",
  "  const names = [",
  "    ...failed,",
  "    ...missing.map((member) => `${member}(missing)`),",
  '  ].join(", ");',
  "  console.error(`ts-fan-in: evaluated SHA ${sha} rejected; failing members: ${names}`);",
  "  process.exit(1);",
  "}",
  "console.log(`ts-fan-in: all ${expected.length} mapped members succeeded at ${sha}`);",
  "NODE",
].join("\n");

/** Test-only GH-665 fan-in fixture: branch (b) keeps these negative fixtures out
 * of the live workflow and verifies ci-bindingness refuses the construct. */
const gh665FanInFixture = (): string => {
  const needs = MAPPED_EXECUTION_JOBS.map((id) => `      - ${id}`).join("\n");
  const expected = MAPPED_EXECUTION_JOBS.join(" ");
  return [
    "jobs:",
    `  ${FAN_IN_JOB_ID}:`,
    `    name: ${FAN_IN_DISPLAY_NAME}`,
    "    needs:",
    needs,
    "    if: always()",
    "    runs-on: ubuntu-latest",
    "    permissions:",
    "      contents: read",
    "    steps:",
    "      - name: Checkout repository",
    "        uses: actions/checkout@11d5960a326750d5838078e36cf38b85af677262",
    "        with:",
    "          fetch-depth: 0",
    `      - name: ${FAN_IN_EVALUATOR_STEP}`,
    "        env:",
    "          EVALUATED_SHA: ${{ github.event.pull_request.head.sha || github.sha }}",
    "          NEEDS_JSON: ${{ toJSON(needs) }}",
    `          EXPECTED_MEMBERS: "${expected}"`,
    "        run: |",
    ...GH665_FAN_IN_EVALUATOR_SCRIPT.split("\n").map((line) => `          ${line}`),
  ].join("\n");
};

const makePinTree = (): string => {
  const directory = mkdtempSync(join(tmpdir(), "pins-"));
  for (const relative of PIN_FILES) {
    const target = join(directory, relative);
    mkdirSync(dirname(target), { recursive: true });
    cpSync(join(ROOT, relative), target);
  }
  return directory;
};

describe("pin equality", () => {
  test("live tree passes", () => {
    expect(validatePins(ROOT)).toEqual([]);
  }, 30_000);

  test("each of the four copies diverges by name", () => {
    const mutations: Array<[string, (directory: string) => void, string]> = [
      [
        ".bun-version",
        (directory) => writeFileSync(join(directory, ".bun-version"), "9.9.9\n"),
        "engines.bun",
      ],
      [
        "package.json engines.bun",
        (directory) => {
          const path = join(directory, "package.json");
          const manifest = JSON.parse(readFileSync(path, "utf8")) as {
            engines: { bun: string };
          };
          manifest.engines.bun = "9.9.9";
          writeFileSync(path, JSON.stringify(manifest, null, 2));
        },
        "engines.bun",
      ],
      [
        "ci.yml env.BUN_VERSION",
        (directory) => {
          const path = join(directory, ".github/workflows/ci.yml");
          writeFileSync(
            path,
            readFileSync(path, "utf8").replace('BUN_VERSION: "1.4.4"', 'BUN_VERSION: "9.9.9"'),
          );
        },
        "ci.yml env.BUN_VERSION",
      ],
      [
        "release.yml bun-version",
        (directory) => {
          const path = join(directory, ".github/workflows/release.yml");
          writeFileSync(
            path,
            readFileSync(path, "utf8").replaceAll('bun-version: "1.4.4"', 'bun-version: "9.9.9"'),
          );
        },
        "release.yml bun-version",
      ],
    ];
    for (const [label, mutate, expected] of mutations) {
      const directory = makePinTree();
      try {
        mutate(directory);
        const failures = validatePins(directory);
        expect(
          failures.some((message) => message.includes(expected)),
          label,
        ).toBe(true);
        expect(
          failures.some((message) => message.includes("9.9.9")),
          label,
        ).toBe(true);
      } finally {
        rmSync(directory, { recursive: true, force: true });
      }
    }
  }, 30_000);

  test("range and latest shapes are rejected", () => {
    const shape = JSON.parse(
      readFileSync(join(ROOT, "tests/fixtures/pins/shape.json"), "utf8"),
    ) as { rejected: string[] };
    for (const value of shape.rejected) {
      const directory = makePinTree();
      try {
        writeFileSync(join(directory, ".bun-version"), `${value}\n`);
        expect(
          validatePins(directory).some((message) => message.includes("must be an exact")),
          value,
        ).toBe(true);
      } finally {
        rmSync(directory, { recursive: true, force: true });
      }
    }
  }, 30_000);
});

describe("CI bindingness", () => {
  test("live workflow is binding", () => {
    expect(validateBindingness(ROOT)).toEqual([]);
  }, 30_000);

  test("an injected continue-on-error is caught by job name", () => {
    const text = readFileSync(join(ROOT, ".github/workflows/ci.yml"), "utf8").replace(
      "  ts-boundaries:\n",
      "  ts-boundaries:\n    continue-on-error: true\n",
    );
    const failures = scanBindingness(text);
    expect(failures.some((message) => message.includes("ts-boundaries"))).toBe(true);
    expect(failures.some((message) => message.includes("continue-on-error"))).toBe(true);
  }, 30_000);
});

describe("CI supply chain", () => {
  test("live workflow is SHA-pinned with least privilege", () => {
    expect(validateSupplyChain(ROOT)).toEqual([]);
  }, 30_000);

  test("a floating tag is caught by name", () => {
    const text = readFileSync(join(ROOT, ".github/workflows/ci.yml"), "utf8").replace(
      "actions/checkout@11d5960a326750d5838078e36cf38b85af677262",
      "actions/checkout@v4",
    );
    const failures = scanSupplyChain(text);
    expect(failures.some((message) => message.includes("actions/checkout@v4"))).toBe(true);
  }, 30_000);
});

describe("vulnerability gate", () => {
  test("the committed lockfile has no high/critical advisories", () => {
    expect(validateVulnerabilities(ROOT)).toEqual([]);
  }, 240_000);

  test("classification helper treats a recognized moderate-only report at non-zero exit clean and fails closed on non-report JSON, non-JSON and high/critical advisories", () => {
    const moderateOnly = JSON.stringify({
      metadata: {
        vulnerabilities: { info: 0, low: 0, moderate: 1, high: 0, critical: 0 },
      },
      advisories: {
        "1253088": {
          severity: "moderate",
          module_name: "semver",
          title: "semver vulnerable to Regular Expression Denial of Service",
        },
      },
    });
    const clean = classifyAuditOutput(moderateOnly, 1, "", []);
    expect(clean).toEqual([]);
    expect(clean.some((message) => message.includes("without a parseable finding"))).toBe(false);

    for (const nonReport of ["{}", "[]", JSON.stringify({ metadata: { vulnerabilities: {} } })]) {
      const failures = classifyAuditOutput(nonReport, 1, "", []);
      expect(failures.length, nonReport).toBeGreaterThan(0);
      expect(
        failures.some(
          (message) =>
            message.includes("not recognized") || message.includes("without a parseable finding"),
        ),
        nonReport,
      ).toBe(true);
    }
    const nonNumeric = JSON.stringify({ metadata: { vulnerabilities: { high: "0" } } });
    expect(classifyAuditOutput(nonNumeric, 1, "", []).length).toBeGreaterThan(0);

    const nonJson = classifyAuditOutput("not json at all", 1, "audit crashed", []);
    expect(nonJson.some((message) => message.includes("not JSON"))).toBe(true);

    for (const severity of ["high", "critical"]) {
      const report = JSON.stringify({
        metadata: {
          vulnerabilities: {
            info: 0,
            low: 0,
            moderate: 0,
            high: severity === "high" ? 1 : 0,
            critical: severity === "critical" ? 1 : 0,
          },
        },
        advisories: {
          "1001": {
            severity,
            module_name: "example-package",
            title: "Prototype pollution in example-package",
          },
        },
      });
      const failures = classifyAuditOutput(report, 1, "", []);
      expect(failures).toHaveLength(1);
      expect(failures[0]).toContain("example-package");
      expect(failures[0]).toContain(severity);
      expect(failures[0]).toContain("Prototype pollution in example-package");
    }
  }, 30_000);

  test("a fixture advisory makes the gate fail", () => {
    const failures = validateFixture(ROOT);
    expect(failures.some((message) => message.includes("high"))).toBe(true);
  }, 30_000);

  test("an unexpired acceptance suppresses exactly the named advisory", () => {
    const report = {
      advisories: {
        "1": {
          severity: "high",
          module_name: "picomatch",
          title: "picomatch vulnerable to ReDoS through single-branch repeated extglobs",
        },
      },
    };
    const accepted = [
      {
        package: "picomatch",
        title: "picomatch vulnerable to ReDoS through single-branch repeated extglobs",
        reason: "test",
        expiresOn: "2099-01-01",
      },
    ];
    expect(evaluateReport(report, accepted)).toEqual([]);
    const other = [
      {
        package: "other-package",
        title: "picomatch vulnerable",
        reason: "test",
        expiresOn: "2099-01-01",
      },
    ];
    expect(evaluateReport(report, other)).toHaveLength(1);
  }, 30_000);

  test("a non-zero audit exit with zero own vulnerability counts fails closed", () => {
    const report = {
      metadata: {
        vulnerabilities: { info: 0, low: 0, moderate: 0, high: 0, critical: 0 },
      },
      advisories: {},
    };
    const failures = validateVulnerabilities(ROOT, () => ({
      status: 1,
      stdout: JSON.stringify(report),
      stderr: "",
    }));
    expect(failures.some((message) => message.includes("fails closed"))).toBe(true);
  }, 30_000);

  test("inner-shape drift with empty vulnerability counts and no advisories fails closed", () => {
    const report = { metadata: { vulnerabilities: {} } };
    const failures = validateVulnerabilities(ROOT, () => ({
      status: 1,
      stdout: JSON.stringify(report),
      stderr: "",
    }));
    expect(failures.some((message) => message.includes("fails closed"))).toBe(true);
  }, 30_000);

  test("a parsed moderate-only non-zero audit report is accepted", () => {
    const report = {
      metadata: {
        vulnerabilities: { info: 0, low: 1, moderate: 2, high: 0, critical: 0 },
      },
      advisories: {
        "1": { severity: "moderate", module_name: "pkg", title: "moderate issue" },
      },
    };
    expect(
      validateVulnerabilities(ROOT, () => ({
        status: 1,
        stdout: JSON.stringify(report),
        stderr: "",
      })),
    ).toEqual([]);
  }, 30_000);

  test("unparseable audit output fails closed", () => {
    const failures = validateVulnerabilities(ROOT, () => ({
      status: 1,
      stdout: "not json at all",
      stderr: "audit failed",
    }));
    expect(failures.some((message) => message.includes("not JSON"))).toBe(true);
    expect(failures.some((message) => message.includes("fails closed"))).toBe(true);
  }, 30_000);

  test("an expired acceptance is dropped at load time", () => {
    const directory = mkdtempSync(join(tmpdir(), "vuln-accepted-"));
    try {
      mkdirSync(join(directory, "scripts/checks"), { recursive: true });
      writeFileSync(
        join(directory, "scripts/checks/vulnerability-accepted.json"),
        JSON.stringify({
          accepted: [
            { package: "picomatch", title: "t", reason: "r", expiresOn: "2000-01-01" },
            { package: "picomatch", title: "t", reason: "r", expiresOn: "2099-01-01" },
          ],
        }),
      );
      // loadAccepted reads scripts/checks/vulnerability-accepted.json under the root
      expect(loadAccepted(directory, new Date("2026-11-17T00:00:00Z"))).toHaveLength(1);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }, 30_000);
});

const makeWiringTree = (workflows: Record<string, string>): string => {
  const directory = mkdtempSync(join(tmpdir(), "ci-wiring-"));
  mkdirSync(join(directory, ".github/workflows"), { recursive: true });
  mkdirSync(join(directory, "scripts/checks"), { recursive: true });
  writeFileSync(join(directory, ".github/workflows/ci.yml"), "name: CI\n");
  for (const [name, text] of Object.entries(workflows)) {
    writeFileSync(join(directory, ".github/workflows", name), text);
  }
  writeFileSync(join(directory, "scripts/checks/wired-in-workflow.ts"), "export {};\n");
  writeFileSync(join(directory, "scripts/checks/wired-in-package.ts"), "export {};\n");
  writeFileSync(join(directory, "scripts/checks/wired-nowhere.ts"), "export {};\n");
  writeFileSync(
    join(directory, "package.json"),
    JSON.stringify({ scripts: { check: "bun run scripts/checks/wired-in-package.ts" } }),
  );
  return directory;
};

describe("CI topology", () => {
  test("bash jobs intact, TS jobs complete, triggers and wiring correct", () => {
    expect(validateTopology(ROOT)).toEqual([]);
  }, 30_000);

  test("the workflow declares the head-keyed concurrency posture", () => {
    const workflow = parseYaml(readFileSync(join(ROOT, ".github/workflows/ci.yml"), "utf8")) as {
      concurrency?: unknown;
    };
    expect(concurrencyFailures(workflow.concurrency)).toEqual([]);
    expect(concurrencyFailures({ ...(workflow.concurrency as object) })).toEqual([]);
  }, 30_000);

  test("a missing block, a group that is not head-keyed and an integration-ref cancellation are refused", () => {
    const correct = {
      group: CONCURRENCY_GROUP,
      "cancel-in-progress": CONCURRENCY_CANCEL_EXPRESSION,
    };
    expect(concurrencyFailures(correct)).toEqual([]);
    expect(concurrencyFailures(undefined).length).toBeGreaterThan(0);
    expect(
      concurrencyFailures({ ...correct, group: "${{ github.workflow }}-${{ github.ref }}" }).some(
        (message) => message.includes("head-keyed"),
      ),
    ).toBe(true);
    for (const cancel of [
      "true",
      "${{ github.ref != 'refs/heads/main' }}",
      "${{ github.ref == 'refs/heads/main' }}",
    ]) {
      expect(
        concurrencyFailures({ ...correct, "cancel-in-progress": cancel }).some((message) =>
          message.includes("cancel-in-progress"),
        ),
        cancel,
      ).toBe(true);
    }
  }, 30_000);

  test("a module named only inside a workflow file counts as wired", () => {
    const directory = makeWiringTree({
      "extra-check.yml":
        "name: Extra\njobs:\n  check:\n    steps:\n      - run: bun run scripts/checks/wired-in-workflow.ts\n",
    });
    try {
      const failures = validateTopology(directory);
      expect(failures.some((message) => message.includes("wired-in-workflow.ts"))).toBe(false);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }, 30_000);

  test("a module named nowhere still fails the wiring rule", () => {
    const directory = makeWiringTree({});
    try {
      expect(
        validateTopology(directory).some((message) =>
          message.includes("wired-nowhere.ts is not invoked"),
        ),
      ).toBe(true);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }, 30_000);

  test("the workflows directory is read in sorted, deterministic order", () => {
    const directory = makeWiringTree({
      "zeta.yml": "name: Zeta\n",
      "alpha.yml": "name: Alpha\n",
      "middle.yml": "name: Middle\n",
    });
    try {
      const wiring = collectWorkflowWiring(directory);
      expect(wiring.files).toEqual(["alpha.yml", "ci.yml", "middle.yml", "zeta.yml"]);
      expect(wiring.text.indexOf("name: Alpha")).toBeLessThan(wiring.text.indexOf("name: Middle"));
      expect(wiring.text.indexOf("name: Middle")).toBeLessThan(wiring.text.indexOf("name: Zeta"));
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }, 30_000);

  test("an unreadable workflows directory fails closed", () => {
    const directory = mkdtempSync(join(tmpdir(), "ci-wiring-missing-"));
    try {
      const wiring = collectWorkflowWiring(directory);
      expect(wiring.files).toEqual([]);
      expect(wiring.failures.some((message) => message.includes("unreadable"))).toBe(true);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }, 30_000);
});

const CI_PATH = ".github/workflows/ci.yml";
const SCAN_JOB = "ts-forbidden-literals";

const jobBlock = (text: string, jobId: string): string => {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => line === `  ${jobId}:`);
  if (start < 0) return "";
  let end = lines.length;
  for (let index = start + 1; index < lines.length; index += 1) {
    if (/^ {2}[a-z0-9-]+:\s*$/.test(lines[index] as string)) {
      end = index;
      break;
    }
  }
  return lines.slice(start, end).join("\n");
};

const replaceInJob = (text: string, jobId: string, search: string, replacement: string): string => {
  const block = jobBlock(text, jobId);
  return block.length === 0 ? text : text.replace(block, block.replace(search, replacement));
};

const makeWorkflowTree = (mutate: (text: string) => string): string => {
  const directory = mkdtempSync(join(tmpdir(), "ci-forbidden-job-"));
  mkdirSync(join(directory, ".github/workflows"), { recursive: true });
  cpSync(join(ROOT, "scripts/checks"), join(directory, "scripts/checks"), { recursive: true });
  cpSync(join(ROOT, "package.json"), join(directory, "package.json"));
  const text = readFileSync(join(ROOT, CI_PATH), "utf8");
  writeFileSync(join(directory, CI_PATH), mutate(text));
  return directory;
};

const BASELINE_FETCH_STEP =
  "      - name: Fetch the recorded corpus baseline\n        run: git fetch --no-tags origin 32784affbb8a1b82a57b6c4578a331b8bd99b4c4\n";

describe("forbidden-literal CI job", () => {
  test("live job is declared with full history, baseline fetch, and the gate command", () => {
    expect(validateTopology(ROOT)).toEqual([]);
    const text = readFileSync(join(ROOT, CI_PATH), "utf8");
    const block = jobBlock(text, SCAN_JOB);
    expect(block).toContain("fetch-depth: 0");
    expect(block).toContain("32784affbb8a1b82a57b6c4578a331b8bd99b4c4");
    expect(block).toContain("bun run scripts/checks/forbidden-literals.ts");
    expect(block).not.toContain("continue-on-error");
  }, 30_000);

  test("continue-on-error on the scan job fails bindingness naming the job", () => {
    const text = readFileSync(join(ROOT, CI_PATH), "utf8").replace(
      `  ${SCAN_JOB}:\n`,
      `  ${SCAN_JOB}:\n    continue-on-error: true\n`,
    );
    const failures = scanBindingness(text);
    expect(failures.some((message) => message.includes(SCAN_JOB))).toBe(true);
    expect(failures.some((message) => message.includes("continue-on-error"))).toBe(true);
  }, 30_000);

  test("removing the job from ci.yml fails topology naming it", () => {
    const directory = makeWorkflowTree((text) => text.replace(jobBlock(text, SCAN_JOB), ""));
    try {
      expect(validateTopology(directory).some((message) => message.includes(SCAN_JOB))).toBe(true);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }, 30_000);

  test("removing the baseline fetch step fails naming the missing baseline fetch", () => {
    const directory = makeWorkflowTree((text) => text.replace(BASELINE_FETCH_STEP, ""));
    try {
      expect(
        validateTopology(directory).some((message) => message.includes("missing baseline fetch")),
      ).toBe(true);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }, 30_000);

  test("a shallow checkout without the baseline fetch fails closed", () => {
    const directory = makeWorkflowTree((text) =>
      replaceInJob(
        text.replace(BASELINE_FETCH_STEP, ""),
        SCAN_JOB,
        "fetch-depth: 0",
        "fetch-depth: 1",
      ),
    );
    try {
      const failures = validateTopology(directory);
      expect(failures.some((message) => message.includes("full history"))).toBe(true);
      expect(failures.some((message) => message.includes("missing baseline fetch"))).toBe(true);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }, 30_000);

  test("aggregate chain stays five steps and ts-invariants changes are additions-only", () => {
    expect(validateScriptSurface(ROOT)).toEqual([]);
    const head = readFileSync(join(ROOT, CI_PATH), "utf8");
    const base = execFileSync("git", ["show", "origin/main-tools:.github/workflows/ci.yml"], {
      cwd: ROOT,
      encoding: "utf8",
    });
    const headJob = jobBlock(head, "ts-invariants");
    const baseJob = jobBlock(base, "ts-invariants");
    for (const line of baseJob.split("\n").filter((entry) => entry.length > 0)) {
      expect(headJob).toContain(line);
    }
    expect(headJob).toContain("bun run scripts/checks/error-table-sync.ts");
    expect(headJob).toContain("bun run scripts/checks/exit-code-literals.ts");
    const diff = execFileSync(
      "git",
      ["diff", "--unified=0", "origin/main-tools...HEAD", "--", CI_PATH],
      { cwd: ROOT, encoding: "utf8" },
    );
    expect(removedLineViolations(base, diff)).toEqual([]);
  }, 30_000);
});

const BASE_REPAIR_WORKFLOW = `name: CI
on:
  push:
    branches: [main-tools]
  pull_request:
    branches: [main-tools]
jobs:
  bash-tests:
    name: Bash test suites
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      # GH-124: the old comment claims set -e fails the job on a failing suite.
      # Exclusions are documented here.
      - name: Install jq
        run: sudo apt-get update && sudo apt-get install -y jq

      - name: Run all bash test suites
        run: |
          set -e
          echo "=== Running all test suites ==="
          find . -path '*/.tests/test-*.sh' \\
            -not -path './tmp/*' \\
            -print -exec bash {} \\;
          echo "=== All test suites passed ==="

  # A comment describing the next job, directly above its key.
  result-tuple-guard:
    name: Result tuple guard
    runs-on: ubuntu-latest
    steps:
      - name: Run guard
        run: bash scripts/.tests/test-deliver-ticket-result-tuples-modes.sh

  ts-invariants:
    name: TS invariants
    runs-on: ubuntu-latest
    steps:
      - name: Run invariants
        run: bun run scripts/checks/ci-topology.ts
`;

const HEAD_REPAIR_WORKFLOW = `name: CI
on:
  push:
    branches: [main-tools]
  pull_request:
    branches: [main-tools]
jobs:
  bash-tests:
    name: Bash test suites
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      # GH-251: the runner discovers every CI-safe suite, executes each, and
      # aggregates child statuses, so the job fails iff any suite fails.
      - name: Install jq
        run: sudo apt-get update && sudo apt-get install -y jq

      - name: Run all bash test suites
        run: |
          set -e
          bash scripts/run-bash-suites.sh

  result-tuple-guard:
    name: Result tuple guard
    runs-on: ubuntu-latest
    steps:
      - name: Run guard
        run: bash scripts/.tests/test-deliver-ticket-result-tuples-modes.sh

  ts-invariants:
    name: TS invariants
    runs-on: ubuntu-latest
    steps:
      - name: Run invariants
        run: bun run scripts/checks/ci-topology.ts
`;

const unifiedDiff = (base: string, head: string): string => {
  const directory = mkdtempSync(join(tmpdir(), "gh251-diff-"));
  try {
    const basePath = join(directory, "base.yml");
    const headPath = join(directory, "head.yml");
    writeFileSync(basePath, base);
    writeFileSync(headPath, head);
    const result = spawnSync(
      "git",
      ["diff", "--no-index", "--unified=0", "--", basePath, headPath],
      { encoding: "utf8" },
    );
    return result.stdout ?? "";
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
};

const makeWorkflowTreeFromText = (text: string): string => {
  const directory = mkdtempSync(join(tmpdir(), "gh251-workflow-"));
  mkdirSync(join(directory, ".github/workflows"), { recursive: true });
  cpSync(join(ROOT, "scripts/checks"), join(directory, "scripts/checks"), { recursive: true });
  cpSync(join(ROOT, "package.json"), join(directory, "package.json"));
  writeFileSync(join(directory, CI_PATH), text);
  return directory;
};

describe("DEC-7 scoped ci-topology allowance", () => {
  test("fixture A: bash-tests execution-block and comment removals are allowed", () => {
    const diff = unifiedDiff(BASE_REPAIR_WORKFLOW, HEAD_REPAIR_WORKFLOW);
    expect(diff).toContain("@@");
    expect(removedLineViolations(BASE_REPAIR_WORKFLOW, diff)).toEqual([]);
    expect(HEAD_REPAIR_WORKFLOW).toContain("  bash-tests:");
    expect(HEAD_REPAIR_WORKFLOW).toContain("bash scripts/run-bash-suites.sh");
  }, 30_000);

  test("fixture A non-vacuity: the same diff fails when the allowance is disabled", () => {
    const diff = unifiedDiff(BASE_REPAIR_WORKFLOW, HEAD_REPAIR_WORKFLOW);
    const violations = removedLineViolations(BASE_REPAIR_WORKFLOW, diff, {
      allowBashTestsExecutionBlockRemovals: false,
    });
    expect(violations.length).toBeGreaterThan(0);
    expect(violations.some((message) => message.includes("set -e"))).toBe(true);
  }, 30_000);

  test("fixture B: a removal outside the bash-tests block still fails by line", () => {
    const head = HEAD_REPAIR_WORKFLOW.replace(
      "        run: bun run scripts/checks/ci-topology.ts\n",
      "",
    );
    const violations = removedLineViolations(
      BASE_REPAIR_WORKFLOW,
      unifiedDiff(BASE_REPAIR_WORKFLOW, head),
    );
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain("ci-topology.ts");
  }, 30_000);

  test("fixture C: deleting the whole bash-tests job still fails job presence", () => {
    const head = BASE_REPAIR_WORKFLOW.replace(jobBlock(BASE_REPAIR_WORKFLOW, "bash-tests"), "");
    const directory = makeWorkflowTreeFromText(head);
    try {
      expect(
        validateTopology(directory).some((message) =>
          message.includes("existing bash job bash-tests is missing"),
        ),
      ).toBe(true);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }, 30_000);

  test("fixture D: removing a ts job id fails by name", () => {
    const head = BASE_REPAIR_WORKFLOW.replace(jobBlock(BASE_REPAIR_WORKFLOW, "ts-invariants"), "");
    const directory = makeWorkflowTreeFromText(head);
    try {
      expect(
        validateTopology(directory).some((message) =>
          message.includes("required TypeScript job ts-invariants is missing"),
        ),
      ).toBe(true);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }, 30_000);

  test("fixture D: removing another bash job id fails by name", () => {
    const head = BASE_REPAIR_WORKFLOW.replace(
      jobBlock(BASE_REPAIR_WORKFLOW, "result-tuple-guard"),
      "",
    );
    const directory = makeWorkflowTreeFromText(head);
    try {
      expect(
        validateTopology(directory).some((message) =>
          message.includes("existing bash job result-tuple-guard is missing"),
        ),
      ).toBe(true);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }, 30_000);

  test("fixture E: a line adjacent to but outside the allowed block still fails", () => {
    const head = HEAD_REPAIR_WORKFLOW.replace(
      "      - name: Run all bash test suites\n",
      "      # name removed\n",
    );
    const violations = removedLineViolations(
      BASE_REPAIR_WORKFLOW,
      unifiedDiff(BASE_REPAIR_WORKFLOW, head),
    );
    expect(violations.some((message) => message.includes("Run all bash test suites"))).toBe(true);
  }, 30_000);

  test("fixture F: a comment directly above the next job key is part of the footprint", () => {
    const comment = "  # A comment describing the next job, directly above its key.\n";
    const head = BASE_REPAIR_WORKFLOW.replace(comment, "");
    const diff = unifiedDiff(BASE_REPAIR_WORKFLOW, head);
    expect(removedLineViolations(BASE_REPAIR_WORKFLOW, diff)).toEqual([]);
    const disabled = removedLineViolations(BASE_REPAIR_WORKFLOW, diff, {
      allowBashTestsExecutionBlockRemovals: false,
    });
    expect(disabled.some((message) => message.includes("A comment describing the next job"))).toBe(
      true,
    );
  }, 30_000);

  test("fixture G: the Install jq run body is part of the footprint", () => {
    const installLine = "        run: sudo apt-get update && sudo apt-get install -y jq\n";
    const head = HEAD_REPAIR_WORKFLOW.replace(installLine, "");
    const diff = unifiedDiff(BASE_REPAIR_WORKFLOW, head);
    expect(removedLineViolations(BASE_REPAIR_WORKFLOW, diff)).toEqual([]);
    const disabled = removedLineViolations(BASE_REPAIR_WORKFLOW, diff, {
      allowBashTestsExecutionBlockRemovals: false,
    });
    expect(disabled.some((message) => message.includes("sudo apt-get"))).toBe(true);
  }, 30_000);

  test("live tree stays green under the allowance and exposes no bypass flag", () => {
    expect(validateTopology(ROOT)).toEqual([]);
    const source = readFileSync(join(ROOT, "scripts/checks/ci-topology.ts"), "utf8");
    expect(source).not.toContain("process.argv");
    expect(source).not.toContain("skip-diff");
  }, 30_000);
});

describe("GH-172 CI binding", () => {
  const NEW_CHECKS = [
    "bun run scripts/checks/error-table-sync.ts",
    "bun run scripts/checks/exit-code-literals.ts",
  ];

  test("both new checks are invoked by name from ts-invariants", () => {
    const text = readFileSync(join(ROOT, CI_PATH), "utf8");
    const job = jobBlock(text, "ts-invariants");
    for (const check of NEW_CHECKS) expect(job).toContain(check);
  }, 30_000);

  test("TS_JOBS lists the branch-aware ts job set including ts-retired-checks and ts-wall-clock-budgets", () => {
    const branch = gh665BranchDecision();
    expect(TS_JOBS).toEqual([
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
      "ts-aggregate",
      "ts-commitlint",
      "ts-forbidden-literals",
      "ts-namespace-tree",
      "ts-retired-checks",
      "ts-wall-clock-budgets",
      ...(branch === "a" ? ["ts-fan-in"] : []),
    ]);
    const workflow = parseYaml(readFileSync(join(ROOT, CI_PATH), "utf8")) as {
      jobs?: Record<string, unknown>;
    };
    expect(Object.keys(workflow.jobs ?? {}).sort()).toEqual([...TS_JOBS, ...BASH_JOBS].sort());
  }, 30_000);

  test("the aggregate chain keeps the GH-172 checks out and ends with the exports parity gate", () => {
    const manifest = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    // Re-pinned (GH-408 plan phase 4): the prose vocabulary scan joins the
    // code fence as a deliberate chain member between
    // check:forbidden-literals and check:namespace-tree; the GH-172
    // exclusions and the exports-parity tail are unchanged. Re-pinned
    // (GH-437 PH-03): the surface-map check is the member between the
    // contract-schema examples and the retired-phase callers.
    expect(manifest.scripts.check).toBe(
      "pnpm lint && pnpm format:check && pnpm typecheck && bun run scripts/checks/changeset-precheck.ts && pnpm test && pnpm check:boundaries && bun run scripts/checks/allowlist-tripwire.ts && pnpm check:memory && pnpm check:forbidden-literals && bun run scripts/checks/new-code-naming.ts && pnpm check:vocabulary-prose && pnpm check:namespace-tree && bun run scripts/checks/id-prefix-register.ts && bun run scripts/checks/harness-seat-binding.ts && bun run scripts/checks/prompt-conformance.ts && bun run scripts/checks/v1-frontmatter.ts && bun run scripts/checks/help-guide-coverage.ts && bun run scripts/checks/contract-schema-examples.ts && bun run scripts/checks/surface-map.ts && bun run scripts/checks/retired-phase-callers.ts && bun run scripts/checks/exports-parity.ts",
    );
    expect(manifest.scripts.check).not.toContain("error-table-sync");
    expect(manifest.scripts.check).not.toContain("exit-code-literals");
  }, 30_000);

  test("ci-bindingness reports no bypass in the invariant job", () => {
    const text = readFileSync(join(ROOT, CI_PATH), "utf8");
    const job = jobBlock(text, "ts-invariants");
    for (const bypass of ["continue-on-error", "|| true", "set +e", "exit 0"]) {
      expect(job).not.toContain(bypass);
    }
    expect(validateTopology(ROOT)).toEqual([]);
  }, 30_000);

  test("a drift mutation produces the non-zero exit CI would surface", async () => {
    const directory = mkdtempSync(join(tmpdir(), "ci-sync-drift-"));
    try {
      cpSync(
        join(ROOT, "packages/core/src/contracts"),
        join(directory, "packages/core/src/contracts"),
        {
          recursive: true,
        },
      );
      cpSync(join(ROOT, "packages/cli/src"), join(directory, "packages/cli/src"), {
        recursive: true,
      });
      cpSync(join(ROOT, "tests/fixtures/result"), join(directory, "tests/fixtures/result"), {
        recursive: true,
      });
      mkdirSync(join(directory, "doc/spec/features"), { recursive: true });
      cpSync(
        join(ROOT, "doc/spec/features/feature-result-contract.md"),
        join(directory, "doc/spec/features/feature-result-contract.md"),
      );
      writeFileSync(
        join(directory, "packages/cli/src/index.ts"),
        `${readFileSync(join(directory, "packages/cli/src/index.ts"), "utf8")}\nconst drift = "input.ci.drift";\n`,
      );
      const live = await runSyncCheck({ root: ROOT });
      expect(live.failures).toEqual([]);
      const drifted = await runSyncCheck({ root: directory });
      expect(drifted.failures.length).toBeGreaterThan(0);
      const spawned = spawnSync("bun", ["run", join(ROOT, "scripts/checks/error-table-sync.ts")], {
        cwd: directory,
        encoding: "utf8",
      });
      expect(spawned.status).not.toBe(0);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }, 30_000);

  test("the exit-literal check is invoked by name (TC-EXIT-002 step 7)", () => {
    const text = readFileSync(join(ROOT, CI_PATH), "utf8");
    expect(jobBlock(text, "ts-invariants")).toContain(
      "bun run scripts/checks/exit-code-literals.ts",
    );
  }, 30_000);
});

describe("GH-181 secret-read invariant binding", () => {
  const SECRET_COMMAND = "bun run scripts/checks/secret-read-boundary.ts";

  const chainCommands = (manifest: { scripts: Record<string, string> }): string[] =>
    (manifest.scripts["check:boundaries"] ?? "").split("&&").map((command) => command.trim());

  test("the invariant is invoked by name from ts-invariants", () => {
    const text = readFileSync(join(ROOT, CI_PATH), "utf8");
    expect(jobBlock(text, "ts-invariants")).toContain(SECRET_COMMAND);
  }, 30_000);

  test("the invariant is part of the local boundary chain", () => {
    const manifest = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    expect(chainCommands(manifest)).toContain(SECRET_COMMAND);
  }, 30_000);

  test("removing the command from a temp workflow copy fails by name", () => {
    const text = readFileSync(join(ROOT, CI_PATH), "utf8");
    const mutated = replaceInJob(text, "ts-invariants", `${SECRET_COMMAND}\n`, "");
    expect(jobBlock(mutated, "ts-invariants")).not.toContain(SECRET_COMMAND);
    expect(
      jobBlock(mutated, "ts-invariants").includes(SECRET_COMMAND)
        ? []
        : [`ts-invariants: missing ${SECRET_COMMAND}`],
    ).toEqual([`ts-invariants: missing ${SECRET_COMMAND}`]);
  }, 30_000);

  test("removing the command from a temp package.json copy fails the local-chain assertion", () => {
    const manifest = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    manifest.scripts["check:boundaries"] = manifest.scripts["check:boundaries"]?.replace(
      ` && ${SECRET_COMMAND}`,
      "",
    );
    const missing = chainCommands(manifest).includes(SECRET_COMMAND)
      ? []
      : [`check:boundaries: missing ${SECRET_COMMAND}`];
    expect(missing).toEqual([`check:boundaries: missing ${SECRET_COMMAND}`]);
  }, 30_000);

  test("the invariant introduces no bypass construct and no new job", () => {
    const text = readFileSync(join(ROOT, CI_PATH), "utf8");
    expect(scanBindingness(text)).toEqual([]);
    const workflow = parseYaml(text) as { jobs?: Record<string, unknown> };
    expect(Object.keys(workflow.jobs ?? {}).sort()).toEqual([...TS_JOBS, ...BASH_JOBS].sort());
  }, 30_000);
});

describe("GH-441 identifier lint binding", () => {
  const MEMBER = "bun run scripts/checks/id-prefix-register.ts";

  const chain = (): string => {
    const manifest = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    return manifest.scripts.check ?? "";
  };

  test("the aggregate chain and the ts-invariants job both name the identifier lint", () => {
    expect(
      chain()
        .split("&&")
        .map((part) => part.trim()),
    ).toContain(MEMBER);
    const job = jobBlock(readFileSync(join(ROOT, CI_PATH), "utf8"), "ts-invariants");
    expect(job).toContain(MEMBER);
    expect(job).not.toContain("continue-on-error");
  }, 30_000);
});

describe("GH-422 seat-binding invariant binding", () => {
  const MEMBER = "bun run scripts/checks/harness-seat-binding.ts";

  const chain = (): string[] => {
    const manifest = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    return (manifest.scripts.check ?? "").split("&&").map((part) => part.trim());
  };

  test("the aggregate chain names the check once, between the identifier lint and the trailing scans", () => {
    const parts = chain();
    expect(parts.filter((part) => part === MEMBER)).toHaveLength(1);
    expect(parts.indexOf(MEMBER)).toBe(
      parts.indexOf("bun run scripts/checks/id-prefix-register.ts") + 1,
    );
    expect(parts.indexOf(MEMBER) + 1).toBe(
      parts.indexOf("bun run scripts/checks/prompt-conformance.ts"),
    );
    const without = parts.filter((part) => part !== MEMBER);
    expect(without).toEqual([
      "pnpm lint",
      "pnpm format:check",
      "pnpm typecheck",
      "bun run scripts/checks/changeset-precheck.ts",
      "pnpm test",
      "pnpm check:boundaries",
      "bun run scripts/checks/allowlist-tripwire.ts",
      "pnpm check:memory",
      "pnpm check:forbidden-literals",
      "bun run scripts/checks/new-code-naming.ts",
      "pnpm check:vocabulary-prose",
      "pnpm check:namespace-tree",
      "bun run scripts/checks/id-prefix-register.ts",
      "bun run scripts/checks/prompt-conformance.ts",
      "bun run scripts/checks/v1-frontmatter.ts",
      "bun run scripts/checks/help-guide-coverage.ts",
      "bun run scripts/checks/contract-schema-examples.ts",
      "bun run scripts/checks/surface-map.ts",
      "bun run scripts/checks/retired-phase-callers.ts",
      "bun run scripts/checks/exports-parity.ts",
    ]);
  }, 30_000);

  test("the ts-invariants job runs it as its own step and carries no bypass", () => {
    const text = readFileSync(join(ROOT, CI_PATH), "utf8");
    const job = jobBlock(text, "ts-invariants");
    expect(job).toContain(MEMBER);
    expect(job).toContain("name: Verify the committed seat-binding block");
    for (const bypass of ["continue-on-error", "|| true", "set +e", "exit 0"]) {
      expect(job).not.toContain(bypass);
    }
    expect(scanBindingness(text)).toEqual([]);
  }, 30_000);

  test("the delivered tree is green with the roster and configuration counts", () => {
    const report = validateSeatBinding(ROOT);
    expect(report.findings).toEqual([]);
    expect(report.roster.length).toBe(24);
    expect(report.configurations.length).toBeGreaterThanOrEqual(1);
  }, 30_000);

  test("a mutated temp tree produces the check's diagnostic", () => {
    const directory = mkdtempSync(join(tmpdir(), "seat-binding-mutation-"));
    try {
      cpSync(join(ROOT, ".opencode"), join(directory, ".opencode"), { recursive: true });
      mkdirSync(join(directory, ".jaiship"), { recursive: true });
      cpSync(join(ROOT, ".jaiship/config.yaml"), join(directory, ".jaiship/config.yaml"));
      const path = join(directory, ".opencode/opencode.jsonc");
      writeFileSync(
        path,
        readFileSync(path, "utf8").replace(
          '"{env:OC_JAISHIP_AGENT_PM_MODEL}"',
          '"zai-coding-plan/glm-5.3-flash"',
        ),
      );
      const report = validateSeatBinding(directory);
      expect(report.findings).toContainEqual(
        expect.objectContaining({ agent: "pm", mismatch: "model-literal" }),
      );
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }, 30_000);
});

const RETIRED_CHECK_JOB = "ts-retired-checks";
const RETIRED_CHECK_NAME = "TS retired-surface invariants";
const RETIRED_PHASE_SCRIPT = "scripts/checks/retired-phase-callers.ts";
const RETIRED_CONSUMER_SCRIPT = "scripts/checks/retired-consumer-inventory.ts";
const RETIRED_PHASE_COMMAND = `bun run ${RETIRED_PHASE_SCRIPT}`;
const RETIRED_CONSUMER_COMMAND = `bun run ${RETIRED_CONSUMER_SCRIPT}`;
const PIN_FIXTURE = "tests/fixtures/pins/workflow-topology.json";

type CiStep = {
  readonly name?: string;
  readonly uses?: string;
  readonly run?: string;
  readonly with?: Record<string, unknown>;
};

type CiJob = {
  readonly name?: string;
  readonly "runs-on"?: unknown;
  readonly permissions?: Record<string, unknown>;
  readonly "continue-on-error"?: unknown;
  readonly if?: unknown;
  readonly steps?: readonly CiStep[];
};

type WorkflowDocument = {
  readonly jobs?: Readonly<Record<string, CiJob>>;
};

type WorkflowPinDocument = {
  readonly workflows: Readonly<
    Record<string, { readonly jobs: readonly string[]; readonly triggers: readonly string[] }>
  >;
  readonly checkNames: Readonly<Record<string, readonly string[]>>;
};

const parseCiWorkflow = (root: string): WorkflowDocument =>
  parseYaml(readFileSync(join(root, ".github/workflows/ci.yml"), "utf8")) as WorkflowDocument;

const workflowJobsOf = (root: string): readonly string[] =>
  Object.keys(parseCiWorkflow(root).jobs ?? {}).sort();

const pinDocumentOf = (root: string): WorkflowPinDocument =>
  JSON.parse(readFileSync(join(root, PIN_FIXTURE), "utf8")) as WorkflowPinDocument;

const pinCheckNamesOf = (root: string, file: string): readonly string[] => {
  const source = readFileSync(join(root, file), "utf8");
  return [...source.matchAll(/^(?:describe|test)\("([^"]+)"/gm)].map((match) => match[1] ?? "");
};

const runLinesOf = (job: CiJob): readonly string[] =>
  (job.steps ?? []).flatMap((step) =>
    (step.run ?? "")
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.length > 0),
  );

describe("CI job battery", () => {
  const CI_BATTERY: ReadonlyArray<{
    readonly jobId: string;
    readonly commands: readonly string[];
  }> = [
    { jobId: "ts-typecheck", commands: ["pnpm typecheck"] },
    { jobId: "ts-test", commands: ["pnpm test"] },
    { jobId: "ts-invariants", commands: ["bun run scripts/checks/ci-topology.ts"] },
    { jobId: "ts-aggregate", commands: ["pnpm check"] },
    {
      jobId: RETIRED_CHECK_JOB,
      commands: [RETIRED_PHASE_COMMAND, RETIRED_CONSUMER_COMMAND],
    },
  ];

  test("the exact job battery is present once with its AC-03 run lines and no other job changed", () => {
    const workflow = parseCiWorkflow(ROOT);
    const jobs = workflow.jobs ?? {};
    const ids = Object.keys(jobs);
    for (const entry of CI_BATTERY) {
      expect(
        ids.filter((id) => id === entry.jobId),
        entry.jobId,
      ).toHaveLength(1);
      const job = jobs[entry.jobId];
      expect(job, entry.jobId).toBeDefined();
      if (job === undefined) continue;
      const runLines = runLinesOf(job);
      for (const command of entry.commands) {
        expect(runLines, `${entry.jobId}: ${command}`).toContain(command);
      }
    }
    const branch = gh665BranchDecision();
    expect(TS_JOBS).toHaveLength(branch === "a" ? 20 : 19);
    expect(TS_JOBS).toContain(RETIRED_CHECK_JOB);
    expect(TS_JOBS).toContain("ts-wall-clock-budgets");
    if (branch === "a") expect(TS_JOBS).toContain("ts-fan-in");
    else expect(TS_JOBS).not.toContain("ts-fan-in");
    expect(BASH_JOBS).toHaveLength(7);
    expect(ids).toHaveLength(branch === "a" ? 27 : 26);
    expect([...ids].sort()).toEqual([...TS_JOBS, ...BASH_JOBS].sort());
    const retiredRun = (jobs[RETIRED_CHECK_JOB]?.steps ?? [])
      .map((step) => step.run ?? "")
      .find((run) => run.includes(RETIRED_PHASE_COMMAND) && run.includes(RETIRED_CONSUMER_COMMAND));
    expect(retiredRun).toBeDefined();
    if (retiredRun !== undefined) {
      const direct = retiredRun.split("\n").map((line) => line.trim());
      expect(direct).toContain(RETIRED_PHASE_COMMAND);
      expect(direct).toContain(RETIRED_CONSUMER_COMMAND);
    }
  }, 30_000);

  test("the new job keeps its pinned action shape, least privilege, direct run line and unique display name", () => {
    const workflow = parseCiWorkflow(ROOT);
    const jobs = workflow.jobs ?? {};
    const job = jobs[RETIRED_CHECK_JOB];
    expect(job).toBeDefined();
    if (job === undefined) return;
    expect(job.name).toBe(RETIRED_CHECK_NAME);
    const displayNames = Object.values(jobs)
      .map((entry) => entry.name)
      .filter((name): name is string => typeof name === "string");
    expect(displayNames.filter((name) => name === RETIRED_CHECK_NAME)).toHaveLength(1);
    expect(job.permissions).toEqual({ contents: "read" });
    expect(job["continue-on-error"]).toBeUndefined();
    const steps = job.steps ?? [];
    const checkout = steps.find((step) => step.uses?.startsWith("actions/checkout@"));
    expect(checkout?.uses).toBe("actions/checkout@11d5960a326750d5838078e36cf38b85af677262");
    expect(String(checkout?.with?.["fetch-depth"])).toBe("0");
    const setupBun = steps.find((step) => step.uses?.startsWith("oven-sh/setup-bun@"));
    expect(setupBun?.uses).toBe("oven-sh/setup-bun@0c5077e51419868618aeaa5fe8019c62421857d6");
    expect(setupBun?.with?.["bun-version"]).toBe("${{ env.BUN_VERSION }}");
    const setupPnpm = steps.find((step) => step.uses?.startsWith("pnpm/action-setup@"));
    expect(setupPnpm?.uses).toBe("pnpm/action-setup@fc06bc1257f339d1d5d8b3a19a8cae5388b55320");
    expect(runLinesOf(job)).toContain("pnpm install --frozen-lockfile");
    expect(runLinesOf(job)).toContain(RETIRED_PHASE_COMMAND);
    expect(runLinesOf(job)).toContain(RETIRED_CONSUMER_COMMAND);
    const text = readFileSync(join(ROOT, CI_PATH), "utf8");
    const block = jobBlock(text, RETIRED_CHECK_JOB);
    expect(block.length).toBeGreaterThan(0);
    for (const bypass of ["continue-on-error", "|| true", "set +e", "if: always()", "exit 0"]) {
      expect(block, bypass).not.toContain(bypass);
    }
    expect(scanBindingness(text)).toEqual([]);
  }, 30_000);

  test("the pin fixture, checkNames and preflight and verify-gates job names carry the twenty-six-job set", () => {
    const pin = pinDocumentOf(ROOT);
    const ciPin = pin.workflows["ci.yml"];
    expect(ciPin).toBeDefined();
    if (ciPin === undefined) return;
    const branch = gh665BranchDecision();
    const liveJobs = workflowJobsOf(ROOT);
    expect(liveJobs).toHaveLength(branch === "a" ? 27 : 26);
    expect([...ciPin.jobs].sort()).toEqual(liveJobs);
    expect(ciPin.jobs).toContain(RETIRED_CHECK_JOB);
    const pinnedCheckNames = pin.checkNames["tests/checks/ci-checks.test.ts"] ?? [];
    expect(pinnedCheckNames).toHaveLength(14);
    expect(pinCheckNamesOf(ROOT, "tests/checks/ci-checks.test.ts")).toEqual([...pinnedCheckNames]);
    const workflow = parseCiWorkflow(ROOT);
    const jobs = workflow.jobs ?? {};
    const gateNames: string[] = [];
    for (const [id, job] of Object.entries(jobs)) {
      gateNames.push(id);
      if (typeof job.name === "string") gateNames.push(job.name);
    }
    expect(gateNames).toContain(RETIRED_CHECK_JOB);
    expect(gateNames).toContain(RETIRED_CHECK_NAME);
    const expectedJobs = readCiWorkflowJobNames({
      baseDirectory: ROOT,
      fs: {
        exists: (path) => existsSync(path),
        readText: (path) => readFileSync(path, "utf8"),
      },
    });
    expect(expectedJobs.outcome).toBe("read");
    expect(expectedJobs.names).toHaveLength(branch === "a" ? 27 : 26);
    expect(expectedJobs.names).toContain(RETIRED_CHECK_NAME);
    if (branch === "a") expect(expectedJobs.names).toContain("TS required CI fan-in");
    else expect(expectedJobs.names).not.toContain("TS required CI fan-in");
    expect(expectedJobs.names).not.toContain(RETIRED_CHECK_JOB);
  }, 30_000);

  test("GH-661 dedicated ts-wall-clock-budgets job shape, pins and branch posture", () => {
    const evidence = readFileSync(
      join(
        ROOT,
        "doc/changes/2026-12/2026-12-23--GH-661--required-ci-wall-clock-budgets/wall-clock-ci-evidence.md",
      ),
      "utf8",
    );
    const decisionMatch = /branch decision:\s*\(([ab])\)/i.exec(evidence);
    const decision = decisionMatch?.[1]?.toLowerCase();
    expect(decision === "a" || decision === "b").toBe(true);
    const DAEMON_LATENCY = "tests/behaviour/daemon-foreground-stop-latency.test.ts";
    const PROJECTS_PERFORMANCE = "tests/behaviour/projects-performance.test.ts";
    const PARITY = "tests/conformance/dispatch/dispatch-parity-battery.test.ts";
    const workflow = parseCiWorkflow(ROOT);
    const jobs = workflow.jobs ?? {};
    const ids = Object.keys(jobs);
    const pin = pinDocumentOf(ROOT);
    const ciPin = pin.workflows["ci.yml"];
    expect(ciPin).toBeDefined();
    if (ciPin === undefined) return;
    const pinnedCheckNames = pin.checkNames["tests/checks/ci-checks.test.ts"] ?? [];
    expect(pinnedCheckNames.length).toBeGreaterThan(0);
    expect(pinCheckNamesOf(ROOT, "tests/checks/ci-checks.test.ts")).toEqual([...pinnedCheckNames]);

    if (decision === "a") {
      expect(ids.filter((id) => id === "ts-wall-clock-budgets")).toHaveLength(1);
      const job = jobs["ts-wall-clock-budgets"];
      expect(job).toBeDefined();
      if (job === undefined) return;
      expect(job.name).toBe("TS wall-clock latency budgets");
      expect(job["runs-on"]).toBe("ubuntu-latest");
      expect(job.permissions).toEqual({ contents: "read" });
      expect(job["continue-on-error"]).toBeUndefined();
      expect(job.if).toBeUndefined();
      const steps = job.steps ?? [];
      const action = (prefix: string) => steps.find((step) => step.uses?.startsWith(prefix));
      expect(action("actions/checkout@")?.uses).toBe(
        "actions/checkout@11d5960a326750d5838078e36cf38b85af677262",
      );
      expect(action("oven-sh/setup-bun@")?.uses).toBe(
        "oven-sh/setup-bun@0c5077e51419868618aeaa5fe8019c62421857d6",
      );
      expect(action("pnpm/action-setup@")?.uses).toBe(
        "pnpm/action-setup@fc06bc1257f339d1d5d8b3a19a8cae5388b55320",
      );
      for (const step of steps) {
        if (step.uses !== undefined) expect(step.uses).toMatch(/@[0-9a-f]{40}$/);
      }
      expect(runLinesOf(job)).toContain(`bun test ${DAEMON_LATENCY} ${PROJECTS_PERFORMANCE}`);
      expect(TS_JOBS).toContain("ts-wall-clock-budgets");
      const gh665ExpectedCount = ids.includes("ts-fan-in") ? 27 : 26;
      expect(TS_JOBS).toHaveLength(gh665ExpectedCount - 7);
      expect(BASH_JOBS).toHaveLength(7);
      expect(ids).toHaveLength(gh665ExpectedCount);
      expect(ciPin.jobs).toHaveLength(gh665ExpectedCount);
      expect([...ciPin.jobs].sort()).toEqual([...ids].sort());
      expect([...TS_JOBS, ...BASH_JOBS].sort()).toEqual([...ids].sort());
      expect(validateTopology(ROOT)).toEqual([]);
      const expectedJobs = readCiWorkflowJobNames({
        baseDirectory: ROOT,
        fs: {
          exists: (path) => existsSync(path),
          readText: (path) => readFileSync(path, "utf8"),
        },
      });
      expect(expectedJobs.outcome).toBe("read");
      expect(expectedJobs.names).toHaveLength(gh665ExpectedCount);
      expect(expectedJobs.names).toContain("TS wall-clock latency budgets");
      expect([...DEDICATED_CI_ONLY_SUITES]).toEqual([DAEMON_LATENCY, PROJECTS_PERFORMANCE]);
      expect([...WALL_CLOCK_BUDGET_SUITES]).toEqual([PARITY]);
      return;
    }

    expect(decision).toBe("b");
    expect(jobs["ts-wall-clock-budgets"]).toBeUndefined();
    expect(ids).toHaveLength(25);
    expect(TS_JOBS).toHaveLength(18);
    expect(TS_JOBS).not.toContain("ts-wall-clock-budgets");
    expect(BASH_JOBS).toHaveLength(7);
    expect(ciPin.jobs).toHaveLength(25);
    expect([...ciPin.jobs].sort()).toEqual([...ids].sort());
    expect([...WALL_CLOCK_BUDGET_SUITES].sort()).toEqual(
      [DAEMON_LATENCY, PARITY, PROJECTS_PERFORMANCE].sort(),
    );
    expect([...DEDICATED_CI_ONLY_SUITES]).toHaveLength(0);
    expect(evidence).toContain("(b)");
  }, 30_000);
});

type NamedMutationCheck = {
  readonly id: string;
  readonly kind: "script" | "suite";
  readonly filter?: string;
};

type MutationFault = {
  readonly name: string;
  readonly mutate: (root: string) => void;
  readonly expectedRed: Readonly<Record<string, string>>;
};

const MUTATION_NESTED_GUARD = "GH467_MUTATION_BATTERY";

const nestedMutationBattery = (): boolean => process.env[MUTATION_NESTED_GUARD] === "1";

const makeRetiredBatteryTree = (mutate: (root: string) => void): string => {
  const scratch = join(ROOT, "tmp", "tmpdir");
  mkdirSync(scratch, { recursive: true });
  const root = mkdtempSync(join(scratch, "retired-battery-"));
  try {
    const symlinked = new Set(["doc", "node_modules", ".git"]);
    for (const entry of readdirSync(ROOT)) {
      if (entry === "tmp") continue;
      const source = join(ROOT, entry);
      const target = join(root, entry);
      if (symlinked.has(entry)) {
        symlinkSync(source, target);
      } else if (entry === "packages") {
        cpSync(source, target, {
          recursive: true,
          filter: (path) => !path.includes("/dist"),
        });
      } else {
        cpSync(source, target, { recursive: true });
      }
    }
    mkdirSync(join(root, "tmp", "tmpdir"), { recursive: true });
    mutate(root);
    return root;
  } catch (error: unknown) {
    rmSync(root, { recursive: true, force: true });
    throw error;
  }
};

// Every mutation test shares one child pool. Six tests each spawning their own
// pool of four multiplied the child count to 24 and starved the GH-615 live
// tree scan (30 s test budget) on the 2-vCPU CI runner. The shared pool leaves
// one CPU for sibling suites, so a 2-vCPU runner runs a single child at a time.
const MUTATION_CHECK_CONCURRENCY = Math.max(1, Math.min(12, availableParallelism() - 1));

const createSlotLimiter = (limit: number): (<T>(run: () => Promise<T>) => Promise<T>) => {
  let active = 0;
  const waiting: Array<() => void> = [];
  const acquire = (): Promise<void> => {
    if (active < limit) {
      active += 1;
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      waiting.push(resolve);
    });
  };
  const release = (): void => {
    const next = waiting.shift();
    if (next === undefined) {
      active -= 1;
      return;
    }
    next();
  };
  return async <T>(run: () => Promise<T>): Promise<T> => {
    await acquire();
    try {
      return await run();
    } finally {
      release();
    }
  };
};

const withMutationSlot = createSlotLimiter(MUTATION_CHECK_CONCURRENCY);

const runNamedMutationCheck = (
  root: string,
  check: NamedMutationCheck,
): Promise<{ readonly status: number | null; readonly output: string }> => {
  const arguments_ =
    check.kind === "script"
      ? ["run", check.id]
      : ["test", check.id, ...(check.filter === undefined ? [] : ["-t", check.filter])];
  return withMutationSlot(
    () =>
      new Promise((resolvePromise) => {
        const child = spawn("bun", arguments_, {
          cwd: root,
          env: { ...process.env, [MUTATION_NESTED_GUARD]: "1" },
          stdio: ["ignore", "pipe", "pipe"],
        });
        let stdout = "";
        let stderr = "";
        let errorMessage = "";
        let settled = false;
        const finish = (status: number | null): void => {
          if (settled) return;
          settled = true;
          resolvePromise({ status, output: `${stdout}${stderr}${errorMessage}` });
        };
        child.stdout.setEncoding("utf8");
        child.stdout.on("data", (chunk: string) => {
          stdout += chunk;
        });
        child.stderr.setEncoding("utf8");
        child.stderr.on("data", (chunk: string) => {
          stderr += chunk;
        });
        child.on("error", (error) => {
          errorMessage = error instanceof Error ? error.message : String(error);
          finish(null);
        });
        child.on("close", (status) => finish(status));
      }),
  );
};

const assertMutationGreen = async (root: string, check: NamedMutationCheck): Promise<void> => {
  const result = await runNamedMutationCheck(root, check);
  expect(result.status, `${check.id} must stay green: ${result.output}`).toBe(0);
  if (check.kind === "suite") {
    expect(result.output, check.id).toContain("pass");
  }
};

const mutateFault1 = (root: string): void => {
  const fixture = join(root, "tests/checks/live-phase-caller-fixture.ts");
  const composer = "createProduction" + "Composer";
  const call = 'run(["ph' + 'ase", "comp' + 'lete", "GH-436"])';
  writeFileSync(
    fixture,
    `import { ${composer} } from "x";\nconst call = ${call};\nexport { call };\n`,
  );
};

const mutateFault2 = (root: string): void => {
  const path = join(root, ".github/workflows/ci.yml");
  const text = readFileSync(path, "utf8");
  const removed = text.replace(jobBlock(text, RETIRED_CHECK_JOB), "");
  expect(removed).not.toContain(`  ${RETIRED_CHECK_JOB}:`);
  writeFileSync(path, removed);
};

const mutateFault3 = (root: string): void => {
  const path = join(root, "package.json");
  const manifest = JSON.parse(readFileSync(path, "utf8")) as {
    scripts?: Record<string, string>;
  };
  const chain = manifest.scripts?.check ?? "";
  const mutated = chain.replace(` && ${RETIRED_PHASE_COMMAND}`, "");
  expect(mutated).not.toBe(chain);
  if (manifest.scripts !== undefined) manifest.scripts.check = mutated;
  writeFileSync(path, JSON.stringify(manifest, null, 2));
};

const mutateFault4 = (root: string): void => {
  unlinkSync(join(root, "scripts/ceo-loop.sh"));
};

const mutateFault5 = (root: string): void => {
  const path = join(root, "packages/adapters/src/file/capsule.ts");
  const source = readFileSync(path, "utf8");
  const mutated = source.replaceAll("CAPSULE_SCHEMA_ID", "CAPSULE_V2_SCHEMA_ID");
  expect(mutated).not.toContain("CAPSULE_SCHEMA_ID");
  writeFileSync(path, mutated);
};

const NAMED_MUTATION_CHECKS: readonly NamedMutationCheck[] = [
  { id: "tests/checks/doc-conformance.test.ts", kind: "suite" },
  { id: RETIRED_PHASE_SCRIPT, kind: "script" },
  { id: RETIRED_CONSUMER_SCRIPT, kind: "script" },
  { id: "scripts/checks/ci-topology.ts", kind: "script" },
  { id: "tests/checks/retired-phase-callers.test.ts", kind: "suite" },
  { id: "tests/checks/retired-consumer-inventory.test.ts", kind: "suite" },
  { id: "tests/checks/ci-checks.test.ts", kind: "suite" },
  { id: "tests/structure/ci-topology-pin.test.ts", kind: "suite" },
  { id: "tests/checks/merge-suite-discovery.test.ts", kind: "suite" },
  {
    id: "tests/checks/namespace-gate-binding.test.ts",
    kind: "suite",
    filter: "^(?!.*both arms exit green).*",
  },
  {
    id: "tests/checks/privacy-ci-wiring.test.ts",
    kind: "suite",
    filter:
      "the live workflow invokes the guard by name|the aggregate check string is byte-unchanged",
  },
  { id: "tests/checks/license-ci-binding.test.ts", kind: "suite" },
  { id: "tests/checks/id-prefix-register-binding.test.ts", kind: "suite" },
  { id: "tests/checks/ci-wiring.test.ts", kind: "suite" },
  { id: "tests/gate/changeset-precheck-wiring.test.ts", kind: "suite" },
  { id: "tests/checks/milestone-workflow.test.ts", kind: "suite" },
  { id: "tests/checks/milestone-gate.test.ts", kind: "suite" },
  { id: "tests/gate/gate-wiring-invariants.test.ts", kind: "suite" },
];

const exerciseFault = async (fault: MutationFault): Promise<void> => {
  const root = makeRetiredBatteryTree(fault.mutate);
  try {
    const outcomes = await Promise.all(
      NAMED_MUTATION_CHECKS.map(async (check) => ({
        check,
        ...(await runNamedMutationCheck(root, check)),
      })),
    );
    const expectedRedIds = Object.keys(fault.expectedRed).sort();
    const actualRedIds = outcomes
      .filter((outcome) => outcome.status !== 0)
      .map((outcome) => outcome.check.id)
      .sort();
    const unexpectedRed = actualRedIds.filter((id) => !expectedRedIds.includes(id));
    const missingRed = expectedRedIds.filter((id) => !actualRedIds.includes(id));
    expect(unexpectedRed, `${fault.name}: unexpected red checks`).toEqual([]);
    expect(missingRed, `${fault.name}: expected red checks`).toEqual([]);
    expect(actualRedIds, `${fault.name}: exact red set`).toEqual(expectedRedIds);
    for (const id of expectedRedIds) {
      const outcome = outcomes.find((entry) => entry.check.id === id);
      expect(outcome, `${fault.name}: missing outcome for ${id}`).toBeDefined();
      if (outcome === undefined) continue;
      expect(outcome.status, `${fault.name}: ${id} must fail with its diagnostic`).not.toBe(0);
      expect(outcome.output, `${fault.name}: ${id} diagnostic`).toContain(
        fault.expectedRed[id] ?? "",
      );
    }
    for (const outcome of outcomes) {
      if (expectedRedIds.includes(outcome.check.id)) continue;
      expect(
        outcome.status,
        `${fault.name}: ${outcome.check.id} must stay green: ${outcome.output}`,
      ).toBe(0);
      if (outcome.check.kind === "suite") {
        expect(outcome.output, `${fault.name}: ${outcome.check.id}`).toContain("pass");
      }
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
};

const RETIRED_PHASE_SUITE_ID = "tests/checks/retired-phase-callers.test.ts";
const RETIRED_CONSUMER_SUITE_ID = "tests/checks/retired-consumer-inventory.test.ts";

describe("GH-665 operation coverage matrix and CI fan-in", () => {
  const liveWorkflow = (): string => readFileSync(join(ROOT, CI_PATH), "utf8");
  const liveScripts = (): Record<string, string> =>
    (
      JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
        scripts: Record<string, string>;
      }
    ).scripts;

  test("live baseline matrix maps all 21 local steps and every unique CI operation to one owned execution", () => {
    expect(validateTopology(ROOT)).toEqual([]);
    expect(coverageViolations()).toEqual([]);
    expect(LOCAL_CHECK_STEPS).toHaveLength(21);
    expect(CI_OPERATION_COVERAGE).toHaveLength(REQUIRED_OPERATIONS.length);
    for (const step of LOCAL_CHECK_STEPS) {
      const entries = CI_OPERATION_COVERAGE.filter((entry) => entry.operation === step.operation);
      expect(entries, step.operation).toHaveLength(1);
      expect(entries[0]?.source, step.operation).toBe("local-check");
    }
    for (const entry of CI_OPERATION_COVERAGE) {
      expect(entry.operation.length).toBeGreaterThan(0);
      expect(entry.authoritativeOwner.jobId.length).toBeGreaterThan(0);
      expect(entry.authoritativeOwner.step.length).toBeGreaterThan(0);
      expect(entry.authoritativeOwner.command.length).toBeGreaterThan(0);
      for (const duplicate of entry.duplicateOccurrences) {
        expect(["retained-baseline-duplicate", "removed-in-branch-a"]).toContain(
          duplicate.disposition,
        );
      }
    }
    const duplicateDispositions = CI_OPERATION_COVERAGE.flatMap((entry) =>
      entry.duplicateOccurrences.map((duplicate) => duplicate.disposition),
    );
    expect(duplicateDispositions.length).toBeGreaterThan(0);
    expect(duplicateDispositions.every((entry) => entry === "retained-baseline-duplicate")).toBe(
      true,
    );
    for (const named of [
      "store-conformance",
      "build",
      "publint",
      "attw",
      "exports-discipline",
      "pin-equality",
      "commitlint",
      "license-audit",
      "vulnerability-gate",
      "fresh-clone-install",
      "shellcheck",
      "bash-suites",
      "doc-distribution",
      "inception-doc-set",
      "result-tuple",
      "mutation-sandbox",
      "plugin-build",
    ]) {
      expect(
        CI_OPERATION_COVERAGE.some((entry) => entry.operation === named),
        named,
      ).toBe(true);
    }
    const installEntry = CI_OPERATION_COVERAGE.find((entry) => entry.operation === "pnpm-install");
    expect(installEntry?.authoritativeOwner.jobId).toBe("ts-fresh-clone");
    expect(installEntry?.duplicateOccurrences).toHaveLength(20);
    const fetchEntry = CI_OPERATION_COVERAGE.find(
      (entry) => entry.operation === "git-fetch-main-tools",
    );
    expect(fetchEntry?.duplicateOccurrences).toHaveLength(4);
    expect(BRANCH_A_REPLACEMENTS).toHaveLength(4);
    const declared = BRANCH_A_REPLACEMENTS.map(
      (entry) => `${entry.jobId}:${entry.removedOperationOrLine}`,
    );
    expect(declared).toContain("ts-aggregate:pnpm check");
    expect(declared).toContain("ts-invariants:bun run scripts/checks/workspace-entrypoints.ts");
    expect(declared).toContain("ts-invariants:bun run scripts/checks/secret-read-boundary.ts");
    expect(declared).toContain(
      "ts-test:bun test --timeout 30000 tests/behaviour/store-conformance.test.ts",
    );
  }, 30_000);

  test("planted missing-step, duplicate-mapping and unmapped-operation fixtures fail naming the operation", () => {
    const missingEntry = coverageViolations({
      coverage: CI_OPERATION_COVERAGE.filter((entry) => entry.operation !== "lint"),
    });
    expect(missingEntry.some((message) => message.includes("lint"))).toBe(true);
    const scripts = liveScripts();
    const missingLocal = coverageViolations({
      scripts: { ...scripts, check: (scripts.check ?? "").replace("pnpm lint && ", "") },
    });
    expect(missingLocal.some((message) => message.includes("lint"))).toBe(true);

    const lintEntry = CI_OPERATION_COVERAGE.find((entry) => entry.operation === "lint");
    expect(lintEntry).toBeDefined();
    if (lintEntry === undefined) return;
    const duplicateMapping = coverageViolations({
      coverage: [...CI_OPERATION_COVERAGE, lintEntry],
    });
    expect(
      duplicateMapping.some(
        (message) => message.includes("lint") && message.includes("duplicate mapping"),
      ),
    ).toBe(true);

    const unmapped = coverageViolations({
      coverage: CI_OPERATION_COVERAGE.filter((entry) => entry.operation !== "publint"),
    });
    expect(
      unmapped.some((message) => message.includes("publint") && message.includes("unmapped")),
    ).toBe(true);

    const base = liveWorkflow();
    const withMysteryStep = base.replace(
      "      - run: bun run scripts/checks/vulnerability-gate.ts",
      "      - name: Run mystery audit\n        run: pnpm audit --prod\n      - run: bun run scripts/checks/vulnerability-gate.ts",
    );
    expect(withMysteryStep).not.toBe(base);
    const liveUnmapped = coverageViolations({ workflowText: withMysteryStep });
    expect(
      liveUnmapped.some(
        (message) =>
          message.includes("ts-vuln/Run mystery audit") &&
          message.includes("unmapped") &&
          message.includes("pnpm audit --prod"),
      ),
    ).toBe(true);

    const directory = makeWorkflowTreeFromText(withMysteryStep);
    try {
      expect(
        validateTopology(directory).some(
          (message) =>
            message.includes("coverage: live operation at ts-vuln/Run mystery audit") &&
            message.includes("unmapped"),
        ),
      ).toBe(true);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }, 30_000);

  test("undeclared-occurrence and shadow/branch-b duplicate-declaration fixtures fail naming the operation", () => {
    const base = liveWorkflow();
    const workflowWithExtra = base.replace(
      "      - run: bun run scripts/checks/vulnerability-gate.ts",
      "      - run: bun run scripts/checks/pin-equality.ts\n      - run: bun run scripts/checks/vulnerability-gate.ts",
    );
    expect(workflowWithExtra).not.toBe(base);
    const undeclared = coverageViolations({ workflowText: workflowWithExtra });
    expect(
      undeclared.some(
        (message) => message.includes("pin-equality") && message.includes("undeclared occurrence"),
      ),
    ).toBe(true);

    const mutated = CI_OPERATION_COVERAGE.map((entry) =>
      entry.operation === "lint"
        ? {
            ...entry,
            duplicateOccurrences: entry.duplicateOccurrences.map((duplicate) => ({
              ...duplicate,
              disposition: "removed-in-branch-a" as const,
            })),
          }
        : entry,
    );
    const shadowDuplicate = coverageViolations({ coverage: mutated });
    expect(
      shadowDuplicate.some(
        (message) => message.includes("lint") && message.includes("retained-baseline-duplicate"),
      ),
    ).toBe(true);
  }, 30_000);

  test("branch-a replacement exceptions admit only declared lines and refuse unauthorized removals", () => {
    const base = liveWorkflow();
    let allowedHead = base.replace(
      "        run: bun test --timeout 30000 tests/behaviour/store-conformance.test.ts\n",
      "",
    );
    allowedHead = allowedHead.replace("          pnpm check\n", "");
    expect(allowedHead).not.toBe(base);
    const defaultRefused = removedLineViolations(base, unifiedDiff(base, allowedHead));
    expect(defaultRefused.some((message) => message.includes("store-conformance.test.ts"))).toBe(
      true,
    );
    expect(
      removedLineViolations(base, unifiedDiff(base, allowedHead), {
        allowBranchAReplacements: true,
      }),
    ).toEqual([]);

    const unauthorizedHead = base.replace(
      "      - run: bun run scripts/checks/license-audit.ts\n",
      "",
    );
    expect(unauthorizedHead).not.toBe(base);
    const unauthorized = removedLineViolations(base, unifiedDiff(base, unauthorizedHead));
    expect(unauthorized.some((message) => message.includes("license-audit"))).toBe(true);

    const withoutJob = base.replace(jobBlock(base, "ts-license-audit"), "");
    const directory = makeWorkflowTreeFromText(withoutJob);
    try {
      expect(
        validateTopology(directory).some((message) =>
          message.includes("required TypeScript job ts-license-audit is missing"),
        ),
      ).toBe(true);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }

    const absentOwner = coverageViolations({
      replacements: BRANCH_A_REPLACEMENTS.map((entry, index) =>
        index === 0 ? { ...entry, survivingAuthoritativeOwner: "ts-absent" } : entry,
      ),
    });
    expect(absentOwner.some((message) => message.includes("ts-absent"))).toBe(true);

    const extraReplacement = coverageViolations({
      replacements: [
        ...BRANCH_A_REPLACEMENTS,
        {
          jobId: "ts-vuln",
          removedOperationOrLine: "bun run scripts/checks/vulnerability-gate.ts",
          survivingAuthoritativeOwner: "ts-vuln",
        },
      ],
    });
    expect(
      extraReplacement.some(
        (message) =>
          message.includes("ts-vuln") &&
          message.includes("not in the declared branch-a replacement set"),
      ),
    ).toBe(true);
  }, 30_000);

  test("GH-665 branch posture, suite-map mirror, 21-step chain and baseline job identities stay coherent", () => {
    const evidence = readFileSync(join(ROOT, GH665_EVIDENCE_PATH), "utf8");
    const branch = parseEvidenceBranch(evidence);
    expect(branch).toBeDefined();
    if (branch === undefined) return;
    const text = liveWorkflow();
    const workflow = parseYaml(text) as { jobs?: Record<string, { name?: string }> };
    const jobs = workflow.jobs ?? {};
    const ids = Object.keys(jobs);
    const manifest = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    expect(LOCAL_CHECK_STEPS).toHaveLength(21);
    expect(manifest.scripts.check).toBe(LOCAL_CHECK_STEPS.map((step) => step.token).join(" && "));
    const config = readFileSync(join(ROOT, ".jaiship/config.yaml"), "utf8");
    expect(config).toContain('schemaVersion: "delivery.verify.suite-map.v1"');
    for (const suite of [
      "tests",
      "lint",
      "format",
      "typecheck",
      "boundaries",
      "prompt-conformance",
      "help-guide-coverage",
      "exports-parity",
    ]) {
      expect(config).toContain(`          - ${suite}`);
    }
    const pinned = JSON.parse(
      readFileSync(join(ROOT, "tests/fixtures/pins/workflow-topology.json"), "utf8"),
    ) as { workflows: Record<string, { jobs: string[] }> };
    const expectedJobs = readCiWorkflowJobNames({
      baseDirectory: ROOT,
      fs: {
        exists: (path) => existsSync(path),
        readText: (path) => readFileSync(path, "utf8"),
      },
    });
    expect(expectedJobs.outcome).toBe("read");
    const baselineJobs: Record<string, string> = {
      "verify-claude-build": "Verify Claude Code plugin is current",
      "doc-distribution-guard": "Doc distribution drift guard",
      "inception-doc-consistency": "Inception doc-set consistency guard",
      "result-tuple-guard": "Result-tuple doc guard",
      "mutation-sandbox": "Delivery mutation sandbox",
      "bash-tests": "Bash test suites",
      shellcheck: "Shellcheck",
      "ts-fresh-clone": "TS fresh clone (install from pins)",
      "ts-invariants": "TS repository invariants",
      "ts-typecheck": "TS typecheck",
      "ts-lint": "TS lint",
      "ts-format": "TS format check",
      "ts-test": "TS tests",
      "ts-boundaries": "TS boundary enforcement",
      "ts-build": "TS build",
      "ts-exports": "TS exports, publint, attw",
      "ts-pins": "TS pin equality",
      "ts-publish-guard": "TS publish guard",
      "ts-license-audit": "TS license audit",
      "ts-vuln": "TS vulnerability gate",
      "ts-aggregate": "TS aggregate check",
      "ts-commitlint": "TS commitlint (CI authority)",
      "ts-forbidden-literals": "TS forbidden-literal scan",
      "ts-namespace-tree": "TS namespace tree arm",
      "ts-retired-checks": "TS retired-surface invariants",
      "ts-wall-clock-budgets": "TS wall-clock latency budgets",
    };
    for (const [id, display] of Object.entries(baselineJobs)) {
      expect(ids, id).toContain(id);
      expect(jobs[id]?.name, id).toBe(display);
    }
    for (const unique of [
      "bun run scripts/checks/license-audit.ts",
      "bun run scripts/checks/vulnerability-gate.ts",
      "pnpm exec publint",
      "pnpm exec attw --pack . --profile esm-only",
      "pnpm exec commitlint",
      "bun run scripts/checks/pin-equality.ts",
      "ludeeus/action-shellcheck@master",
    ]) {
      expect(text).toContain(unique);
    }
    const mirrorJob = branch === "a" ? FAN_IN_DISPLAY_NAME : "TS aggregate check";
    expect(config).toContain(`- job: "${mirrorJob}"`);
    expect(expectedJobs.names).toContain(mirrorJob);
    if (branch === "a") {
      expect(jobs[FAN_IN_JOB_ID]).toBeDefined();
      expect(jobs[FAN_IN_JOB_ID]?.name).toBe(FAN_IN_DISPLAY_NAME);
      expect(TS_JOBS).toHaveLength(20);
      expect(TS_JOBS).toContain(FAN_IN_JOB_ID);
      expect(BASH_JOBS).toHaveLength(7);
      expect(ids).toHaveLength(27);
      expect(pinned.workflows["ci.yml"]?.jobs).toHaveLength(27);
      expect(pinned.workflows["ci.yml"]?.jobs).toContain(FAN_IN_JOB_ID);
      expect(expectedJobs.names).toHaveLength(27);
    } else {
      expect(jobs[FAN_IN_JOB_ID]).toBeUndefined();
      expect(TS_JOBS).toHaveLength(19);
      expect(TS_JOBS).not.toContain(FAN_IN_JOB_ID);
      expect(BASH_JOBS).toHaveLength(7);
      expect(ids).toHaveLength(26);
      expect(pinned.workflows["ci.yml"]?.jobs).toHaveLength(26);
      expect(pinned.workflows["ci.yml"]?.jobs).not.toContain(FAN_IN_JOB_ID);
      expect(expectedJobs.names).not.toContain(FAN_IN_DISPLAY_NAME);
      expect(expectedJobs.names).toHaveLength(26);
      expect(jobBlock(text, "ts-aggregate")).toContain("pnpm check");
      const bindingSource = readFileSync(join(ROOT, "scripts/checks/ci-bindingness.ts"), "utf8");
      expect(bindingSource).not.toContain("ts-fan-in");
      expect(bindingSource).not.toContain("FAN_IN");
      expect(evidence).toMatch(/coverage gap:\s*\S+/i);
      expect(evidence).toMatch(/reason:\s*\S+/i);
      expect(scanBindingness(text)).toEqual([]);
      const refused = scanBindingness(`${text}\n${gh665FanInFixture()}`);
      expect(
        refused.some(
          (message) => message.includes(`${FAN_IN_JOB_ID}:`) && message.includes("if: always()"),
        ),
      ).toBe(true);
    }
  }, 30_000);

  test("GH-665 ts-fan-in fixture shape, mapped needs, fail-closed evaluator and negative controls", () => {
    const branch = gh665BranchDecision();
    const text = liveWorkflow();
    if (branch === "b") {
      expect(
        (parseYaml(text) as { jobs?: Record<string, unknown> }).jobs?.[FAN_IN_JOB_ID],
      ).toBeUndefined();
      expect(scanBindingness(text)).toEqual([]);
    }
    const source = branch === "a" ? text : gh665FanInFixture();
    const workflow = parseYaml(source) as {
      jobs?: Record<
        string,
        {
          name?: string;
          needs?: string[];
          if?: string;
          permissions?: Record<string, string>;
          "continue-on-error"?: unknown;
          steps?: Array<{
            name?: string;
            uses?: string;
            run?: string;
            env?: Record<string, unknown>;
            if?: unknown;
            "continue-on-error"?: unknown;
          }>;
        }
      >;
    };
    const job = workflow.jobs?.[FAN_IN_JOB_ID];
    expect(job).toBeDefined();
    if (job === undefined) return;
    expect(job.name).toBe(FAN_IN_DISPLAY_NAME);
    expect([...(job.needs ?? [])].sort()).toEqual([...MAPPED_EXECUTION_JOBS].sort());
    expect(job.needs).toHaveLength(MAPPED_EXECUTION_JOBS.length);
    expect(job.needs).toHaveLength(26);
    expect(job.if).toBe("always()");
    expect(job.permissions).toEqual({ contents: "read" });
    expect(job["continue-on-error"]).toBeUndefined();
    const steps = job.steps ?? [];
    for (const step of steps) {
      if (step.uses !== undefined) expect(step.uses).toMatch(/@[0-9a-f]{40}$/);
      expect(step.if).toBeUndefined();
      expect(step["continue-on-error"]).toBeUndefined();
    }
    const evaluator = steps.find((step) => step.name === FAN_IN_EVALUATOR_STEP);
    expect(evaluator).toBeDefined();
    if (evaluator === undefined) return;
    expect(String(evaluator.env?.NEEDS_JSON)).toContain("toJSON(needs)");
    expect(String(evaluator.env?.EVALUATED_SHA)).toContain("github.event.pull_request.head.sha");
    expect(String(evaluator.env?.EXPECTED_MEMBERS)).toBe(MAPPED_EXECUTION_JOBS.join(" "));
    expect(evaluator.run ?? "").toContain("process.exit(1)");
    expect(evaluator.run ?? "").toContain("evaluated SHA");
    expect(evaluator.run ?? "").toContain("failing members");
    expect(fanInJobFailures(workflow)).toEqual([]);
    expect(jobBlock(text, "ts-aggregate")).toContain("pnpm check");

    const cloneWorkflow = () => JSON.parse(JSON.stringify(workflow)) as typeof workflow;
    const mutations: Array<[string, (copy: typeof workflow) => void, string]> = [
      [
        "missing need",
        (copy) => {
          const target = copy.jobs?.[FAN_IN_JOB_ID];
          if (target !== undefined) {
            target.needs = (target.needs ?? []).filter((need) => need !== "ts-vuln");
          }
        },
        "ts-vuln",
      ],
      [
        "wrong display name",
        (copy) => {
          const target = copy.jobs?.[FAN_IN_JOB_ID];
          if (target !== undefined) target.name = "TS fan-in";
        },
        FAN_IN_DISPLAY_NAME,
      ],
      [
        "missing evaluator",
        (copy) => {
          const target = copy.jobs?.[FAN_IN_JOB_ID];
          if (target !== undefined) {
            target.steps = (target.steps ?? []).filter(
              (step) => step.name !== FAN_IN_EVALUATOR_STEP,
            );
          }
        },
        FAN_IN_EVALUATOR_STEP,
      ],
      [
        "advisory",
        (copy) => {
          const target = copy.jobs?.[FAN_IN_JOB_ID];
          if (target !== undefined) target["continue-on-error"] = true;
        },
        "continue-on-error",
      ],
      [
        "wider permissions",
        (copy) => {
          const target = copy.jobs?.[FAN_IN_JOB_ID];
          if (target !== undefined) target.permissions = { contents: "write" };
        },
        "permissions.contents: read",
      ],
      [
        "missing completion condition",
        (copy) => {
          const target = copy.jobs?.[FAN_IN_JOB_ID];
          if (target !== undefined) delete target.if;
        },
        "completion condition",
      ],
      [
        "floating action",
        (copy) => {
          const target = copy.jobs?.[FAN_IN_JOB_ID];
          const first = target?.steps?.[0];
          if (first !== undefined) first.uses = "actions/checkout@v4";
        },
        "not SHA-pinned",
      ],
    ];
    for (const [label, mutate, expected] of mutations) {
      const copy = cloneWorkflow();
      mutate(copy);
      const failures = fanInJobFailures(copy);
      expect(
        failures.some((message) => message.includes(expected)),
        label,
      ).toBe(true);
    }
  }, 30_000);

  test("GH-665 scoped bindingness admits only the paired ts-fan-in always form in (a) and refuses every if: always() in (b)", () => {
    const text = liveWorkflow();
    const branch = gh665BranchDecision();
    expect(scanBindingness(text)).toEqual([]);
    if (branch === "b") {
      const source = readFileSync(join(ROOT, "scripts/checks/ci-bindingness.ts"), "utf8");
      expect(source).not.toContain("ts-fan-in");
      expect(source).not.toContain("FAN_IN");
      const fixtureFailures = scanBindingness(`${text}\n${gh665FanInFixture()}`);
      expect(
        fixtureFailures.some(
          (message) =>
            message.includes(`${FAN_IN_JOB_ID}:`) &&
            message.includes("forbidden bypass construct if: always()"),
        ),
      ).toBe(true);
      const bypasses: Array<[string, string, string]> = [
        [
          "ts-lint always",
          text.replace(
            "  ts-lint:\n    name: TS lint\n",
            "  ts-lint:\n    name: TS lint\n    if: always()\n",
          ),
          "ts-lint",
        ],
        [
          "ts-invariants continue-on-error",
          text.replace(
            "  ts-invariants:\n    name: TS repository invariants\n",
            "  ts-invariants:\n    name: TS repository invariants\n    continue-on-error: true\n",
          ),
          "continue-on-error",
        ],
        [
          "ts-invariants set +e",
          text.replace(
            "          bun run scripts/checks/pnpm-foundation.ts\n",
            "          set +e\n          bun run scripts/checks/pnpm-foundation.ts\n",
          ),
          "set +e",
        ],
        [
          "ts-invariants || true",
          text.replace(
            "          bun run scripts/checks/pnpm-foundation.ts\n",
            "          bun run scripts/checks/pnpm-foundation.ts || true\n",
          ),
          "|| true",
        ],
        [
          "ts-invariants exit 0",
          text.replace(
            "          bun run scripts/checks/pnpm-foundation.ts\n",
            "          bun run scripts/checks/pnpm-foundation.ts\n          exit 0\n",
          ),
          "exit 0 wrap",
        ],
      ];
      for (const [label, mutated, expected] of bypasses) {
        expect(mutated, label).not.toBe(text);
        const failures = scanBindingness(mutated);
        expect(
          failures.some((message) => message.includes(expected)),
          label,
        ).toBe(true);
      }
      return;
    }
    const line = `      - name: ${FAN_IN_EVALUATOR_STEP}`;
    const bypasses: Array<[string, string, string]> = [
      [
        "ts-lint always",
        text.replace(
          "  ts-lint:\n    name: TS lint\n",
          "  ts-lint:\n    name: TS lint\n    if: always()\n",
        ),
        "ts-lint",
      ],
      [
        "ts-fan-in evaluator renamed",
        text.replace(line, "      - name: Evaluate mapped execution results renamed"),
        "requires the declared needs evaluator",
      ],
      [
        "ts-fan-in needs not serialized",
        text.replace("toJSON(needs)", "needs"),
        "requires the declared needs evaluator",
      ],
      [
        "ts-fan-in continue-on-error",
        text.replace(
          `  ${FAN_IN_JOB_ID}:\n    name: ${FAN_IN_DISPLAY_NAME}\n`,
          `  ${FAN_IN_JOB_ID}:\n    name: ${FAN_IN_DISPLAY_NAME}\n    continue-on-error: true\n`,
        ),
        "continue-on-error",
      ],
      [
        "ts-fan-in set +e",
        text.replace("          set -euo pipefail\n", "          set +e\n"),
        "set +e",
      ],
      [
        "ts-fan-in || true",
        text.replace("          set -euo pipefail\n", "          set -euo pipefail || true\n"),
        "|| true",
      ],
      [
        "ts-fan-in exit 0",
        text.replace(
          "          set -euo pipefail\n",
          "          set -euo pipefail\n          exit 0\n",
        ),
        "exit 0 wrap",
      ],
      [
        "ts-fan-in step-level always",
        text.replace(
          "      - name: Checkout repository\n        uses: actions/checkout@11d5960a326750d5838078e36cf38b85af677262\n",
          "      - name: Checkout repository\n        if: always()\n        uses: actions/checkout@11d5960a326750d5838078e36cf38b85af677262\n",
        ),
        "forbidden bypass construct if: always()",
      ],
    ];
    for (const [label, mutated, expected] of bypasses) {
      expect(mutated, label).not.toBe(text);
      const failures = scanBindingness(mutated);
      expect(
        failures.some((message) => message.includes(expected)),
        label,
      ).toBe(true);
    }
  }, 30_000);

  test("GH-665 fan-in evaluator fails naming failing, skipped, cancelled and missing members and the evaluated SHA", () => {
    const branch = gh665BranchDecision();
    const source = branch === "a" ? liveWorkflow() : gh665FanInFixture();
    const workflow = parseYaml(source) as {
      jobs?: Record<
        string,
        {
          steps?: Array<{
            name?: string;
            env?: Record<string, unknown>;
            run?: string;
          }>;
        }
      >;
    };
    const evaluator = (workflow.jobs?.[FAN_IN_JOB_ID]?.steps ?? []).find(
      (step) => step.name === FAN_IN_EVALUATOR_STEP,
    );
    expect(evaluator).toBeDefined();
    if (evaluator === undefined) return;
    const run = evaluator.run ?? "";
    const expectedMembers = String(evaluator.env?.EXPECTED_MEMBERS ?? "");
    const sha = "a".repeat(40);
    const evaluate = (
      results: Record<string, { readonly result?: string }>,
      evaluatedSha: string = sha,
    ) =>
      spawnSync("bash", ["-c", run], {
        cwd: ROOT,
        env: {
          ...process.env,
          NEEDS_JSON: JSON.stringify(results),
          EVALUATED_SHA: evaluatedSha,
          EXPECTED_MEMBERS: expectedMembers,
        },
        encoding: "utf8",
      });
    const allSuccess = Object.fromEntries(
      expectedMembers
        .split(/\s+/)
        .filter((member) => member.length > 0)
        .map((member) => [member, { result: "success" }]),
    );
    const green = evaluate(allSuccess);
    expect(green.status, green.stderr).toBe(0);
    expect(green.stdout).toContain(
      `all ${MAPPED_EXECUTION_JOBS.length} mapped members succeeded at ${sha}`,
    );

    const failedUnique = evaluate({ ...allSuccess, "ts-license-audit": { result: "failure" } });
    expect(failedUnique.status).not.toBe(0);
    expect(failedUnique.stderr).toContain("ts-license-audit(failure)");
    expect(failedUnique.stderr).toContain(sha);

    const skipped = evaluate({ ...allSuccess, "ts-vuln": { result: "skipped" } });
    expect(skipped.status).not.toBe(0);
    expect(skipped.stderr).toContain("ts-vuln(skipped)");
    expect(skipped.stderr).toContain(sha);

    const cancelled = evaluate({ ...allSuccess, "ts-lint": { result: "cancelled" } });
    expect(cancelled.status).not.toBe(0);
    expect(cancelled.stderr).toContain("ts-lint(cancelled)");
    expect(cancelled.stderr).toContain(sha);

    const missingResults = { ...allSuccess };
    delete missingResults["ts-boundaries"];
    const missing = evaluate(missingResults);
    expect(missing.status).not.toBe(0);
    expect(missing.stderr).toContain("ts-boundaries(missing)");
    expect(missing.stderr).toContain(sha);

    const unresolved = evaluate(allSuccess, "");
    expect(unresolved.status).not.toBe(0);
    expect(unresolved.stderr).toContain("evaluated SHA");
  }, 30_000);

  test("GH-665 TC-09 ci-fan-in-evidence.md names evaluated SHA, linked runs, per-operation comparison and branch-b gap", () => {
    const evidence = readFileSync(
      join(
        ROOT,
        "doc/changes/2026-12/2026-12-24--GH-665--required-ci-fan-in/ci-fan-in-evidence.md",
      ),
      "utf8",
    );
    expect(tc09EvidenceViolations(evidence)).toEqual([]);
  }, 30_000);

  test("GH-665 TC-09 evidence negative controls fail when required fields are missing", () => {
    const valid = validEvidenceRecord("a");
    expect(tc09EvidenceViolations(valid)).toEqual([]);
    expect(tc09EvidenceViolations(validEvidenceRecord("b"))).toEqual([]);

    const missingBranch = valid.replace(/Branch decision: .*/, "Branch decision:");
    expect(
      tc09EvidenceViolations(missingBranch).some((message) => message.includes("branch decision")),
    ).toBe(true);

    const missingSha = valid.replace(/Evaluated SHA: [0-9a-f]{40}/, "Evaluated SHA: pending");
    expect(
      tc09EvidenceViolations(missingSha).some((message) => message.includes("evaluated SHA")),
    ).toBe(true);

    const missingPush = valid
      .split("\n")
      .filter((line) => !line.startsWith("Push run:"))
      .join("\n");
    expect(
      tc09EvidenceViolations(missingPush).some((message) => message.includes("push run")),
    ).toBe(true);

    const missingPull = valid
      .split("\n")
      .filter((line) => !line.startsWith("Pull_request run:"))
      .join("\n");
    expect(
      tc09EvidenceViolations(missingPull).some((message) => message.includes("pull_request")),
    ).toBe(true);

    const mismatchedHead = valid.replace(
      /(Pull_request run: ID 51463026710[^\n]*head SHA )[0-9a-f]{40}/,
      `$1${"9".repeat(40)}`,
    );
    expect(
      tc09EvidenceViolations(mismatchedHead).some((message) =>
        message.includes("does not match evaluated SHA"),
      ),
    ).toBe(true);

    const missingOperation = valid
      .split("\n")
      .filter((line) => !line.startsWith("| publint |"))
      .join("\n");
    expect(
      tc09EvidenceViolations(missingOperation).some((message) => message.includes("publint")),
    ).toBe(true);

    const mismatchedVerdict = valid.replace(
      "| lint | succeeded | pass | succeeded | pass |",
      "| lint | succeeded | pass | succeeded | fail |",
    );
    expect(
      tc09EvidenceViolations(mismatchedVerdict).some((message) =>
        message.includes("verdicts differ for lint"),
      ),
    ).toBe(true);

    const missingEquivalence = valid.replace("Equivalence: demonstrated\n", "");
    expect(
      tc09EvidenceViolations(missingEquivalence).some((message) => message.includes("equivalence")),
    ).toBe(true);

    const missingBranchBFacts = validEvidenceRecord("b").replace(/Observed run outcomes: .*\n/, "");
    expect(
      tc09EvidenceViolations(missingBranchBFacts).some((message) =>
        message.includes("observed run outcomes"),
      ),
    ).toBe(true);

    const hostPath = valid.replace(
      "## Timing evidence",
      "## Timing evidence\nLocal log: /home/someone/logs/run.txt",
    );
    expect(tc09EvidenceViolations(hostPath).some((message) => message.includes("host path"))).toBe(
      true,
    );

    const secret = valid.replace(
      "## Timing evidence",
      `## Timing evidence\ntoken ${"gh" + "p_"}${"a".repeat(36)}`,
    );
    expect(tc09EvidenceViolations(secret).some((message) => message.includes("secret"))).toBe(true);
  }, 30_000);

  test("GH-665 TC-10 ci-fan-in-evidence.md reports separate runner-minutes and elapsed critical path for paired runs", () => {
    const evidence = readFileSync(
      join(
        ROOT,
        "doc/changes/2026-12/2026-12-24--GH-665--required-ci-fan-in/ci-fan-in-evidence.md",
      ),
      "utf8",
    );
    expect(tc10EvidenceViolations(evidence)).toEqual([]);
  }, 30_000);

  test("GH-665 TC-10 timing negative controls fail when required fields are missing", () => {
    const valid = validEvidenceRecord("a");
    expect(tc10EvidenceViolations(valid)).toEqual([]);
    expect(tc10EvidenceViolations(validEvidenceRecord("b"))).toEqual([]);

    const missingRunner = valid.replace(
      /### Runner-minutes[\s\S]*?(?=### Elapsed critical path)/,
      "",
    );
    expect(
      tc10EvidenceViolations(missingRunner).some((message) => message.includes("runner-minutes")),
    ).toBe(true);

    const missingQueueDetail = valid.replace(
      "queue 3.0 minutes; run 39.0 minutes",
      "details unavailable",
    );
    expect(
      tc10EvidenceViolations(missingQueueDetail).some((message) => message.includes("queue")),
    ).toBe(true);

    const missingElapsed = valid.replace(/### Elapsed critical path[\s\S]*$/, "");
    expect(
      tc10EvidenceViolations(missingElapsed).some((message) =>
        message.includes("elapsed critical path"),
      ),
    ).toBe(true);

    const missingQueueTimeInclusion = valid.replaceAll(
      "workflow start to finish including queue time",
      "workflow start to finish",
    );
    expect(
      tc10EvidenceViolations(missingQueueTimeInclusion).some((message) =>
        message.includes("including queue time"),
      ),
    ).toBe(true);

    const missingPostRun = valid
      .split("\n")
      .filter((line) => !line.startsWith("Post-change run:"))
      .join("\n");
    expect(
      tc10EvidenceViolations(missingPostRun).some((message) => message.includes("post-change run")),
    ).toBe(true);

    const sameMetrics = valid.replace("Baseline: 48.0 minutes", "Baseline: 42.0 minutes");
    expect(
      tc10EvidenceViolations(sameMetrics).some((message) => message.includes("distinct")),
    ).toBe(true);

    const missingBranchPosture = valid.replace(
      /Post-change duplicate removals: .*/,
      "Post-change duplicate removals: pending",
    );
    expect(
      tc10EvidenceViolations(missingBranchPosture).some((message) =>
        message.includes("Post-change duplicate removals"),
      ),
    ).toBe(true);
  }, 30_000);
});

const TC09_RUN_PATTERN = (label: string): RegExp =>
  new RegExp(
    `^.*${label}\\s*:\\s*ID\\s+(\\d{6,})\\b.*?\\bURL\\s+(https://github\\.com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+/actions/runs/(\\d+))\\b.*?\\bhead SHA\\s+([0-9a-f]{40})\\b.*$`,
    "im",
  );

const TC09_TABLE_HEADER =
  /\|\s*Operation\s*\|\s*Shadow fan-in result\s*\|\s*Shadow fan-in verdict\s*\|\s*TS aggregate check result\s*\|\s*TS aggregate check verdict\s*\|/i;

const EVIDENCE_PLACEHOLDER = /pending|todo|tbd|placeholder|dry-run|yaml-only/i;
const EVIDENCE_HOST_PATH = /(^|[\s("'`])\/(?:home|Users|root|private|var|tmp|opt|usr|etc)\//m;
const EVIDENCE_SECRET =
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b|\bgithub_pat_[A-Za-z0-9_]{20,}\b|\bAKIA[0-9A-Z]{16}\b|BEGIN [A-Z ]*PRIVATE KEY/;

const parseEvidenceBranch = (text: string): "a" | "b" | undefined => {
  const match = /branch decision:\s*\(([ab])\)/i.exec(text);
  const token = match?.[1]?.toLowerCase();
  return token === "a" || token === "b" ? token : undefined;
};

const evidenceSecurityViolations = (text: string): string[] => {
  const failures: string[] = [];
  if (EVIDENCE_HOST_PATH.test(text)) failures.push("evidence contains an absolute host path");
  if (EVIDENCE_SECRET.test(text)) failures.push("evidence contains a secret");
  return failures;
};

const parseComparisonRows = (text: string): Map<string, readonly string[]> => {
  const rows = new Map<string, string[]>();
  let inTable = false;
  for (const raw of text.split("\n")) {
    const trimmed = raw.trim();
    if (!trimmed.startsWith("|")) continue;
    const cells = trimmed
      .split("|")
      .slice(1, -1)
      .map((cell) => cell.trim());
    if (cells.length < 5) continue;
    if (/^operation$/i.test(cells[0] ?? "")) {
      inTable = true;
      continue;
    }
    if (!inTable) continue;
    if (/^[-: ]+$/.test(cells[0] ?? "")) continue;
    rows.set(cells[0] as string, cells.slice(1, 5));
  }
  return rows;
};

const tc09EvidenceViolations = (text: string): string[] => {
  const failures: string[] = [];
  const branch = parseEvidenceBranch(text);
  if (branch === undefined) {
    failures.push("branch decision line must be branch decision: (a) or branch decision: (b)");
  }
  if (!text.includes("feat/GH-665/required-ci-fan-in")) {
    failures.push("evaluated branch feat/GH-665/required-ci-fan-in is missing");
  }
  const shaMatch = /evaluated SHA:\s*([0-9a-f]{40})\b/i.exec(text);
  const evaluatedSha = shaMatch?.[1];
  if (evaluatedSha === undefined) failures.push("evaluated SHA (40-hex) is missing");
  for (const [label, pattern] of [
    ["push", TC09_RUN_PATTERN("Push run")],
    ["pull_request", TC09_RUN_PATTERN("Pull[_ ]request run")],
  ] as const) {
    const match = pattern.exec(text);
    if (match === null) {
      failures.push(`${label} run ID/URL/head SHA link is missing`);
      continue;
    }
    const id = match[1] ?? "";
    const url = match[2] ?? "";
    const urlId = match[3] ?? "";
    const headSha = match[4] ?? "";
    if (id !== urlId) failures.push(`${label} run ID ${id} does not match URL run ${urlId}`);
    if (evaluatedSha !== undefined && headSha !== evaluatedSha) {
      failures.push(
        `${label} run head SHA ${headSha} does not match evaluated SHA ${evaluatedSha}`,
      );
    }
    if (EVIDENCE_PLACEHOLDER.test(id) || EVIDENCE_PLACEHOLDER.test(url)) {
      failures.push(`${label} run link is a placeholder`);
    }
  }
  if (!TC09_TABLE_HEADER.test(text)) {
    failures.push("per-operation comparison table header is missing");
  }
  const rows = parseComparisonRows(text);
  if (rows.size === 0) failures.push("per-operation comparison table has no rows");
  for (const operation of REQUIRED_OPERATIONS) {
    const row = rows.get(operation);
    if (row === undefined) {
      failures.push(`per-operation comparison omits mapped operation ${operation}`);
      continue;
    }
    for (const [index, cell] of row.entries()) {
      if (cell.length === 0 || EVIDENCE_PLACEHOLDER.test(cell)) {
        failures.push(
          `per-operation comparison for ${operation} has a missing or placeholder column ${index + 1}`,
        );
      }
      if (branch === "a" && /missing|not-covered|gap/i.test(cell)) {
        failures.push(`branch (a) comparison reports a coverage gap for ${operation}`);
      }
    }
    if (branch === "a") {
      const shadowResult = (row[0] ?? "").toLowerCase();
      const shadowVerdict = (row[1] ?? "").toLowerCase();
      const aggregateResult = (row[2] ?? "").toLowerCase();
      const aggregateVerdict = (row[3] ?? "").toLowerCase();
      if (shadowResult !== aggregateResult) {
        failures.push(`branch (a) comparison results differ for ${operation}`);
      }
      if (shadowVerdict !== aggregateVerdict) {
        failures.push(`branch (a) comparison verdicts differ for ${operation}`);
      }
    }
  }
  if (branch === "a") {
    if (!/equivalence:\s*demonstrated/i.test(text)) {
      failures.push("branch (a) must record equivalence: demonstrated");
    }
    if (!/linked runs recorded before switch:\s*yes/i.test(text)) {
      failures.push("branch (a) must record that both linked runs were recorded before switch");
    }
  }
  if (branch === "b") {
    if (!/observed run outcomes:\s*\S+/i.test(text)) {
      failures.push("branch (b) must record observed run outcomes");
    }
    if (!/coverage gap:\s*\S+/i.test(text)) {
      failures.push("branch (b) must record the coverage gap");
    }
    if (!/reason:\s*\S+/i.test(text)) {
      failures.push("branch (b) must record the reason");
    }
  }
  failures.push(...evidenceSecurityViolations(text));
  return failures;
};

const sectionUnderHeading = (text: string, heading: RegExp): string | undefined => {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => heading.test(line.trim()));
  if (start < 0) return undefined;
  const collected: string[] = [];
  for (let index = start + 1; index < lines.length; index += 1) {
    const line = lines[index] as string;
    if (/^#{1,6}\s/.test(line.trim())) break;
    collected.push(line);
  }
  return collected.join("\n");
};

const TC10_RUN_PATTERN = (label: string): RegExp =>
  new RegExp(
    `^.*${label}\\s*:\\s*Run ID\\s+(\\d{6,})\\b.*?\\bURL\\s+(https://github\\.com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+/actions/runs/(\\d+))\\b.*?\\bHead SHA\\s+([0-9a-f]{40})\\b.*$`,
    "im",
  );

const tc10EvidenceViolations = (text: string): string[] => {
  const failures: string[] = [];
  const branch = parseEvidenceBranch(text);
  if (branch === undefined) failures.push("branch decision is missing for timing posture");

  const runnerSection = sectionUnderHeading(text, /runner-minutes/i);
  if (runnerSection === undefined) {
    failures.push("runner-minutes timing section is missing");
  } else {
    const runnerPattern = (label: string): RegExp =>
      new RegExp(
        `^.*${label}\\s*:\\s*(\\d+(?:\\.\\d+)?)\\s*runner[- ]minutes?\\b.*?sum of job durations.*?queue\\s*(?:of\\s*)?(\\d+(?:\\.\\d+)?)\\s*min(?:ute)?s?.*?run(?: time)?\\s*(?:of\\s*)?(\\d+(?:\\.\\d+)?)\\s*min(?:ute)?s?`,
        "im",
      );
    for (const label of ["Baseline", "Post-change"]) {
      const match = runnerPattern(label).exec(runnerSection);
      if (match === null) {
        failures.push(
          `${label.toLowerCase()} runner-minutes must be numeric with sum of job durations and queue versus run detail`,
        );
        continue;
      }
      if (EVIDENCE_PLACEHOLDER.test(match[0])) {
        failures.push(`${label.toLowerCase()} runner-minutes is a placeholder`);
      }
    }
  }

  const elapsedSection = sectionUnderHeading(text, /elapsed critical path/i);
  const elapsedNumbers: Record<string, number> = {};
  if (elapsedSection === undefined) {
    failures.push("elapsed critical path timing section is missing");
  } else {
    const elapsedPattern = (label: string): RegExp =>
      new RegExp(
        `^.*${label}\\s*:\\s*(\\d+(?:\\.\\d+)?)\\s*(minutes?|min|hours?|hour|h|seconds?|second|s)\\b.*?workflow start to finish.*?including queue time`,
        "im",
      );
    for (const label of ["Baseline", "Post-change"]) {
      const match = elapsedPattern(label).exec(elapsedSection);
      if (match === null) {
        failures.push(
          `${label.toLowerCase()} elapsed critical path must be numeric with workflow start to finish including queue time`,
        );
        continue;
      }
      elapsedNumbers[label] = Number(match[1]);
      if (EVIDENCE_PLACEHOLDER.test(match[0])) {
        failures.push(`${label.toLowerCase()} elapsed critical path is a placeholder`);
      }
    }
  }

  const runnerNumbers: Record<string, number> = {};
  if (runnerSection !== undefined) {
    for (const label of ["Baseline", "Post-change"]) {
      const match = new RegExp(
        `^.*${label}\\s*:\\s*(\\d+(?:\\.\\d+)?)\\s*runner[- ]minutes?`,
        "im",
      ).exec(runnerSection);
      if (match !== null) runnerNumbers[label] = Number(match[1]);
    }
  }
  for (const label of ["Baseline", "Post-change"]) {
    const runner = runnerNumbers[label];
    const elapsed = elapsedNumbers[label];
    if (runner !== undefined && elapsed !== undefined && runner === elapsed) {
      failures.push(
        `${label.toLowerCase()} runner-minutes and elapsed critical path must be distinct metrics`,
      );
    }
  }

  let baselineId = "";
  let postId = "";
  for (const [label, pattern, key] of [
    ["Baseline run", TC10_RUN_PATTERN("Baseline run"), "baseline"],
    ["Post-change run", TC10_RUN_PATTERN("Post-change run"), "post"],
  ] as const) {
    const match = pattern.exec(text);
    if (match === null) {
      failures.push(`${label.toLowerCase()} ID/URL/head SHA linkage is missing`);
      continue;
    }
    const id = match[1] ?? "";
    const urlId = match[3] ?? "";
    if (id !== urlId) failures.push(`${label} ID ${id} does not match URL run ${urlId}`);
    if (EVIDENCE_PLACEHOLDER.test(id)) failures.push(`${label} is a placeholder`);
    if (key === "baseline") baselineId = id;
    else postId = id;
  }
  if (baselineId.length > 0 && baselineId === postId) {
    failures.push("paired baseline and post-change runs must be distinct run IDs");
  }

  const removalLine = /post-change duplicate removals:\s*(.*)/i.exec(text);
  if (removalLine === null) {
    failures.push("Post-change duplicate removals posture is missing");
  } else if (branch === "a") {
    const line = removalLine[1] ?? "";
    if (!/within BRANCH_A_REPLACEMENTS/i.test(line)) {
      failures.push(
        "branch (a) Post-change duplicate removals must record removal within BRANCH_A_REPLACEMENTS",
      );
    }
    for (const token of [
      "pnpm check",
      "workspace-entrypoints.ts",
      "secret-read-boundary.ts",
      "store-conformance.test.ts",
    ]) {
      if (!line.includes(token)) {
        failures.push(`branch (a) Post-change duplicate removals omits ${token}`);
      }
    }
  } else if (branch === "b") {
    if (!/retained baseline/i.test(removalLine[1] ?? "")) {
      failures.push(
        "branch (b) Post-change duplicate removals must record the retained baseline posture",
      );
    }
  }
  failures.push(...evidenceSecurityViolations(text));
  return failures;
};

const validEvidenceRecord = (branch: "a" | "b"): string => {
  const sha = "b".repeat(40);
  const rows = REQUIRED_OPERATIONS.map((operation) =>
    branch === "a"
      ? `| ${operation} | succeeded | pass | succeeded | pass |`
      : `| ${operation} | failed | fail | failed | fail |`,
  ).join("\n");
  const branchSpecific =
    branch === "a"
      ? "Equivalence: demonstrated\nLinked runs recorded before switch: yes\nPost-change duplicate removals: removed within BRANCH_A_REPLACEMENTS — ts-aggregate pnpm check; ts-invariants workspace-entrypoints.ts; ts-invariants secret-read-boundary.ts; ts-test store-conformance.test.ts"
      : "Observed run outcomes: push and pull_request runs red on ts-test pending evidence\nCoverage gap: shadow fan-in lacks demonstrated equivalence for one mapped member\nReason: keep TS aggregate check authority\nPost-change duplicate removals: none — retained baseline posture";
  return `# GH-665 required CI fan-in evidence

Branch decision: (${branch})
Evaluated SHA: ${sha}
Evaluated branch: feat/GH-665/required-ci-fan-in

Push run: ID 51460143007 — URL https://github.com/juliusz-cwiakalski/agentic-delivery-os/actions/runs/51460143007 — head SHA ${sha}
Pull_request run: ID 51463026710 — URL https://github.com/juliusz-cwiakalski/agentic-delivery-os/actions/runs/51463026710 — head SHA ${sha}

## Per-operation comparison

| Operation | Shadow fan-in result | Shadow fan-in verdict | TS aggregate check result | TS aggregate check verdict |
| --- | --- | --- | --- | --- |
${rows}

${branchSpecific}

## Timing evidence

Baseline run: Run ID 51460143007 — URL https://github.com/juliusz-cwiakalski/agentic-delivery-os/actions/runs/51460143007 — Head SHA ${"1".repeat(40)}
Post-change run: Run ID 51463026710 — URL https://github.com/juliusz-cwiakalski/agentic-delivery-os/actions/runs/51463026710 — Head SHA ${sha}

### Runner-minutes

- Baseline: 42.0 runner-minutes (sum of job durations; queue 3.0 minutes; run 39.0 minutes)
- Post-change: 35.0 runner-minutes (sum of job durations; queue 2.5 minutes; run 32.5 minutes)

### Elapsed critical path

- Baseline: 48.0 minutes (workflow start to finish including queue time)
- Post-change: 39.5 minutes (workflow start to finish including queue time)
`;
};

describe("retired-surface mutation battery", () => {
  test.concurrent("the unmutated temporary copy stays green for every named check", async () => {
    if (nestedMutationBattery()) return;
    const root = makeRetiredBatteryTree(() => undefined);
    try {
      await Promise.all(NAMED_MUTATION_CHECKS.map((check) => assertMutationGreen(root, check)));
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 240_000);

  test.concurrent("fault 1 re-adds a live phase caller to a production-composed test fixture", async () => {
    if (nestedMutationBattery()) return;
    await exerciseFault({
      name: "fault 1",
      mutate: mutateFault1,
      expectedRed: {
        [RETIRED_PHASE_SCRIPT]:
          "tests/checks/live-phase-caller-fixture.ts: the production-composed test invokes the retired phase family",
        [RETIRED_PHASE_SUITE_ID]: "live-phase-caller-fixture.ts",
      },
    });
  }, 240_000);

  test.concurrent("fault 2 removes the ts-retired-checks job from the temporary workflow copy", async () => {
    if (nestedMutationBattery()) return;
    await exerciseFault({
      name: "fault 2",
      mutate: mutateFault2,
      expectedRed: {
        "scripts/checks/ci-topology.ts": "required TypeScript job ts-retired-checks is missing",
        "tests/checks/ci-checks.test.ts": "ts-retired-checks",
        "tests/structure/ci-topology-pin.test.ts": "ci.yml: job ts-retired-checks is missing",
        "tests/checks/merge-suite-discovery.test.ts": "ts-retired-checks",
        "tests/checks/namespace-gate-binding.test.ts":
          "required TypeScript job ts-retired-checks is missing",
        "tests/checks/privacy-ci-wiring.test.ts": "job set changed",
        "tests/checks/license-ci-binding.test.ts":
          "required TypeScript job ts-retired-checks is missing",
        "tests/checks/id-prefix-register-binding.test.ts":
          "required TypeScript job ts-retired-checks is missing",
        "tests/checks/ci-wiring.test.ts": "Expected length: 26",
        "tests/gate/changeset-precheck-wiring.test.ts": "ts-retired-checks",
        "tests/checks/milestone-workflow.test.ts":
          "required TypeScript job ts-retired-checks is missing",
        "tests/gate/gate-wiring-invariants.test.ts": "Expected length: 26",
        "tests/checks/doc-conformance.test.ts": "the ci.yml job set is not twenty-six jobs",
      },
    });
  }, 240_000);

  test.concurrent("fault 3 removes the retired-phase check from the package.json check chain", async () => {
    if (nestedMutationBattery()) return;
    await exerciseFault({
      name: "fault 3",
      mutate: mutateFault3,
      expectedRed: {
        "scripts/checks/ci-topology.ts":
          "coverage: local check step retired-phase-callers is missing",
        "tests/checks/ci-checks.test.ts": "retired-phase-callers.ts",
        "tests/checks/privacy-ci-wiring.test.ts": "retired-phase-callers.ts",
        "tests/checks/license-ci-binding.test.ts": "retired-phase-callers.ts",
        "tests/checks/milestone-gate.test.ts": "Expected: true",
        "tests/checks/id-prefix-register-binding.test.ts":
          "coverage: local check step retired-phase-callers is missing",
        "tests/checks/milestone-workflow.test.ts":
          "coverage: local check step retired-phase-callers is missing",
        "tests/checks/namespace-gate-binding.test.ts":
          "coverage: local check step retired-phase-callers is missing",
        "tests/gate/gate-wiring-invariants.test.ts": "retired-phase-callers.ts",
        "tests/gate/changeset-precheck-wiring.test.ts": "Expected: 21",
      },
    });
  }, 240_000);

  test.concurrent("fault 4 removes the documented ceo-loop.sh fallback from the temporary tree copy", async () => {
    if (nestedMutationBattery()) return;
    await exerciseFault({
      name: "fault 4",
      mutate: mutateFault4,
      expectedRed: {
        [RETIRED_CONSUMER_SCRIPT]: "scripts/ceo-loop.sh: the documented fallback is missing",
        [RETIRED_PHASE_SCRIPT]: "scripts/ceo-loop.sh: the documented fallback is missing",
        [RETIRED_CONSUMER_SUITE_ID]: "scripts/ceo-loop.sh",
        [RETIRED_PHASE_SUITE_ID]: "scripts/ceo-loop.sh",
      },
    });
  }, 240_000);

  test.concurrent("fault 5 regresses the v3 envelope writer to v2-only in the temporary copy", async () => {
    if (nestedMutationBattery()) return;
    await exerciseFault({
      name: "fault 5",
      mutate: mutateFault5,
      expectedRed: {
        [RETIRED_CONSUMER_SCRIPT]:
          "packages/adapters/src/file/capsule.ts: the envelope writer no longer declares the v3 schema id",
        [RETIRED_CONSUMER_SUITE_ID]: "the envelope writer no longer declares the v3 schema id",
      },
    });
  }, 240_000);
});

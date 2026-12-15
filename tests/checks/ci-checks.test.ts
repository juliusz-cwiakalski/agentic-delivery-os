/**
 * TC-SCAFFOLD-018 / 024 / 037 / 038 — CI check mutations.
 *
 * Each check passes on the live tree and fails on a mutated temp copy, naming
 * the diverging location (pins), the injected construct (bindingness), the
 * floating ref (supply chain), or the advisory (vulnerability gate).
 */
import { describe, expect, test } from "bun:test";
import { execFileSync, spawnSync } from "node:child_process";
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
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { parse as parseYaml } from "yaml";
import { readCiWorkflowJobNames } from "../../packages/adapters/src/file/ci-workflow";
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
  CONCURRENCY_CANCEL_EXPRESSION,
  CONCURRENCY_GROUP,
  collectWorkflowWiring,
  concurrencyFailures,
  removedLineViolations,
  TS_JOBS,
  validate as validateTopology,
} from "../../scripts/checks/ci-topology";
import { runSyncCheck } from "../../scripts/checks/error-table-sync";
import { validate as validateSeatBinding } from "../../scripts/checks/harness-seat-binding";
import { validate as validatePins } from "../../scripts/checks/pin-equality";
import { validate as validateScriptSurface } from "../../scripts/checks/script-surface";
import {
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
  });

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
  });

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
  });
});

describe("CI bindingness", () => {
  test("live workflow is binding", () => {
    expect(validateBindingness(ROOT)).toEqual([]);
  });

  test("an injected continue-on-error is caught by job name", () => {
    const text = readFileSync(join(ROOT, ".github/workflows/ci.yml"), "utf8").replace(
      "  ts-boundaries:\n",
      "  ts-boundaries:\n    continue-on-error: true\n",
    );
    const failures = scanBindingness(text);
    expect(failures.some((message) => message.includes("ts-boundaries"))).toBe(true);
    expect(failures.some((message) => message.includes("continue-on-error"))).toBe(true);
  });
});

describe("CI supply chain", () => {
  test("live workflow is SHA-pinned with least privilege", () => {
    expect(validateSupplyChain(ROOT)).toEqual([]);
  });

  test("a floating tag is caught by name", () => {
    const text = readFileSync(join(ROOT, ".github/workflows/ci.yml"), "utf8").replace(
      "actions/checkout@11d5960a326750d5838078e36cf38b85af677262",
      "actions/checkout@v4",
    );
    const failures = scanSupplyChain(text);
    expect(failures.some((message) => message.includes("actions/checkout@v4"))).toBe(true);
  });
});

describe("vulnerability gate", () => {
  test("the committed lockfile has no high/critical advisories", () => {
    expect(validateVulnerabilities(ROOT)).toEqual([]);
  }, 240_000);

  test("a fixture advisory makes the gate fail", () => {
    const failures = validateFixture(ROOT);
    expect(failures.some((message) => message.includes("high"))).toBe(true);
  });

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
  });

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
  });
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
  });

  test("the workflow declares the head-keyed concurrency posture", () => {
    const workflow = parseYaml(readFileSync(join(ROOT, ".github/workflows/ci.yml"), "utf8")) as {
      concurrency?: unknown;
    };
    expect(concurrencyFailures(workflow.concurrency)).toEqual([]);
    expect(concurrencyFailures({ ...(workflow.concurrency as object) })).toEqual([]);
  });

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
  });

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
  });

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
  });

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
  });

  test("an unreadable workflows directory fails closed", () => {
    const directory = mkdtempSync(join(tmpdir(), "ci-wiring-missing-"));
    try {
      const wiring = collectWorkflowWiring(directory);
      expect(wiring.files).toEqual([]);
      expect(wiring.failures.some((message) => message.includes("unreadable"))).toBe(true);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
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
  });

  test("continue-on-error on the scan job fails bindingness naming the job", () => {
    const text = readFileSync(join(ROOT, CI_PATH), "utf8").replace(
      `  ${SCAN_JOB}:\n`,
      `  ${SCAN_JOB}:\n    continue-on-error: true\n`,
    );
    const failures = scanBindingness(text);
    expect(failures.some((message) => message.includes(SCAN_JOB))).toBe(true);
    expect(failures.some((message) => message.includes("continue-on-error"))).toBe(true);
  });

  test("removing the job from ci.yml fails topology naming it", () => {
    const directory = makeWorkflowTree((text) => text.replace(jobBlock(text, SCAN_JOB), ""));
    try {
      expect(validateTopology(directory).some((message) => message.includes(SCAN_JOB))).toBe(true);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  test("removing the baseline fetch step fails naming the missing baseline fetch", () => {
    const directory = makeWorkflowTree((text) => text.replace(BASELINE_FETCH_STEP, ""));
    try {
      expect(
        validateTopology(directory).some((message) => message.includes("missing baseline fetch")),
      ).toBe(true);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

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
  });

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
  });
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
  });

  test("fixture A non-vacuity: the same diff fails when the allowance is disabled", () => {
    const diff = unifiedDiff(BASE_REPAIR_WORKFLOW, HEAD_REPAIR_WORKFLOW);
    const violations = removedLineViolations(BASE_REPAIR_WORKFLOW, diff, {
      allowBashTestsExecutionBlockRemovals: false,
    });
    expect(violations.length).toBeGreaterThan(0);
    expect(violations.some((message) => message.includes("set -e"))).toBe(true);
  });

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
  });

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
  });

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
  });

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
  });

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
  });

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
  });

  test("fixture G: the Install jq run body is part of the footprint", () => {
    const installLine = "        run: sudo apt-get update && sudo apt-get install -y jq\n";
    const head = HEAD_REPAIR_WORKFLOW.replace(installLine, "");
    const diff = unifiedDiff(BASE_REPAIR_WORKFLOW, head);
    expect(removedLineViolations(BASE_REPAIR_WORKFLOW, diff)).toEqual([]);
    const disabled = removedLineViolations(BASE_REPAIR_WORKFLOW, diff, {
      allowBashTestsExecutionBlockRemovals: false,
    });
    expect(disabled.some((message) => message.includes("sudo apt-get"))).toBe(true);
  });

  test("live tree stays green under the allowance and exposes no bypass flag", () => {
    expect(validateTopology(ROOT)).toEqual([]);
    const source = readFileSync(join(ROOT, "scripts/checks/ci-topology.ts"), "utf8");
    expect(source).not.toContain("process.argv");
    expect(source).not.toContain("skip-diff");
  });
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
  });

  test("TS_JOBS lists eighteen jobs including ts-retired-checks", () => {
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
    ]);
    const workflow = parseYaml(readFileSync(join(ROOT, CI_PATH), "utf8")) as {
      jobs?: Record<string, unknown>;
    };
    expect(Object.keys(workflow.jobs ?? {}).sort()).toEqual([...TS_JOBS, ...BASH_JOBS].sort());
  });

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
  });

  test("ci-bindingness reports no bypass in the invariant job", () => {
    const text = readFileSync(join(ROOT, CI_PATH), "utf8");
    const job = jobBlock(text, "ts-invariants");
    for (const bypass of ["continue-on-error", "|| true", "set +e", "exit 0"]) {
      expect(job).not.toContain(bypass);
    }
    expect(validateTopology(ROOT)).toEqual([]);
  });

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
  });

  test("the exit-literal check is invoked by name (TC-EXIT-002 step 7)", () => {
    const text = readFileSync(join(ROOT, CI_PATH), "utf8");
    expect(jobBlock(text, "ts-invariants")).toContain(
      "bun run scripts/checks/exit-code-literals.ts",
    );
  });
});

describe("GH-181 secret-read invariant binding", () => {
  const SECRET_COMMAND = "bun run scripts/checks/secret-read-boundary.ts";

  const chainCommands = (manifest: { scripts: Record<string, string> }): string[] =>
    (manifest.scripts["check:boundaries"] ?? "").split("&&").map((command) => command.trim());

  test("the invariant is invoked by name from ts-invariants", () => {
    const text = readFileSync(join(ROOT, CI_PATH), "utf8");
    expect(jobBlock(text, "ts-invariants")).toContain(SECRET_COMMAND);
  });

  test("the invariant is part of the local boundary chain", () => {
    const manifest = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    expect(chainCommands(manifest)).toContain(SECRET_COMMAND);
  });

  test("removing the command from a temp workflow copy fails by name", () => {
    const text = readFileSync(join(ROOT, CI_PATH), "utf8");
    const mutated = replaceInJob(text, "ts-invariants", `${SECRET_COMMAND}\n`, "");
    expect(jobBlock(mutated, "ts-invariants")).not.toContain(SECRET_COMMAND);
    expect(
      jobBlock(mutated, "ts-invariants").includes(SECRET_COMMAND)
        ? []
        : [`ts-invariants: missing ${SECRET_COMMAND}`],
    ).toEqual([`ts-invariants: missing ${SECRET_COMMAND}`]);
  });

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
  });

  test("the invariant introduces no bypass construct and no new job", () => {
    const text = readFileSync(join(ROOT, CI_PATH), "utf8");
    expect(scanBindingness(text)).toEqual([]);
    const workflow = parseYaml(text) as { jobs?: Record<string, unknown> };
    expect(Object.keys(workflow.jobs ?? {}).sort()).toEqual([...TS_JOBS, ...BASH_JOBS].sort());
  });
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
  });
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
  });

  test("the ts-invariants job runs it as its own step and carries no bypass", () => {
    const text = readFileSync(join(ROOT, CI_PATH), "utf8");
    const job = jobBlock(text, "ts-invariants");
    expect(job).toContain(MEMBER);
    expect(job).toContain("name: Verify the committed seat-binding block");
    for (const bypass of ["continue-on-error", "|| true", "set +e", "exit 0"]) {
      expect(job).not.toContain(bypass);
    }
    expect(scanBindingness(text)).toEqual([]);
  });

  test("the delivered tree is green with the roster and configuration counts", () => {
    const report = validateSeatBinding(ROOT);
    expect(report.findings).toEqual([]);
    expect(report.roster.length).toBe(24);
    expect(report.configurations.length).toBeGreaterThanOrEqual(1);
  });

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
  });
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
    expect(TS_JOBS).toHaveLength(18);
    expect(TS_JOBS).toContain(RETIRED_CHECK_JOB);
    expect(BASH_JOBS).toHaveLength(7);
    expect(ids).toHaveLength(25);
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
  });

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
  });

  test("the pin fixture, checkNames and preflight and verify-gates job names carry the twenty-five-job set", () => {
    const pin = pinDocumentOf(ROOT);
    const ciPin = pin.workflows["ci.yml"];
    expect(ciPin).toBeDefined();
    if (ciPin === undefined) return;
    const liveJobs = workflowJobsOf(ROOT);
    expect(liveJobs).toHaveLength(25);
    expect([...ciPin.jobs].sort()).toEqual(liveJobs);
    expect(ciPin.jobs).toContain(RETIRED_CHECK_JOB);
    const pinnedCheckNames = pin.checkNames["tests/checks/ci-checks.test.ts"] ?? [];
    expect(pinnedCheckNames).toHaveLength(13);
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
    expect(expectedJobs.names).toHaveLength(25);
    expect(expectedJobs.names).toContain(RETIRED_CHECK_NAME);
    expect(expectedJobs.names).not.toContain(RETIRED_CHECK_JOB);
  });
});

type NamedMutationCheck = {
  readonly id: string;
  readonly kind: "script" | "suite";
  readonly filter?: string;
};

type RedMutationCheck = NamedMutationCheck & { readonly diagnostic: string };

const MUTATION_NESTED_GUARD = "GH467_MUTATION_BATTERY";

const nestedMutationBattery = (): boolean => process.env[MUTATION_NESTED_GUARD] === "1";

const OVERLAY_COPY_FILES = [
  "packages/adapters/src/file/capsule.ts",
  "packages/core/src/domain/capsule.ts",
] as const;

const MUTABLE_SCRIPTS = [
  "deliver-ticket.sh",
  "batch-deliver.sh",
  "pm-liveness.sh",
  "ceo-loop.sh",
] as const;

const materializeOverlay = (
  root: string,
  directory: string,
  copyFiles: ReadonlySet<string>,
  extraRealDirectories: readonly string[] = [],
): void => {
  const directories = new Set<string>(extraRealDirectories);
  for (const file of copyFiles) {
    let current = dirname(file);
    while (current !== "." && current.length > 0) {
      directories.add(current);
      current = dirname(current);
    }
  }
  const walk = (relativeDirectory: string): void => {
    const targetDirectory = join(root, relativeDirectory);
    mkdirSync(targetDirectory, { recursive: true });
    for (const entry of readdirSync(join(ROOT, relativeDirectory))) {
      const relative = `${relativeDirectory}/${entry}`;
      if (copyFiles.has(relative)) {
        cpSync(join(ROOT, relative), join(root, relative));
      } else if (directories.has(relative)) {
        walk(relative);
      } else {
        symlinkSync(join(ROOT, relative), join(root, relative));
      }
    }
  };
  walk(directory);
};

const makeRetiredBatteryTree = (mutate: (root: string) => void): string => {
  const scratch = join(ROOT, "tmp", "tmpdir");
  mkdirSync(scratch, { recursive: true });
  const root = mkdtempSync(join(scratch, "retired-battery-"));
  try {
    const handled = new Set([".github", "package.json", "packages", "scripts", "tests", "tmp"]);
    for (const entry of readdirSync(ROOT)) {
      if (handled.has(entry)) continue;
      symlinkSync(join(ROOT, entry), join(root, entry));
    }
    mkdirSync(join(root, "tmp", "tmpdir"), { recursive: true });
    cpSync(join(ROOT, ".github"), join(root, ".github"), { recursive: true });
    cpSync(join(ROOT, "package.json"), join(root, "package.json"));
    materializeOverlay(
      root,
      "scripts",
      new Set(MUTABLE_SCRIPTS.map((script) => `scripts/${script}`)),
    );
    const testsTarget = join(root, "tests");
    mkdirSync(testsTarget, { recursive: true });
    for (const entry of readdirSync(join(ROOT, "tests"))) {
      if (entry === "checks") {
        cpSync(join(ROOT, "tests", "checks"), join(testsTarget, "checks"), { recursive: true });
      } else {
        symlinkSync(join(ROOT, "tests", entry), join(testsTarget, entry));
      }
    }
    materializeOverlay(
      root,
      "packages",
      new Set(OVERLAY_COPY_FILES),
      readdirSync(join(ROOT, "packages"), { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => `packages/${entry.name}`),
    );
    mutate(root);
    return root;
  } catch (error: unknown) {
    rmSync(root, { recursive: true, force: true });
    throw error;
  }
};

const runNamedMutationCheck = (
  root: string,
  check: NamedMutationCheck,
): { readonly status: number | null; readonly output: string } => {
  const arguments_ =
    check.kind === "script"
      ? ["run", check.id]
      : ["test", check.id, ...(check.filter === undefined ? [] : ["-t", check.filter])];
  const result = spawnSync("bun", arguments_, {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, [MUTATION_NESTED_GUARD]: "1" },
  });
  const error = result.error instanceof Error ? result.error.message : "";
  return {
    status: result.status,
    output: `${result.stdout ?? ""}${result.stderr ?? ""}${error}`,
  };
};

const assertMutationRed = (root: string, check: RedMutationCheck): void => {
  const result = runNamedMutationCheck(root, check);
  expect(result.status, `${check.id} must fail with its diagnostic`).not.toBe(0);
  expect(result.output, `${check.id} diagnostic`).toContain(check.diagnostic);
};

const assertMutationGreen = (root: string, check: NamedMutationCheck): void => {
  const result = runNamedMutationCheck(root, check);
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

const exerciseFault = (
  mutate: (root: string) => void,
  red: readonly RedMutationCheck[],
  green: readonly NamedMutationCheck[],
): void => {
  const root = makeRetiredBatteryTree(mutate);
  try {
    for (const check of red) assertMutationRed(root, check);
    for (const check of green) assertMutationGreen(root, check);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
};

const UNMUTATED_NAMED_CHECKS: readonly NamedMutationCheck[] = [
  { id: RETIRED_PHASE_SCRIPT, kind: "script" },
  { id: RETIRED_CONSUMER_SCRIPT, kind: "script" },
  { id: "scripts/checks/ci-topology.ts", kind: "script" },
  { id: "tests/checks/retired-phase-callers.test.ts", kind: "suite" },
  { id: "tests/checks/retired-consumer-inventory.test.ts", kind: "suite" },
  { id: "tests/checks/ci-checks.test.ts", kind: "suite", filter: "CI job battery" },
  {
    id: "tests/structure/ci-topology-pin.test.ts",
    kind: "suite",
    filter: "the workflow file set, per-file job sets and trigger sets equal the pins",
  },
  {
    id: "tests/checks/merge-suite-discovery.test.ts",
    kind: "suite",
    filter: "the workflow file set, per-file jobs and per-file triggers equal the pin",
  },
  {
    id: "tests/checks/namespace-gate-binding.test.ts",
    kind: "suite",
    filter: "the live topology declares both arms as non-advisory jobs",
  },
  {
    id: "tests/checks/privacy-ci-wiring.test.ts",
    kind: "suite",
    filter: "the live workflow invokes the guard by name with no bypass and no new job",
  },
  {
    id: "tests/checks/license-ci-binding.test.ts",
    kind: "suite",
    filter: "TC-LICREG-021",
  },
  {
    id: "tests/checks/id-prefix-register-binding.test.ts",
    kind: "suite",
    filter: "no job, check or identifier is removed or reordered by the addition",
  },
  {
    id: "tests/checks/ci-wiring.test.ts",
    kind: "suite",
    filter: "the triggers and the twenty-five jobs keep their posture",
  },
  {
    id: "tests/gate/changeset-precheck-wiring.test.ts",
    kind: "suite",
    filter:
      "exactly one pre-check step sits immediately before the test step and the invariants survive",
  },
  {
    id: "tests/checks/milestone-workflow.test.ts",
    kind: "suite",
    filter: "the existing invariant scanners stay unchanged and green",
  },
  {
    id: "tests/checks/milestone-gate.test.ts",
    kind: "suite",
    filter:
      "the five named checks, the tripwire and memory members, the three scan members, and the three trailing scans stay ordered",
  },
  {
    id: "tests/gate/gate-wiring-invariants.test.ts",
    kind: "suite",
    filter: "the aggregate chain keeps its twenty-one declared argv vectors in order",
  },
  {
    id: "tests/checks/doc-conformance.test.ts",
    kind: "suite",
    filter: "the pin fixture matches the live workflow and the five-package minor changeset exists",
  },
];

const RETIRED_SURFACE_GREEN: readonly NamedMutationCheck[] = [
  { id: RETIRED_PHASE_SCRIPT, kind: "script" },
  { id: "tests/checks/retired-phase-callers.test.ts", kind: "suite" },
  { id: RETIRED_CONSUMER_SCRIPT, kind: "script" },
  { id: "tests/checks/retired-consumer-inventory.test.ts", kind: "suite" },
];

describe("retired-surface mutation battery", () => {
  test("the unmutated temporary copy stays green for every named check", () => {
    if (nestedMutationBattery()) return;
    const root = makeRetiredBatteryTree(() => undefined);
    try {
      for (const check of UNMUTATED_NAMED_CHECKS) assertMutationGreen(root, check);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 180_000);

  test("fault 1 re-adds a live phase caller to a production-composed test fixture", () => {
    if (nestedMutationBattery()) return;
    exerciseFault(
      mutateFault1,
      [
        {
          id: RETIRED_PHASE_SCRIPT,
          kind: "script",
          diagnostic:
            "tests/checks/live-phase-caller-fixture.ts: the production-composed test invokes the retired phase family",
        },
        {
          id: "tests/checks/retired-phase-callers.test.ts",
          kind: "suite",
          diagnostic: "live-phase-caller-fixture.ts",
        },
      ],
      [
        { id: RETIRED_CONSUMER_SCRIPT, kind: "script" },
        { id: "tests/checks/retired-consumer-inventory.test.ts", kind: "suite" },
      ],
    );
  }, 120_000);

  test("fault 2 removes the ts-retired-checks job from the temporary workflow copy", () => {
    if (nestedMutationBattery()) return;
    exerciseFault(
      mutateFault2,
      [
        {
          id: "scripts/checks/ci-topology.ts",
          kind: "script",
          diagnostic: "required TypeScript job ts-retired-checks is missing",
        },
        {
          id: "tests/checks/ci-checks.test.ts",
          kind: "suite",
          filter: "CI job battery",
          diagnostic: "ts-retired-checks",
        },
        {
          id: "tests/structure/ci-topology-pin.test.ts",
          kind: "suite",
          diagnostic: "ci.yml: job ts-retired-checks is missing",
        },
        {
          id: "tests/checks/merge-suite-discovery.test.ts",
          kind: "suite",
          diagnostic: "ts-retired-checks",
        },
        {
          id: "tests/checks/namespace-gate-binding.test.ts",
          kind: "suite",
          filter: "the live topology declares both arms as non-advisory jobs",
          diagnostic: "required TypeScript job ts-retired-checks is missing",
        },
        {
          id: "tests/checks/privacy-ci-wiring.test.ts",
          kind: "suite",
          filter: "the live workflow invokes the guard by name with no bypass and no new job",
          diagnostic: "job set changed",
        },
        {
          id: "tests/checks/license-ci-binding.test.ts",
          kind: "suite",
          filter: "TC-LICREG-021",
          diagnostic: "required TypeScript job ts-retired-checks is missing",
        },
        {
          id: "tests/checks/id-prefix-register-binding.test.ts",
          kind: "suite",
          filter: "no job, check or identifier is removed or reordered by the addition",
          diagnostic: "required TypeScript job ts-retired-checks is missing",
        },
        {
          id: "tests/checks/ci-wiring.test.ts",
          kind: "suite",
          filter: "the triggers and the twenty-five jobs keep their posture",
          diagnostic: "Expected length: 25",
        },
        {
          id: "tests/gate/changeset-precheck-wiring.test.ts",
          kind: "suite",
          filter: "the job set is unchanged and both pre-check jobs fetch the base",
          diagnostic: "ts-retired-checks",
        },
        {
          id: "tests/checks/milestone-workflow.test.ts",
          kind: "suite",
          filter: "the existing invariant scanners stay unchanged and green",
          diagnostic: "required TypeScript job ts-retired-checks is missing",
        },
        {
          id: "tests/checks/doc-conformance.test.ts",
          kind: "suite",
          filter:
            "the pin fixture matches the live workflow and the five-package minor changeset exists",
          diagnostic: "the ci.yml job set is not twenty-five jobs",
        },
      ],
      RETIRED_SURFACE_GREEN,
    );
  }, 180_000);

  test("fault 3 removes the retired-phase check from the package.json check chain", () => {
    if (nestedMutationBattery()) return;
    exerciseFault(
      mutateFault3,
      [
        {
          id: "tests/checks/ci-checks.test.ts",
          kind: "suite",
          filter:
            "the aggregate chain keeps the GH-172 checks out and ends with the exports parity gate",
          diagnostic: "retired-phase-callers.ts",
        },
        {
          id: "tests/checks/privacy-ci-wiring.test.ts",
          kind: "suite",
          filter: "the aggregate check string is byte-unchanged and does not chain the guard",
          diagnostic: "retired-phase-callers.ts",
        },
        {
          id: "tests/checks/license-ci-binding.test.ts",
          kind: "suite",
          filter: "TC-LICREG-020",
          diagnostic: "retired-phase-callers.ts",
        },
        {
          id: "tests/checks/milestone-gate.test.ts",
          kind: "suite",
          filter:
            "the five named checks, the tripwire and memory members, the three scan members, and the three trailing scans stay ordered",
          diagnostic: "Expected: true",
        },
        {
          id: "tests/gate/gate-wiring-invariants.test.ts",
          kind: "suite",
          filter: "the aggregate chain keeps its twenty-one declared argv vectors in order",
          diagnostic: "retired-phase-callers.ts",
        },
        {
          id: "tests/gate/changeset-precheck-wiring.test.ts",
          kind: "suite",
          filter:
            "exactly one pre-check step sits immediately before the test step and the invariants survive",
          diagnostic: "Expected: 21",
        },
      ],
      [{ id: "scripts/checks/ci-topology.ts", kind: "script" }, ...RETIRED_SURFACE_GREEN],
    );
  }, 180_000);

  test("fault 4 removes the documented ceo-loop.sh fallback from the temporary tree copy", () => {
    if (nestedMutationBattery()) return;
    exerciseFault(
      mutateFault4,
      [
        {
          id: RETIRED_CONSUMER_SCRIPT,
          kind: "script",
          diagnostic: "scripts/ceo-loop.sh: the documented fallback is missing",
        },
        {
          id: RETIRED_PHASE_SCRIPT,
          kind: "script",
          diagnostic: "scripts/ceo-loop.sh: the documented fallback is missing",
        },
        {
          id: "tests/checks/retired-consumer-inventory.test.ts",
          kind: "suite",
          diagnostic: "scripts/ceo-loop.sh",
        },
        {
          id: "tests/checks/retired-phase-callers.test.ts",
          kind: "suite",
          diagnostic: "scripts/ceo-loop.sh",
        },
      ],
      [{ id: "scripts/checks/ci-topology.ts", kind: "script" }],
    );
  }, 120_000);

  test("fault 5 regresses the v3 envelope writer to v2-only in the temporary copy", () => {
    if (nestedMutationBattery()) return;
    exerciseFault(
      mutateFault5,
      [
        {
          id: RETIRED_CONSUMER_SCRIPT,
          kind: "script",
          diagnostic:
            "packages/adapters/src/file/capsule.ts: the envelope writer no longer declares the v3 schema id",
        },
        {
          id: "tests/checks/retired-consumer-inventory.test.ts",
          kind: "suite",
          filter: "the real tree is clean: four fallbacks exist and both envelope consumers agree",
          diagnostic: "the envelope writer no longer declares the v3 schema id",
        },
      ],
      [
        { id: RETIRED_PHASE_SCRIPT, kind: "script" },
        { id: "tests/checks/retired-phase-callers.test.ts", kind: "suite" },
      ],
    );
  }, 120_000);
});

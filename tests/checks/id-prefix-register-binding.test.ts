/**
 * GH-441 — the binding suite (TC-IDREG-028, TC-IDREG-029, TC-IDREG-031).
 *
 * The identifier lint is a member of the aggregate quality gate and a step of
 * the `ts-invariants` CI job, and an inventory, topology or bindingness
 * regression must fail here with a diagnostic that names the construct.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  scanText as scanBindingness,
  validate as validateBindingness,
} from "../../scripts/checks/ci-bindingness";
import { BASH_JOBS, TS_JOBS, validate as validateTopology } from "../../scripts/checks/ci-topology";
import { loadRegister } from "../../scripts/checks/id-prefix/register-loader";
import { validate as validateScriptSurface } from "../../scripts/checks/script-surface";

const ROOT = process.cwd();
const CI_PATH = ".github/workflows/ci.yml";
const MEMBER = "bun run scripts/checks/id-prefix-register.ts";
const CHECK_SCRIPT = "scripts/checks/id-prefix-register.ts";
const LOADER_SCRIPT = "scripts/checks/id-prefix/register-loader.ts";

const read = (relative: string): string => readFileSync(join(ROOT, relative), "utf8");
const GH665_EVIDENCE_PATH =
  "doc/changes/2026-12/2026-12-24--GH-665--required-ci-fan-in/ci-fan-in-evidence.md";
const gh665BranchDecision = (): "a" | "b" => {
  const match = /branch decision:\s*\(([ab])\)/i.exec(read(GH665_EVIDENCE_PATH));
  const token = match?.[1]?.toLowerCase();
  if (token !== "a" && token !== "b") throw new Error("GH-665 branch decision is missing");
  return token;
};

const manifest = (): { scripts: Record<string, string> } =>
  JSON.parse(read("package.json")) as { scripts: Record<string, string> };

const chainParts = (chain: string): string[] =>
  chain
    .split("&&")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);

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

const membershipFailures = (chain: string): string[] => {
  const failures: string[] = [];
  const parts = chainParts(chain);
  const index = parts.indexOf(MEMBER);
  const namespaceTree = parts.indexOf("pnpm check:namespace-tree");
  const prompt = parts.findIndex((part) => part.includes("prompt-conformance"));
  if (index < 0) failures.push(`aggregate check: missing ${MEMBER}`);
  if (index >= 0 && namespaceTree >= 0 && index <= namespaceTree) {
    failures.push(`aggregate check: ${MEMBER} must follow pnpm check:namespace-tree`);
  }
  if (index >= 0 && prompt >= 0 && index >= prompt) {
    failures.push(`aggregate check: ${MEMBER} must precede the prompt-conformance scan`);
  }
  for (const bypass of ["|| true", "--no-verify", "continue-on-error"]) {
    if (chain.includes(bypass)) failures.push(`aggregate check contains bypass ${bypass}`);
  }
  return failures;
};

const workflowFailures = (text: string): string[] => {
  const failures: string[] = [];
  const job = jobBlock(text, "ts-invariants");
  if (!job.includes(MEMBER)) failures.push(`ts-invariants: missing ${MEMBER}`);
  for (const message of scanBindingness(text)) {
    if (message.startsWith("ts-invariants:")) failures.push(message);
  }
  return failures;
};

describe("TC-IDREG-028 the check is in the aggregate gate and the ts-invariants job", () => {
  test("both memberships, the file existence and the same CI run hold", () => {
    const chain = manifest().scripts.check ?? "";
    expect(membershipFailures(chain)).toEqual([]);
    expect(chainParts(chain)).toContain(MEMBER);
    expect(workflowFailures(read(CI_PATH))).toEqual([]);
    const invariantJob = jobBlock(read(CI_PATH), "ts-invariants");
    expect(invariantJob).toContain(MEMBER);
    expect(invariantJob).not.toContain("continue-on-error");
    expect(existsSync(join(ROOT, CHECK_SCRIPT))).toBe(true);
    expect(existsSync(join(ROOT, LOADER_SCRIPT))).toBe(true);
    expect(jobBlock(read(CI_PATH), "ts-test")).toContain("pnpm test");
    expect(chain).toContain("pnpm test");
    expect(existsSync(join(ROOT, "tests/checks/id-prefix-register-mutants.test.ts"))).toBe(true);
  });
});

describe("TC-IDREG-029 the wiring rejects removal, rename and every bypass construct", () => {
  test("each mutation fails with a specific diagnostic and the live tree carries none", () => {
    const chain = manifest().scripts.check ?? "";
    expect(membershipFailures(chain)).toEqual([]);
    expect(membershipFailures(chain.replace(` && ${MEMBER}`, ""))).toContain(
      `aggregate check: missing ${MEMBER}`,
    );
    expect(
      membershipFailures(chain.replace(MEMBER, "bun run scripts/checks/id-prefix.ts")),
    ).toContain(`aggregate check: missing ${MEMBER}`);
    for (const bypass of [" || true", " --no-verify", " # continue-on-error"]) {
      const mutated = chain.replace(` && ${MEMBER}`, ` && ${MEMBER}${bypass}`);
      expect(
        membershipFailures(mutated).some((message) => message.includes("bypass")),
        bypass,
      ).toBe(true);
    }

    const workflow = read(CI_PATH);
    expect(workflowFailures(workflow)).toEqual([]);
    expect(workflowFailures(workflow.replace(`          ${MEMBER}\n`, ""))).toContain(
      `ts-invariants: missing ${MEMBER}`,
    );
    const renamed = workflow.replace(MEMBER, "bun run scripts/checks/id-prefix.ts");
    expect(workflowFailures(renamed)).toContain(`ts-invariants: missing ${MEMBER}`);
    const advisory = workflow.replace(
      "  ts-invariants:\n",
      "  ts-invariants:\n    continue-on-error: true\n",
    );
    expect(
      workflowFailures(advisory).some((message) => message.includes("continue-on-error")),
    ).toBe(true);
    for (const construct of [" || true", "\n          exit 0"]) {
      const mutated = workflow.replace(MEMBER, `${MEMBER}${construct}`);
      expect(
        scanBindingness(mutated).some((message) => message.startsWith("ts-invariants:")),
        construct,
      ).toBe(true);
    }
    expect(validateBindingness(ROOT)).toEqual([]);
  });
});

describe("TC-IDREG-031 inventory, topology and bindingness meta-tests stay green", () => {
  test("no job, check or identifier is removed or reordered by the addition", () => {
    expect(validateTopology(ROOT)).toEqual([]);
    expect(validateBindingness(ROOT)).toEqual([]);
    expect(validateScriptSurface(ROOT)).toEqual([]);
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
    expect(BASH_JOBS).toEqual([
      "verify-claude-build",
      "doc-distribution-guard",
      "inception-doc-consistency",
      "result-tuple-guard",
      "mutation-sandbox",
      "bash-tests",
      "shellcheck",
    ]);
    const parts = chainParts(manifest().scripts.check ?? "");
    let cursor = -1;
    for (const named of ["lint", "format:check", "typecheck", "test", "check:boundaries"]) {
      const index = parts.findIndex((part, position) => position > cursor && part.includes(named));
      expect(index, named).toBeGreaterThan(cursor);
      cursor = index;
    }
    const register = loadRegister({ root: ROOT });
    expect(register.rows.map((entry) => entry.prefix).sort()).toEqual(
      [
        "AC",
        "ADR",
        "ALT",
        "API",
        "BDR",
        "C",
        "CEO",
        "DC",
        "DEC",
        "DM",
        "EVT",
        "F",
        "INS",
        "MET",
        "NG",
        "NFR",
        "ODR",
        "OQ",
        "PDR",
        "PH",
        "PROOF",
        "RFIND",
        "RSK",
        "RTC",
        "TC",
        "TDR",
        "VFACT",
      ].sort(),
    );
  });
});

/**
 * TC-SCAFFOLD-024 — CI gate bindingness: no advisory or bypass constructs in
 * any `ts-` gate job.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

const GATE_PREFIX = "ts-";
const FORBIDDEN: Array<[RegExp, string]> = [
  [/continue-on-error/, "continue-on-error"],
  [/\|\|\s*true/, "|| true"],
  [/set \+e/, "set +e"],
  [/if:\s*always\(\)/, "if: always()"],
  [/\bexit 0\b/, "exit 0 wrap"],
];

const FAN_IN_JOB = "ts-fan-in";
const FAN_IN_EVALUATOR = "Evaluate mapped execution results";

const jobBlockLines = (lines: readonly string[], jobId: string): readonly string[] => {
  const start = lines.findIndex((line) => line === `  ${jobId}:`);
  if (start < 0) return [];
  let end = lines.length;
  for (let index = start + 1; index < lines.length; index += 1) {
    if (/^ {2}[a-z0-9-]+:\s*$/.test(lines[index] as string)) {
      end = index;
      break;
    }
  }
  return lines.slice(start, end);
};

export const scanText = (text: string): string[] => {
  const failures: string[] = [];
  const lines = text.split("\n");
  let currentJob = "";
  lines.forEach((line, index) => {
    const jobMatch = /^ {2}([a-z0-9-]+):\s*$/.exec(line);
    if (jobMatch) currentJob = jobMatch[1] as string;
    if (!currentJob.startsWith(GATE_PREFIX)) return;
    for (const [pattern, label] of FORBIDDEN) {
      if (!pattern.test(line)) continue;
      // GH-665: the only admitted if: always() is the ts-fan-in job-level
      // completion condition paired with its needs evaluator below.
      if (label === "if: always()" && currentJob === FAN_IN_JOB) {
        const jobLevel = /^ {4}if:\s*always\(\)\s*$/.test(line) && lines[index + 1] !== undefined;
        if (jobLevel) continue;
      }
      failures.push(`${currentJob}:${index + 1}: forbidden bypass construct ${label}`);
    }
  });
  const fanInBlock = jobBlockLines(lines, FAN_IN_JOB);
  const hasAlways = fanInBlock.some((line) => /^ {4}if:\s*always\(\)\s*$/.test(line));
  if (hasAlways) {
    const hasEvaluator = fanInBlock.some((line) => line.trim() === `- name: ${FAN_IN_EVALUATOR}`);
    const hasNeedsEvaluator =
      fanInBlock.some((line) => line.includes("NEEDS_JSON:")) &&
      text.includes("toJSON(needs)") &&
      fanInBlock.some((line) => line.includes("EXPECTED_MEMBERS:"));
    if (!hasEvaluator || !hasNeedsEvaluator) {
      failures.push(
        `${FAN_IN_JOB}: if: always() completion condition requires the declared needs evaluator`,
      );
    }
  }
  return failures;
};

export const validate = (root: string): string[] =>
  scanText(readFileSync(join(root, ".github/workflows/ci.yml"), "utf8"));

if (import.meta.main) {
  const failures = validate(process.cwd());
  if (failures.length > 0) {
    for (const message of failures) console.error(`FAIL ci-bindingness: ${message}`);
    process.exit(1);
  }
  console.log("OK ci-bindingness: no advisory or bypass constructs in ts- gate jobs");
}

/**
 * GH-426 TC-RSTART-002 step 5 (PR-4) — the source-level no-wall-clock pin.
 *
 * The observation path and the two scripted stamp files hold none of the clock
 * primitives TODAY (measured), so the scan is exact over whole files and not a
 * region. `packages/cli/src/edge.ts` and `production.ts` are outside the scan by
 * name and by evidence: they hold the delivered clock facts and the one delay
 * timer, and no observation logic.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();

const SCANNED = [
  "packages/core/src/domain/dispatch-resume-observation.ts",
  "packages/core/src/app/dispatch.ts",
  "packages/core/src/app/dispatch-last-message.ts",
  "packages/core/src/app/dispatch-lane-view.ts",
  "packages/core/src/app/dispatch-ledger.ts",
  "packages/core/src/config/catalog.ts",
  "packages/core/src/config/defaults.ts",
  "tests/fixtures/dispatch/operator/streams.ts",
  "tests/fixtures/dispatch/parity/process-runner.ts",
] as const;

const PRIMITIVES = [
  "Date.now",
  "new Date(",
  "performance.now",
  "setTimeout",
  "setInterval",
  "queueMicrotask",
] as const;

describe("TC-RSTART-002 the observation path consults no clock primitive", () => {
  test.each(SCANNED)("%s holds none of the declared primitives", (file) => {
    const source = readFileSync(join(ROOT, file), "utf8");
    for (const primitive of PRIMITIVES) {
      expect(source.includes(primitive), `${file} contains ${primitive}`).toBe(false);
    }
  });

  test("the scan is non-vacuous: a planted primitive is detected", () => {
    const planted = `const now = ${"Date.now"}();`;
    expect(PRIMITIVES.some((primitive) => planted.includes(primitive))).toBe(true);
  });

  test("the pure rules derive their instants from injected data only", () => {
    const source = readFileSync(
      join(ROOT, "packages/core/src/domain/dispatch-resume-observation.ts"),
      "utf8",
    );
    // The module's only time operation is a parse of an injected instant.
    expect(source).toContain("Date.parse");
    expect(source).not.toContain("Date.now");
  });
});

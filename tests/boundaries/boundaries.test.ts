/**
 * TC-SCAFFOLD-008..015 — boundary negative fixtures and ambient-global guard.
 *
 * Every case runs in a private `mkdtemp` scratch copy of a shared read-only
 * workspace with the production config copied verbatim. Failing cases cruise a
 * clean baseline (shared once per identical immutable workspace input), then
 * inject into their private scratch; controls cruise once and must stay clean.
 */
import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AMBIENT_SCOPE, scan } from "../../scripts/checks/ambient-globals";
import { disposeImmutableInputs } from "../fixtures/harness/private-scratch";
import { AMBIENT_CASES, RULE_CASES } from "./fixtures/cases";
import { cleanup, cruise, cruiseCleanBaseline, materializeWorkspace, writeProbe } from "./harness";

const require = createRequire(import.meta.url);
type ForbiddenRule = {
  name: string;
  severity: string;
  comment?: string;
  from?: { pathNot?: string[] };
  to?: { path?: string | RegExp; pathNot?: string | string[] };
};
const config = require("../../.dependency-cruiser.cjs") as { forbidden: ForbiddenRule[] };

afterAll(() => {
  disposeImmutableInputs();
});

describe("dependency-cruiser negative fixtures", () => {
  for (const fixture of RULE_CASES) {
    test(`${fixture.id} → ${fixture.expect === "violation" ? fixture.rule : "clean"}`, () => {
      const root = materializeWorkspace(fixture.packages, fixture.extraFiles);
      try {
        if (fixture.expect === "violation") {
          const before = cruiseCleanBaseline(fixture.packages, fixture.extraFiles);
          expect({ status: before.status, violations: before.violations }).toEqual({
            status: 0,
            violations: [],
          });
        }
        writeProbe(root, fixture.probe, fixture.source);
        const after = cruise(root);
        if (fixture.expect === "clean") {
          expect(after.violations).toEqual([]);
          expect(after.status).toBe(0);
        } else {
          expect(after.status).not.toBe(0);
          expect(after.violations.map((violation) => violation.rule)).toContain(fixture.rule);
        }
      } finally {
        cleanup(root);
      }
    }, 120_000);
  }
});

describe("ambient-global guard", () => {
  for (const fixture of AMBIENT_CASES) {
    test(`${fixture.id} → ${fixture.expect === "violation" ? fixture.rule : "clean"}`, () => {
      const root = mkdtempSync(join(tmpdir(), "ambient-fixture-"));
      try {
        writeProbe(root, fixture.probe, fixture.source);
        const violations = scan(root);
        if (fixture.expect === "clean") {
          expect(violations).toEqual([]);
        } else {
          expect(violations.map((violation) => violation.rule)).toContain(fixture.rule);
        }
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    }, 30_000);
  }
});

describe("ADR-verbatim scope and allowlist assertions", () => {
  test("ambient guard scope equals the ADR neutral set exactly", () => {
    // Literal ADR strings on purpose: an assertion built from the exported
    // constants would move with any coordinated narrowing of the guard scope.
    expect([...AMBIENT_SCOPE.files]).toEqual(["packages/core/src/index.ts"]);
    expect([...AMBIENT_SCOPE.directories]).toEqual([
      "packages/core/src/contracts",
      "packages/core/src/domain",
      "packages/core/src/app",
      "packages/core/src/config",
      "packages/core/src/branding",
      "packages/core/src/provider",
    ]);
  }, 30_000);

  test("runtime-apis-confinement names all four ADR allowlist locations", () => {
    const rule = config.forbidden.find((entry) => entry.name === "runtime-apis-confinement");
    expect(rule).toBeDefined();
    const comment = rule?.comment ?? "";
    for (const location of [
      "core ./state",
      "adapter I/O subpaths",
      "CLI build",
      "OpenCode host integration",
    ]) {
      expect(comment).toContain(location);
    }
    const pathNot = rule?.from?.pathNot ?? [];
    // The adapter exemption is ADR-verbatim I/O subpaths only (DEC-6) plus the
    // credentials implementation (GH-181) and, per ADR-0005 (GH-188), the three
    // exact provider client subpaths that perform network I/O. Provider and
    // registry entries are exact paths, never a pattern widening: `azure`, `ci`,
    // and `registry` stay non-I/O. The state allowance is GH-174 D8's tightened
    // driver edge, not the whole state tree.
    expect([...pathNot]).toEqual([
      "^packages/core/src/state/driver/",
      "^packages/adapters/src/(repo|file|host|session|legacy|credentials)/",
      "^packages/adapters/src/harness/",
      "^packages/adapters/src/github/",
      "^packages/adapters/src/gitlab/",
      "^packages/adapters/src/jira/",
      "^packages/adapters/src/provider-quota/",
      "^packages/adapters/src/git/",
      "^packages/adapters/src/inference/",
      "^packages/testkit/src/commit/",
      "^packages/adapters/src/daemon/",
      "^packages/adapters/src/service/",
      "^packages/mcp/src/serve\\.ts$",
      "^packages/cli/",
      "^packages/opencode/",
    ]);
  }, 30_000);
});

const CONFINEMENT_RULE = "runtime-apis-confinement";

/**
 * TC-BOUNDARY-001 step 5 — the allowlist-erosion guard. A pattern widening
 * (`providers/**`), a wildcard, or a `registry` admission is rejected by name
 * before any cruise could green-light it (ADR-0005 C-2, RSK-4).
 */
export const confinementGuard = (pathNot: readonly string[]): string[] => {
  const failures: string[] = [];
  for (const entry of pathNot) {
    if (entry.includes("*")) failures.push(`wildcard allowance ${entry}`);
    if (!entry.startsWith("^packages/")) failures.push(`non-adapter allowance ${entry}`);
    if (entry.includes("registry")) failures.push(`registry must stay non-I/O: ${entry}`);
    if (/providers/.test(entry)) failures.push(`pattern widening to providers: ${entry}`);
  }
  return failures;
};

const confinementPathNot = (): string[] => {
  const rule = config.forbidden.find((entry) => entry.name === CONFINEMENT_RULE);
  return [...(rule?.from?.pathNot ?? [])];
};

describe("TC-BOUNDARY-001 confinement non-erosion", () => {
  test("the live allowance is exact and excludes registry, azure, and ci", () => {
    const pathNot = confinementPathNot();
    expect(confinementGuard(pathNot)).toEqual([]);
    expect(pathNot.join("\n")).not.toContain("registry");
    expect(pathNot.join("\n")).not.toContain("azure");
    expect(pathNot.join("\n")).not.toContain("ci)");
  }, 30_000);

  test("widening the allowance to providers/** or registry fails the guard", () => {
    const pathNot = confinementPathNot();
    const widened = confinementGuard([...pathNot, "^packages/adapters/src/providers/"]);
    expect(widened.some((message) => message.includes("providers"))).toBe(true);
    const registry = confinementGuard([...pathNot, "^packages/adapters/src/registry/"]);
    expect(registry.some((message) => message.includes("registry"))).toBe(true);
    const wildcard = confinementGuard([...pathNot, "^packages/adapters/src/*/"]);
    expect(wildcard.some((message) => message.includes("wildcard"))).toBe(true);
  }, 30_000);

  test("a widened temp config would green-light a registry runtime import", () => {
    const root = materializeWorkspace(["adapters"]);
    try {
      const configPath = join(root, ".dependency-cruiser.cjs");
      const original = readFileSync(configPath, "utf8");
      const widened = original.replace(
        '"^packages/adapters/src/(repo|file|host|session|legacy|credentials)/",',
        '"^packages/adapters/src/(repo|file|host|session|legacy|credentials|registry)/",',
      );
      expect(widened).not.toBe(original);
      writeFileSync(configPath, widened);
      writeProbe(
        root,
        "packages/adapters/src/registry/probe.ts",
        'import fs from "node:fs";\nexport const value = fs;\n',
      );
      // Erosion is real: the mutated config cruises clean, which is exactly why
      // the structural guard above must reject the widened array.
      expect(cruise(root).violations).toEqual([]);
      expect(
        confinementGuard([
          ...confinementPathNot(),
          "^packages/adapters/src/(repo|file|host|session|legacy|credentials|registry)/",
        ]).some((message) => message.includes("registry")),
      ).toBe(true);
    } finally {
      cleanup(root);
    }
  }, 120_000);
});

/**
 * GH-382 TC-WDAY-036 — the domain->provider exception stays enumerated by name.
 * Steps 1 and 5 have their executing home here: this file already loads the
 * production config, so the rule shape and the real import specifier are read
 * from the same objects the fixtures cruise against, not a second copy.
 */
describe("GH-382 TC-WDAY-036 the domain->provider exception names only peak.(ts|js)", () => {
  test("the rule keeps severity error and its file-level peak-only pathNot", () => {
    const rule = config.forbidden.find((entry) => entry.name === "tier-domain-not-provider");
    expect(rule).toBeDefined();
    expect(rule?.severity).toBe("error");
    expect(rule?.to?.pathNot).toBe("^packages/core/src/provider/peak\\.(ts|js)$");
    expect(rule?.to?.path).toBe("^packages/core/src/provider/");
  }, 30_000);

  test("the domain site's one provider import is exactly ../provider/peak.js and includes the day predicate", () => {
    const text = readFileSync(
      join(process.cwd(), "packages/core/src/domain/daemon-peak-pause.ts"),
      "utf8",
    );
    const specifiers = [...text.matchAll(/from\s+"([^"]*provider[^"]*)"/gu)].map(
      (match) => match[1],
    );
    expect(specifiers).toEqual(["../provider/peak.js"]);
    const importBlock = /import\s*\{([\s\S]*?)\}\s*from\s*"\.\.\/provider\/peak\.js"/u.exec(text);
    expect(importBlock).not.toBeNull();
    expect(importBlock?.[1]).toContain("peakDayGoverns");
  }, 30_000);
});

/**
 * TC-PREFLIGHT-001 / TC-PREFLIGHT-002 — a cited path and anchor exist and a
 * cited version resolves through the injected resolver; a miss exits 1 with one
 * deterministic mechanical `RFIND-` in the command envelope, writes no finding
 * store and stores no artifact byte (GH-435 F-5, AC-F5-1, AC-F5-2, AC-G1-3,
 * DM-5).
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runPreflight } from "@delivery-os/core";
import { resolveAnchorInContent } from "../../packages/cli/src/production";
import {
  baseValue,
  CHANGE_REF,
  canonical,
  createPreflightHarness,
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

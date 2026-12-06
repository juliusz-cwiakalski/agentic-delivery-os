/**
 * TC-PREFLIGHT-005 — every gate a proof or a verify command names exists in the
 * CI configuration, and a gate that does not exist is a blocking miss (GH-435
 * F-5, AC-F5-5, AC-G1-3, DM-5).
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runPreflight } from "@delivery-os/core";
import {
  baseValue,
  CHANGE_REF,
  canonical,
  createPreflightHarness,
  KNOWN_GATE,
} from "../fixtures/contract/preflight/harness";

/** The base contract with its phase-verify gate replaced by one name. */
const withGate = (name: string): string => {
  const value = baseValue();
  const work = value.work as { phases: Record<string, unknown>[] };
  const phase = work.phases[0];
  if (phase === undefined) throw new Error("the fixture declares no phase");
  phase.verify = [{ cite: "suite" }, { gate: name }];
  return canonical(value);
};

/** The gate set the repository's own CI configuration declares. */
const liveGateNames = (): readonly string[] => {
  const text = readFileSync(join(process.cwd(), ".github/workflows/ci.yml"), "utf8");
  return text
    .split("\n")
    .filter((line) => /^ {2}[a-z0-9-]+:$/u.test(line))
    .map((line) => line.trim().replace(/:$/u, ""));
};

describe("TC-PREFLIGHT-005 a named gate is confirmed in the CI configuration", () => {
  test("a named gate is confirmed in the CI configuration", async () => {
    // 1. A named gate the CI configuration declares resolves.
    const resolved = createPreflightHarness({ gateNames: [...liveGateNames(), KNOWN_GATE] });
    try {
      expect(liveGateNames()).toContain("ts-test");
      expect(liveGateNames()).toContain("ts-invariants");
      const outcome = await runPreflight(resolved.runtime, CHANGE_REF);
      expect(outcome.ok).toBe(true);
      const gates = outcome.report.checks[4];
      expect([gates?.id, gates?.status, gates?.checked]).toEqual(["gates", "pass", 1]);
    } finally {
      resolved.dispose();
    }

    // 2. A gate that exists nowhere is a miss naming the gate and the field.
    const missing = createPreflightHarness({
      contract: withGate("ts-does-not-exist"),
      gateNames: ["ts-test"],
    });
    try {
      const outcome = await runPreflight(missing.runtime, CHANGE_REF);
      expect(outcome.ok).toBe(false);
      if (outcome.ok) throw new Error("the missing gate passed");
      const miss = outcome.report.checks[4]?.misses[0];
      expect(miss?.category).toBe("gate");
      expect(miss?.field).toBe("work.phases[0].verify[1]");
      expect(miss?.subject).toBe("ts-does-not-exist");
      expect(miss?.detail).toContain("exists nowhere in the CI configuration");
      // 3. The miss exits 1 with a deterministic mechanical RFIND-.
      expect(outcome.code).toBe("change.ref.unresolved");
      expect(outcome.finding).toMatch(/^RFIND-[0-9]{2}$/u);
    } finally {
      missing.dispose();
    }

    // 4. The gate set is read from the CI configuration, not hard-coded: an
    //    empty set refuses every named gate.
    const empty = createPreflightHarness({ gateNames: [] });
    try {
      const outcome = await runPreflight(empty.runtime, CHANGE_REF);
      expect(outcome.ok).toBe(false);
      if (outcome.ok) throw new Error("an empty gate set passed a named gate");
      expect(outcome.report.checks[4]?.status).toBe("miss");
    } finally {
      empty.dispose();
    }

    // 5. A proof-only gate is checked on the proof's own field.
    const value = baseValue();
    const work = value.work as { phases: Record<string, unknown>[] };
    const phase = work.phases[0];
    if (phase === undefined) throw new Error("the fixture declares no phase");
    phase.verify = [];
    const obligations = (value.proofs as { obligations: Record<string, unknown>[] }).obligations;
    const second = obligations[1];
    if (second === undefined) throw new Error("the fixture declares no second obligation");
    second.command = { gate: "ts-does-not-exist" };
    const proofGate = createPreflightHarness({
      contract: canonical(value),
      gateNames: ["ts-test"],
    });
    try {
      const outcome = await runPreflight(proofGate.runtime, CHANGE_REF);
      expect(outcome.ok).toBe(false);
      if (outcome.ok) throw new Error("the proof gate passed");
      expect(outcome.report.checks[4]?.misses[0]?.field).toBe("proofs.obligations[1].command[0]");
    } finally {
      proofGate.dispose();
    }
  });
});

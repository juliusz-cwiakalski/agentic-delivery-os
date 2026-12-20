/**
 * TC-PREFLIGHT-007 — a pass writes no artifact byte while the gate runtime
 * appends exactly one non-gating `gate.outcome`, a capsule refusal is disclosed
 * beside the unchanged verdict, every miss exits 1 with an envelope `RFIND-`,
 * and no model, provider or network call is reached (GH-435 F-5, AC-F5-7,
 * EVT-GATE-OUTCOME, NFR-4, NFR-5).
 */
import { describe, expect, test } from "bun:test";
import {
  compactContract,
  emitContractDocument,
  type ImpactFacts,
  PREFLIGHT_CHECK_IDS,
  PREFLIGHT_GATE_SET,
  parseContractValue,
  payloadFieldViolations,
  runPreflight,
} from "@delivery-os/core";
import { CAPSULE_EVENT_KINDS, CAPSULE_PAYLOAD_FIELDS } from "@delivery-os/core/contracts";
import {
  baseValue,
  CHANGE_REF,
  canonical,
  createPreflightHarness,
} from "../fixtures/contract/preflight/harness";

/** The artifacts a run could write; the capsule event log is not one. */
const artifacts = (harness: ReturnType<typeof createPreflightHarness>): readonly string[] =>
  harness.folderFiles().filter((name) => name !== "events.jsonl");

describe("TC-PREFLIGHT-007 a pass writes no artifact byte, the gate runtime appends one non-gating gate.outcome, and every miss exits 1", () => {
  test("a pass writes no artifact byte, the gate runtime appends one non-gating gate.outcome, and every miss exits 1", async () => {
    // 1. Snapshot the artifacts and the capsule tail.
    const harness = createPreflightHarness();
    try {
      const beforeArtifacts = artifacts(harness);
      const beforeBytes = harness.contractBytes();
      const beforeEvents = harness.events().length;

      // 2. A clean run exits 0 and changes no artifact byte.
      const outcome = await harness.run([CHANGE_REF]);
      expect(outcome.exitCode).toBe(0);
      expect(artifacts(harness)).toEqual(beforeArtifacts);
      expect(harness.contractBytes()).toBe(beforeBytes);

      // 3. Exactly one gate.outcome under the delivered verify writer and payload.
      const gateEvents = harness
        .events()
        .filter((event) => event.kind === "gate.outcome")
        .slice(beforeEvents);
      expect(gateEvents).toHaveLength(1);
      const event = gateEvents[0];
      expect(event?.writer).toBe("verify");
      expect(Object.keys(event?.payload ?? {}).sort()).toEqual(["gateSet", "gates", "headSha"]);
      expect(payloadFieldViolations("gate.outcome", event?.payload ?? {})).toEqual([]);
      expect([...CAPSULE_PAYLOAD_FIELDS["gate.outcome"].required].sort()).toEqual([
        "gateSet",
        "gates",
        "headSha",
      ]);
      expect(CAPSULE_PAYLOAD_FIELDS["gate.outcome"].optional).toEqual([
        "tier",
        "productTreeHash",
        "baseTreeHash",
        "toolchainHash",
        "reusedFromSha",
        "elapsedMs",
        "steps",
        "waitSeconds",
      ]);
      const payload = event?.payload ?? {};
      expect(payload.gateSet).toBe(PREFLIGHT_GATE_SET);
      expect(payload.headSha).toBe("sha-preflight-1");
      const gates = payload.gates;
      expect(gates.map((entry) => entry.gateId)).toEqual([
        "citations",
        "versions",
        "commands",
        "literals",
        "gates",
        "obligations",
        "impact",
        "typed-block",
      ]);
      // The append is non-gating and still uses the delivered gate.outcome kind;
      // GH-438 adds gate.run beside it under envelope v4.
      expect(CAPSULE_EVENT_KINDS).toContain("gate.outcome");
      expect(CAPSULE_EVENT_KINDS).toContain("gate.run");
      const data = outcome.envelope?.data as Record<string, unknown>;
      expect(data.verdict).toBe("pass");
      expect((data.gateOutcome as Record<string, unknown>).appended).toBe(true);

      // 4. A capsule refusal is disclosed beside the unchanged verdict.
      const refusing = createPreflightHarness({ refuseCapsule: true });
      try {
        const refused = await refusing.run([CHANGE_REF]);
        expect(refused.exitCode).toBe(0);
        const refusedData = refused.envelope?.data as Record<string, unknown>;
        expect(refusedData.verdict).toBe("pass");
        expect(refusedData.gateOutcome).toMatchObject({
          appended: false,
          code: "capsule.event-cap",
        });
        expect(artifacts(refusing)).toEqual(["chg-GH-902-contract.yaml"]);
      } finally {
        refusing.dispose();
      }

      // 5. A miss exits 1 with the mechanical identifier and no finding store.
      const failing = createPreflightHarness({ pathExists: () => false });
      try {
        const missed = await failing.run([CHANGE_REF]);
        expect(missed.exitCode).toBe(1);
        const error = missed.envelope?.error as Record<string, unknown>;
        expect(String(error.summary)).toMatch(/finding RFIND-[0-9]{2}$/u);
        // F-25: the field, the finding, the report and the gate append are
        // carried through the envelope's `detail`, not lost in the prose.
        const detail = missed.envelope?.detail as Record<string, unknown>;
        expect(detail.field).toBeDefined();
        expect(String(detail.finding)).toMatch(/^RFIND-[0-9]{2}$/u);
        expect(detail.report).toBeDefined();
        expect((detail.gateOutcome as { readonly appended?: boolean }).appended).toBe(true);
        expect(artifacts(failing)).toEqual(["chg-GH-902-contract.yaml"]);
        // The miss still records its one non-gating gate.outcome.
        expect(failing.events().filter((event) => event.kind === "gate.outcome")).toHaveLength(1);
      } finally {
        failing.dispose();
      }

      // 6. No model, provider or network port is reached: the runtime is the
      //    only source of every fact, and it reached no gateway.
      const report = await runPreflight(harness.runtime, CHANGE_REF);
      expect(report.ok).toBe(true);
      expect(harness.runs.every((run) => run.argv[0] === "bun")).toBe(true);
      // No artifact byte is written by the domain run either.
      expect(harness.contractBytes()).toBe(canonical(baseValue()));
    } finally {
      harness.dispose();
    }
  });
});

describe("TC-PREFLIGHT-007 an unreadable milestone source is disclosed and applies no rule (N-14)", () => {
  test("the preflight passes a milestone-carrying contract offline and discloses that the rule was not applied", async () => {
    const value = baseValue();
    value.milestone = "M4: test milestone";
    const parsed = parseContractValue(value);
    if (!parsed.ok) throw new Error("the milestone fixture does not parse");
    const compacted = compactContract(parsed.document, {
      gateNames: ["pnpm check", "git diff --check"],
    });
    if (!compacted.ok) throw new Error("the milestone fixture does not compact");
    const harness = createPreflightHarness({
      contract: emitContractDocument(compacted.document),
    });
    try {
      // The production provider resolves the milestone and answers `undefined`
      // when the source cannot be read (no tracker, no pm-notes milestone).
      const runtime = { ...harness.runtime, milestone: async () => undefined };
      const outcome = await runPreflight(runtime, CHANGE_REF);
      expect(outcome.ok).toBe(true);
      if (!outcome.ok) return;
      expect(outcome.report.disclosures).toEqual([
        "the milestone source is unreadable; the milestone rule was not applied",
      ]);
      expect(outcome.report.counts.misses).toBe(0);
    } finally {
      harness.dispose();
    }
  });

  test("a none header passes when the source is unreadable and when it was read as no milestone (S-2)", async () => {
    // The base contract carries `milestone: none`; the exemption's literal is
    // never read as a milestone title, and no rule runs on an unread fact.
    const unreadHarness = createPreflightHarness();
    try {
      const unread = await runPreflight(
        { ...unreadHarness.runtime, milestone: async () => undefined },
        CHANGE_REF,
      );
      expect(unread.ok).toBe(true);
      if (!unread.ok) return;
      expect(unread.report.counts.misses).toBe(0);
      expect(unread.report.disclosures).toEqual([
        "the milestone source is unreadable; the milestone rule was not applied",
      ]);
    } finally {
      unreadHarness.dispose();
    }

    const readNoneHarness = createPreflightHarness();
    try {
      const readNone = await runPreflight(
        { ...readNoneHarness.runtime, milestone: { required: false } },
        CHANGE_REF,
      );
      expect(readNone.ok).toBe(true);
      if (!readNone.ok) return;
      expect(readNone.report.counts.misses).toBe(0);
      expect(readNone.report.disclosures).toBeUndefined();
    } finally {
      readNoneHarness.dispose();
    }
  });
});

const IMPACT_SOURCE = "packages/core/src/domain/impact-scan.ts";
const IMPACT_PIN = "tests/behaviour/preflight-pass.test.ts";
const IMPACT_IDENTIFIER = "impactPreflightSymbol";

const preflightImpactFacts = (): ImpactFacts => ({
  sourceText: (path) =>
    path === IMPACT_SOURCE ? `export const ${IMPACT_IDENTIFIER} = 1;\n` : undefined,
  referencesOf: (identifiers) =>
    identifiers.includes(IMPACT_IDENTIFIER)
      ? [{ path: IMPACT_PIN, identifier: IMPACT_IDENTIFIER }]
      : [],
});

const impactValue = (
  mutate: (value: Record<string, unknown>) => void = () => undefined,
): Record<string, unknown> => {
  const value = baseValue();
  const work = value.work as { phases: Record<string, unknown>[] };
  const phase = work.phases[0];
  if (phase === undefined) throw new Error("the preflight fixture declares no phase");
  phase.paths = [IMPACT_SOURCE];
  mutate(value);
  return value;
};

describe("TC-04 GH-544 preflight runs impact as the eighth check and reports undeclared pins", () => {
  test("an undeclared pin is an impact miss before typed-block and exits 1 with the pinning path", async () => {
    const target = createPreflightHarness({
      contract: canonical(impactValue()),
      impact: preflightImpactFacts(),
    });
    try {
      const bytesBefore = target.contractBytes();
      const outcome = await runPreflight(target.runtime, CHANGE_REF);
      expect(outcome.ok).toBe(false);
      if (outcome.ok) throw new Error("the undeclared preflight impact pin passed");
      expect(outcome.code).toBe("change.impact.undeclared");
      expect(outcome.field).toBe(IMPACT_PIN);
      expect(outcome.detail).toContain(IMPACT_SOURCE);
      expect(outcome.detail).toContain(IMPACT_IDENTIFIER);
      expect(outcome.finding).toMatch(/^RFIND-[0-9]{2}$/u);
      const report = outcome.report;
      expect(report.checks.map((check) => check.id)).toEqual([...PREFLIGHT_CHECK_IDS]);
      expect(report.checks[6]).toMatchObject({ id: "impact", status: "miss", checked: 1 });
      const miss = report.checks[6]?.misses[0];
      expect(miss).toMatchObject({
        category: "impact",
        check: "impact",
        code: "change.impact.undeclared",
        field: IMPACT_PIN,
        subject: IMPACT_PIN,
      });
      expect(miss?.detail).toContain(IMPACT_SOURCE);
      expect(miss?.detail).toContain(IMPACT_IDENTIFIER);
      expect(report.checks[7]?.id).toBe("typed-block");
      expect(report.counts.byCategory).toMatchObject({ impact: 1 });

      const beforeArtifacts = artifacts(target);
      const run = await target.run([CHANGE_REF]);
      expect(run.exitCode).toBe(1);
      expect((run.envelope?.error as { readonly code?: unknown } | undefined)?.code).toBe(
        "change.impact.undeclared",
      );
      expect(artifacts(target)).toEqual(beforeArtifacts);
      expect(target.contractBytes()).toBe(bytesBefore);
      const gates = target
        .events()
        .filter((event) => event.kind === "gate.outcome")
        .flatMap(
          (event) => (event.payload.gates as readonly { gateId: string; verdict: string }[]) ?? [],
        );
      expect(gates.find((gate) => gate.gateId === "impact")?.verdict).toBe("miss");
    } finally {
      target.dispose();
    }
  });

  test("declaring or answering the pin clears the impact check and records its pass verdict", async () => {
    const variants: readonly [string, (value: Record<string, unknown>) => void, number][] = [
      [
        "work path",
        (value) => {
          const work = value.work as { phases: Record<string, unknown>[] };
          work.phases[0] = { ...work.phases[0], paths: [IMPACT_SOURCE, IMPACT_PIN] };
        },
        2,
      ],
      [
        "proofs.tests",
        (value) => {
          const proofs = value.proofs as { tests: Record<string, unknown>[] };
          proofs.tests[0] = { ...proofs.tests[0], path: IMPACT_PIN };
        },
        1,
      ],
      [
        "goal.docs",
        (value) => {
          (value.goal as Record<string, unknown>).docs = [IMPACT_PIN];
        },
        1,
      ],
      [
        "impactAnswers",
        (value) => {
          (value.work as Record<string, unknown>).impactAnswers = [
            { path: IMPACT_PIN, reason: "the pinning test only asserts the existing symbol" },
          ];
        },
        1,
      ],
    ];
    for (const [name, mutate, checked] of variants) {
      const target = createPreflightHarness({
        contract: canonical(impactValue(mutate)),
        impact: preflightImpactFacts(),
      });
      try {
        const outcome = await runPreflight(target.runtime, CHANGE_REF);
        expect(outcome.ok, name).toBe(true);
        if (!outcome.ok) continue;
        expect(
          outcome.report.checks.map((check) => check.id),
          name,
        ).toEqual([...PREFLIGHT_CHECK_IDS]);
        expect(outcome.report.checks[6], name).toMatchObject({
          id: "impact",
          status: "pass",
          checked,
        });
        expect(outcome.report.checks[7]?.id, name).toBe("typed-block");
      } finally {
        target.dispose();
      }
    }

    const passing = createPreflightHarness({
      contract: canonical(
        impactValue((value) => {
          (value.work as Record<string, unknown>).impactAnswers = [
            { path: IMPACT_PIN, reason: "the pinning test only asserts the existing symbol" },
          ];
        }),
      ),
      impact: preflightImpactFacts(),
    });
    try {
      const beforeArtifacts = artifacts(passing);
      const bytesBefore = passing.contractBytes();
      const run = await passing.run([CHANGE_REF]);
      expect(run.exitCode).toBe(0);
      expect(artifacts(passing)).toEqual(beforeArtifacts);
      expect(passing.contractBytes()).toBe(bytesBefore);
      const gateEvents = passing.events().filter((event) => event.kind === "gate.outcome");
      expect(gateEvents).toHaveLength(1);
      const gates =
        (gateEvents[0]?.payload.gates as readonly { gateId: string; verdict: string }[]) ?? [];
      expect(gates.find((gate) => gate.gateId === "impact")?.verdict).toBe("pass");
    } finally {
      passing.dispose();
    }
  });
});

describe("TC-04 GH-544 preflight impact check discloses corpus truncation and oversized skips", () => {
  const noPinsFacts = (): ImpactFacts => ({
    sourceText: (path) =>
      path === IMPACT_SOURCE ? `export const ${IMPACT_IDENTIFIER} = 1;\n` : undefined,
    referencesOf: () => [],
  });

  test("truncation and skipped oversized files appear in the impact check detail", async () => {
    const variants: readonly [
      string,
      {
        readonly scannedFiles: number;
        readonly truncated: boolean;
        readonly skippedOversize: readonly string[];
      },
      readonly string[],
    ][] = [
      [
        "truncated",
        { scannedFiles: 5000, truncated: true, skippedOversize: [] },
        ["truncated", "5000"],
      ],
      [
        "oversized",
        { scannedFiles: 2, truncated: false, skippedOversize: ["tests/big.json", "doc/big.md"] },
        ["tests/big.json", "doc/big.md"],
      ],
      [
        "both",
        { scannedFiles: 5000, truncated: true, skippedOversize: ["tests/big.json"] },
        ["truncated", "tests/big.json"],
      ],
    ];
    for (const [name, diagnostics, phrases] of variants) {
      const target = createPreflightHarness({
        contract: canonical(impactValue()),
        impact: noPinsFacts(),
        diagnostics,
      });
      try {
        const outcome = await runPreflight(target.runtime, CHANGE_REF);
        expect(outcome.ok, name).toBe(true);
        if (!outcome.ok) continue;
        const impactCheck = outcome.report.checks[6];
        expect(impactCheck, name).toMatchObject({ id: "impact", status: "pass" });
        for (const phrase of phrases) expect(String(impactCheck?.detail), name).toContain(phrase);
        expect(outcome.report.checks[7]?.id, name).toBe("typed-block");
      } finally {
        target.dispose();
      }
    }
  });

  test("diagnostics are lazy and skipped when no source path is scanned", async () => {
    let calls = 0;
    const facts: ImpactFacts = {
      sourceText: () => undefined,
      referencesOf: () => [],
      diagnostics: () => {
        calls += 1;
        return { scannedFiles: 2, truncated: true, skippedOversize: ["tests/big.json"] };
      },
    };
    const target = createPreflightHarness({
      contract: canonical(baseValue()),
      impact: facts,
    });
    try {
      const outcome = await runPreflight(target.runtime, CHANGE_REF);
      expect(outcome.ok).toBe(true);
      if (!outcome.ok) return;
      expect(calls).toBe(0);
      const impactCheck = outcome.report.checks[6];
      expect(impactCheck).toMatchObject({ id: "impact", status: "pass" });
      expect(impactCheck?.detail).toBeUndefined();
    } finally {
      target.dispose();
    }
  });

  test("the impact detail uses the shared helper and injected corpus file cap", async () => {
    const facts: ImpactFacts = {
      sourceText: (path) =>
        path === IMPACT_SOURCE ? `export const ${IMPACT_IDENTIFIER} = 1;\n` : undefined,
      referencesOf: () => [],
      corpusFileCap: 4321,
      diagnostics: () => ({
        scannedFiles: 4321,
        truncated: true,
        skippedOversize: ["tests/big.json"],
      }),
    };
    const target = createPreflightHarness({
      contract: canonical(impactValue()),
      impact: facts,
    });
    try {
      const outcome = await runPreflight(target.runtime, CHANGE_REF);
      expect(outcome.ok).toBe(true);
      if (!outcome.ok) return;
      const impactCheck = outcome.report.checks[6];
      expect(impactCheck).toMatchObject({ id: "impact", status: "pass" });
      expect(String(impactCheck?.detail)).toContain("4321-file cap");
      expect(String(impactCheck?.detail)).toContain("tests/big.json");
      expect(String(impactCheck?.detail)).not.toContain("5000");
    } finally {
      target.dispose();
    }
  });

  test("clean diagnostics keep the impact check pass without a bounds detail", async () => {
    const target = createPreflightHarness({
      contract: canonical(impactValue()),
      impact: noPinsFacts(),
      diagnostics: { scannedFiles: 2, truncated: false, skippedOversize: [] },
    });
    try {
      const outcome = await runPreflight(target.runtime, CHANGE_REF);
      expect(outcome.ok).toBe(true);
      if (!outcome.ok) return;
      expect(outcome.report.checks[6]).toMatchObject({ id: "impact", status: "pass", checked: 1 });
      expect(outcome.report.checks[6]?.detail).toBeUndefined();
    } finally {
      target.dispose();
    }
  });
});

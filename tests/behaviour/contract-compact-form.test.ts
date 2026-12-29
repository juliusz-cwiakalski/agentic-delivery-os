/**
 * TC-CONTRACT-006..009 — the four compact stored-form rules of decision 43, each
 * as a pure function with a paired refusal and a clean control.
 */
import { describe, expect, test } from "bun:test";
import { parseDocument } from "yaml";
import type { ContractPath, ContractWorkPhase } from "../../packages/core/src/contracts/index";
import {
  checkPathEntry,
  checkStepPaths,
  checkTwoLineFields,
  compactContract,
  effectivePath,
  effectiveStepPaths,
  gateNameOf,
  resolvePathRecord,
} from "../../packages/core/src/domain/contract-compact-form";
import type { ContractYamlPort } from "../../packages/core/src/domain/contract-document";
import {
  emitContractDocument,
  parseContractDocument,
} from "../../packages/core/src/domain/contract-document";

const port: ContractYamlPort = {
  parse: (text) => {
    const document = parseDocument(text, { schema: "core", uniqueKeys: true, prettyErrors: false });
    if (document.errors.length > 0) {
      return { ok: false, reason: "parse" };
    }
    return { ok: true, value: document.toJS() };
  },
};

const CONTRACT = `schemaVersion: "change.contract.v1"
changeRef: "GH-999"
revision: 1
generatedBy: "contract set@0.1.0"
title: "Compact form"
kind: "fix"
milestone: none
goal:
  statement: "The compact rules hold."
  docs: none
  scope:
    in:
      - "one fixture"
    interfaces: []
  nonGoals: []
criteria:
  - {id: "AC-01", type: "property", statement: "The rules hold."}
facts:
  - {id: "VFACT-01", statement: "A fact is two lines.",
     check: {kind: "read", target: "packages/core/src/index.ts#x", observed: "It is."}}
decisions:
  taken:
  - {id: "DEC-01", question: "Two lines?", choice: "Yes.",
     why: "Compact.", consequences: ["One."], status: "accepted"}
  openQuestions: []
proofs:
  obligations:
    - {id: "PROOF-01", criterion: "AC-01", establishes: "It holds.", observable: "The suite.", predicate: "It passes.", method: "command", notProven: "Nothing.", command: {argv: ["bun", "test", "x.test.ts"], cwd: ".", origin: "author", expect: {exit: 0}}, expectedOnBase: "red", requiredForMerge: true}
  tests: []
work:
  phases:
    - id: "PH-01"
      title: "Prove the rules"
      goal: "One phase."
      criteria: ["AC-01"]
      paths:
        - "packages/core/src/index.ts"
        - {path: "packages/core/src/new.ts", edit: "add"}
      steps:
        - id: "PH-01-S01"
          action: "Prove rule two."
          verify: [{argv: ["bun", "test", "x.test.ts"], cwd: ".", origin: "author", expect: {exit: 0}}]
        - id: "PH-01-S02"
          action: "Declare its own path."
          paths:
            - "packages/core/src/index.ts"
          verify: [{argv: ["bun", "test", "x.test.ts"], cwd: ".", origin: "author", expect: {exit: 0}}]
      verify: [{gate: "pnpm check"}, {argv: ["bun", "test", "x.test.ts"], cwd: ".", origin: "author", expect: {exit: 0}}]
      dependsOn: []
      handover:
        required: false
        nextInputs: []
flags:
  active: []
  removed: []
  risks: []
`;

const document = () => {
  const result = parseContractDocument(CONTRACT, port, { milestone: { required: false } });
  if (!result.ok) throw new Error(JSON.stringify(result.failures));
  return result.document;
};

const path = (
  value: string,
  access?: "read" | "write",
  edit?: "add" | "modify" | "delete",
): ContractPath => ({
  path: value,
  access: access ?? "write",
  edit: edit ?? "modify",
});

describe("TC-CONTRACT-006 rule 1: a path is one line with defaulted access and edit", () => {
  test("a bare path means write with edit modify", () => {
    const resolved = resolvePathRecord({ path: "a.txt" }, "paths[0]");
    expect(resolved).toEqual({ ok: true, entry: path("a.txt") });
    expect(effectivePath(path("a.txt"))).toEqual({
      path: "a.txt",
      access: "write",
      edit: "modify",
    });
  });

  test("read, add and delete are declared only when they differ", () => {
    expect(resolvePathRecord({ path: "a.txt", access: "read" }, "paths[0]")).toEqual({
      ok: true,
      entry: path("a.txt", "read"),
    });
    expect(resolvePathRecord({ path: "a.txt", edit: "add" }, "paths[0]")).toEqual({
      ok: true,
      entry: path("a.txt", "write", "add"),
    });
    expect(resolvePathRecord({ path: "a.txt", edit: "delete" }, "paths[0]")).toEqual({
      ok: true,
      entry: path("a.txt", "write", "delete"),
    });
  });

  test("a redundant default is refused by field", () => {
    const write = resolvePathRecord({ path: "a.txt", access: "write" }, "paths[0]");
    expect(write.ok).toBe(false);
    if (write.ok) return;
    expect(write.failure.field).toBe("paths[0].access");
    const modify = resolvePathRecord({ path: "a.txt", edit: "modify" }, "paths[0]");
    expect(modify.ok).toBe(false);
    if (modify.ok) return;
    expect(modify.failure.field).toBe("paths[0].edit");
  });

  test("a path split across lines is refused", () => {
    const failure = checkPathEntry(path("a\ntxt"), "paths[0]");
    expect(failure?.code).toBe("change.schema.invalid");
    expect(failure?.field).toBe("paths[0]");
  });

  test("the effective path set is returned by the pure resolver, not the emitter", () => {
    const phase = document().work.phases[0];
    if (phase === undefined) throw new Error("no phase");
    expect(phase.paths.map((entry) => effectivePath(entry))).toEqual([
      { path: "packages/core/src/index.ts", access: "write", edit: "modify" },
      { path: "packages/core/src/new.ts", access: "write", edit: "add" },
    ]);
  });
});

describe("TC-CONTRACT-007 rule 2: a step inherits its phase paths unless it declares its own", () => {
  const phaseOf = (): ContractWorkPhase => {
    const phase = document().work.phases[0];
    if (phase === undefined) throw new Error("no phase");
    return phase;
  };

  test("a step with no paths inherits the phase's set", () => {
    const phase = phaseOf();
    const step = phase.steps[0];
    if (step === undefined) throw new Error("no step");
    expect(step.paths).toBeUndefined();
    expect(effectiveStepPaths(phase, step)).toEqual(phase.paths);
  });

  test("a step that declares its own path overrides for that step", () => {
    const phase = phaseOf();
    const step = phase.steps[1];
    if (step === undefined) throw new Error("no second step");
    expect(step.paths).toEqual([path("packages/core/src/index.ts")]);
    expect(effectiveStepPaths(phase, step)).toEqual([path("packages/core/src/index.ts")]);
  });

  test("a step whose own set is outside its phase is refused", () => {
    const phase = phaseOf();
    const step = phase.steps[0];
    if (step === undefined) throw new Error("no step");
    const outside = { ...step, paths: [path("elsewhere.ts")] };
    expect(checkStepPaths(phase, outside, "work.phases[0].steps[0]")?.code).toBe(
      "change.schema.invalid",
    );
  });

  test("a step with no path and no inheritable phase path is refused change.coverage.missing", () => {
    const phase = { ...phaseOf(), paths: [] };
    const step = { id: "PH-01-S01", action: "x", verify: [], paths: undefined };
    expect(checkStepPaths(phase, step, "work.phases[0].steps[0]")?.code).toBe(
      "change.coverage.missing",
    );
  });

  test("the emitter drops an inherited step path and keeps an overriding one", () => {
    const compacted = compactContract(document(), { gateNames: ["pnpm check"] });
    expect(compacted.ok).toBe(true);
    if (!compacted.ok) return;
    const emitted = emitContractDocument(compacted.document);
    expect(emitted.split("          paths:").length - 1).toBe(1);
  });
});

describe("TC-CONTRACT-008 rule 3: a command is defined once and cited by name", () => {
  test("a standard gate is resolved from the repository configuration and not repeated inline", () => {
    const compacted = compactContract(document(), { gateNames: ["pnpm check"] });
    expect(compacted.ok).toBe(true);
    if (!compacted.ok) return;
    const phase = compacted.document.work.phases[0];
    if (phase === undefined) throw new Error("no phase");
    expect(phase.verify[0]).toEqual({ kind: "gate", name: "pnpm check" });
    expect(gateNameOf({ argv: ["pnpm", "check"], cwd: ".", origin: "tool" }, ["pnpm check"])).toBe(
      "pnpm check",
    );
  });

  test("a non-standard command is defined once and cited everywhere else", () => {
    const compacted = compactContract(document(), { gateNames: ["pnpm check"] });
    expect(compacted.ok).toBe(true);
    if (!compacted.ok) return;
    const definitions = compacted.document.work.commands ?? [];
    expect(definitions).toHaveLength(1);
    expect(definitions[0]?.name).toBe("cmd-01");
    const phase = compacted.document.work.phases[0];
    if (phase === undefined) throw new Error("no phase");
    expect(phase.verify[1]).toEqual({ kind: "cite", name: "cmd-01" });
    for (const step of phase.steps) {
      expect(step.verify[0]).toEqual({ kind: "cite", name: "cmd-01" });
    }
    expect(compacted.document.proofs.obligations[0]?.command).toEqual({
      kind: "cite",
      name: "cmd-01",
    });
  });

  test("a disagreeing duplicate definition is refused by field", () => {
    const base = document();
    const definitions = base.work.commands ?? [];
    const withDuplicate = {
      ...base,
      work: {
        ...base.work,
        commands: [
          ...definitions,
          {
            name: "cmd-01",
            spec: { argv: ["bun", "test", "y.test.ts"], cwd: ".", origin: "author" as const },
          },
          { name: "cmd-01", spec: { argv: ["other"], cwd: ".", origin: "author" as const } },
        ],
      },
    };
    const emitted = emitContractDocument(withDuplicate);
    const result = parseContractDocument(emitted, port, { milestone: { required: false } });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures.map((failure) => failure.field)).toContain("work.commands[1].name");
  });

  test("a second inline copy of one vector with a differing expectation is refused on write (F-18)", () => {
    const base = document();
    const mismatched = {
      ...base,
      work: {
        ...base.work,
        phases: base.work.phases.map((phase, phaseIndex) =>
          phaseIndex !== 0
            ? phase
            : {
                ...phase,
                steps: phase.steps.map((step, stepIndex) =>
                  stepIndex !== 0
                    ? step
                    : {
                        ...step,
                        verify: [
                          {
                            kind: "spec" as const,
                            spec: {
                              argv: ["bun", "test", "x.test.ts"],
                              cwd: ".",
                              origin: "author" as const,
                              expect: { exit: 1 },
                            },
                          },
                        ],
                      },
                ),
              },
        ),
      },
    };
    const compacted = compactContract(mismatched, { gateNames: ["pnpm check"] });
    expect(compacted.ok).toBe(false);
    if (compacted.ok) return;
    expect(compacted.failures[0]?.code).toBe("change.schema.invalid");
    expect(compacted.failures[0]?.detail).toContain("declared inline twice");
  });

  test("a citation that resolves to nothing is refused change.ref.unresolved", () => {
    const base = document();
    const emitted = emitContractDocument({
      ...base,
      work: {
        ...base.work,
        phases: base.work.phases.map((phase) => ({
          ...phase,
          steps: phase.steps.map((step) => ({
            ...step,
            verify: [{ kind: "cite" as const, name: "cmd-99" }],
          })),
        })),
      },
    });
    const result = parseContractDocument(emitted, port, { milestone: { required: false } });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures.some((failure) => failure.code === "change.ref.unresolved")).toBe(true);
  });
});

describe("TC-CONTRACT-009 rule 4: a fact and a decision are two lines each", () => {
  test("the emitted fact and decision are exactly two lines and re-parse with the same values", () => {
    const compacted = compactContract(document(), { gateNames: ["pnpm check"] });
    expect(compacted.ok).toBe(true);
    if (!compacted.ok) return;
    const emitted = emitContractDocument(compacted.document);
    const factBlock = emitted.slice(emitted.indexOf("facts:"), emitted.indexOf("decisions:"));
    const factLines = factBlock.split("\n").filter((line) => line.trim().length > 0);
    expect(factLines).toHaveLength(3); // the `facts:` key plus the fact's two lines
    const reparsed = parseContractDocument(emitted, port, { milestone: { required: false } });
    expect(reparsed.ok).toBe(true);
    if (!reparsed.ok) return;
    expect(reparsed.document.facts).toEqual(compacted.document.facts);
    expect(reparsed.document.decisions).toEqual(compacted.document.decisions);
  });

  test("the inline mapping carries the fact's check kind, target and observed", () => {
    const compacted = compactContract(document(), { gateNames: ["pnpm check"] });
    if (!compacted.ok) throw new Error("compaction failed");
    const emitted = emitContractDocument(compacted.document);
    expect(emitted).toContain('check: {kind: "read", target: "packages/core/src/index.ts#x"');
    expect(emitted).toContain('observed: "It is."');
  });

  test("a fact whose prose needs a third line is refused unless it moves to a declared note", () => {
    const base = document();
    const fact = base.facts[0];
    if (fact === undefined) throw new Error("no fact");
    const withProse = { ...base, facts: [{ ...fact, statement: "line one\nline two" }] };
    const failures = checkTwoLineFields(withProse);
    expect(failures.map((failure) => failure.field)).toContain("facts[0].statement");
    const compacted = compactContract(withProse, { gateNames: [] });
    expect(compacted.ok).toBe(false);
  });

  test("the same rule applies to a decision's why and consequences", () => {
    const base = document();
    const decision = base.decisions.taken[0];
    if (decision === undefined) throw new Error("no decision");
    const failures = checkTwoLineFields({
      ...base,
      decisions: { ...base.decisions, taken: [{ ...decision, why: "a\nb" }] },
    });
    expect(failures.map((failure) => failure.field)).toContain("decisions.taken[0].why");
    const lineFailures = checkTwoLineFields({
      ...base,
      decisions: { ...base.decisions, taken: [{ ...decision, consequences: ["a\nb"] }] },
    });
    expect(lineFailures.map((failure) => failure.field)).toContain(
      "decisions.taken[0].consequences",
    );
  });
});

describe("GH-669 compact-form identity includes timeoutMs while the base vector stays shared", () => {
  const defineEverySlot = (
    base: ReturnType<typeof document>,
    timeoutMsBySlot: readonly (number | undefined)[],
  ) => {
    const timeoutMs = [...timeoutMsBySlot];
    const next = (): number | undefined => timeoutMs.shift();
    const tag = (spec: {
      readonly argv: readonly string[];
      readonly cwd: string;
      readonly origin: "author";
      readonly expect?: { readonly exit: number };
    }) => {
      const value = next();
      return value === undefined ? spec : { ...spec, timeoutMs: value };
    };
    return {
      ...base,
      proofs: {
        ...base.proofs,
        obligations: base.proofs.obligations.map((obligation) =>
          obligation.command?.kind === "spec"
            ? {
                ...obligation,
                command: { ...obligation.command, spec: tag(obligation.command.spec) },
              }
            : obligation,
        ),
      },
      work: {
        ...base.work,
        phases: base.work.phases.map((phase, phaseIndex) =>
          phaseIndex !== 0
            ? phase
            : {
                ...phase,
                verify: phase.verify.map((slot) =>
                  slot.kind === "spec" ? { ...slot, spec: tag(slot.spec) } : slot,
                ),
                steps: phase.steps.map((step) => ({
                  ...step,
                  verify: step.verify.map((slot) =>
                    slot.kind === "spec" ? { ...slot, spec: tag(slot.spec) } : slot,
                  ),
                })),
              },
        ),
      },
    };
  };

  test("identical base vectors with the same exit and timeoutMs dedupe to one definition", () => {
    const base = document();
    const withTimeout = defineEverySlot(base, [5000, 5000, 5000, 5000]);
    const compacted = compactContract(withTimeout, { gateNames: ["pnpm check"] });
    expect(compacted.ok).toBe(true);
    if (!compacted.ok) return;
    const definitions = compacted.document.work.commands ?? [];
    expect(definitions).toHaveLength(1);
    expect(definitions[0]?.spec.timeoutMs).toBe(5000);
    const phase = compacted.document.work.phases[0];
    expect(phase?.verify[1]).toEqual({ kind: "cite", name: "cmd-01" });
    expect(phase?.steps[0]?.verify[0]).toEqual({ kind: "cite", name: "cmd-01" });
    expect(compacted.document.proofs.obligations[0]?.command).toEqual({
      kind: "cite",
      name: "cmd-01",
    });
  });

  test("a duplicate base vector with a differing timeoutMs is refused at work.commands naming the command and bounds", () => {
    const base = document();
    const withTimeout = defineEverySlot(base, [5000, undefined, undefined, undefined]);
    const compacted = compactContract(withTimeout, { gateNames: ["pnpm check"] });
    expect(compacted.ok).toBe(false);
    if (compacted.ok) return;
    const failure = compacted.failures[0];
    expect(failure?.code).toBe("change.schema.invalid");
    expect(failure?.field).toBe("work.commands");
    expect(failure?.detail).toContain("bun test x.test.ts");
    expect(failure?.detail).toContain("declared inline twice");
    expect(failure?.detail).toContain("timeoutMs");
    expect(failure?.detail).toContain("1..600000");
  });
});

describe("GH-439 compact path form carries lock escalation", () => {
  test("a compact path carrying lock and lockReason resolves to the same effective path and round-trips", () => {
    const resolved = resolvePathRecord(
      { path: "packages/core/src/index.ts", lock: "hard", lockReason: "shared contract" },
      "paths[0]",
    );
    expect(resolved).toEqual({
      ok: true,
      entry: {
        path: "packages/core/src/index.ts",
        access: "write",
        edit: "modify",
        lock: "hard",
        lockReason: "shared contract",
      },
    });
    if (!resolved.ok) return;
    expect(effectivePath(resolved.entry)).toEqual({
      path: "packages/core/src/index.ts",
      access: "write",
      edit: "modify",
      lock: "hard",
      lockReason: "shared contract",
    });

    const escalated = CONTRACT.replace(
      '        - "packages/core/src/index.ts"',
      '        - {path: "packages/core/src/index.ts", lock: "hard", lockReason: "shared contract"}',
    );
    const parsed = parseContractDocument(escalated, port, { milestone: { required: false } });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const compacted = compactContract(parsed.document, { gateNames: ["pnpm check"] });
    expect(compacted.ok).toBe(true);
    if (!compacted.ok) return;
    const emitted = emitContractDocument(compacted.document);
    expect(emitted).toContain('lock: "hard"');
    expect(emitted).toContain('lockReason: "shared contract"');
    const reparsed = parseContractDocument(emitted, port, { milestone: { required: false } });
    expect(reparsed.ok).toBe(true);
    if (!reparsed.ok) return;
    expect(reparsed.document.work.phases[0]?.paths[0]).toEqual({
      path: "packages/core/src/index.ts",
      access: "write",
      edit: "modify",
      lock: "hard",
      lockReason: "shared contract",
    });
  });

  test("a bare path resolves with no lock override", () => {
    const resolved = resolvePathRecord({ path: "a.txt" }, "paths[0]");
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.entry).not.toHaveProperty("lock");
    expect(resolved.entry).not.toHaveProperty("lockReason");
    expect(effectivePath(resolved.entry)).toEqual({
      path: "a.txt",
      access: "write",
      edit: "modify",
    });
  });

  test("a compact entry with lock soft or a missing, blank or orphan reason is refused by field", () => {
    for (const [record, field] of [
      [{ path: "a.txt", lock: "soft", lockReason: "demote" }, "paths[0].lock"],
      [{ path: "a.txt", lock: "other", lockReason: "x" }, "paths[0].lock"],
      [{ path: "a.txt", lock: "hard" }, "paths[0].lockReason"],
      [{ path: "a.txt", lock: "hard", lockReason: "" }, "paths[0].lockReason"],
      [{ path: "a.txt", lock: "hard", lockReason: "   " }, "paths[0].lockReason"],
      [{ path: "a.txt", lock: "hard", lockReason: "a\nb" }, "paths[0].lockReason"],
      [{ path: "a.txt", lockReason: "orphan" }, "paths[0].lockReason"],
    ] as const) {
      const resolved = resolvePathRecord(record, "paths[0]");
      expect(resolved.ok, JSON.stringify(record)).toBe(false);
      if (resolved.ok) continue;
      expect(resolved.failure.field).toBe(field);
      expect(resolved.failure.code).toBe("change.schema.invalid");
    }
  });
});

/**
 * TC-RETRO-015 / TC-RETRO-016 / TC-RETRO-017 / TC-RETRO-018 — automatic target
 * selection, the explicit no-target outcome, GET-only bounded collection,
 * verbatim audit findings, and additive run records.
 */
import { describe, expect, test } from "bun:test";
import {
  RETRO_AUDIT_READ_LIMIT,
  RETRO_TARGET_ORDER,
  type RetroChangeFacts,
  type RetroContextAbsence,
  type RetroContextRead,
  type RetroContextReadResult,
  type RetroContextSessionTrace,
  type RetroRunRecord,
} from "../../packages/core/src/contracts/index";
import { collectRetro } from "../../packages/core/src/domain/retro";
import {
  readRetroRegistry,
  readRetroRuns,
  recordRetroRun,
} from "../../packages/core/src/state/index";
import {
  auditOutcome,
  auditRecord,
  collectDeps,
  makeRetroDir,
  NOW_MS,
  type RetroFixture,
  readSidecarBytes,
  sidecarLines,
  transitionRecord,
} from "../fixtures/retro/harness";

const change = (changeRef: string, completedAt?: string): RetroChangeFacts => ({
  changeRef,
  ...(completedAt === undefined ? {} : { completedAt }),
  transitions: [
    transitionRecord({
      changeRef,
      ...(completedAt === undefined ? {} : { timestamp: completedAt }),
    }),
  ],
});

const run = (scope: string): RetroRunRecord => ({
  schemaId: "delivery.retro.run.v1",
  runId: `run-seed-${scope}`,
  level: "change",
  mode: "collect",
  scope,
  counts: { collected: 1, malformed: 0, skippedSource: 0 },
  consumed: [],
  truth: { clean: true, blocking: null, checks: [] },
});

const seedSources = (fixture: RetroFixture, ref: string): void => {
  fixture.scriptAudit(auditOutcome({ records: [auditRecord({ runId: `audit-${ref}` })] }));
  fixture.scriptStateFamilies(ref, {
    transitions: [transitionRecord({ changeRef: ref })],
    closeouts: [{ outcome: "complete" }],
    telemetry: [{ commitSha: "a".repeat(40) }],
  });
  fixture.scriptNotes(ref, { retroNotes: [`retro note for ${ref}`] });
};

describe("TC-RETRO-015 target selection and no-target", () => {
  test("omitted level selects the most recent completed change not yet collected", () => {
    const fixture = makeRetroDir("collect-target");
    fixture.scriptDeliveryChanges([
      change("GH-1", "2026-11-06T10:00:00Z"),
      change("GH-2", "2026-11-06T11:00:00Z"),
      change("GH-3", "2026-11-06T12:00:00Z"),
      change("GH-4"),
    ]);
    expect(recordRetroRun(fixture.store, run("GH-1"), "seed-run").ok).toBe(true);
    seedSources(fixture, "GH-3");
    const result = collectRetro(collectDeps(fixture));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data).toMatchObject({
      level: "change",
      outcome: "collected",
      selection: { state: "selected", changeRef: "GH-3" },
    });
    const registry = readRetroRegistry(fixture.store);
    expect(registry.ok).toBe(true);
    if (registry.ok) {
      expect(readRetroRuns(registry.value).map((entry) => entry.scope)).toEqual(["GH-1", "GH-3"]);
    }
  });

  test("the deterministic tiebreak is completion DESC then ref ASC", () => {
    const fixture = makeRetroDir("collect-tie");
    fixture.scriptDeliveryChanges([
      change("GH-2", "2026-11-06T12:00:00Z"),
      change("GH-1", "2026-11-06T12:00:00Z"),
    ]);
    seedSources(fixture, "GH-1");
    const result = collectRetro(collectDeps(fixture));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data).toMatchObject({ selection: { changeRef: "GH-1" } });
    }
    expect(RETRO_TARGET_ORDER).toBe("completion-desc-ref-asc");
  });

  test("all-collected is an explicit no-target success with zero sidecar appends and no run record", () => {
    const fixture = makeRetroDir("collect-no-target");
    fixture.scriptDeliveryChanges([change("GH-1", "2026-11-06T12:00:00Z")]);
    expect(recordRetroRun(fixture.store, run("GH-1"), "seed-run").ok).toBe(true);
    const beforeBytes = readSidecarBytes(fixture);
    const beforeRuns = (() => {
      const registry = readRetroRegistry(fixture.store);
      return registry.ok ? readRetroRuns(registry.value).length : -1;
    })();
    const result = collectRetro(collectDeps(fixture));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data).toMatchObject({
      outcome: "no-target",
      selection: { state: "empty" },
      counts: { collected: 0, malformed: 0, skippedSource: 0 },
    });
    expect(readSidecarBytes(fixture).equals(beforeBytes)).toBe(true);
    const registry = readRetroRegistry(fixture.store);
    if (registry.ok) expect(readRetroRuns(registry.value).length).toBe(beforeRuns);
  });

  test("re-collecting an already-collected scope appends an addendum without rewriting", () => {
    const fixture = makeRetroDir("collect-addendum");
    fixture.scriptDeliveryChanges([change("GH-3", "2026-11-06T12:00:00Z")]);
    seedSources(fixture, "GH-3");
    const first = collectRetro(collectDeps(fixture));
    expect(first.ok).toBe(true);
    const prefix = readSidecarBytes(fixture);
    const second = collectRetro(collectDeps(fixture, { target: "GH-3" }));
    expect(second.ok).toBe(true);
    if (second.ok) expect(second.data).toMatchObject({ outcome: "collected" });
    const after = readSidecarBytes(fixture);
    expect(after.subarray(0, prefix.length).equals(prefix)).toBe(true);
    expect(after.length).toBeGreaterThan(prefix.length);
  });
});

describe("TC-RETRO-016 GET-only bounded collection", () => {
  test("the audit read is bounded with recorded filters and each source read once", () => {
    const fixture = makeRetroDir("collect-get-only");
    fixture.scriptDeliveryChanges([change("GH-3", "2026-11-06T12:00:00Z")]);
    seedSources(fixture, "GH-3");
    const familyReadsBefore = fixture.stateFamilyReads.length;
    const noteReadsBefore = fixture.noteReads.length;
    const result = collectRetro(collectDeps(fixture));
    expect(result.ok).toBe(true);
    expect(fixture.auditQueries).toHaveLength(1);
    expect(fixture.auditQueries[0]?.limit).toBe(RETRO_AUDIT_READ_LIMIT);
    expect(fixture.auditQueries[0]?.limit).toBeGreaterThan(0);
    expect(fixture.auditQueries[0]?.from).toBeLessThanOrEqual(fixture.auditQueries[0]?.to ?? 0);
    expect(fixture.stateFamilyReads.length - familyReadsBefore).toBe(1);
    expect(fixture.noteReads.length - noteReadsBefore).toBe(1);
  });
});

describe("TC-RETRO-017 audit findings and chain verdict carried verbatim", () => {
  test("orphans and the full chain verdict travel into evidence and the run record", () => {
    const fixture = makeRetroDir("collect-audit-verdict");
    fixture.scriptDeliveryChanges([change("GH-3", "2026-11-06T12:00:00Z")]);
    fixture.scriptAudit(
      auditOutcome({
        records: [auditRecord({ runId: "audit-a", auditSeq: 1 })],
        orphans: [
          { auditSeq: 7, runId: "orphan-a", position: 2 },
          { auditSeq: 9, runId: "orphan-b", position: 3 },
        ],
        verified: false,
        truncated: true,
      }),
    );
    fixture.scriptStateFamilies("GH-3", {
      transitions: [transitionRecord({ changeRef: "GH-3" })],
      closeouts: [{ outcome: "complete" }],
      telemetry: [],
    });
    fixture.scriptNotes("GH-3", { retroNotes: ["note"] });
    const result = collectRetro(collectDeps(fixture));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("retro.evidence.tamper-flagged");
    const registry = readRetroRegistry(fixture.store);
    expect(registry.ok).toBe(true);
    if (!registry.ok) return;
    const recorded = readRetroRuns(registry.value);
    const auditRun = recorded[recorded.length - 1];
    expect(auditRun).toBeDefined();
    if (auditRun === undefined) return;
    expect(auditRun.truth.clean).toBe(false);
    expect(auditRun.truth.blocking).toBe("retro.evidence.tamper-flagged");
    const auditConsumed = auditRun.consumed.find((entry) => entry.source === "audit-ledger");
    expect(auditConsumed).toMatchObject({ verified: false, truncated: true, records: 1 });
    const lines = sidecarLines(fixture);
    const orphanRefs = lines
      .map((line) => JSON.parse(line) as { payloadRefs?: readonly string[] })
      .flatMap((record) => record.payloadRefs ?? []);
    expect(orphanRefs).toContain("audit-seq:7");
    expect(orphanRefs).toContain("audit-seq:9");
    expect(orphanRefs).toContain("orphan-run:orphan-a");
    expect(orphanRefs).toContain("verified:false");
  });

  test("the clean control carries a verified verdict and exits success", () => {
    const fixture = makeRetroDir("collect-audit-clean");
    fixture.scriptDeliveryChanges([change("GH-3", "2026-11-06T12:00:00Z")]);
    seedSources(fixture, "GH-3");
    const result = collectRetro(collectDeps(fixture));
    expect(result.ok).toBe(true);
    if (result.ok && result.data.outcome === "collected") {
      const audit = result.data.truth?.checks.find((check) => check.id === "C-02");
      expect(audit?.outcome).toBe("passed");
    }
  });
});

describe("TC-RETRO-018 additive validated run records", () => {
  test("two runs append two validated records with counts, verdicts, and truth", () => {
    const fixture = makeRetroDir("collect-runs");
    fixture.scriptDeliveryChanges([
      change("GH-2", "2026-11-06T11:00:00Z"),
      change("GH-3", "2026-11-06T12:00:00Z"),
    ]);
    seedSources(fixture, "GH-3");
    expect(collectRetro(collectDeps(fixture)).ok).toBe(true);
    seedSources(fixture, "GH-2");
    expect(collectRetro(collectDeps(fixture)).ok).toBe(true);
    const registry = readRetroRegistry(fixture.store);
    expect(registry.ok).toBe(true);
    if (!registry.ok) return;
    const runs = readRetroRuns(registry.value);
    expect(runs).toHaveLength(2);
    expect(runs.map((entry) => entry.scope)).toEqual(["GH-3", "GH-2"]);
    for (const entry of runs) {
      expect(entry.mode).toBe("collect");
      expect(entry.counts.collected).toBeGreaterThan(0);
      expect(entry.consumed.length).toBeGreaterThan(0);
      expect(Array.isArray(entry.truth.checks)).toBe(true);
    }
  });
});

describe("TC-ACTION-036 the delivered collect/report grammar is unchanged", () => {
  test("the retro definition declares the additive flags and widens only its bound", async () => {
    const { createRetroCommandDefinition } = await import("../../packages/cli/src/commands/retro");
    const definition = createRetroCommandDefinition({
      collect: () => ({
        ok: false,
        error: { kind: "input", code: "input.value.rejected", consequence: "not_landed" },
      }),
      report: () => ({
        ok: false,
        error: { kind: "input", code: "input.value.rejected", consequence: "not_landed" },
      }),
    });
    expect(definition.flags).toContain("--level");
    expect(definition.flags).toContain("--owner");
    expect(definition.flags).toContain("--route");
    expect(definition.positionals).toEqual({ max: 16 });
    expect(definition.flags).toHaveLength(new Set(definition.flags).size);
  });

  test("collect and report still refuse an undeclared flag before any runtime call", async () => {
    const { createRetroCommandDefinition } = await import("../../packages/cli/src/commands/retro");
    const definition = createRetroCommandDefinition({
      collect: () => ({
        ok: true,
        data: {
          level: "change",
          outcome: "no-target",
          selection: { state: "empty" },
          counts: { collected: 0, malformed: 0, skippedSource: 0 },
        },
      }),
      report: () => ({
        ok: true,
        data: { level: "change", findings: [], followThrough: [], evidenceRefs: [] },
      }),
    });
    for (const subcommand of ["collect", "report"]) {
      const result = await definition.handler({
        command: "retro",
        flags: {},
        argv: ["retro", subcommand, "--ref", "GH-287"],
        positionals: [],
        brand: { binaryName: "example-product", workingName: "example-product" },
      } as never);
      const error = (result as { readonly error?: { readonly code?: string } }).error;
      expect(error?.code, subcommand).toBe("input.value.rejected");
    }
  });

  test("the unknown-subcommand control still refuses an unknown family member", async () => {
    const { createRetroCommandDefinition } = await import("../../packages/cli/src/commands/retro");
    const definition = createRetroCommandDefinition({
      collect: () => ({
        ok: false,
        error: { kind: "input", code: "input.value.rejected", consequence: "not_landed" },
      }),
      report: () => ({
        ok: false,
        error: { kind: "input", code: "input.value.rejected", consequence: "not_landed" },
      }),
    });
    const result = await definition.handler({
      command: "retro",
      flags: {},
      argv: ["retro", "frobnicate"],
      positionals: [],
      brand: { binaryName: "example-product", workingName: "example-product" },
    } as never);
    const error = (result as { readonly error?: { readonly code?: string } }).error;
    expect(error?.code).toBe("input.value.rejected");
  });
});

const contextSession = (
  overrides: Partial<RetroContextSessionTrace> = {},
): RetroContextSessionTrace => ({
  sessionId: "session-root",
  harness: "opencode",
  agent: "pm",
  model: "observed/model",
  sessionStartedAt: NOW_MS - 10_000,
  turns: 3,
  firstWriteTurn: 2,
  readsTotal: 2,
  reads: [
    { pathClass: "repository-file", path: "packages/core/src/domain/retro.ts", count: 1 },
    {
      pathClass: "documentation",
      path: "doc/spec/features/feature-retro-pipeline.md",
      count: 1,
    },
  ],
  readPathsOmitted: 0,
  searches: 1,
  unclassified: 1,
  trackerReads: ["PDEV-12", "GH-556", "GH-556", "not-a-ref"],
  edits: [
    {
      pathClass: "repository-file",
      path: "packages/core/src/domain/retro.ts",
      added: 3,
      removed: 2,
    },
  ],
  tools: [
    { tool: "read", calls: 1 },
    { tool: "bash", calls: 1 },
  ],
  ...overrides,
});

const contextRead = (
  sessions: readonly RetroContextSessionTrace[],
  absences: readonly RetroContextAbsence[] = [],
  bindings?: RetroContextRead["bindings"],
): RetroContextReadResult => ({
  ok: true,
  value: {
    sessions,
    absences,
    ...(bindings === undefined ? {} : { bindings }),
  },
});

const contextRefs = (fixture: RetroFixture): readonly (readonly string[])[] => {
  const read = fixture.sidecar.read();
  if (!read.ok) return [];
  return read.value.records
    .filter((record) => record.source === "context-trace")
    .map((record) => record.payloadRefs);
};

describe("GH-556 TC-01 context trace capture and target selection", () => {
  test("a scripted readContext writes one context-trace.v1 summary per discovered session with attribution and bounded refs", () => {
    const fixture = makeRetroDir("collect-context");
    fixture.scriptDeliveryChanges([change("GH-556", "2026-11-06T10:00:00Z")]);
    seedSources(fixture, "GH-556");
    fixture.scriptContext(
      "GH-556",
      contextRead(
        [
          contextSession({ sessionId: "root-1" }),
          contextSession({
            sessionId: "delegate-ca",
            agent: "contract-author",
            model: "ca-model",
            turns: 600,
            firstWriteTurn: 4,
          }),
          contextSession({
            sessionId: "delegate-ready",
            agent: "readiness-reviewer",
            model: null,
          }),
          contextSession({
            sessionId: "delegate-unknown",
            agent: "ghost-agent",
            model: "",
          }),
        ],
        [],
        { "root-1": { agent: "pm", seat: "pm", resolvedModel: "binding/pm-model" } },
      ),
    );
    const result = collectRetro(collectDeps(fixture));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data).toMatchObject({ outcome: "collected", selection: { changeRef: "GH-556" } });
    expect(fixture.contextReads).toEqual(["GH-556"]);

    const records = fixture.sidecar.read();
    expect(records.ok).toBe(true);
    if (!records.ok) return;
    const contextRecords = records.value.records.filter(
      (record) => record.source === "context-trace",
    );
    expect(contextRecords).toHaveLength(4);
    for (const record of contextRecords) {
      expect(record.payloadSchemaId).toBe("delivery.retro.context-trace.v1");
    }
    const refsOf = (sessionId: string): readonly string[] =>
      contextRecords.find((record) => record.payloadRefs.includes(`context:session:${sessionId}`))
        ?.payloadRefs ?? [];
    const root = refsOf("root-1");
    expect(root).toContain("context:schema:context-trace.v1");
    expect(root).toContain("context:harness:opencode");
    expect(root).toContain("context:role:pm");
    expect(root).toContain("context:model:binding%2Fpm-model");
    expect(root).toContain("context:turns:3");
    expect(root).toContain("context:first-write-turn:2");
    expect(root).toContain(`context:session-start:${String(NOW_MS - 10_000)}`);
    expect(root).toContain("context:reads-total:2");
    expect(root).toContain(
      "context:read:repository-file:1:packages%2Fcore%2Fsrc%2Fdomain%2Fretro.ts",
    );
    expect(root).toContain(
      "context:read:documentation:1:doc%2Fspec%2Ffeatures%2Ffeature-retro-pipeline.md",
    );
    expect(root).toContain("context:read-paths-omitted:0");
    expect(root).toContain("context:searches:1");
    expect(root).toContain("context:unclassified:1");
    expect(root).toContain("context:tracker-read:GH-556");
    expect(root).toContain("context:tracker-read:PDEV-12");
    expect(root).not.toContain("context:tracker-read:not-a-ref");
    expect(root).toContain(
      "context:edit:repository-file:3:2:packages%2Fcore%2Fsrc%2Fdomain%2Fretro.ts",
    );
    expect(root).toContain("context:tool:bash:1");
    expect(root).toContain("context:tool:read:1");

    const child = refsOf("delegate-ca");
    expect(child).toContain("context:role:contract-author");
    expect(child).toContain("context:model:ca-model");
    expect(child).toContain("context:turns:512");
    expect(child).toContain("context:first-write-turn:4");
    const readiness = refsOf("delegate-ready");
    expect(readiness).toContain("context:role:readiness-reviewer");
    expect(readiness).toContain("context:model:unattributed");
    const unknown = refsOf("delegate-unknown");
    expect(unknown).toContain("context:role:unattributed");
    expect(unknown).toContain("context:model:unattributed");
  });

  test("the 50-path bound keeps totals and counts omitted paths deterministically", () => {
    const fixture = makeRetroDir("collect-context-bound");
    fixture.scriptDeliveryChanges([change("GH-556", "2026-11-06T10:00:00Z")]);
    seedSources(fixture, "GH-556");
    const reads = Array.from({ length: 55 }, (_, index) => ({
      pathClass: "repository-file" as const,
      path: `packages/core/src/file-${String(index).padStart(2, "0")}.ts`,
      count: 55 - index,
    }));
    fixture.scriptContext(
      "GH-556",
      contextRead([
        contextSession({
          reads,
          readsTotal: reads.reduce((sum, entry) => sum + entry.count, 0),
          readPathsOmitted: 0,
        }),
      ]),
    );
    expect(collectRetro(collectDeps(fixture)).ok).toBe(true);
    const refs = contextRefs(fixture)[0] ?? [];
    const readRefs = refs.filter((ref) => ref.startsWith("context:read:"));
    expect(readRefs).toHaveLength(50);
    expect(readRefs[0]).toBe("context:read:repository-file:55:packages%2Fcore%2Fsrc%2Ffile-00.ts");
    expect(readRefs[49]).toBe("context:read:repository-file:6:packages%2Fcore%2Fsrc%2Ffile-49.ts");
    expect(refs).toContain("context:reads-total:1540");
    expect(refs).toContain("context:read-paths-omitted:5");
  });

  test("explicit --change resolves in-flight changes with the fallback window and re-collect appends additively", () => {
    const fixture = makeRetroDir("collect-context-change");
    fixture.scriptDeliveryChanges([change("GH-1", "2026-11-06T10:00:00Z"), change("GH-556")]);
    seedSources(fixture, "GH-556");
    fixture.scriptContext("GH-556", contextRead([contextSession({ sessionId: "s-1" })]));

    const automatic = collectRetro(collectDeps(fixture));
    expect(automatic.ok).toBe(true);
    if (automatic.ok) {
      expect(automatic.data).toMatchObject({ selection: { changeRef: "GH-1" } });
    }

    const first = collectRetro(collectDeps(fixture, { target: "GH-556" }));
    expect(first.ok).toBe(true);
    if (first.ok) {
      expect(first.data).toMatchObject({
        outcome: "collected",
        selection: { state: "selected", changeRef: "GH-556" },
      });
    }
    const read = fixture.sidecar.read();
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    const flightRecords = read.value.records.filter((record) =>
      record.payloadRefs.includes("run:run-0002"),
    );
    expect(flightRecords.length).toBeGreaterThan(0);
    for (const record of flightRecords) {
      expect(record.windowStart).toBe(NOW_MS - 3_600_000);
      expect(record.windowEnd).toBe(NOW_MS);
    }
    const prefix = readSidecarBytes(fixture);
    const second = collectRetro(collectDeps(fixture, { target: "GH-556" }));
    expect(second.ok).toBe(true);
    const after = readSidecarBytes(fixture);
    expect(after.subarray(0, prefix.length).equals(prefix)).toBe(true);
    expect(after.length).toBeGreaterThan(prefix.length);

    const beforeUnknown = readSidecarBytes(fixture);
    const runsBefore = (() => {
      const registry = readRetroRegistry(fixture.store);
      return registry.ok ? readRetroRuns(registry.value).length : -1;
    })();
    const unknown = collectRetro(collectDeps(fixture, { target: "GH-999" }));
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) {
      expect(unknown.error.kind).toBe("input");
      expect(unknown.error.code).toBe("input.value.rejected");
    }
    expect(readSidecarBytes(fixture).equals(beforeUnknown)).toBe(true);
    const registry = readRetroRegistry(fixture.store);
    if (registry.ok) expect(readRetroRuns(registry.value).length).toBe(runsBefore);
  });

  test("context-trace joins the default sources only when readContext is defined", () => {
    const legacy = makeRetroDir("collect-context-legacy");
    legacy.scriptDeliveryChanges([change("GH-1", "2026-11-06T10:00:00Z")]);
    seedSources(legacy, "GH-1");
    expect(collectRetro(collectDeps(legacy)).ok).toBe(true);
    expect(contextRefs(legacy)).toEqual([]);
    expect(legacy.contextReads).toEqual([]);
    const legacyRegistry = readRetroRegistry(legacy.store);
    expect(legacyRegistry.ok).toBe(true);
    if (legacyRegistry.ok) {
      const runs = readRetroRuns(legacyRegistry.value);
      const consumed = runs[runs.length - 1]?.consumed.map((entry) => entry.source) ?? [];
      expect(consumed).not.toContain("context-trace");
    }

    const withSeam = makeRetroDir("collect-context-seam");
    withSeam.scriptDeliveryChanges([change("GH-1", "2026-11-06T10:00:00Z")]);
    seedSources(withSeam, "GH-1");
    withSeam.scriptContext("GH-1", contextRead([]));
    expect(collectRetro(collectDeps(withSeam)).ok).toBe(true);
    expect(withSeam.contextReads).toEqual(["GH-1"]);
    const seamRegistry = readRetroRegistry(withSeam.store);
    expect(seamRegistry.ok).toBe(true);
    if (seamRegistry.ok) {
      const runs = readRetroRuns(seamRegistry.value);
      const contextConsumed = runs[runs.length - 1]?.consumed.find(
        (entry) => entry.source === "context-trace",
      );
      expect(contextConsumed).toMatchObject({ verified: true, records: 0, truncated: false });
    }
  });
});

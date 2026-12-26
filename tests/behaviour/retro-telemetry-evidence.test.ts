/**
 * TC-TELEMETRY-027 — the retro evidence pass records the spend figures as
 * collector-truth evidence and the report cites them; the delivered evidence
 * source set grows additively only (AC-F8-1, RSK-6, NG-7).
 */
import { describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  compactionTelemetryFilePath,
  createNodeCompactionTelemetryStore,
} from "../../packages/adapters/src/host/compaction-telemetry-store";
import { readProductionCompactionTelemetry } from "../../packages/cli/src/production";
import {
  COMPACTION_BOUNDARY_REASONS,
  RETRO_COMPACTION_ABSENT_CODE,
  RETRO_COMPACTION_ABSENT_REASONS,
  RETRO_COMPACTION_TELEMETRY_SUMMARY_SCHEMA,
  RETRO_EVIDENCE_SOURCES,
  RETRO_PAYLOAD_SCHEMAS,
  type CompactionTelemetryRecord,
  type RetroChangeFacts,
  type RetroSpendEvidence,
} from "../../packages/core/src/contracts/index";
import { collectRetro, reportRetro } from "../../packages/core/src/domain/retro";
import { readRetroRegistry, readRetroRuns } from "../../packages/core/src/state/index";
import {
  auditOutcome,
  auditRecord,
  collectDeps,
  makeRetroDir,
  reportDeps,
  transitionRecord,
  type RetroFixture,
} from "../fixtures/retro/harness";

const DELIVERED_SOURCES = [
  "audit-ledger",
  "phase-transitions",
  "closeout-outcomes",
  "commit-telemetry",
  "pm-notes",
  "memory-audit",
  "spend-telemetry",
] as const;

const change = (changeRef: string): RetroChangeFacts => ({
  changeRef,
  completedAt: "2026-11-06T10:00:00Z",
  transitions: [transitionRecord({ changeRef, timestamp: "2026-11-06T10:00:00Z" })],
});

const presentEvidence: RetroSpendEvidence = {
  state: "present",
  tokensByClass: { input: 100, output: 50, reasoning: 5, cacheRead: 10, cacheWrite: 1 },
  roles: [{ role: "coder", tokens: 120 }],
  models: [{ model: "model-alpha", tokens: 166 }],
  timing: [{ phase: "specification", durationMs: 900_000 }],
  reconciliation: { verdict: "within", tolerance: 0.02, basis: "stream-ingest" },
};

const collected = (evidence: RetroSpendEvidence) => {
  const fixture = makeRetroDir("spend-telemetry");
  fixture.scriptDeliveryChanges([change("GH-291")]);
  fixture.scriptAudit(auditOutcome({ records: [auditRecord({ runId: "audit-GH-291" })] }));
  fixture.scriptStateFamilies("GH-291", {
    transitions: [transitionRecord({ changeRef: "GH-291" })],
    closeouts: [{ outcome: "complete" }],
    telemetry: [],
  });
  fixture.scriptNotes("GH-291", { retroNotes: [] });
  const base = collectDeps(fixture);
  const result = collectRetro(
    collectDeps(fixture, {
      collectors: { ...base.collectors, readSpend: () => evidence },
    }),
  );
  expect(result.ok).toBe(true);
  return fixture;
};

describe("TC-TELEMETRY-027 retro evidence citation", () => {
  test("the delivered evidence source set is preserved and spend joins additively", () => {
    expect([...RETRO_EVIDENCE_SOURCES].slice(0, DELIVERED_SOURCES.length)).toEqual([
      ...DELIVERED_SOURCES,
    ]);
    expect(RETRO_EVIDENCE_SOURCES).toContain("spend-telemetry");
    expect(RETRO_EVIDENCE_SOURCES).toHaveLength(DELIVERED_SOURCES.length + 2);
    expect(RETRO_EVIDENCE_SOURCES[DELIVERED_SOURCES.length]).toBe("context-trace");
    expect(RETRO_EVIDENCE_SOURCES[DELIVERED_SOURCES.length + 1]).toBe("compaction-telemetry");
    expect(RETRO_PAYLOAD_SCHEMAS.spendTelemetry).toBe("delivery.retro.spend-telemetry.v1");
  });

  test("the figures land as collector-truth evidence in the sidecar", () => {
    const fixture = collected(presentEvidence);
    const read = fixture.sidecar.read();
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    const spendRecords = read.value.records.filter((record) => record.source === "spend-telemetry");
    expect(spendRecords.length).toBeGreaterThan(0);
    expect(
      spendRecords.every(
        (record) => record.payloadSchemaId === RETRO_PAYLOAD_SCHEMAS.spendTelemetry,
      ),
    ).toBe(true);
    const refs = spendRecords.flatMap((record) => record.payloadRefs);
    expect(refs).toContain("spend:state:present");
    expect(refs).toContain("spend:input:100");
    expect(refs).toContain("spend:role:coder:120");
    expect(refs).toContain("spend:model:model-alpha:166");
    expect(refs).toContain("spend:timing:specification:900000");
    expect(refs).toContain("spend:verdict:within");
    expect(refs).toContain("spend:tolerance:0.02");
    expect(refs).toContain("spend:basis:stream-ingest");
  });

  test("the retro report cites the numbers, the timing, and the verdict", () => {
    const fixture = collected(presentEvidence);
    const report = reportRetro(reportDeps(fixture));
    expect(report.ok).toBe(true);
    if (!report.ok) return;
    if (!("findings" in report.data)) throw new Error("not a report");
    const spend = report.data.spend;
    expect(spend).toBeDefined();
    if (spend === undefined || spend.state !== "present") return;
    expect(spend.tokensByClass.input).toBe(100);
    expect(spend.roles).toEqual([{ role: "coder", tokens: 120 }]);
    expect(spend.models).toEqual([{ model: "model-alpha", tokens: 166 }]);
    expect(spend.timing).toEqual([{ phase: "specification", durationMs: 900_000 }]);
    expect(spend.reconciliation).toEqual({
      verdict: "within",
      tolerance: 0.02,
      basis: "stream-ingest",
    });
  });

  test("telemetry absence is cited as the classified absence, never as zeros", () => {
    const fixture = collected({ state: "absent" });
    const report = reportRetro(reportDeps(fixture));
    expect(report.ok).toBe(true);
    if (!report.ok) return;
    if (!("findings" in report.data)) throw new Error("not a report");
    expect(report.data.spend).toEqual({ state: "absent" });
    expect(JSON.stringify(report.data.spend)).not.toContain("tokensByClass");
  });
});

describe("GH-556 TC-07 context-trace source additivity", () => {
  test("context-trace schemas join the payload table while delivered ids stay unchanged", () => {
    expect(RETRO_PAYLOAD_SCHEMAS.contextTrace).toBe("delivery.retro.context-trace.v1");
    expect(RETRO_PAYLOAD_SCHEMAS.contextTraceAbsent).toBe("delivery.retro.context-trace-absent.v1");
    expect(RETRO_PAYLOAD_SCHEMAS.spendTelemetry).toBe("delivery.retro.spend-telemetry.v1");
  });

  test("collect with readContext appends context records and report evidenceRefs cite them", () => {
    const fixture = makeRetroDir("context-evidence");
    fixture.scriptDeliveryChanges([change("GH-556")]);
    fixture.scriptAudit(auditOutcome({ records: [auditRecord({ runId: "audit-GH-556" })] }));
    fixture.scriptStateFamilies("GH-556", {
      transitions: [transitionRecord({ changeRef: "GH-556" })],
      closeouts: [{ outcome: "complete" }],
      telemetry: [],
    });
    fixture.scriptNotes("GH-556", { retroNotes: [] });
    fixture.scriptContext("GH-556", {
      ok: true,
      value: {
        sessions: [
          {
            sessionId: "sess-context",
            harness: "opencode",
            agent: "pm",
            model: "model-a",
            sessionStartedAt: 1_700_000_000_000,
            turns: 1,
            firstWriteTurn: null,
            readsTotal: 1,
            reads: [
              {
                pathClass: "repository-file",
                path: "packages/core/src/domain/retro.ts",
                count: 1,
              },
            ],
            readPathsOmitted: 0,
            searches: 0,
            unclassified: 0,
            trackerReads: [],
            edits: [],
            tools: [{ tool: "read", calls: 1 }],
          },
        ],
        absences: [{ reason: "no-readable-store", harness: "claude-code", sessions: 1 }],
      },
    });
    expect(collectRetro(collectDeps(fixture)).ok).toBe(true);
    const read = fixture.sidecar.read();
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    const contextRecords = read.value.records.filter((record) => record.source === "context-trace");
    expect(contextRecords).toHaveLength(2);
    expect(
      contextRecords.some(
        (record) => record.payloadSchemaId === RETRO_PAYLOAD_SCHEMAS.contextTraceAbsent,
      ),
    ).toBe(true);
    const absent = contextRecords.find(
      (record) => record.payloadSchemaId === RETRO_PAYLOAD_SCHEMAS.contextTraceAbsent,
    );
    expect(absent?.payloadRefs).toContain("context:state:absent");
    expect(absent?.payloadRefs).toContain("context:code:context.trace-absent");
    expect(absent?.payloadRefs).not.toContain("context:reads-total:0");

    const report = reportRetro(reportDeps(fixture));
    expect(report.ok).toBe(true);
    if (!report.ok) return;
    if (!("findings" in report.data)) throw new Error("not a report");
    for (const record of contextRecords) {
      expect(report.data.evidenceRefs).toContain(record.traceId);
    }
  });

  test("collect without readContext leaves old fixtures with no context record or consumed source", () => {
    const fixture = collected(presentEvidence);
    const read = fixture.sidecar.read();
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.value.records.some((record) => record.source === "context-trace")).toBe(false);
    const report = reportRetro(reportDeps(fixture));
    expect(report.ok).toBe(true);
    if (!report.ok) return;
    if (!("findings" in report.data)) throw new Error("not a report");
    expect(Object.keys(report.data).sort()).toEqual([
      "evidenceRefs",
      "findings",
      "followThrough",
      "level",
      "spend",
    ]);
  });
});

const seedCompactionChange = (fixture: RetroFixture, changeRef: string): void => {
  fixture.scriptDeliveryChanges([change(changeRef)]);
  fixture.scriptAudit(auditOutcome({ records: [auditRecord({ runId: `audit-${changeRef}` })] }));
  fixture.scriptStateFamilies(changeRef, {
    transitions: [transitionRecord({ changeRef })],
    closeouts: [{ outcome: "complete" }],
    telemetry: [],
  });
  fixture.scriptNotes(changeRef, { retroNotes: [] });
};

const compactionTelemetryRecord = (
  changeRef: string,
  reason: CompactionTelemetryRecord["reason"],
  outcome: CompactionTelemetryRecord["outcome"],
): CompactionTelemetryRecord => ({
  schemaVersion: "delivery.compaction.telemetry.v1",
  changeRef,
  reason,
  outcome,
  currentTokens: 230_000,
  softLimit: 220_000,
  occurredAt: "2026-11-06T09:00:00Z",
});

const compactionPayloadRefs = (record: { readonly payloadRefs: readonly string[] }): string[] =>
  record.payloadRefs.filter((ref) => ref.startsWith("compaction:"));

describe("GH-566 TC-06 compaction-telemetry ninth evidence source", () => {
  test("compaction telemetry joins ninth after context-trace with its declared schemas", () => {
    expect([...RETRO_EVIDENCE_SOURCES].slice(DELIVERED_SOURCES.length)).toEqual([
      "context-trace",
      "compaction-telemetry",
    ]);
    expect(RETRO_PAYLOAD_SCHEMAS.compactionTelemetry).toBe(
      "delivery.retro.compaction-telemetry.v1",
    );
    expect(RETRO_PAYLOAD_SCHEMAS.compactionTelemetryAbsent).toBe(
      "delivery.retro.compaction-telemetry-absent.v1",
    );
    expect(RETRO_COMPACTION_TELEMETRY_SUMMARY_SCHEMA).toBe("compaction-telemetry.v1");
    expect(RETRO_COMPACTION_ABSENT_CODE).toBe("compaction.telemetry-absent");
    expect([...RETRO_COMPACTION_ABSENT_REASONS]).toEqual([
      "state-root-missing",
      "no-records",
      "unreadable",
    ]);
  });

  test("collect with the production telemetry reader appends one present record cited by report evidenceRefs", () => {
    const fixture = makeRetroDir("compaction-present");
    const changeRef = "GH-566";
    seedCompactionChange(fixture, changeRef);
    const store = createNodeCompactionTelemetryStore(fixture.stateDirectory, changeRef);
    for (const record of [
      compactionTelemetryRecord(changeRef, "phase-boundary", "directive"),
      compactionTelemetryRecord(changeRef, "phase-boundary", "port-invoked"),
      compactionTelemetryRecord(changeRef, "workflow-boundary", "directive"),
      compactionTelemetryRecord(changeRef, "review-boundary", "port-invoked"),
    ]) {
      expect(store.append(record).ok).toBe(true);
    }
    fixture.scriptCompaction(
      changeRef,
      readProductionCompactionTelemetry(fixture.stateDirectory, changeRef),
    );
    expect(collectRetro(collectDeps(fixture)).ok).toBe(true);
    expect(fixture.compactionReads).toEqual([changeRef]);

    const read = fixture.sidecar.read();
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    const records = read.value.records.filter((record) => record.source === "compaction-telemetry");
    expect(records).toHaveLength(1);
    const record = records[0];
    if (record === undefined) throw new Error("compaction record missing");
    expect(record.payloadSchemaId).toBe(RETRO_PAYLOAD_SCHEMAS.compactionTelemetry);
    expect(compactionPayloadRefs(record)).toEqual([
      "compaction:schema:compaction-telemetry.v1",
      "compaction:records:4",
      "compaction:total:evaluated:4:directives:2:invocations:2",
      "compaction:boundary:phase-boundary:evaluated:2:directives:1:invocations:1",
      "compaction:boundary:workflow-boundary:evaluated:1:directives:1:invocations:0",
      "compaction:boundary:review-boundary:evaluated:1:directives:0:invocations:1",
    ]);

    const registry = readRetroRegistry(fixture.store);
    expect(registry.ok).toBe(true);
    if (registry.ok) {
      const runs = readRetroRuns(registry.value);
      const consumed = runs[runs.length - 1]?.consumed ?? [];
      expect(consumed.find((entry) => entry.source === "compaction-telemetry")).toEqual({
        source: "compaction-telemetry",
        verified: true,
        records: 1,
        truncated: false,
      });
    }

    const report = reportRetro(reportDeps(fixture));
    expect(report.ok).toBe(true);
    if (!report.ok) return;
    if (!("findings" in report.data)) throw new Error("not a report");
    expect(report.data.evidenceRefs).toContain(record.traceId);
  });

  test("without the readCompactionTelemetry seam no compaction record or consumed source appears", () => {
    const fixture = collected(presentEvidence);
    const read = fixture.sidecar.read();
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.value.records.some((record) => record.source === "compaction-telemetry")).toBe(
      false,
    );
    const registry = readRetroRegistry(fixture.store);
    expect(registry.ok).toBe(true);
    if (registry.ok) {
      const runs = readRetroRuns(registry.value);
      const consumed = runs[runs.length - 1]?.consumed ?? [];
      expect(consumed.some((entry) => entry.source === "compaction-telemetry")).toBe(false);
    }
    const report = reportRetro(reportDeps(fixture));
    expect(report.ok).toBe(true);
    if (!report.ok) return;
    if (!("findings" in report.data)) throw new Error("not a report");
    expect(Object.keys(report.data).sort()).toEqual([
      "evidenceRefs",
      "findings",
      "followThrough",
      "level",
      "spend",
    ]);
  });
});

describe("GH-566 TC-07 compaction-telemetry classified absence and trigger-only counts", () => {
  type AbsentCase = {
    readonly label: string;
    readonly reason: string;
    readonly prepare: (fixture: RetroFixture, changeRef: string) => string;
  };

  const absentCases: readonly AbsentCase[] = [
    {
      label: "state-root-missing",
      reason: "state-root-missing",
      prepare: (fixture) => join(fixture.root, "missing-state-root"),
    },
    {
      label: "missing-file",
      reason: "no-records",
      prepare: (fixture) => fixture.stateDirectory,
    },
    {
      label: "empty-file",
      reason: "no-records",
      prepare: (fixture, changeRef) => {
        const path = compactionTelemetryFilePath(fixture.stateDirectory, changeRef);
        mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
        writeFileSync(path, "", { encoding: "utf8", mode: 0o600 });
        return fixture.stateDirectory;
      },
    },
    {
      label: "malformed-only",
      reason: "no-records",
      prepare: (fixture, changeRef) => {
        const path = compactionTelemetryFilePath(fixture.stateDirectory, changeRef);
        mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
        writeFileSync(path, '{not-json}\n{"schemaVersion":"delivery.compaction.telemetry.v1"}\n', {
          encoding: "utf8",
          mode: 0o600,
        });
        return fixture.stateDirectory;
      },
    },
    {
      label: "unreadable",
      reason: "unreadable",
      prepare: (fixture, changeRef) => {
        const path = compactionTelemetryFilePath(fixture.stateDirectory, changeRef);
        mkdirSync(path, { recursive: true, mode: 0o700 });
        return fixture.stateDirectory;
      },
    },
  ];

  for (const absentCase of absentCases) {
    test(`${absentCase.label} classifies as ${absentCase.reason} and appends the absent record`, () => {
      const fixture = makeRetroDir(`compaction-absent-${absentCase.label}`);
      const changeRef = "GH-567";
      seedCompactionChange(fixture, changeRef);
      const stateRoot = absentCase.prepare(fixture, changeRef);
      const classification = readProductionCompactionTelemetry(stateRoot, changeRef);
      expect(classification).toEqual({ state: "absent", reason: absentCase.reason });
      fixture.scriptCompaction(changeRef, classification);
      expect(collectRetro(collectDeps(fixture)).ok).toBe(true);

      const read = fixture.sidecar.read();
      expect(read.ok).toBe(true);
      if (!read.ok) return;
      const records = read.value.records.filter(
        (record) => record.source === "compaction-telemetry",
      );
      expect(records).toHaveLength(1);
      const record = records[0];
      if (record === undefined) throw new Error("compaction absent record missing");
      expect(record.payloadSchemaId).toBe(RETRO_PAYLOAD_SCHEMAS.compactionTelemetryAbsent);
      expect(compactionPayloadRefs(record)).toEqual([
        "compaction:state:absent",
        "compaction:code:compaction.telemetry-absent",
        `compaction:reason:${absentCase.reason}`,
      ]);
      expect(compactionPayloadRefs(record).some((ref) => ref.startsWith("compaction:total"))).toBe(
        false,
      );
      expect(
        compactionPayloadRefs(record).some((ref) => ref.startsWith("compaction:boundary")),
      ).toBe(false);
      expect(compactionPayloadRefs(record)).not.toContain("compaction:records:0");

      const report = reportRetro(reportDeps(fixture));
      expect(report.ok).toBe(true);
      if (!report.ok) return;
      if (!("findings" in report.data)) throw new Error("not a report");
      expect(report.data.evidenceRefs).toContain(record.traceId);
    });
  }

  test("present counts derive only from recorded directive and port-invoked trigger records", () => {
    const fixture = makeRetroDir("compaction-trigger-only");
    const changeRef = "GH-567";
    seedCompactionChange(fixture, changeRef);
    fixture.scriptCompaction(changeRef, {
      state: "present",
      records: [
        compactionTelemetryRecord(changeRef, "phase-boundary", "directive"),
        compactionTelemetryRecord(changeRef, "phase-boundary", "directive"),
        compactionTelemetryRecord(changeRef, "workflow-boundary", "port-invoked"),
      ],
    });
    expect(collectRetro(collectDeps(fixture)).ok).toBe(true);
    const read = fixture.sidecar.read();
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    const records = read.value.records.filter((record) => record.source === "compaction-telemetry");
    expect(records).toHaveLength(1);
    const record = records[0];
    if (record === undefined) throw new Error("compaction record missing");
    expect(record.payloadSchemaId).toBe(RETRO_PAYLOAD_SCHEMAS.compactionTelemetry);
    expect(compactionPayloadRefs(record)).toEqual([
      "compaction:schema:compaction-telemetry.v1",
      "compaction:records:3",
      "compaction:total:evaluated:3:directives:2:invocations:1",
      "compaction:boundary:phase-boundary:evaluated:2:directives:2:invocations:0",
      "compaction:boundary:workflow-boundary:evaluated:1:directives:0:invocations:1",
      "compaction:boundary:review-boundary:evaluated:0:directives:0:invocations:0",
    ]);
    expect(
      compactionPayloadRefs(record)
        .filter((ref) => ref.startsWith("compaction:boundary:"))
        .map((ref) => ref.split(":")[2]),
    ).toEqual([...COMPACTION_BOUNDARY_REASONS]);
  });
});

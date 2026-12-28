/**
 * TC-RETRO-001 / TC-RETRO-007 / TC-RETRO-057 (contract halves) — the retro
 * vocabulary is declaration-only, closed, and carries the spec field sets.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import {
  CONTEXT_BUNDLE_MANDATORY_SECTIONS,
  CONTEXT_BUNDLE_ROLES,
  RETRO_ACTION_CLOSURE_RECORD_KIND,
  RETRO_ACTION_RECORD_KIND,
  RETRO_ACTION_REGISTRY_BOUNDARY_DECLARATION,
  RETRO_CHAIN_ANCHOR,
  RETRO_CHAIN_KEY_BYTES,
  RETRO_CHAIN_KEY_PAYLOAD_SCHEMA,
  RETRO_CHAIN_VALUE_HEX_LENGTH,
  RETRO_COMPACTION_ABSENT_CODE,
  RETRO_COMPACTION_ABSENT_REASONS,
  RETRO_COMPACTION_TELEMETRY_SUMMARY_SCHEMA,
  RETRO_CONTEXT_ABSENT_CODE,
  RETRO_CONTEXT_ABSENT_REASONS,
  RETRO_CONTEXT_BUNDLE_ROLE_BY_AGENT,
  RETRO_CONTEXT_PATH_CLASSES,
  RETRO_CONTEXT_ROLE_BY_AGENT,
  RETRO_CONTEXT_TRACE_MAX_READ_PATHS,
  RETRO_CONTEXT_TRACE_MAX_TURNS,
  RETRO_CONTEXT_TRACE_SHARE_DECIMALS,
  RETRO_CONTEXT_TRACE_SUMMARY_SCHEMA,
  RETRO_CONTEXT_TRACE_TOP_PATHS,
  RETRO_DEFAULT_LEVEL,
  RETRO_ERROR_CODES,
  RETRO_EVIDENCE_FIELDS,
  RETRO_EVIDENCE_PAYLOAD_SCHEMA,
  RETRO_EVIDENCE_RECORD_KIND,
  RETRO_EVIDENCE_SOURCES,
  RETRO_EXPORT_MAX_LIMIT,
  RETRO_EXPORT_SCHEMA,
  RETRO_FINDING_KINDS,
  RETRO_FOLLOW_THROUGH_VERDICTS,
  RETRO_IMPLEMENTED_LEVELS,
  RETRO_LEVEL_NAMES,
  RETRO_LEVEL_OWNING_STORIES,
  RETRO_LEVEL_RECORD_KIND,
  RETRO_LEVEL_STATUSES,
  RETRO_LEVELS,
  RETRO_MODES,
  RETRO_PAYLOAD_SCHEMAS,
  RETRO_REGISTRY_BOUNDARY_DECLARATION,
  RETRO_REPORT_SCHEMA,
  RETRO_RUN_RECORD_KIND,
  RETRO_SCOPE_KINDS,
  RETRO_TARGET_ORDER,
  RETRO_TRIGGER_KINDS,
  RETRO_TRIGGER_RECORD_KIND,
  RETRO_TRUTH_CHECKS,
  retroChainKeyArtifactName,
  retroChainKeyPath,
  retroEvidenceArtifactName,
  retroEvidencePath,
} from "../../packages/core/src/contracts/index";

const ROOT = process.cwd();
const MODULE = "packages/core/src/contracts/retro.ts";

const sourceOf = (): ts.SourceFile =>
  ts.createSourceFile(
    MODULE,
    readFileSync(join(ROOT, MODULE), "utf8"),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );

const fieldNames = (source: ts.SourceFile, typeName: string): string[] => {
  for (const statement of source.statements) {
    if (!ts.isTypeAliasDeclaration(statement) || statement.name.text !== typeName) continue;
    if (!ts.isTypeLiteralNode(statement.type)) return [];
    return statement.type.members
      .filter(ts.isPropertySignature)
      .map((member) => (ts.isIdentifier(member.name) ? member.name.text : member.name.getText()));
  }
  return [];
};

const distinct = (values: readonly string[]): boolean => new Set(values).size === values.length;

describe("TC-RETRO-001 contract vocabulary and data-only shapes", () => {
  test("the module is declaration-only (types, imports, and as-const data)", () => {
    const source = sourceOf();
    const allowed = new Set([
      ts.SyntaxKind.TypeAliasDeclaration,
      ts.SyntaxKind.InterfaceDeclaration,
      ts.SyntaxKind.ImportDeclaration,
      ts.SyntaxKind.ExportDeclaration,
      ts.SyntaxKind.VariableStatement,
      ts.SyntaxKind.EndOfFileToken,
    ]);
    const unexpected = source.statements
      .filter((statement) => !allowed.has(statement.kind))
      .map((statement) => ts.SyntaxKind[statement.kind]);
    expect(unexpected).toEqual([]);
  });

  test("closed vocabularies are non-empty, exact, and duplicate-free", () => {
    expect(RETRO_LEVEL_NAMES).toEqual([
      "change",
      "session",
      "incident",
      "window",
      "project",
      "fleet",
    ]);
    expect(RETRO_LEVEL_STATUSES).toEqual(["implemented", "declared"]);
    expect(RETRO_MODES).toEqual(["collect", "report"]);
    expect(RETRO_FINDING_KINDS).toEqual([
      "retro-note",
      "collector-finding",
      "truth-check",
      "tamper-flag",
      "malformed-entry",
      "verified-empty",
    ]);
    expect(RETRO_FOLLOW_THROUGH_VERDICTS).toEqual(["verified", "unverified", "unknown"]);
    expect(RETRO_TRIGGER_KINDS).toEqual(["schedule", "event", "lifecycle"]);
    expect(RETRO_TRUTH_CHECKS).toEqual(["C-01", "C-02", "C-03", "C-04", "C-05"]);
    for (const vocabulary of [
      RETRO_LEVEL_NAMES,
      RETRO_LEVEL_STATUSES,
      RETRO_MODES,
      RETRO_FINDING_KINDS,
      RETRO_FOLLOW_THROUGH_VERDICTS,
      RETRO_TRIGGER_KINDS,
      RETRO_TRUTH_CHECKS,
    ]) {
      expect(vocabulary.length).toBeGreaterThan(0);
      expect(distinct(vocabulary)).toBe(true);
    }
  });

  test("six levels are declared with exactly one implemented", () => {
    expect(RETRO_LEVELS).toHaveLength(6);
    expect(RETRO_LEVELS.map((level) => level.name)).toEqual([...RETRO_LEVEL_NAMES]);
    expect(RETRO_LEVELS.map((level) => level.id)).toEqual(["R1", "R2", "R3", "R4", "R5", "R6"]);
    expect(
      RETRO_LEVELS.filter((level) => level.status === "implemented").map((l) => l.name),
    ).toEqual(["change"]);
    expect([...RETRO_IMPLEMENTED_LEVELS]).toEqual(["change"]);
    expect(RETRO_DEFAULT_LEVEL).toBe("change");
    for (const level of RETRO_LEVELS) {
      expect(RETRO_SCOPE_KINDS).toContain(level.scopeKind);
      expect(RETRO_TRIGGER_KINDS).toContain(level.trigger.kind);
      expect(level.trigger.kind === "schedule" ? level.trigger.cadence : "x").toBeTruthy();
      expect(RETRO_LEVEL_OWNING_STORIES[level.name].length).toBeGreaterThan(0);
    }
    for (const level of ["session", "incident", "window", "project"] as const) {
      expect(RETRO_LEVEL_OWNING_STORIES[level]).toBe("M2-S3 (ceremony runner)");
    }
    expect(RETRO_LEVEL_OWNING_STORIES.fleet).toBe("post-M4 fleet retro (unscheduled)");
  });

  test("record shapes carry the spec field sets", () => {
    const source = sourceOf();
    expect(fieldNames(source, "RetroEvidenceRecord")).toEqual([...RETRO_EVIDENCE_FIELDS]);
    expect(fieldNames(source, "RetroChainVerdict")).toEqual(
      expect.arrayContaining(["verified", "records", "breaks", "anchor", "affectedDomain"]),
    );
    expect(fieldNames(source, "RetroRunRecord")).toEqual(
      expect.arrayContaining([
        "schemaId",
        "runId",
        "level",
        "mode",
        "scope",
        "counts",
        "consumed",
        "truth",
      ]),
    );
    expect(fieldNames(source, "RetroReportData")).toEqual([
      "level",
      "findings",
      "followThrough",
      "evidenceRefs",
      "spend",
      "heldLandings",
      "heldLandingsOmitted",
      "landingShadow",
      "landingShadowOmitted",
      "landingShadowCounts",
      "context",
    ]);
    expect(fieldNames(source, "RetroHeldLandingEntry")).toEqual([
      "ref",
      "headSha",
      "heldSince",
      "ageMs",
      "failureClass",
      "failingChecks",
      "status",
      "wakeQuestionId",
    ]);
    expect(fieldNames(source, "RetroExportBundle")).toEqual(
      expect.arrayContaining(["schemaId", "limit", "truncated", "chain", "records"]),
    );
    expect(fieldNames(source, "RetroLevelRecord")).toEqual(
      expect.arrayContaining(["name", "levelId", "scopeKind", "trigger", "status"]),
    );
    expect(fieldNames(source, "RetroTriggerRecord")).toEqual(
      expect.arrayContaining(["name", "kind", "cadence", "owningBinding"]),
    );
    expect(fieldNames(source, "RetroRunCounts")).toEqual([
      "collected",
      "malformed",
      "skippedSource",
    ]);
  });

  test("report and export schema identities are distinct contract constants", () => {
    expect(RETRO_REPORT_SCHEMA).toBe("delivery.retro.report.v1");
    expect(RETRO_EXPORT_SCHEMA).toBe("delivery.retro.export.v1");
    expect(RETRO_REPORT_SCHEMA).not.toBe(RETRO_EXPORT_SCHEMA);
    const source = readFileSync(join(ROOT, MODULE), "utf8");
    expect(source).not.toContain("reportSchemaId:");
    expect(source).not.toContain("schemaVersion: RETRO_REPORT_SCHEMA");
  });

  test("the three registry record kinds are exact and distinct", () => {
    expect(RETRO_REGISTRY_BOUNDARY_DECLARATION.kinds.map((kind) => kind.kind)).toEqual([
      RETRO_LEVEL_RECORD_KIND,
      RETRO_RUN_RECORD_KIND,
      RETRO_TRIGGER_RECORD_KIND,
    ]);
    expect(RETRO_LEVEL_RECORD_KIND).toBe("retro.level");
    expect(RETRO_RUN_RECORD_KIND).toBe("retro.run");
    expect(RETRO_TRIGGER_RECORD_KIND).toBe("retro.trigger");
    expect(RETRO_REGISTRY_BOUNDARY_DECLARATION.kinds).toHaveLength(3);
  });

  test("the four retro codes are declared exactly once and the audit read outcome is consumed", () => {
    expect(RETRO_ERROR_CODES).toEqual([
      "retro.evidence.malformed-entry",
      "retro.evidence.tamper-flagged",
      "retro.truth.vacuous-run",
      "retro.evidence.denied",
    ]);
    expect(distinct(RETRO_ERROR_CODES)).toBe(true);
    const source = readFileSync(join(ROOT, MODULE), "utf8");
    expect(source).toContain('from "./audit.js"');
    expect(source).toContain("AuditReadOutcome");
    expect(source).not.toContain("export type AuditReadOutcome");
    expect(source).not.toContain("export interface AuditReadOutcome");
  });

  test("chain constants are pinned and the artifact families are distinct", () => {
    expect(RETRO_CHAIN_ANCHOR).toBe("retro.chain.anchor.v1");
    expect(RETRO_CHAIN_VALUE_HEX_LENGTH).toBe(64);
    expect(RETRO_CHAIN_KEY_BYTES).toBe(32);
    expect(RETRO_CHAIN_KEY_PAYLOAD_SCHEMA).toBe("delivery.retro.chain-key.v1");
    expect(RETRO_EVIDENCE_RECORD_KIND).toBe("retro.evidence");
    expect(RETRO_EVIDENCE_PAYLOAD_SCHEMA).toBe("delivery.retro.evidence.v1");
    expect(RETRO_PAYLOAD_SCHEMAS.finding).toBe("delivery.retro.finding.v1");
    expect(RETRO_PAYLOAD_SCHEMAS.verifiedEmpty).toBe("delivery.retro.verified-empty.v1");
    expect(retroEvidenceArtifactName("workspace-a")).toBe("retro-evidence.workspace-a.jsonl");
    expect(retroChainKeyArtifactName("workspace-a")).toBe("chain-key.retro.workspace-a.json");
    expect(retroEvidencePath("/state", "workspace-a")).toBe(
      "/state/retro-evidence.workspace-a.jsonl",
    );
    expect(retroChainKeyPath("/state", "workspace-a")).toBe(
      "/state/chain-key.retro.workspace-a.json",
    );
    expect(retroChainKeyArtifactName("workspace-a")).not.toBe("chain-key.workspace-a.json");
  });

  test("declared bounds and the target ordering are pinned data", () => {
    expect(RETRO_EXPORT_MAX_LIMIT).toBe(1000);
    expect(RETRO_TARGET_ORDER).toBe("completion-desc-ref-asc");
  });
});

describe("TC-ACTION-034 the action boundary is an additive sibling", () => {
  test("the delivered boundary keeps exactly three kinds while the sibling declares two", () => {
    expect(RETRO_REGISTRY_BOUNDARY_DECLARATION.kinds).toHaveLength(3);
    expect(RETRO_ACTION_REGISTRY_BOUNDARY_DECLARATION.kinds.map((kind) => kind.kind)).toEqual([
      RETRO_ACTION_RECORD_KIND,
      RETRO_ACTION_CLOSURE_RECORD_KIND,
    ]);
    expect(RETRO_ACTION_RECORD_KIND).toBe("retro.action");
    expect(RETRO_ACTION_CLOSURE_RECORD_KIND).toBe("retro.action-closure");
  });

  test("the sibling's scope is disjoint from the delivered registry's record kinds", () => {
    const delivered = new Set(RETRO_REGISTRY_BOUNDARY_DECLARATION.kinds.map((kind) => kind.kind));
    for (const kind of RETRO_ACTION_REGISTRY_BOUNDARY_DECLARATION.kinds) {
      expect(delivered.has(kind.kind)).toBe(false);
      expect(kind.payloadSchema?.startsWith("delivery.retro.")).toBe(true);
    }
    expect(RETRO_ACTION_REGISTRY_BOUNDARY_DECLARATION.recordKeyPrefix).toBe("retro.action");
  });
});

describe("TC-RETRO-001 GH-556 context trace contract vocabulary", () => {
  test("RETRO_EVIDENCE_SOURCES keeps the seven delivered sources and appends context-trace eighth and compaction-telemetry ninth", () => {
    expect([...RETRO_EVIDENCE_SOURCES]).toEqual([
      "audit-ledger",
      "phase-transitions",
      "closeout-outcomes",
      "commit-telemetry",
      "pm-notes",
      "memory-audit",
      "spend-telemetry",
      "context-trace",
      "compaction-telemetry",
    ]);
    expect(distinct(RETRO_EVIDENCE_SOURCES)).toBe(true);
  });

  test("RETRO_PAYLOAD_SCHEMAS adds both context schemas without altering delivered ids", () => {
    expect(RETRO_PAYLOAD_SCHEMAS.phaseTransition).toBe("delivery.retro.phase-transition.v1");
    expect(RETRO_PAYLOAD_SCHEMAS.closeoutOutcome).toBe("delivery.retro.closeout-outcome.v1");
    expect(RETRO_PAYLOAD_SCHEMAS.commitTelemetry).toBe("delivery.retro.commit-telemetry.v1");
    expect(RETRO_PAYLOAD_SCHEMAS.retroNote).toBe("delivery.retro.retro-note.v1");
    expect(RETRO_PAYLOAD_SCHEMAS.finding).toBe("delivery.retro.finding.v1");
    expect(RETRO_PAYLOAD_SCHEMAS.verifiedEmpty).toBe("delivery.retro.verified-empty.v1");
    expect(RETRO_PAYLOAD_SCHEMAS.auditOrphan).toBe("delivery.retro.audit-orphan.v1");
    expect(RETRO_PAYLOAD_SCHEMAS.auditChain).toBe("delivery.retro.audit-chain.v1");
    expect(RETRO_PAYLOAD_SCHEMAS.followThrough).toBe("delivery.retro.follow-through.v1");
    expect(RETRO_PAYLOAD_SCHEMAS.memoryAudit).toBe("delivery.retro.memory-audit.v1");
    expect(RETRO_PAYLOAD_SCHEMAS.spendTelemetry).toBe("delivery.retro.spend-telemetry.v1");
    expect(RETRO_PAYLOAD_SCHEMAS.contextTrace).toBe("delivery.retro.context-trace.v1");
    expect(RETRO_PAYLOAD_SCHEMAS.contextTraceAbsent).toBe("delivery.retro.context-trace-absent.v1");
  });

  test("closed context constants, path classes and absence reasons are exact", () => {
    expect(RETRO_CONTEXT_TRACE_SUMMARY_SCHEMA).toBe("context-trace.v1");
    expect(RETRO_CONTEXT_TRACE_MAX_READ_PATHS).toBe(50);
    expect(RETRO_CONTEXT_TRACE_TOP_PATHS).toBe(5);
    expect(RETRO_CONTEXT_TRACE_MAX_TURNS).toBe(512);
    expect(RETRO_CONTEXT_TRACE_SHARE_DECIMALS).toBe(4);
    expect(RETRO_CONTEXT_ABSENT_CODE).toBe("context.trace-absent");
    expect([...RETRO_CONTEXT_PATH_CLASSES]).toEqual([
      "repository-file",
      "change-folder",
      "documentation",
      "configuration",
      "outside-declared-directories",
    ]);
    expect([...RETRO_CONTEXT_ABSENT_REASONS]).toEqual([
      "no-session-identity",
      "no-readable-store",
      "unreadable-store",
      "no-tool-source",
    ]);
    for (const vocabulary of [RETRO_CONTEXT_PATH_CLASSES, RETRO_CONTEXT_ABSENT_REASONS]) {
      expect(vocabulary.length).toBeGreaterThan(0);
      expect(distinct(vocabulary)).toBe(true);
    }
  });

  test("role and bundle-role maps are closed and exact", () => {
    const roster = [
      "acceptance-author",
      "bootstrapper",
      "ceo",
      "ceo-assistant",
      "coder",
      "committer",
      "contract-author",
      "decision-advisor",
      "decision-critic",
      "designer",
      "doc-syncer",
      "editor",
      "external-researcher",
      "fixer",
      "image-generator",
      "image-reviewer",
      "meeting-organizer",
      "pm",
      "pr-manager",
      "readiness-reviewer",
      "review-feedback-applier",
      "reviewer",
      "runner",
      "toolsmith",
    ];
    expect(Object.keys(RETRO_CONTEXT_ROLE_BY_AGENT).sort()).toEqual([...roster].sort());
    expect(roster).toHaveLength(24);
    for (const agent of roster) {
      expect(RETRO_CONTEXT_ROLE_BY_AGENT[agent as keyof typeof RETRO_CONTEXT_ROLE_BY_AGENT]).toBe(
        agent,
      );
    }
    const expectedBundleKeys = [...CONTEXT_BUNDLE_ROLES, "readiness-reviewer"].sort();
    expect(Object.keys(RETRO_CONTEXT_BUNDLE_ROLE_BY_AGENT).sort()).toEqual(expectedBundleKeys);
    expect(CONTEXT_BUNDLE_ROLES).toHaveLength(10);
    for (const role of CONTEXT_BUNDLE_ROLES) {
      expect(
        RETRO_CONTEXT_BUNDLE_ROLE_BY_AGENT[role as keyof typeof RETRO_CONTEXT_BUNDLE_ROLE_BY_AGENT],
      ).toBe(role);
    }
    expect(RETRO_CONTEXT_BUNDLE_ROLE_BY_AGENT["readiness-reviewer"]).toBe("pre-code-reader");
    expect(Object.keys(CONTEXT_BUNDLE_MANDATORY_SECTIONS).sort()).toEqual(
      [...CONTEXT_BUNDLE_ROLES].sort(),
    );
  });

  test("context summary, absent, role report and context report shapes are closed data-only declarations", () => {
    const source = sourceOf();
    expect(fieldNames(source, "RetroContextTraceSummary")).toEqual([
      "sessionId",
      "changeRef",
      "harness",
      "role",
      "model",
      "turns",
      "firstWriteTurn",
      "sessionStartedAt",
      "readsTotal",
      "reads",
      "readPathsOmitted",
      "searches",
      "unclassified",
      "trackerReads",
      "edits",
      "tools",
    ]);
    expect(fieldNames(source, "RetroContextTraceAbsent")).toEqual([
      "state",
      "code",
      "reason",
      "harness",
      "sessions",
    ]);
    expect(fieldNames(source, "RetroContextRoleReport")).toEqual([
      "role",
      "sessions",
      "turnsBeforeFirstWrite",
      "mostReadPaths",
      "readsTotal",
      "searches",
      "searchShare",
      "edits",
      "repeatSessions",
      "repeatSessionReads",
      "alreadyReadReads",
      "alreadyReadShare",
      "bundleComparison",
      "unservedPaths",
    ]);
    expect(fieldNames(source, "RetroContextReport")).toEqual(["roles", "absent", "changes"]);
    expect(fieldNames(source, "RetroContextReadEntry")).toEqual(["pathClass", "path", "count"]);
    expect(fieldNames(source, "RetroContextEditEntry")).toEqual([
      "pathClass",
      "path",
      "added",
      "removed",
    ]);
  });

  test("context contract exports are re-exported from the contracts index", () => {
    const index = readFileSync(join(ROOT, "packages/core/src/contracts/index.ts"), "utf8");
    for (const name of [
      "RETRO_CONTEXT_TRACE_SUMMARY_SCHEMA",
      "RETRO_CONTEXT_TRACE_MAX_READ_PATHS",
      "RETRO_CONTEXT_TRACE_TOP_PATHS",
      "RETRO_CONTEXT_TRACE_MAX_TURNS",
      "RETRO_CONTEXT_TRACE_SHARE_DECIMALS",
      "RETRO_CONTEXT_PATH_CLASSES",
      "RETRO_CONTEXT_ABSENT_REASONS",
      "RETRO_CONTEXT_ABSENT_CODE",
      "RETRO_CONTEXT_ROLE_BY_AGENT",
      "RETRO_CONTEXT_BUNDLE_ROLE_BY_AGENT",
      "type RetroContextTraceSummary",
      "type RetroContextTraceAbsent",
      "type RetroContextRoleReport",
      "type RetroContextReport",
    ]) {
      expect(index).toContain(name);
    }
  });
});

describe("GH-566 TC-11 compaction telemetry contract vocabulary", () => {
  test("RETRO_EVIDENCE_SOURCES appends compaction-telemetry ninth after context-trace", () => {
    expect(RETRO_EVIDENCE_SOURCES).toHaveLength(9);
    expect([...RETRO_EVIDENCE_SOURCES].slice(-2)).toEqual([
      "context-trace",
      "compaction-telemetry",
    ]);
    expect(RETRO_EVIDENCE_SOURCES[7]).toBe("context-trace");
    expect(RETRO_EVIDENCE_SOURCES[8]).toBe("compaction-telemetry");
    expect(distinct(RETRO_EVIDENCE_SOURCES)).toBe(true);
  });

  test("compaction schemas, summary schema, absence code and reasons are exact", () => {
    expect(RETRO_PAYLOAD_SCHEMAS.phaseTransition).toBe("delivery.retro.phase-transition.v1");
    expect(RETRO_PAYLOAD_SCHEMAS.closeoutOutcome).toBe("delivery.retro.closeout-outcome.v1");
    expect(RETRO_PAYLOAD_SCHEMAS.commitTelemetry).toBe("delivery.retro.commit-telemetry.v1");
    expect(RETRO_PAYLOAD_SCHEMAS.retroNote).toBe("delivery.retro.retro-note.v1");
    expect(RETRO_PAYLOAD_SCHEMAS.contextTrace).toBe("delivery.retro.context-trace.v1");
    expect(RETRO_PAYLOAD_SCHEMAS.contextTraceAbsent).toBe("delivery.retro.context-trace-absent.v1");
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
    expect(distinct(RETRO_COMPACTION_ABSENT_REASONS)).toBe(true);
  });

  test("compaction contract exports are re-exported from the contracts index", () => {
    const index = readFileSync(join(ROOT, "packages/core/src/contracts/index.ts"), "utf8");
    for (const name of [
      "RETRO_COMPACTION_TELEMETRY_SUMMARY_SCHEMA",
      "RETRO_COMPACTION_ABSENT_CODE",
      "RETRO_COMPACTION_ABSENT_REASONS",
      "type RetroCompactionAbsentReason",
      "type RetroCompactionTelemetryRead",
    ]) {
      expect(index).toContain(name);
    }
  });
});

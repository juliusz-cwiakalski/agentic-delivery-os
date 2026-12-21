/**
 * TC-RETRO-064 — registered secrets never reach evidence, findings, reports, or
 * export bundles; the single serialization path is the only route out.
 */
import { describe, expect, test } from "bun:test";
import type {
  RetroContextPathClass,
  RetroContextReadEntry,
  RetroContextSessionTrace,
} from "../../packages/core/src/contracts/index";
import {
  classifyRetroContextPath,
  collectRetro,
  exportRetroEvidence,
  reportRetro,
} from "../../packages/core/src/domain/retro";
import {
  auditOutcome,
  auditRecord,
  collectDeps,
  exportDeps,
  makeRetroDir,
  NOW_MS,
  readSidecarBytes,
  reportDeps,
  runRetro,
  transitionRecord,
} from "../fixtures/retro/harness";

const CANARY = "planted-fake-secret-gh232";
const redact = (text: string): string => text.replaceAll(CANARY, "[redacted]");
const HOME_LEDGER_PATH = ["", "home", "user", ".jaiship-state", "state", "ledger.jsonl"].join("/");

describe("TC-RETRO-064 redaction across evidence, findings, report, and bundle", () => {
  test("zero canary survivors in any channel", () => {
    const fixture = makeRetroDir("privacy");
    fixture.scriptDeliveryChanges([
      {
        changeRef: "GH-232",
        completedAt: "2026-11-06T12:00:00Z",
        transitions: [transitionRecord({ changeRef: "GH-232" })],
      },
    ]);
    fixture.scriptAudit(auditOutcome({ records: [auditRecord()] }));
    fixture.scriptStateFamilies("GH-232", {
      transitions: [transitionRecord({ changeRef: "GH-232" })],
      closeouts: [{ outcome: "complete", note: CANARY }],
      telemetry: [],
    });
    fixture.scriptNotes("GH-232", { retroNotes: [`a note with ${CANARY}`] });
    expect(collectRetro(collectDeps(fixture, { redact })).ok).toBe(true);

    expect(readSidecarBytes(fixture).toString("utf8")).not.toContain(CANARY);
    const report = reportRetro(reportDeps(fixture));
    expect(report.ok).toBe(true);
    expect(JSON.stringify(report)).not.toContain(CANARY);

    const holder = exportDeps(fixture, "/temp/export.json", 10, { redact });
    expect(exportRetroEvidence(holder.deps).ok).toBe(true);
    expect(holder.written.content ?? "").not.toContain(CANARY);
  });

  test("the control proves the canary was present in the source", () => {
    const fixture = makeRetroDir("privacy-control");
    fixture.scriptDeliveryChanges([
      {
        changeRef: "GH-232",
        completedAt: "2026-11-06T12:00:00Z",
        transitions: [transitionRecord({ changeRef: "GH-232" })],
      },
    ]);
    fixture.scriptAudit(auditOutcome({ records: [auditRecord()] }));
    fixture.scriptStateFamilies("GH-232", {
      transitions: [transitionRecord({ changeRef: "GH-232" })],
      closeouts: [{ outcome: "complete", note: CANARY }],
      telemetry: [],
    });
    fixture.scriptNotes("GH-232", { retroNotes: [`a note with ${CANARY}`] });
    expect(collectRetro(collectDeps(fixture)).ok).toBe(true);
    expect(readSidecarBytes(fixture).toString("utf8")).toContain(CANARY);
  });
});

const contextTraceOf = (
  overrides: Partial<RetroContextSessionTrace> = {},
): RetroContextSessionTrace => ({
  sessionId: "session-vector",
  harness: "opencode",
  agent: "pm",
  model: "model-a",
  sessionStartedAt: NOW_MS - 1000,
  turns: 2,
  firstWriteTurn: null,
  readsTotal: 0,
  reads: [],
  readPathsOmitted: 0,
  searches: 0,
  unclassified: 0,
  trackerReads: [],
  edits: [],
  tools: [],
  ...overrides,
});

describe("GH-556 TC-05 path classification and context privacy", () => {
  test("AC-04 path vectors classify and normalize with outside paths omitted", () => {
    const vectors: readonly (readonly [string, RetroContextPathClass, string])[] = [
      ["packages/core/src/domain/retro.ts", "repository-file", "packages/core/src/domain/retro.ts"],
      [
        "doc/changes/2026-12/2026-12-21--GH-556--context-trace-retro-evidence-source/chg-GH-556-contract.yaml",
        "change-folder",
        "doc/changes/2026-12/2026-12-21--GH-556--context-trace-retro-evidence-source/chg-GH-556-contract.yaml",
      ],
      [
        "doc/spec/features/feature-retro-pipeline.md",
        "documentation",
        "doc/spec/features/feature-retro-pipeline.md",
      ],
      ["README.md", "documentation", "README.md"],
      [".jaiship/config.yaml", "configuration", ".jaiship/config.yaml"],
      [".github/workflows/ci.yml", "configuration", ".github/workflows/ci.yml"],
      [".changeset/config.json", "configuration", ".changeset/config.json"],
      ["schemas/contract.schema.json", "configuration", "schemas/contract.schema.json"],
      ["package.json", "configuration", "package.json"],
      ["tsconfig.json", "configuration", "tsconfig.json"],
      ["/repo/packages/cli/src/edge.ts", "repository-file", "packages/cli/src/edge.ts"],
    ];
    for (const [input, pathClass, path] of vectors) {
      const classified = classifyRetroContextPath(input, "/repo");
      expect(classified, input).toEqual({ pathClass, path });
    }
    for (const input of [
      "/etc/passwd",
      "~/secret.txt",
      "../../escape.ts",
      HOME_LEDGER_PATH,
    ]) {
      expect(classifyRetroContextPath(input, "/repo"), input).toEqual({
        pathClass: "outside-declared-directories",
      });
    }

    const fixture = makeRetroDir("privacy-vectors");
    fixture.scriptDeliveryChanges([
      {
        changeRef: "GH-556",
        completedAt: "2026-11-06T10:00:00Z",
        transitions: [transitionRecord({ changeRef: "GH-556" })],
      },
    ]);
    fixture.scriptAudit(auditOutcome({ records: [auditRecord({ runId: "audit-GH-556" })] }));
    fixture.scriptStateFamilies("GH-556", {
      transitions: [transitionRecord({ changeRef: "GH-556" })],
      closeouts: [{ outcome: "complete" }],
      telemetry: [],
    });
    fixture.scriptNotes("GH-556", { retroNotes: [] });
    const reads: readonly RetroContextReadEntry[] = [
      ...vectors.map(([input, pathClass]) => ({ pathClass, path: input, count: 1 })),
      { pathClass: "repository-file", path: "/etc/passwd", count: 1 },
      { pathClass: "repository-file", path: "~/secret.txt", count: 1 },
      { pathClass: "repository-file", path: "../../escape.ts", count: 1 },
      {
        pathClass: "repository-file",
        path: HOME_LEDGER_PATH,
        count: 1,
      },
    ];
    fixture.scriptContext("GH-556", {
      ok: true,
      value: {
        sessions: [
          contextTraceOf({
            reads,
            readsTotal: reads.length,
            edits: [
              { pathClass: "repository-file", path: "/tmp/outside-edit.ts", added: 1, removed: 1 },
              {
                pathClass: "repository-file",
                path: "packages/core/src/domain/retro.ts",
                added: 2,
                removed: 0,
              },
            ],
          }),
        ],
        absences: [],
      },
    });
    const result = collectRetro(collectDeps(fixture, { workspaceRoot: "/repo" }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const bytes = readSidecarBytes(fixture).toString("utf8");
    for (const forbidden of ["/etc/passwd", "~/secret.txt", "../../escape.ts", ".jaiship-state"]) {
      expect(bytes).not.toContain(forbidden);
    }
    const read = fixture.sidecar.read();
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    const refs = read.value.records
      .filter((record) => record.source === "context-trace")
      .flatMap((record) => record.payloadRefs);
    expect(refs).toContain("context:read:repository-file:1:packages%2Fcli%2Fsrc%2Fedge.ts");
    expect(refs).toContain("context:read:outside-declared-directories:4");
    expect(refs).toContain("context:edit:outside-declared-directories:1:1");
    expect(refs).toContain(
      "context:edit:repository-file:2:0:packages%2Fcore%2Fsrc%2Fdomain%2Fretro.ts",
    );
    expect(refs.some((ref) => ref.includes("outside-edit"))).toBe(false);
  });

  test("canaries in content, command, output, prompt and path never survive context channels", async () => {
    const fixture = makeRetroDir("privacy-context-canary");
    fixture.scriptDeliveryChanges([
      {
        changeRef: "GH-556",
        completedAt: "2026-11-06T10:00:00Z",
        transitions: [transitionRecord({ changeRef: "GH-556" })],
      },
    ]);
    fixture.scriptAudit(auditOutcome({ records: [auditRecord({ runId: "audit-GH-556" })] }));
    fixture.scriptStateFamilies("GH-556", {
      transitions: [transitionRecord({ changeRef: "GH-556" })],
      closeouts: [{ outcome: "complete" }],
      telemetry: [],
    });
    fixture.scriptNotes("GH-556", { retroNotes: [] });
    const canaryTrace = {
      ...contextTraceOf({
        sessionId: "session-canary",
        reads: [
          {
            pathClass: "repository-file",
            path: `packages/core/src/${CANARY}.ts`,
            count: 1,
          },
        ],
        readsTotal: 1,
      }),
      content: CANARY,
      command: CANARY,
      output: CANARY,
      prompt: CANARY,
    } as RetroContextSessionTrace;
    fixture.scriptContext("GH-556", {
      ok: true,
      value: { sessions: [canaryTrace], absences: [] },
    });
    expect(collectRetro(collectDeps(fixture, { redact })).ok).toBe(true);
    expect(readSidecarBytes(fixture).toString("utf8")).not.toContain(CANARY);

    const report = reportRetro(reportDeps(fixture));
    expect(report.ok).toBe(true);
    expect(JSON.stringify(report)).not.toContain(CANARY);

    const human = await runRetro(["retro", "report"], fixture, { mode: "interactive" });
    expect(human.stdout).not.toContain(CANARY);
    expect(human.stderr).not.toContain(CANARY);

    const holder = exportDeps(fixture, "/temp/export.json", 10, { redact });
    expect(exportRetroEvidence(holder.deps).ok).toBe(true);
    expect(holder.written.content ?? "").not.toContain(CANARY);
  });
});

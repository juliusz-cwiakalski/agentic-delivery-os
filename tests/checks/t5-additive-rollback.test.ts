/**
 * TC-17 (GH-438 AC-18, PROOF-19) — the irreversible rollback plan's
 * additive-only no-migration property: the recorded revert scope is the
 * complete set of the change's declared work paths, capsule envelope v4 keeps
 * the prior envelopes and `gate.outcome` readable, the evidence vault is
 * host-level outside state records, and no state schema version, record kind
 * or migration is added.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import {
  CAPSULE_ACCEPTED_SCHEMA_IDS,
  CAPSULE_EVENT_KINDS,
  CAPSULE_LEGACY_SCHEMA_ID,
  CAPSULE_PAYLOAD_FIELDS,
  CAPSULE_SCHEMA_ID,
  CAPSULE_V2_SCHEMA_ID,
  CAPSULE_V3_SCHEMA_ID,
  CAPSULE_V4_SCHEMA_ID,
  CAPSULE_V6_SCHEMA_ID,
  type CapsuleEvent,
} from "../../packages/core/src/contracts/capsule";
import {
  EVIDENCE_DEFAULT_KIND,
  EVIDENCE_DEFAULT_TRUST_LEVEL,
  EVIDENCE_KINDS,
  EVIDENCE_PACKAGE_FILE_SUFFIX,
  EVIDENCE_PACKAGE_MAX_BYTES,
  EVIDENCE_PACKAGE_SCHEMA_ID,
  EVIDENCE_RECORD_SCHEMA_ID,
  EVIDENCE_RETENTION_DAYS,
  EVIDENCE_RETENTION_MS,
  EVIDENCE_TRUST_LEVELS,
  EVIDENCE_VAULT_DIRECTORY,
} from "../../packages/core/src/contracts/evidence";
import { STATE_SCHEMA_VERSION } from "../../packages/core/src/contracts/state";
import { parseCapsuleEvents, payloadFieldViolations } from "../../packages/core/src/domain/capsule";
import { evidenceVaultRoot } from "../../packages/core/src/domain/evidence-vault";

const ROOT = process.cwd();
const read = (relative: string): string => readFileSync(join(ROOT, relative), "utf8");

const CONTRACT_PATH =
  "doc/changes/2026-12/2026-12-15--GH-438--verification-evidence/chg-GH-438-contract.yaml";
const GH443_CONTRACT_PATH =
  "doc/changes/2026-12/2026-12-30--GH-443--evidence-vault-archive-export-video/chg-GH-443-contract.yaml";
const GH443_CHANGESET_PATH = ".changeset/gh-443-evidence-vault-archive-export-video-minor.md";
const STATE_ADDITIVITY_BASELINE = "tests/fixtures/events/state-additivity-baseline.json";
const CONTRACTS_DIRECTORY = "packages/core/src/contracts";
const STATE_DIRECTORY = "packages/core/src/state";

/** The complete set of declared work paths of GH-438 — the recorded revert scope. */
const EXPECTED_REVERT_SCOPE = [
  ".ados-claude/agents/acceptance-author.md",
  ".ados-claude/agents/coder.md",
  ".ados-claude/agents/contract-author.md",
  ".ados-claude/agents/pm.md",
  ".ados-claude/agents/reviewer.md",
  ".ados-claude/skills/check-fix/SKILL.md",
  ".ados-claude/skills/check/SKILL.md",
  ".ados-claude/skills/run-plan/SKILL.md",
  ".changeset/gh-438-verification-evidence-minor.md",
  ".opencode/agents/acceptance-author.md",
  ".opencode/agents/coder.md",
  ".opencode/agents/contract-author.md",
  ".opencode/agents/pm.md",
  ".opencode/agents/reviewer.md",
  ".opencode/commands/check-fix.md",
  ".opencode/commands/check.md",
  ".opencode/commands/run-plan.md",
  "doc/00-index.md",
  "doc/guides/change-lifecycle.md",
  "doc/guides/definition-of-ready.md",
  "doc/overview/glossary.md",
  "doc/planning/oss-tooling/cli-command-registry.md",
  "doc/planning/oss-tooling/milestones/m6/commands/evidence.md",
  "doc/planning/oss-tooling/milestones/m6/commands/obligation.md",
  "doc/spec/features/feature-agents-and-commands.md",
  "doc/spec/features/feature-brief.md",
  "doc/spec/features/feature-capsule.md",
  "doc/spec/features/feature-cli-entrypoint.md",
  "doc/spec/features/feature-command-policy.md",
  "doc/spec/features/feature-contract.md",
  "doc/spec/features/feature-delivery-lifecycle.md",
  "doc/spec/features/feature-open-items-store.md",
  "doc/spec/features/feature-plan-schema.md",
  "doc/spec/features/feature-preflight.md",
  "doc/spec/features/feature-quality-gates-and-pr.md",
  "doc/spec/features/feature-state-layer.md",
  "doc/spec/features/feature-verify-change-and-exit-taxonomy.md",
  "doc/spec/features/feature-verify-gates.md",
  "doc/spec/features/feature-workflow-family.md",
  "package.json",
  "packages/adapters/src/host/evidence-vault.ts",
  "packages/adapters/src/host/index.ts",
  "packages/adapters/src/host/mutation-runner.ts",
  "packages/adapters/src/host/obligation-runner.ts",
  "packages/cli/src/commands/blockers.ts",
  "packages/cli/src/commands/brief.ts",
  "packages/cli/src/commands/commit.ts",
  "packages/cli/src/commands/context.ts",
  "packages/cli/src/commands/evidence.ts",
  "packages/cli/src/commands/obligation.ts",
  "packages/cli/src/commands/review.ts",
  "packages/cli/src/commands/verify-gates.ts",
  "packages/cli/src/edge.ts",
  "packages/cli/src/help.ts",
  "packages/cli/src/help/prompt-required-commands.ts",
  "packages/cli/src/output/evidence-text.ts",
  "packages/cli/src/output/obligation-text.ts",
  "packages/cli/src/production.ts",
  "packages/core/src/contracts/capsule-fold.ts",
  "packages/core/src/contracts/capsule.ts",
  "packages/core/src/contracts/context-bundle.ts",
  "packages/core/src/contracts/contract.ts",
  "packages/core/src/contracts/evidence.ts",
  "packages/core/src/contracts/index.ts",
  "packages/core/src/contracts/obligation.ts",
  "packages/core/src/contracts/verify-gates.ts",
  "packages/core/src/domain/acceptance-guard.ts",
  "packages/core/src/domain/blockers.ts",
  "packages/core/src/domain/capsule-fold.ts",
  "packages/core/src/domain/capsule.ts",
  "packages/core/src/domain/change-brief.ts",
  "packages/core/src/domain/commit-safety.ts",
  "packages/core/src/domain/context-bundle.ts",
  "packages/core/src/domain/contract-document.ts",
  "packages/core/src/domain/contract-write.ts",
  "packages/core/src/domain/evidence-vault.ts",
  "packages/core/src/domain/index.ts",
  "packages/core/src/domain/lint-change.ts",
  "packages/core/src/domain/obligation-mutate.ts",
  "packages/core/src/domain/obligation-run.ts",
  "packages/core/src/domain/obligation-status.ts",
  "packages/core/src/domain/obligation-watchlist.ts",
  "packages/core/src/domain/plan-validate.ts",
  "packages/core/src/domain/preflight.ts",
  "packages/core/src/domain/sha256.ts",
  "packages/core/src/domain/verify-gates.ts",
  "packages/core/src/domain/workflow-state.ts",
  "packages/core/src/index.ts",
  "packages/testkit/src/conformance/capsule.ts",
  "schemas/contract.schema.json",
  "scripts/checks/forbidden-literals.registry.json",
  "scripts/checks/help-guide-coverage.ts",
  "scripts/checks/new-code-naming.baseline.json",
  "tests/acceptance/tsconfig.verification-evidence.json",
  "tests/acceptance/verification-evidence.acceptance.test.ts",
  "tests/behaviour/acceptance-author-guard.test.ts",
  "tests/behaviour/blockers-owner-gate.test.ts",
  "tests/behaviour/board-help.test.ts",
  "tests/behaviour/capsule-fold-inputs.test.ts",
  "tests/behaviour/capsule-reader.test.ts",
  "tests/behaviour/capsule-verify-producer.test.ts",
  "tests/behaviour/ceremony-cli.test.ts",
  "tests/behaviour/change-surface-t4-entrypoint.test.ts",
  "tests/behaviour/contract-cli-entrypoint.test.ts",
  "tests/behaviour/contract-events.test.ts",
  "tests/behaviour/contract-show-defaults.test.ts",
  "tests/behaviour/definition-of-done-findings.test.ts",
  "tests/behaviour/definition-of-done-obligations.test.ts",
  "tests/behaviour/entrypoint-composition.test.ts",
  "tests/behaviour/entrypoint-help-coverage.test.ts",
  "tests/behaviour/entrypoint-two-bins.test.ts",
  "tests/behaviour/events-mount-help.test.ts",
  "tests/behaviour/evidence-vault-identity.test.ts",
  "tests/behaviour/evidence-vault-provenance.test.ts",
  "tests/behaviour/evidence-vault-retention.test.ts",
  "tests/behaviour/install-family-surface.test.ts",
  "tests/behaviour/obligation-command-policy.test.ts",
  "tests/behaviour/obligation-mutate-removal.test.ts",
  "tests/behaviour/obligation-mutate.test.ts",
  "tests/behaviour/obligation-run-legs.test.ts",
  "tests/behaviour/obligation-statuses-red-kinds.test.ts",
  "tests/behaviour/obligation-waiver.test.ts",
  "tests/behaviour/obligation-watchlist.test.ts",
  "tests/behaviour/preflight-pass.test.ts",
  "tests/behaviour/quality-gates-execution-evidence.test.ts",
  "tests/behaviour/queue-ready-live.test.ts",
  "tests/behaviour/repos-help.test.ts",
  "tests/behaviour/status-live.test.ts",
  "tests/behaviour/verification-evidence-concurrency-rehearsal.test.ts",
  "tests/behaviour/verify-gates-lifecycle.test.ts",
  "tests/behaviour/verify-gates-live.test.ts",
  "tests/behaviour/workflow-guard-completion.test.ts",
  "tests/behaviour/workflow-reopen-reason.test.ts",
  "tests/checks/contract-agent-inventory.test.ts",
  "tests/checks/contract-plugin-current.test.ts",
  "tests/checks/contract-prompt-inventory.test.ts",
  "tests/checks/contract-schema-examples.test.ts",
  "tests/checks/doc-conformance.test.ts",
  "tests/checks/event-mount-guards.test.ts",
  "tests/checks/help-guide-coverage.test.ts",
  "tests/checks/install-conformance-mutants.test.ts",
  "tests/checks/install-migration-retirement.test.ts",
  "tests/checks/obligation-family-surface.test.ts",
  "tests/checks/obligation-guard.test.ts",
  "tests/checks/provider-alias-baseline.test.ts",
  "tests/checks/provider-entrypoint-reachability.test.ts",
  "tests/checks/reader-prompt-surface.test.ts",
  "tests/checks/reference-page-parity.test.ts",
  "tests/checks/t4-current-truth.test.ts",
  "tests/checks/t5-additive-rollback.test.ts",
  "tests/checks/t5-current-truth.test.ts",
  "tests/conformance/capsule-events.test.ts",
  "tests/fixtures/entrypoint/alias-baseline.json",
  "tests/fixtures/events/mount-mutants.ts",
  "tests/fixtures/events/state-additivity-baseline.json",
  "tests/fixtures/help-guide/coverage.json",
  "tests/fixtures/metrics/mounting.ts",
  "tests/fixtures/ports/v1-contract-inventory.json",
  "tests/fixtures/supervise/mounting.ts",
  "tests/structure/board-mounting.test.ts",
  "tests/structure/capsule-contract.test.ts",
  "tests/structure/cli-edge-seam.test.ts",
  "tests/structure/content-inventory.test.ts",
  "tests/structure/cross-repository-contract.test.ts",
  "tests/structure/daemon-production-composition.test.ts",
  "tests/structure/dispatch-attempts-composition.test.ts",
  "tests/structure/entrypoint-bin.test.ts",
  "tests/structure/event-additivity-inventory.test.ts",
  "tests/structure/event-state-additivity.test.ts",
  "tests/structure/events-production-composition.test.ts",
  "tests/structure/harness-imports.test.ts",
  "tests/structure/install-conformance.test.ts",
  "tests/structure/inventory.json",
  "tests/structure/loop-production-composition.test.ts",
  "tests/structure/loop-production-session.test.ts",
  "tests/structure/metrics-mounting.test.ts",
  "tests/structure/port-contract-inventory.test.ts",
  "tests/structure/provider-mounting.test.ts",
  "tests/structure/steer-mounting.test.ts",
  "tests/structure/supervision-additivity.test.ts",
  "tests/structure/supervision-mounting.test.ts",
  "tests/structure/vocabulary-conformance.test.ts",
  "tests/types/capsule.type-test.ts",
] as const;

/** The complete set of declared GH-443 work paths across PH-01..PH-05 — the recorded revert scope. */
const EXPECTED_GH443_REVERT_SCOPE = [
  ".changeset/gh-443-evidence-vault-archive-export-video-minor.md",
  "doc/00-index.md",
  "doc/overview/glossary.md",
  "doc/planning/oss-tooling/cli-command-registry.md",
  "doc/planning/oss-tooling/milestones/m6/commands/evidence.md",
  "doc/spec/features/feature-cli-entrypoint.md",
  "doc/spec/features/feature-delivery-lifecycle.md",
  "doc/spec/features/feature-state-layer.md",
  "doc/spec/features/feature-verify-gates.md",
  "packages/adapters/src/host/evidence-vault.ts",
  "packages/cli/src/commands/evidence.ts",
  "packages/cli/src/help.ts",
  "packages/cli/src/output/evidence-text.ts",
  "packages/core/src/contracts/evidence.ts",
  "packages/core/src/contracts/index.ts",
  "packages/core/src/domain/evidence-vault.ts",
  "packages/core/src/domain/index.ts",
  "packages/core/src/index.ts",
  "tests/behaviour/evidence-vault-identity.test.ts",
  "tests/behaviour/evidence-vault-provenance.test.ts",
  "tests/checks/doc-conformance.test.ts",
  "tests/checks/help-guide-coverage.test.ts",
  "tests/checks/provider-alias-baseline.test.ts",
  "tests/checks/t5-additive-rollback.test.ts",
  "tests/checks/t5-current-truth.test.ts",
  "tests/fixtures/entrypoint/alias-baseline.json",
  "tests/fixtures/events/state-additivity-baseline.json",
  "tests/fixtures/ports/v1-contract-inventory.json",
  "tests/structure/content-inventory.test.ts",
] as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const pathOf = (entry: unknown): string | undefined => {
  if (typeof entry === "string") return entry;
  if (isRecord(entry) && typeof entry.path === "string") return entry.path;
  return undefined;
};

type PhaseScope = {
  readonly id: string;
  readonly paths: readonly string[];
  readonly stepPaths: readonly string[];
};

const phaseScopesOf = (document: unknown): readonly PhaseScope[] => {
  if (!isRecord(document) || !isRecord(document.work) || !Array.isArray(document.work.phases)) {
    return [];
  }
  const scopes: PhaseScope[] = [];
  for (const rawPhase of document.work.phases) {
    if (!isRecord(rawPhase) || typeof rawPhase.id !== "string") continue;
    const paths: string[] = [];
    if (Array.isArray(rawPhase.paths)) {
      for (const rawPath of rawPhase.paths) {
        const path = pathOf(rawPath);
        if (path !== undefined) paths.push(path);
      }
    }
    const stepPaths: string[] = [];
    if (Array.isArray(rawPhase.steps)) {
      for (const rawStep of rawPhase.steps) {
        if (!isRecord(rawStep) || !Array.isArray(rawStep.paths)) continue;
        for (const rawPath of rawStep.paths) {
          const path = pathOf(rawPath);
          if (path !== undefined) stepPaths.push(path);
        }
      }
    }
    scopes.push({ id: rawPhase.id, paths, stepPaths });
  }
  return scopes;
};

const sortedUnique = (values: readonly string[]): readonly string[] => [...new Set(values)].sort();

const decisionChoiceOf = (document: unknown, id: string): string => {
  if (!isRecord(document) || !isRecord(document.decisions)) return "";
  const taken = document.decisions.taken;
  if (!Array.isArray(taken)) return "";
  const decision = taken.find((entry) => isRecord(entry) && entry.id === id);
  return isRecord(decision) && typeof decision.choice === "string" ? decision.choice : "";
};

const capsuleEvent = (
  sequence: number,
  schemaId: string,
  kind: string,
  writer: string,
  payload: Record<string, unknown>,
  eventKey: string,
): string =>
  JSON.stringify({
    schemaId,
    sequence,
    eventKey,
    workItemRef: "GH-438",
    runId: "run-rollback-proof",
    kind,
    writer,
    occurredAt: "2026-12-16T00:00:00Z",
    payload,
  });

const OPENED_PAYLOAD = { contractVersion: "delivery.capsule.v1", workItemRef: "GH-438" };
const GATE_OUTCOME_PAYLOAD = {
  gateSet: "default",
  headSha: "a".repeat(40),
  gates: [{ gateId: "unit", verdict: "pass" }],
};
const GATE_RUN_PAYLOAD = {
  subject: "PROOF-01",
  leg: "candidate",
  tree: "b".repeat(40),
  command: ["bun", "test", "tests/checks/t5-additive-rollback.test.ts"],
  status: "PASS",
  counts: { selected: 1, executed: 1, passed: 1, failed: 0, skipped: 0 },
  durationMs: 12,
  environment: "environment-fingerprint",
  evidence: "evidence-ref-1",
};

const parsedEvents = (text: string): readonly CapsuleEvent[] => {
  const parsed = parseCapsuleEvents(text);
  expect(parsed.ok).toBe(true);
  return parsed.ok ? parsed.events : [];
};

const currentRecordKinds = (): Record<string, string> => {
  const pattern = /export const (\w+) = "([^"]*)" as const;/gu;
  const kinds: Record<string, string> = {};
  for (const file of readdirSync(join(ROOT, CONTRACTS_DIRECTORY)).sort()) {
    if (!file.endsWith(".ts") || file === "taxonomy.ts") continue;
    const text = read(`packages/core/src/contracts/${file}`);
    for (const match of text.matchAll(pattern)) {
      const name = match[1];
      const value = match[2];
      if (name === undefined || value === undefined || !name.endsWith("_RECORD_KIND")) continue;
      kinds[`${file}:${name}`] = value;
    }
  }
  return kinds;
};

const baselineRecordKinds = (): Record<string, string> => {
  const parsed: unknown = JSON.parse(read(STATE_ADDITIVITY_BASELINE));
  const constants = isRecord(parsed) && isRecord(parsed.constants) ? parsed.constants : {};
  const kinds: Record<string, string> = {};
  for (const [key, value] of Object.entries(constants)) {
    if (key.endsWith("_RECORD_KIND") && typeof value === "string") kinds[key] = value;
  }
  return kinds;
};

describe("TC-17 additive-only rollback of GH-438", () => {
  test("the recorded revert scope is the complete set of declared work paths", () => {
    const document: unknown = parseYaml(read(CONTRACT_PATH));
    const scopes = phaseScopesOf(document);
    expect(scopes.length).toBeGreaterThan(0);
    for (const scope of scopes) {
      expect(scope.paths.length, scope.id).toBeGreaterThan(0);
      for (const stepPath of scope.stepPaths) {
        expect(scope.paths, `${scope.id} step path ${stepPath}`).toContain(stepPath);
      }
    }
    const declared = sortedUnique(scopes.flatMap((scope) => scope.paths));
    expect(declared).toEqual([...EXPECTED_REVERT_SCOPE]);
    for (const path of declared) {
      expect(existsSync(join(ROOT, path)), path).toBe(true);
      expect(path.startsWith("/"), path).toBe(false);
      expect(path.split("/"), path).not.toContain("..");
      expect(path.includes("*"), path).toBe(false);
    }
    expect(declared.filter((path) => path.startsWith("packages/core/src/state/"))).toEqual([]);
    expect(
      declared.filter((path) => path.startsWith("packages/") && /migrat|backfill/iu.test(path)),
    ).toEqual([]);

    const notes =
      isRecord(document) && Array.isArray(document.notes) ? document.notes : ([] as const);
    const rollbackNote = notes.find(
      (note) => isRecord(note) && note.name === "flag-addons-and-scope",
    );
    const noteText =
      isRecord(rollbackNote) && typeof rollbackNote.text === "string" ? rollbackNote.text : "";
    expect(noteText).toContain(
      "Irreversible rollback plan: revert the change commits; the revert scope is every declared work path of this change",
    );
  });

  test("capsule envelope v5 keeps the prior envelopes and gate.outcome readable", () => {
    expect(CAPSULE_SCHEMA_ID).toBe("delivery.capsule.event.v5");
    expect(CAPSULE_LEGACY_SCHEMA_ID).toBe("delivery.capsule.event.v1");
    expect(CAPSULE_V2_SCHEMA_ID).toBe("delivery.capsule.event.v2");
    expect(CAPSULE_V3_SCHEMA_ID).toBe("delivery.capsule.event.v3");
    expect(CAPSULE_V4_SCHEMA_ID).toBe("delivery.capsule.event.v4");
    expect([...CAPSULE_ACCEPTED_SCHEMA_IDS]).toEqual([
      CAPSULE_LEGACY_SCHEMA_ID,
      CAPSULE_V2_SCHEMA_ID,
      CAPSULE_V3_SCHEMA_ID,
      CAPSULE_V4_SCHEMA_ID,
      CAPSULE_SCHEMA_ID,
      CAPSULE_V6_SCHEMA_ID,
    ]);
    expect(CAPSULE_EVENT_KINDS).toHaveLength(19);
    expect(CAPSULE_EVENT_KINDS.at(-1)).toBe("delivery.resumed");
    expect(CAPSULE_EVENT_KINDS).toContain("gate.run");
    expect(CAPSULE_EVENT_KINDS).toContain("gate.outcome");
    expect(CAPSULE_EVENT_KINDS).toContain("archive.created");
    expect(CAPSULE_EVENT_KINDS).toContain("delivery.paused");
    expect(CAPSULE_EVENT_KINDS).toContain("delivery.resumed");
    expect([...CAPSULE_EVENT_KINDS.slice(0, 15)]).toEqual([
      "capsule.opened",
      "phase.transition",
      "commit.landed",
      "gate.outcome",
      "review.verdict",
      "closeout.step",
      "capsule.promotion",
      "capsule.retro-coverage",
      "capsule.compaction-checkpoint",
      "capsule.backfill-gap",
      "capsule.closed",
      "change.classified",
      "contract.written",
      "step.done",
      "review.finding",
    ]);
    expect([...CAPSULE_PAYLOAD_FIELDS["gate.outcome"].required]).toEqual([
      "gateSet",
      "headSha",
      "gates",
    ]);
    expect([...CAPSULE_PAYLOAD_FIELDS["gate.run"].required]).toEqual([
      "subject",
      "leg",
      "tree",
      "command",
      "status",
      "counts",
      "durationMs",
      "environment",
      "evidence",
    ]);
    expect(payloadFieldViolations("gate.run", GATE_RUN_PAYLOAD)).toEqual([]);
    expect([...CAPSULE_PAYLOAD_FIELDS["archive.created"].required]).toEqual(["outcome"]);
    expect([...CAPSULE_PAYLOAD_FIELDS["archive.created"].optional].sort()).toEqual([
      "commitCount",
      "findingClass",
      "layer",
      "path",
      "reason",
      "tagName",
      "targetSha",
    ]);
    expect(payloadFieldViolations("archive.created", { outcome: "created" })).toEqual([]);

    for (const schemaId of [
      CAPSULE_LEGACY_SCHEMA_ID,
      CAPSULE_V2_SCHEMA_ID,
      CAPSULE_V3_SCHEMA_ID,
      CAPSULE_V4_SCHEMA_ID,
    ]) {
      const text = `${capsuleEvent(1, schemaId, "capsule.opened", "contract", OPENED_PAYLOAD, `opened-${schemaId}`)}\n${capsuleEvent(2, schemaId, "gate.outcome", "verify", GATE_OUTCOME_PAYLOAD, `gate-outcome-${schemaId}`)}\n`;
      const events = parsedEvents(text);
      expect(events).toHaveLength(2);
      expect(events.map((event) => event.schemaId)).toEqual([schemaId, schemaId]);
      const gate = events.find((event) => event.kind === "gate.outcome");
      expect(gate?.payload).toEqual(GATE_OUTCOME_PAYLOAD);
    }

    const v4Text = [
      capsuleEvent(1, CAPSULE_SCHEMA_ID, "capsule.opened", "contract", OPENED_PAYLOAD, "opened-v4"),
      capsuleEvent(
        2,
        CAPSULE_SCHEMA_ID,
        "gate.outcome",
        "verify",
        GATE_OUTCOME_PAYLOAD,
        "gate-outcome-v4",
      ),
      capsuleEvent(3, CAPSULE_SCHEMA_ID, "gate.run", "verify", GATE_RUN_PAYLOAD, "gate-run-v4"),
      capsuleEvent(
        4,
        CAPSULE_SCHEMA_ID,
        "archive.created",
        "archive",
        { outcome: "created", tagName: "archive/2026-11-18/GH-438" },
        "archive-created-v5",
      ),
    ].join("\n");
    const v4Events = parsedEvents(`${v4Text}\n`);
    expect(v4Events.map((event) => event.kind)).toEqual([
      "capsule.opened",
      "gate.outcome",
      "gate.run",
      "archive.created",
    ]);
    expect(v4Events.every((event) => event.schemaId === CAPSULE_SCHEMA_ID)).toBe(true);
    expect(v4Events.find((event) => event.kind === "gate.outcome")?.payload).toEqual(
      GATE_OUTCOME_PAYLOAD,
    );
    expect(v4Events.find((event) => event.kind === "gate.run")?.payload).toEqual(GATE_RUN_PAYLOAD);
    expect(v4Events.find((event) => event.kind === "archive.created")?.writer).toBe("archive");
  });

  test("the evidence vault is host-level outside state records", () => {
    expect(EVIDENCE_VAULT_DIRECTORY).toBe("evidence");
    expect(EVIDENCE_RECORD_SCHEMA_ID).toBe("delivery.evidence.record.v1");
    expect([...EVIDENCE_TRUST_LEVELS]).toEqual([
      "claimed",
      "tool-observed",
      "independently-verified",
    ]);
    expect(EVIDENCE_DEFAULT_TRUST_LEVEL).toBe("claimed");
    expect(EVIDENCE_RETENTION_DAYS).toBe(90);
    expect(EVIDENCE_RETENTION_MS).toBe(7_776_000_000);
    expect(evidenceVaultRoot("/configured/state-root")).toBe("/configured/state-root/evidence");
    expect(evidenceVaultRoot("/configured/state-root/")).toBe("/configured/state-root/evidence");
    expect(evidenceVaultRoot("/configured/state-root").includes("worktree")).toBe(false);
    expect(existsSync(join(ROOT, "packages/adapters/src/host/evidence-vault.ts"))).toBe(true);

    const evidenceContract = read(`${CONTRACTS_DIRECTORY}/evidence.ts`);
    expect(evidenceContract).not.toMatch(/\b[A-Z][A-Z0-9_]*_RECORD_KIND\b/u);
    expect(evidenceContract).not.toContain("STATE_SCHEMA_VERSION");
    const stateModules = readdirSync(join(ROOT, STATE_DIRECTORY));
    expect(stateModules.filter((file) => /evidence|obligation/iu.test(file))).toEqual([]);
  });

  test("no state schema version, record kind or migration is added", () => {
    expect(STATE_SCHEMA_VERSION).toBe("delivery.state.v1");
    expect(currentRecordKinds()).toEqual(baselineRecordKinds());
    const stateModules = readdirSync(join(ROOT, STATE_DIRECTORY)).filter((file) =>
      file.endsWith(".ts"),
    );
    expect(stateModules.filter((file) => /migrat|backfill|seed/iu.test(file))).toEqual([]);
    const document: unknown = parseYaml(read(CONTRACT_PATH));
    const declared = sortedUnique(phaseScopesOf(document).flatMap((scope) => scope.paths));
    expect(declared).not.toContain("packages/core/src/contracts/state.ts");
  });
});

describe("TC-06 additive-only rollback of GH-443", () => {
  test("the recorded revert scope is the complete set of GH-443 declared work paths across PH-01..PH-05", () => {
    const document: unknown = parseYaml(read(GH443_CONTRACT_PATH));
    const scopes = phaseScopesOf(document);
    expect(scopes.map((scope) => scope.id)).toEqual(["PH-01", "PH-02", "PH-03", "PH-04", "PH-05"]);
    expect(scopes.length).toBeGreaterThan(0);
    for (const scope of scopes) {
      expect(scope.paths.length, scope.id).toBeGreaterThan(0);
      for (const stepPath of scope.stepPaths) {
        expect(scope.paths, `${scope.id} step path ${stepPath}`).toContain(stepPath);
      }
    }
    const declared = sortedUnique(scopes.flatMap((scope) => scope.paths));
    expect(declared).toEqual([...EXPECTED_GH443_REVERT_SCOPE]);
    expect(declared).toContain("tests/checks/t5-additive-rollback.test.ts");
    expect(declared).toContain(GH443_CHANGESET_PATH);
    for (const path of declared) {
      expect(existsSync(join(ROOT, path)), path).toBe(true);
      expect(path.startsWith("/"), path).toBe(false);
      expect(path.split("/"), path).not.toContain("..");
      expect(path.includes("*"), path).toBe(false);
    }
    expect(declared.filter((path) => path.startsWith("packages/core/src/state/"))).toEqual([]);
    expect(
      declared.filter((path) => path.startsWith("packages/") && /migrat|backfill/iu.test(path)),
    ).toEqual([]);
    expect(declared).not.toContain("packages/core/src/contracts/state.ts");

    const choice = decisionChoiceOf(document, "DEC-08");
    expect(choice).toContain(
      "a normal revert of the GH-443 change commits including .changeset/gh-443-evidence-vault-archive-export-video-minor.md restores the prior tree",
    );
    expect(choice).toContain(
      "the recorded revert scope is the complete set of declared work paths across PH-01..PH-05 including the extended tests/checks/t5-additive-rollback.test.ts",
    );

    const changeset = read(GH443_CHANGESET_PATH);
    expect(changeset).toContain("Rollback:");
    expect(changeset).toContain(
      "a normal revert of the GH-443 commits, including this changeset, restores the prior tree",
    );
    expect(changeset).toContain(
      "with no state record kind, schema version, migration or capsule event kind added",
    );
  });

  test("the GH-443 vault additions stay additive, host-level and outside state records", () => {
    expect(STATE_SCHEMA_VERSION).toBe("delivery.state.v1");
    expect(currentRecordKinds()).toEqual(baselineRecordKinds());
    expect(EVIDENCE_VAULT_DIRECTORY).toBe("evidence");
    expect(EVIDENCE_RECORD_SCHEMA_ID).toBe("delivery.evidence.record.v1");
    expect([...EVIDENCE_KINDS]).toEqual(["evidence", "test-execution", "video"]);
    expect(EVIDENCE_DEFAULT_KIND).toBe("evidence");
    expect(EVIDENCE_PACKAGE_SCHEMA_ID).toBe("delivery.evidence.package.v1");
    expect(EVIDENCE_PACKAGE_FILE_SUFFIX).toBe(".evidence-package.json");
    expect(EVIDENCE_PACKAGE_MAX_BYTES).toBe(283_814_572);
    expect(evidenceVaultRoot("/configured/state-root")).toBe("/configured/state-root/evidence");
    expect(existsSync(join(ROOT, "packages/adapters/src/host/evidence-vault.ts"))).toBe(true);

    const evidenceContract = read(`${CONTRACTS_DIRECTORY}/evidence.ts`);
    expect(evidenceContract).not.toMatch(/\b[A-Z][A-Z0-9_]*_RECORD_KIND\b/u);
    expect(evidenceContract).not.toContain("STATE_SCHEMA_VERSION");
    const stateModules = readdirSync(join(ROOT, STATE_DIRECTORY));
    expect(stateModules.filter((file) => /evidence|obligation/iu.test(file))).toEqual([]);
    expect(
      stateModules.filter((file) => file.endsWith(".ts") && /migrat|backfill|seed/iu.test(file)),
    ).toEqual([]);
    expect(CAPSULE_SCHEMA_ID).toBe("delivery.capsule.event.v5");
    expect(CAPSULE_EVENT_KINDS).toHaveLength(19);

    const document: unknown = parseYaml(read(GH443_CONTRACT_PATH));
    const declared = sortedUnique(phaseScopesOf(document).flatMap((scope) => scope.paths));
    expect(declared).not.toContain("packages/core/src/contracts/state.ts");
    expect(declared).not.toContain("packages/core/src/state/");
  });
});

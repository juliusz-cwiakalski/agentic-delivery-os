/**
 * TC-20 (GH-436, AC-20) — the next line names the bundle and the judgment.
 *
 * In a delivery state with no judgment, `workflow next` names the state, the
 * phase, the step, the agent, the bundle command and the guards. In a state that
 * needs judgment it names the question and the options instead of a mechanical
 * answer.
 */
import { describe, expect, test } from "bun:test";
import { parseDocument } from "yaml";
import { composeMessage, renderedCommitBody } from "../../packages/core/src/messages/index";
import type { MessageContext } from "../../packages/core/src/contracts/index";

/** Render a captured commit message: a context renders, a string passes through. */
const messageTextOf = (message: string | MessageContext): string =>
  typeof message === "string"
    ? message
    : composeMessage({ context: message }).ok
      ? (composeMessage({ context: message }) as { message: string }).message
      : "<refused>";
import { createCommitlintProbe } from "../../packages/adapters/src/file";
import type { WorkflowCommandRuntime } from "../../packages/cli/src/commands/workflow";
import { createWorkflowCommandDefinition } from "../../packages/cli/src/commands/workflow";
import type {
  CapsuleEvent,
  ContractDocument,
  ContractYamlPort,
} from "../../packages/core/src/contracts/index";
import { resolveCompactionSettings } from "../../packages/core/src/config/index";
import { sanitizeCommitMessage } from "../../packages/core/src/domain/commit-message";
import { parseContractDocument } from "../../packages/core/src/domain/contract-document";
import { WORKFLOW_STATE_GUARDS } from "../../packages/core/src/domain/workflow-state";

const port: ContractYamlPort = {
  parse: (text) => {
    const document = parseDocument(text, { schema: "core", uniqueKeys: true, prettyErrors: false });
    if (document.errors.length > 0) return { ok: false, reason: "parse" };
    return { ok: true, value: document.toJS() };
  },
};

const CONTRACT = `schemaVersion: "change.contract.v1"
changeRef: "GH-999"
revision: 2
generatedBy: "contract set@0.1.0"
title: "Fixture contract"
kind: "feature"
goal:
  statement: "The fixture is a valid stored contract."
  docs: none
  scope: { in: ["One fixture."], interfaces: [] }
  nonGoals: []
criteria:
  - { id: "AC-01", type: "property", statement: "The fixture parses." }
facts: []
decisions: { taken: [], openQuestions: [] }
proofs: { obligations: [], tests: [] }
work:
  phases:
    - id: "PH-01"
      title: "One"
      goal: "One."
      criteria: ["AC-01"]
      paths: ["a.ts"]
      steps:
        - { id: "PH-01-S01", action: "First.", verify: [{ gate: "pnpm check" }] }
      verify: [{ gate: "pnpm check" }]
      dependsOn: []
      handover: { required: false, nextInputs: [] }
    - id: "PH-02"
      title: "Two"
      goal: "Two."
      criteria: ["AC-01"]
      paths: ["b.ts"]
      steps:
        - { id: "PH-02-S01", action: "Second.", verify: [{ gate: "pnpm check" }] }
      verify: [{ gate: "pnpm check" }]
      dependsOn: ["PH-01"]
      handover: { required: false, nextInputs: [] }
    - id: "PH-03"
      title: "Three"
      goal: "Three."
      criteria: ["AC-01"]
      paths: ["c.ts"]
      steps:
        - { id: "PH-03-S01", action: "Third.", verify: [{ gate: "pnpm check" }] }
      verify: [{ gate: "pnpm check" }]
      dependsOn: ["PH-02"]
      handover: { required: false, nextInputs: [] }
flags: { active: ["contract"], removed: [], risks: [] }
`;

const documentOf = (): ContractDocument => {
  const parsed = parseContractDocument(CONTRACT, port, { milestone: { required: false } });
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.failures));
  return parsed.document;
};

const event = (
  kind: CapsuleEvent["kind"],
  payload: Readonly<Record<string, unknown>>,
  sequence: number,
): CapsuleEvent => ({
  schemaId: "delivery.capsule.event.v3",
  sequence,
  eventKey: `key-${String(sequence)}`,
  workItemRef: "GH-999",
  runId: "run",
  kind,
  writer: kind === "step.done" ? "step" : "phase",
  occurredAt: "2026-12-07T10:00:00.000Z",
  payload,
});

const completed = (state: string, sequence: number): CapsuleEvent =>
  event("phase.transition", { phaseId: state, operation: "complete", outcome: "landed" }, sequence);

const runtimeOf = (events: readonly CapsuleEvent[]): WorkflowCommandRuntime => ({
  read: () => ({ ok: true, ref: "GH-999", document: documentOf() }),
  events: () => ({
    ok: true,
    events,
    folder: "/changes/2026-12/fixture",
    file: "/changes/2026-12/fixture/events.jsonl",
  }),
  branch: () => "feat/GH-999/fixture",
  append: () => {
    throw new Error("the read verb appends nothing");
  },
  commit: async () => {
    throw new Error("the read verb commits nothing");
  },
  nowIso: () => "2026-12-07T10:00:00.000Z",
  runId: "workflow-write",
});

type CapturedCommit = {
  subject: string | undefined;
  body: string | undefined;
  files: readonly string[] | undefined;
};

/** A writing runtime whose guard passes and whose commit records what it was handed. */
const writingRuntimeOf = (
  events: CapsuleEvent[],
  captured: CapturedCommit,
): WorkflowCommandRuntime => {
  let sequence = events.length;
  return {
    read: () => ({ ok: true, ref: "GH-999", document: documentOf() }),
    events: () => ({
      ok: true,
      events: [...events],
      folder: "/changes/2026-12/fixture",
      file: "/changes/2026-12/fixture/events.jsonl",
    }),
    branch: () => "feat/GH-999/fixture",
    guardFacts: () => ({
      facts: { stepsComplete: true, handoversConfirmed: true, docsReconciled: true },
      observations: [],
      factSource: "events",
    }),
    staticCheckRunner: async () => ({
      exitCode: 0,
      timedOut: false,
      stdout: "",
      stderr: "",
    }),
    append: (request) => {
      sequence += 1;
      events.push(event(request.kind, request.payload, sequence));
      return { ok: true, appended: true, eventKey: request.eventKey, sequence };
    },
    commit: async (files, subject, body) => {
      captured.files = files;
      if (typeof subject === "string") {
        captured.subject = subject;
        captured.body = body;
      } else {
        const rendered = composeMessage({ context: subject });
        captured.subject = rendered.ok ? rendered.subject : "<refused>";
        captured.body = rendered.ok ? renderedCommitBody(rendered) : "";
      }
      return { ok: true, sha: "commit-1" };
    },
    nowIso: () => "2026-12-07T10:00:00.000Z",
    runId: "workflow-write",
  };
};

const nextOf = async (events: readonly CapsuleEvent[]): Promise<Record<string, unknown>> => {
  const definition = createWorkflowCommandDefinition(runtimeOf(events));
  const result = (await definition.handler({
    command: "workflow",
    flags: {},
    argv: [],
    positionals: ["next", "GH-999"],
    brand: { binaryName: "jaiship" } as never,
  })) as Record<string, unknown>;
  return result.data as Record<string, unknown>;
};

describe("TC-20 the next line names the bundle and the judgment question", () => {
  test("a delivery state names state, phase, step, agent, bundle and guards with no judgment", async () => {
    const events = [
      completed("intake", 1),
      completed("contract", 2),
      completed("preflight", 3),
      completed("pre_code_read", 4),
      event("step.done", { step: "PH-01-S01", phase: "PH-01", role: "coder" }, 5),
    ];
    const next = await nextOf(events);
    expect(next.state).toBe("delivery");
    expect(next.phase).toBe("PH-02");
    expect(next.step).toBe("PH-02-S01");
    expect(next.agent).toBe("coder");
    expect(next.bundle).toBe("jaiship context bundle --for coder --phase PH-02");
    expect(next.guards).toEqual([
      "admission: the preflight is green on the current base and no reader round is open",
      "every step of every phase is done, each handover is confirmed, and the documents in docs: are reconciled",
    ]);
    expect(next.judgment).toBeUndefined();
  });

  test("a review state names the question and the options", async () => {
    const events = [
      completed("intake", 1),
      completed("contract", 2),
      completed("preflight", 3),
      completed("pre_code_read", 4),
      completed("delivery", 5),
    ];
    const next = await nextOf(events);
    expect(next.state).toBe("review");
    expect(next.agent).toBe("reviewer");
    expect(next.bundle).toBe("jaiship context bundle --for reviewer --ref GH-999");
    expect(next.judgment).toContain("the reviewer's verdict closes the round");
    expect(next.options).toEqual([
      "jaiship context bundle --for reviewer --ref GH-999",
      "jaiship review verdict GH-999 --round <n> --verdict pass|fail",
      'jaiship blockers publish GH-999 --question "..." --default "..."',
    ]);
  });

  test("the human next screen prints guards and the judgment line", async () => {
    const events = [completed("intake", 1)];
    const definition = createWorkflowCommandDefinition(runtimeOf(events));
    const result = (await definition.handler({
      command: "workflow",
      flags: {},
      argv: [],
      positionals: ["next", "GH-999"],
      brand: { binaryName: "jaiship" } as never,
    })) as Record<string, unknown>;
    const text = definition.humanText?.(result.data, { binaryName: "jaiship" } as never, {
      verbose: false,
    });
    expect(text).toContain("state: contract");
    expect(text).toContain("agent: contract-author");
    expect(text).toContain("judgment: none");
    expect(text).toContain("guards:");
  });

  test("the delivery completion commit stays inside the repository commitlint limits", async () => {
    const events = [
      completed("intake", 1),
      completed("contract", 2),
      completed("preflight", 3),
      completed("pre_code_read", 4),
    ];
    const captured: CapturedCommit = {
      subject: undefined,
      body: undefined,
      files: undefined,
    };
    const definition = createWorkflowCommandDefinition(writingRuntimeOf(events, captured));
    const result = (await definition.handler({
      command: "workflow",
      flags: {},
      argv: [],
      positionals: ["next", "GH-999"],
      brand: { binaryName: "jaiship" } as never,
    })) as Record<string, unknown>;
    expect(result.error).toBeUndefined();
    expect(captured.subject).toBe("feat(workflow): record delivery complete");
    expect(captured.subject?.length ?? 0).toBeLessThan(72);
    const body = captured.body ?? "";
    // Wrapping keeps every guard fact intact, only the line breaks differ.
    const collapsed = body.replace(/\s+/gu, " ");
    for (const guard of WORKFLOW_STATE_GUARDS.delivery) {
      expect(collapsed).toContain(guard);
    }
    // The primitive sanitizes every draft before it lints it; a wrap the
    // sanitizer collapses would be rejected again, so prove it survives.
    const sanitized = sanitizeCommitMessage(
      { subject: captured.subject ?? "", body, breaking: false },
      { ref: "GH-999", refSource: "argument", type: "chore", scope: "GH-999", breaking: false },
    );
    expect(sanitized.subject).toBe("feat(workflow): record delivery complete");
    expect(sanitized.body).toBe(body);
    const rendered = `${sanitized.subject}\n\n${sanitized.body ?? ""}`;
    for (const line of rendered.split("\n")) {
      expect(line.length).toBeLessThanOrEqual(100);
    }
    const lint = await createCommitlintProbe({ cwd: process.cwd() }).check(sanitized);
    expect(lint).toEqual({ status: "valid", errors: [] });
  });
});

describe("GH-532 compaction boundary seam on workflow next", () => {
  const values = (overrides: Record<string, unknown> = {}) => ({
    compaction: {
      enabled: true,
      "soft-limit-tokens": 1000,
      boundaries: { phase: true, workflow: true, review: true },
      ...overrides,
    },
  });
  const makeObserver = (respond: () => unknown) => {
    let calls = 0;
    const fn = () => {
      calls += 1;
      return respond();
    };
    return { fn, calls: () => calls };
  };
  const makeSink = () => {
    const records: unknown[] = [];
    return {
      fn: {
        append: (record: unknown) => {
          records.push(record);
          return { ok: true };
        },
      },
      records,
    };
  };

  test("a triggered next returns the workflow-boundary directive with no role and one telemetry record", async () => {
    const events = [completed("intake", 1)];
    const runtime = runtimeOf(events);
    const scopes: unknown[] = [];
    const observer = makeObserver(() => ({ observed: true, currentTokens: 1200 }));
    const sink = makeSink();
    Object.assign(runtime, {
      compaction: {
        resolvePolicy: (scope: unknown) => {
          scopes.push(scope);
          return resolveCompactionSettings(values(), {}, scope as never);
        },
        scope: { profile: "fast", model: "m1" },
        observeUsage: observer.fn,
        telemetry: sink.fn,
      },
    });
    const result = (await createWorkflowCommandDefinition(runtime).handler({
      command: "workflow",
      flags: {},
      argv: [],
      positionals: ["next", "GH-999"],
      brand: { binaryName: "jaiship" } as never,
    })) as Record<string, unknown>;
    expect(result.error).toBeUndefined();
    expect(scopes).toEqual([{ profile: "fast", model: "m1" }]);
    expect((result.data as Record<string, unknown>).compaction).toEqual({
      recommended: true,
      reason: "workflow-boundary",
      currentTokens: 1200,
      softLimit: 1000,
    });
    expect(observer.calls()).toBe(1);
    expect(sink.records).toHaveLength(1);
    expect((sink.records[0] as Record<string, unknown>).outcome).toBe("directive");
  });

  test("an attached port is invoked once; below threshold, disabled, unobserved and status stay silent", async () => {
    const events = [completed("intake", 1)];
    const runtime = runtimeOf(events);
    const portCalls: unknown[] = [];
    Object.assign(runtime, {
      compaction: {
        resolvePolicy: (scope: unknown) => resolveCompactionSettings(values(), {}, scope as never),
        observeUsage: () => ({ observed: true, currentTokens: 1200 }),
        port: { invoke: (input: unknown) => portCalls.push(input) },
        telemetry: makeSink().fn,
      },
    });
    const portResult = (await createWorkflowCommandDefinition(runtime).handler({
      command: "workflow",
      flags: {},
      argv: [],
      positionals: ["next", "GH-999"],
      brand: { binaryName: "jaiship" } as never,
    })) as Record<string, unknown>;
    expect(portResult.error).toBeUndefined();
    expect((portResult.data as Record<string, unknown>).compaction).toBeUndefined();
    expect(portCalls).toHaveLength(1);

    const silent = runtimeOf(events);
    const scopes: unknown[] = [];
    const observer = makeObserver(() => ({ observed: true, currentTokens: 1200 }));
    Object.assign(silent, {
      compaction: {
        resolvePolicy: (scope: unknown) => {
          scopes.push(scope);
          return resolveCompactionSettings(
            values({ boundaries: { phase: true, workflow: false, review: true } }),
            {},
            scope as never,
          );
        },
        observeUsage: observer.fn,
        telemetry: makeSink().fn,
      },
    });
    const status = (await createWorkflowCommandDefinition(silent).handler({
      command: "workflow",
      flags: {},
      argv: [],
      positionals: ["status", "GH-999"],
      brand: { binaryName: "jaiship" } as never,
    })) as Record<string, unknown>;
    expect(status.error).toBeUndefined();
    expect(scopes).toHaveLength(0);
    expect(observer.calls()).toBe(0);
    const next = (await createWorkflowCommandDefinition(silent).handler({
      command: "workflow",
      flags: {},
      argv: [],
      positionals: ["next", "GH-999"],
      brand: { binaryName: "jaiship" } as never,
    })) as Record<string, unknown>;
    expect(next.error).toBeUndefined();
    expect(scopes).toHaveLength(1);
    expect(observer.calls()).toBe(0);
  });

  test("a policy refusal fails closed before any append", async () => {
    const events = [completed("intake", 1)];
    const runtime = runtimeOf(events);
    const seen = makeObserver(() => ({ observed: true, currentTokens: 1200 }));
    Object.assign(runtime, {
      compaction: {
        resolvePolicy: () => ({
          ok: false,
          error: { kind: "config", code: "config.value.invalid", key: "compaction.roles.coder" },
        }),
        observeUsage: seen.fn,
      },
    });
    const result = (await createWorkflowCommandDefinition(runtime).handler({
      command: "workflow",
      flags: {},
      argv: [],
      positionals: ["next", "GH-999"],
      brand: { binaryName: "jaiship" } as never,
    })) as Record<string, unknown>;
    expect((result.error as { code?: string } | undefined)?.code).toBe("config.value.invalid");
    expect(events).toHaveLength(1);
    expect(seen.calls()).toBe(0);
  });
});

describe("GH-568 held-landing hook on workflow next pr completion", () => {
  test("recording the pr completion invokes afterPrCompletion once with the change ref", async () => {
    const events = [
      completed("intake", 1),
      completed("contract", 2),
      completed("preflight", 3),
      completed("pre_code_read", 4),
      completed("delivery", 5),
      completed("review", 6),
      completed("gates", 7),
      completed("dod", 8),
    ];
    const captured: CapturedCommit = { subject: undefined, body: undefined, files: undefined };
    const calls: string[] = [];
    const base = writingRuntimeOf(events, captured);
    const runtime: WorkflowCommandRuntime = {
      ...base,
      guardFacts: () => ({
        facts: { definitionOfDoneMet: true, requestOpen: true, ownerGatesCleared: true },
        observations: [],
        factSource: "events",
      }),
      afterPrCompletion: (changeRef) => {
        calls.push(changeRef);
      },
    };
    const definition = createWorkflowCommandDefinition(runtime);
    const result = (await definition.handler({
      command: "workflow",
      flags: {},
      argv: [],
      positionals: ["next", "GH-999"],
      brand: { binaryName: "jaiship" } as never,
    })) as Record<string, unknown>;
    expect(result.error).toBeUndefined();
    expect(calls).toEqual(["GH-999"]);
    expect(captured.subject).toBeDefined();
    expect((result.data as Record<string, unknown>).completed).toMatchObject({
      state: "pr",
    });
  });

  test("warnings returned by afterPrCompletion ride the workflow-next success envelope", async () => {
    const events = [
      completed("intake", 1),
      completed("contract", 2),
      completed("preflight", 3),
      completed("pre_code_read", 4),
      completed("delivery", 5),
      completed("review", 6),
      completed("gates", 7),
      completed("dod", 8),
    ];
    const captured: CapturedCommit = { subject: undefined, body: undefined, files: undefined };
    const warning =
      "landing.engine-owned: outcome=failed; condition=merge.landing-unverified; state=landing-unverified";
    const base = writingRuntimeOf(events, captured);
    const runtime: WorkflowCommandRuntime = {
      ...base,
      guardFacts: () => ({
        facts: { definitionOfDoneMet: true, requestOpen: true, ownerGatesCleared: true },
        observations: [],
        factSource: "events",
      }),
      afterPrCompletion: () => [warning],
    };
    const result = (await createWorkflowCommandDefinition(runtime).handler({
      command: "workflow",
      flags: {},
      argv: [],
      positionals: ["next", "GH-999"],
      brand: { binaryName: "jaiship" } as never,
    })) as Record<string, unknown>;
    expect(result.error).toBeUndefined();
    expect(result.warnings).toEqual([warning]);
  });
});

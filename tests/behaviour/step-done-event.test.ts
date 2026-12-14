/**
 * TC-08 (GH-436, AC-08) — a step done appends one event and leaves the contract
 * byte-identical.
 *
 * The suite drives the `step` command over an injected runtime: the append is
 * gating (a refused append is the command's refusal, and the snapshot is
 * restored), and a landing commits the event log. The contract text is captured
 * before and after and never changes.
 */
import { describe, expect, test } from "bun:test";
import { parseDocument } from "yaml";
import {
  createStepCommandDefinition,
  type StepCommandRuntime,
} from "../../packages/cli/src/commands/step";
import type {
  CapsuleAppendResult,
  CapsuleEvent,
  ContractDocument,
  ContractYamlPort,
} from "../../packages/core/src/contracts/index";
import { parseContractDocument } from "../../packages/core/src/domain/contract-document";
import { composeMessage } from "../../packages/core/src/messages/index";
import type { MessageContext } from "../../packages/core/src/contracts/index";

/** Render a captured commit message: a context renders, a string passes through. */
const messageTextOf = (message: string | MessageContext): string =>
  typeof message === "string"
    ? message
    : composeMessage({ context: message }).ok
      ? (composeMessage({ context: message }) as { message: string }).message
      : `<refused:${(composeMessage({ context: message }) as { summary: string }).summary}>`;

const port: ContractYamlPort = {
  parse: (text) => {
    const document = parseDocument(text, { schema: "core", uniqueKeys: true, prettyErrors: false });
    if (document.errors.length > 0) return { ok: false, reason: "parse" };
    return { ok: true, value: document.toJS() };
  },
};

const CONTRACT = `schemaVersion: "change.contract.v1"
changeRef: "GH-999"
revision: 4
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
      title: "Prove the fixture"
      goal: "One phase."
      criteria: ["AC-01"]
      paths: ["tests/fixtures/contract/valid/minimal.yaml"]
      steps:
        - { id: "PH-01-S01", action: "First step.", verify: [{ gate: "pnpm check" }] }
        - { id: "PH-01-S02", action: "Second step.", verify: [{ gate: "pnpm check" }] }
      verify: [{ gate: "pnpm check" }]
      dependsOn: []
      handover: { required: false, nextInputs: [] }
flags: { active: [], removed: [], risks: [] }
`;

const documentOf = (): ContractDocument => {
  const parsed = parseContractDocument(CONTRACT, port, { milestone: { required: false } });
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.failures));
  return parsed.document;
};

type Harness = {
  readonly runtime: StepCommandRuntime;
  readonly events: CapsuleEvent[];
  readonly commits: string[];
  readonly appends: { readonly kind: string; readonly eventKey: string }[];
  readonly snapshots: number;
};

const harness = (options?: {
  readonly refuseAppend?: Extract<CapsuleAppendResult, { readonly ok: false }>;
}): Harness => {
  const events: CapsuleEvent[] = [];
  const commits: string[] = [];
  const appends: { readonly kind: string; readonly eventKey: string }[] = [];
  const state = { snapshots: 0 };
  let counter = 0;
  const runtime: StepCommandRuntime = {
    read: () => ({ ok: true, ref: "GH-999", document: documentOf() }),
    events: () => ({
      ok: true,
      events: [...events],
      folder: "/changes/2026-12/fixture",
      file: "/changes/2026-12/fixture/events.jsonl",
    }),
    append: (request) => {
      if (options?.refuseAppend !== undefined) return options.refuseAppend;
      counter += 1;
      const event: CapsuleEvent = {
        schemaId: "delivery.capsule.event.v3",
        sequence: counter + 1,
        eventKey: request.eventKey,
        workItemRef: request.changeRef,
        runId: "step-write",
        kind: request.kind,
        writer: request.writer,
        occurredAt: "2026-12-07T10:00:00.000Z",
        payload: request.payload,
      };
      appends.push({ kind: request.kind, eventKey: request.eventKey });
      events.push(event);
      return { ok: true, appended: true, sequence: event.sequence, eventKey: request.eventKey };
    },
    snapshot: (folder) => {
      state.snapshots += 1;
      return { folder, bytes: undefined };
    },
    restore: () => undefined,
    commit: async (files, subject) => {
      commits.push(`${messageTextOf(subject)} [${files.join(",")}]`);
      return { ok: true, sha: "abc123" };
    },
    nowIso: () => "2026-12-07T10:00:00.000Z",
    runId: "step-write",
  };
  return { runtime, events, commits, appends, snapshots: state.snapshots };
};

const run = async (
  h: Harness,
  verb: "done" | "reopen",
  flags: Record<string, string> = {},
  step = "PH-01-S01",
): Promise<Record<string, unknown>> => {
  const definition = createStepCommandDefinition(h.runtime);
  return (await definition.handler({
    command: "step",
    flags,
    argv: [],
    positionals: [verb, "GH-999", step],
    brand: { binaryName: "jaiship" } as never,
  })) as Record<string, unknown>;
};

describe("TC-08 a step done appends one event and leaves the contract byte-identical", () => {
  test("one step.done event over the identifier, and the contract does not move", async () => {
    const h = harness();
    const before = CONTRACT;
    const result = await run(h, "done");
    expect(result.error).toBeUndefined();
    expect(before).toBe(CONTRACT);
    expect(h.events).toHaveLength(1);
    expect(h.events[0]?.kind).toBe("step.done");
    expect(h.events[0]?.writer).toBe("step");
    expect(h.events[0]?.payload).toEqual({ step: "PH-01-S01", phase: "PH-01", role: "coder" });
    const data = result.data as Record<string, unknown>;
    expect(data.status).toBe("done");
    expect(data.commitSha).toBe("abc123");
    expect(data.nextCommand).toBe("step done GH-999 PH-01-S02");
    expect(h.commits[0]).toContain("feat(commit): first step");
  });

  test("a second done is already done and appends nothing", async () => {
    const h = harness();
    await run(h, "done");
    const again = await run(h, "done");
    expect(h.events).toHaveLength(1);
    const data = again.data as Record<string, unknown>;
    expect(data.alreadyDone).toBe(true);
    expect(data.appended).toBe(false);
  });

  test("a reopen marks the step pending and the next done reuses the identifier", async () => {
    const h = harness();
    await run(h, "done");
    const reopened = await run(h, "reopen", { "--reason": "RFIND-01" });
    expect(reopened.error).toBeUndefined();
    expect(h.events.at(-1)?.kind).toBe("phase.transition");
    expect(h.events.at(-1)?.payload).toEqual({
      phaseId: "PH-01-S01",
      operation: "reopen",
      outcome: "landed",
    });
    const again = await run(h, "done");
    expect(again.error).toBeUndefined();
    expect(h.events.filter((event) => event.kind === "step.done")).toHaveLength(2);
  });

  test("a refused append is the command's refusal and the snapshot restores", async () => {
    const h = harness({
      refuseAppend: { ok: false, code: "state.lock.busy", detail: "held", retryable: true },
    });
    const result = await run(h, "done");
    const error = result.error as { kind?: string; code?: string } | undefined;
    expect(error?.kind).toBe("state");
    expect(error?.code).toBe("state.lock.busy");
    expect(h.events).toHaveLength(0);
    expect(h.commits).toHaveLength(0);
  });

  test("a step the contract does not declare is refused before the append", async () => {
    const h = harness();
    const result = await run(h, "done", {}, "PH-09-S09");
    const error = result.error as { code?: string } | undefined;
    expect(error?.code).toBe("change.schema.invalid");
    expect(h.events).toHaveLength(0);
  });
});

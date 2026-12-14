/**
 * TC-10 (GH-436, AC-10) — the last step of a phase refuses without its handover.
 *
 * The suite drives the `step` command over an injected runtime. A phase whose
 * next phase runs in a fresh session carries `handover.required: true`: its last
 * `step done` without `--handover` is refused naming the handover and nothing
 * lands. A confirmed entry lands with the event and the committed
 * `chg-<ref>-handovers.yaml` in one transaction; an entry that names a run the
 * tool did not record, or one over its 1 KB bound, is refused before any write.
 */
import { describe, expect, test } from "bun:test";
import { parseDocument } from "yaml";
import { composeMessage } from "../../packages/core/src/messages/index";
import type { MessageContext } from "../../packages/core/src/contracts/index";

/** Render a captured commit message: a context renders, a string passes through. */
const messageTextOf = (message: string | MessageContext): string =>
  typeof message === "string"
    ? message
    : composeMessage({ context: message }).ok
      ? (composeMessage({ context: message }) as { message: string }).message
      : `<refused:${(composeMessage({ context: message }) as { summary: string }).summary}>`;
import {
  createStepCommandDefinition,
  type StepCommandRuntime,
  type StepHandoverRead,
} from "../../packages/cli/src/commands/step";
import type {
  CapsuleAppendResult,
  CapsuleEvent,
  ContractDocument,
  ContractYamlPort,
  HandoverDocument,
  HandoverEntry,
} from "../../packages/core/src/contracts/index";
import { parseContractDocument } from "../../packages/core/src/domain/contract-document";
import { handoverEntryBytes } from "../../packages/core/src/domain/handover-draft";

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
      handover: { required: true, nextInputs: ["The handover store"] }
    - id: "PH-02"
      title: "Consume the fixture"
      goal: "The next phase."
      criteria: ["AC-01"]
      paths: ["tests/fixtures/contract/valid/minimal.yaml"]
      steps:
        - { id: "PH-02-S01", action: "Consume.", verify: [{ gate: "pnpm check" }] }
      verify: [{ gate: "pnpm check" }]
      dependsOn: ["PH-01"]
      handover: { required: false, nextInputs: [] }
flags: { active: [], removed: [], risks: [] }
`;

const documentOf = (): ContractDocument => {
  const parsed = parseContractDocument(CONTRACT, port, { milestone: { required: false } });
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.failures));
  return parsed.document;
};

const ENTRY = {
  phase: "PH-01",
  done: ["PH-01-S01: First step.", "PH-01-S02: Second step."],
  deviations: [],
  openRisks: [],
  nextInputs: ["The handover store"],
  evidence: [
    {
      kind: "run",
      digest: "a".repeat(64),
      bytes: 64,
      runId: "step-write",
      summary: "2 step event(s) recorded in PH-01",
    },
  ],
};

type Harness = {
  readonly runtime: StepCommandRuntime;
  readonly events: CapsuleEvent[];
  readonly commits: (readonly string[])[];
  readonly store: { bytes?: string; document?: HandoverDocument };
  readonly entryFiles: Map<string, unknown>;
  readonly writes: string[];
};

const harness = (options?: {
  readonly entry?: unknown;
  readonly store?: StepHandoverRead;
  readonly refuseAppend?: Extract<CapsuleAppendResult, { readonly ok: false }>;
}): Harness => {
  const events: CapsuleEvent[] = [];
  const commits: (readonly string[])[] = [];
  const writes: string[] = [];
  const entryFiles = new Map<string, unknown>();
  if (options?.entry !== undefined) entryFiles.set("/fixtures/PH-01-entry.yaml", options.entry);
  const store: { bytes?: string; document?: HandoverDocument } = {};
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
        sequence: counter,
        eventKey: request.eventKey,
        workItemRef: request.changeRef,
        runId: "step-write",
        kind: request.kind,
        writer: request.writer,
        occurredAt: "2026-12-07T10:00:00.000Z",
        payload: request.payload,
      };
      events.push(event);
      return { ok: true, appended: true, sequence: event.sequence, eventKey: request.eventKey };
    },
    snapshot: (folder) => ({ folder, bytes: undefined }),
    restore: () => undefined,
    handover: {
      read: () =>
        options?.store ?? {
          ok: true,
          folder: "/changes/2026-12/fixture",
          file: "/changes/2026-12/fixture/chg-GH-999-handovers.yaml",
          ...(store.bytes === undefined ? {} : { bytes: store.bytes }),
          ...(store.document === undefined ? {} : { document: store.document }),
        },
      readEntry: (path) =>
        entryFiles.has(path)
          ? { ok: true, value: entryFiles.get(path) }
          : { ok: false, code: "change.ref.unresolved", detail: `${path} does not exist` },
      write: ({ file, bytes }) => {
        writes.push(file);
        store.bytes = bytes;
        return { ok: true };
      },
      restore: () => undefined,
    },
    commit: async (files, subject) => {
      commits.push([messageTextOf(subject), ...files]);
      return { ok: true, sha: "abc123" };
    },
    nowIso: () => "2026-12-07T10:00:00.000Z",
    runId: "step-write",
  };
  return { runtime, events, commits, store, entryFiles, writes };
};

const run = async (
  h: Harness,
  argv: readonly string[],
  flags: Record<string, string> = {},
): Promise<Record<string, unknown>> => {
  const definition = createStepCommandDefinition(h.runtime);
  return (await definition.handler({
    command: "step",
    flags,
    argv: [],
    positionals: [...argv],
    brand: { binaryName: "jaiship", workingName: "jaiship" } as never,
  })) as Record<string, unknown>;
};

describe("TC-10 the last step of a phase refuses without its handover", () => {
  test("the last step of PH-01 without --handover is refused and nothing lands", async () => {
    const h = harness();
    await run(h, ["done", "GH-999", "PH-01-S01"]);
    const result = await run(h, ["done", "GH-999", "PH-01-S02"]);
    const error = result.error as { code?: string; summary?: string } | undefined;
    expect(error?.code).toBe("change.schema.invalid");
    expect(error?.summary).toContain("requires its handover");
    expect(h.events).toHaveLength(1);
    expect(h.commits).toHaveLength(1);
    expect(h.writes).toHaveLength(0);
  });

  test("step handover drafts the four fields from the phase's events", async () => {
    const h = harness();
    await run(h, ["done", "GH-999", "PH-01-S01"]);
    const result = await run(h, ["handover", "GH-999"], { "--phase": "PH-01" });
    expect(result.error).toBeUndefined();
    const data = result.data as Record<string, unknown>;
    expect(data.arm).toBe("step-handover");
    const draft = data.draft as Record<string, unknown>;
    expect(draft.phase).toBe("PH-01");
    expect(draft.done).toEqual(["PH-01-S01: First step."]);
    expect(draft.nextInputs).toEqual(["The handover store"]);
    expect(draft.deviations).toEqual([]);
    expect(draft.openRisks).toEqual([]);
    expect(data.bytes).toBe(handoverEntryBytes(draft as HandoverEntry));
    expect(data.nextCommand).toBe("step done GH-999 PH-01-S02 --handover <file>");
  });

  test("a confirmed handover lands with the last step, the event and one commit", async () => {
    const h = harness({ entry: ENTRY });
    await run(h, ["done", "GH-999", "PH-01-S01"]);
    const result = await run(h, ["done", "GH-999", "PH-01-S02"], {
      "--handover": "/fixtures/PH-01-entry.yaml",
    });
    expect(result.error).toBeUndefined();
    expect(h.events).toHaveLength(2);
    expect(h.events.at(-1)?.payload).toMatchObject({
      step: "PH-01-S02",
      handover: "chg-GH-999-handovers.yaml",
    });
    expect(h.writes).toEqual(["/changes/2026-12/fixture/chg-GH-999-handovers.yaml"]);
    expect(h.commits.at(-1)?.[0]).toContain("feat(commit): second step");
    expect(h.commits.at(-1)).toContain("/changes/2026-12/fixture/chg-GH-999-handovers.yaml");
    expect(h.store.bytes).toContain('schemaVersion: "change.handover.v1"');
    expect(h.store.bytes).toContain('phase: "PH-01"');
  });

  test("a handover is refused while another step of the phase is open", async () => {
    const h = harness({ entry: ENTRY });
    const result = await run(h, ["done", "GH-999", "PH-01-S02"], {
      "--handover": "/fixtures/PH-01-entry.yaml",
    });
    const error = result.error as { code?: string; summary?: string } | undefined;
    expect(error?.code).toBe("change.schema.invalid");
    expect(error?.summary).toContain("PH-01-S01 is still open");
    expect(h.events).toHaveLength(0);
    expect(h.writes).toHaveLength(0);
  });

  test("a line claiming a run the tool did not record is refused", async () => {
    const h = harness({
      entry: {
        ...ENTRY,
        evidence: [
          {
            kind: "run",
            digest: "b".repeat(64),
            bytes: 4,
            runId: "ghost-run",
            summary: "invented",
          },
        ],
      },
    });
    await run(h, ["done", "GH-999", "PH-01-S01"]);
    const result = await run(h, ["done", "GH-999", "PH-01-S02"], {
      "--handover": "/fixtures/PH-01-entry.yaml",
    });
    const error = result.error as { code?: string; summary?: string } | undefined;
    expect(error?.code).toBe("change.schema.invalid");
    expect(error?.summary).toContain("ghost-run");
    expect(h.events).toHaveLength(1);
    expect(h.writes).toHaveLength(0);
  });

  test("an entry over its 1 KB bound is refused with the budget code", async () => {
    const h = harness({
      entry: {
        ...ENTRY,
        done: Array.from(
          { length: 40 },
          (_, i) => `PH-01-S01: step ${String(i)} ${"x".repeat(40)}`,
        ),
      },
    });
    await run(h, ["done", "GH-999", "PH-01-S01"]);
    const result = await run(h, ["done", "GH-999", "PH-01-S02"], {
      "--handover": "/fixtures/PH-01-entry.yaml",
    });
    const error = result.error as { code?: string } | undefined;
    expect(error?.code).toBe("change.budget.exceeded");
    expect(h.writes).toHaveLength(0);
  });

  test("an entry with an undeclared key (an agent-typed time) is refused", async () => {
    const h = harness({ entry: { ...ENTRY, servedAt: "7 Dec 2026 10:00" } });
    await run(h, ["done", "GH-999", "PH-01-S01"]);
    const result = await run(h, ["done", "GH-999", "PH-01-S02"], {
      "--handover": "/fixtures/PH-01-entry.yaml",
    });
    const error = result.error as { code?: string; summary?: string } | undefined;
    expect(error?.code).toBe("change.schema.invalid");
    expect(error?.summary).toContain("servedAt");
  });
});

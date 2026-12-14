/**
 * TC-18 — ten review findings and one contract step land as one commit or not
 * at all (GH-436 AC-18).
 *
 * Each operation is one delivered command with its flags as fields; the whole
 * list is validated before anything is written, then every event is appended
 * and one commit lands. The contract write runs in recording mode, so the
 * contract file is written but the only commit is the apply transaction's.
 */
import { afterEach, describe, expect, test } from "bun:test";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runContractWrite, runStateApply, type StateApplyRuntime } from "@delivery-os/core";
import type { ContractWriteRequest } from "@delivery-os/core";
import { createCapsuleProducerPort } from "../../packages/cli/src/edge";
import {
  CHANGE_REF,
  CONTRACT_V1,
  type Harness,
  NOW,
  createHarness,
} from "../fixtures/contract/write/harness";

let harness: Harness | undefined;
afterEach(() => {
  harness?.dispose();
  harness = undefined;
});

type Recorded = {
  readonly files: readonly string[];
  readonly subject: string;
  readonly body?: string;
};

const OPERATIONS = [
  ...Array.from({ length: 10 }, (_, index) => {
    const id = String(index + 1);
    return `  - {command: "review finding add", role: reviewer, round: 1, category: code, materiality: material, cites: [AC-01], summary: "finding ${id}"}`;
  }),
  '  - {command: "contract add", role: contract-author, section: work, phase: PH-01, action: "Resolve the ten findings of round 1", cites: [AC-01], paths: [], verify: []}',
].join("\n");

const operationsFile = (operations = OPERATIONS): string => `operations:\n${operations}\n`;

const runtimeFor = (target: Harness, commits: Recorded[]): StateApplyRuntime => {
  const folder = join(target.root, "doc/changes/2026-12/2026-12-04--GH-901--probe");
  const eventsFile = join(folder, "events.jsonl");
  const contractFile = join(folder, "chg-GH-901-contract.yaml");
  const producer = createCapsuleProducerPort({
    changesDirectory: target.changesDirectory,
    nowIso: () => NOW,
  });
  const snapshotEvents = (): { readonly folder: string; readonly bytes: string | undefined } => ({
    folder,
    bytes: existsSync(eventsFile) ? readFileSync(eventsFile, "utf8") : undefined,
  });
  return {
    parseYaml: (text) => target.runtime.yaml.parse(text),
    readEvents: () => {
      const file = eventsFile;
      if (!existsSync(file)) {
        return { ok: true, events: [], folder, file };
      }
      return { ok: true, events: target.events(), folder, file };
    },
    readContract: () => {
      const read = target.command.read(CHANGE_REF);
      return read.ok
        ? { ok: true, document: read.document }
        : { ok: false, code: read.code, detail: read.detail };
    },
    contractBytes: () => target.store.read(contractFile),
    restoreContract: (_ref, bytes) => target.store.restore(contractFile, bytes),
    applyContract: async (request: ContractWriteRequest) => {
      const recorded: {
        readonly kind: "contract.written" | "change.classified";
        readonly eventKey: string;
        readonly payload: Readonly<Record<string, unknown>>;
      }[] = [];
      const outcome = await runContractWrite(
        {
          ...target.runtime,
          repository: { commit: async () => ({ ok: true, sha: "recording" }) },
          capsule: {
            ...target.runtime.capsule,
            append: (event) => {
              recorded.push({
                kind: event.kind,
                eventKey: event.eventKey,
                payload: event.payload,
              });
              return { ok: true, appended: true };
            },
          },
        },
        request,
      );
      if (!outcome.ok) {
        return {
          ok: false,
          code: outcome.code,
          detail: outcome.detail,
          ...(outcome.field === undefined ? {} : { field: outcome.field }),
        };
      }
      const first = recorded[0];
      return {
        ok: true,
        file: outcome.report.file,
        document: outcome.document,
        allocations: outcome.report.allocations,
        ...(first === undefined ? {} : { event: first }),
      };
    },
    append: (request) => {
      const appended = producer.append({
        changeRef: request.changeRef,
        writer: request.writer,
        kind: request.kind as Parameters<typeof producer.append>[0]["kind"],
        eventKey: request.eventKey,
        payload: request.payload,
        runId: "state-apply",
      });
      return appended.ok
        ? { ok: true, appended: appended.appended }
        : { ok: false, code: appended.code, detail: appended.detail };
    },
    snapshot: () => snapshotEvents(),
    restore: (snapshot) => {
      if (snapshot.bytes === undefined) {
        if (existsSync(eventsFile)) rmSync(eventsFile);
        return;
      }
      writeFileSync(eventsFile, snapshot.bytes, "utf8");
    },
    commit: async (request) => {
      commits.push(request);
      return { ok: true, sha: `sha-${String(commits.length)}` };
    },
    generatedBy: "state apply@0.1.0",
    nowIso: () => NOW,
  };
};

describe("TC-18 state apply lands the whole list or none of it", () => {
  test("eleven operations land as one commit with one event per operation", async () => {
    const target = createHarness({ contract: CONTRACT_V1 });
    harness = target;
    const commits: Recorded[] = [];
    let clockCalls = 0;
    const runtime: StateApplyRuntime = {
      ...runtimeFor(target, commits),
      nowIso: () => {
        clockCalls += 1;
        return NOW;
      },
    };

    const outcome = await runStateApply(runtime, {
      changeRef: CHANGE_REF,
      text: operationsFile(),
    });

    if (!outcome.ok)
      throw new Error(
        `${outcome.code}: ${outcome.detail}${outcome.field === undefined ? "" : ` (${outcome.field})`}`,
      );
    expect(outcome.ok).toBe(true);
    expect(outcome.report.operations).toBe(11);
    expect(outcome.report.events).toBe(11);
    expect(outcome.report.contractRevision).toBe(2);
    expect(commits.length).toBe(1);
    expect(clockCalls).toBeGreaterThan(0);
    expect(commits[0]?.subject).toBe("feat(contract): contract add");
    expect(String(commits[0]?.body)).toContain("Contract-Revision: 2");
    expect(String(commits[0]?.body)).toContain("Role: reviewer");
    expect(commits[0]?.files).toContain(
      join(target.root, "doc/changes/2026-12/2026-12-04--GH-901--probe/chg-GH-901-contract.yaml"),
    );

    const events = target.events();
    expect(events.filter((event) => event.kind === "review.finding")).toHaveLength(10);
    expect(events.filter((event) => event.kind === "contract.written")).toHaveLength(1);
    expect(
      events.filter((event) => event.kind === "review.finding").map((event) => event.payload.id),
    ).toEqual(
      Array.from({ length: 10 }, (_, index) => `RFIND-${String(index + 1).padStart(2, "0")}`),
    );
    expect(String(commits[0]?.body)).toContain("- RFIND-01");
    expect(String(commits[0]?.body)).toContain("- PH-01-S01");
  });

  test("a failing operation applies none of them", async () => {
    const target = createHarness({ contract: CONTRACT_V1 });
    harness = target;
    const commits: Recorded[] = [];
    const runtime = runtimeFor(target, commits);
    const before = target.readContractFile();

    const outcome = await runStateApply(runtime, {
      changeRef: CHANGE_REF,
      text: operationsFile(
        [
          OPERATIONS,
          '  - {command: "contract add", role: contract-author, section: work, phase: PH-99, action: "Resolve a missing phase", cites: [AC-01], paths: [], verify: []}',
        ].join("\n"),
      ),
    });

    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.code).toBe("change.ref.unresolved");
    expect(commits.length).toBe(0);
    expect(target.events()).toHaveLength(0);
    expect(target.readContractFile()).toBe(before);
  });
});

/**
 * TC-16 (GH-436, AC-16) — an illegal status transition appends nothing.
 *
 * The finding life cycle is closed: raised, resolved, closed, withdrawn and
 * accepted, with only the declared transitions. A transition outside it is
 * refused with `change.schema.invalid`, a wrong authority with
 * `change.role.forbidden`, and the event log does not move. The materiality
 * rules for a reader and a mechanical finding are enforced at the raise.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseDocument } from "yaml";
import {
  createReviewCommandDefinition,
  type ReviewAppendRequest,
  type ReviewCommandRuntime,
} from "../../packages/cli/src/commands/review";
import { resolveCompactionSettings } from "../../packages/core/src/config/index";
import {
  CAPSULE_EVENT_KINDS,
  CAPSULE_PAYLOAD_FIELDS,
  CAPSULE_WRITERS,
  type CapsuleEvent,
  type ContractDocument,
  type ContractYamlPort,
} from "../../packages/core/src/contracts/index";
import { REVIEW_FINDING_STATUSES } from "../../packages/core/src/contracts/review";
import { parseContractDocument } from "../../packages/core/src/domain/contract-document";
import { buildReviewVerdict } from "../../packages/core/src/domain/finding-lifecycle";
import type { ReviewSeatRecord } from "../../packages/core/src/index";
import {
  classifyReviewSeatRound,
  parseReviewSeatRecord,
  reviewRoundsAllowed,
} from "../../packages/core/src/index";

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
      title: "Prove the fixture"
      goal: "One phase."
      criteria: ["AC-01"]
      paths: ["tests/fixtures/contract/valid/minimal.yaml"]
      steps:
        - { id: "PH-01-S01", action: "First step.", verify: [{ gate: "pnpm check" }] }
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

type Harness = { readonly runtime: ReviewCommandRuntime; readonly events: CapsuleEvent[] };

const harness = (): Harness => {
  const events: CapsuleEvent[] = [];
  let counter = 0;
  const runtime: ReviewCommandRuntime = {
    read: () => ({ ok: true, ref: "GH-999", document: documentOf() }),
    events: () => ({
      ok: true,
      events: [...events],
      folder: "/changes/2026-12/fixture",
      file: "/changes/2026-12/fixture/events.jsonl",
    }),
    append: (request: ReviewAppendRequest) => {
      counter += 1;
      events.push({
        schemaId: "delivery.capsule.event.v3",
        sequence: counter,
        eventKey: request.eventKey,
        workItemRef: request.changeRef,
        runId: "review-write",
        kind: request.kind,
        writer: request.writer,
        occurredAt: "2026-12-07T10:00:00.000Z",
        payload: request.payload,
      });
      return { ok: true, appended: true, sequence: counter, eventKey: request.eventKey };
    },
    snapshot: (folder) => ({ folder, bytes: undefined }),
    restore: () => undefined,
    commit: async () => ({ ok: true, sha: "abc123" }),
    nowIso: () => "2026-12-07T10:00:00.000Z",
    runId: "review-write",
  };
  return { runtime, events };
};

const run = async (
  h: Harness,
  argv: readonly string[],
  flags: Record<string, string> = {},
): Promise<Record<string, unknown>> => {
  const definition = createReviewCommandDefinition(h.runtime);
  return (await definition.handler({
    command: "review",
    flags,
    argv: [],
    positionals: [...argv],
    brand: { binaryName: "jaiship", workingName: "jaiship" } as never,
  })) as Record<string, unknown>;
};

const add = (h: Harness, raisedBy = "reviewer", extra: Record<string, string> = {}) =>
  run(h, ["finding", "add", "GH-999"], {
    "--category": "code",
    "--materiality": "material",
    "--raised-by": raisedBy,
    "--summary": "the fold drops a reopen",
    "--round": "1",
    ...extra,
  });

describe("TC-16 an illegal status transition appends nothing", () => {
  test("the five statuses are the declared set", () => {
    expect([...REVIEW_FINDING_STATUSES]).toEqual([
      "raised",
      "resolved",
      "closed",
      "withdrawn",
      "accepted",
    ]);
  });

  test("the list's next command names the reviewer round after the latest reviewer verdict", async () => {
    const h = harness();
    // Only the pre-code reader has a verdict: the reviewer is still on round 1.
    await run(h, ["verdict", "GH-999"], {
      "--reader": "pre-code-reader",
      "--round": "1",
      "--verdict": "fail",
    });
    const first = await run(h, ["finding", "list", "GH-999"]);
    expect((first.data as Record<string, unknown>).nextCommand).toBe(
      "review verdict GH-999 --reader reviewer --round 1 --verdict pass",
    );
    // The reviewer's round 1 lands: the next command names round 2.
    await run(h, ["verdict", "GH-999"], {
      "--reader": "reviewer",
      "--round": "1",
      "--verdict": "fail",
    });
    const second = await run(h, ["finding", "list", "GH-999"]);
    expect((second.data as Record<string, unknown>).nextCommand).toBe(
      "review verdict GH-999 --reader reviewer --round 2 --verdict pass",
    );
  });

  test("a verdict's identity carries the reader, so two readers at one round never collide", () => {
    // DEC-18: the reviewer's round-1 fail must not replay the pre-code reader's
    // round-1 fail; the identity includes the reader beside the round and the
    // verdict.
    const preCodeReader = buildReviewVerdict({
      changeRef: "GH-999",
      reader: "pre-code-reader",
      round: 1,
      verdict: "fail",
    });
    const reviewer = buildReviewVerdict({
      changeRef: "GH-999",
      reader: "reviewer",
      round: 1,
      verdict: "fail",
    });
    expect(preCodeReader.ok).toBe(true);
    expect(reviewer.ok).toBe(true);
    if (!preCodeReader.ok || !reviewer.ok) return;
    expect(reviewer.request.eventKey).not.toBe(preCodeReader.request.eventKey);
    // A re-run with the same reader, round and verdict is an idempotent replay.
    const replay = buildReviewVerdict({
      changeRef: "GH-999",
      reader: "reviewer",
      round: 1,
      verdict: "fail",
    });
    expect(replay.ok && replay.request.eventKey).toBe(reviewer.request.eventKey);
  });

  test("a resolution then a withdrawal is refused", async () => {
    const h = harness();
    await add(h);
    await run(h, ["finding", "resolve", "GH-999", "RFIND-01"], {
      "--by": "coder",
      "--step": "PH-01-S01",
    });
    const before = h.events.length;
    const result = await run(h, ["finding", "withdraw", "GH-999", "RFIND-01"], {
      "--by": "reviewer",
    });
    expect((result.error as { code?: string } | undefined)?.code).toBe("change.schema.invalid");
    expect(h.events).toHaveLength(before);
  });

  test("a withdrawn finding cannot be resolved or accepted", async () => {
    const h = harness();
    await add(h);
    await run(h, ["finding", "withdraw", "GH-999", "RFIND-01"], { "--by": "reviewer" });
    const before = h.events.length;
    const resolved = await run(h, ["finding", "resolve", "GH-999", "RFIND-01"], {
      "--by": "coder",
      "--note": "fixed",
    });
    expect((resolved.error as { code?: string } | undefined)?.code).toBe("change.schema.invalid");
    const accepted = await run(h, ["finding", "accept", "GH-999", "RFIND-01"], {
      "--by": "pm",
      "--reason": "fine",
      "--expires": "2026-12-31",
    });
    expect((accepted.error as { code?: string } | undefined)?.code).toBe("change.schema.invalid");
    expect(h.events).toHaveLength(before);
  });

  test("only the raiser withdraws its finding", async () => {
    const h = harness();
    await add(h);
    const result = await run(h, ["finding", "withdraw", "GH-999", "RFIND-01"], {
      "--by": "coder",
    });
    expect((result.error as { code?: string } | undefined)?.code).toBe("change.role.forbidden");
    expect(h.events).toHaveLength(1);
  });

  test("a mechanical finding carries no materiality and an unknown finding is refused", async () => {
    const h = harness();
    const mechanical = await run(h, ["finding", "add", "GH-999"], {
      "--category": "format",
      "--raised-by": "lint",
      "--summary": "a blank line",
    });
    expect(mechanical.error).toBeUndefined();
    expect((mechanical.data as { finding?: { checkableBy?: string } }).finding?.checkableBy).toBe(
      "lint",
    );
    const withMateriality = await run(h, ["finding", "add", "GH-999"], {
      "--category": "format",
      "--raised-by": "lint",
      "--summary": "a blank line",
      "--materiality": "material",
    });
    expect((withMateriality.error as { code?: string } | undefined)?.code).toBe(
      "change.schema.invalid",
    );
    const missing = await run(h, ["finding", "resolve", "GH-999", "RFIND-99"], {
      "--by": "coder",
      "--note": "nothing",
    });
    expect((missing.error as { code?: string } | undefined)?.code).toBe("change.ref.unresolved");
  });

  test("a non-material security finding carries its reason", async () => {
    const h = harness();
    const refused = await run(h, ["finding", "add", "GH-999"], {
      "--category": "security",
      "--materiality": "useful",
      "--raised-by": "reviewer",
      "--summary": "a weak default",
      "--round": "1",
    });
    expect((refused.error as { code?: string } | undefined)?.code).toBe("change.schema.invalid");
    const accepted = await run(h, ["finding", "add", "GH-999"], {
      "--category": "security",
      "--materiality": "useful",
      "--raised-by": "reviewer",
      "--summary": "a weak default",
      "--round": "1",
      "--non-material-reason": "no path reaches it",
    });
    expect(accepted.error).toBeUndefined();
  });
});

describe("GH-532 compaction boundary seam on review verdict", () => {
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

  test("a triggered verdict returns the review-boundary directive with reader scope and one record", async () => {
    const h = harness();
    const scopes: unknown[] = [];
    const observer = makeObserver(() => ({ observed: true, currentTokens: 1200 }));
    const sink = makeSink();
    Object.assign(h.runtime, {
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
    const result = await run(h, ["verdict", "GH-999"], {
      "--reader": "reviewer",
      "--round": "1",
      "--verdict": "pass",
    });
    expect(result.error).toBeUndefined();
    expect(scopes).toEqual([{ role: "reviewer", profile: "fast", model: "m1" }]);
    expect((result.data as Record<string, unknown>).compaction).toEqual({
      recommended: true,
      reason: "review-boundary",
      currentTokens: 1200,
      softLimit: 1000,
    });
    expect(observer.calls()).toBe(1);
    expect(sink.records).toHaveLength(1);
    expect((sink.records[0] as Record<string, unknown>).outcome).toBe("directive");
  });

  test("an attached port is invoked once, non-boundary verbs stay silent, and a refusal lands nothing", async () => {
    const h = harness();
    const portCalls: unknown[] = [];
    Object.assign(h.runtime, {
      compaction: {
        resolvePolicy: (scope: unknown) => resolveCompactionSettings(values(), {}, scope as never),
        observeUsage: () => ({ observed: true, currentTokens: 1200 }),
        port: { invoke: (input: unknown) => portCalls.push(input) },
        telemetry: makeSink().fn,
      },
    });
    const ported = await run(h, ["verdict", "GH-999"], {
      "--reader": "reviewer",
      "--round": "1",
      "--verdict": "pass",
    });
    expect(ported.error).toBeUndefined();
    expect((ported.data as Record<string, unknown>).compaction).toBeUndefined();
    expect(portCalls).toHaveLength(1);

    const scopes: unknown[] = [];
    const observer = makeObserver(() => ({ observed: true, currentTokens: 1200 }));
    const quiet = harness();
    Object.assign(quiet.runtime, {
      compaction: {
        resolvePolicy: (scope: unknown) => {
          scopes.push(scope);
          return resolveCompactionSettings(values(), {}, scope as never);
        },
        observeUsage: observer.fn,
        telemetry: makeSink().fn,
      },
    });
    await run(quiet, ["finding", "list", "GH-999"]);
    await run(quiet, ["rounds", "allowed", "GH-999"], { "--reader": "reviewer", "--round": "2" });
    expect(scopes).toHaveLength(0);
    expect(observer.calls()).toBe(0);

    const refused = harness();
    Object.assign(refused.runtime, {
      compaction: {
        resolvePolicy: () => ({
          ok: false,
          error: { kind: "config", code: "config.value.invalid", key: "compaction.enabled" },
        }),
        observeUsage: observer.fn,
      },
    });
    const failure = await run(refused, ["verdict", "GH-999"], {
      "--reader": "reviewer",
      "--round": "1",
      "--verdict": "pass",
    });
    expect((failure.error as { code?: string } | undefined)?.code).toBe("config.value.invalid");
    expect(refused.events).toHaveLength(0);
    expect(observer.calls()).toBe(0);
  });

  test("disabled boundary and unobserved or invalid usage trigger nothing", async () => {
    const disabled = harness();
    const disabledScopes: unknown[] = [];
    const disabledObserver = makeObserver(() => ({ observed: true, currentTokens: 1200 }));
    Object.assign(disabled.runtime, {
      compaction: {
        resolvePolicy: (scope: unknown) => {
          disabledScopes.push(scope);
          return resolveCompactionSettings(
            values({ boundaries: { phase: true, workflow: true, review: false } }),
            {},
            scope as never,
          );
        },
        observeUsage: disabledObserver.fn,
      },
    });
    const off = await run(disabled, ["verdict", "GH-999"], {
      "--reader": "reviewer",
      "--round": "1",
      "--verdict": "pass",
    });
    expect(off.error).toBeUndefined();
    expect(disabledScopes).toHaveLength(1);
    expect(disabledObserver.calls()).toBe(0);

    for (const response of [
      () => ({ observed: false }),
      () => ({ observed: true, currentTokens: -1 }),
      () => ({ observed: true, currentTokens: 1.5 }),
      () => Promise.reject(new Error("observer failed")),
    ]) {
      const h = harness();
      Object.assign(h.runtime, {
        compaction: {
          resolvePolicy: (scope: unknown) =>
            resolveCompactionSettings(values(), {}, scope as never),
          observeUsage: makeObserver(response).fn,
          telemetry: makeSink().fn,
        },
      });
      const result = await run(h, ["verdict", "GH-999"], {
        "--reader": "reviewer",
        "--round": "1",
        "--verdict": "pass",
      });
      expect(result.error).toBeUndefined();
      expect((result.data as Record<string, unknown>).compaction).toBeUndefined();
    }
  });
});

/* ------------------------------ GH-599 review round seat ------------------------------ */

const SEAT_FOLDER = "/changes/2026-12/fixture";
const SEAT_RECORD: ReviewSeatRecord = {
  seat: "reviewer",
  role: "reviewer",
  provider: "b",
  model: "secondary-model",
  profile: "secondary",
  substituted: true,
  replacedSeat: {
    profile: "primary",
    seat: "reviewer",
    provider: "parked",
    model: "parked-model",
  },
};

type SeatProducerHarness = Harness & {
  readonly files: Map<string, string>;
  readonly commits: { files: readonly string[]; message: unknown; body?: string }[];
};

const seatProducerHarness = (
  input: {
    readonly files?: Record<string, string>;
    readonly resolution?: ReviewSeatRecord;
    readonly resolvedModel?: string;
  } = {},
): SeatProducerHarness => {
  const base = harness();
  const files = new Map<string, string>(Object.entries(input.files ?? {}));
  const commits: { files: readonly string[]; message: unknown; body?: string }[] = [];
  const resolution = input.resolution ?? SEAT_RECORD;
  const resolvedModel = input.resolvedModel ?? "b/secondary-model";
  const runtime: ReviewCommandRuntime = {
    ...base.runtime,
    events: () => ({
      ok: true,
      events: [...base.events],
      folder: SEAT_FOLDER,
      file: `${SEAT_FOLDER}/events.jsonl`,
    }),
    commit: async (paths, message, body) => {
      commits.push({
        files: paths,
        message,
        ...(body === undefined ? {} : { body: body as string }),
      });
      return { ok: true, sha: `seat-sha-${String(commits.length)}` };
    },
    readTextFile: (path) => files.get(path),
    writeTextFile: (path, text) => {
      files.set(path, text);
      return true;
    },
    removeTextFile: (path) => files.delete(path),
    parseYaml: (text) => {
      const parsed = port.parse(text);
      return parsed.ok ? { ok: true as const, value: parsed.value } : { ok: false as const };
    },
    resolveReviewerSeat: () => ({
      ok: true as const,
      resolution,
      resolvedModel,
    }),
  };
  return { runtime, events: base.events, files, commits };
};

const humanVerdictText = (h: SeatProducerHarness, data: Record<string, unknown>): string => {
  const definition = createReviewCommandDefinition(h.runtime);
  return (
    definition.humanText?.(data, { binaryName: "jaiship", workingName: "jaiship" } as never) ?? ""
  );
};

describe("GH-599 TC-01 review round-start receipt and verdict review_seat producer", () => {
  test("round-start writes the receipt and verdict merges review_seat and renders the seat line", async () => {
    const artifactPath = `${SEAT_FOLDER}/code-review/review-iter-1.yaml`;
    const receiptPath = `${SEAT_FOLDER}/code-review/round-start-1.yaml`;
    const h = seatProducerHarness({
      files: {
        [artifactPath]: "version: 1\niteration: 1\nstatus: FAIL\nsummary: an existing key\n",
      },
    });
    const started = await run(h, ["round-start", "GH-999"], {
      "--round": "1",
      "--role": "reviewer",
    });
    expect(started.error).toBeUndefined();
    const startData = started.data as Record<string, unknown>;
    expect(startData.arm).toBe("review-round-start");
    expect(startData.resolvedModel).toBe("b/secondary-model");
    expect(startData.reviewSeat).toEqual(SEAT_RECORD);
    const receiptText = h.files.get(receiptPath);
    expect(receiptText).toBeDefined();
    const parsedReceipt = receiptText === undefined ? undefined : port.parse(receiptText);
    expect(parsedReceipt?.ok).toBe(true);
    if (parsedReceipt === undefined || !parsedReceipt.ok) return;
    const receiptValue = parsedReceipt.value as Record<string, unknown>;
    expect(receiptValue.review_seat).toEqual(SEAT_RECORD);
    expect(Object.keys(receiptValue.review_seat as Record<string, unknown>).sort()).toEqual([
      "model",
      "profile",
      "provider",
      "replacedSeat",
      "role",
      "seat",
      "substituted",
    ]);
    const parsedSeat = parseReviewSeatRecord(receiptValue.review_seat);
    expect(parsedSeat).toEqual(SEAT_RECORD);
    if (parsedSeat === undefined) return;
    expect(classifyReviewSeatRound(parsedSeat)).toEqual({
      substituted: true,
      independent: true,
      nonIndependent: false,
    });
    expect(h.commits[0]?.files).toEqual([receiptPath]);
    expect(h.events).toHaveLength(0);

    const verdictResult = await run(h, ["verdict", "GH-999"], {
      "--reader": "reviewer",
      "--round": "1",
      "--verdict": "pass",
    });
    expect(verdictResult.error).toBeUndefined();
    const verdictData = verdictResult.data as Record<string, unknown>;
    expect(verdictData.reviewSeat).toEqual(SEAT_RECORD);
    const mergedText = h.files.get(artifactPath);
    expect(mergedText).toBeDefined();
    const parsedMerged = mergedText === undefined ? undefined : port.parse(mergedText);
    expect(parsedMerged?.ok).toBe(true);
    if (parsedMerged === undefined || !parsedMerged.ok) return;
    expect(parsedMerged.value).toEqual({
      version: 1,
      iteration: 1,
      status: "FAIL",
      summary: "an existing key",
      review_seat: SEAT_RECORD,
    });
    expect(h.commits).toHaveLength(2);
    expect(h.commits[1]?.files).toEqual([`${SEAT_FOLDER}/events.jsonl`, artifactPath]);
    const text = humanVerdictText(h, verdictData);
    expect(text).toContain("role=reviewer");
    expect(text).toContain("seat=reviewer");
    expect(text).toContain("provider=b");
    expect(text).toContain("model=secondary-model");
    expect(text).toContain("profile=secondary");
    expect(text).toContain("substituted=yes");
    expect(text).toContain("replacedSeat=primary/reviewer/parked/parked-model");
  });

  test("a record without a receipt or review_seat block reads and renders unchanged without rewrite", async () => {
    const artifactPath = `${SEAT_FOLDER}/code-review/review-iter-1.yaml`;
    const original = "version: 1\niteration: 1\nstatus: PASS\n";
    const h = seatProducerHarness({ files: { [artifactPath]: original } });
    const verdictResult = await run(h, ["verdict", "GH-999"], {
      "--reader": "reviewer",
      "--round": "1",
      "--verdict": "pass",
    });
    expect(verdictResult.error).toBeUndefined();
    const data = verdictResult.data as Record<string, unknown>;
    expect(data.reviewSeat).toBeUndefined();
    expect(h.files.get(artifactPath)).toBe(original);
    expect(h.commits.at(-1)?.files).toEqual([`${SEAT_FOLDER}/events.jsonl`]);
    expect(humanVerdictText(h, data)).toBe(
      "jaiship review verdict GH-999 round=1\nverdict pass  round_earned=yes\nclosed \nnext review finding list GH-999",
    );
  });
});

describe("GH-599 RFIND-11 written receipts and artifacts roll back on refusal", () => {
  test("round-start restores a pre-existing receipt when the commit port refuses", async () => {
    const receiptPath = `${SEAT_FOLDER}/code-review/round-start-1.yaml`;
    const original = "review_seat: {seat: previous}\n";
    const h = seatProducerHarness({ files: { [receiptPath]: original } });
    Object.assign(h.runtime, {
      commit: async () => ({ ok: false, code: "commit.staging-blocked", detail: "refused" }),
    });
    const result = await run(h, ["round-start", "GH-999"], {
      "--round": "1",
      "--role": "reviewer",
    });
    expect((result.error as Record<string, unknown> | undefined)?.code).toBe(
      "commit.staging-blocked",
    );
    expect(h.files.get(receiptPath)).toBe(original);
  });

  test("round-start removes a newly written receipt when the commit port refuses", async () => {
    const receiptPath = `${SEAT_FOLDER}/code-review/round-start-1.yaml`;
    const h = seatProducerHarness();
    Object.assign(h.runtime, {
      commit: async () => ({ ok: false, code: "commit.staging-blocked", detail: "refused" }),
    });
    const result = await run(h, ["round-start", "GH-999"], {
      "--round": "1",
      "--role": "reviewer",
    });
    expect(result.error).toBeDefined();
    expect(h.files.has(receiptPath)).toBe(false);
  });

  test("verdict restores the review artifact when the gated append refuses", async () => {
    const artifactPath = `${SEAT_FOLDER}/code-review/review-iter-1.yaml`;
    const receiptPath = `${SEAT_FOLDER}/code-review/round-start-1.yaml`;
    const original = "version: 1\niteration: 1\nstatus: FAIL\nsummary: an existing key\n";
    const receipt =
      "review_seat:\n  seat: reviewer\n  role: reviewer\n  provider: b\n  model: secondary-model\n  profile: secondary\n  substituted: true\n";
    const h = seatProducerHarness({
      files: { [artifactPath]: original, [receiptPath]: receipt },
    });
    Object.assign(h.runtime, {
      append: () => ({ ok: false, code: "state.append.refused", detail: "refused" }),
    });
    const result = await run(h, ["verdict", "GH-999"], {
      "--reader": "reviewer",
      "--round": "1",
      "--verdict": "pass",
    });
    expect((result.error as Record<string, unknown> | undefined)?.code).toBe(
      "state.append.refused",
    );
    expect(h.files.get(artifactPath)).toBe(original);
  });

  test("verdict removes a newly written review artifact when the commit port refuses", async () => {
    const artifactPath = `${SEAT_FOLDER}/code-review/review-iter-1.yaml`;
    const receiptPath = `${SEAT_FOLDER}/code-review/round-start-1.yaml`;
    const receipt =
      "review_seat:\n  seat: reviewer\n  role: reviewer\n  provider: b\n  model: secondary-model\n  profile: secondary\n  substituted: true\n";
    const h = seatProducerHarness({ files: { [receiptPath]: receipt } });
    Object.assign(h.runtime, {
      commit: async () => ({ ok: false, code: "commit.staging-blocked", detail: "refused" }),
    });
    const result = await run(h, ["verdict", "GH-999"], {
      "--reader": "reviewer",
      "--round": "1",
      "--verdict": "pass",
    });
    expect(result.error).toBeDefined();
    expect(h.files.has(artifactPath)).toBe(false);
  });
});

describe("GH-599 TC-11 legacy review records and closed vocabularies stay unchanged", () => {
  test("a legacy review record without receipt or block parses and renders unchanged", async () => {
    const artifactPath = `${SEAT_FOLDER}/code-review/review-iter-1.yaml`;
    const original = "version: 1\niteration: 1\nstatus: FAIL\nsummary: legacy\n";
    const h = seatProducerHarness({ files: { [artifactPath]: original } });
    const result = await run(h, ["verdict", "GH-999"], {
      "--reader": "reviewer",
      "--round": "1",
      "--verdict": "fail",
    });
    expect(result.error).toBeUndefined();
    const data = result.data as Record<string, unknown>;
    expect(data.reviewSeat).toBeUndefined();
    expect(h.files.get(artifactPath)).toBe(original);
    expect(humanVerdictText(h, data)).toBe(
      "jaiship review verdict GH-999 round=1\nverdict fail  round_earned=yes\nclosed \nnext review finding list GH-999",
    );
  });

  test("a review.verdict event without seat fields keeps its declared payload keys and identity", () => {
    const built = buildReviewVerdict({
      changeRef: "GH-999",
      reader: "reviewer",
      round: 1,
      verdict: "fail",
    });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(Object.keys(built.request.payload).sort()).toEqual(["iteration", "verdict"]);
    expect(built.request.payload).not.toHaveProperty("review_seat");
    const replay = buildReviewVerdict({
      changeRef: "GH-999",
      reader: "reviewer",
      round: 1,
      verdict: "fail",
    });
    expect(replay.ok && replay.request.eventKey).toBe(built.request.eventKey);
  });

  test("no capsule kind, writer or payload key is added and the receipt is not a capsule event", () => {
    expect([...CAPSULE_EVENT_KINDS]).toEqual([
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
      "gate.run",
      "archive.created",
      "delivery.paused",
      "delivery.resumed",
    ]);
    expect([...CAPSULE_WRITERS]).toEqual([
      "phase",
      "commit",
      "verify",
      "closeout",
      "contract",
      "step",
      "review",
      "archive",
      "dispatch",
    ]);
    expect(CAPSULE_PAYLOAD_FIELDS["review.verdict"]).toEqual({
      required: ["iteration", "verdict"],
      optional: ["artifact"],
    });
    expect(CAPSULE_EVENT_KINDS as readonly string[]).not.toContain("review.round-start");
    expect(CAPSULE_EVENT_KINDS as readonly string[]).not.toContain("review.seat");
  });

  test("the earned-round rule and the second-seat rule keep their delivered behavior", () => {
    const first = reviewRoundsAllowed({
      reader: "reviewer",
      round: 1,
      findings: [],
      largeChange: false,
      changeRef: "GH-999",
    });
    expect(first.allowed).toBe(true);
    const second = reviewRoundsAllowed({
      reader: "reviewer",
      round: 2,
      findings: [],
      largeChange: false,
      changeRef: "GH-999",
    });
    expect(second.allowed).toBe(false);
    const reviewer = readFileSync(join(process.cwd(), ".opencode/agents/reviewer.md"), "utf8");
    expect(reviewer).toContain(
      "A second seat joins round 1 only for a change whose flags include `security`",
    );
    const pm = readFileSync(join(process.cwd(), ".opencode/agents/pm.md"), "utf8");
    expect(pm).toContain(
      "Dispatch the second reviewer seat only when the change carries `security`, only in round 1",
    );
  });
});

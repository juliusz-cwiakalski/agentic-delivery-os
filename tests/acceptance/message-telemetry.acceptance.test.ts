/**
 * GH-521 acceptance — the additive `commit.telemetry.message` record and its
 * tolerant read (AC-21, design section 5.9 and AC-12 of the ticket).
 *
 * This suite PASSES on the base tree and activates when PH-06 lands the field.
 * It is green before delivery because the delivery preflight executes every
 * cited command, so an acceptance suite that is red on base would block the
 * change that is supposed to make it green.
 *
 * What is pinned:
 *
 * 1. Tolerance (green on every tree): a record landed without a `message`
 *    member reads with no error and no exception, and every delivered
 *    `delivery.commit.telemetry.v1` member survives the read. The read invents
 *    no member of its own.
 * 2. The additive shape (activates at PH-06): two capability probes read the
 *    telemetry producer's own answer, never the presence of a key in an
 *    arbitrary object.
 *    a. The writer probe hands a message identity to `appendCommitTelemetry`
 *       and asks whether the payload it wrote carries the member.
 *    b. The reader probe stores a payload that carries the member directly and
 *       asks whether the verified read exposes it. This arm cannot be satisfied
 *       by the writer alone, so a producer that lands the member but strips it
 *       on read is caught.
 *    Capability is either answer. While neither answers (the base tree) the
 *    suite asserts the type-level contract and records that the base drops the
 *    member. Once either answers, the suite requires BOTH: the writer persists
 *    the exact three-member shape (`templateId`, `templateVersion`, a 64-hex
 *    `contextHash`), the read exposes it unchanged, and a commit landed through
 *    the delivered path carries it. A landed record that omits the member or
 *    carries a wrong shape fails from that moment on, because the capability
 *    guard has already been satisfied by the producer's own probe.
 *
 * The `jaiship message explain <sha>` surface that prints the same members is
 * the `message` family's own obligation and is covered by its command suite
 * (`tests/behaviour/message-command.test.ts`), not restated here.
 *
 * Every case drives the delivered composition: both probes go through the
 * delivered writer and the delivered verified read, and the landed case runs a
 * real commit through `tests/fixtures/commit/harness.ts` on the deterministic
 * template path (both transports unavailable, which is what production
 * reports). No case reads a live credential, reaches the network, or writes the
 * live tree.
 */
import { describe, expect, test } from "bun:test";
import type {
  CommitTelemetryRecord,
  StateJsonValue,
} from "../../packages/core/src/contracts/index";
import {
  appendCommitTelemetry,
  commitTelemetryRecordKey,
  readCommitTelemetry,
} from "../../packages/core/src/state/index";
import { COMMIT_REF, seedDirtyTree, telemetryPayloads } from "../behaviour/commit-support";
import type { CommitHarness } from "../fixtures/commit/harness";
import { withCommitHarness } from "../fixtures/commit/harness";

const SEED = { "README.md": "# fixture\n", "src/existing.ts": "export const v = 1;\n" } as const;

/** The delivered DM-1 key set no additive member may displace. */
const DELIVERED_KEYS = [
  "schemaId",
  "changeRef",
  "commitSha",
  "messageSource",
  "transport",
  "tokenSpend",
  "landedAt",
] as const;

const NO_TRANSPORT = {
  coreInference: { available: false },
  harnessOneShot: { available: false },
} as const;

const LEGACY_SHA = "0".repeat(40);
const RAW_PROBE_SHA = "1".repeat(40);
const LEGACY_LANDED_AT = "2026-12-13T10:00:00Z";

/** The additive member's declared shape (AC-21). */
type MessageIdentity = {
  readonly templateId: string;
  readonly templateVersion: string;
  readonly contextHash: string;
};

/**
 * The record type plus the additive member. The intersection is assignable to
 * the delivered record on both trees, so the suite compiles before and after
 * PH-06, and it carries the declared contract: a record MAY carry `message`,
 * and if it does, the member is these three strings.
 */
type AdditiveTelemetryRecord = CommitTelemetryRecord & {
  readonly message?: MessageIdentity;
};

/** A compile-time pin on the additive contract; the call is also typechecked. */
const additiveContract = <T extends CommitTelemetryRecord>(record: T): AdditiveTelemetryRecord =>
  record;

const asRecord = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;

/** The three members, or `undefined` when the value is not the declared shape. */
const messageIdentityOf = (carrier: Record<string, unknown>): MessageIdentity | undefined => {
  const message = asRecord(carrier.message);
  if (message === undefined) return undefined;
  const { templateId, templateVersion, contextHash } = message;
  if (typeof templateId !== "string" || templateId.length === 0) return undefined;
  if (typeof templateVersion !== "string" || templateVersion.length === 0) return undefined;
  if (typeof contextHash !== "string" || !/^[0-9a-f]{64}$/.test(contextHash)) return undefined;
  return { templateId, templateVersion, contextHash };
};

/** A legacy record: the shape every record landed before this change has. */
const legacyRecord = (): CommitTelemetryRecord => ({
  schemaId: "delivery.commit.telemetry.v1",
  changeRef: COMMIT_REF,
  commitSha: LEGACY_SHA,
  messageSource: "template",
  transport: "none",
  tokenSpend: { inputTokens: 0, outputTokens: 0 },
  landedAt: LEGACY_LANDED_AT,
});

/**
 * Store a `commit.telemetry` payload as written, bypassing the writer's mapping.
 * The reader probe asks the delivered verified read whether the module has
 * adopted the member, independently of the writer.
 */
const appendRawPayload = (harness: CommitHarness, payload: StateJsonValue): boolean => {
  const acquired = harness.store.acquireFence("acceptance-raw-probe", COMMIT_REF);
  if (!acquired.ok) return false;
  const handle = acquired.value.handle;
  const appended = harness.store.append(handle, {
    kind: "commit.telemetry",
    recordKey: commitTelemetryRecordKey(COMMIT_REF),
    payload,
    workItemRef: COMMIT_REF,
  });
  const released = harness.store.releaseFence(handle);
  return appended.ok && released.ok;
};

/** The record the delivered verified read returns for one commit sha. */
const readRecordOf = (harness: CommitHarness, sha: string): Record<string, unknown> | undefined => {
  const read = readCommitTelemetry(harness.store, COMMIT_REF);
  if (!read.ok) return undefined;
  const record = read.value.records.find((entry) => entry.commitSha === sha);
  return record === undefined ? undefined : (record as unknown as Record<string, unknown>);
};

describe("AC-21 a record without the message member reads tolerantly", () => {
  test("the read answers `ok`, throws nothing, and keeps every delivered member", async () => {
    await withCommitHarness(async (harness) => {
      const appended = appendCommitTelemetry(
        harness.store,
        "acceptance-legacy-record",
        additiveContract(legacyRecord()),
      );
      expect(appended.ok).toBe(true);

      const payload = telemetryPayloads(harness)[0];
      expect(payload, "the writer landed the record").toBeDefined();
      if (payload === undefined) return;
      for (const key of DELIVERED_KEYS) {
        expect(Object.hasOwn(payload, key), `delivered member ${key}`).toBe(true);
      }

      const read = readCommitTelemetry(harness.store, COMMIT_REF);
      expect(read.ok, "a record without `message` still reads").toBe(true);
      if (!read.ok) return;
      expect(read.value.records).toHaveLength(1);
      const record = read.value.records[0] as unknown as Record<string, unknown>;
      expect(record.schemaId).toBe("delivery.commit.telemetry.v1");
      expect(record.changeRef).toBe(COMMIT_REF);
      expect(record.commitSha).toBe(LEGACY_SHA);
      expect(record.messageSource).toBe("template");
      expect(record.transport).toBe("none");
      expect(record.landedAt).toBe(LEGACY_LANDED_AT);
      expect(Object.hasOwn(record, "message"), "the read invents no member").toBe(false);
      expect(record.message).toBeUndefined();
    });
  }, 30_000);
});

describe("AC-21 the producer carries the additive message identity", () => {
  test("the producer's own answer activates the exact shape, on write, on read and on a landed commit", async () => {
    const supplied: MessageIdentity = {
      templateId: "commit.standalone",
      templateVersion: "1.0.0",
      contextHash: `${"9f2c1a".repeat(10)}abcd`,
    };
    expect(supplied.contextHash).toMatch(/^[0-9a-f]{64}$/);

    await withCommitHarness(
      async (harness) => {
        // Probe a: hand the writer a message identity and read back its payload.
        const probeRecord = additiveContract({ ...legacyRecord(), message: supplied });
        const appended = appendCommitTelemetry(
          harness.store,
          "acceptance-writer-probe",
          probeRecord,
        );
        expect(appended.ok).toBe(true);
        const writerPayload = telemetryPayloads(harness).find(
          (payload) => payload.commitSha === LEGACY_SHA,
        );
        if (writerPayload === undefined) throw new Error("expected the writer probe record");
        const writtenIdentity = messageIdentityOf(writerPayload);

        // Probe b: store a payload carrying the member as written, and ask the
        // verified read whether the module exposes it.
        const rawStored = appendRawPayload(harness, {
          ...legacyRecord(),
          commitSha: RAW_PROBE_SHA,
          message: { ...supplied },
        });
        expect(rawStored, "the probe payload is stored").toBe(true);
        const readIdentity = (() => {
          const record = readRecordOf(harness, RAW_PROBE_SHA);
          return record === undefined ? undefined : messageIdentityOf(record);
        })();

        // The producer's capability: either arm answering means the member is
        // adopted by the module; neither answering is the base tree.
        if (writtenIdentity === undefined && readIdentity === undefined) {
          expect(Object.hasOwn(writerPayload, "message")).toBe(false);
          const rawRecord = readRecordOf(harness, RAW_PROBE_SHA);
          expect(rawRecord).toBeDefined();
          expect(Object.hasOwn(rawRecord ?? {}, "message")).toBe(false);
          return;
        }

        // PH-06 has adopted the member: both arms must now hold, exactly.
        expect(writtenIdentity, "the writer persists the supplied message identity").toBeDefined();
        expect(writtenIdentity).toEqual(supplied);
        expect(Object.keys(asRecord(writerPayload.message) ?? {}).sort()).toEqual([
          "contextHash",
          "templateId",
          "templateVersion",
        ]);
        expect(readIdentity, "the verified read exposes the recorded identity").toEqual(supplied);

        // Production must conform: a commit landed through the delivered path
        // carries the member. A landed record that omits it fails here.
        seedDirtyTree(harness);
        const run = await harness.runCommit([COMMIT_REF]);
        expect(run.exitCode).toBe(0);
        const landed = telemetryPayloads(harness).find(
          (payload) => payload.commitSha !== LEGACY_SHA && payload.commitSha !== RAW_PROBE_SHA,
        );
        expect(landed, "the landed commit wrote its telemetry record").toBeDefined();
        if (landed === undefined) return;
        expect(
          messageIdentityOf(landed),
          "a landed commit's record carries message { templateId, templateVersion, contextHash } (AC-21)",
        ).toBeDefined();
        for (const key of DELIVERED_KEYS) {
          expect(Object.hasOwn(landed, key), `delivered member ${key}`).toBe(true);
        }
      },
      { seedFiles: SEED, availability: NO_TRANSPORT },
    );
  }, 30_000);
});

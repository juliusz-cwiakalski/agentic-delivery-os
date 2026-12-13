/**
 * TC-GH222-007/008/009 — the explicit guided salvage operation: truncate to the
 * last valid frame, append the classified salvage record as durable truth,
 * quarantine the post-tear bytes outside every read path, and report evidence
 * naming the truncation position and quarantined extent only.
 */
import { describe, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  STATE_SALVAGE_PAYLOAD_SCHEMA,
  STATE_SALVAGE_RECORD_KEY,
  STATE_SALVAGE_RECORD_KIND,
  STATE_SCHEMA_VERSION,
  type StateJsonValue,
  type StateServiceOperationRequest,
  type StateServiceResult,
  type StateStorePort,
} from "../../packages/core/src/contracts/index";
import { buildRecord } from "../../packages/core/src/state/ledger";
import {
  createStateServiceClient,
  createStateServiceEngine,
  createStateServiceServer,
} from "../../packages/core/src/state/service/index";
import {
  ledgerBytes,
  ledgerPath,
  ledgerText,
  makeIdentity,
  makeTempRoot,
  openStore,
  quarantineDirectory,
  quarantineFiles,
  quarantinePath,
  removeRoot,
  salvageTail,
  withinFence,
} from "../fixtures/state/harness";
import { createSyncClientTransport } from "../fixtures/state/service-harness";
import {
  archiveDirectory,
  type CliRun,
  ensureHeader,
  groupLedgerPath,
  identityFor,
  openStore as openComposedStore,
  runComposed,
  runState,
  stateRootOf,
  writeLedger,
} from "../fixtures/state/shard-harness";

const PAYLOAD_CANARY = "planted-payload-salvage-77b1";
const TAIL_CANARY = "tail-bytes-canary-4f2a";
const POSIX = process.platform !== "win32";

const utf8Length = (text: string): number => new TextEncoder().encode(text).length;

const seed = (store: StateStorePort, records: readonly unknown[]): void => {
  withinFence(store, "writer", (handle) => {
    for (const [index, payload] of records.entries()) {
      const appended = store.append(handle, {
        kind: "park",
        recordKey: `key-${index + 1}`,
        payload: payload as never,
      });
      expect(appended.ok).toBe(true);
    }
  });
};

/** A terminal framing break: one complete, unframeable line at the tail. */
const plantTerminalFramingBreak = (text: string): string => `${text}{not-framed}\n`;

/** A terminal truncated tail: an unterminated final fragment. */
const plantTruncatedTail = (text: string, fragment: string): string => `${text}${fragment}`;

const tailGeometry = (
  text: string,
): { prefixBytes: number; tailBytes: number; position: number } => {
  const prefixCharacters = text.lastIndexOf("\n") + 1;
  const prefixBytes = utf8Length(text.slice(0, prefixCharacters));
  return {
    prefixBytes,
    tailBytes: utf8Length(text) - prefixBytes,
    position: text.split("\n").length,
  };
};

describe("TC-GH222-007 salvage happy path: truncate, record, quarantine, evidence", () => {
  test("a terminal tear salvages into verified truth and returns extent evidence", () => {
    const root = makeTempRoot("gh222-salvage-happy");
    try {
      const identity = makeIdentity(root);
      // The indexed kind: salvage must not treat the index as truth.
      const { store } = openStore(identity, { driver: "sqlite" });
      seed(store, [PAYLOAD_CANARY, { n: 2 }, 0, false]);
      const intact = ledgerText(identity);
      const tornText = plantTerminalFramingBreak(intact);
      writeFileSync(ledgerPath(identity), tornText);
      const indexBefore = `${root}/index.workspace-a.sqlite`;
      const indexBytes = readFileSync(indexBefore);

      // The torn store is verified torn before salvage (non-vacuity).
      const tornRead = store.readRecords();
      expect(tornRead.ok).toBe(false);

      const salvaged = salvageTail(store);
      expect(salvaged.ok).toBe(true);
      if (!salvaged.ok) return;
      expect(salvaged.value.salvaged).toBe(true);
      if (!salvaged.value.salvaged) return;
      const report = salvaged.value.report;

      expect(report.ledgerPath).toBe(ledgerPath(identity));
      expect(report.keptRecords).toBe(4);
      expect(report.sequence).toBe(5);
      expect(report.truncationOffset).toBe(utf8Length(intact));
      expect(report.quarantinedBytes).toBe(utf8Length("{not-framed}\n"));
      expect(report.quarantinePath.startsWith(quarantineDirectory(identity))).toBe(true);
      expect(report.quarantinePath).not.toContain("documents.");
      expect(report.quarantinePath).not.toContain("index.");
      expect(salvaged.value.evidence.rebuild).toBeUndefined();
      expect(salvaged.value.evidence.repair).toBeUndefined();
      // Salvage neither read nor rewrote the derived index: it is not truth.
      expect(readFileSync(indexBefore).equals(indexBytes)).toBe(true);

      // The ledger now ends at a complete, verifiable frame preceded by every
      // pre-tear record; the final record is the classified salvage record.
      const verified = store.readRecords();
      expect(verified.ok).toBe(true);
      if (!verified.ok) return;
      expect(verified.value.records).toHaveLength(5);
      const last = verified.value.records[4];
      expect(last?.kind).toBe(STATE_SALVAGE_RECORD_KIND);
      expect(last?.key).toBe(STATE_SALVAGE_RECORD_KEY);
      expect(last?.schemaVersion).toBe(STATE_SCHEMA_VERSION);
      expect(last?.sequence).toBe(5);
      const payload = last?.payload as Record<string, unknown>;
      expect(payload.schemaId).toBe(STATE_SALVAGE_PAYLOAD_SCHEMA);
      expect(payload.tearPosition).toBe(5);
      expect(payload.truncationOffset).toBe(report.truncationOffset);
      expect(payload.quarantinedBytes).toBe(report.quarantinedBytes);
      expect(payload.quarantinePath).toBe(report.quarantinePath);
      expect(payload.keptRecords).toBe(4);
      expect(JSON.stringify(payload)).not.toContain(PAYLOAD_CANARY);
      expect(JSON.stringify(payload)).not.toContain("checksum");

      // Post-salvage reads serve the preserved values exactly.
      const read = store.read({ requiredKeys: ["key-1", "key-3", "key-4"] });
      expect(read.ok).toBe(true);
      if (read.ok) {
        expect(read.value.values).toEqual({ "key-1": PAYLOAD_CANARY, "key-3": 0, "key-4": false });
        expect(read.value.evidence.recordCount).toBe(5);
      }

      // A quarantine artifact exists outside the served namespaces.
      expect(quarantineFiles(identity)).toHaveLength(1);
      expect(existsSync(report.quarantinePath)).toBe(true);
    } finally {
      removeRoot(root);
    }
  });

  test("a truncated tail salvages the same way (both terminal tear shapes)", () => {
    const root = makeTempRoot("gh222-salvage-truncated");
    try {
      const identity = makeIdentity(root);
      const { store } = openStore(identity);
      seed(store, [{ n: 1 }, { n: 2 }]);
      const fragment = `{"schemaVersion":"${STATE_SCHEMA_VERSION}","kind":"park","key":"key-3"`;
      writeFileSync(ledgerPath(identity), plantTruncatedTail(ledgerText(identity), fragment));

      const salvaged = salvageTail(store);
      expect(salvaged.ok).toBe(true);
      if (!salvaged.ok || !salvaged.value.salvaged) return;
      expect(salvaged.value.report.keptRecords).toBe(2);
      expect(salvaged.value.report.quarantinedBytes).toBe(utf8Length(fragment));
      const verified = store.readRecords();
      if (verified.ok) expect(verified.value.records).toHaveLength(3);
    } finally {
      removeRoot(root);
    }
  });
});

describe("TC-GH222-008 salvage preserves every pre-tear record byte-for-byte", () => {
  test("the valid prefix is byte-identical and no pre-tear value is altered", () => {
    const root = makeTempRoot("gh222-salvage-preserve");
    try {
      const identity = makeIdentity(root);
      const { store } = openStore(identity);
      const records = [
        PAYLOAD_CANARY,
        0,
        "",
        false,
        { nested: { list: [1, null, "x"] }, empty: {} },
      ];
      seed(store, records);
      const prefix = ledgerText(identity);
      const prefixLines = prefix.split("\n").filter((line) => line !== "");
      expect(prefixLines).toHaveLength(records.length);
      const torn = plantTruncatedTail(prefix, '{"schemaVersion":"delivery.state.v1"');
      writeFileSync(ledgerPath(identity), torn);

      const salvaged = salvageTail(store);
      expect(salvaged.ok).toBe(true);
      if (!salvaged.ok || !salvaged.value.salvaged) return;

      const after = ledgerText(identity);
      expect(after.startsWith(prefix)).toBe(true);
      // Removing the salvage record reproduces the original prefix exactly.
      const salvageLine = after.slice(prefix.length);
      expect(after.slice(0, prefix.length)).toBe(prefix);
      expect(`${after.slice(0, prefix.length)}${salvageLine}`).toBe(after);
      expect(salvageLine.trimEnd().split("\n")).toHaveLength(1);

      const verified = store.readRecords();
      expect(verified.ok).toBe(true);
      if (!verified.ok) return;
      const preTear = verified.value.records.slice(0, records.length);
      expect(preTear.map((record) => record.payload)).toEqual(records as never);
      expect(preTear.map((record) => record.sequence)).toEqual([1, 2, 3, 4, 5]);
      expect(verified.value.records[records.length]?.kind).toBe(STATE_SALVAGE_RECORD_KIND);
      // Every pre-tear serialized line is byte-identical to the captured one.
      const afterLines = after.split("\n").filter((line) => line !== "");
      expect(afterLines.slice(0, records.length)).toEqual(prefixLines);
      // The salvage record duplicates no pre-tear payload content.
      expect(salvageLine).not.toContain(PAYLOAD_CANARY);
      expect(salvageLine).not.toContain(`"empty"`);
    } finally {
      removeRoot(root);
    }
  });
});

describe("TC-GH222-009 post-tear bytes are quarantined and never served as content", () => {
  test("the quarantine artifact holds the exact tail bytes and no read path serves them", () => {
    const root = makeTempRoot("gh222-salvage-quarantine");
    try {
      const identity = makeIdentity(root);
      const { store } = openStore(identity);
      seed(store, [{ n: 1 }, { n: 2 }, { n: 3 }]);
      const prefix = ledgerText(identity);
      const fragment = `{"schemaVersion":"delivery.state.v1","kind":"park","key":"tail","payload":"${TAIL_CANARY}"`;
      const torn = plantTruncatedTail(prefix, fragment);
      writeFileSync(ledgerPath(identity), torn);
      const capturedTail = Buffer.from(fragment, "utf8");
      const geometry = tailGeometry(torn);

      const salvaged = salvageTail(store);
      expect(salvaged.ok).toBe(true);
      if (!salvaged.ok || !salvaged.value.salvaged) return;
      const report = salvaged.value.report;

      // The artifact holds exactly the original post-tear bytes.
      expect(readFileSync(report.quarantinePath).equals(capturedTail)).toBe(true);
      expect(report.quarantinedBytes).toBe(capturedTail.length);
      expect(report.quarantinedBytes).toBe(geometry.tailBytes);
      expect(report.truncationOffset).toBe(geometry.prefixBytes);
      expect(report.quarantinePath).toBe(
        quarantinePath(
          identity,
          `tail-${geometry.position}-${geometry.prefixBytes}-${geometry.tailBytes}.bytes`,
        ),
      );
      // Evidence names the path and extent only.
      const rendered = JSON.stringify(report);
      expect(rendered).not.toContain(TAIL_CANARY);
      expect(rendered).not.toContain("checksum");
      expect(rendered).not.toContain(PAYLOAD_CANARY);

      // No documented read path serves the tail canary.
      const outcomes = [
        store.read({ requiredKeys: [] }),
        store.readRecords(),
        store.checkIntegrity(),
      ];
      for (const outcome of outcomes) {
        expect(JSON.stringify(outcome)).not.toContain(TAIL_CANARY);
        expect(JSON.stringify(outcome)).not.toContain("tail-bytes");
      }
      // The quarantine artifact is not inside the served documents directory.
      expect(report.quarantinePath).not.toContain("documents.");

      if (POSIX) {
        // The store permission contract applies to quarantine artifacts.
        const mode = statSync(report.quarantinePath).mode & 0o777;
        expect(mode).toBe(0o600);
      }
    } finally {
      removeRoot(root);
    }
  });

  test("a foreign-permission quarantine artifact is detected, not accepted", () => {
    const root = makeTempRoot("gh222-salvage-foreign-perms");
    try {
      const identity = makeIdentity(root);
      const { store } = openStore(identity);
      seed(store, [{ n: 1 }]);
      const torn = plantTruncatedTail(ledgerText(identity), '{"partial":true');
      writeFileSync(ledgerPath(identity), torn);
      const geometry = tailGeometry(torn);
      const artifact = quarantinePath(
        identity,
        `tail-${geometry.position}-${geometry.prefixBytes}-${geometry.tailBytes}.bytes`,
      );
      const fragment = torn.slice(torn.length - '{"partial":true'.length);
      const directory = quarantineDirectory(identity);
      if (POSIX) {
        mkdirSync(directory, { recursive: true, mode: 0o700 });
        writeFileSync(artifact, fragment);
        chmodSync(artifact, 0o644);
      }
      const before = ledgerBytes(identity);
      const salvaged = salvageTail(store);
      if (POSIX) {
        expect(salvaged.ok).toBe(false);
        if (!salvaged.ok) expect(salvaged.error.code).toBe("state.permission.denied");
        expect(ledgerBytes(identity).equals(before)).toBe(true);
      } else {
        // Windows ACL verification is not claimed by a Linux run.
        expect(typeof salvaged.ok).toBe("boolean");
      }
    } finally {
      removeRoot(root);
    }
  });
});

// ---------------------------------------------------------------------------
// GH-518 AC-02 (security/data) — the composed salvage verb over the invoking
// store. One base-aware classification serves the dry run and the apply, so a
// compacted (archived) root is a reported no-op in both modes; a terminal tail
// is truncated with quarantine and exactly one state.salvage record; and a
// mid-record corruption refuses with every ledger byte identical. The envelope,
// the evidence and the record carry offsets, counts and position only.
// ---------------------------------------------------------------------------

const ENVELOPE_FIELDS = [
  "arm",
  "verb",
  "dryRun",
  "salvaged",
  "records",
  "removedBytes",
  "removedRecords",
  "quarantine",
  "position",
] as const;

const envelopeDataOf = (run: CliRun): Record<string, unknown> | undefined => {
  const data = run.envelope?.["data"];
  return typeof data === "object" && data !== null ? (data as Record<string, unknown>) : undefined;
};

const envelopeErrorOf = (run: CliRun): Record<string, unknown> | undefined => {
  const error = run.envelope?.["error"];
  return typeof error === "object" && error !== null
    ? (error as Record<string, unknown>)
    : undefined;
};

const pickEnvelope = (data: Record<string, unknown> | undefined): Record<string, unknown> =>
  Object.fromEntries(ENVELOPE_FIELDS.map((field) => [field, data?.[field]]));

/** One ledger line's record when it is the salvage record. */
const salvageLinesOf = (text: string): readonly Record<string, unknown>[] =>
  text
    .split("\n")
    .filter((line) => line !== "")
    .flatMap((line) => {
      try {
        const record = JSON.parse(line) as Record<string, unknown>;
        return record.kind === STATE_SALVAGE_RECORD_KIND ? [record] : [];
      } catch {
        return [];
      }
    });

const parkRecord = (sequence: number): ReturnType<typeof buildRecord> =>
  buildRecord("park", `key-${sequence}`, sequence, { sequence });

/**
 * A compacted invoking (group) store: records 1-3 sealed under `archive/` and
 * an active ledger that starts at the derived base 4. `state verify` already
 * composes this shape; salvage must classify it the same way.
 */
const plantCompactedGroupStore = (root: string): { archive: string; active: string } => {
  // ensureHeader opens the store first, so the directory it creates carries the
  // store's own permission policy (a pre-created 0755 dir would refuse the fence).
  ensureHeader(root);
  mkdirSync(archiveDirectory(root), { recursive: true });
  const archive = join(archiveDirectory(root), "1-3.jsonl");
  writeLedger(archive, [parkRecord(1), parkRecord(2), parkRecord(3)]);
  const active = groupLedgerPath(root);
  writeLedger(active, [parkRecord(4), parkRecord(5)]);
  return { archive, active };
};

describe("GH-518 AC-02 the composed salvage verb classifies at the derived base", () => {
  test("a compacted verified ledger is a reported no-op in dry-run and apply", async () => {
    const base = makeTempRoot("gh518-salvage-compacted-noop");
    try {
      const root = await stateRootOf(base);
      const { archive, active } = plantCompactedGroupStore(root);
      const ledgerBefore = readFileSync(active);
      const archiveBefore = readFileSync(archive);

      // Non-vacuity: the composed read already verifies the compacted store.
      const verified = await runComposed(base, ["state", "verify", "--json"]);
      expect(verified.exitCode).toBe(0);
      expect(envelopeDataOf(verified)?.["records"]).toBe(5);

      const dry = await runComposed(base, ["state", "salvage", "--dry-run", "--json"]);
      expect(dry.exitCode).toBe(0);
      const dryData = envelopeDataOf(dry);
      expect(dryData?.["arm"]).toBe("state");
      expect(dryData?.["verb"]).toBe("salvage");
      expect(dryData?.["dryRun"]).toBe(true);
      expect(dryData?.["salvaged"]).toBe(false);
      expect(readFileSync(active).equals(ledgerBefore)).toBe(true);
      expect(readFileSync(archive).equals(archiveBefore)).toBe(true);

      const applied = await runComposed(base, ["state", "salvage", "--json"]);
      expect(applied.exitCode).toBe(0);
      const appliedData = envelopeDataOf(applied);
      expect(appliedData?.["dryRun"]).toBe(false);
      expect(appliedData?.["salvaged"]).toBe(false);
      expect(readFileSync(active).equals(ledgerBefore)).toBe(true);
      expect(readFileSync(archive).equals(archiveBefore)).toBe(true);
      expect(salvageLinesOf(readFileSync(active, "utf8"))).toHaveLength(0);
    } finally {
      removeRoot(base);
    }
  });

  test("a terminal tail at the compacted active end truncates with quarantine and one salvage record", async () => {
    const base = makeTempRoot("gh518-salvage-compacted-tail");
    try {
      const root = await stateRootOf(base);
      const { active } = plantCompactedGroupStore(root);
      const complete = readFileSync(active);
      const fragment = `{"schemaVersion":"${STATE_SCHEMA_VERSION}","kind":"park","key":"key-6","payload":"${TAIL_CANARY}"`;
      writeFileSync(active, `${complete.toString("utf8")}${fragment}`);
      const tornBytes = readFileSync(active);

      const tornRead = await runComposed(base, ["state", "verify", "--json"]);
      expect(tornRead.exitCode).toBe(2);
      expect(envelopeErrorOf(tornRead)?.["code"]).toBe("state.store.torn");

      const dry = await runComposed(base, ["state", "salvage", "--dry-run", "--json"]);
      expect(dry.exitCode).toBe(0);
      const dryData = envelopeDataOf(dry);
      expect(dryData?.["dryRun"]).toBe(true);
      expect(typeof dryData?.["position"]).toBe("number");
      expect(dryData?.["removedBytes"]).toBe(Buffer.byteLength(fragment));
      expect(JSON.stringify(dryData)).not.toContain(TAIL_CANARY);
      // The dry run writes zero bytes, so the ledger stays torn and byte-identical.
      expect(readFileSync(active).equals(tornBytes)).toBe(true);
      const dryAgain = await runComposed(base, ["state", "salvage", "--dry-run", "--json"]);
      expect(pickEnvelope(envelopeDataOf(dryAgain))).toEqual(pickEnvelope(dryData));
      expect(readFileSync(active).equals(tornBytes)).toBe(true);

      const applied = await runComposed(base, ["state", "salvage", "--json"]);
      expect(applied.exitCode).toBe(0);
      const appliedData = envelopeDataOf(applied);
      expect(appliedData?.["salvaged"]).toBe(true);
      expect(appliedData?.["removedBytes"]).toBe(Buffer.byteLength(fragment));
      expect(appliedData?.["records"]).toBe(6);

      // Only the terminal tail was removed: every earlier byte is identical.
      const after = readFileSync(active);
      expect(after.subarray(0, complete.length).equals(complete)).toBe(true);
      const afterText = after.toString("utf8");
      expect(afterText).not.toContain(TAIL_CANARY);

      // Exactly one classified salvage record, carrying position/extent only.
      const salvageRecords = salvageLinesOf(afterText);
      expect(salvageRecords).toHaveLength(1);
      const salvagePayload = salvageRecords[0]?.["payload"];
      expect(JSON.stringify(salvagePayload)).not.toContain(TAIL_CANARY);
      expect(JSON.stringify(salvagePayload)).not.toContain("checksum");
      expect(JSON.stringify(appliedData)).not.toContain(TAIL_CANARY);
      expect(JSON.stringify(appliedData)).not.toContain("checksum");

      // The removed bytes are preserved in a private artifact outside the
      // served namespaces, and the evidence names that artifact.
      const quarantine = appliedData?.["quarantine"];
      expect(typeof quarantine).toBe("string");
      if (typeof quarantine !== "string") return;
      expect(existsSync(quarantine)).toBe(true);
      expect(readFileSync(quarantine).equals(Buffer.from(fragment, "utf8"))).toBe(true);
      expect(quarantine).not.toContain("documents.");
      expect(quarantine).not.toContain("/index.");
      expect(quarantine).toContain("quarantine.");
      if (POSIX) {
        expect(statSync(quarantine).mode & 0o777).toBe(0o600);
      }

      // A repeat apply is a reported no-op and appends nothing further.
      const repeat = await runComposed(base, ["state", "salvage", "--json"]);
      expect(repeat.exitCode).toBe(0);
      expect(envelopeDataOf(repeat)?.["salvaged"]).toBe(false);
      expect(salvageLinesOf(readFileSync(active, "utf8"))).toHaveLength(1);
    } finally {
      removeRoot(base);
    }
  });

  test("a planted mid-record corruption is classified distinctly and mutates no byte", async () => {
    const base = makeTempRoot("gh518-salvage-mid-record");
    try {
      const root = await stateRootOf(base);
      ensureHeader(root);
      const ledger = groupLedgerPath(root);
      writeLedger(ledger, [parkRecord(1), parkRecord(2), parkRecord(3)]);
      // Record 2's payload disagrees with its checksum; records 1 and 3 stay valid.
      const lines = readFileSync(ledger, "utf8").split("\n");
      const record = JSON.parse(lines[1] as string) as Record<string, unknown>;
      lines[1] = JSON.stringify({ ...record, payload: TAIL_CANARY });
      writeFileSync(ledger, lines.join("\n"));
      const before = readFileSync(ledger);
      const beforeDigest = Buffer.from(before).toString("base64");

      const dry = await runComposed(base, ["state", "salvage", "--dry-run", "--json"]);
      const applied = await runComposed(base, ["state", "salvage", "--json"]);
      for (const run of [dry, applied]) {
        expect(run.exitCode).toBe(2);
        const error = envelopeErrorOf(run);
        expect(error?.["code"]).toBe("state.store.torn");
        // The position reaches the operator and the failure carries no payload.
        expect(run.stdout + run.stderr).toMatch(/record\D{0,16}2\b/iu);
        expect(JSON.stringify(error)).not.toContain(TAIL_CANARY);
        expect(JSON.stringify(error)).not.toContain("checksum");
      }

      // Every ledger byte is identical: no truncation, no quarantine, no record.
      expect(readFileSync(ledger).equals(before)).toBe(true);
      expect(readFileSync(ledger).toString("base64")).toBe(beforeDigest);
      expect(existsSync(quarantineDirectory(makeIdentity(root, { workspaceId: "default" })))).toBe(
        false,
      );
      expect(readFileSync(ledger, "utf8")).not.toContain(STATE_SALVAGE_RECORD_KIND);
    } finally {
      removeRoot(base);
    }
  });
});

// ---------------------------------------------------------------------------
// GH-518 AC-02 (service-backed) — the composed salvage dry run answers while a
// resident service owns the bytes: the service serves the same base-aware
// classification its apply reads, so a live service never refuses the read-only
// dry run and no byte changes.
// ---------------------------------------------------------------------------

/** Serve the same preview body the production admin composition returns. */
const salvagePreviewAdmin =
  (store: StateStorePort) =>
  (_root: string, request: StateServiceOperationRequest): StateServiceResult<StateJsonValue> => {
    if (request.operation !== "salvagePreview") {
      return { ok: false, error: { reason: "service-unavailable", detail: "not composed" } };
    }
    const preview = store.salvagePreview;
    if (preview === undefined) {
      return { ok: false, error: { reason: "service-unavailable", detail: "state.store.unknown" } };
    }
    const planned = preview();
    if (!planned.ok) {
      return {
        ok: true,
        value: {
          status: "torn",
          code: planned.error.code,
          position: planned.error.location.record ?? null,
          path: planned.error.location.path,
        },
      };
    }
    const plan = planned.value;
    return {
      ok: true,
      value:
        plan.status === "no-op"
          ? { status: "no-op", records: plan.records }
          : {
              status: "salvageable",
              position: plan.position,
              keptRecords: plan.keptRecords,
              truncationOffset: plan.truncationOffset,
              removedBytes: plan.removedBytes,
              removedRecords: plan.removedRecords,
              quarantinedBytes: plan.quarantinedBytes,
            },
    };
  };

describe("GH-518 AC-02 a live service answers the salvage dry run and writes nothing", () => {
  test("the service-backed dry run returns the tear classification with no byte changed", async () => {
    const base = makeTempRoot("gh518-salvage-service-live");
    try {
      const root = join(base, "store");
      const { active } = plantCompactedGroupStore(root);
      const complete = readFileSync(active);
      const fragment = `{"schemaVersion":"${STATE_SCHEMA_VERSION}","kind":"park","key":"key-6","payload":"${TAIL_CANARY}"`;
      writeFileSync(active, `${complete.toString("utf8")}${fragment}`);
      const tornBytes = readFileSync(active);

      // The service's store is the same composed store the apply classifies
      // through; the admin serves its read-only preview body.
      const store = openComposedStore(root);
      const server = createStateServiceServer({
        buildId: "salvage-preview",
        primaryRoot: root,
        servedRoots: [root],
        now: () => 1,
        load: () => ({ ok: true, value: createStateServiceEngine() }),
        foldOutboxLag: () => ({
          pending: 0,
          inFlight: 0,
          applied: 0,
          deadLettered: 0,
          dropped: 0,
        }),
        commit: () => ({ ok: true, value: { outcomes: [], records: 0, fsyncLatencyMs: 0 } }),
        admin: salvagePreviewAdmin(store),
        status: (servedRoot) => ({
          root: servedRoot,
          seq: 0,
          byteOffset: 0,
          lastChecksum: "",
          records: 0,
        }),
      });
      const client = createStateServiceClient({
        identity: identityFor(root),
        transport: createSyncClientTransport(server),
        client: { pid: 4000, processStartMs: 1, buildId: "salvage-preview" },
      });

      // The composed store behind the service carries the classification.
      expect(client.salvagePreview).toBeDefined();

      const dry = await runState(["salvage", "--dry-run", "--json"], client);
      expect(dry.exitCode).toBe(0);
      const dryData = envelopeDataOf(dry);
      expect(dryData?.["dryRun"]).toBe(true);
      expect(dryData?.["salvaged"]).toBe(false);
      expect(typeof dryData?.["position"]).toBe("number");
      expect(dryData?.["removedBytes"]).toBe(Buffer.byteLength(fragment));
      expect(JSON.stringify(dryData)).not.toContain(TAIL_CANARY);

      // The dry run writes zero bytes: the ledger stays byte-identical and torn,
      // and no quarantine artifact appears.
      expect(readFileSync(active).equals(tornBytes)).toBe(true);
      expect(existsSync(quarantineDirectory(makeIdentity(root, { workspaceId: "default" })))).toBe(
        false,
      );

      // A repeat dry run answers with the same deterministic envelope.
      const again = await runState(["salvage", "--dry-run", "--json"], client);
      expect(pickEnvelope(envelopeDataOf(again))).toEqual(pickEnvelope(dryData));
      expect(readFileSync(active).equals(tornBytes)).toBe(true);
    } finally {
      removeRoot(base);
    }
  });
});

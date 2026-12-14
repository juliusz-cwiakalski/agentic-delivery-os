/**
 * GH-487 acceptance — AC-31..AC-33: the one-time split of the delivered ledger.
 *
 * AC-31: a torn source is refused `state.store.torn` with the record position and
 * zero mutation. AC-32: the split preserves the exact record multiset by
 * (kind, key, payload, checksum), attributes every document by family, keeps
 * per-shard sequences contiguous, keeps the group store's audit chain
 * verifiable, preserves the pre-split source bytes, and is `already-split` on a
 * re-run. AC-33: an interrupted run (the change shard written, the group ledger
 * and source byte-unchanged, the marker absent) resumes to the same per-shard
 * counts and digests without rewriting the existing shard or duplicating a
 * record.
 *
 * The source fixture is a valid delivered ledger built from real audit-chain
 * records and the delivered frame builder; the split runs through the production
 * composition (`state split --json`) over a temporary state root. On the base
 * tree `state split` is not a verb, so every case fails on its first split
 * assertion; the fixture itself is written and verified before the split runs.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { StateJsonValue } from "../../packages/core/src/contracts/index";
import { verifyAuditChain } from "../../packages/core/src/state/index";
import { appendAuditFacts } from "../fixtures/state/harness";
import {
  copyAuditChainKey,
  documentsIn,
  ensureHeader,
  groupLedgerPath,
  ledgerIn,
  makeRoot,
  openStore,
  readRecords,
  removeRoot,
  renumber,
  runComposed,
  sequencesOf,
  sha256File,
  shardDirectory,
  stateRootOf,
  tamperChecksumAt,
  writeLedger,
} from "../fixtures/state/shard-harness";

const REF = "GH-487";
const CLOSEOUT_ARGUMENTS = { deliveryState: "done" } as const;

type SourceRecord = {
  readonly kind: string;
  readonly key: string;
  readonly payload: StateJsonValue;
};

const multisetOf = (records: readonly Record<string, unknown>[]): string[] =>
  records
    .map((record) =>
      [
        String(record.kind),
        String(record.key),
        JSON.stringify(record.payload),
        String(record.checksum),
      ].join("\u0000"),
    )
    .sort();

const closeoutPayload = (): StateJsonValue => ({
  schemaId: "delivery.closeout.operation.v1",
  operationId: "1".padStart(64, "0"),
  workItemRef: REF,
  engine: "git",
  capabilityContext: "supported",
  operation: "transition-work-item",
  arguments: CLOSEOUT_ARGUMENTS,
  target: { systemName: "github", entityId: "1" },
  outcome: "applied",
  evidence: [{ name: "operation", value: "transition-work-item" }],
  timestamp: "2026-12-12T00:00:00Z",
});

const blockerPayload = (): StateJsonValue => ({
  schemaId: "delivery.blocker.question.v1",
  id: "Q1",
  type: "spec-ambiguity",
  audience: "owner",
  lane: "lane-1",
  ref: REF,
  question: "which shard?",
  options: [],
  askedAt: "2026-12-12T00:00:00Z",
});

const sourceRecords = (): { readonly records: SourceRecord[]; readonly auditRoot: string } => {
  const auditRoot = makeRoot("audit-source");
  const store = openStore(auditRoot);
  for (let index = 0; index < 2; index += 1) {
    const appended = appendAuditFacts(store, { scope: "default" });
    expect(appended.ok).toBe(true);
  }
  const audits = readRecords(groupLedgerPath(auditRoot)).map((record) => ({
    kind: String(record.kind),
    key: String(record.key),
    payload: record.payload as StateJsonValue,
  }));
  const records: SourceRecord[] = [
    { kind: "phase.transition", key: `phase.transitions:${REF}`, payload: { changeRef: REF } },
    { kind: "blocker.question", key: "blockers.questions:Q1", payload: blockerPayload() },
    { kind: "closeout.operation", key: `closeout.operations:${REF}`, payload: closeoutPayload() },
    {
      kind: "commit.telemetry",
      key: `commit.telemetry:${REF}`,
      payload: { changeRef: REF, runId: "run-1" },
    },
    {
      kind: "document",
      key: `document:phase-state.${REF}.json`,
      payload: { changeRef: REF, phases: {} },
    },
    { kind: "queue.park", key: "queue.park:1", payload: { reason: "quota" } },
    { kind: "queue.lease", key: "queue.lease:1", payload: { ref: REF } },
    ...audits,
    { kind: "document", key: "document:queue-graph.json", payload: { queue: [1] } },
  ];
  return { records, auditRoot };
};

const seedSource = async (
  label: string,
): Promise<{
  readonly base: string;
  readonly root: string;
  readonly records: SourceRecord[];
  readonly auditRoot: string;
  readonly sourceDigest: string;
}> => {
  const base = makeRoot(label);
  const root = await stateRootOf(base);
  const { records, auditRoot } = sourceRecords();
  ensureHeader(root);
  writeLedger(groupLedgerPath(root), renumber(records));
  copyAuditChainKey(auditRoot, root);
  for (const name of readdirSync(root)) {
    if (name.startsWith("index.") || name.startsWith("fence.")) {
      rmSync(join(root, name), { force: true });
    }
  }
  return { base, root, records, auditRoot, sourceDigest: sha256File(groupLedgerPath(root)) };
};

const relevantDigests = (root: string, refs: readonly string[]): Record<string, string> => {
  const files: string[] = [groupLedgerPath(root)];
  for (const name of ["split.default.json"]) {
    if (existsSync(join(root, name))) files.push(join(root, name));
  }
  if (existsSync(join(root, "archive"))) {
    for (const name of readdirSync(join(root, "archive"))) files.push(join(root, "archive", name));
  }
  for (const ref of refs) {
    const ledger = ledgerIn(shardDirectory(root, ref));
    if (ledger !== undefined) files.push(ledger);
  }
  return Object.fromEntries(
    files.filter((path) => existsSync(path)).map((path) => [path, sha256File(path)]),
  );
};

const archiveOf = (root: string): { readonly path: string; readonly name: string } | undefined => {
  const directory = join(root, "archive");
  if (!existsSync(directory)) return undefined;
  const name = readdirSync(directory).find((entry) => entry.startsWith("pre-split."));
  return name === undefined ? undefined : { path: join(directory, name), name };
};

const findGroupLedgerRecords = (root: string): readonly Record<string, unknown>[] => {
  const ledger = join(root, "ledger.default.jsonl");
  return existsSync(ledger) ? readRecords(ledger) : [];
};

describe("AC-31 a torn source is refused state.store.torn with its position and zero mutation", () => {
  test("a checksum tear is refused and the source bytes are unchanged", async () => {
    const { base, root, auditRoot } = await seedSource("split-torn");
    try {
      const source = groupLedgerPath(root);
      tamperChecksumAt(source, 3);
      const before = sha256File(source);

      const run = await runComposed(base, ["state", "split", "--json"]);

      expect(run.exitCode).toBe(2);
      const error = run.envelope?.error as { readonly code?: unknown } | undefined;
      expect(error?.code).toBe("state.store.torn");
      expect(`${run.stdout}${run.stderr}`).toMatch(/record\D{0,16}3\b/iu);
      expect(sha256File(source)).toBe(before);
      expect(existsSync(join(root, "changes"))).toBe(false);
      expect(existsSync(join(root, "split.default.json"))).toBe(false);
      expect(existsSync(join(root, "archive"))).toBe(false);
    } finally {
      removeRoot(base);
      removeRoot(auditRoot);
    }
  });

  test("a truncated source frame is refused with zero mutation", async () => {
    const { base, root, auditRoot } = await seedSource("split-truncated");
    try {
      const source = groupLedgerPath(root);
      const bytes = readFileSync(source);
      writeFileSync(source, bytes.subarray(0, bytes.length - 10), { mode: 0o600 });
      const before = sha256File(source);

      const run = await runComposed(base, ["state", "split", "--json"]);

      expect(run.exitCode).toBe(2);
      const error = run.envelope?.error as { readonly code?: unknown } | undefined;
      expect(error?.code).toBe("state.store.torn");
      expect(sha256File(source)).toBe(before);
      expect(existsSync(join(root, "changes"))).toBe(false);
      expect(existsSync(join(root, "split.default.json"))).toBe(false);
    } finally {
      removeRoot(base);
      removeRoot(auditRoot);
    }
  });
});

describe("AC-32 the split preserves the record multiset, the archive and the audit chain", () => {
  test("the shard union equals the source and a second run writes nothing", async () => {
    const { base, root, records, auditRoot, sourceDigest } = await seedSource("split-continuity");
    try {
      const sourceBytes = readFileSync(groupLedgerPath(root));

      const run = await runComposed(base, ["state", "split", "--json"]);
      expect(run.exitCode).toBe(0);

      expect(existsSync(join(root, "split.default.json"))).toBe(true);
      const archive = archiveOf(root);
      expect(archive).toBeDefined();
      if (archive === undefined) return;
      expect(archive.name).toContain(sourceDigest);
      expect(readFileSync(archive.path)).toEqual(sourceBytes);

      const shard = shardDirectory(root, REF);
      const shardLedger = ledgerIn(shard);
      expect(shardLedger).toBeDefined();
      if (shardLedger === undefined) return;
      expect(sequencesOf(shardLedger)).toEqual([1, 2, 3, 4, 5]);
      expect(readRecords(shardLedger).map((record) => record.key)).toEqual(
        expect.arrayContaining([
          `phase.transitions:${REF}`,
          "blockers.questions:Q1",
          `closeout.operations:${REF}`,
          `commit.telemetry:${REF}`,
          `document:phase-state.${REF}.json`,
        ]),
      );
      const shardDocuments = documentsIn(shard);
      expect(shardDocuments).toBeDefined();
      if (shardDocuments !== undefined) {
        expect(existsSync(join(shardDocuments, `phase-state.${REF}.json`))).toBe(true);
      }

      const group = findGroupLedgerRecords(root);
      expect(sequencesOf(groupLedgerPath(root))).toEqual([1, 2, 3, 4, 5, 6, 7]);
      expect(group.map((record) => record.kind)).toEqual(
        expect.arrayContaining([
          "queue.park",
          "queue.lease",
          "audit.reservation",
          "audit.invocation",
          "document",
        ]),
      );
      const groupDocuments = documentsIn(root);
      expect(groupDocuments).toBeDefined();
      if (groupDocuments !== undefined) {
        expect(existsSync(join(groupDocuments, "queue-graph.json"))).toBe(true);
      }

      const union = [...readRecords(shardLedger), ...findGroupLedgerRecords(root)];
      expect(multisetOf(union)).toEqual(multisetOf(renumber(records) as never));

      const audit = verifyAuditChain(openStore(root));
      expect(audit.ok).toBe(true);
      if (audit.ok) {
        expect(audit.value.verified).toBe(true);
        expect(audit.value.records).toBe(4);
      }

      const beforeSecond = relevantDigests(root, [REF]);
      const second = await runComposed(base, ["state", "split", "--json"]);
      expect(second.exitCode).toBe(0);
      expect(`${second.stdout}${second.stderr}`).toMatch(/already-split/iu);
      expect(relevantDigests(root, [REF])).toEqual(beforeSecond);
    } finally {
      removeRoot(base);
      removeRoot(auditRoot);
    }
  });
});

describe("AC-33 an interrupted split resumes without rewriting or duplicating", () => {
  test("a pre-written change shard is kept and the resumed run completes the split", async () => {
    const { base, root, records, auditRoot, sourceDigest } = await seedSource("split-resume");
    try {
      const sourceBytes = readFileSync(groupLedgerPath(root));
      const changeRecords = renumber(
        records.filter(
          (record) =>
            record.kind !== "queue.park" &&
            record.kind !== "queue.lease" &&
            record.kind !== "audit.reservation" &&
            record.kind !== "audit.invocation" &&
            record.key !== "document:queue-graph.json",
        ),
      );
      expect(changeRecords).toHaveLength(5);

      // The state an interrupted run leaves: the change shard is written and
      // verified, while the source (the group ledger) and the marker are untouched.
      const shard = shardDirectory(root, REF);
      ensureHeader(shard);
      writeLedger(join(shard, "ledger.default.jsonl"), changeRecords);
      const documents = join(shard, "documents.default");
      mkdirSync(documents, { recursive: true, mode: 0o700 });
      writeFileSync(
        join(documents, `phase-state.${REF}.json`),
        `${JSON.stringify({ changeRef: REF, phases: {} })}\n`,
        { mode: 0o600 },
      );
      for (const name of readdirSync(shard)) {
        if (name.startsWith("index.") || name.startsWith("fence.")) {
          rmSync(join(shard, name), { force: true });
        }
      }
      const shardDigestBefore = sha256File(join(shard, "ledger.default.jsonl"));
      expect(existsSync(join(root, "split.default.json"))).toBe(false);
      expect(sha256File(groupLedgerPath(root))).toBe(sourceDigest);

      const run = await runComposed(base, ["state", "split", "--json"]);
      expect(run.exitCode).toBe(0);

      expect(existsSync(join(root, "split.default.json"))).toBe(true);
      expect(sha256File(join(shard, "ledger.default.jsonl"))).toBe(shardDigestBefore);
      expect(sequencesOf(join(shard, "ledger.default.jsonl"))).toEqual([1, 2, 3, 4, 5]);
      expect(sequencesOf(groupLedgerPath(root))).toEqual([1, 2, 3, 4, 5, 6, 7]);

      const archive = archiveOf(root);
      expect(archive).toBeDefined();
      if (archive === undefined) return;
      expect(readFileSync(archive.path)).toEqual(sourceBytes);
    } finally {
      removeRoot(base);
      removeRoot(auditRoot);
    }
  });
});

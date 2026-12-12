/**
 * The dual-run divergence gate (GH-487 AC-22, TDR-0091 D-6).
 *
 * Compare the union of the split shards against the pre-split archive as
 * authority by `(kind, key, payload, checksum)`. Every divergence names its
 * shard and record identity; cutover is eligible only on a zero-divergence run.
 */
import type {
  StateJsonValue,
  StateRecord,
  StateShardDivergence,
  StateShardDualRunReport,
} from "#contracts";

const identityOf = (record: StateRecord): string =>
  [record.kind, record.key, JSON.stringify(record.payload), record.checksum].join("\u0000");

const payloadText = (payload: StateJsonValue): string => JSON.stringify(payload);

/** Compare one split store's records against the archive's matching bucket. */
export const compareShard = (
  shard: string,
  actual: readonly StateRecord[],
  expected: readonly StateRecord[],
): readonly StateShardDivergence[] => {
  const divergences: StateShardDivergence[] = [];
  const expectedByIdentity = new Map<string, StateRecord>();
  for (const record of expected) expectedByIdentity.set(identityOf(record), record);
  const seen = new Set<string>();
  for (const record of actual) {
    const identity = identityOf(record);
    const match = expectedByIdentity.get(identity);
    if (match === undefined) {
      divergences.push({
        shard,
        kind: record.kind,
        key: record.key,
        checksum: record.checksum,
        reason: "extra",
      });
      continue;
    }
    if (payloadText(match.payload) !== payloadText(record.payload)) {
      divergences.push({
        shard,
        kind: record.kind,
        key: record.key,
        checksum: record.checksum,
        reason: "payload",
      });
    } else if (match.checksum !== record.checksum) {
      divergences.push({
        shard,
        kind: record.kind,
        key: record.key,
        checksum: record.checksum,
        reason: "checksum",
      });
    }
    seen.add(identity);
  }
  for (const [identity, record] of expectedByIdentity) {
    if (seen.has(identity)) continue;
    divergences.push({
      shard,
      kind: record.kind,
      key: record.key,
      checksum: record.checksum,
      reason: "missing",
    });
  }
  return divergences;
};

/** The dual-run report over every split bucket (the group store included). */
export const dualRunReport = (
  buckets: readonly {
    readonly shard: string;
    readonly actual: readonly StateRecord[];
    readonly expected: readonly StateRecord[];
  }[],
): StateShardDualRunReport => {
  const divergences = buckets.flatMap((bucket) =>
    compareShard(bucket.shard, bucket.actual, bucket.expected),
  );
  const compared = buckets.reduce((total, bucket) => total + bucket.expected.length, 0);
  return { eligible: divergences.length === 0, compared, divergences };
};

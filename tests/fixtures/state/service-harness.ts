/**
 * Shared harness for the GH-489 state-service suites.
 *
 * Builds the synthetic record lists the in-memory shard indexes, entirely in
 * memory: no suite here writes a ledger file, opens a socket, or reads the
 * real user state directory.
 */
import type { StateRecord } from "../../../packages/core/src/contracts/index";
import { buildRecord } from "../../../packages/core/src/state/ledger";
import {
  createStateServiceEngine,
  type StateServiceEngine,
  type StateServiceEngineOptions,
} from "../../../packages/core/src/state/service/index";

/** The key prefix every synthetic shard record carries. */
export const SHARD_KEY_PREFIX = "shard:";

/** One synthetic shard key for a 1-based ordinal. */
export const shardKey = (ordinal: number): string => `${SHARD_KEY_PREFIX}${ordinal}`;

/** The payload a synthetic shard record carries. */
export const shardPayload = (
  ordinal: number,
): { readonly ordinal: number; readonly bucket: number } => ({
  ordinal,
  bucket: ordinal % 10,
});

/**
 * Build a synthetic ledger of `count` `park` records, one distinct key and one
 * payload per ascending sequence. The list is the in-memory equivalent of a
 * verified ledger load and touches no disk.
 */
export const buildShardRecords = (count: number): readonly StateRecord[] => {
  const records: StateRecord[] = [];
  for (let ordinal = 1; ordinal <= count; ordinal += 1) {
    records.push(buildRecord("park", shardKey(ordinal), ordinal, shardPayload(ordinal)));
  }
  return records;
};

/**
 * Build a synthetic ledger where each record updates one of `keyCount` keys,
 * so a pinned read can be proven older than the latest value.
 */
export const buildUpdatingRecords = (count: number, keyCount = 4): readonly StateRecord[] => {
  const records: StateRecord[] = [];
  for (let ordinal = 1; ordinal <= count; ordinal += 1) {
    const key = `item:${ordinal % keyCount}`;
    records.push(buildRecord("park", key, ordinal, { ordinal }));
  }
  return records;
};

/** Build an engine over a record list, with the optional retention floor. */
export const createShardEngine = (
  records: readonly StateRecord[],
  options: Omit<StateServiceEngineOptions, "records"> = {},
): StateServiceEngine => createStateServiceEngine({ records, ...options });

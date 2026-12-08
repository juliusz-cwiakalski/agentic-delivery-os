/**
 * The retired-consumer inventory (GH-436 AC-37, TC-37; PROOF-38).
 *
 * The `phase` family is retired, not aliased (ODR-0008), and the capsule
 * envelope is v3 with a v1/v2 read path (EVT-CAPSULE-V3). This static inventory
 * proves the two surfaces the retirement leaves behind: the four documented
 * shell fallbacks still exist and invoke no retired CLI verb, and every envelope
 * consumer declares v3 while still accepting v1 and v2.
 *
 * The check reads text, never runtime behaviour. The version identifiers come
 * from the delivered contract so a silent bump to a fourth envelope fails here
 * rather than in a reader that quietly drops a legacy line.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  CAPSULE_ACCEPTED_SCHEMA_IDS,
  CAPSULE_LEGACY_SCHEMA_ID,
  CAPSULE_SCHEMA_ID,
  CAPSULE_V2_SCHEMA_ID,
} from "../../packages/core/src/contracts/capsule";

/** The retired lifecycle family whose verbs are gone. */
export const RETIRED_FAMILY = "phase" as const;

/** A retired CLI verb invocation: `phase list`, `phase complete` or `phase reopen`. */
export const RETIRED_INVOCATION = /\bphase\s+(?:list|complete|reopen)\b/u;

/** The four documented shell fallbacks, which shell out to the harness and invoke no CLI verb. */
export const SHELL_FALLBACKS = [
  "scripts/deliver-ticket.sh",
  "scripts/batch-deliver.sh",
  "scripts/pm-liveness.sh",
  "scripts/ceo-loop.sh",
] as const;

/** The one module that stamps the envelope version onto every appended line. */
export const ENVELOPE_WRITER = "packages/adapters/src/file/capsule.ts";

/** The one module that accepts the delivered envelope identifiers on read. */
export const ENVELOPE_READER = "packages/core/src/domain/capsule.ts";

/** The v3 envelope version the writer must declare. */
export const ENVELOPE_VERSION = CAPSULE_SCHEMA_ID;

/** The legacy identifiers the reader must still accept after the v3 bump. */
export const ENVELOPE_LEGACY = [CAPSULE_LEGACY_SCHEMA_ID, CAPSULE_V2_SCHEMA_ID] as const;

export type ConsumerInventoryFailure = {
  readonly id: string;
  readonly detail: string;
};

/** The text reader plus the envelope vocabulary the assertion runs against. */
export type ConsumerInventorySources = {
  readonly read: (relative: string) => string | undefined;
  readonly accepted: readonly string[];
  readonly version: string;
  readonly legacy: readonly string[];
};

const defaultSources = (root: string): ConsumerInventorySources => ({
  read: (relative) => {
    try {
      return readFileSync(join(root, relative), "utf8");
    } catch {
      return undefined;
    }
  },
  accepted: CAPSULE_ACCEPTED_SCHEMA_IDS,
  version: ENVELOPE_VERSION,
  legacy: ENVELOPE_LEGACY,
});

/**
 * Read the four fallbacks and the two envelope consumers, and report every way
 * the retired surface or the version vocabulary has drifted.
 */
export const runRetiredConsumerInventory = (
  root = process.cwd(),
  sources: Partial<ConsumerInventorySources> = {},
): readonly ConsumerInventoryFailure[] => {
  const resolved: ConsumerInventorySources = { ...defaultSources(root), ...sources };
  const failures: ConsumerInventoryFailure[] = [];

  if (!resolved.accepted.includes(resolved.version)) {
    failures.push({
      id: "envelope",
      detail: "the accepted set does not include the declared v3 envelope",
    });
  }
  for (const legacy of resolved.legacy) {
    if (!resolved.accepted.includes(legacy)) {
      failures.push({
        id: "envelope",
        detail: `the accepted set no longer includes the legacy envelope ${legacy}`,
      });
    }
  }

  const writer = resolved.read(ENVELOPE_WRITER);
  if (writer === undefined) {
    failures.push({ id: ENVELOPE_WRITER, detail: "the envelope writer is missing" });
  } else if (!writer.includes("CAPSULE_SCHEMA_ID")) {
    failures.push({
      id: ENVELOPE_WRITER,
      detail: "the envelope writer no longer declares the v3 schema id",
    });
  }

  const reader = resolved.read(ENVELOPE_READER);
  if (reader === undefined) {
    failures.push({ id: ENVELOPE_READER, detail: "the envelope reader is missing" });
  } else if (!reader.includes("CAPSULE_ACCEPTED_SCHEMA_IDS")) {
    failures.push({
      id: ENVELOPE_READER,
      detail: "the envelope reader no longer accepts the legacy schema ids",
    });
  }

  for (const script of SHELL_FALLBACKS) {
    const text = resolved.read(script);
    if (text === undefined) {
      failures.push({ id: script, detail: "the documented fallback is missing" });
      continue;
    }
    if (!text.startsWith("#!")) {
      failures.push({ id: script, detail: "the documented fallback is not a runnable script" });
    }
    if (RETIRED_INVOCATION.test(text)) {
      failures.push({ id: script, detail: "the fallback invokes the retired phase family" });
    }
  }

  return failures;
};

if (import.meta.main) {
  const failures = runRetiredConsumerInventory();
  for (const failure of failures) process.stderr.write(`${failure.id}: ${failure.detail}\n`);
  process.exitCode = failures.length > 0 ? 1 : 0;
}

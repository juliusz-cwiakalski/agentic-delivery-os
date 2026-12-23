/**
 * GH-412 TC-VOCAB-001 (ODR-0006, DEC-10, NG-9) — no identifier this change
 * coins carries the reserved word for a tracker's own vocabulary. The scan's
 * population is enumerated from the declared contracts, the prompt-required
 * command list, the sync reference page, and the lane config keys, so it cannot
 * silently shrink.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PROMPT_REQUIRED_COMMANDS } from "../../packages/cli/src/help/prompt-required-commands";
import {
  DISPATCH_LANE_CI_WAIT_KEY,
  DISPATCH_LANE_MAX_CONCURRENT_KEY,
  DISPATCH_LANE_MIN_PAID_BALANCE_KEY,
  DISPATCH_LANE_PAID_BALANCE_KEY,
  DISPATCH_LANE_SYNC_ANSWER_OUTCOMES,
  DISPATCH_LANE_SYNC_CAUSES,
  DISPATCH_LANE_SYNC_KEY_PREFIX,
  DISPATCH_LANE_SYNC_PAYLOAD_SCHEMA,
  DISPATCH_LANE_SYNC_RECORD_KIND,
  DISPATCH_LANE_SYNC_RECORD_OUTCOMES,
  QUEUE_ERROR_CODES,
  dispatchLaneSyncCauseEvidenceRef,
  dispatchLaneSyncEvidenceRef,
} from "../../packages/core/src/contracts/index";

const ROOT = process.cwd();
const RESERVED = /project/iu;

const POPULATION: readonly string[] = [
  // The delivered command names pre-date the vocabulary rule; this change
  // coins only `sync`. GH-546 adds the `archive` family name beside it.
  ...PROMPT_REQUIRED_COMMANDS.filter((name) => name === "sync" || name === "archive"),
  DISPATCH_LANE_MAX_CONCURRENT_KEY,
  DISPATCH_LANE_MIN_PAID_BALANCE_KEY,
  DISPATCH_LANE_PAID_BALANCE_KEY,
  DISPATCH_LANE_CI_WAIT_KEY,
  DISPATCH_LANE_SYNC_RECORD_KIND,
  DISPATCH_LANE_SYNC_PAYLOAD_SCHEMA,
  DISPATCH_LANE_SYNC_KEY_PREFIX,
  ...DISPATCH_LANE_SYNC_RECORD_OUTCOMES,
  ...DISPATCH_LANE_SYNC_ANSWER_OUTCOMES,
  ...DISPATCH_LANE_SYNC_CAUSES,
  ...QUEUE_ERROR_CODES,
  "dispatch.multi-repository-unsupported",
  "sync",
  "--check",
  "--head",
  "behind",
  "consumed",
  "laneSync",
  "baseRef",
  dispatchLaneSyncEvidenceRef("synced"),
  dispatchLaneSyncCauseEvidenceRef("auth-rejected"),
];

describe("TC-VOCAB-001 no coined identifier carries the reserved word", () => {
  test("the enumerated population is non-empty and contains the change's identifiers", () => {
    expect(POPULATION.length).toBeGreaterThan(40);
    expect(POPULATION).toContain("lane.max-concurrent-lanes");
    expect(POPULATION).toContain("sync");
    expect(POPULATION).toContain("dispatch.lane-sync");
    expect(POPULATION).toContain("archive");
  });

  test("no population member carries the reserved word", () => {
    for (const identifier of POPULATION) {
      expect(identifier, identifier).not.toMatch(RESERVED);
    }
  });

  test("the sync reference page carries no reserved word in its identifier rows", () => {
    const page = readFileSync(
      join(ROOT, "doc/planning/oss-tooling/milestones/m4/commands/sync.md"),
      "utf8",
    );
    for (const line of page.split("\n")) {
      if (!line.includes("lane.") && !line.includes("dispatch.")) continue;
      expect(line, line).not.toMatch(RESERVED);
    }
  });
});

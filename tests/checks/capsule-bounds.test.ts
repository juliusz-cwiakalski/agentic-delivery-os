/** TC-CAP-005/026 — declared caps and closed vocabularies are single-sourced. */
import { describe, expect, test } from "bun:test";
import {
  CAPSULE_DIFF_ACTIONS,
  CAPSULE_DIFF_MARKER_KINDS,
  CAPSULE_EVENT_KINDS,
  CAPSULE_MAX_BYTES,
  CAPSULE_MAX_CANDIDATE_BYTES,
  CAPSULE_MAX_CANDIDATES,
  CAPSULE_MAX_DIFF_BYTES,
  CAPSULE_MAX_DIFF_FILES,
  CAPSULE_MAX_DIFF_HITS,
  CAPSULE_MAX_EVENT_PAYLOAD_BYTES,
  CAPSULE_MAX_EVENTS,
  CAPSULE_MAX_HUMAN_THREADS,
  CAPSULE_MAX_INDEX_LINES,
  CAPSULE_MAX_RESIDUE_ITEMS,
  CAPSULE_MAX_SESSIONS,
  CAPSULE_RESIDUE_KINDS,
  CAPSULE_WRITERS,
} from "../../packages/core/src/contracts/index";

describe("capsule bounds data", () => {
  test("every declared cap is the pinned positive value", () => {
    expect(
      [
        CAPSULE_MAX_EVENTS,
        CAPSULE_MAX_BYTES,
        CAPSULE_MAX_EVENT_PAYLOAD_BYTES,
        CAPSULE_MAX_CANDIDATES,
        CAPSULE_MAX_CANDIDATE_BYTES,
        CAPSULE_MAX_INDEX_LINES,
        CAPSULE_MAX_RESIDUE_ITEMS,
        CAPSULE_MAX_DIFF_BYTES,
        CAPSULE_MAX_DIFF_FILES,
        CAPSULE_MAX_DIFF_HITS,
        CAPSULE_MAX_HUMAN_THREADS,
        CAPSULE_MAX_SESSIONS,
      ].every((value) => Number.isInteger(value) && value > 0),
    ).toBe(true);
  });

  test("GH-546 schema v5 adds archive.created as the seventeenth kind and archive as the eighth writer; GH-557 v6 adds two pause kinds and the dispatch writer", () => {
    expect(CAPSULE_EVENT_KINDS).toHaveLength(19);
    expect(CAPSULE_EVENT_KINDS).toContain("archive.created");
    expect(CAPSULE_EVENT_KINDS).toContain("delivery.paused");
    expect(CAPSULE_EVENT_KINDS).toContain("delivery.resumed");
    expect(CAPSULE_WRITERS).toHaveLength(9);
    expect(CAPSULE_WRITERS).toContain("archive");
    expect(CAPSULE_WRITERS).toContain("dispatch");
  });

  test("the residue and marker vocabularies stay closed", () => {
    expect(CAPSULE_RESIDUE_KINDS.length).toBe(9);
    expect(new Set(CAPSULE_RESIDUE_KINDS).size).toBe(9);
    expect(CAPSULE_DIFF_MARKER_KINDS.length).toBe(4);
    expect(CAPSULE_DIFF_ACTIONS.length).toBe(4);
  });
});

/**
 * GH-497 AC-07 (PROOF-07, TC-07) — the current truth states the delivered
 * behavior: the overlap read, the order and wave rules, the declaration-advisory
 * rule, the prep wave bound, and the help and release surfaces.
 *
 * Token checks prove presence and absence only; sentence truth is a review
 * attestation.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const read = (path: string): string => readFileSync(join(ROOT, path), "utf8");
const flat = (text: string): string => text.replace(/\s+/g, " ");

const SPEC = "doc/spec/features/feature-delivery-order.md";
const QUEUE_PAGE = "doc/planning/oss-tooling/milestones/m1/commands/queue.md";
const DISPATCH_PAGE = "doc/planning/oss-tooling/milestones/m1/commands/dispatch.md";
const CHANGESET = ".changeset/gh-497-delivery-order-minor.md";

describe("TC-07 the specification and command pages state the delivered behavior", () => {
  test("the delivery-order specification page exists and carries the rules", () => {
    expect(existsSync(join(ROOT, SPEC))).toBe(true);
    const text = flat(read(SPEC));
    for (const token of [
      "delivery.queue-overlap.v1",
      "delivery.order.declaration-missing",
      "delivery.order.declaration-unreadable",
      "lane.max-concurrent-lanes",
      "contract revision",
      "serialized alone",
      "nextWave",
    ]) {
      expect(text, token).toContain(flat(token));
    }
    // The advisory rule is stated, never an enforcement claim.
    expect(text).toContain("The declared paths are advisory");
  });

  test("the queue page documents the overlap read and the agreement with admission", () => {
    const text = flat(read(QUEUE_PAGE));
    for (const token of [
      "queue plan --overlap",
      "delivery.queue-overlap.v1",
      "contract revision",
      "queue.lease-conflict",
    ]) {
      expect(text, token).toContain(flat(token));
    }
  });

  test("the dispatch page documents the prep wave and the cap", () => {
    const text = flat(read(DISPATCH_PAGE));
    for (const token of ["dispatch wave", "lane-cap", "lane.max-concurrent-lanes"]) {
      expect(text, token).toContain(flat(token));
    }
  });

  test("the help entry names the overlap flag and the wave verb", () => {
    const text = flat(read("packages/cli/src/help.ts"));
    expect(text).toContain("--overlap");
    expect(text).toContain("dispatch wave <ref...>");
    expect(text).toContain("queue plan --overlap");
  });

  test("the changeset records the released behavior", () => {
    expect(existsSync(join(ROOT, CHANGESET))).toBe(true);
    const text = flat(read(CHANGESET));
    expect(text).toContain("queue plan --overlap");
    expect(text).toContain("dispatch wave");
  });
});

/**
 * TC-NFR-002 — twenty identical replay writes produce one revision, one event
 * and identical bytes (NFR-2, AC-F7-3).
 */
import { afterEach, describe, expect, test } from "bun:test";
import {
  CONTRACT_V1,
  createHarness,
  type Harness,
  write,
} from "../fixtures/contract/write/harness";

let harness: Harness | undefined;
afterEach(() => {
  harness?.dispose();
  harness = undefined;
});

describe("TC-NFR-002 twenty identical replay writes produce one revision, one event and identical bytes", () => {
  test("twenty identical replay writes produce one revision, one event and identical bytes", async () => {
    const target = createHarness({ contract: CONTRACT_V1 });
    harness = target;
    const request = {
      idempotencyKey: "idem-99999999999999999999999999999999",
      form: { item: { type: "example", statement: "the idempotent criterion" } },
    } as const;

    const applied = await write(target, request);
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    const file = `${target.folder}/chg-GH-901-contract.yaml`;
    const revision = applied.report.revisionAfter;
    const hash = target.hash(file);
    const events = target.events().filter((event) => event.kind === "contract.written").length;
    const commits = target.commits.length;
    const allocations = applied.report.allocations;

    const hashes: string[] = [];
    const revisions: number[] = [];
    for (let run = 0; run < 20; run += 1) {
      const replay = await write(target, request);
      expect(replay.ok).toBe(true);
      if (!replay.ok) return;
      expect(replay.report.replayed).toBe(true);
      expect(replay.report.allocations).toEqual(allocations);
      hashes.push(target.hash(file));
      revisions.push(replay.report.revisionAfter);
    }

    expect(new Set(revisions)).toEqual(new Set([revision]));
    expect(new Set(hashes)).toEqual(new Set([hash]));
    expect(target.events().filter((event) => event.kind === "contract.written")).toHaveLength(
      events,
    );
    expect(target.commits).toHaveLength(commits);

    // The control: a fresh key is a real write.
    const fresh = await write(target, {
      idempotencyKey: "idem-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaab",
      form: request.form,
    });
    expect(fresh.ok).toBe(true);
    if (fresh.ok) {
      expect(fresh.report.revisionAfter).toBe(revision + 1);
      expect(target.hash(file)).not.toBe(hash);
    }
    expect(target.events().filter((event) => event.kind === "contract.written")).toHaveLength(
      events + 1,
    );
  });
});

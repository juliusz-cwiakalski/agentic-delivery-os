/**
 * TC-WRITE-003 — a replay returns the recorded result with one revision and one
 * event (AC-F7-3, AC-G1-8, NFR-2, DM-3).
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

describe("TC-WRITE-003 a replay returns the recorded result with one revision and one event", () => {
  test("a replay returns the recorded result with one revision and one event", async () => {
    const target = createHarness({ contract: CONTRACT_V1 });
    harness = target;

    const first = await write(target, {
      idempotencyKey: "idem-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      form: { item: { type: "example", statement: "the replay criterion" } },
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.report.revisionAfter).toBe(2);
    expect(first.report.replayed).toBe(false);
    const hashAfterWrite = target.hash(`${target.folder}/chg-GH-901-contract.yaml`);
    const eventsAfterWrite = target
      .events()
      .filter((event) => event.kind === "contract.written").length;
    expect(eventsAfterWrite).toBe(1);
    const commitsAfterWrite = target.commits.length;

    const replay = await write(target, {
      idempotencyKey: "idem-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      form: { item: { type: "example", statement: "the replay criterion" } },
    });
    expect(replay.ok).toBe(true);
    if (!replay.ok) return;
    expect(replay.report.replayed).toBe(true);
    expect(replay.report.revisionAfter).toBe(2);
    expect(replay.report.commitSha).toBeUndefined();
    expect(target.hash(`${target.folder}/chg-GH-901-contract.yaml`)).toBe(hashAfterWrite);
    expect(target.events().filter((event) => event.kind === "contract.written")).toHaveLength(
      eventsAfterWrite,
    );
    expect(target.commits).toHaveLength(commitsAfterWrite);

    // A different key is a real write, distinguishable in the report.
    const fresh = await write(target, {
      idempotencyKey: "idem-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      form: { item: { type: "example", statement: "the replay criterion" } },
    });
    expect(fresh.ok).toBe(true);
    if (!fresh.ok) return;
    expect(fresh.report.replayed).toBe(false);
    expect(fresh.report.revisionAfter).toBe(3);
    expect(target.events().filter((event) => event.kind === "contract.written")).toHaveLength(2);
    expect(target.commits).toHaveLength(commitsAfterWrite + 1);
  });
});

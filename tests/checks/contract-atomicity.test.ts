/**
 * TC-NFR-001 — a refused contract write leaves no partial file and no event
 * (NFR-1, AC-F7-2).
 */
import { afterEach, describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { join } from "node:path";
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

describe("TC-NFR-001 a refused contract write leaves no partial file and no event", () => {
  test("a refused contract write leaves no partial file and no event", async () => {
    const target = createHarness({ contract: CONTRACT_V1 });
    harness = target;
    const file = `${target.folder}/chg-GH-901-contract.yaml`;
    const fileHash = target.hash(file);
    const treeHash = target.treeHash();
    const eventCount = target.events().length;

    const refusals = [
      { idempotencyKey: "idem-00000000000000000000000000000001", expectedRevision: 9 },
      {
        idempotencyKey: "idem-00000000000000000000000000000002",
        expectedGeneration: "gen-0000000000000000",
      },
      { idempotencyKey: "idem-00000000000000000000000000000003", role: "coder" as const },
      {
        idempotencyKey: "idem-00000000000000000000000000000004",
        form: { item: { type: "undeclared", statement: "x" } },
      },
      {
        idempotencyKey: "idem-00000000000000000000000000000005",
        form: {
          item: { type: "example", statement: `-----BEGIN ${"RSA PRIVATE KEY"}-----` },
        },
      },
    ];
    for (const refusal of refusals) {
      const outcome = await write(target, refusal);
      expect(outcome.ok).toBe(false);
    }

    // The target file, the capsule and the whole folder are unchanged.
    expect(target.hash(file)).toBe(fileHash);
    expect(target.treeHash()).toBe(treeHash);
    expect(target.events()).toHaveLength(eventCount);
    expect(target.commits).toHaveLength(0);
    // No same-directory temporary survives.
    expect(
      readdirSync(join(target.root, target.folder)).some((name) => name.endsWith(".tmp")),
    ).toBe(false);

    // A successful write is visible whole, never half-written: the rename is the
    // only visibility step and the bytes parse.
    const applied = await write(target, {
      idempotencyKey: "idem-00000000000000000000000000000006",
    });
    expect(applied.ok).toBe(true);
    expect(target.hash(file)).not.toBe(fileHash);
    expect(
      readdirSync(join(target.root, target.folder)).some((name) => name.endsWith(".tmp")),
    ).toBe(false);
  });
});

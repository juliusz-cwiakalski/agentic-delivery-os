/**
 * TC-WRITE-002 — a refused contract write leaves zero bytes and reports the
 * observed revision and generation (AC-F7-2, AC-G1-8, NFR-1, DM-3).
 */
import { afterEach, describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import {
  CHANGE_REF,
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

describe("TC-WRITE-002 a refused contract write leaves zero bytes and reports the observed revision and generation", () => {
  test("a refused contract write leaves zero bytes and reports the observed revision and generation", async () => {
    const target = createHarness({ contract: CONTRACT_V1 });
    harness = target;
    const fileHash = target.hash(`${target.folder}/chg-GH-901-contract.yaml`);
    const treeHash = target.treeHash();
    const eventCount = target.events().length;
    const commits = target.commits.length;

    const staleRevision = await write(target, {
      idempotencyKey: "idem-22222222222222222222222222222222",
      expectedRevision: 9,
    });
    expect(staleRevision.ok).toBe(false);
    if (!staleRevision.ok) {
      expect(staleRevision.code).toBe("change.revision.stale");
      expect(staleRevision.observedRevision).toBe(1);
      expect(staleRevision.nextCommand).toContain("contract");
    }

    const staleGeneration = await write(target, {
      idempotencyKey: "idem-33333333333333333333333333333333",
      expectedGeneration: "gen-0000000000000000",
    });
    expect(staleGeneration.ok).toBe(false);
    if (!staleGeneration.ok) {
      expect(staleGeneration.code).toBe("change.generation.stale");
      expect(staleGeneration.observedGeneration).toMatch(/^gen-[a-f0-9]{16}$/u);
    }

    const forbidden = await write(target, {
      idempotencyKey: "idem-44444444444444444444444444444444",
      role: "coder",
    });
    expect(forbidden.ok).toBe(false);
    if (!forbidden.ok) expect(forbidden.code).toBe("change.role.forbidden");

    const malformed = await write(target, {
      idempotencyKey: "idem-55555555555555555555555555555555",
      form: { item: { type: "not-a-declared-type", statement: "x" } },
    });
    expect(malformed.ok).toBe(false);

    const secret = await write(target, {
      idempotencyKey: "idem-66666666666666666666666666666666",
      form: {
        item: {
          type: "example",
          statement: `-----BEGIN ${"RSA PRIVATE KEY"}-----`,
        },
      },
    });
    expect(secret.ok).toBe(false);
    if (!secret.ok) {
      expect(secret.code).toBe("change.secret.detected");
      expect(String(secret.detail)).not.toContain("RSA PRIVATE KEY");
    }

    // A capsule refusal refuses the whole write.
    target.setCapsuleRefusal(true);
    const capsule = await write(target, {
      idempotencyKey: "idem-77777777777777777777777777777777",
    });
    expect(capsule.ok).toBe(false);
    target.setCapsuleRefusal(false);

    // Every refusal so far wrote zero bytes, appended no event and staged nothing.
    expect(target.hash(`${target.folder}/chg-GH-901-contract.yaml`)).toBe(fileHash);
    expect(target.treeHash()).toBe(treeHash);
    expect(target.events()).toHaveLength(eventCount);
    expect(target.commits).toHaveLength(commits);
    // No same-directory temporary survives.
    const siblings = readdirSync(join(target.root, target.folder));
    expect(siblings.some((name) => name.endsWith(".tmp"))).toBe(false);
    // A commit refusal restores the file; the one appended event stays, because
    // the capsule is append-only and the delivered rule never withdraws an event.
    target.setCommitRefusal(true);
    const commit = await write(target, {
      idempotencyKey: "idem-88888888888888888888888888888888",
    });
    expect(commit.ok).toBe(false);
    target.setCommitRefusal(false);
    expect(target.hash(`${target.folder}/chg-GH-901-contract.yaml`)).toBe(fileHash);
    expect(target.events().filter((event) => event.kind === "contract.written")).toHaveLength(1);
    expect(target.commits).toHaveLength(commits);
    expect(CHANGE_REF).toBe("GH-901");
  });
});

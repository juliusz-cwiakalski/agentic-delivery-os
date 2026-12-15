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
  yaml,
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

    // F-16: an in-document reference is resolved on write; a dangling one is
    // refused and the reported verdict stays the one the write computed.
    const dangling = await write(target, {
      idempotencyKey: "idem-99999999999999999999999999999999",
      verb: "add",
      section: "proofs",
      form: {
        item: {
          criterion: "AC-99",
          establishes: "the probe passes",
          observable: "the test result",
          predicate: "it exits zero",
          method: "command",
          command: { argv: ["bun", "test"], cwd: ".", origin: "author" },
          notProven: "an unrun probe",
          expectedOnBase: "red",
          requiredForMerge: true,
        },
      },
    });
    expect(dangling.ok).toBe(false);
    if (!dangling.ok) {
      expect(dangling.code).toBe("change.ref.unresolved");
      expect(dangling.field).toBe("proofs.obligations[0].criterion");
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
    // A commit refusal restores the file and the capsule: the appended event is
    // withdrawn with the bytes, so a retry cannot be answered as a replay
    // (F-2, F-17; TC-WRITE-002 "leaves zero bytes", TC-NFR-001 "no event").
    target.setCommitRefusal(true);
    const commit = await write(target, {
      idempotencyKey: "idem-88888888888888888888888888888888",
    });
    expect(commit.ok).toBe(false);
    target.setCommitRefusal(false);
    expect(target.hash(`${target.folder}/chg-GH-901-contract.yaml`)).toBe(fileHash);
    expect(target.events()).toHaveLength(eventCount);
    expect(target.commits).toHaveLength(commits);

    // The same key now re-applies and lands: no stale receipt survives the
    // refused commit, and the retry is not answered `replayed: true`.
    const retried = await write(target, {
      idempotencyKey: "idem-88888888888888888888888888888888",
    });
    expect(retried.ok).toBe(true);
    if (retried.ok) expect(retried.report.replayed).toBe(false);
    expect(target.commits).toHaveLength(commits + 1);
    expect(CHANGE_REF).toBe("GH-901");
  });

  test("PH-00 is refused at set, add and revise with zero bytes, no event and no commit (TC-01)", async () => {
    const setTarget = createHarness();
    harness = setTarget;
    const setParsed = yaml.parse(CONTRACT_V1.replace('id: "PH-01"', 'id: "PH-00"'));
    if (!setParsed.ok) throw new Error("the PH-00 set fixture did not parse");
    const setOutcome = await write(setTarget, {
      verb: "set",
      idempotencyKey: "idem-01010101010101010101010101010101",
      form: { document: setParsed.value },
    });
    expect(setOutcome.ok).toBe(false);
    if (!setOutcome.ok) {
      expect(setOutcome.code).toBe("change.schema.invalid");
      expect(setOutcome.field).toBe("work.phases[0].id");
      expect(setOutcome.detail).toContain("PH-01");
      expect(setOutcome.writtenBytes).toBe(0);
    }
    expect(setTarget.readContractFile()).toBeUndefined();
    expect(setTarget.events()).toHaveLength(0);
    expect(setTarget.commits).toHaveLength(0);
    setTarget.dispose();
    harness = undefined;

    const target = createHarness({ contract: CONTRACT_V1 });
    harness = target;
    const fileHash = target.hash(`${target.folder}/chg-GH-901-contract.yaml`);
    const treeHash = target.treeHash();
    const eventCount = target.events().length;
    const commits = target.commits.length;
    const ph00Item = { id: "PH-00", title: "Deliver the probe" };

    const addOutcome = await write(target, {
      verb: "add",
      section: "work",
      idempotencyKey: "idem-02020202020202020202020202020202",
      form: { item: ph00Item },
    });
    expect(addOutcome.ok).toBe(false);
    if (!addOutcome.ok) {
      expect(addOutcome.code).toBe("change.schema.invalid");
      expect(addOutcome.field).toBe("work.phases[0].id");
      expect(addOutcome.detail).toContain("PH-01");
      expect(addOutcome.writtenBytes).toBe(0);
    }

    const reviseOutcome = await write(target, {
      verb: "revise",
      section: "work",
      reason: "probe PH-00 refusal",
      idempotencyKey: "idem-03030303030303030303030303030303",
      form: { item: ph00Item },
    });
    expect(reviseOutcome.ok).toBe(false);
    if (!reviseOutcome.ok) {
      expect(reviseOutcome.code).toBe("change.schema.invalid");
      expect(reviseOutcome.field).toBe("work.phases[0].id");
      expect(reviseOutcome.detail).toContain("PH-01");
      expect(reviseOutcome.writtenBytes).toBe(0);
    }

    expect(target.hash(`${target.folder}/chg-GH-901-contract.yaml`)).toBe(fileHash);
    expect(target.treeHash()).toBe(treeHash);
    expect(target.events()).toHaveLength(eventCount);
    expect(target.commits).toHaveLength(commits);
  });
});

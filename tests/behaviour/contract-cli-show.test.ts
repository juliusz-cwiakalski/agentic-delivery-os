/**
 * TC-CLI-005 — `contract show` and `contract ids` are read-only projections
 * (AC-F2-5, AC-G1-6, DM-3).
 */
import { afterEach, describe, expect, test } from "bun:test";
import {
  CHANGE_REF,
  CONTRACT_V1,
  createHarness,
  criterionItem,
  type Harness,
  invoke,
  writeForm,
} from "../fixtures/contract/write/harness";

let harness: Harness | undefined;
afterEach(() => {
  harness?.dispose();
  harness = undefined;
});

describe("TC-CLI-005 contract show and contract ids are read-only projections", () => {
  test("contract show and contract ids are read-only projections", async () => {
    const target = createHarness();
    harness = target;
    // A first `set` records revision 1, so the minting revision is observable.
    const setForm = writeForm(target, "set.yaml", CONTRACT_V1);
    await invoke(target, ["set", CHANGE_REF, "--from-file", setForm], {
      "--from-file": setForm,
      "--role": "contract-author",
    });

    // One recorded write so `--since-revision` has a delta to add.
    const form = writeForm(target, "two.yaml", criterionItem("the second criterion"));
    await invoke(target, ["add", CHANGE_REF, "--section", "criteria", "--from-file", form], {
      "--section": "criteria",
      "--from-file": form,
      "--role": "contract-author",
    });
    // One classification, so `show --since-revision` lists it (F-13).
    await invoke(target, ["classify", CHANGE_REF, "--confirm", "contract"], {
      "--confirm": "contract",
      "--role": "pm",
    });

    const before = target.treeHash();
    const commitsBefore = target.commits.length;

    const ids = await invoke(target, ["ids", CHANGE_REF], {});
    expect(ids.arm).toBe("contract");
    const identifiers = ids.identifiers as readonly {
      id: string;
      kind: string;
      status: string;
      home: string;
      revision: number;
    }[];
    expect(identifiers.map((entry) => entry.id)).toContain("AC-01");
    expect(identifiers.map((entry) => entry.id)).toContain("VFACT-01");
    expect(identifiers.map((entry) => entry.id)).toContain("PH-01");
    for (const entry of identifiers) {
      expect(entry.kind.length).toBeGreaterThan(0);
      expect(entry.status.length).toBeGreaterThan(0);
      expect(entry.home.length).toBeGreaterThan(0);
      expect(typeof entry.revision).toBe("number");
    }
    // F-14: the home is the holding section, and the revision is the minting
    // revision, not the document's current one.
    const byId = new Map(identifiers.map((entry) => [entry.id, entry]));
    expect(byId.get("AC-01")?.home).toBe("criteria");
    expect(byId.get("VFACT-01")?.home).toBe("facts");
    expect(byId.get("PH-01")?.home).toBe("work");
    expect(byId.get("AC-01")?.revision).toBe(1);
    expect(byId.get("AC-03")?.revision).toBe(2);

    const show = await invoke(target, ["show", CHANGE_REF], {});
    expect(show.arm).toBe("contract");
    expect(show.sections).toBeDefined();

    const since = await invoke(target, ["show", CHANGE_REF, "--since-revision", "1"], {
      "--since-revision": "1",
    });
    const delta = since.since as
      | {
          sections?: readonly string[];
          classifications?: readonly { flag: string; reason: string }[];
        }
      | undefined;
    expect(delta?.sections).toEqual(["criteria"]);
    // F-13: a classification at revision 2 is listed for `--since-revision 1`.
    expect(delta?.classifications?.map((entry) => entry.flag)).toEqual(["contract"]);

    // Both readers leave every byte and every commit alone.
    expect(target.treeHash()).toBe(before);
    expect(target.commits).toHaveLength(commitsBefore);
  });
});

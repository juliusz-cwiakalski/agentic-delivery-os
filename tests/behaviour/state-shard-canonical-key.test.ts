/**
 * GH-487 TC-19 (AC-19): gh-487, GH-0487 and GH-487 and the member ref
 * GH-487@<cloneKey> resolve one canonical key and one directory; the service and
 * the file path validate the canonical form and never canonicalize twice.
 */
import { describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { canonicalChangeRef, parseMemberRef } from "../../packages/core/src/domain/plan-members";
import {
  append,
  acquire,
  makeRoot,
  openStore,
  removeRoot,
  shardDirectory,
  shardExists,
} from "../fixtures/state/shard-harness";

const REF = "GH-487";

describe("AC-19 the canonical shard key", () => {
  test("three spellings and a member ref resolve one key and one directory", () => {
    expect(canonicalChangeRef("gh-487")).toBe(REF);
    expect(canonicalChangeRef("GH-0487")).toBe(REF);
    expect(canonicalChangeRef("GH-487")).toBe(REF);
    expect(parseMemberRef("GH-487@repo-abcd1234")?.changeRef).toBe(REF);

    const root = makeRoot("canonical");
    try {
      const store = openStore(root);
      const handle = acquire(store, "writer");
      for (const spelling of ["gh-487", "GH-0487"]) {
        const refused = append(store, handle, {
          kind: "phase.transition",
          recordKey: `phase.transitions:${spelling}`,
          payload: { changeRef: spelling },
          workItemRef: spelling,
        });
        expect({ spelling, ok: refused.ok }).toEqual({ spelling, ok: false });
      }
      expect(
        append(store, handle, {
          kind: "phase.transition",
          recordKey: `phase.transitions:${REF}`,
          payload: { changeRef: REF },
          workItemRef: REF,
        }).ok,
      ).toBe(true);
      expect(shardExists(root, REF)).toBe(true);
      const changes = readdirSync(join(root, "changes"));
      expect(changes).toEqual([REF]);
      expect(shardDirectory(root, REF)).toContain(`/changes/${REF}`);
    } finally {
      removeRoot(root);
    }
  });
});

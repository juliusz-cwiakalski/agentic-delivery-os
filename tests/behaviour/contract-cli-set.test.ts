/**
 * TC-CLI-001 — `contract set` writes the author sections or prints the form
 * (AC-F2-1, AC-G1-6, DEC-3, DEC-8).
 */
import { afterEach, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import {
  CHANGE_REF,
  CONTRACT_V1,
  createHarness,
  type Harness,
  invoke,
  writeForm,
} from "../fixtures/contract/write/harness";

let harness: Harness | undefined;
afterEach(() => {
  harness?.dispose();
  harness = undefined;
});

describe("TC-CLI-001 contract set with a file writes the author sections and without a file prints the form", () => {
  test("contract set with a file writes the author sections and without a file prints the form", async () => {
    const target = createHarness();
    harness = target;

    const form = await invoke(target, ["set", CHANGE_REF], {});
    expect(form.arm).toBe("contract-form");
    const text = String(form.text ?? "");
    expect(text).toContain("changeRef");
    expect(text).toContain("base revision 0");
    // No allocated identifier: no AC-, PROOF-, VFACT-, PH- or RSK- value.
    expect(text).not.toMatch(/\b(?:AC|PROOF|VFACT|PH|RSK)-[0-9]{2}/u);
    // The form lands under the local scratch root and writes no contract.
    expect(String(form.path)).toContain(".ai/local");
    expect(String(form.path)).not.toContain(target.folder);
    expect(target.readContractFile()).toBeUndefined();
    expect(target.commits).toHaveLength(0);

    const formFile = writeForm(target, "set.yaml", CONTRACT_V1);
    const written = await invoke(target, ["set", CHANGE_REF, "--from-file", formFile], {
      "--from-file": formFile,
      "--role": "contract-author",
    });
    expect(written.arm).toBe("contract");
    expect(written.revision).toBe(1);
    // The form carries the seven sections; the write names the ones it replaced.
    expect(written.sections).toEqual([
      "goal",
      "criteria",
      "facts",
      "decisions",
      "proofs",
      "work",
      "flags",
    ]);
    expect(String(written.nextCommand)).toContain("contract");
    expect(target.readContractFile()).toContain('title: "the probe change"');
    expect(existsSync(join(target.root, target.folder))).toBe(true);
    expect(target.commits).toHaveLength(1);
  });

  test("the printed form carries the base revision and the tool's docs proposals", async () => {
    // The stored contract declares one current-truth document, so the preflight
    // proposes it as a `docs:` candidate (DEC-14) and the form carries it.
    const stored = CONTRACT_V1.replace(
      'paths: ["packages/core/src/index.ts"]',
      'paths: ["packages/core/src/index.ts", {path: "doc/spec/features/feature-probe.md", access: "read"}]',
    );
    const target = createHarness({ contract: stored });
    harness = target;

    const form = await invoke(target, ["set", CHANGE_REF], {});
    expect(form.arm).toBe("contract-form");
    // The base revision is the revision the form was generated from.
    expect(form.revision).toBe(1);
    expect(form.proposals).toEqual(["doc/spec/features/feature-probe.md"]);
    const text = String(form.text ?? "");
    expect(text).toContain("base revision 1");
    expect(text).toContain(
      "# docs proposals from the preflight (DEC-14), the author writes the value: doc/spec/features/feature-probe.md",
    );
    // The form is filled in the local scratch root, never in the change folder.
    expect(String(form.path)).toContain(".ai/local");
    expect(String(form.path)).not.toContain(target.folder);
    expect(existsSync(join(target.root, target.folder, "chg-GH-901-contract.yaml"))).toBe(true);
    expect(target.readContractFile()).toBe(stored);
    expect(target.commits).toHaveLength(0);
  });
});

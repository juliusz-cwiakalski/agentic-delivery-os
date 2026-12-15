/**
 * GH-521 TC-02 / AC-04 — the declared area map and the deterministic selection
 * rule: most changed files, then most changed lines, then lexicographic order,
 * the change-only and outside-prefix fallbacks, and a repository override.
 */
import { describe, expect, test } from "bun:test";
import {
  DEFAULT_MESSAGE_AREA_MAP,
  deriveMessageAreas,
  matchesMessageAreaPattern,
} from "../../packages/core/src/messages/index";

describe("TC-02 area derivation", () => {
  test("two state files and one cli file resolve state and list both", () => {
    const areas = deriveMessageAreas({
      paths: [
        "packages/core/src/state/a.ts",
        "packages/core/src/state/b.ts",
        "packages/cli/src/x.ts",
      ],
    });
    expect(areas.primary).toBe("state");
    expect(areas.all).toEqual(["state", "cli"]);
    expect(areas.rule).toBe("most-files");
  });

  test("an equal file count resolves by changed lines", () => {
    const areas = deriveMessageAreas({
      paths: ["packages/cli/src/x.ts", "packages/core/src/y.ts"],
      lines: { "packages/cli/src/x.ts": 40, "packages/core/src/y.ts": 2 },
    });
    expect(areas.primary).toBe("cli");
    expect(areas.all).toEqual(["cli", "core"]);
    expect(areas.rule).toBe("most-lines");
  });

  test("a change-only set resolves change with type chore", () => {
    const areas = deriveMessageAreas({
      paths: ["doc/changes/2026-12/2026-12-13--GH-521--x/events.jsonl"],
    });
    expect(areas.primary).toBe("change");
    expect(areas.all).toEqual(["change"]);
    expect(areas.commitType).toBe("chore");
  });

  test("a path outside every prefix resolves build inside a mixed set", () => {
    const areas = deriveMessageAreas({
      paths: ["packages/core/src/state/a.ts", "notes/unknown.txt"],
    });
    expect(areas.all).toContain("build");
    expect(areas.primary).toBe("build");
  });

  test("a repository override changes the primary area with no code change", () => {
    const map = [{ area: "product", patterns: ["packages/core/**"] }, ...DEFAULT_MESSAGE_AREA_MAP];
    const areas = deriveMessageAreas({
      paths: [
        "packages/core/src/state/a.ts",
        "packages/core/src/state/b.ts",
        "packages/cli/src/x.ts",
      ],
      map,
    });
    expect(areas.primary).toBe("product");
    expect(areas.all).toEqual(["product", "cli"]);
  });

  test("the first matching pattern wins and `**` crosses segments", () => {
    expect(
      matchesMessageAreaPattern("packages/core/src/state/a.ts", "packages/core/src/state/**"),
    ).toBe(true);
    expect(matchesMessageAreaPattern("packages/core/src/state", "packages/core/src/state/**")).toBe(
      true,
    );
    expect(
      matchesMessageAreaPattern(
        "packages/core/src/contracts/state.ts",
        "packages/core/src/contracts/state*.ts",
      ),
    ).toBe(true);
    expect(
      matchesMessageAreaPattern("packages/core/src/other/a.ts", "packages/core/src/state/**"),
    ).toBe(false);
  });
});

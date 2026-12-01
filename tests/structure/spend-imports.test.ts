/** TC-SPEND-014 — the join lives in the core domain tier beside the delivered fold and imports no I/O. */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();

describe("TC-SPEND-014 the join tier", () => {
  test("the three modules import no runtime API and no adapter", () => {
    for (const file of ["spend-join.ts", "spend-change.ts", "spend-change-text.ts"]) {
      const text = readFileSync(join(ROOT, "packages/core/src/domain", file), "utf8");
      expect(text.includes("node:"), file).toBe(false);
      expect(text.includes("@delivery-os/adapters"), file).toBe(false);
      expect(text.includes("process."), file).toBe(false);
    }
  });

  test("the CLI spend command keeps the delivered flags array and adds its own subcommand grammar", () => {
    const text = readFileSync(join(ROOT, "packages/cli/src/commands/spend.ts"), "utf8");
    expect(text).toContain("flags: [...SPEND_FLAGS]");
    expect(text).toContain("SPEND_CHANGE_FLAGS");
    expect(text).not.toContain("createSpendCommandRuntime");
  });
});

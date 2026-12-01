/**
 * TC-STATE-009 — the hand edit is detected by the `--open-items` lint target and
 * the write transaction refuses it (AC-F1-4, AC-G1-2). The target reports
 * `change.canonical.diverges` for a formatting-only edit, `change.schema.invalid`
 * for a semantic one, and verifies an absent file as empty.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import {
  createLintCommandDefinition,
  type LintCommandRuntime,
  type LintOpenItemsRead,
} from "../../packages/cli/src/commands/lint";
import { runChangeWrite } from "../../packages/core/src/domain/change-write-transaction";
import { makeTxnHarness, seededDocument, TXN_REF } from "../fixtures/change-txn/harness";

const ROOT = process.cwd();
const healthy = readFileSync(join(ROOT, "tests/fixtures/open-items/healthy.yaml"), "utf8");
const handEdited = readFileSync(join(ROOT, "tests/fixtures/open-items/hand-edited.yaml"), "utf8");
const FILE = "chg-GH-434-open-items.yaml";

const lintRuntime = (read: LintOpenItemsRead): LintCommandRuntime => ({
  readPmNotes: () => ({ ok: false, reason: "missing" }),
  readRegistry: () => ({
    ok: true,
    verifiedEmpty: true,
    recordCount: 0,
    verification: [],
    projection: { present: false },
  }),
  readOpenItems: () => read,
});

const runLint = async (
  read: LintOpenItemsRead,
): Promise<Record<string, unknown> & { error?: { code?: string; summary?: string } }> => {
  const definition = createLintCommandDefinition(lintRuntime(read));
  const result = (await definition.handler?.({
    positionals: ["GH-434"],
    flags: { "--open-items": true },
  } as never)) as { data?: Record<string, unknown>; error?: { code?: string; summary?: string } };
  return { ...(result.data ?? {}), ...(result.error === undefined ? {} : { error: result.error }) };
};

describe("TC-STATE-009 the open-items lint target", () => {
  test("a canonical file is valid", async () => {
    const result = await runLint({
      ok: true,
      file: FILE,
      bytes: healthy,
      value: parse(healthy),
    });
    expect(result.target).toBe("open-items");
    expect(result.verdict).toBe("valid");
  });

  test("a formatting-only hand edit is change.canonical.diverges", async () => {
    const result = await runLint({
      ok: true,
      file: FILE,
      bytes: handEdited,
      value: parse(handEdited),
    });
    expect(result.error?.code).toBe("change.canonical.diverges");
    expect(result.error?.summary).not.toContain("ghp_");
  });

  test("a semantic hand edit is change.schema.invalid", async () => {
    const broken = healthy.replace("revision: 2", 'revision: "2"');
    const result = await runLint({ ok: true, file: FILE, bytes: broken, value: parse(broken) });
    expect(result.error?.code).toBe("change.schema.invalid");
  });

  test("an absent file is verified-empty, never a failure", async () => {
    const result = await runLint({ ok: false, reason: "missing" });
    expect(result.verdict).toBe("absent");
    expect(result.error).toBeUndefined();
  });

  test("the transaction refuses a hand-edited stored file with zero bytes", async () => {
    const harness = makeTxnHarness();
    harness.seed(seededDocument());
    harness.seedCommitted(healthy);
    const before = harness.bytes();
    const outcome = await runChangeWrite(harness.runtime, {
      changeRef: TXN_REF,
      role: "pm",
      idempotencyKey: "idem-0123456789abcdef0123456789abcdef",
      generatedBy: "blockers add@0.1.0",
      mutate: (current) => current,
      message: { subject: "feat(GH-434): x" },
    });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.code).toBe("change.file.diverges");
    expect(harness.bytes()).toBe(before);
  });
});

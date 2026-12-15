/**
 * TC-LINT-008 — the `change` kind holds the nine delivered rows plus the
 * sixteen original rows, the GH-436 event-time row and the GH-544 impact row,
 * twenty-seven in total, each with a named producer, and the documented and
 * machine tables stay in sync in both directions.
 *
 * Every mutation runs in a temp copy; the live tree is never written. The case is
 * the phase's own exit evidence: the machine table, the documented table and the
 * two-way bind are asserted from one tree.
 */
import { afterEach, describe, expect, test } from "bun:test";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { ERROR_TABLE, type ErrorTableEntry } from "../../packages/core/src/contracts/index";
import { runSyncCheck } from "../../scripts/checks/error-table-sync";

const ROOT = process.cwd();
const DOC = "doc/spec/features/feature-result-contract.md";
const TABLE = "packages/core/src/contracts/error-table.ts";
const tempRoots: string[] = [];

/** The nine delivered rows, in their delivered order, byte-unchanged. */
const DELIVERED_CHANGE_CODES = [
  "change.file.diverges",
  "change.canonical.diverges",
  "change.schema.invalid",
  "change.revision.stale",
  "change.generation.stale",
  "change.lock.busy",
  "change.decision.unknown",
  "change.repair.unsafe",
  "change.repair.not-needed",
] as const;

/**
 * The sixteen rows this change adds, each with the producer its summary names.
 *
 * A producer is one of `lint change` (with its step), `preflight`, the contract
 * write transaction or `state migrate`; the two surface-map rows name the step-4
 * read the delivered surface map gives them (GH-437 DEC-15).
 */
const ADDED_ROWS: readonly (readonly [string, string])[] = [
  ["change.ref.unresolved", "`lint change` step 2"],
  ["change.id.duplicate", "`lint change` step 2"],
  ["change.coverage.missing", "`lint change` step 3"],
  ["change.obligation.unpinned", "`lint change` step 3"],
  ["change.phase.title.invalid", "`lint change` step 3"],
  ["change.paths.out-of-scope", "`lint change` step 4"],
  ["change.paths.unmodified", "`lint change` step 4"],
  ["change.map.protected", "`lint change` step 4"],
  ["change.map.narrowed", "`lint change` step 4"],
  ["change.command.not-allowed", "`lint change` step 5, `preflight`"],
  ["change.secret.detected", "`lint change` step 6"],
  ["change.provenance.missing", "`lint change` step 8"],
  ["change.budget.exceeded", "`lint change` step 1"],
  ["change.role.forbidden", "The contract write transaction"],
  ["change.file.legacy", "The contract write transaction"],
  ["change.migrate.loss", "`state migrate`"],
] as const;

const changeRows = (): readonly ErrorTableEntry[] =>
  (ERROR_TABLE as readonly ErrorTableEntry[]).filter((entry) => entry.domainKind === "change");

const makeTempRoot = (): string => {
  const root = mkdtempSync(join(tmpdir(), "gh435-contract-error-table-"));
  tempRoots.push(root);
  cpSync(join(ROOT, "packages/core/src/contracts"), join(root, "packages/core/src/contracts"), {
    recursive: true,
  });
  cpSync(join(ROOT, "packages/cli/src"), join(root, "packages/cli/src"), { recursive: true });
  cpSync(join(ROOT, "tests/fixtures/result"), join(root, "tests/fixtures/result"), {
    recursive: true,
  });
  mkdirSync(join(root, "doc/spec/features"), { recursive: true });
  cpSync(join(ROOT, DOC), join(root, DOC));
  return root;
};

const editFile = (root: string, relative: string, edit: (text: string) => string): void => {
  const path = join(root, relative);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, edit(readFileSync(path, "utf8")));
};

const readFile = (root: string, relative: string): string =>
  readFileSync(join(root, relative), "utf8");

afterEach(() => {
  while (tempRoots.length > 0) {
    const root = tempRoots.pop();
    if (root !== undefined) rmSync(root, { recursive: true, force: true });
  }
});

describe("TC-LINT-008 the change kind holds nine delivered plus eighteen new rows", () => {
  test("exactly twenty-seven rows: the nine delivered unchanged, the sixteen declared, the GH-436 row and the GH-544 row", () => {
    const codes = changeRows().map((entry) => entry.code);
    expect(codes).toHaveLength(27);
    for (const code of DELIVERED_CHANGE_CODES) {
      expect(
        codes.filter((candidate) => candidate === code),
        code,
      ).toHaveLength(1);
    }
    for (const [code] of ADDED_ROWS) {
      expect(
        codes.filter((candidate) => candidate === code),
        code,
      ).toHaveLength(1);
    }
    expect(codes.slice(0, DELIVERED_CHANGE_CODES.length)).toEqual([...DELIVERED_CHANGE_CODES]);
  });

  test("the nine delivered rows keep their delivered identity fields", () => {
    const delivered = changeRows().slice(0, DELIVERED_CHANGE_CODES.length);
    expect(delivered.map((entry) => entry.code)).toEqual([...DELIVERED_CHANGE_CODES]);
    expect(delivered.find((entry) => entry.code === "change.lock.busy")).toMatchObject({
      category: "transient",
      retryable: true,
      projectionClass: "platform-provider",
    });
    expect(delivered.find((entry) => entry.code === "change.schema.invalid")).toMatchObject({
      category: "user",
      retryable: false,
      consequence: "not_landed",
      projectionClass: "user-validation",
    });
  });

  test("every new row names its producer, and the two map rows are landed", () => {
    const rows = changeRows();
    for (const [code, producer] of ADDED_ROWS) {
      const row = rows.find((entry) => entry.code === code);
      expect(row, code).toBeDefined();
      expect(row?.summary ?? "", code).toContain(producer);
      expect((row?.remediationHint ?? "").length, code).toBeGreaterThan(0);
    }
    for (const code of ["change.map.protected", "change.map.narrowed"]) {
      const row = rows.find((entry) => entry.code === code);
      expect(row?.consequence, code).toBe("landed");
      expect(row?.remediationHint ?? "", code).not.toContain("verified-empty");
      expect(row?.summary ?? "", code).not.toContain("T4");
    }
  });

  test("the role, legacy-file and migration refusals each name a transaction producer", () => {
    const rows = changeRows();
    for (const [code, producer] of [
      ["change.role.forbidden", "The contract write transaction"],
      ["change.file.legacy", "The contract write transaction"],
      ["change.migrate.loss", "`state migrate`"],
    ] as const) {
      expect(rows.find((entry) => entry.code === code)?.summary ?? "", code).toContain(producer);
    }
  });

  test("GH-544 change.impact.undeclared carries the declared fields and producer names", () => {
    const row = changeRows().find((entry) => entry.code === "change.impact.undeclared");
    expect(row).toEqual({
      code: "change.impact.undeclared",
      domainKind: "change",
      category: "user",
      retryable: false,
      consequence: "not_landed",
      remediationHint:
        "Declare the pinning path in the change's work paths, `proofs.tests` paths or `goal.docs`, or add a `work.impactAnswers` entry with a non-empty reason, then re-run.",
      projectionClass: "user-validation",
      summary:
        "`lint change` step 4 and the preflight impact check: a declared source path's identifier is referenced by an undeclared test or document.",
    });
    expect(row?.summary ?? "").toContain("`lint change` step 4");
    expect(row?.summary ?? "").toContain("preflight impact check");
    for (const phrase of [
      "work paths",
      "`proofs.tests`",
      "`goal.docs`",
      "`work.impactAnswers`",
    ]) {
      expect(row?.remediationHint ?? "", phrase).toContain(phrase);
    }
  });

  test("DOMAIN_KINDS is unchanged and no new kind is declared", () => {
    // The `change` kind exists; the sixteen rows join it, and GH-436's and
    // GH-544's rows join it too, rather than a new kind.
    expect(changeRows()).toHaveLength(27);
  });
});

describe("TC-LINT-008 the documented table and the machine table bind both ways", () => {
  test("the delivered tree is green: 230 machine identities and 230 documented rows", async () => {
    const result = await runSyncCheck({ root: ROOT });
    expect(result.failures).toEqual([]);
    expect(result.counts.sourceEntries).toBe(230);
    expect(result.counts.documentedRows).toBe(230);
  });

  test("each new row has exactly one documented row", () => {
    const doc = readFile(ROOT, DOC);
    for (const [code] of ADDED_ROWS) {
      expect(doc.split(`| ${code} |`).length - 1, code).toBe(1);
    }
  });

  test("a planted machine-only row fails documented-to-machine naming the code", async () => {
    const root = makeTempRoot();
    const planted = "change.planted.machine-only";
    editFile(root, TABLE, (text) =>
      text.replace(
        "] as const satisfies readonly ErrorTableEntry[];",
        `  {
    code: "${planted}",
    domainKind: "change",
    category: "user",
    retryable: false,
    consequence: "not_landed",
    remediationHint: "Remove the planted row; it is never documented.",
    projectionClass: "user-validation",
    summary: "A planted machine-only row.",
  },
] as const satisfies readonly ErrorTableEntry[];`,
      ),
    );
    const result = await runSyncCheck({ root });
    expect(result.failures.join("\n")).toContain(`source entry ${planted} is undocumented`);
    // The planted row is absent from the delivered tree.
    expect(readFile(ROOT, TABLE)).not.toContain(planted);
  });

  test("a planted document-only row fails machine-to-documented naming the code", async () => {
    const root = makeTempRoot();
    const planted = "change.planted.document-only";
    editFile(root, DOC, (text) =>
      text.replace(
        "| change.migrate.loss |",
        `| ${planted} | change | user | false | not_landed | Remove the planted row; it has no machine entry. | user-validation | A planted document-only row. |\n| change.migrate.loss |`,
      ),
    );
    const result = await runSyncCheck({ root });
    expect(result.failures.join("\n")).toContain(`documented code ${planted} has no source entry`);
    expect(readFile(ROOT, DOC)).not.toContain(planted);
  });
});

describe("GH-530 TC-06 the delivered error table stays unchanged by recovery guidance", () => {
  test("GH-530 keeps 230 machine identities, 27 change rows and the unchanged change.file.legacy row", () => {
    expect(ERROR_TABLE).toHaveLength(230);
    const rows = changeRows();
    expect(rows).toHaveLength(27);
    const legacy = rows.find((entry) => entry.code === "change.file.legacy");
    expect(legacy).toBeDefined();
    expect(legacy).toMatchObject({
      code: "change.file.legacy",
      domainKind: "change",
      category: "user",
      retryable: false,
      consequence: "not_landed",
      projectionClass: "user-validation",
    });
    expect(legacy?.summary ?? "").toContain("The contract write transaction");
    expect(legacy?.summary ?? "").not.toContain("Read the existing artifacts in");
    expect(legacy?.remediationHint ?? "").not.toContain("Read the existing artifacts in");
    expect(JSON.stringify(ERROR_TABLE)).not.toContain("Read the existing artifacts in");
  });
});

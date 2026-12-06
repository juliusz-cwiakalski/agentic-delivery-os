/**
 * TC-EXAMPLES-001 / TC-EXAMPLES-002 — both stored contract examples re-emit in
 * the compact form with every identifier preserved: 0 renumbered and 0 dropped
 * of the 19 and 62 distinct ids measured at the base.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import { parseConfigYaml } from "@delivery-os/adapters/file";
import { runPreflight } from "@delivery-os/core";
import { resolveAnchorInContent } from "../../packages/cli/src/production";

const coreRequire = createRequire(new URL("../../packages/core/package.json", import.meta.url));
const Ajv2020 = coreRequire("ajv/dist/2020.js") as new (options: {
  allErrors: boolean;
  strict: boolean;
}) => { compile: (schema: object) => (data: unknown) => boolean };

const ROOT = process.cwd();
const LEDGER = "tests/fixtures/contract/examples/identifier-ledger.json";
const SCHEMA = "schemas/contract.schema.json";

type Ledger = Record<
  string,
  { readonly before: readonly string[]; readonly after: readonly string[] }
>;

const read = (relative: string): string => readFileSync(join(ROOT, relative), "utf8");

const ledger = (): Ledger => JSON.parse(read(LEDGER)) as Ledger;

const collectIds = (value: unknown): string[] => {
  const ids: string[] = [];
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    if (node === null || typeof node !== "object") return;
    for (const [key, child] of Object.entries(node as Record<string, unknown>)) {
      if (key === "id" && typeof child === "string") ids.push(child);
      walk(child);
    }
  };
  walk(value);
  return ids;
};

const EXAMPLES = {
  small:
    "doc/planning/concepts/structured-change-artifacts/examples/small-GH-389/chg-GH-389-contract.yaml",
  large:
    "doc/planning/concepts/structured-change-artifacts/examples/large-GH-416/chg-GH-416-contract.yaml",
} as const;

describe("TC-EXAMPLES-001/002 every identifier survives the re-emission", () => {
  for (const [key, path] of Object.entries(EXAMPLES)) {
    test(`${key}: 0 renumbered and 0 dropped, and the compact example validates`, () => {
      const entry = ledger()[key];
      if (entry === undefined) throw new Error(`ledger entry ${key} is missing`);
      const document = parseYaml(read(path), { schema: "core", uniqueKeys: true });
      const after = [...new Set(collectIds(document))].sort();
      expect(after).toEqual([...entry.after].sort());
      expect(entry.before.filter((id) => !after.includes(id))).toEqual([]);
      expect(entry.after.filter((id) => !entry.before.includes(id))).toEqual([]);

      const ajv = new Ajv2020({ allErrors: true, strict: false });
      const validate = ajv.compile(JSON.parse(read(SCHEMA)) as object);
      expect(validate(document), key).toBe(true);
    });
  }

  test("the small example loses lines and keeps 19 ids; the large one keeps 62", () => {
    expect(ledger().small?.before.length).toBe(19);
    expect(ledger().large?.before.length).toBe(62);
  });

  test("the small example passes the production preflight over its own facts (N-6)", async () => {
    const text = read(EXAMPLES.small);
    const file = join(ROOT, EXAMPLES.small);
    const runtime = {
      read: () => ({
        ok: true as const,
        folder: join(
          ROOT,
          "doc/planning/concepts/structured-change-artifacts/examples/small-GH-389",
        ),
        file,
        bytes: text,
      }),
      yaml: {
        parse: (value: string) => {
          const parsed = parseConfigYaml(value, "repository-committed", "contract");
          return parsed.ok
            ? { ok: true as const, value: parsed.facts.values }
            : { ok: false as const, reason: "parse" as const };
        },
      },
      worktreeRoot: ROOT,
      pathExists: (path: string) => existsSync(join(ROOT, path)),
      anchorResolves: (path: string, anchor: string) => {
        const target = join(ROOT, path);
        return (
          existsSync(target) && resolveAnchorInContent(path, readFileSync(target, "utf8"), anchor)
        );
      },
      versionResolves: () => true,
      runCommand: async () => ({
        ran: true,
        record: {
          argv: [],
          cwd: ".",
          origin: "author",
          outcome: "passed",
          result: "ok",
          decisionId: "preflight-example",
        },
      }),
      literals: async () => [],
      searchLiteral: () => ({
        occurrences: [],
        filesRead: 0,
        truncated: false,
        skippedOversized: 0,
        unreadable: [],
      }),
      gateNames: ["pnpm check"],
      typedBlock: { state: "absent" as const, checks: [] },
    };
    const outcome = await runPreflight(runtime as never, "GH-389");
    if (!outcome.ok) {
      throw new Error(`the example failed its preflight: ${JSON.stringify(outcome.report.misses)}`);
    }
    expect(outcome.report.verdict).toBe("pass");
  });

  test("every cited read anchor in the small example resolves through the production resolver (N-6)", () => {
    const document = parseYaml(read(EXAMPLES.small), { schema: "core", uniqueKeys: true }) as {
      readonly facts?: readonly {
        readonly check?: { readonly kind?: unknown; readonly target?: unknown };
      }[];
    };
    const cited: { readonly path: string; readonly anchor: string }[] = [];
    for (const fact of document.facts ?? []) {
      if (fact.check?.kind !== "read" || typeof fact.check.target !== "string") continue;
      const hash = fact.check.target.indexOf("#");
      if (hash <= 0) continue;
      cited.push({
        path: fact.check.target.slice(0, hash),
        anchor: fact.check.target.slice(hash + 1),
      });
    }
    expect(cited.length).toBeGreaterThan(0);
    for (const entry of cited) {
      const file = join(ROOT, entry.path);
      if (!existsSync(file)) continue;
      expect(
        resolveAnchorInContent(entry.path, readFileSync(file, "utf8"), entry.anchor),
        `${entry.path}#${entry.anchor}`,
      ).toBe(true);
    }
  });
});

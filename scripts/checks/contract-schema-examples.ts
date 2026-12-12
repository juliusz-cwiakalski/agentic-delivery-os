/**
 * The named contract-example validator (GH-435 AC-F1-2, DM-8).
 *
 * Validates the two stored contract examples against
 * `schemas/contract.schema.json` and refuses every document under
 * `tests/fixtures/contract/negative/`, naming the field it violates.
 *
 * The schema is draft 2020-12 and every object closes its properties. The
 * offline validator is the workspace's resolved ajv; no network read occurs.
 */
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";

/**
 * Resolve the workspace validator from the core package, which declares `ajv`.
 * The checks tree imports no dependency the root manifest does not carry.
 */
const coreRequire = createRequire(new URL("../../packages/core/package.json", import.meta.url));
type AjvConstructor = new (options: {
  allErrors: boolean;
  strict: boolean;
}) => {
  compile: (schema: object) => ValidateFunction;
};
const Ajv2020 = coreRequire("ajv/dist/2020.js") as AjvConstructor;

const ROOT = process.cwd();
const SCHEMA_PATH = "schemas/contract.schema.json";
const EXAMPLES = [
  "doc/planning/concepts/structured-change-artifacts/examples/small-GH-389/chg-GH-389-contract.yaml",
  "doc/planning/concepts/structured-change-artifacts/examples/large-GH-416/chg-GH-416-contract.yaml",
] as const;
const NEGATIVE_DIR = "tests/fixtures/contract/negative";

type SchemaDocument = {
  readonly $id?: string;
  readonly $schema?: string;
};

type NegativeFixture = {
  readonly expectField: string;
  readonly document: unknown;
};

type ValidatorError = {
  readonly instancePath?: string;
  readonly params?: Record<string, unknown>;
};

type ValidateFunction = ((data: unknown) => boolean) & {
  readonly errors?: readonly ValidatorError[] | null;
};

const readYamlAsJson = (relative: string): unknown => {
  // The repository's declared YAML parser is the `yaml` package, resolved from
  // the workspace lockfile; the document is plain JSON values.
  const text = readFileSync(join(ROOT, relative), "utf8");
  return parseYaml(text, { schema: "core", uniqueKeys: true });
};

const main = (): number => {
  const schemaText = readFileSync(join(ROOT, SCHEMA_PATH), "utf8");
  const schema = JSON.parse(schemaText) as SchemaDocument;
  const failures: string[] = [];
  if (schema.$schema !== "https://json-schema.org/draft/2020-12/schema") {
    failures.push(`${SCHEMA_PATH}: $schema is not draft 2020-12`);
  }
  if (schema.$id !== "change.contract.v1") {
    failures.push(`${SCHEMA_PATH}: $id is not change.contract.v1`);
  }
  const walk = (value: unknown, path: string): void => {
    if (Array.isArray(value)) {
      value.forEach((item, index) => {
        walk(item, `${path}[${String(index)}]`);
      });
      return;
    }
    if (value === null || typeof value !== "object") return;
    const record = value as Record<string, unknown>;
    if (record.type === "object" && record.additionalProperties !== false) {
      failures.push(`${SCHEMA_PATH}: ${path} does not close its properties`);
    }
    for (const [key, child] of Object.entries(record)) walk(child, `${path}.${key}`);
  };
  walk(schema, "$");

  // GH-496 (RFIND-29): the delivery bounds are declared in UTF-16 code units,
  // the unit the parser counts, so the schema's character-class bounds are
  // evaluated per code unit exactly as the test and the parser do.
  const ajv = new Ajv2020({ allErrors: true, strict: false, unicodeRegExp: false });
  const validate = ajv.compile(schema) as ValidateFunction;

  let validCount = 0;
  for (const example of EXAMPLES) {
    let document: unknown;
    try {
      document = readYamlAsJson(example);
    } catch (error: unknown) {
      failures.push(
        `${example}: cannot be read (${error instanceof Error ? error.name : "unknown"})`,
      );
      continue;
    }
    if (!validate(document)) {
      const first = validate.errors?.[0];
      failures.push(`${example}: invalid at ${first?.instancePath ?? "<document>"}`);
      continue;
    }
    validCount += 1;
  }

  let refusedCount = 0;
  const negativeFiles = (() => {
    try {
      return readdirSync(join(ROOT, NEGATIVE_DIR))
        .filter((entry) => entry.endsWith(".json"))
        .sort();
    } catch {
      return [] as string[];
    }
  })();
  if (negativeFiles.length === 0) {
    failures.push(`${NEGATIVE_DIR}: no negative fixture is declared`);
  }
  for (const file of negativeFiles) {
    const relative = `${NEGATIVE_DIR}/${file}`;
    const fixture = JSON.parse(readFileSync(join(ROOT, relative), "utf8")) as NegativeFixture;
    if (validate(fixture.document)) {
      failures.push(`${relative}: the document validated but must be refused`);
      continue;
    }
    const paths = (validate.errors ?? []).map((error) => error.instancePath ?? "");
    const expected = fixture.expectField;
    if (!paths.some((path) => path === expected || path.startsWith(`${expected}/`))) {
      failures.push(`${relative}: refused without naming ${expected}`);
      continue;
    }
    refusedCount += 1;
  }

  if (failures.length > 0) {
    for (const failure of failures) console.error(`FAIL contract-schema-examples: ${failure}`);
    return 1;
  }
  console.log(
    `OK contract-schema-examples: ${String(validCount)} examples valid, ${String(refusedCount)} negative fixture refused by field name`,
  );
  return 0;
};

process.exitCode = main();

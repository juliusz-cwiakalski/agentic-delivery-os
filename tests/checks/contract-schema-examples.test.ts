/**
 * TC-CONTRACT-002 — the machine schema is draft 2020-12, closed everywhere and
 * scoped to `change.contract.v1` only; both stored examples validate and a
 * closed-enumeration fixture fails by field name; the check is a named member of
 * the aggregate chain and the `ts-invariants` job.
 */
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import {
  COMMIT_TYPES,
  CONTRACT_DELIVERY_TEXT_MAX,
  CONTRACT_DELIVERY_TITLE_MAX,
} from "@delivery-os/core/contracts";
import { parse as parseYaml } from "yaml";

const coreRequire = createRequire(new URL("../../packages/core/package.json", import.meta.url));
const Ajv2020 = coreRequire("ajv/dist/2020.js") as new (options: {
  allErrors: boolean;
  strict: boolean;
}) => {
  compile: (
    schema: object,
  ) => ((data: unknown) => boolean) & { errors?: readonly SchemaError[] | null };
};

const ROOT = process.cwd();
const SCHEMA_PATH = "schemas/contract.schema.json";
const EXAMPLES = [
  "doc/planning/concepts/structured-change-artifacts/examples/small-GH-389/chg-GH-389-contract.yaml",
  "doc/planning/concepts/structured-change-artifacts/examples/large-GH-416/chg-GH-416-contract.yaml",
] as const;
const NEGATIVE_DIR = "tests/fixtures/contract/negative";
const CHECK = "bun run scripts/checks/contract-schema-examples.ts";

const read = (relative: string): string => readFileSync(join(ROOT, relative), "utf8");

type SchemaError = {
  readonly instancePath?: string;
  readonly keyword?: string;
  readonly params?: Readonly<Record<string, unknown>>;
};

const schema = (): Record<string, unknown> =>
  JSON.parse(read(SCHEMA_PATH)) as Record<string, unknown>;

const compiled = () => {
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  return ajv.compile(schema());
};

describe("TC-CONTRACT-002 the schema is draft 2020-12, closed and contract-only", () => {
  test("$schema is draft 2020-12 and $id names change.contract.v1", () => {
    const document = schema();
    expect(document.$schema).toBe("https://json-schema.org/draft/2020-12/schema");
    expect(document.$id).toBe("change.contract.v1");
  });

  test("every object closes its properties and no open-items or handover definition exists", () => {
    const unclosed: string[] = [];
    const walk = (value: unknown, path: string): void => {
      if (Array.isArray(value)) {
        value.forEach((item, index) => {
          walk(item, `${path}[${String(index)}]`);
        });
        return;
      }
      if (value === null || typeof value !== "object") return;
      const record = value as Record<string, unknown>;
      if (record.type === "object" && record.additionalProperties !== false) unclosed.push(path);
      for (const [key, child] of Object.entries(record)) walk(child, `${path}.${key}`);
    };
    walk(schema(), "$");
    expect(unclosed).toEqual([]);
    expect(read(SCHEMA_PATH)).not.toContain("change.open-items.v1");
    expect(read(SCHEMA_PATH)).not.toContain("change.handover.v1");
  });

  test("both stored examples validate", () => {
    const validate = compiled();
    for (const example of EXAMPLES) {
      expect(
        validate(parseYaml(read(example), { schema: "core", uniqueKeys: true })),
        example,
      ).toBe(true);
    }
  });

  test("a closed-enumeration violation fails by field name", () => {
    const validate = compiled();
    const files = readdirSync(join(ROOT, NEGATIVE_DIR)).filter((entry) => entry.endsWith(".json"));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const fixture = JSON.parse(read(`${NEGATIVE_DIR}/${file}`)) as {
        readonly expectField: string;
        readonly expectProperty?: string;
        readonly document: unknown;
      };
      expect(validate(fixture.document), file).toBe(false);
      const errors = validate.errors ?? [];
      const paths = errors.map((error: SchemaError) => error.instancePath ?? "");
      const fieldMatch = paths.some(
        (path) => path === fixture.expectField || path.startsWith(`${fixture.expectField}/`),
      );
      // The dependency pair is a `dependentRequired` keyword, whose error names
      // the present property in `params` rather than in its instance path.
      const propertyMatch =
        fixture.expectProperty === undefined ||
        errors.some(
          (error: SchemaError) =>
            error.keyword === "dependentRequired" &&
            error.params?.property === fixture.expectProperty,
        );
      expect(fieldMatch || propertyMatch, file).toBe(true);
      if (fixture.expectProperty !== undefined) expect(propertyMatch, file).toBe(true);
    }
  });

  test("the delivery metadata schema reuses COMMIT_TYPES and the declared bounds", () => {
    const document = schema() as {
      readonly properties: Record<string, { readonly $ref?: string }>;
      readonly $defs: Record<string, Record<string, unknown>>;
    };
    const changeType = document.$defs.changeType as { readonly enum: readonly string[] };
    expect(changeType.enum).toEqual([...COMMIT_TYPES]);
    const deliveryRequest = document.$defs.deliveryRequest as {
      readonly properties: Record<string, { readonly maxLength?: number }>;
    };
    expect(deliveryRequest.properties.title?.maxLength).toBe(CONTRACT_DELIVERY_TITLE_MAX);
    expect(deliveryRequest.properties.description?.maxLength).toBe(CONTRACT_DELIVERY_TEXT_MAX);
    const squash = document.$defs.squash as {
      readonly properties: Record<string, { readonly maxLength?: number }>;
    };
    expect(squash.properties.commitTitle?.maxLength).toBe(CONTRACT_DELIVERY_TITLE_MAX);
    expect(squash.properties.commitMessage?.maxLength).toBe(CONTRACT_DELIVERY_TEXT_MAX);
  });

  test("the check is named once in package.json check and once in the ts-invariants job", () => {
    const pkg = JSON.parse(read("package.json")) as { scripts?: Record<string, string> };
    const check = pkg.scripts?.check ?? "";
    expect(check.split(CHECK).length - 1).toBe(1);
    expect(check.indexOf(CHECK)).toBeLessThan(
      check.indexOf("bun run scripts/checks/exports-parity.ts"),
    );
    const workflow = read(".github/workflows/ci.yml");
    expect(workflow.split(CHECK).length - 1).toBe(1);
    expect(workflow.indexOf(CHECK)).toBeGreaterThan(
      workflow.indexOf("bun run scripts/checks/error-table-sync.ts"),
    );
  });
});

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
import { parseContractValue } from "@delivery-os/core";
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
  unicodeRegExp?: boolean;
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
  // The delivery bounds are declared in UTF-16 code units, the unit the parser
  // counts, so the schema's character-class bounds are evaluated per code unit.
  const ajv = new Ajv2020({ allErrors: true, strict: false, unicodeRegExp: false });
  return ajv.compile(schema());
};

type NegativeFixture = {
  readonly expectField?: string;
  readonly expectProperty?: string;
  readonly expectKeyword?: string;
  readonly document: unknown;
};

/**
 * The declared-field violations of one negative fixture. A fixture that names
 * neither an expected field nor an expected property is a failure, never a pass:
 * an expectation-free fixture would otherwise assert nothing.
 */
const negativeFixtureViolations = (
  fixture: NegativeFixture,
  validate: (data: unknown) => boolean,
  errorsOf: () => readonly SchemaError[],
): string[] => {
  const failures: string[] = [];
  const field = fixture.expectField;
  const property = fixture.expectProperty;
  if (
    (field === undefined || field.length === 0) &&
    (property === undefined || property.length === 0)
  ) {
    failures.push("names no expected field or property");
  }
  if (validate(fixture.document)) {
    failures.push("the fixture validates where it must be refused");
    return failures;
  }
  const errors = errorsOf();
  const paths = errors.map((error) => error.instancePath ?? "");
  const fieldMatch =
    field !== undefined &&
    field.length > 0 &&
    paths.some((path) => path === field || path.startsWith(`${field}/`));
  // The dependency pair is a `dependentRequired` keyword, whose error names the
  // present property in `params` rather than in its instance path.
  const propertyMatch =
    property !== undefined &&
    property.length > 0 &&
    errors.some(
      (error) => error.keyword === "dependentRequired" && error.params?.property === property,
    );
  if (!fieldMatch && !propertyMatch) failures.push("the declared field or property is not named");
  if (
    fixture.expectKeyword !== undefined &&
    fixture.expectKeyword.length > 0 &&
    !errors.some(
      (error) =>
        error.keyword === fixture.expectKeyword && paths.includes(error.instancePath ?? ""),
    )
  ) {
    failures.push(`the declared keyword ${fixture.expectKeyword} is not raised at the field`);
  }
  return failures;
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
      const fixture = JSON.parse(read(`${NEGATIVE_DIR}/${file}`)) as NegativeFixture;
      expect(
        negativeFixtureViolations(fixture, validate, () => validate.errors ?? []),
        file,
      ).toEqual([]);
    }
  });

  test("a negative fixture with no expectation is a failure, never a pass", () => {
    const validate = compiled();
    const violations = negativeFixtureViolations(
      { document: {} },
      validate,
      () => validate.errors ?? [],
    );
    expect(violations).toContain("names no expected field or property");
  });

  test("a command spec accepts optional mirrors and an obligation requires its method slot", () => {
    const root = schema() as {
      readonly $schema?: string;
      readonly $id?: string;
      readonly $defs: Record<string, unknown>;
    };
    const compileDef = (
      name: string,
    ): ((data: unknown) => boolean) & { errors?: readonly SchemaError[] | null } => {
      const ajv = new Ajv2020({ allErrors: true, strict: false, unicodeRegExp: false });
      return ajv.compile({
        $schema: root.$schema,
        $defs: root.$defs,
        $ref: `#/$defs/${name}`,
      });
    };
    const spec = compileDef("commandSpec");
    const baseSpec = { argv: ["bun", "test"], cwd: ".", origin: "tool" };
    expect(spec({ ...baseSpec, mirrors: "TS aggregate check" })).toBe(true);
    expect(spec({ ...baseSpec, mirrors: "" })).toBe(false);
    expect(spec({ ...baseSpec, mirrors: "two\nlines" })).toBe(false);
    const commandSpecDef = (
      root.$defs.commandSpec as {
        readonly properties?: Record<string, unknown>;
      }
    ).properties?.timeoutMs;
    expect(commandSpecDef).toEqual({ type: "integer", minimum: 1, maximum: 600_000 });
    expect(spec({ ...baseSpec, timeoutMs: 1 })).toBe(true);
    expect(spec({ ...baseSpec, timeoutMs: 600_000 })).toBe(true);
    for (const timeoutMs of [0, -1, 1.5, 600_001, "100"]) {
      expect(spec({ ...baseSpec, timeoutMs }), String(timeoutMs)).toBe(false);
      expect(
        (spec.errors ?? []).some((error) => error.instancePath === "/timeoutMs"),
        String(timeoutMs),
      ).toBe(true);
    }

    const obligation = compileDef("obligation");
    const baseObligation = {
      id: "PROOF-01",
      criterion: "AC-01",
      establishes: "the criterion holds",
      observable: "the test result",
      predicate: "it exits zero",
      method: "test",
      notProven: "an unrun probe",
      expectedOnBase: "red",
      requiredForMerge: true,
      test: "TC-01",
    };
    expect(obligation(baseObligation)).toBe(true);
    expect(obligation({ ...baseObligation, observable: "" })).toBe(false);
    const missingTest = { ...baseObligation } as Record<string, unknown>;
    delete missingTest.test;
    expect(obligation(missingTest)).toBe(false);
    const commandMissing = {
      ...baseObligation,
      method: "command",
      command: undefined,
    } as Record<string, unknown>;
    delete commandMissing.test;
    delete commandMissing.command;
    expect(obligation(commandMissing)).toBe(false);
    expect(
      (obligation.errors ?? []).some(
        (error) => error.keyword === "required" && error.params?.missingProperty === "command",
      ),
    ).toBe(true);
  });

  test("the schema bounds count UTF-16 code units like the parser", () => {
    const validate = compiled();
    const base = (
      JSON.parse(read(`${NEGATIVE_DIR}/closed-enumeration.json`)) as {
        readonly document: Record<string, unknown>;
      }
    ).document;
    const emojiTitle = "😀".repeat(100);
    const document = {
      ...base,
      kind: "feature",
      changeType: "feat",
      deliveryRequest: { title: emojiTitle, description: "The description." },
    };
    expect(validate(document)).toBe(false);
    const paths = (validate.errors ?? []).map((error) => error.instancePath ?? "");
    expect(paths).toContain("/deliveryRequest/title");
    const parsed = parseContractValue(document);
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.failures.map((failure) => failure.field)).toContain("deliveryRequest.title");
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

  test("GH-581 the machine schema accepts valid work.staticChecks subsets and rejects invalid entries by field", () => {
    const validate = compiled();
    const base = parseYaml(read("tests/fixtures/contract/valid/minimal.yaml"), {
      schema: "core",
      uniqueKeys: true,
    }) as Record<string, unknown>;
    const withChecks = (staticChecks: unknown): Record<string, unknown> => {
      const copy = JSON.parse(JSON.stringify(base)) as Record<string, unknown>;
      const work = copy.work as Record<string, unknown>;
      work.staticChecks = staticChecks;
      return copy;
    };
    expect(
      validate(withChecks(["lint", "format:check", "check:boundaries", "new-code-naming"])),
    ).toBe(true);
    expect(validate(withChecks(["check:boundaries", "format:check"]))).toBe(true);
    const invalid: readonly (readonly [unknown, string])[] = [
      [[], "/work/staticChecks"],
      [["lint", "lint"], "/work/staticChecks"],
      [[123], "/work/staticChecks/0"],
      [["biome"], "/work/staticChecks/0"],
      [["typecheck"], "/work/staticChecks/0"],
      [["test-structure"], "/work/staticChecks/0"],
      [["test"], "/work/staticChecks/0"],
      ["lint", "/work/staticChecks"],
    ];
    for (const [value, path] of invalid) {
      expect(validate(withChecks(value)), JSON.stringify(value)).toBe(false);
      const errors = validate.errors ?? [];
      expect(
        errors.some(
          (error) => error.instancePath === path || error.instancePath?.startsWith(`${path}/`),
        ),
        JSON.stringify(value),
      ).toBe(true);
    }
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

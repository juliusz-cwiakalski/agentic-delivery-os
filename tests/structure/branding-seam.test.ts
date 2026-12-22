/**
 * TC-BRANDING-021 — no name-derived value is constructed outside the resolver
 * and no working-name literal or default is committed.
 */
import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { BRANDING_DIR, FIELDS, validateSeam } from "./branding-seam-support";

const ROOT = process.cwd();
const makeTempRoot = (files: Record<string, string>): string => {
  const root = mkdtempSync(join(tmpdir(), "branding-seam-"));
  for (const [relative, content] of Object.entries(files)) {
    const path = join(root, relative);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
  }
  return root;
};

describe("branding seam integrity", () => {
  test("the live tree derives names only through the resolver", () => {
    expect(validateSeam(ROOT)).toEqual([]);
  });

  test("the resolver has no default parameter and no committed default name", () => {
    const source = readFileSync(join(ROOT, `${BRANDING_DIR}index.ts`), "utf8");
    expect(source).not.toMatch(/workingName\s*=\s*["']/);
    expect(source).not.toMatch(/=\s*["']\.?(renamed-product|alt-brand|synthetic|example-product)/);
  });

  test("an exported product constant in a surface package fails by name", () => {
    const root = makeTempRoot({
      [`${BRANDING_DIR}index.ts`]: readFileSync(join(ROOT, `${BRANDING_DIR}index.ts`), "utf8"),
      "packages/cli/src/index.ts": 'export const PRODUCT_NAME = "example-product";\n',
    });
    try {
      const failures = validateSeam(root);
      expect(failures.some((message) => message.includes("PRODUCT_NAME"))).toBe(true);
      expect(failures.some((message) => message.includes("packages/cli/src/index.ts"))).toBe(true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("a twelve-field object literal outside branding fails by name", () => {
    const literal = `export const identity = {\n${FIELDS.map((field) => `  ${field}: "x",`).join("\n")}\n};\n`;
    const root = makeTempRoot({
      [`${BRANDING_DIR}index.ts`]: readFileSync(join(ROOT, `${BRANDING_DIR}index.ts`), "utf8"),
      "packages/core/src/domain/index.ts": literal,
    });
    try {
      const failures = validateSeam(root);
      expect(
        failures.some((message) => message.includes("packages/core/src/domain/index.ts")),
      ).toBe(true);
      expect(failures.some((message) => message.includes("BrandIdentity-shaped"))).toBe(true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("a single field literal outside branding fails by name", () => {
    const root = makeTempRoot({
      [`${BRANDING_DIR}index.ts`]: readFileSync(join(ROOT, `${BRANDING_DIR}index.ts`), "utf8"),
      "packages/core/src/domain/index.ts":
        'export const value = { productName: "example-product" };\n',
    });
    try {
      const failures = validateSeam(root);
      expect(failures.some((message) => message.includes("productName"))).toBe(true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("board brand seam", () => {
  test("the board modules construct no BrandIdentity literal and name no binary", () => {
    for (const file of [
      "packages/cli/src/commands/board.ts",
      "packages/core/src/domain/owner-gate-sla.ts",
    ]) {
      const text = readFileSync(join(ROOT, file), "utf8");
      expect(text).not.toMatch(/binaryName:\s*["']/u);
      expect(text).not.toMatch(/productName:\s*["']/u);
      expect(text.toLowerCase()).not.toContain("jaiship");
    }
  });
});

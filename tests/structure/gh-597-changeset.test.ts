// TC-08 (AC-06) — the GH-597 release-boundary changeset declares the five fixed packages.
/**
 * Dependency-free by design: only `bun:test` and node builtins are imported so
 * the test runs in the dependency-less merge-base materialization and fails red
 * there because the GH-597 changeset is absent from the merge base.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const CHANGESET_RELATIVE_PATH = ".changeset/gh-597-one-gate-battery-per-lane-minor.md";
const CHANGESET_PATH = join(process.cwd(), ...CHANGESET_RELATIVE_PATH.split("/"));

const EXPECTED_PACKAGES: Readonly<Record<string, string>> = {
  "@delivery-os/core": "minor",
  "@delivery-os/adapters": "minor",
  "@delivery-os/cli": "minor",
  "@delivery-os/mcp": "minor",
  "@delivery-os/opencode": "minor",
};

type ParsedChangeset = {
  readonly packages: Readonly<Record<string, string>>;
  readonly body: string;
};

const parseChangeset = (text: string): ParsedChangeset | null => {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/u.exec(text);
  if (match === null) return null;
  const packages: Record<string, string> = {};
  for (const line of (match[1] ?? "").split(/\r?\n/u)) {
    if (line.trim().length === 0) continue;
    const entry = /^"([^"]+)":\s*(minor|patch|major)\s*$/u.exec(line);
    if (entry === null) return null;
    const name = entry[1];
    const bump = entry[2];
    if (name === undefined || bump === undefined) return null;
    packages[name] = bump;
  }
  return { packages, body: match[2] ?? "" };
};

const readChangeset = (): ParsedChangeset => {
  if (!existsSync(CHANGESET_PATH)) {
    throw new Error(`the GH-597 changeset is missing: ${CHANGESET_RELATIVE_PATH}`);
  }
  const parsed = parseChangeset(readFileSync(CHANGESET_PATH, "utf8"));
  if (parsed === null) {
    throw new Error(
      `the GH-597 changeset has malformed "---" front matter: ${CHANGESET_RELATIVE_PATH}`,
    );
  }
  return parsed;
};

describe("TC-08 GH-597 changeset declares the five fixed packages at minor", () => {
  test("the GH-597 changeset file exists", () => {
    expect(existsSync(CHANGESET_PATH)).toBe(true);
  });

  test("front matter declares exactly the five fixed packages at minor with testkit absent", () => {
    const parsed = readChangeset();
    expect(parsed.packages).toEqual(EXPECTED_PACKAGES);
    expect(Object.hasOwn(parsed.packages, "@delivery-os/testkit")).toBe(false);
    expect(Object.keys(parsed.packages)).toHaveLength(5);
  });

  test("the changeset body is non-empty", () => {
    const parsed = readChangeset();
    expect(parsed.body.trim().length).toBeGreaterThan(0);
  });
});

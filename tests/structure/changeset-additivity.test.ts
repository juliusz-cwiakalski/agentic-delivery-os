// TC-RELGATE-001 (one lockstep changeset, five packages, all minor).
/**
 * TC-SYNC-011 — the release additivity pin. The rule is a PINNED BASELINE PLUS
 * ONE OR MORE VALID ADDITIONS, never a fixed list of expected files:
 *
 *   - every pinned `.changeset/*.md` file keeps its SHA-256 digest
 *     (`changeset.baseline.digest`), so a delivered file cannot be rewritten;
 *   - at least one addition over the pin is required (`changeset.added.zero`):
 *     a release must add its own changeset, and any number of later deliveries
 *     may add theirs;
 *   - every addition declares exactly the five fixed-group packages at `minor`
 *     with `@delivery-os/testkit` absent, no sixth package and a non-empty body;
 *   - each of the five package `version` values equals its baseline value, so the
 *     bump belongs to changesets and never to a hand edit.
 *
 * The baseline is captured in phase 1 from the pre-change tree
 * (`tests/fixtures/pins/changeset-baseline.json`) and is read-only afterwards:
 * a permanent suite must not assert a diff against a moving base branch, so the
 * pin is a tree fixture rather than a `git diff` (`.ai/rules/testing-strategy.md`).
 * Additions are validated by their own content, never by membership in a
 * point-in-time list, so the invariant survives every later delivery.
 * Every failure mode of the register M117..M123 is a mutation control over the
 * same validator the live assertion runs, so a control cannot pass vacuously.
 */
import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { GH664_RECORDED_OUTCOME } from "./build-artifact-entry-support";

const ROOT = process.cwd();
const PIN_PATH = "tests/fixtures/pins/changeset-baseline.json";
const CHANGESET_DIR = ".changeset";

const PINNED_CHANGESET_COUNT = 65;

/** The fixed group of `.changeset/config.json`: five packages, testkit excluded. */
const FIXED_PACKAGES = [
  "@delivery-os/core",
  "@delivery-os/adapters",
  "@delivery-os/cli",
  "@delivery-os/mcp",
  "@delivery-os/opencode",
] as const;
const FIXED_PACKAGE_SET: ReadonlySet<string> = new Set(FIXED_PACKAGES);

type ChangesetBaseline = {
  readonly provenance: string;
  readonly fixedPackages: Readonly<Record<string, string>>;
  readonly changesets: Readonly<Record<string, string>>;
};

type TreeSnapshot = {
  /** Content of every `.changeset/*.md` file, keyed by file name. */
  readonly files: Readonly<Record<string, string>>;
  /** Version of every fixed-group package, keyed by package name. */
  readonly versions: Readonly<Record<string, string>>;
};

export type ReleaseViolation = {
  /** The register-named failure mode: `changeset.<surface>.<condition>`. */
  readonly code: string;
  /** The offending file, package or value, stated so the control fails by name. */
  readonly detail: string;
};

const digestOf = (content: string): string => createHash("sha256").update(content).digest("hex");

const parseChangeset = (
  text: string,
): { readonly packages: Readonly<Record<string, string>>; readonly body: string } | null => {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(text);
  if (match === null) return null;
  const packages: Record<string, string> = {};
  for (const line of (match[1] ?? "").split(/\r?\n/)) {
    if (line.trim().length === 0) continue;
    const entry = /^"([^"]+)":\s*(minor|patch|major)\s*$/.exec(line);
    if (entry === null) return null;
    packages[entry[1] as string] = entry[2] as string;
  }
  return { packages, body: match[2] ?? "" };
};

/** The exact five-package `minor` front matter the fixed group requires. */
const expectedFrontMatter = (): Record<string, string> =>
  Object.fromEntries(FIXED_PACKAGES.map((pkg) => [pkg, "minor"]));

const addedFileViolations = (
  name: string,
  content: string,
  violations: ReleaseViolation[],
): void => {
  const parsed = parseChangeset(content);
  if (parsed === null) {
    violations.push({
      code: "changeset.frontmatter.malformed",
      detail: `${name} has no parseable "---" front matter of "package": bump lines`,
    });
    return;
  }
  for (const pkg of FIXED_PACKAGES) {
    if (!Object.hasOwn(parsed.packages, pkg)) {
      violations.push({
        code: "changeset.package.missing",
        detail: `${pkg} is missing from ${name}, which must declare exactly the five fixed-group packages`,
      });
    }
  }
  for (const pkg of Object.keys(parsed.packages).sort()) {
    if (!FIXED_PACKAGE_SET.has(pkg)) {
      violations.push({
        code: "changeset.package.unexpected",
        detail: `${pkg} is declared in ${name}; only the five fixed-group packages may appear`,
      });
    }
  }
  for (const pkg of FIXED_PACKAGES) {
    const bump = parsed.packages[pkg];
    if (bump !== undefined && bump !== "minor") {
      violations.push({
        code: "changeset.bump.not-minor",
        detail: `${pkg} is declared ${bump} in ${name}, expected minor`,
      });
    }
  }
  if (parsed.body.trim().length === 0) {
    violations.push({
      code: "changeset.body.empty",
      detail: `${name} has an empty body`,
    });
  }
};

/**
 * The whole TC-SYNC-011 invariant over one snapshot. The live assertion calls it
 * with the tree; each mutation control calls it with a mutated copy, so every
 * control exercises the same code path it protects.
 */
export const releaseViolations = (
  snapshot: TreeSnapshot,
  baseline: ChangesetBaseline,
): ReleaseViolation[] => {
  const violations: ReleaseViolation[] = [];
  const present = Object.keys(snapshot.files).sort();
  const added = present.filter((name) => !Object.hasOwn(baseline.changesets, name));

  if (added.length === 0) {
    violations.push({
      code: "changeset.added.zero",
      detail: `no addition was found across ${present.length} files; a delivery must add at least one changeset over the pinned baseline`,
    });
  }

  for (const name of Object.keys(baseline.changesets).sort()) {
    const expected = baseline.changesets[name] ?? "<unpinned>";
    const content = snapshot.files[name];
    const actual = content === undefined ? "<deleted>" : digestOf(content);
    if (actual !== expected) {
      violations.push({
        code: "changeset.baseline.digest",
        detail: `${name} expected ${expected} received ${actual}`,
      });
    }
  }

  for (const name of added) {
    addedFileViolations(name, snapshot.files[name] ?? "", violations);
  }

  for (const pkg of FIXED_PACKAGES) {
    const expected = baseline.fixedPackages[pkg] ?? "<unpinned>";
    const actual = snapshot.versions[pkg] ?? "<missing>";
    if (actual !== expected) {
      violations.push({
        code: "changeset.version.hand-edited",
        detail: `${pkg} expected ${expected} received ${actual}`,
      });
    }
  }

  return violations;
};

const readTree = (): TreeSnapshot => {
  const files: Record<string, string> = {};
  for (const name of readdirSync(join(ROOT, CHANGESET_DIR)).sort()) {
    if (!name.endsWith(".md")) continue;
    files[name] = readFileSync(join(ROOT, CHANGESET_DIR, name), "utf8");
  }
  const versions: Record<string, string> = {};
  for (const pkg of FIXED_PACKAGES) {
    const dir = pkg.slice("@delivery-os/".length);
    const manifest = JSON.parse(
      readFileSync(join(ROOT, "packages", dir, "package.json"), "utf8"),
    ) as { version?: string };
    versions[pkg] = manifest.version ?? "<missing>";
  }
  return { files, versions };
};

const baseline = JSON.parse(readFileSync(join(ROOT, PIN_PATH), "utf8")) as ChangesetBaseline;

const addedFrom = (snapshot: TreeSnapshot): string[] =>
  Object.keys(snapshot.files)
    .filter((name) => !Object.hasOwn(baseline.changesets, name))
    .sort();

const codesOf = (violations: readonly ReleaseViolation[]): string[] =>
  violations.map((violation) => violation.code);

const detailOf = (violations: readonly ReleaseViolation[], code: string): string =>
  violations.find((violation) => violation.code === code)?.detail ?? "";

const validAddedText = (frontMatter: string, body = "A release note.\n"): string =>
  `---\n${frontMatter}\n---\n\n${body}`;

const fiveMinorLines = (): string => FIXED_PACKAGES.map((pkg) => `"${pkg}": minor`).join("\n");

/** A synthetic, self-consistent baseline so the controls never depend on the tree. */
const controlFiles = (): Record<string, string> => ({
  "baseline-one-minor.md": validAddedText(`"@delivery-os/core": minor`),
  "baseline-two-minor.md": validAddedText(`"@delivery-os/core": minor`),
});

const controlVersions = (): Record<string, string> =>
  Object.fromEntries(FIXED_PACKAGES.map((pkg) => [pkg, "0.0.0"]));

const controlBaseline = (): ChangesetBaseline => {
  const files = controlFiles();
  return {
    provenance: "mutation-control fixture, not a tree pin",
    fixedPackages: controlVersions(),
    changesets: Object.fromEntries(
      Object.entries(files).map(([name, content]) => [name, digestOf(content)]),
    ),
  };
};

/** The valid control tree: two pinned files, the five packages and one added changeset. */
const controlTree = (): TreeSnapshot => ({
  files: {
    ...controlFiles(),
    "control-added-minor.md": validAddedText(fiveMinorLines()),
  },
  versions: controlVersions(),
});

describe("TC-SYNC-011 the phase-1 changeset baseline pin", () => {
  test("the pin holds the 65 delivered changesets and the five fixed packages", () => {
    expect(baseline.provenance.length).toBeGreaterThan(0);
    const pinned = Object.keys(baseline.changesets).sort();
    expect(pinned).toHaveLength(PINNED_CHANGESET_COUNT);
    expect(Object.keys(baseline.fixedPackages).sort()).toEqual([...FIXED_PACKAGES].sort());
    for (const [name, value] of Object.entries(baseline.changesets)) {
      expect(value, name).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  test("the delivered changeset directory is the pinned baseline plus valid additions", () => {
    const snapshot = readTree();
    const pinned = Object.keys(baseline.changesets).sort();
    // The pinned baseline itself is unchanged: every pinned file is still present.
    expect(
      Object.keys(snapshot.files)
        .filter((name) => Object.hasOwn(baseline.changesets, name))
        .sort(),
    ).toEqual(pinned);
    expect(pinned).toHaveLength(PINNED_CHANGESET_COUNT);
    // The rule is "at least one addition", never a fixed list of them.
    const added = addedFrom(snapshot);
    expect(added.length).toBeGreaterThanOrEqual(1);
    // And every addition is valid on its own terms.
    const violations = releaseViolations(snapshot, baseline);
    expect(violations).toEqual([]);
  });

  test("each added changeset declares the five fixed packages at minor and no other", () => {
    const snapshot = readTree();
    for (const name of addedFrom(snapshot)) {
      const parsed = parseChangeset(snapshot.files[name] ?? "");
      expect(parsed, name).not.toBeNull();
      expect(parsed?.packages, name).toEqual(expectedFrontMatter());
      expect(Object.hasOwn(parsed?.packages ?? {}, "@delivery-os/testkit"), name).toBe(false);
      expect(parsed?.body.trim().length ?? 0, name).toBeGreaterThan(0);
    }
  });

  test("the release surface is additive and no package version is hand-edited", () => {
    const snapshot = readTree();
    expect(releaseViolations(snapshot, baseline)).toEqual([]);
    expect(snapshot.versions).toEqual(baseline.fixedPackages);
  });
});

describe("TC-SYNC-011 mutation controls fail by name", () => {
  test("M117 — zero added changesets", () => {
    const violations = releaseViolations(
      { files: controlFiles(), versions: controlVersions() },
      controlBaseline(),
    );
    expect(codesOf(violations)).toContain("changeset.added.zero");
    expect(violations).toHaveLength(1);
    const detail = detailOf(violations, "changeset.added.zero");
    // The detail names the file count and that nothing was added; it never
    // interpolates a fixed expected list.
    expect(detail).toContain(`across ${Object.keys(controlFiles()).length} files`);
    expect(detail).toContain("no addition was found");
  });

  test("M118a — two VALID additions are legitimate (positive control)", () => {
    const tree = controlTree();
    const files = {
      ...tree.files,
      "control-second-minor.md": validAddedText(fiveMinorLines()),
    };
    const violations = releaseViolations({ files, versions: tree.versions }, controlBaseline());
    // Multiple additions are the normal case, so the invariant reports nothing.
    expect(violations).toEqual([]);
  });

  test("M118b — two INVALID additions each fail by file name", () => {
    const tree = controlTree();
    const files = {
      ...tree.files,
      "control-sixth-package-minor.md": validAddedText(
        `${fiveMinorLines()}\n"@delivery-os/sixth": minor`,
      ),
      "control-testkit-minor.md": validAddedText(
        `${fiveMinorLines()}\n"@delivery-os/testkit": minor`,
      ),
    };
    const violations = releaseViolations({ files, versions: tree.versions }, controlBaseline());
    const unexpected = violations.filter(
      (violation) => violation.code === "changeset.package.unexpected",
    );
    // One independent violation per offending file: the additions are validated
    // individually, never collapsed into one closed-set verdict.
    expect(unexpected).toHaveLength(2);
    expect(
      unexpected.some((violation) => violation.detail.includes("control-sixth-package-minor.md")),
    ).toBe(true);
    expect(
      unexpected.some((violation) => violation.detail.includes("control-testkit-minor.md")),
    ).toBe(true);
  });

  test("M119 — a patch bump on one of the five packages", () => {
    const tree = controlTree();
    const files = {
      ...tree.files,
      "control-added-minor.md": validAddedText(
        `"@delivery-os/core": minor\n"@delivery-os/adapters": minor\n"@delivery-os/cli": patch\n"@delivery-os/mcp": minor\n"@delivery-os/opencode": minor`,
      ),
    };
    const violations = releaseViolations({ files, versions: tree.versions }, controlBaseline());
    expect(codesOf(violations)).toContain("changeset.bump.not-minor");
    const detail = detailOf(violations, "changeset.bump.not-minor");
    expect(detail).toContain("@delivery-os/cli");
    expect(detail).toContain("patch");
    expect(detail).toContain("minor");
  });

  test("M120 — a sixth package or testkit in the front matter", () => {
    const tree = controlTree();
    const sixth = releaseViolations(
      {
        files: {
          ...tree.files,
          "control-added-minor.md": validAddedText(
            `${fiveMinorLines()}\n"@delivery-os/sixth": minor`,
          ),
        },
        versions: tree.versions,
      },
      controlBaseline(),
    );
    expect(codesOf(sixth)).toContain("changeset.package.unexpected");
    expect(detailOf(sixth, "changeset.package.unexpected")).toContain("@delivery-os/sixth");

    const withTestkit = releaseViolations(
      {
        files: {
          ...tree.files,
          "control-added-minor.md": validAddedText(
            `${fiveMinorLines()}\n"@delivery-os/testkit": minor`,
          ),
        },
        versions: tree.versions,
      },
      controlBaseline(),
    );
    expect(codesOf(withTestkit)).toContain("changeset.package.unexpected");
    expect(detailOf(withTestkit, "changeset.package.unexpected")).toContain("@delivery-os/testkit");
  });

  test("M121 — an empty body", () => {
    const tree = controlTree();
    const violations = releaseViolations(
      {
        files: {
          ...tree.files,
          "control-added-minor.md": validAddedText(fiveMinorLines(), "  \n"),
        },
        versions: tree.versions,
      },
      controlBaseline(),
    );
    expect(codesOf(violations)).toContain("changeset.body.empty");
    expect(detailOf(violations, "changeset.body.empty")).toContain("control-added-minor.md");
  });

  test("M122 — a modified pre-existing changeset", () => {
    const baselineControl = controlBaseline();
    const tree = controlTree();
    const violations = releaseViolations(
      {
        files: {
          ...tree.files,
          "baseline-two-minor.md": `${tree.files["baseline-two-minor.md"] ?? ""}edited\n`,
        },
        versions: tree.versions,
      },
      baselineControl,
    );
    expect(codesOf(violations)).toContain("changeset.baseline.digest");
    const detail = detailOf(violations, "changeset.baseline.digest");
    expect(detail).toContain("baseline-two-minor.md");
    expect(detail).toContain(baselineControl.changesets["baseline-two-minor.md"] ?? "<unpinned>");
    expect(detail).toContain(digestOf(`${tree.files["baseline-two-minor.md"] ?? ""}edited\n`));
  });

  test("M123 — a hand-edited package version", () => {
    const tree = controlTree();
    const violations = releaseViolations(
      { files: tree.files, versions: { ...tree.versions, "@delivery-os/cli": "0.0.1" } },
      controlBaseline(),
    );
    expect(codesOf(violations)).toContain("changeset.version.hand-edited");
    const detail = detailOf(violations, "changeset.version.hand-edited");
    expect(detail).toContain("@delivery-os/cli");
    expect(detail).toContain("expected 0.0.0");
    expect(detail).toContain("received 0.0.1");
  });
});

/**
 * GH-664 TC-09 — the delivered changeset is a five-package minor addition on
 * the irreversible `.changeset/**` surface whose body matches the outcome
 * recorded in measurement.md and carries a normal-revert rollback plan.
 */
const GH664_CHANGESET = ".changeset/gh-664-build-workspace-packages-once-minor.md";

type Gh664ChangesetOutcome = "keep" | "revert";

const gh664ChangesetViolations = (
  text: string | undefined,
  outcome: Gh664ChangesetOutcome,
): string[] => {
  if (text === undefined) return [`missing changeset: ${GH664_CHANGESET}`];
  const parsed = parseChangeset(text);
  if (parsed === null) {
    return [`${GH664_CHANGESET}: changeset front matter is malformed`];
  }
  const violations: string[] = [];
  const expected = expectedFrontMatter();
  const declared = Object.keys(parsed.packages).sort();
  const expectedNames = Object.keys(expected).sort();
  if (JSON.stringify(declared) !== JSON.stringify(expectedNames)) {
    violations.push(
      `${GH664_CHANGESET}: does not declare exactly the five fixed-group packages at minor (got ${declared.join(", ") || "none"})`,
    );
  }
  if (Object.hasOwn(parsed.packages, "@delivery-os/testkit")) {
    violations.push(`${GH664_CHANGESET}: @delivery-os/testkit must not be declared`);
  }
  for (const pkg of FIXED_PACKAGES) {
    const bump = parsed.packages[pkg];
    if (bump !== undefined && bump !== "minor") {
      violations.push(`${GH664_CHANGESET}: ${pkg} is declared ${bump}, expected minor`);
    }
  }
  const body = parsed.body.trim();
  if (body.length === 0) {
    violations.push(`${GH664_CHANGESET}: changeset body is empty`);
  }
  const lower = body.toLowerCase();
  const plain = lower.replace(/`/gu, "");
  if (outcome === "keep") {
    if (!lower.includes("validated invocation") || !lower.includes("helper")) {
      violations.push(
        `${GH664_CHANGESET}: body does not describe the delivered keep outcome (validated invocation helper)`,
      );
    }
    const keepPhrases = [
      {
        name: "lazy root marker open from the first package build hook under pnpm check",
        present: () =>
          plain.includes("lazy root marker open") &&
          plain.includes("first package build hook") &&
          plain.includes("pnpm check"),
      },
      {
        name: "postcheck close and absent precheck",
        present: () => plain.includes("postcheck close") && plain.includes("absent precheck"),
      },
      {
        name: "no node:child_process in production.ts",
        present: () => plain.includes("production.ts") && plain.includes("no node:child_process"),
      },
      {
        name: "Linux /proc marker-discovery precondition with one bounded fallback log line",
        present: () =>
          plain.includes("/proc") &&
          plain.includes("marker-discovery precondition") &&
          plain.includes("bounded") &&
          plain.includes("log"),
      },
    ] as const;
    for (const phrase of keepPhrases) {
      if (!phrase.present()) {
        violations.push(
          `${GH664_CHANGESET}: body does not describe the delivered keep outcome (${phrase.name})`,
        );
      }
    }
  } else if (
    !lower.includes("direct-build retention") ||
    !lower.includes("no helper") ||
    !lower.includes("recorder token")
  ) {
    violations.push(
      `${GH664_CHANGESET}: body does not describe the delivered revert outcome (measured direct-build retention with no helper or recorder token)`,
    );
  }
  const rollbackIndex = lower.indexOf("rollback");
  if (rollbackIndex < 0) {
    violations.push(`${GH664_CHANGESET}: changeset body has no rollback plan`);
  } else if (body.slice(rollbackIndex + "rollback".length).trim().length < 20) {
    violations.push(`${GH664_CHANGESET}: changeset rollback plan body is empty`);
  }
  return violations;
};

describe("GH-664 TC-09 outcome-aware five-package minor changeset", () => {
  test("the committed changeset matches the frozen outcome with five packages at minor, testkit absent and a rollback plan", () => {
    const outcome: Gh664ChangesetOutcome = GH664_RECORDED_OUTCOME;
    const changeset = existsSync(join(ROOT, GH664_CHANGESET))
      ? readFileSync(join(ROOT, GH664_CHANGESET), "utf8")
      : undefined;
    expect(gh664ChangesetViolations(changeset, outcome)).toEqual([]);
  });

  test("mutation controls fail by name for missing file, bad package shape, empty body, missing rollback and wrong outcome", () => {
    const validKeep = `---
${fiveMinorLines()}
---

Add the validated invocation helper \`scripts/gate/build-once.ts\` so each package builds at most once in one validated invocation: lazy root marker open from the first package build hook under pnpm check, postcheck close, and absent precheck; the lifecycle recorder in production.ts resolves the checkout scratch base with no node:child_process; Linux /proc marker-discovery precondition logs one bounded fallback log line when unavailable.

Rollback reverts the change commits and restores the prior direct build scripts.
`;
    expect(gh664ChangesetViolations(undefined, "keep").join("\n")).toContain(
      `missing changeset: ${GH664_CHANGESET}`,
    );
    expect(gh664ChangesetViolations(validKeep, "keep")).toEqual([]);
    expect(
      gh664ChangesetViolations(
        validKeep.replace('"@delivery-os/cli": minor', '"@delivery-os/cli": patch'),
        "keep",
      ).join("\n"),
    ).toContain("@delivery-os/cli is declared patch, expected minor");
    expect(
      gh664ChangesetViolations(
        validKeep.replace(
          '"@delivery-os/opencode": minor',
          '"@delivery-os/opencode": minor\n"@delivery-os/testkit": minor',
        ),
        "keep",
      ).join("\n"),
    ).toContain("@delivery-os/testkit must not be declared");
    expect(
      gh664ChangesetViolations(validKeep.replace(/\n---\n[\s\S]*$/u, "\n---\n"), "keep").join("\n"),
    ).toContain("changeset body is empty");
    expect(
      gh664ChangesetViolations(validKeep.replace(/rollback/giu, "recovery"), "keep").join("\n"),
    ).toContain("has no rollback plan");
    expect(gh664ChangesetViolations(validKeep, "revert").join("\n")).toContain(
      "does not describe the delivered revert outcome",
    );
    expect(
      gh664ChangesetViolations(
        validKeep.replace("lazy root marker open", "automatic marker"),
        "keep",
      ).join("\n"),
    ).toContain("lazy root marker open from the first package build hook under pnpm check");
    expect(
      gh664ChangesetViolations(validKeep.replace("absent precheck", "precheck hook"), "keep").join(
        "\n",
      ),
    ).toContain("postcheck close and absent precheck");
    expect(
      gh664ChangesetViolations(
        validKeep.replace("no node:child_process", "no spawns"),
        "keep",
      ).join("\n"),
    ).toContain("no node:child_process in production.ts");
    expect(
      gh664ChangesetViolations(validKeep.replace("Linux /proc", "Linux"), "keep").join("\n"),
    ).toContain("Linux /proc marker-discovery precondition");
    expect(
      gh664ChangesetViolations(
        `---
${fiveMinorLines()}
---

Measured direct-build retention with no helper or recorder token.

Rollback reverts the change commits and restores the prior direct build scripts.
`,
        "revert",
      ),
    ).toEqual([]);
  });
});

/**
 * GH-439 TC-18 — the delivered changeset is a five-package minor addition on
 * the irreversible `.changeset/**` surface with testkit absent, versions
 * unchanged, a non-empty summary and the normal-revert rollback body.
 */
const GH439_CHANGESET = ".changeset/gh-439-path-conflict-verdict-and-locks-minor.md";

const gh439ChangesetViolations = (text: string | undefined): string[] => {
  if (text === undefined) return [`missing changeset: ${GH439_CHANGESET}`];
  const parsed = parseChangeset(text);
  if (parsed === null) return [`${GH439_CHANGESET}: changeset front matter is malformed`];
  const violations: string[] = [];
  const expected = expectedFrontMatter();
  const declared = Object.keys(parsed.packages).sort();
  const expectedNames = Object.keys(expected).sort();
  if (JSON.stringify(declared) !== JSON.stringify(expectedNames)) {
    violations.push(
      `${GH439_CHANGESET}: does not declare exactly the five fixed-group packages at minor (got ${declared.join(", ") || "none"})`,
    );
  }
  if (Object.hasOwn(parsed.packages, "@delivery-os/testkit")) {
    violations.push(`${GH439_CHANGESET}: @delivery-os/testkit must not be declared`);
  }
  for (const pkg of FIXED_PACKAGES) {
    const bump = parsed.packages[pkg];
    if (bump !== undefined && bump !== "minor") {
      violations.push(`${GH439_CHANGESET}: ${pkg} is declared ${bump}, expected minor`);
    }
  }
  const body = parsed.body.trim();
  if (body.length === 0) {
    violations.push(`${GH439_CHANGESET}: changeset body is empty`);
    return violations;
  }
  const lower = body.toLowerCase();
  if (!lower.includes("normal revert")) {
    violations.push(`${GH439_CHANGESET}: body does not name the normal-revert rollback plan`);
  }
  const rollbackIndex = lower.indexOf("rollback");
  if (rollbackIndex < 0) {
    violations.push(`${GH439_CHANGESET}: changeset body has no rollback plan`);
  } else if (body.slice(rollbackIndex + "rollback".length).trim().length < 20) {
    violations.push(`${GH439_CHANGESET}: changeset rollback plan body is empty`);
  }
  return violations;
};

describe("GH-439 TC-18 the lock-class and conflict verdict changeset on the irreversible surface", () => {
  test("the delivered changeset declares the five fixed packages at minor with testkit absent, versions unchanged and a rollback body", () => {
    const changeset = existsSync(join(ROOT, GH439_CHANGESET))
      ? readFileSync(join(ROOT, GH439_CHANGESET), "utf8")
      : undefined;
    expect(gh439ChangesetViolations(changeset)).toEqual([]);
    const snapshot = readTree();
    expect(addedFrom(snapshot)).toContain("gh-439-path-conflict-verdict-and-locks-minor.md");
    expect(releaseViolations(snapshot, baseline)).toEqual([]);
    expect(snapshot.versions).toEqual(baseline.fixedPackages);
  });

  test("mutation controls fail by name for missing file, patch bump, testkit, empty body and missing rollback", () => {
    const valid = `---
${fiveMinorLines()}
---

Declare the lock-class table and read-only contract conflicts verdict with a normal revert rollback plan restoring the prior behavior.
`;
    expect(gh439ChangesetViolations(undefined).join("\n")).toContain(
      `missing changeset: ${GH439_CHANGESET}`,
    );
    expect(gh439ChangesetViolations(valid)).toEqual([]);
    expect(
      gh439ChangesetViolations(
        valid.replace('"@delivery-os/cli": minor', '"@delivery-os/cli": patch'),
      ).join("\n"),
    ).toContain("@delivery-os/cli is declared patch, expected minor");
    expect(
      gh439ChangesetViolations(
        valid.replace(
          '"@delivery-os/opencode": minor',
          '"@delivery-os/opencode": minor\n"@delivery-os/testkit": minor',
        ),
      ).join("\n"),
    ).toContain("@delivery-os/testkit must not be declared");
    expect(
      gh439ChangesetViolations(valid.replace(/\n---\n[\s\S]*$/u, "\n---\n")).join("\n"),
    ).toContain("changeset body is empty");
    expect(
      gh439ChangesetViolations(valid.replace(/normal revert/giu, "automated update")).join("\n"),
    ).toContain("body does not name the normal-revert rollback plan");
    expect(gh439ChangesetViolations(valid.replace(/rollback/giu, "recovery")).join("\n")).toContain(
      "has no rollback plan",
    );
  });
});

/**
 * GH-417 PH-09 — the delivered changeset is a five-package minor addition on the
 * irreversible `.changeset/**` surface whose body names the delivered behaviour
 * and carries a normal-revert rollback plan, added only after the owner-confirmed
 * irreversible gate.
 */
const GH417_CHANGESET =
  ".changeset/gh-417-daemon-stop-preserves-lanes-and-upgrade-restarts-minor.md";

const gh417ChangesetViolations = (text: string | undefined): string[] => {
  if (text === undefined) return [`missing changeset: ${GH417_CHANGESET}`];
  const parsed = parseChangeset(text);
  if (parsed === null) return [`${GH417_CHANGESET}: changeset front matter is malformed`];
  const violations: string[] = [];
  const expected = expectedFrontMatter();
  const declared = Object.keys(parsed.packages).sort();
  const expectedNames = Object.keys(expected).sort();
  if (JSON.stringify(declared) !== JSON.stringify(expectedNames)) {
    violations.push(
      `${GH417_CHANGESET}: does not declare exactly the five fixed-group packages at minor (got ${declared.join(", ") || "none"})`,
    );
  }
  if (Object.hasOwn(parsed.packages, "@delivery-os/testkit")) {
    violations.push(`${GH417_CHANGESET}: @delivery-os/testkit must not be declared`);
  }
  for (const pkg of FIXED_PACKAGES) {
    const bump = parsed.packages[pkg];
    if (bump !== undefined && bump !== "minor") {
      violations.push(`${GH417_CHANGESET}: ${pkg} is declared ${bump}, expected minor`);
    }
  }
  const body = parsed.body.trim();
  if (body.length === 0) {
    violations.push(`${GH417_CHANGESET}: changeset body is empty`);
  }
  const lower = body.toLowerCase();
  for (const phrase of [
    "killmode=process",
    "detachedlanes",
    "drained-and-started-again",
    "stopped-not-supervised",
    "host-scoped",
    "commandreceiptrecord",
    "lane-owned files",
  ]) {
    if (!lower.includes(phrase)) {
      violations.push(`${GH417_CHANGESET}: body does not name the delivered fact ${phrase}`);
    }
  }
  const rollbackIndex = lower.indexOf("rollback plan");
  if (rollbackIndex < 0) {
    violations.push(`${GH417_CHANGESET}: changeset body has no rollback plan`);
  } else {
    const rollback = lower.slice(rollbackIndex);
    if (!rollback.includes("revert")) {
      violations.push(`${GH417_CHANGESET}: rollback plan does not name the revert`);
    }
    if (rollback.trim().length < 40) {
      violations.push(`${GH417_CHANGESET}: changeset rollback plan body is empty`);
    }
  }
  if (!lower.includes("owner-confirmed irreversible gate")) {
    violations.push(`${GH417_CHANGESET}: body does not name the owner-confirmed irreversible gate`);
  }
  return violations;
};

describe("GH-417 PH-09 the named changeset declares five packages at minor with a rollback body", () => {
  test("the committed changeset exists with the five fixed packages, testkit absent and a rollback plan", () => {
    const path = join(ROOT, GH417_CHANGESET);
    const changeset = existsSync(path) ? readFileSync(path, "utf8") : undefined;
    expect(gh417ChangesetViolations(changeset)).toEqual([]);
  });

  test("mutation controls fail by name for missing file, bad package shape, missing rollback and missing delivered facts", () => {
    const valid = `---
${fiveMinorLines()}
---

Stop the resident daemon without taking down active lanes and let an install
upgrade bring a supervised daemon back: KillMode=process, detachedLanes,
drained-and-started-again, stopped-not-supervised, one host-scoped service, a
terminal CommandReceiptRecord with provider evidence, and lane-owned files.

Rollback plan: revert the change commits as a normal five-package minor revert.
The owner-confirmed irreversible gate was answered for this change.
`;
    expect(gh417ChangesetViolations(valid)).toEqual([]);
    expect(gh417ChangesetViolations(undefined).join("\n")).toContain(
      `missing changeset: ${GH417_CHANGESET}`,
    );
    expect(
      gh417ChangesetViolations(
        valid.replace('"@delivery-os/cli": minor', '"@delivery-os/cli": patch'),
      ).join("\n"),
    ).toContain("@delivery-os/cli is declared patch, expected minor");
    expect(
      gh417ChangesetViolations(
        valid.replace(
          '"@delivery-os/opencode": minor',
          '"@delivery-os/opencode": minor\n"@delivery-os/testkit": minor',
        ),
      ).join("\n"),
    ).toContain("@delivery-os/testkit must not be declared");
    expect(
      gh417ChangesetViolations(valid.replace(/rollback plan/giu, "recovery")).join("\n"),
    ).toContain("changeset body has no rollback plan");
    expect(gh417ChangesetViolations(valid.replace("KillMode=process, ", "")).join("\n")).toContain(
      "body does not name the delivered fact killmode=process",
    );
  });
});

/**
 * GH-442 TC-09 — the delivered changeset is a five-package minor addition on
 * the irreversible `.changeset/**` surface with testkit absent, versions
 * unchanged, a non-empty summary naming the delivered audit and the
 * normal-revert rollback body.
 */
const GH442_CHANGESET = ".changeset/gh-442-retro-conflict-audit-minor.md";

const gh442ChangesetViolations = (text: string | undefined): string[] => {
  if (text === undefined) return [`missing changeset: ${GH442_CHANGESET}`];
  const parsed = parseChangeset(text);
  if (parsed === null) return [`${GH442_CHANGESET}: changeset front matter is malformed`];
  const violations: string[] = [];
  const expected = expectedFrontMatter();
  const declared = Object.keys(parsed.packages).sort();
  const expectedNames = Object.keys(expected).sort();
  if (JSON.stringify(declared) !== JSON.stringify(expectedNames)) {
    violations.push(
      `${GH442_CHANGESET}: does not declare exactly the five fixed-group packages at minor (got ${declared.join(", ") || "none"})`,
    );
  }
  if (Object.hasOwn(parsed.packages, "@delivery-os/testkit")) {
    violations.push(`${GH442_CHANGESET}: @delivery-os/testkit must not be declared`);
  }
  for (const pkg of FIXED_PACKAGES) {
    const bump = parsed.packages[pkg];
    if (bump !== undefined && bump !== "minor") {
      violations.push(`${GH442_CHANGESET}: ${pkg} is declared ${bump}, expected minor`);
    }
  }
  const body = parsed.body.trim();
  if (body.length === 0) {
    violations.push(`${GH442_CHANGESET}: changeset body is empty`);
    return violations;
  }
  const lower = body.toLowerCase();
  for (const phrase of ["retro conflicts", "delivery.retro.conflict-audit.v1"] as const) {
    if (!lower.includes(phrase)) {
      violations.push(`${GH442_CHANGESET}: body does not name the delivered fact ${phrase}`);
    }
  }
  if (!lower.includes("normal revert")) {
    violations.push(`${GH442_CHANGESET}: body does not name the normal-revert rollback plan`);
  }
  const rollbackIndex = lower.indexOf("rollback");
  if (rollbackIndex < 0) {
    violations.push(`${GH442_CHANGESET}: changeset body has no rollback plan`);
  } else if (body.slice(rollbackIndex + "rollback".length).trim().length < 20) {
    violations.push(`${GH442_CHANGESET}: changeset rollback plan body is empty`);
  }
  return violations;
};

describe("GH-442 TC-09 the conflict-prediction audit changeset on the irreversible surface", () => {
  test("the delivered changeset declares the five fixed packages at minor with testkit absent, versions unchanged and a rollback body", () => {
    const changeset = existsSync(join(ROOT, GH442_CHANGESET))
      ? readFileSync(join(ROOT, GH442_CHANGESET), "utf8")
      : undefined;
    expect(gh442ChangesetViolations(changeset)).toEqual([]);
    const snapshot = readTree();
    expect(releaseViolations(snapshot, baseline)).toEqual([]);
    expect(snapshot.versions).toEqual(baseline.fixedPackages);
    expect(baseline.changesets[GH442_CHANGESET.split("/").pop() ?? ""]).toBeDefined();
  });

  test("mutation controls fail by name for missing file, patch bump, testkit, empty body and missing rollback", () => {
    const valid = `---
${fiveMinorLines()}
---

Add the read-only \`retro conflicts\` audit returning \`delivery.retro.conflict-audit.v1\`.

Rollback is the normal revert of the change commits and restores the prior surface.
`;
    expect(gh442ChangesetViolations(undefined).join("\n")).toContain(
      `missing changeset: ${GH442_CHANGESET}`,
    );
    expect(gh442ChangesetViolations(valid)).toEqual([]);
    expect(
      gh442ChangesetViolations(
        valid.replace('"@delivery-os/cli": minor', '"@delivery-os/cli": patch'),
      ).join("\n"),
    ).toContain("@delivery-os/cli is declared patch, expected minor");
    expect(
      gh442ChangesetViolations(
        valid.replace(
          '"@delivery-os/opencode": minor',
          '"@delivery-os/opencode": minor\n"@delivery-os/testkit": minor',
        ),
      ).join("\n"),
    ).toContain("@delivery-os/testkit must not be declared");
    expect(
      gh442ChangesetViolations(valid.replace(/\n---\n[\s\S]*$/u, "\n---\n")).join("\n"),
    ).toContain("changeset body is empty");
    expect(
      gh442ChangesetViolations(valid.replace(/normal revert/giu, "automated update")).join("\n"),
    ).toContain("body does not name the normal-revert rollback plan");
    expect(gh442ChangesetViolations(valid.replace(/rollback/giu, "recovery")).join("\n")).toContain(
      "has no rollback plan",
    );
  });
});

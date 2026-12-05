/**
 * TC-TRAP-001 — trap catalogs are reviewable data: exactly four DM-2 fields per
 * entry, unique stable names, resolvable `path#/json-pointer` fixture
 * references, per-provider minima, and every ticket-named quirk family covered.
 *
 * Mutations run on deep copies; committed catalogs are never rewritten.
 */
import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const CATALOG_DIR = "tests/fixtures/providers/traps";
const FIXTURE_PREFIX = "tests/fixtures/providers/";
const REQUIRED_KEYS = [
  "expectedNormalizedOutcome",
  "fixtureReference",
  "providerBehavior",
  "trapName",
];

const MINIMA: Readonly<Record<string, number>> = { gitlab: 14, jira: 4, github: 33 };

const EXPECTED_TRAPS: Readonly<Record<string, readonly string[]>> = {
  jira: [
    "JIRA-LABEL-REPLACE",
    "JIRA-CUSTOM-FIELD-TYPING",
    "JIRA-TRANSITIONS-AS-DATA",
    "JIRA-COMMENT-OMISSION",
    "JIRA-UPDATED-ABSENT",
    "JIRA-CLOSEOUT-DONE-TRANSITION",
    "JIRA-CLOSEOUT-LABEL-PRESERVE",
  ],
  gitlab: [
    "GL-PIPELINE-MULTIPLICITY",
    "GL-MERGE-STATUS-ASYNC",
    "GL-MERGE-STATUS-MULTIVALUED",
    "GL339-AUTH-SHAPE",
    "GL339-TRANSPORT-FAILURE",
    "GL339-RATE-LIMIT",
    "GL339-PAYLOAD-SHAPE",
    "GL339-PAGINATION-TRUNCATION",
    "GITLAB-DISCUSSION-THREADS",
    "GITLAB-CONTENT-WRITE-DRAFT",
    "GITLAB-SQUASH-LANDING",
    "GITLAB-DISCUSSION-RESOLUTION",
    "GITLAB-PIPELINE-JOBS-1N",
    "GITLAB-LOG-EXCERPT-BOUND",
  ],
  github: [
    "GH-REVIEW-STATE",
    "GH-CHECK-RUNS-PER-SHA",
    "GH-ISSUE-TO-WORKITEM",
    "GITHUB-LIST-EXCLUDES-PRS",
    "GITHUB-LIST-PAGE-LIMIT",
    "GITHUB-ISSUE-RELATIONS-ABSENT",
    "GITHUB-PR-LIST-REVIEW-DEFAULT",
    "GH-CLOSEOUT-MERGED-HEAD",
    "GH-CLOSEOUT-LABEL-PRESERVE",
    "GH-CLOSEOUT-THREAD-GRAPHQL",
    "GITHUB-PR-MERGEABLE-NULL",
    "GITHUB-PR-MERGEABLE-DIRTY",
    "GITHUB-PR-MERGEABLE-BLOCKED",
    "GITHUB-PR-HEAD-SHA-ABSENT",
    "GITHUB-PR-COMMIT-SURFACE-ABSENT",
    "GITHUB-PR-ZERO-COMMITS",
    "GITHUB-CHECKRUN-EMPTY",
    "GITHUB-CHECKRUN-ALL-SKIPPED",
    "GITHUB-CHECKRUN-PAGE-LIMIT",
    "GITHUB-ISSUE-COMMENTS-ABSENT",
    "GITHUB-PR-LIST-404",
    "GITHUB-PR-DETAIL-404",
    "GITHUB-CHECKRUN-404",
    "GITHUB-ISSUE-404",
    "GH-PAYLOAD-HTTP-STATUS",
    "GITHUB-LANDING-CRAFTED-METADATA",
    "GITHUB-LANDING-IDENTITY-ABSENT",
    "GITHUB-LANDING-GUARD-REFUSAL",
    "GITHUB-LANDING-ALREADY-MERGED-READBACK",
    "GITHUB-CLI-STATUS-RECOVERY",
    "GITHUB-CLI-CREDENTIAL-ABSENCE",
    "GITHUB-COMMENT-CARRIER-FREE",
    "GITHUB-CONTENT-WRITE-NEVER-LANDS",
    "GITHUB-WORKFLOW-MAP-SEED-PRECEDENCE",
    "GITHUB-CHECK-RUN-TIMINGS",
    "GITHUB-LOG-EXCERPT-CAP",
    "GITHUB-THREAD-DISCUSSION-CAPS",
  ],
};

type CatalogEntry = Record<string, unknown>;

type Catalog = {
  readonly provider: string;
  readonly provenance: string;
  readonly entries: CatalogEntry[];
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const parseCatalog = (provider: string, value: unknown): Catalog => {
  if (!isRecord(value)) throw new Error(`${provider}: catalog is not an object`);
  if (value.provider !== provider) throw new Error(`${provider}: provider field mismatch`);
  if (typeof value.provenance !== "string") throw new Error(`${provider}: provenance missing`);
  if (!Array.isArray(value.entries)) throw new Error(`${provider}: entries missing`);
  const entries: CatalogEntry[] = [];
  for (const entry of value.entries) {
    if (!isRecord(entry)) throw new Error(`${provider}: an entry is not an object`);
    entries.push({ ...entry });
  }
  return { provider, provenance: value.provenance, entries };
};

export const loadCatalogs = (root: string): Record<string, Catalog> => {
  const directory = join(root, CATALOG_DIR);
  const catalogs: Record<string, Catalog> = {};
  for (const file of readdirSync(directory)
    .filter((entry) => entry.endsWith(".traps.json"))
    .sort()) {
    const provider = file.replace(".traps.json", "");
    const parsed: unknown = JSON.parse(readFileSync(join(directory, file), "utf8"));
    catalogs[provider] = parseCatalog(provider, parsed);
  }
  return catalogs;
};

const referencesOf = (entry: CatalogEntry): string[] => {
  const reference = entry.fixtureReference;
  if (typeof reference === "string") return [reference];
  if (Array.isArray(reference)) {
    return reference.filter((candidate): candidate is string => typeof candidate === "string");
  }
  return [];
};

const resolvePointer = (value: unknown, pointer: string): boolean => {
  if (pointer.length === 0) return true;
  if (!pointer.startsWith("/")) return false;
  let current: unknown = value;
  for (const raw of pointer.slice(1).split("/")) {
    const token = raw.replaceAll("~1", "/").replaceAll("~0", "~");
    if (Array.isArray(current)) {
      const index = Number(token);
      if (!Number.isInteger(index) || index < 0 || index >= current.length) return false;
      current = current[index];
    } else if (isRecord(current)) {
      if (!(token in current)) return false;
      current = current[token];
    } else {
      return false;
    }
  }
  return true;
};

const referenceFailure = (root: string, reference: string): string | undefined => {
  const hashIndex = reference.indexOf("#");
  const path = hashIndex === -1 ? reference : reference.slice(0, hashIndex);
  const pointer = hashIndex === -1 ? "" : reference.slice(hashIndex + 1);
  if (!path.startsWith(FIXTURE_PREFIX)) return `${reference}: not under ${FIXTURE_PREFIX}`;
  if (!existsSync(join(root, path))) return `${reference}: fixture file is missing`;
  const parsed: unknown = JSON.parse(readFileSync(join(root, path), "utf8"));
  if (!resolvePointer(parsed, pointer)) return `${reference}: JSON pointer does not resolve`;
  return undefined;
};

/** Validate catalogs read from disk (mutations pass deep copies of the same shape). */
export const validateCatalogs = (root: string, catalogs: Record<string, Catalog>): string[] => {
  const failures: string[] = [];
  const trapNames = new Map<string, string>();
  for (const [provider, catalog] of Object.entries(catalogs)) {
    if (catalog.provider !== provider) {
      failures.push(`${provider}: provider field is ${catalog.provider}`);
    }
    if (!/^hand-authored-synthetic \d{4}-\d{2}-\d{2}$/.test(catalog.provenance)) {
      failures.push(`${provider}: provenance marker is missing or malformed`);
    }
    if (catalog.entries.length < (MINIMA[provider] ?? 0)) {
      failures.push(
        `${provider}: ${catalog.entries.length} entries is below the minimum ${MINIMA[provider] ?? 0}`,
      );
    }
    for (const [index, entry] of catalog.entries.entries()) {
      const label = typeof entry.trapName === "string" ? entry.trapName : `${provider}#${index}`;
      const keys = Object.keys(entry).sort();
      if (keys.join(",") !== [...REQUIRED_KEYS].sort().join(",")) {
        failures.push(`${label}: expected exactly the four DM-2 fields, found ${keys.join(",")}`);
      }
      for (const key of ["trapName", "providerBehavior", "expectedNormalizedOutcome"]) {
        const value = entry[key];
        if (typeof value !== "string" || value.trim().length === 0) {
          failures.push(`${label}: ${key} must be a non-empty string`);
        }
      }
      const references = referencesOf(entry);
      if (references.length === 0) failures.push(`${label}: no fixture reference`);
      for (const reference of references) {
        const failure = referenceFailure(root, reference);
        if (failure !== undefined) failures.push(`${label}: ${failure}`);
      }
      if (typeof entry.trapName === "string") {
        if (trapNames.has(entry.trapName)) {
          failures.push(
            `${entry.trapName}: duplicate trap name in ${trapNames.get(entry.trapName)}`,
          );
        }
        trapNames.set(entry.trapName, provider);
      }
    }
    const expected = EXPECTED_TRAPS[provider] ?? [];
    const present = catalog.entries.map((entry) => entry.trapName);
    for (const name of expected.filter((entry) => !present.includes(entry))) {
      failures.push(`${provider}: ticket-named trap ${name} is missing`);
    }
  }
  return failures;
};

describe("TC-TRAP-001 trap catalog schema and coverage", () => {
  test("every catalog satisfies the four-field schema, minima, and coverage", () => {
    expect(validateCatalogs(ROOT, loadCatalogs(ROOT))).toEqual([]);
  });

  test("catalogs are data-only and carry a provenance marker", () => {
    for (const [provider, catalog] of Object.entries(loadCatalogs(ROOT))) {
      expect(catalog.provenance, provider).toMatch(/^hand-authored-synthetic \d{4}-\d{2}-\d{2}$/);
      for (const entry of catalog.entries) {
        for (const value of Object.values(entry)) {
          expect(["string", "object"], `${provider}: ${String(entry.trapName)}`).toContain(
            Array.isArray(value) ? "object" : typeof value,
          );
        }
      }
    }
  });

  test("deleting an entry fails by provider/name", () => {
    const catalogs = loadCatalogs(ROOT);
    const github = catalogs.github;
    if (github === undefined) throw new Error("github catalog missing");
    github.entries = github.entries.filter((entry) => entry.trapName !== "GH-REVIEW-STATE");
    const failures = validateCatalogs(ROOT, catalogs);
    expect(failures.some((message) => message.startsWith("github:"))).toBe(true);
  });

  test("adding a fifth field fails by trap name", () => {
    const catalogs = loadCatalogs(ROOT);
    const entry = catalogs.github?.entries[0];
    if (entry === undefined) throw new Error("github catalog is missing");
    entry.extraField = "not allowed";
    const failures = validateCatalogs(ROOT, catalogs);
    expect(
      failures.some(
        (message) => message.includes("GH-REVIEW-STATE") && message.includes("four DM-2 fields"),
      ),
    ).toBe(true);
  });

  test("a broken fixture reference fails by trap name", () => {
    const catalogs = loadCatalogs(ROOT);
    const entry = catalogs.jira?.entries[0];
    if (entry === undefined) throw new Error("jira catalog is missing");
    entry.fixtureReference = "tests/fixtures/providers/jira/does-not-exist.json#/issue";
    const failures = validateCatalogs(ROOT, catalogs);
    expect(failures.some((message) => message.includes("fixture file is missing"))).toBe(true);
  });

  test("a broken JSON pointer fails by trap name", () => {
    const catalogs = loadCatalogs(ROOT);
    const entry = catalogs.jira?.entries[1];
    if (entry === undefined) throw new Error("jira catalog is missing");
    entry.fixtureReference = "tests/fixtures/providers/jira/custom-fields.json#/no-such-pointer";
    const failures = validateCatalogs(ROOT, catalogs);
    expect(failures.some((message) => message.includes("JSON pointer does not resolve"))).toBe(
      true,
    );
  });

  test("dropping Jira below four entries fails the minimum", () => {
    const catalogs = loadCatalogs(ROOT);
    const jira = catalogs.jira;
    if (jira === undefined) throw new Error("jira catalog missing");
    jira.entries = jira.entries.slice(0, 3);
    const failures = validateCatalogs(ROOT, catalogs);
    expect(
      failures.some((message) => message.includes("jira:") && message.includes("minimum")),
    ).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// TC-FLOOR-001 — the delivered catalog is frozen except ONE declared amendment.
// ---------------------------------------------------------------------------

const DELIVERED_GITHUB_TRAPS: readonly string[] = [
  "GH-REVIEW-STATE",
  "GH-CHECK-RUNS-PER-SHA",
  "GH-ISSUE-TO-WORKITEM",
  "GITHUB-LIST-EXCLUDES-PRS",
  "GITHUB-LIST-PAGE-LIMIT",
  "GITHUB-ISSUE-RELATIONS-ABSENT",
  "GITHUB-PR-LIST-REVIEW-DEFAULT",
  "GH-CLOSEOUT-MERGED-HEAD",
  "GH-CLOSEOUT-LABEL-PRESERVE",
  "GH-CLOSEOUT-THREAD-GRAPHQL",
  "GITHUB-PR-MERGEABLE-NULL",
  "GITHUB-PR-MERGEABLE-DIRTY",
  "GITHUB-PR-MERGEABLE-BLOCKED",
  "GITHUB-PR-HEAD-SHA-ABSENT",
  "GITHUB-PR-COMMIT-SURFACE-ABSENT",
  "GITHUB-PR-ZERO-COMMITS",
  "GITHUB-CHECKRUN-EMPTY",
  "GITHUB-CHECKRUN-ALL-SKIPPED",
  "GITHUB-CHECKRUN-PAGE-LIMIT",
  "GITHUB-ISSUE-COMMENTS-ABSENT",
  "GITHUB-PR-LIST-404",
  "GITHUB-PR-DETAIL-404",
  "GITHUB-CHECKRUN-404",
  "GITHUB-ISSUE-404",
  "GH-PAYLOAD-HTTP-STATUS",
  "GITHUB-LANDING-CRAFTED-METADATA",
  "GITHUB-LANDING-IDENTITY-ABSENT",
  "GITHUB-LANDING-GUARD-REFUSAL",
  "GITHUB-LANDING-ALREADY-MERGED-READBACK",
  "GITHUB-CLI-STATUS-RECOVERY",
  "GITHUB-CLI-CREDENTIAL-ABSENCE",
];

/** The three phase-3 entries that close the backlog behaviors. */
const BACKLOG_GITHUB_TRAPS: readonly string[] = [
  "GITHUB-COMMENT-CARRIER-FREE",
  "GITHUB-CONTENT-WRITE-NEVER-LANDS",
  "GITHUB-WORKFLOW-MAP-SEED-PRECEDENCE",
];

/** The phase-4 evidence entries. */
const EVIDENCE_GITHUB_TRAPS: readonly string[] = [
  "GITHUB-CHECK-RUN-TIMINGS",
  "GITHUB-LOG-EXCERPT-CAP",
];

/** The phase-5 discussion entry. */
const THREAD_GITHUB_TRAPS: readonly string[] = ["GITHUB-THREAD-DISCUSSION-CAPS"];

/** The GH-339 family stimuli appended for conformance-level family accounting. */
const GH339_FAMILY_GITHUB_TRAPS: readonly string[] = [
  "GH339-AUTH-SHAPE",
  "GH339-TRANSPORT-FAILURE",
  "GH339-RATE-LIMIT",
  "GH339-PAYLOAD-SHAPE",
  "GH339-WORKFLOW-STATE-MISMATCH",
  "GH339-PAGINATION-TRUNCATION",
];

/** The single declared `expectedNormalizedOutcome` amendment. */
const DECLARED_OUTCOME_AMENDMENT =
  "labelled `review`/`in-progress` issues resolve to `in-review`/`in-progress` by declared precedence, and an exact-case label equal to a declared `label-swap` token wins";

/**
 * SHA-256 over `[[trapName, expectedNormalizedOutcome], ...]` for the delivered
 * entries as they stood before this phase. Restoring the one declared amendment
 * must reproduce this digest, so a second silent amendment fails by name.
 */
const DELIVERED_OUTCOME_DIGEST = "165e4b12d3c61aae427a95bebc5f270e9d5c3a60f5d81d36a747cbb99ec9fcde";

describe("TC-FLOOR-001 delivered trap names frozen with one declared outcome amendment", () => {
  test("the catalog is the delivered list plus the declared phase entries", () => {
    const github = loadCatalogs(ROOT).github;
    if (github === undefined) throw new Error("github catalog is missing");
    expect(github.entries.map((entry) => entry.trapName)).toEqual([
      ...DELIVERED_GITHUB_TRAPS,
      ...BACKLOG_GITHUB_TRAPS,
      ...EVIDENCE_GITHUB_TRAPS,
      ...THREAD_GITHUB_TRAPS,
      ...GH339_FAMILY_GITHUB_TRAPS,
    ]);
  });

  test("exactly GH-ISSUE-TO-WORKITEM carries the declared amendment and every other outcome is unchanged", () => {
    const github = loadCatalogs(ROOT).github;
    if (github === undefined) throw new Error("github catalog is missing");
    const delivered = github.entries.filter((entry) =>
      DELIVERED_GITHUB_TRAPS.includes(String(entry.trapName)),
    );
    expect(delivered).toHaveLength(DELIVERED_GITHUB_TRAPS.length);

    const amended = delivered.filter((entry) =>
      String(entry.expectedNormalizedOutcome).endsWith(DECLARED_OUTCOME_AMENDMENT),
    );
    expect(amended.map((entry) => entry.trapName)).toEqual(["GH-ISSUE-TO-WORKITEM"]);

    const restored = delivered.map((entry) =>
      entry.trapName === "GH-ISSUE-TO-WORKITEM"
        ? [
            entry.trapName,
            String(entry.expectedNormalizedOutcome)
              .slice(0, -DECLARED_OUTCOME_AMENDMENT.length)
              .trimEnd(),
          ]
        : [entry.trapName, entry.expectedNormalizedOutcome],
    );
    expect(createHash("sha256").update(JSON.stringify(restored)).digest("hex")).toBe(
      DELIVERED_OUTCOME_DIGEST,
    );
  });

  test("a second silent outcome amendment fails the digest", () => {
    const github = loadCatalogs(ROOT).github;
    if (github === undefined) throw new Error("github catalog is missing");
    const delivered = github.entries
      .filter((entry) => DELIVERED_GITHUB_TRAPS.includes(String(entry.trapName)))
      .map((entry) =>
        entry.trapName === "GH-REVIEW-STATE"
          ? {
              ...entry,
              expectedNormalizedOutcome: `${String(entry.expectedNormalizedOutcome)} (silently amended)`,
            }
          : entry,
      );
    const restored = delivered.map((entry) =>
      entry.trapName === "GH-ISSUE-TO-WORKITEM"
        ? [
            entry.trapName,
            String(entry.expectedNormalizedOutcome)
              .slice(0, -DECLARED_OUTCOME_AMENDMENT.length)
              .trimEnd(),
          ]
        : [entry.trapName, entry.expectedNormalizedOutcome],
    );
    expect(createHash("sha256").update(JSON.stringify(restored)).digest("hex")).not.toBe(
      DELIVERED_OUTCOME_DIGEST,
    );
  });
});

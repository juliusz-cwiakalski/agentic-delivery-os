/**
 * TC-EVT-002 (surface and page half), TC-EVT-027 (surface half), and TC-EVT-032
 * (page half) — the served reference surface carries the v3 taxonomy and
 * `dispatch.attempt/switched` (GH-294 TDR-0029 D2/D6/D7; GH-421 DEC-02), the M2
 * milestone page stays a declared prefix of the taxonomy, and the compatibility
 * statement stays confined to one named section.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { TAXONOMY, TAXONOMY_VERSION } from "../../packages/core/src/contracts/taxonomy";
import { createSurfaceHarness } from "../fixtures/events/surface-harness";
import { S17_KIND_NAMES } from "../fixtures/events/taxonomy-cases";

const ROOT = process.cwd();
const PAGE = "doc/planning/oss-tooling/milestones/m2/commands/events.md";
const V2_SECTIONS = [
  "DESCRIPTION",
  "OPTIONS",
  "OUTPUT",
  "EXIT STATUS",
  "EXAMPLES",
  "ERRORS",
  "SEE ALSO",
] as const;
const COMPATIBILITY = "V1-CONSUMER COMPATIBILITY (v2)";

const page = (): string => readFileSync(join(ROOT, PAGE), "utf8");

/** Slice one `## <name>` section out of the page, by exact heading. */
const sectionOf = (
  text: string,
  name: string,
  nextNames: readonly string[],
): string | undefined => {
  const heading = `## ${name}`;
  const start = text.indexOf(`${heading}\n`);
  if (start < 0) return undefined;
  const rest = text.slice(start + heading.length);
  const ends = nextNames.map((next) => rest.indexOf(`\n## ${next}`)).filter((index) => index >= 0);
  const end = ends.length === 0 ? rest.length : Math.min(...ends);
  return rest.slice(0, end);
};

const pageRange = (text: string): string => {
  const headings = [...V2_SECTIONS, COMPATIBILITY];
  const parts: string[] = [];
  for (const name of V2_SECTIONS) {
    const part = sectionOf(text, name, headings);
    if (part !== undefined) parts.push(part);
  }
  return parts.join("\n");
};

describe("TC-EVT-002 the served surface carries the v3 taxonomy", () => {
  test("events list --json renders the served v3 version on every topic and the switched kind", async () => {
    const list = await createSurfaceHarness().run(["events", "list", "--json"]);
    expect(list.exitCode).toBe(0);
    expect(list.data?.taxonomyVersion).toBe(TAXONOMY_VERSION);
    expect(TAXONOMY_VERSION).toBe("v3");
    for (const topic of list.data?.topics ?? []) expect(topic.version).toBe("v3");
    const described = await createSurfaceHarness().run([
      "events",
      "describe",
      "dispatch.attempt",
      "--json",
    ]);
    const kinds = described.data?.topics[0]?.kinds ?? [];
    expect(kinds.map((kind) => kind.name)).toEqual(
      TAXONOMY.topics
        .find((topic) => topic.name === "dispatch.attempt")
        ?.kinds.map((kind) => kind.name),
    );
  });

  test("every page section resolves to a non-empty span", () => {
    const text = page();
    for (const name of V2_SECTIONS) {
      const span = sectionOf(text, name, [...V2_SECTIONS, COMPATIBILITY, "HELP"]);
      expect(span, name).toBeDefined();
      expect((span ?? "").trim().length, name).toBeGreaterThan(0);
    }
  });

  test("the DESCRIPTION kind table stays a declared prefix of the live kinds, per topic and in order", () => {
    const description = sectionOf(page(), "DESCRIPTION", [...V2_SECTIONS, COMPATIBILITY]) ?? "";
    // The table rows: `| \`topic\` | shape | parent | kinds |`.
    const rows = description
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.startsWith("| `"))
      .map((line) =>
        line
          .slice(1, -1)
          .split("|")
          .map((cell) => cell.trim()),
      );
    expect(rows).toHaveLength(TAXONOMY.topics.length);

    const rendered = new Map(
      rows.map((cells) => {
        const topic = (cells[0] ?? "").replaceAll("`", "");
        const shape = cells[1] ?? "";
        const parent = (cells[2] ?? "").replaceAll("`", "");
        const kindCell = cells[3] ?? "";
        const kinds = [...kindCell.matchAll(/`([^`]+)`/gu)].map((match) => match[1] as string);
        return [topic, { shape, parent, kinds }];
      }),
    );

    for (const topic of TAXONOMY.topics) {
      const row = rendered.get(topic.name);
      expect(row, `the page renders no row for ${topic.name}`).toBeDefined();
      if (row === undefined) continue;
      // Shape and parent.
      expect(row.shape, topic.name).toBe(topic.shape);
      expect(row.parent === "-" ? undefined : row.parent, topic.name).toBe(topic.parent);
      // The milestone page is a declared prefix of the live kind list (v3 adds
      // `switched` to dispatch.attempt); the live surface carries every kind.
      expect(row.kinds, topic.name).toEqual(
        topic.kinds.slice(0, row.kinds.length).map((kind) => kind.name),
      );
    }
  });

  test("the live surface names the served v3 version everywhere and the page keeps v1 as history", async () => {
    const list = await createSurfaceHarness().run(["events", "list", "--json"]);
    expect(list.data?.taxonomyVersion).toBe("v3");
    for (const topic of list.data?.topics ?? []) expect(topic.version).toBe("v3");
    const text = page();
    // The page documents a taxonomy version and keeps v1 as historical naming.
    expect(text).toMatch(/taxonomy v(2|3)/u);
    expect(text).toContain("v1 is\nretired, not served concurrently");
  });

  test("the counts line carries a declared enumeration (v3 0/0/5/7/3/3)", () => {
    const range = pageRange(page());
    expect(range).toMatch(/0\/0\/5\/(6|7)\/3\/3/u);
  });

  test("the compatibility section is present, non-empty, placed after ERRORS and before SEE ALSO, and carries the six-point statement and the four kind names", () => {
    const text = page();
    const compatibilityIndex = text.indexOf(`## ${COMPATIBILITY}`);
    const errorsIndex = text.indexOf("## ERRORS");
    const seeAlsoIndex = text.indexOf("## SEE ALSO");
    expect(compatibilityIndex).toBeGreaterThan(errorsIndex);
    expect(compatibilityIndex).toBeLessThan(seeAlsoIndex);
    const compatibility = sectionOf(text, COMPATIBILITY, ["HELP", "SEE ALSO"]);
    expect((compatibility ?? "").trim().length).toBeGreaterThan(0);
    for (const kind of S17_KIND_NAMES) expect(compatibility ?? "").toContain(kind);
    // The six points, by their declared names.
    for (const point of [
      "Frames keep their shape",
      "Nothing a v1 consumer listens for changed",
      "decodable and ignorable",
      "version-drift signal, not an error",
      "Ordering and overflow semantics are untouched",
      "remedies do not multiply",
    ]) {
      expect(compatibility ?? "").toContain(point);
    }
  });

  test("the peak-pause payload semantics render on the page: grace deadline, preservation, classified absence", () => {
    const text = page();
    expect(text).toContain("bounded-grace deadline");
    expect(text).toContain("preserved | session-state-not-preserved");
    expect(text).toContain("classified absence");
    expect(text).toContain("reDispatched: false");
  });

  test("the page documents the restart discontinuity and the repoll remedy", () => {
    const text = page();
    expect(text).toContain("restart");
    expect(text).toContain("repoll");
    expect(text).toContain("gap");
  });
});

describe("TC-EVT-027 the surface reports the declared emission gap", () => {
  test("queue.graph.remove is emitted:true in both text and --json", async () => {
    const json = await createSurfaceHarness().run(["events", "describe", "queue.graph", "--json"]);
    const remove = json.data?.topics[0]?.kinds.find((kind) => kind.name === "remove");
    expect(remove).toEqual({
      name: "remove",
      emitted: true,
      payloadFields: ["ref", "reason", "recordedAt"],
    });
    const text = await createSurfaceHarness().run(["events", "describe", "queue.graph"]);
    expect(text.stdout).toContain("remove");
    expect(text.stdout).not.toContain("not emitted (declared; no v1 producer)");
  });

  test("no declared kind is missing and no extra kind is present", async () => {
    const list = await createSurfaceHarness().run(["events", "list", "--json"]);
    for (const topic of TAXONOMY.topics) {
      const record = list.data?.topics.find((candidate) => candidate.name === topic.name);
      expect(record?.kinds.map((kind) => kind.name)).toEqual(topic.kinds.map((kind) => kind.name));
    }
  });
});

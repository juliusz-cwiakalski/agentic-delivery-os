/**
 * GH-408 TC-CLONES-001..003 — the live `clones list` contract and its byte-compatible
 * `repos list` alias.
 *
 * `clones list` serves the live `clones.v1` payload (`data.clones[]` with
 * `cloneKey`, the delivered row fields, and `hostIndexRevision`); `repos list`
 * stays a permanent alias returning the delivered `repos.v1` payload with
 * its delivered legacy key byte-identically. Both surfaces render from one read under two
 * naming modes.
 */
import { describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { hostIndexDocumentPath } from "../../packages/adapters/src/file/host-index-store";
import { projectStateRoot } from "../../packages/core/src/app/state-scope";
import type { HostIndexEntry } from "../../packages/core/src/contracts/projects";
import {
  CLONES_ENTRY_FIELDS,
  CLONES_LIST_DATA_FIELDS,
  CLONES_LIST_SCHEMA,
  REPOS_ENTRY_FIELDS,
} from "../../packages/core/src/contracts/projects";
import { hostIndexDocumentTextOf } from "../fixtures/projects/host-index";
import {
  createProductionProjectsHarness,
  type ProductionProjectsHarness,
  type ProductionRun,
} from "../fixtures/projects/production";
import { createHostFixture, type HostFixture } from "../fixtures/projects/state-scope";
import { createRepository, removeDirectory } from "../fixtures/projects/temp-repos";

type Envelope = {
  readonly data?: Record<string, unknown>;
  readonly error?: { readonly code?: string; readonly summary?: string };
};

const envelopeOf = (run: ProductionRun): Envelope => (run.envelope ?? {}) as Envelope;

const dataOf = (run: ProductionRun): Record<string, unknown> => {
  const data = envelopeOf(run).data;
  if (data === undefined) throw new Error(`no data envelope: ${run.stdout}${run.stderr}`);
  return data;
};

const rowsOf = (
  run: ProductionRun,
  key: "clones" | "repos",
): readonly Record<string, unknown>[] => {
  const rows = dataOf(run)[key];
  if (!Array.isArray(rows)) throw new Error(`data.${key} is not an array`);
  return rows as readonly Record<string, unknown>[];
};

const harnessFor = (host: HostFixture, label: string, checkout: string) =>
  createProductionProjectsHarness({
    label,
    host,
    workingDirectory: checkout,
    originUrl: `https://github.com/owner/${label}.git`,
  });

const writeIndex = (hostRoot: string, entries: readonly HostIndexEntry[], revision = 7): void => {
  mkdirSync(hostRoot, { recursive: true });
  writeFileSync(hostIndexDocumentPath(hostRoot), hostIndexDocumentTextOf(entries, revision));
};

const fixedEntry = (
  hostRoot: string,
  key: string,
  identifier: string,
  root: string,
): HostIndexEntry => ({
  cloneKey: key,
  projectIdentifier: identifier,
  root,
  stateLocation: projectStateRoot(hostRoot, key),
  lastWrittenAt: "2026-11-14T10:00:00.000Z",
});

type Fixed = {
  readonly host: HostFixture;
  readonly harness: ProductionProjectsHarness;
  readonly alpha: string;
  readonly beta: string;
  readonly dispose: () => void;
};

const createFixed = (label: string): Fixed => {
  const host = createHostFixture(label);
  const base = `${host.hostRoot}-repos`;
  const alpha = createRepository(base, "alpha");
  const beta = createRepository(base, "beta");
  const controller = createRepository(base, "controller");
  writeIndex(host.hostRoot, [
    fixedEntry(host.hostRoot, "alpha-repo-1a2b3c4d", "a".repeat(32), alpha),
    fixedEntry(host.hostRoot, "beta-repo-5e6f7a8b", "b".repeat(32), beta),
  ]);
  const harness = harnessFor(host, `${label}-controller`, controller);
  return {
    host,
    harness,
    alpha,
    beta,
    dispose: () => {
      harness.dispose();
      removeDirectory(base);
      host.dispose();
    },
  };
};

describe("TC-CLONES-001 clones list serves clones.v1 with the live field names", () => {
  test("the payload, its field order, and the sorted rows are the live contract", async () => {
    const fixture = createFixed("clones-contract");
    try {
      const run = await fixture.harness.run(["clones", "list", "--json"]);
      expect(run.exitCode, run.stderr).toBe(0);
      const data = dataOf(run);
      expect(Object.keys(data).sort()).toEqual([...CLONES_LIST_DATA_FIELDS].sort());
      expect(data.projects).toBeUndefined();
      expect(data.repos).toBeUndefined();
      const rows = rowsOf(run, "clones");
      expect(rows.length).toBeGreaterThanOrEqual(2);
      for (const row of rows) {
        expect(Object.keys(row).sort()).toEqual([...CLONES_ENTRY_FIELDS].sort());
        expect(row[REPOS_ENTRY_FIELDS[0]]).toBeUndefined();
        expect(typeof row.cloneKey).toBe("string");
      }
      const keys = rows.map((row) => String(row.cloneKey));
      expect(keys).toContain("alpha-repo-1a2b3c4d");
      expect(keys).toContain("beta-repo-5e6f7a8b");
      expect(keys).toEqual([...keys].sort());
      expect(typeof data.hostIndexRevision).toBe("number");
    } finally {
      fixture.dispose();
    }
  }, 30_000);

  test("the human table keeps the CLONE header over the live rows", async () => {
    const fixture = createFixed("clones-text");
    try {
      const run = await fixture.harness.run(["clones", "list"]);
      expect(run.exitCode, run.stderr).toBe(0);
      const lines = run.stdout.trimEnd().split("\n");
      expect(lines[0]).toBe("CLONE  ROOT  STATE  DAEMON  HANDOVER");
      expect(lines.length).toBeGreaterThanOrEqual(3);
    } finally {
      fixture.dispose();
    }
  }, 30_000);
});

describe("TC-CLONES-002 repos list stays the byte-compatible alias", () => {
  test("repos.v1 keeps data.repos[] and its delivered key over the same model", async () => {
    const fixture = createFixed("clones-alias");
    try {
      const cloneRun = await fixture.harness.run(["clones", "list", "--json"]);
      const aliasRun = await fixture.harness.run(["repos", "list", "--json"]);
      expect(aliasRun.exitCode, aliasRun.stderr).toBe(0);
      const aliasRows = rowsOf(aliasRun, "repos");
      const cloneRows = rowsOf(cloneRun, "clones");
      expect(aliasRows).toHaveLength(cloneRows.length);
      for (const row of aliasRows) {
        expect(Object.keys(row).sort()).toEqual([...REPOS_ENTRY_FIELDS].sort());
        expect(row.cloneKey).toBeUndefined();
      }
      expect(aliasRows.map((row) => row[REPOS_ENTRY_FIELDS[0]])).toEqual(
        cloneRows.map((row) => row.cloneKey),
      );
      expect(JSON.stringify(dataOf(aliasRun))).not.toContain("cloneKey");
    } finally {
      fixture.dispose();
    }
  }, 30_000);
});

describe("TC-CLONES-003 the two surfaces agree on every row fact", () => {
  test("root, state location, handover state and the gate facts are identical", async () => {
    const fixture = createFixed("clones-agree");
    try {
      const cloneRows = rowsOf(await fixture.harness.run(["clones", "list", "--json"]), "clones");
      const aliasRows = rowsOf(await fixture.harness.run(["repos", "list", "--json"]), "repos");
      for (let index = 0; index < cloneRows.length; index += 1) {
        const clone = cloneRows[index];
        const alias = aliasRows[index];
        expect(clone?.root).toBe(alias?.root);
        expect(clone?.stateLocation).toBe(alias?.stateLocation);
        expect(clone?.daemonReachable).toEqual(alias?.daemonReachable);
        expect(clone?.handoverState).toBe(alias?.handoverState);
        expect(clone?.reversible).toBe(alias?.reversible);
        expect(clone?.handoverGate).toEqual(alias?.handoverGate);
      }
      expect(CLONES_LIST_SCHEMA).toBe("clones.v1");
    } finally {
      fixture.dispose();
    }
  }, 30_000);
});

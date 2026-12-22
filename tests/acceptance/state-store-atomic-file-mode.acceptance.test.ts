/**
 * GH-533 acceptance — AC-07 (PROOF-07, TC-06): command-level security and data
 * acceptance for atomic 0600 store-file creation.
 *
 * Security half: every store-managed file (header, ledger, sqlite index
 * temporary and final, an absent index created through `indexAppend`, an
 * artifact and a derived document) is observed through the production
 * `createNodeStateEdge(options)` creation observer at exact mode 0600 under a
 * permissive umask 0o000, before any post-create `ensureMode`, with no 0644 or
 * 0666 observation; and 12 concurrent writers on a fresh store land every append
 * exactly once with no `state.permission.denied`.
 *
 * Data half (permission verification is not weakened): a genuinely widened
 * header, ledger, index or state directory refuses `state.permission.denied`
 * with consequence `not_landed` naming that path on fresh-store open, writes
 * nothing and succeeds after repair; a widened artifact refuses
 * `state.permission.denied` with consequence `not_landed` naming the artifact
 * path on both `readStoreArtifact` and `ensureStoreArtifact` (while openFailure
 * keeps not checking artifacts) and succeeds after repair.
 *
 * The contract's optional non-port creation observer is passed to
 * `createNodeStateEdge({ onFileCreated })`; it is invoked with the created path
 * immediately after each OS create step and before `ensureMode`. On the base the
 * factory ignores the option, no observation arrives, and the creation case is
 * deterministically red. The file is authored before any coder phase (PH-01).
 */
import { afterEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { chmodSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import {
  STATE_SCHEMA_VERSION,
  type StateStoreIdentity,
} from "../../packages/core/src/contracts/index";
import {
  createNodeStateEdge,
  createSingleStateStore,
  createStateStore,
  type StateRuntimeEdge,
} from "../../packages/core/src/state/index";
import {
  independentChecksum,
  ledgerPath,
  makeIdentity,
  makeTempRoot,
  removeRoot,
} from "../fixtures/state/harness";

setDefaultTimeout(120_000);

const POSIX = process.platform !== "win32";
const originalUmask = process.umask();
afterEach(() => process.umask(originalUmask));

const mode = (path: string): number => statSync(path).mode & 0o777;

type CreationObservation = { readonly path: string; readonly mode: number };

/**
 * Build the production runtime edge with the contract's optional non-port
 * creation observer. The observer records the file's mode at the moment the
 * edge reports the OS create step, before its post-create `ensureMode`.
 */
const createObservingEdge = (observations: CreationObservation[]): StateRuntimeEdge =>
  createNodeStateEdge({
    onFileCreated: (path: string) => {
      observations.push({ path, mode: mode(path) });
    },
  });

const headerPathOf = (root: string, workspaceId = "workspace-a"): string =>
  join(root, `header.${encodeURIComponent(workspaceId)}.json`);

const indexPathOf = (root: string, workspaceId = "workspace-a"): string =>
  join(root, `index.${encodeURIComponent(workspaceId)}.sqlite`);

const documentPathOf = (root: string, name: string, workspaceId = "workspace-a"): string =>
  join(root, `documents.${encodeURIComponent(workspaceId)}`, name);

const seedSqliteStore = (identity: StateStoreIdentity): void => {
  const store = createSingleStateStore(identity, { driver: "sqlite", edge: createNodeStateEdge() });
  const acquired = store.acquireFence("acceptance-seed");
  expect(acquired.ok).toBe(true);
  if (!acquired.ok) throw new Error(`seed acquire failed: ${acquired.error.code}`);
  const appended = store.append(acquired.value.handle, {
    kind: "park",
    recordKey: "k",
    payload: 1,
  });
  expect(appended.ok).toBe(true);
  store.releaseFence(acquired.value.handle);
};

describe("AC-07 security — atomic 0600 creation observations through the production creation hook", () => {
  test("every store file creation observation under umask 0o000 is 0600", () => {
    if (!POSIX) return;
    process.umask(0o000);
    const root = makeTempRoot("gh533-accept-creation");
    try {
      const identity = makeIdentity(root);
      const observations: CreationObservation[] = [];
      const edge = createObservingEdge(observations);
      const store = createStateStore(identity, { driver: "sqlite", edge });

      const acquired = store.acquireFence("acceptance-writer");
      expect(acquired.ok).toBe(true);
      if (!acquired.ok) throw new Error(`acquire failed: ${acquired.error.code}`);

      expect(
        store.append(acquired.value.handle, { kind: "park", recordKey: "k", payload: 1 }).ok,
      ).toBe(true);
      expect(
        store.replaceDocument(acquired.value.handle, { name: "doc", content: { v: 1 } }).ok,
      ).toBe(true);

      const artifactName = "audit-key.workspace-a.json";
      const artifact = store.ensureStoreArtifact({
        name: artifactName,
        randomBytes: 8,
        create: (randomHex) => JSON.stringify({ key: randomHex }),
        guardKinds: [],
      });
      expect(artifact.ok).toBe(true);
      const artifactPath = artifact.ok ? artifact.value.path : join(root, artifactName);
      store.releaseFence(acquired.value.handle);

      const headerPath = headerPathOf(root);
      const ledger = ledgerPath(identity);
      const indexPath = indexPathOf(root);
      const documentPath = documentPathOf(root, "doc");

      // On the base the factory ignores the option: zero observations arrive.
      expect(observations.length).toBeGreaterThan(0);
      for (const observation of observations) {
        expect({ path: observation.path, mode: observation.mode }).toEqual({
          path: observation.path,
          mode: 0o600,
        });
      }

      const observedPaths = new Set(observations.map((observation) => observation.path));
      expect(observedPaths.has(headerPath)).toBe(true);
      expect(observedPaths.has(ledger)).toBe(true);
      expect(observedPaths.has(`${indexPath}.tmp`)).toBe(true);
      expect(observedPaths.has(indexPath)).toBe(true);
      expect(observedPaths.has(artifactPath)).toBe(true);
      expect(observedPaths.has(documentPath) || observedPaths.has(`${documentPath}.tmp`)).toBe(
        true,
      );

      // Final modes after every operation are exact too.
      for (const path of [headerPath, ledger, indexPath, artifactPath, documentPath]) {
        expect(mode(path)).toBe(0o600);
      }
      expect(mode(root)).toBe(0o700);
    } finally {
      process.umask(originalUmask);
      removeRoot(root);
    }
  }, 30_000);

  test("an absent sqlite index created through indexAppend is observed at 0600 under umask 0o000", () => {
    if (!POSIX) return;
    process.umask(0o000);
    const root = makeTempRoot("gh533-accept-index-append");
    try {
      const observations: CreationObservation[] = [];
      const edge = createObservingEdge(observations);
      if (!edge.indexAvailable()) return;
      const indexPath = indexPathOf(root);
      edge.indexAppend(
        indexPath,
        {
          sequence: 1,
          key: "k",
          kind: "park",
          checksum: independentChecksum(1),
          payload: "1",
        },
        { ledgerBytes: 0, schemaVersion: STATE_SCHEMA_VERSION, recordCount: 1 },
      );
      const observedPaths = new Set(observations.map((observation) => observation.path));
      expect(observations.length).toBeGreaterThan(0);
      for (const observation of observations) {
        expect({ path: observation.path, mode: observation.mode }).toEqual({
          path: observation.path,
          mode: 0o600,
        });
      }
      expect(observedPaths.has(indexPath)).toBe(true);
      expect(mode(indexPath)).toBe(0o600);
    } finally {
      process.umask(originalUmask);
      removeRoot(root);
    }
  }, 30_000);
});

describe("AC-07 security — concurrent writers land with no state.permission.denied", () => {
  test("12 concurrent child writers append exactly once each with no permission refusal", async () => {
    const WORKERS = 12;
    const root = makeTempRoot("gh533-accept-concurrent");
    try {
      const storeDirectory = join(root, "store");
      mkdirSync(storeDirectory, { recursive: true, mode: 0o700 });
      const identity = makeIdentity(storeDirectory, {
        workspaceId: "acceptance",
        fenceNamespace: "fence-acceptance",
      });
      const stateModulePath = join(process.cwd(), "packages/core/src/state/index.ts");
      const workerSource = [
        `import { createStateStore, createNodeStateEdge } from ${JSON.stringify(stateModulePath)};`,
        "const [directory, id, startAt, namespace, workspaceId] = process.argv.slice(2);",
        "const delay = Number(startAt) - Date.now();",
        "if (delay > 0) Bun.sleepSync(delay);",
        "const store = createStateStore(",
        "  {",
        '    level: "local",',
        "    workspaceId: workspaceId,",
        "    fenceNamespace: namespace,",
        `    schemaVersion: ${JSON.stringify(STATE_SCHEMA_VERSION)},`,
        "    stateDirectory: directory,",
        "  },",
        '  { driver: "jsonl", edge: createNodeStateEdge() },',
        ");",
        'const acquired = store.acquireFence("writer-" + id);',
        "if (!acquired.ok) {",
        "  console.log(JSON.stringify({ ok: false, code: acquired.error.code }));",
        "  process.exit(0);",
        "}",
        "const appended = store.append(acquired.value.handle, {",
        '  kind: "park",',
        '  recordKey: "writer-" + id,',
        "  payload: { writer: Number(id) },",
        "});",
        "store.releaseFence(acquired.value.handle);",
        "console.log(JSON.stringify({",
        "  ok: appended.ok,",
        "  code: appended.ok ? null : appended.error.code,",
        "  sequence: appended.ok ? appended.value.sequence : null,",
        "}));",
      ].join("\n");
      const workerPath = join(root, "writer-probe.ts");
      writeFileSync(workerPath, workerSource);

      const startAt = Date.now() + 2500;
      const children = Array.from({ length: WORKERS }, (_, index) =>
        Bun.spawn(
          [
            process.execPath,
            workerPath,
            storeDirectory,
            String(index),
            String(startAt),
            identity.fenceNamespace,
            identity.workspaceId,
          ],
          { cwd: root, stdout: "pipe", stderr: "pipe" },
        ),
      );
      const outputs = await Promise.all(
        children.map(async (child) => ({
          exitCode: await child.exited,
          stdout: await new Response(child.stdout).text(),
          stderr: await new Response(child.stderr).text(),
        })),
      );

      const outcomes = outputs.map((output, index) => {
        const lines = output.stdout
          .split("\n")
          .map((line) => line.trim())
          .filter((line) => line !== "");
        const last = lines[lines.length - 1] ?? "";
        const parsed = JSON.parse(last || "{}") as {
          ok?: boolean;
          code?: string | null;
        };
        return { index, exitCode: output.exitCode, ...parsed };
      });
      for (const outcome of outcomes) {
        expect(outcome).toMatchObject({
          index: outcome.index,
          exitCode: 0,
          ok: true,
          code: null,
        });
        expect(outcome.code).not.toBe("state.permission.denied");
      }

      const lines = readFileSync(ledgerPath(identity), "utf8")
        .split("\n")
        .filter((line) => line !== "");
      expect(lines).toHaveLength(WORKERS);
      const records = lines.map(
        (line) =>
          JSON.parse(line) as {
            key: string;
            sequence: number;
            checksum: string;
            payload: unknown;
          },
      );
      expect(records.map((record) => record.sequence)).toEqual(
        Array.from({ length: WORKERS }, (_, index) => index + 1),
      );
      expect(new Set(records.map((record) => record.key)).size).toBe(WORKERS);
      for (const record of records) {
        expect(record.checksum).toBe(independentChecksum(record.payload));
      }
    } finally {
      removeRoot(root);
    }
  }, 60_000);
});

describe("AC-07 security and data — a widened store path still fails closed on fresh-store open", () => {
  const cases = [
    {
      label: "header",
      widened: 0o644,
      restored: 0o600,
      pathOf: (root: string): string => headerPathOf(root),
    },
    {
      label: "ledger",
      widened: 0o644,
      restored: 0o600,
      pathOf: (root: string): string =>
        join(root, `ledger.${encodeURIComponent("workspace-a")}.jsonl`),
    },
    {
      label: "index",
      widened: 0o644,
      restored: 0o600,
      pathOf: (root: string): string => indexPathOf(root),
    },
    {
      label: "directory",
      widened: 0o755,
      restored: 0o700,
      pathOf: (root: string): string => root,
    },
  ];

  for (const item of cases) {
    test(`a widened ${item.label} refuses state.permission.denied, writes nothing, and succeeds after repair`, () => {
      if (!POSIX) return;
      const root = makeTempRoot(`gh533-accept-widened-${item.label}`);
      try {
        const identity = makeIdentity(root);
        seedSqliteStore(identity);
        const target = item.pathOf(root);
        const ledgerBefore = readFileSync(ledgerPath(identity));
        chmodSync(target, item.widened);

        const violated = createSingleStateStore(identity, {
          driver: "sqlite",
          edge: createNodeStateEdge(),
        });
        const read = violated.read({ requiredKeys: [] });
        expect(read.ok).toBe(false);
        if (!read.ok) {
          expect(read.error.code).toBe("state.permission.denied");
          expect(read.error.consequence).toBe("not_landed");
          expect(read.error.location.path).toBe(target);
        }
        const attempted = violated.acquireFence("acceptance-writer");
        expect(attempted.ok).toBe(false);
        if (!attempted.ok) {
          expect(attempted.error.code).toBe("state.permission.denied");
          expect(attempted.error.consequence).toBe("not_landed");
        }
        expect(readFileSync(ledgerPath(identity)).equals(ledgerBefore)).toBe(true);

        chmodSync(target, item.restored);
        const restored = createSingleStateStore(identity, {
          driver: "sqlite",
          edge: createNodeStateEdge(),
        });
        expect(restored.read({ requiredKeys: ["k"] }).ok).toBe(true);
        const acquired = restored.acquireFence("acceptance-writer");
        expect(acquired.ok).toBe(true);
        if (!acquired.ok) throw new Error(`restored acquire failed: ${acquired.error.code}`);
        expect(
          restored.append(acquired.value.handle, { kind: "park", recordKey: "k2", payload: 2 }).ok,
        ).toBe(true);
        restored.releaseFence(acquired.value.handle);
      } finally {
        removeRoot(root);
      }
    }, 30_000);
  }
});

describe("AC-07 data — a widened artifact refuses on readStoreArtifact and ensureStoreArtifact", () => {
  test("a widened artifact refuses state.permission.denied on read and get-or-create, and succeeds after repair", () => {
    if (!POSIX) return;
    const root = makeTempRoot("gh533-accept-artifact");
    try {
      const identity = makeIdentity(root);
      seedSqliteStore(identity);
      const seeded = createSingleStateStore(identity, {
        driver: "sqlite",
        edge: createNodeStateEdge(),
      });
      const artifactName = "audit-key.workspace-a.json";
      const request = {
        name: artifactName,
        randomBytes: 8,
        create: (randomHex: string): string => JSON.stringify({ key: randomHex }),
        guardKinds: [] as string[],
      };
      const created = seeded.ensureStoreArtifact(request);
      expect(created.ok).toBe(true);
      if (!created.ok) throw new Error(`artifact seed failed: ${created.error.code}`);
      const artifactPath = created.value.path;
      expect(created.value.created).toBe(true);
      expect(mode(artifactPath)).toBe(0o600);

      chmodSync(artifactPath, 0o644);
      const violated = createSingleStateStore(identity, {
        driver: "sqlite",
        edge: createNodeStateEdge(),
      });
      // openFailure's checked-path set is unchanged and does not add artifacts.
      expect(violated.read({ requiredKeys: [] }).ok).toBe(true);

      const readBack = violated.readStoreArtifact({ name: artifactName });
      expect(readBack.ok).toBe(false);
      if (!readBack.ok) {
        expect(readBack.error.code).toBe("state.permission.denied");
        expect(readBack.error.consequence).toBe("not_landed");
        expect(readBack.error.location.path).toBe(artifactPath);
      }

      const ensured = violated.ensureStoreArtifact(request);
      expect(ensured.ok).toBe(false);
      if (!ensured.ok) {
        expect(ensured.error.code).toBe("state.permission.denied");
        expect(ensured.error.consequence).toBe("not_landed");
        expect(ensured.error.location.path).toBe(artifactPath);
      }

      chmodSync(artifactPath, 0o600);
      const repaired = createSingleStateStore(identity, {
        driver: "sqlite",
        edge: createNodeStateEdge(),
      });
      const repairedRead = repaired.readStoreArtifact({ name: artifactName });
      expect(repairedRead.ok).toBe(true);
      if (repairedRead.ok) {
        expect(repairedRead.value.path).toBe(artifactPath);
        expect(repairedRead.value.content).toBe(created.value.content);
      }
      const repairedEnsure = repaired.ensureStoreArtifact(request);
      expect(repairedEnsure.ok).toBe(true);
      if (repairedEnsure.ok) {
        expect(repairedEnsure.value.created).toBe(false);
        expect(repairedEnsure.value.content).toBe(created.value.content);
      }
    } finally {
      removeRoot(root);
    }
  }, 30_000);
});

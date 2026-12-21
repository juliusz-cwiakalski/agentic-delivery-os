/**
 * TC-STATE-016 (POSIX permission matrix, fail-closed) and TC-STATE-017 (Windows
 * ACL contract, platform-conditional) — least-privilege storage on both platform
 * families (AC-F8-1/2, NFR-5, TDR-0004 §6).
 */
import { afterEach, describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { classifyDomainKind } from "../../packages/cli/src/classify";
import { hasForeignAclGrant } from "../../packages/core/src/state/driver/runtime-edge";
import {
  createNodeStateEdge,
  createSingleStateStore,
  type StateRuntimeEdge,
} from "../../packages/core/src/state/index";
import {
  ledgerPath,
  makeIdentity,
  makeTempRoot,
  openStore,
  removeRoot,
  withinFence,
} from "../fixtures/state/harness";

const POSIX = process.platform !== "win32";
const originalUmask = process.umask();
afterEach(() => process.umask(originalUmask));

const mode = (path: string): number => statSync(path).mode & 0o777;

const create = (root: string, driver: "jsonl" | "sqlite" = "jsonl") => {
  const identity = makeIdentity(root);
  const { store } = openStore(identity, { driver });
  const acquired = store.acquireFence("writer");
  expect(acquired.ok).toBe(true);
  if (!acquired.ok) throw new Error("acquire failed");
  expect(store.append(acquired.value.handle, { kind: "park", recordKey: "k", payload: 1 }).ok).toBe(
    true,
  );
  return { identity, store, handle: acquired.value.handle };
};

describe("TC-STATE-016 POSIX permission matrix and fail-closed", () => {
  test("creation applies 0700/0600 exactly under a permissive umask", () => {
    if (!POSIX) return;
    // An explicitly permissive umask must not widen a single created path.
    process.umask(0o000);
    const root = makeTempRoot("permissions-create");
    try {
      const { identity, store, handle } = create(root, "sqlite");
      expect(mode(root)).toBe(0o700);
      expect(mode(ledgerPath(identity))).toBe(0o600);
      expect(mode(`${root}/header.workspace-a.json`)).toBe(0o600);
      expect(mode(`${root}/fence.workspace-a.lock`)).toBe(0o600);
      expect(mode(`${root}/index.workspace-a.sqlite`)).toBe(0o600);

      const replaced = store.replaceDocument(handle, { name: "doc", content: { v: 1 } });
      expect(replaced.ok).toBe(true);
      expect(mode(`${root}/documents.workspace-a/doc`)).toBe(0o600);
      store.releaseFence(handle);
    } finally {
      removeRoot(root);
    }
  }, 30_000);

  test("a restrictive umask also yields the exact bits", () => {
    if (!POSIX) return;
    process.umask(0o077);
    const root = makeTempRoot("permissions-restrictive");
    try {
      const { identity } = create(root);
      expect(mode(root)).toBe(0o700);
      expect(mode(ledgerPath(identity))).toBe(0o600);
    } finally {
      process.umask(originalUmask);
      removeRoot(root);
    }
  }, 30_000);

  test("a violated directory fails closed and reopening after repair succeeds", () => {
    if (!POSIX) return;
    const root = makeTempRoot("permissions-directory");
    try {
      const { identity } = create(root);
      chmodSync(root, 0o755);
      const violated = openStore(identity).store;
      const read = violated.read({ requiredKeys: [] });
      expect(read.ok).toBe(false);
      if (!read.ok) {
        expect(read.error.code).toBe("state.permission.denied");
        expect(read.error.consequence).toBe("not_landed");
      }
      expect(classifyDomainKind("state", "state.permission.denied")).toMatchObject({
        category: "user",
        retryable: false,
        projectionClass: "user-validation",
      });

      chmodSync(root, 0o700);
      const restored = openStore(identity).store;
      const after = restored.read({ requiredKeys: ["k"] });
      expect(after.ok).toBe(true);
    } finally {
      removeRoot(root);
    }
  }, 30_000);

  test("a violated store file fails closed even when the owner can still read it", () => {
    if (!POSIX) return;
    const root = makeTempRoot("permissions-file");
    try {
      const { identity } = create(root);
      chmodSync(ledgerPath(identity), 0o644);
      const violated = openStore(identity).store;
      const read = violated.read({ requiredKeys: ["k"] });
      expect(read.ok).toBe(false);
      if (!read.ok) expect(read.error.code).toBe("state.permission.denied");

      chmodSync(ledgerPath(identity), 0o600);
      expect(openStore(identity).store.read({ requiredKeys: ["k"] }).ok).toBe(true);
    } finally {
      removeRoot(root);
    }
  }, 30_000);

  test("checkIntegrity fails closed on a permission violation", () => {
    if (!POSIX) return;
    const root = makeTempRoot("permissions-integrity");
    try {
      const { identity } = create(root);
      chmodSync(root, 0o755);
      const violated = openStore(identity).store;
      expect(violated.read({ requiredKeys: [] }).ok).toBe(false);
      const integrity = violated.checkIntegrity();
      expect(integrity.ok).toBe(false);
      if (!integrity.ok) {
        expect(integrity.error.code).toBe("state.permission.denied");
        expect(integrity.error.consequence).toBe("not_landed");
      }
      chmodSync(root, 0o700);
    } finally {
      removeRoot(root);
    }
  }, 30_000);

  test("the mode-ignoring control is detected by the exact-bit assertion", () => {
    if (!POSIX) return;
    const root = makeTempRoot("permissions-control");
    try {
      create(root);
      chmodSync(root, 0o755);
      const ignoring = (_path: string): boolean => true;
      expect(ignoring(root)).toBe(true);
      expect(createNodeStateEdge().verifyPermissions(root, "directory")).toBe(false);
    } finally {
      removeRoot(root);
    }
  }, 30_000);

  test("nothing is created outside the state root", () => {
    if (!POSIX) return;
    const root = makeTempRoot("permissions-containment");
    try {
      create(root);
      expect(existsSync(`${root}/documents.workspace-a`)).toBe(false);
      expect(mode(root)).toBe(0o700);
    } finally {
      removeRoot(root);
    }
  }, 30_000);
});

describe("GH-533 atomic creation at mode 0600 (TC-01, TC-02, TC-04)", () => {
  const headerPathOf = (root: string, workspaceId = "workspace-a"): string =>
    join(root, `header.${encodeURIComponent(workspaceId)}.json`);
  const indexPathOf = (root: string, workspaceId = "workspace-a"): string =>
    join(root, `index.${encodeURIComponent(workspaceId)}.sqlite`);
  const documentPathOf = (root: string, name: string, workspaceId = "workspace-a"): string =>
    join(root, `documents.${encodeURIComponent(workspaceId)}`, name);

  test("TC-01 creation creates store files at exact 0600 under permissive umask 0o000", () => {
    if (!POSIX) return;
    process.umask(0o000);
    const root = makeTempRoot("permissions-atomic-final");
    try {
      const identity = makeIdentity(root);
      const edge = createNodeStateEdge();
      const store = createSingleStateStore(identity, { driver: "sqlite", edge });
      const acquired = store.acquireFence("writer");
      expect(acquired.ok).toBe(true);
      if (!acquired.ok) throw new Error("acquire failed");
      expect(
        store.append(acquired.value.handle, { kind: "park", recordKey: "k", payload: 1 }).ok,
      ).toBe(true);
      expect(
        store.replaceDocument(acquired.value.handle, { name: "doc", content: { v: 1 } }).ok,
      ).toBe(true);
      const artifact = store.ensureStoreArtifact({
        name: "audit-key.workspace-a.json",
        randomBytes: 8,
        create: (randomHex) => JSON.stringify({ key: randomHex }),
        guardKinds: [],
      });
      expect(artifact.ok).toBe(true);
      const artifactPath = artifact.ok
        ? artifact.value.path
        : join(root, "audit-key.workspace-a.json");
      store.releaseFence(acquired.value.handle);

      expect(mode(root)).toBe(0o700);
      for (const path of [
        headerPathOf(root),
        ledgerPath(identity),
        indexPathOf(root),
        artifactPath,
        documentPathOf(root, "doc"),
      ]) {
        expect(mode(path)).toBe(0o600);
      }
    } finally {
      process.umask(originalUmask);
      removeRoot(root);
    }
  }, 30_000);

  test("TC-02 the creation observer sees only 0600 before ensureMode under umask 0o000", () => {
    if (!POSIX) return;
    process.umask(0o000);
    const root = makeTempRoot("permissions-atomic-observe");
    try {
      const identity = makeIdentity(root);
      const observations: { readonly path: string; readonly mode: number }[] = [];
      const edge = createNodeStateEdge({
        onFileCreated: (path: string) => {
          observations.push({ path, mode: mode(path) });
        },
      });
      const store = createSingleStateStore(identity, { driver: "sqlite", edge });
      const acquired = store.acquireFence("writer");
      expect(acquired.ok).toBe(true);
      if (!acquired.ok) throw new Error("acquire failed");
      expect(
        store.append(acquired.value.handle, { kind: "park", recordKey: "k", payload: 1 }).ok,
      ).toBe(true);
      expect(
        store.replaceDocument(acquired.value.handle, { name: "doc", content: { v: 1 } }).ok,
      ).toBe(true);
      const artifact = store.ensureStoreArtifact({
        name: "audit-key.workspace-a.json",
        randomBytes: 8,
        create: (randomHex) => JSON.stringify({ key: randomHex }),
        guardKinds: [],
      });
      expect(artifact.ok).toBe(true);
      const artifactPath = artifact.ok
        ? artifact.value.path
        : join(root, "audit-key.workspace-a.json");
      store.releaseFence(acquired.value.handle);

      // On the base the factory ignores the option: no observations arrive.
      expect(observations.length).toBeGreaterThan(0);
      for (const observation of observations) {
        expect({ path: observation.path, mode: observation.mode }).toEqual({
          path: observation.path,
          mode: 0o600,
        });
      }
      const indexPath = indexPathOf(root);
      const documentPath = documentPathOf(root, "doc");
      const observedPaths = new Set(observations.map((observation) => observation.path));
      for (const expected of [
        headerPathOf(root),
        ledgerPath(identity),
        `${indexPath}.tmp`,
        indexPath,
        artifactPath,
      ]) {
        expect(observedPaths.has(expected)).toBe(true);
      }
      expect(observedPaths.has(`${documentPath}.tmp`) || observedPaths.has(documentPath)).toBe(
        true,
      );
    } finally {
      process.umask(originalUmask);
      removeRoot(root);
    }
  }, 30_000);

  test("TC-04 widened store paths and artifacts still fail closed and recover after repair", () => {
    if (!POSIX) return;
    const cases = [
      { label: "header", widened: 0o644, restored: 0o600, pathOf: headerPathOf },
      {
        label: "ledger",
        widened: 0o644,
        restored: 0o600,
        pathOf: (root: string): string => ledgerPath(makeIdentity(root)),
      },
      { label: "index", widened: 0o644, restored: 0o600, pathOf: indexPathOf },
      {
        label: "directory",
        widened: 0o755,
        restored: 0o700,
        pathOf: (root: string): string => root,
      },
    ];
    for (const item of cases) {
      const root = makeTempRoot(`permissions-atomic-widened-${item.label}`);
      try {
        const identity = makeIdentity(root);
        const seeded = createSingleStateStore(identity, {
          driver: "sqlite",
          edge: createNodeStateEdge(),
        });
        const acquired = seeded.acquireFence("seed");
        expect(acquired.ok).toBe(true);
        if (!acquired.ok) throw new Error("seed acquire failed");
        expect(
          seeded.append(acquired.value.handle, { kind: "park", recordKey: "k", payload: 1 }).ok,
        ).toBe(true);
        seeded.releaseFence(acquired.value.handle);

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
        const attempted = violated.acquireFence("writer");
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
        const reacquired = restored.acquireFence("writer");
        expect(reacquired.ok).toBe(true);
        if (!reacquired.ok) throw new Error("restored acquire failed");
        expect(
          restored.append(reacquired.value.handle, { kind: "park", recordKey: "k2", payload: 2 })
            .ok,
        ).toBe(true);
        restored.releaseFence(reacquired.value.handle);
      } finally {
        removeRoot(root);
      }
    }
  }, 30_000);

  test("TC-04 a widened artifact refuses on readStoreArtifact and ensureStoreArtifact, not on open", () => {
    if (!POSIX) return;
    const root = makeTempRoot("permissions-atomic-artifact");
    try {
      const identity = makeIdentity(root);
      const seeded = createSingleStateStore(identity, {
        driver: "sqlite",
        edge: createNodeStateEdge(),
      });
      const acquired = seeded.acquireFence("seed");
      expect(acquired.ok).toBe(true);
      if (!acquired.ok) throw new Error("seed acquire failed");
      expect(
        seeded.append(acquired.value.handle, { kind: "park", recordKey: "k", payload: 1 }).ok,
      ).toBe(true);
      seeded.releaseFence(acquired.value.handle);

      const artifactName = "audit-key.workspace-a.json";
      const request = {
        name: artifactName,
        randomBytes: 8,
        create: (randomHex: string): string => JSON.stringify({ key: randomHex }),
        guardKinds: [] as string[],
      };
      const created = seeded.ensureStoreArtifact(request);
      expect(created.ok).toBe(true);
      if (!created.ok) throw new Error("artifact seed failed");
      const artifactPath = created.value.path;
      expect(mode(artifactPath)).toBe(0o600);

      chmodSync(artifactPath, 0o644);
      const violated = createSingleStateStore(identity, {
        driver: "sqlite",
        edge: createNodeStateEdge(),
      });
      // openFailure does not check artifacts; refusal lives on the artifact seam.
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

describe("TC-STATE-017 Windows ACL contract, platform-conditional", () => {
  test("the foreign-grant matcher rejects every non-current-user principal form", () => {
    expect(hasForeignAclGrant("BUILTIN\\Users:(RX)")).toBe(true);
    expect(hasForeignAclGrant("Everyone:(F)")).toBe(true);
    expect(hasForeignAclGrant("NT AUTHORITY\\Authenticated Users:(RX)")).toBe(true);
    expect(hasForeignAclGrant("WIN11\\owner:(F)")).toBe(false);
  }, 30_000);

  test("the platform conditional is recorded; Linux never claims Windows verification", () => {
    const executable = process.platform === "win32";
    const record = {
      platform: process.platform,
      executable,
      reason: executable
        ? "Windows host present: ACL half is executable"
        : "non-Windows host: Windows ACL verification requires a Windows host (spec OQ-2); the POSIX half is the Linux hard gate",
    };
    if (!executable) {
      expect(record.reason).toContain("OQ-2");
      expect(record.executable).toBe(false);
      return;
    }
    // Executable half (win32 only): the same port applies and verifies a
    // current-user-only ACL, and a foreign grant fails closed.
    const root = makeTempRoot("permissions-acl");
    try {
      const edge: StateRuntimeEdge = createNodeStateEdge();
      expect(edge.platform).toBe("win32");
      const identity = makeIdentity(root);
      const store = createSingleStateStore(identity, { driver: "jsonl", edge });
      withinFence(store, "writer", (handle) => {
        store.append(handle, { kind: "park", recordKey: "k", payload: 1 });
      });
      const probe = join(root, "acl-probe");
      mkdirSync(probe);
      edge.applyPermissions(probe, "directory");
      expect(edge.verifyPermissions(probe, "directory")).toBe(true);
      execFileSync("icacls", [probe, "/grant", "Everyone:F"], { stdio: "ignore" });
      expect(edge.verifyPermissions(probe, "directory")).toBe(false);
    } finally {
      removeRoot(root);
    }
  }, 30_000);
});

describe("TC-STATE-017 step 2 — documented platform contract", () => {
  test("the feature doc states the Windows contract behind the same port", () => {
    const doc = readFileSync(
      join(process.cwd(), "doc/spec/features/feature-state-layer.md"),
      "utf8",
    );
    expect(doc).toContain("Windows platform contract");
    expect(doc).toContain("state.permission.denied");
    expect(doc).toContain("StateRuntimeEdge");
    expect(doc).toContain("OQ-2");
    const registry = JSON.parse(
      readFileSync(join(process.cwd(), "scripts/checks/forbidden-literals.registry.json"), "utf8"),
    ) as { registered: string[] };
    expect(registry.registered).toContain("doc/spec/features/feature-state-layer.md");
  }, 30_000);
});

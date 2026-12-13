/**
 * TC-STATE-001 (injected identity, zero derivation) and TC-STATE-003 (levels and
 * unsupported rejection) — every name comes from parameters and no local
 * fallback exists.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import {
  ERROR_TABLE,
  type ErrorTableEntry,
  CEREMONY_RECORD_BOUNDARY_DECLARATION,
  CEREMONY_RUN_RECORD_KEY_PREFIX,
  CEREMONY_RUN_RECORD_KIND,
  CEREMONY_STEP_RECORD_KEY_PREFIX,
  CEREMONY_STEP_RECORD_KIND,
  STATE_ARTIFACT_FIELD_TYPES,
  STATE_BOUNDARY_VERDICTS,
  STATE_LEVELS,
  STATE_SALVAGE_PAYLOAD_SCHEMA,
  STATE_SALVAGE_RECORD_KEY,
  STATE_SALVAGE_RECORD_KIND,
  type StateStoreIdentity,
} from "../../packages/core/src/contracts/index";
import {
  createArtifactBoundary,
  createSingleStateStore,
  readSpendLedger,
  type StateEdgeFaultPoint,
  type StateRuntimeEdge,
} from "../../packages/core/src/state/index";
import {
  createTestEdge,
  ledgerPath,
  makeIdentity,
  makeTempRoot,
  openStore,
  removeRoot,
  withinFence,
} from "../fixtures/state/harness";

const STATE_ENTRY = (code: string): ErrorTableEntry =>
  (ERROR_TABLE as readonly ErrorTableEntry[]).find(
    (entry) => entry.code === code,
  ) as ErrorTableEntry;

const recordingEdge = (recorded: StateEdgeFaultPoint[] = []): StateRuntimeEdge => ({
  ...createTestEdge(),
  raiseFault: (point) => {
    recorded.push(point);
  },
});

describe("TC-STATE-001 injected identity and zero derivation", () => {
  test("identical inputs yield identical identity and identical reads", () => {
    const root = makeTempRoot("contract-determinism");
    try {
      const identity = makeIdentity(root);
      const first = openStore(identity).store;
      const second = openStore(identity).store;
      expect(first.identity).toEqual(second.identity);
      expect(first.identity).toEqual(identity);
      withinFence(first, "writer", (handle) => {
        first.append(handle, { kind: "park", recordKey: "k", payload: 7 });
      });
      const a = first.read({ requiredKeys: ["k"] });
      const b = second.read({ requiredKeys: ["k"] });
      expect(a).toEqual(b);
    } finally {
      removeRoot(root);
    }
  });

  test("differing inputs yield differing identity and paths", () => {
    const root = makeTempRoot("contract-difference");
    try {
      const base = makeIdentity(root);
      const variants = [
        makeIdentity(root, { workspaceId: "workspace-b" }),
        makeIdentity(root, { fenceNamespace: "fence-b" }),
        makeIdentity(`${root}-other`),
      ];
      for (const variant of variants) expect(variant).not.toEqual(base);
      // The workspace identifier scopes the durable path; the fence namespace
      // scopes locks only and must not leak into record paths.
      expect(ledgerPath(makeIdentity(root, { workspaceId: "workspace-b" }))).not.toBe(
        ledgerPath(base),
      );
      expect(ledgerPath(makeIdentity(`${root}-other`))).not.toBe(ledgerPath(base));
      expect(ledgerPath(makeIdentity(root, { fenceNamespace: "fence-b" }))).toBe(ledgerPath(base));
    } finally {
      removeRoot(root);
    }
  });

  test("no ambient clock, environment, randomness or branding name is read", () => {
    const root = makeTempRoot("contract-purity");
    try {
      const identity = makeIdentity(root);
      const edge: StateRuntimeEdge = {
        ...recordingEdge(),
        now: () => {
          throw new Error("ambient clock read");
        },
      };
      const store = createSingleStateStore(identity, { driver: "jsonl", edge });
      const read = store.read({ requiredKeys: [] });
      expect(read.ok).toBe(true);
      if (read.ok) expect(read.value.evidence.verifiedEmpty).toBe(true);
    } finally {
      removeRoot(root);
    }
  });

  test("the state vocabulary and ledger read no ambient globals", () => {
    const root = process.cwd();
    const sources = [
      "packages/core/src/contracts/state.ts",
      "packages/core/src/state/ledger.ts",
      "packages/core/src/state/index.ts",
      "packages/core/src/state/edge.ts",
      "packages/core/src/state/driver/strategy.ts",
    ];
    for (const relative of sources) {
      const text = readFileSync(join(root, relative), "utf8");
      for (const marker of [
        "process.env",
        "process.platform",
        "Date.now",
        "Math.random",
        "stateDirectoryName",
        "#branding",
        "#config",
      ]) {
        expect(text, `${relative} must not contain ${marker}`).not.toContain(marker);
      }
    }
  });

  test("the identity type carries every required field with no default parameter", () => {
    const text = readFileSync(join(process.cwd(), "packages/core/src/contracts/state.ts"), "utf8");
    for (const field of [
      "level",
      "workspaceId",
      "fenceNamespace",
      "schemaVersion",
      "stateDirectory",
    ]) {
      expect(text).toContain(`readonly ${field}:`);
    }
    expect(
      readFileSync(join(process.cwd(), "packages/core/src/state/index.ts"), "utf8"),
    ).not.toContain("identity: StateStoreIdentity =");
  });
});

describe("TC-GH222-001 contract surface: salvage and artifact-boundary declarations", () => {
  test("the new vocabulary is declared in the single contracts home", () => {
    const text = readFileSync(join(process.cwd(), "packages/core/src/contracts/state.ts"), "utf8");
    for (const declaration of [
      "export const STATE_SALVAGE_RECORD_KIND",
      "export const STATE_SALVAGE_PAYLOAD_SCHEMA",
      "export const STATE_SALVAGE_RECORD_KEY",
      "export const STATE_BOUNDARY_VERDICTS",
      "export const STATE_ARTIFACT_FIELD_TYPES",
      "export type StateSalvageReport",
      "export type StateSalvageOutcome",
      "export type StateSalvageRecord",
      "export type StateArtifactBoundaryDeclaration",
      "export type StateArtifactKindDeclaration",
      "export type StateArtifactField",
      "export type StateArtifactVocabulary",
      "export type StateArtifactRecord",
      "export type StateArtifactRead",
    ]) {
      expect(text, declaration).toContain(declaration);
    }
  });

  test("the public subpath serves the data with no runtime API behind it", () => {
    expect(STATE_SALVAGE_RECORD_KIND).toBe("state.salvage");
    expect(STATE_SALVAGE_PAYLOAD_SCHEMA).toBe("delivery.state.salvage.v1");
    expect(STATE_SALVAGE_RECORD_KEY).toBe("state.salvage");
    expect([...STATE_BOUNDARY_VERDICTS]).toEqual(["valid", "verified-empty", "torn", "unknown"]);
    expect([...STATE_ARTIFACT_FIELD_TYPES]).toEqual([
      "string",
      "number",
      "boolean",
      "object",
      "array",
      "null",
    ]);
    expect(typeof createArtifactBoundary).toBe("function");
  });

  test("salvage and artifact declarations are additive within the current schema version", () => {
    const text = readFileSync(join(process.cwd(), "packages/core/src/contracts/state.ts"), "utf8");
    expect(text).toContain('export const STATE_SCHEMA_VERSION = "delivery.state.v1" as const;');
    expect(text).not.toContain("delivery.state.v2");
  });
});

describe("TC-STATE-003 levels and unsupported rejection", () => {
  test("all planned levels are declared while only local opens", () => {
    expect([...STATE_LEVELS]).toEqual(["local", "project", "global"]);
    const root = makeTempRoot("contract-levels");
    try {
      const local = openStore(makeIdentity(root)).store;
      withinFence(local, "writer", (handle) => {
        expect(local.append(handle, { kind: "park", recordKey: "k", payload: 1 }).ok).toBe(true);
      });
      expect(local.read({ requiredKeys: ["k"] }).ok).toBe(true);
    } finally {
      removeRoot(root);
    }
  });

  test("project and global fail level.unsupported with zero filesystem effects", () => {
    const root = makeTempRoot("contract-levels-unsupported");
    try {
      for (const level of ["project", "global"] as const) {
        const directory = join(root, level);
        const identity = makeIdentity(directory, { level });
        const recorded: StateEdgeFaultPoint[] = [];
        const created: string[] = [];
        const edge: StateRuntimeEdge = {
          ...recordingEdge(recorded),
          ensureDirectory: (path) => created.push(path),
          writeFile: (path) => created.push(path),
          createExclusiveFile: (path) => {
            created.push(path);
            return true;
          },
          indexWrite: (path) => created.push(path),
        };
        const store = createSingleStateStore(identity, { driver: "jsonl", edge });
        const read = store.read({ requiredKeys: ["k"] });
        expect(read.ok).toBe(false);
        if (!read.ok) {
          expect(read.error.code).toBe("state.level.unsupported");
          expect(read.error.consequence).toBe("not_landed");
        }
        // Every public operation inherits the open verdict; integrity checking
        // must not bypass the unsupported level and report a verified store.
        const integrity = store.checkIntegrity();
        expect(integrity.ok).toBe(false);
        if (!integrity.ok) expect(integrity.error.code).toBe("state.level.unsupported");
        const entry = STATE_ENTRY("state.level.unsupported");
        expect(entry).toMatchObject({
          category: "user",
          retryable: false,
          projectionClass: "user-validation",
          consequence: "not_landed",
        });
        expect(created).toEqual([]);
        expect(existsSync(directory)).toBe(false);
      }
    } finally {
      removeRoot(root);
    }
  });

  test("a local-substitution control would be observable as side effects", () => {
    const root = makeTempRoot("contract-levels-control");
    try {
      const identity = makeIdentity(root, { level: "project" });
      const substituteLocal = (candidate: StateStoreIdentity) =>
        createSingleStateStore(
          { ...candidate, level: "local" },
          { driver: "jsonl", edge: createTestEdge() },
        );
      const control = substituteLocal(identity);
      const fence = control.acquireFence("control-writer");
      expect(fence.ok).toBe(true);
      if (fence.ok) control.releaseFence(fence.value.handle);
      // The control created the directory; the production store above must not.
      expect(existsSync(root)).toBe(true);
    } finally {
      removeRoot(root);
    }
  });
});

describe("TC-SPEND-008 additive state read surface", () => {
  test("the state barrel exports the additive capture listing and the composed spend read", async () => {
    const state = await import("../../packages/core/src/state/index");
    expect(typeof (state as Record<string, unknown>).readHarnessCaptureOutcomes).toBe("function");
    expect(typeof (state as Record<string, unknown>).readSpendLedger).toBe("function");
  });

  test("the composed read records path and position evidence and never a zero sum", () => {
    const root = makeTempRoot("spend-read-evidence");
    try {
      const identity = makeIdentity(root);
      const { store } = openStore(identity);
      const read = readSpendLedger(store, "GH-236");
      expect(read.ok).toBe(true);
      if (!read.ok) return;
      expect(read.value.verifiedEmpty).toBe(true);
      expect(read.value.records).toEqual([]);
      expect(read.value.outcomes).toEqual([]);
      expect(read.value.transitions).toEqual([]);
      expect(read.value.transitionsPresent).toBe(false);
      expect(read.value.evidence.storePath.length).toBeGreaterThan(0);
      expect(read.value.evidence.recordCount).toBe(0);
    } finally {
      removeRoot(root);
    }
  });
});

/**
 * TC-COORD-083 (state half, GH-241): the coordinator records are additive inside
 * `delivery.state.v1` — six kinds, coordinator-scoped keys, and no change to the
 * delivered state contracts.
 */
describe("TC-COORD-083 coordinator records are additive inside the delivered schema", () => {
  test("the delivered state contracts are unchanged and coordinator keys are scoped", () => {
    expect(STATE_LEVELS).toEqual(["local", "project", "global"]);
    expect(STATE_ARTIFACT_FIELD_TYPES).toEqual([
      "string",
      "number",
      "boolean",
      "object",
      "array",
      "null",
    ]);
    expect(STATE_BOUNDARY_VERDICTS).toEqual(["valid", "verified-empty", "torn", "unknown"]);
    const stateContracts = readFileSync(
      join(process.cwd(), "packages/core/src/contracts/state.ts"),
      "utf8",
    );
    expect(stateContracts).toContain('STATE_SCHEMA_VERSION = "delivery.state.v1"');
    expect(stateContracts).not.toContain("coordinator");
  });

  test("the six coordinator kinds are declared exactly once outside the state contracts", () => {
    const coordinatorContracts = readFileSync(
      join(process.cwd(), "packages/core/src/contracts/coordinator.ts"),
      "utf8",
    );
    for (const kind of [
      "coordinator.iteration",
      "coordinator.restart",
      "coordinator.stuck",
      "coordinator.exhaustion",
      "coordinator.wake",
      "coordinator.fence",
    ]) {
      expect(coordinatorContracts.split(`"${kind}"`).length - 1, kind).toBe(1);
    }
  });
});

/**
 * TC-CEREMONY-040 (contract half) — the ceremony record kinds are declared in one
 * additive boundary under the `ceremony.` prefix, with identity and required
 * payload fields, and the boundary admits no third kind.
 */
describe("TC-CEREMONY-040 the ceremony boundary is additive and declared once", () => {
  test("the declaration carries exactly the run and step kinds", () => {
    expect(CEREMONY_RECORD_BOUNDARY_DECLARATION.recordKeyPrefix).toBe("ceremony.");
    expect(CEREMONY_RECORD_BOUNDARY_DECLARATION.kinds.map((kind) => kind.kind).sort()).toEqual([
      CEREMONY_RUN_RECORD_KIND,
      CEREMONY_STEP_RECORD_KIND,
    ]);
    expect(CEREMONY_RUN_RECORD_KEY_PREFIX).toBe("ceremony.runs:");
    expect(CEREMONY_STEP_RECORD_KEY_PREFIX).toBe("ceremony.steps:");
  });

  test("every kind declares its schema, identity, and required fields", () => {
    for (const kind of CEREMONY_RECORD_BOUNDARY_DECLARATION.kinds) {
      expect(kind.payloadSchema).toBeDefined();
      expect(kind.identityField).toBe("runId");
      expect(kind.fields).toContainEqual({ name: "runId", type: "string", required: true });
      expect(kind.fields).toContainEqual({ name: "schemaId", type: "string", required: true });
    }
  });

  test("a third ceremony kind is refused by the declared boundary", () => {
    const root = makeTempRoot("ceremony-boundary");
    try {
      const { store } = openStore(makeIdentity(root));
      const boundary = createArtifactBoundary(store, CEREMONY_RECORD_BOUNDARY_DECLARATION);
      withinFence(store, "ceremony-writer", (handle) => {
        const refused = boundary.append(handle, {
          kind: "ceremony.unknown",
          recordKey: "ceremony.other:1",
          payload: { schemaId: "delivery.ceremony.run.v1", runId: "r" },
        });
        expect(refused.ok).toBe(false);
        if (!refused.ok) {
          expect(refused.error.code).toBe("state.store.unknown");
          expect(refused.error.consequence).toBe("not_landed");
        }
      });
    } finally {
      removeRoot(root);
    }
  });
});

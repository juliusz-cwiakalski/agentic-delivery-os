/**
 * TC-STATE-001 (injected identity, zero derivation) and TC-STATE-003 (levels and
 * unsupported rejection) — every name comes from parameters and no local
 * fallback exists.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import {
  type AsyncEffectIntent,
  asyncOutboxRefOfKey,
  CEREMONY_RECORD_BOUNDARY_DECLARATION,
  CEREMONY_RUN_RECORD_KEY_PREFIX,
  CEREMONY_RUN_RECORD_KIND,
  CEREMONY_STEP_RECORD_KEY_PREFIX,
  CEREMONY_STEP_RECORD_KIND,
  ERROR_TABLE,
  type ErrorTableEntry,
  OUTBOX_ASYNC_CLASSES,
  OUTBOX_ASYNC_DROP_REASON,
  OUTBOX_ASYNC_KEY_PREFIX,
  OUTBOX_ASYNC_PAYLOAD_SCHEMA,
  OUTBOX_ASYNC_PENDING_BOUND,
  OUTBOX_ASYNC_STATES,
  OUTBOX_ASYNC_TERMINAL_STATES,
  OUTBOX_EFFECT_SCHEMA,
  outboxAsyncIdempotencyKey,
  outboxAsyncRecordKey,
  STATE_ARTIFACT_FIELD_TYPES,
  STATE_BOUNDARY_VERDICTS,
  STATE_LEVELS,
  STATE_SALVAGE_PAYLOAD_SCHEMA,
  STATE_SALVAGE_RECORD_KEY,
  STATE_SALVAGE_RECORD_KIND,
  type StateStoreIdentity,
} from "../../packages/core/src/contracts/index";
import {
  afterAsyncApply,
  asyncAttemptBackoffMs,
  claimAsyncEffect,
  decideOutboxEnqueue,
  foldOutboxLag,
  isAsyncEffectIntent,
  isAsyncOutboxFull,
  isTerminalAsyncState,
  replayAsyncEffect,
} from "../../packages/core/src/index";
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

/* ------------------- GH-490 AC-10: the async vocabulary ------------------ */

const asyncIntent = (overrides: Partial<AsyncEffectIntent> = {}): AsyncEffectIntent => ({
  schema: OUTBOX_ASYNC_PAYLOAD_SCHEMA,
  effectId: "effect-1",
  class: "telemetry",
  ref: "GH-490",
  target: "commit.telemetry:GH-490",
  state: "queued",
  attempts: 0,
  idempotencyKey: outboxAsyncIdempotencyKey({
    effectClass: "telemetry",
    identity: "commit.telemetry:GH-490:sha-1",
  }),
  recordedAt: "2026-12-13T10:00:00Z",
  ...overrides,
});

describe("AC-10 the async intent payload is declared once and refused when unknown", () => {
  test("the five classes, the closed state set and the declared bounds are data", () => {
    expect(OUTBOX_ASYNC_CLASSES).toEqual([
      "telemetry",
      "spend-row",
      "read-telemetry",
      "doc-evidence",
      "notification",
    ]);
    expect(OUTBOX_ASYNC_STATES).toEqual([
      "queued",
      "in-flight",
      "applied",
      "dead-lettered",
      "dropped",
    ]);
    expect(OUTBOX_ASYNC_TERMINAL_STATES).toEqual(["applied", "dead-lettered", "dropped"]);
    expect(OUTBOX_ASYNC_PENDING_BOUND).toBe(10_000);
    expect(OUTBOX_ASYNC_PAYLOAD_SCHEMA).toBe("delivery.outbox.effect.async.v1");
    expect(OUTBOX_ASYNC_KEY_PREFIX).toBe("outbox.async:");
    expect(OUTBOX_ASYNC_DROP_REASON).toBe("outbox-full");
  });

  test("the idempotency key is derived exactly from the class and the identity", () => {
    const key = outboxAsyncIdempotencyKey({
      effectClass: "spend-row",
      identity: "closeout:GH-490",
    });
    expect(key).toBe("outbox-async:spend-row:closeout:GH-490");
    expect(
      outboxAsyncIdempotencyKey({ effectClass: "spend-row", identity: "closeout:GH-490" }),
    ).toBe(key);
    expect(
      outboxAsyncIdempotencyKey({ effectClass: "notification", identity: "closeout:GH-490" }),
    ).not.toBe(key);
    expect(outboxAsyncRecordKey("GH-490", "effect-1")).toBe("outbox.async:GH-490:effect-1");
    expect(asyncOutboxRefOfKey("outbox.async:GH-490:effect-1")).toBe("GH-490");
    expect(asyncOutboxRefOfKey("outbox.effects:effect-1")).toBeUndefined();
  });

  test("an unknown schema or class is refused and the delivered v1 payload still parses", () => {
    expect(isAsyncEffectIntent(asyncIntent())).toBe(true);
    expect(isAsyncEffectIntent({ ...asyncIntent(), schema: "delivery.outbox.effect.v2" })).toBe(
      false,
    );
    expect(isAsyncEffectIntent({ ...asyncIntent(), class: "billing" })).toBe(false);
    expect(isAsyncEffectIntent({ ...asyncIntent(), state: "accepted" })).toBe(false);
    expect(OUTBOX_EFFECT_SCHEMA).toBe("delivery.outbox.effect.v1");
    const delivered = {
      schema: OUTBOX_EFFECT_SCHEMA,
      effectId: "effect-1",
      intentId: "intent-1",
      ref: "GH-490",
      effectKind: "commit",
      target: "commit:GH-490:delivery",
      payloadDigest: "digest",
      idempotencyKey: "key",
      state: "accepted",
      attempts: 0,
      checkStrategy: "query-by-log-since",
      recordedAt: "2026-12-13T10:00:00Z",
    } as const;
    expect(isAsyncEffectIntent(delivered)).toBe(false);
    expect(JSON.parse(JSON.stringify(delivered)).schema).toBe("delivery.outbox.effect.v1");
  });

  test("the transition table is pure: one claim, one apply, one dead-letter at the bound", () => {
    const queued = asyncIntent();
    expect(isTerminalAsyncState("queued")).toBe(false);
    expect(isTerminalAsyncState("dead-lettered")).toBe(true);
    const claimed = claimAsyncEffect(queued);
    expect(claimed).toMatchObject({ state: "in-flight", attempts: 1 });
    const applied = afterAsyncApply(claimed, { status: "applied" }, 1_000);
    expect(applied.state).toBe("applied");
    const retry = afterAsyncApply(claimed, { status: "failed", failure: "boom" }, 1_000);
    expect(retry).toMatchObject({
      state: "queued",
      lastFailure: "boom",
      nextAttemptAtMs: 2_000,
    });
    const bound = afterAsyncApply(
      { ...claimed, attempts: 5 },
      { status: "failed", failure: "boom" },
      1_000,
    );
    expect(bound).toMatchObject({ state: "dead-lettered", lastFailure: "boom" });
    expect(asyncAttemptBackoffMs(1)).toBe(1_000);
    expect(asyncAttemptBackoffMs(2)).toBe(2_000);
    expect(asyncAttemptBackoffMs(9)).toBe(30_000);
  });

  test("the lag fold counts each terminal state and the latest transition wins", () => {
    const lag = foldOutboxLag(
      [
        asyncIntent({ effectId: "a", state: "queued" }),
        asyncIntent({ effectId: "b", state: "in-flight", attempts: 1 }),
        asyncIntent({ effectId: "c", state: "applied" }),
        asyncIntent({ effectId: "d", state: "dead-lettered", attempts: 5 }),
        asyncIntent({ effectId: "e", state: "dropped", reason: "outbox-full" }),
        asyncIntent({ effectId: "c", state: "queued" }),
      ],
      1_000,
    );
    expect(lag).toMatchObject({ pending: 3, inFlight: 1, applied: 0, deadLettered: 1, dropped: 1 });
  });

  test("at the pending bound every omitted effect is one dropped record with no content", () => {
    const full = decideOutboxEnqueue({ pending: 10_000, intents: [asyncIntent()] });
    expect(full.accepted).toEqual([]);
    expect(full.dropped).toHaveLength(1);
    const dropped = full.dropped[0] as AsyncEffectIntent;
    expect(dropped).toMatchObject({
      state: "dropped",
      reason: "outbox-full",
      attempts: 0,
      effectId: "effect-1",
    });
    expect(dropped.content).toBeUndefined();
    expect(isAsyncOutboxFull(10_000)).toBe(true);
    expect(isAsyncOutboxFull(9_999)).toBe(false);
    const room = decideOutboxEnqueue({
      pending: 9_999,
      intents: [asyncIntent({ effectId: "x" }), asyncIntent({ effectId: "y" })],
    });
    expect(room.accepted.map((intent) => intent.effectId)).toEqual(["x"]);
    expect(room.dropped.map((intent) => intent.effectId)).toEqual(["y"]);
    const replayed = replayAsyncEffect(asyncIntent({ state: "dead-lettered", attempts: 5 }));
    expect(replayed).toMatchObject({ state: "queued", attempts: 0, replayEpoch: 1 });
  });
});

/**
 * GH-518 (AC-02/AC-04/AC-05): one composition owner and one registered surface.
 * The salvage verb and the ensure verb are named where an operator reads them,
 * the family's refusal line names the composed verb set, and migrate composes
 * the sealed archive through `verifyStoreDirectory` instead of a second loop.
 */
describe("GH-542 the state-service lock record carries an additive optional scope", () => {
  test("a scope-less record and a scoped record are both valid lock records; a malformed scope is refused", async () => {
    const { parseStateServiceLock } = await import("../../packages/core/src/state/service/index");
    const base = {
      token: "lock-token",
      pid: 4242,
      processStartMs: 99,
      buildId: "build-1",
      acquiredAtMs: 123,
    };
    expect(parseStateServiceLock(JSON.stringify(base))).toEqual(base);
    expect(parseStateServiceLock(JSON.stringify({ ...base, scope: "da0123456789abcd" }))).toEqual({
      ...base,
      scope: "da0123456789abcd",
    });
    expect(parseStateServiceLock(JSON.stringify({ ...base, scope: 7 }))).toBeUndefined();
    expect(parseStateServiceLock(JSON.stringify({ ...base, scope: "" }))).toBeUndefined();
  });
});

describe("GH-542 the state-service edge declares an optional start-time capability", () => {
  test("processStartTimeMs is optional on the edge and the node edge implements it", async () => {
    const source = readFileSync(
      join(process.cwd(), "packages/core/src/contracts/state-service.ts"),
      "utf8",
    );
    expect(source).toContain("readonly processStartTimeMs?: (pid: number) => number | undefined;");
    const { createNodeServiceEdge } = await import("../../packages/adapters/src/service/index");
    expect(typeof createNodeServiceEdge().processStartTimeMs).toBe("function");
  });
});

describe("GH-518 the salvage and ensure surface and the one composition owner", () => {
  const sourceOf = (path: string): string => readFileSync(join(process.cwd(), path), "utf8");

  test("help and the state reference name the salvage and ensure verbs", () => {
    const help = sourceOf("packages/cli/src/help.ts");
    expect(help).toContain("<binary> state salvage [--dry-run]");
    expect(help).toContain("<binary> state service ensure [--dry-run]");

    const reference = sourceOf("doc/planning/oss-tooling/milestones/m6/commands/state.md");
    expect(reference).toContain("jaiship state salvage [--dry-run]");
    expect(reference).toContain("jaiship state service ensure [--dry-run]");
    // The declared envelope field set is stated where an operator reads it.
    for (const field of [
      "arm",
      "verb",
      "dryRun",
      "salvaged",
      "records",
      "removedBytes",
      "removedRecords",
      "quarantine",
      "position",
    ]) {
      expect(reference).toContain(`\`${field}\``);
    }
  });

  test("the state family refusal line names the composed verb set", () => {
    const command = sourceOf("packages/cli/src/commands/state.ts");
    expect(command).toContain("state requires: service, repair, migrate, apply, verify, salvage");
    expect(command).toContain('if (positionals[0] === "salvage") return salvageHandler');
  });

  test("migrate composes the sealed archive through the one stable verify, not a second loop", () => {
    const serviceMain = sourceOf("packages/cli/src/service-main.ts");
    const inspectShard = serviceMain.slice(
      serviceMain.indexOf("const inspectComposedShard"),
      serviceMain.indexOf("const migrateShard = ("),
    );
    expect(inspectShard).toContain("verifyStoreDirectoryStable(");
    expect(inspectShard).toContain("loadComposedStateServiceEngine({");
    expect(inspectShard).not.toContain("loadVerifiedStateServiceEngine({");
    const migrateShard = serviceMain.slice(
      serviceMain.indexOf("const migrateShard"),
      serviceMain.indexOf("const shardActivation = ("),
    );
    expect(migrateShard).toContain("inspectComposedShard(composition)");
    // ensure composes the migration and never starts the resident service.
    const ensure = serviceMain.slice(serviceMain.indexOf("ensure: async"));
    expect(ensure).toContain("migrateShard(composition, dryRun)");
    expect(ensure).toContain("started: false");
    expect(ensure).not.toContain("runForeground(");
  });
});

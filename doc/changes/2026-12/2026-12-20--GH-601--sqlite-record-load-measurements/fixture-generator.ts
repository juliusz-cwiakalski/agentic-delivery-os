/**
 * GH-601 deterministic SQLite state-store load fixture generator.
 *
 * Discovery artifact only: lives in the change folder, never imported by
 * product code. Builds one group store and 30 change stores with deterministic
 * payloads from a seed. The delivered 65-kind routing vocabulary is mirrored
 * from packages/core/src/contracts/state-shard.ts and the 64 KiB / 16 KiB /
 * 256 KiB payload caps from the contracts (VFACT-02, VFACT-03).
 *
 * Fixture files are written only under the git-ignored `tmp/tmpdir` scratch
 * root; the generator refuses any other output directory.
 */
import { Database } from "bun:sqlite";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

/** The 16 delivered change-shard record kinds (read-only mirror of VFACT-02). */
export const CHANGE_SHARD_KINDS = [
  "phase.transition",
  "blocker.question",
  "blocker.answer",
  "merge.gate-verification",
  "merge.waiver",
  "merge.transaction",
  "merge.held-landing",
  "merge.landing-decision",
  "closeout.operation",
  "economics.restart",
  "economics.budget-exhaustion",
  "commit.telemetry",
  "harness.telemetry",
  "harness.telemetry.capture",
  "harness.telemetry.step",
  "harness.telemetry.baseline",
] as const;

/** The 47 delivered group-store record kinds (read-only mirror of VFACT-02). */
export const GROUP_SHARD_KINDS = [
  "queue.entry",
  "queue.dependency",
  "queue.lease",
  "queue.park",
  "queue.incident",
  "queue.removal",
  "dispatch.attempt",
  "dispatch.divergence",
  "dispatch.handover",
  "dispatch.lane",
  "dispatch.lane-push",
  "dispatch.lane-sync",
  "dispatch.lane-worktree",
  "dispatch.seat-binding",
  "owner-gate.decision",
  "audit.reservation",
  "audit.invocation",
  "provider.park",
  "provider.announcement",
  "provider.observation",
  "provider.profile-target",
  "coordinator.iteration",
  "coordinator.restart",
  "coordinator.stuck",
  "coordinator.exhaustion",
  "coordinator.wake",
  "coordinator.fence",
  "daemon.instance",
  "daemon.heartbeat",
  "daemon.lane",
  "daemon.reconciliation",
  "daemon.preemption",
  "loop.session",
  "loop.stop",
  "steering.message",
  "steering.outcome",
  "steering.completion",
  "retro.level",
  "retro.run",
  "retro.trigger",
  "retro.action",
  "retro.action-closure",
  "retro.evidence",
  "ceremony.run",
  "ceremony.step",
  "outbox.effect",
  "command.receipt",
] as const;

export const SHARD_LOCAL_KINDS = ["state.salvage"] as const;
export const DELIVERED_KINDS = [
  ...CHANGE_SHARD_KINDS,
  ...GROUP_SHARD_KINDS,
  ...SHARD_LOCAL_KINDS,
  "document",
] as const;

export const GROUP_DOCUMENT_NAMES = [
  "queue-graph.json",
  "provider-parks.json",
  "dispatch-authority.json",
] as const;

export type FixtureLayout = "rowid" | "without-rowid";
export type FixtureIdentityMode = "plain" | "generated-indexed";
export type SizeProfileName =
  | "tiny"
  | "small"
  | "medium"
  | "large64"
  | "medium16"
  | "merge256"
  | "telemetry"
  | "evidence";

export const DEFAULT_RECORDS = 1_000_000;
export const DEFAULT_CHANGE_STORES = 30;
export const GROUP_RECORD_SHARE = 0.4;
export const DEFAULT_SEED = 601;

/** Generated fixture filename inside each shard directory. */
export const STORE_FILE_NAME = "records.sqlite";
export const GROUP_STORE_DIRECTORY = "group";
export const CHANGES_DIRECTORY = "changes";

/**
 * The caps declared by the delivered record contracts (VFACT-03): many machine
 * payloads cap at 64 KiB, merge change/contract records at 256 KiB, and the
 * commit.telemetry, retro.evidence and v2 telemetry kinds are uncapped (their
 * contracts declare no byte-cap constant).
 */
export const KIND_CAP_BYTES: Readonly<Record<string, number>> = {
  "dispatch.attempt": 65_536,
  "dispatch.lane-worktree": 65_536,
  "dispatch.seat-binding": 16_384,
  "merge.gate-verification": 65_536,
  "merge.waiver": 65_536,
  "merge.transaction": 262_144,
  "merge.held-landing": 262_144,
  "closeout.operation": 65_536,
};

/** The size profile selected for each delivered kind. */
export const KIND_PROFILE: Readonly<Record<string, SizeProfileName>> = {
  "phase.transition": "small",
  "blocker.question": "medium",
  "blocker.answer": "small",
  "merge.gate-verification": "large64",
  "merge.waiver": "large64",
  "merge.transaction": "merge256",
  "merge.held-landing": "merge256",
  "merge.landing-decision": "medium",
  "closeout.operation": "large64",
  "economics.restart": "tiny",
  "economics.budget-exhaustion": "small",
  "commit.telemetry": "telemetry",
  "harness.telemetry": "telemetry",
  "harness.telemetry.capture": "telemetry",
  "harness.telemetry.step": "telemetry",
  "harness.telemetry.baseline": "telemetry",
  "queue.entry": "small",
  "queue.dependency": "small",
  "queue.lease": "tiny",
  "queue.park": "small",
  "queue.incident": "small",
  "queue.removal": "small",
  "dispatch.attempt": "large64",
  "dispatch.divergence": "small",
  "dispatch.handover": "small",
  "dispatch.lane": "small",
  "dispatch.lane-push": "small",
  "dispatch.lane-sync": "small",
  "dispatch.lane-worktree": "large64",
  "dispatch.seat-binding": "medium16",
  "owner-gate.decision": "medium",
  "audit.reservation": "medium",
  "audit.invocation": "medium",
  "provider.park": "small",
  "provider.announcement": "small",
  "provider.observation": "small",
  "provider.profile-target": "small",
  "coordinator.iteration": "small",
  "coordinator.restart": "tiny",
  "coordinator.stuck": "tiny",
  "coordinator.exhaustion": "tiny",
  "coordinator.wake": "tiny",
  "coordinator.fence": "small",
  "daemon.instance": "tiny",
  "daemon.heartbeat": "tiny",
  "daemon.lane": "tiny",
  "daemon.reconciliation": "small",
  "daemon.preemption": "tiny",
  "loop.session": "small",
  "loop.stop": "small",
  "steering.message": "medium",
  "steering.outcome": "small",
  "steering.completion": "small",
  "retro.level": "small",
  "retro.run": "small",
  "retro.trigger": "small",
  "retro.action": "medium",
  "retro.action-closure": "small",
  "retro.evidence": "evidence",
  "ceremony.run": "small",
  "ceremony.step": "medium",
  "outbox.effect": "large64",
  "command.receipt": "large64",
  "state.salvage": "small",
  document: "medium",
};

/** Relative weight of each delivered kind in its home store. */
export const GROUP_KIND_WEIGHTS: Readonly<Record<string, number>> = {
  "queue.entry": 180,
  "queue.dependency": 90,
  "queue.lease": 420,
  "queue.park": 260,
  "queue.incident": 45,
  "queue.removal": 35,
  "dispatch.attempt": 130,
  "dispatch.divergence": 20,
  "dispatch.handover": 40,
  "dispatch.lane": 70,
  "dispatch.lane-push": 45,
  "dispatch.lane-sync": 35,
  "dispatch.lane-worktree": 35,
  "dispatch.seat-binding": 25,
  "owner-gate.decision": 30,
  "audit.reservation": 180,
  "audit.invocation": 320,
  "provider.park": 35,
  "provider.announcement": 25,
  "provider.observation": 20,
  "provider.profile-target": 20,
  "coordinator.iteration": 140,
  "coordinator.restart": 25,
  "coordinator.stuck": 20,
  "coordinator.exhaustion": 10,
  "coordinator.wake": 60,
  "coordinator.fence": 160,
  "daemon.instance": 30,
  "daemon.heartbeat": 420,
  "daemon.lane": 60,
  "daemon.reconciliation": 45,
  "daemon.preemption": 25,
  "loop.session": 70,
  "loop.stop": 20,
  "steering.message": 60,
  "steering.outcome": 45,
  "steering.completion": 30,
  "retro.level": 15,
  "retro.run": 25,
  "retro.trigger": 15,
  "retro.action": 25,
  "retro.action-closure": 15,
  "retro.evidence": 50,
  "ceremony.run": 15,
  "ceremony.step": 45,
  "outbox.effect": 140,
  "command.receipt": 180,
};

export const CHANGE_KIND_WEIGHTS: Readonly<Record<string, number>> = {
  "phase.transition": 240,
  "blocker.question": 30,
  "blocker.answer": 20,
  "merge.gate-verification": 25,
  "merge.waiver": 10,
  "merge.transaction": 30,
  "merge.held-landing": 12,
  "merge.landing-decision": 15,
  "closeout.operation": 15,
  "economics.restart": 20,
  "economics.budget-exhaustion": 8,
  "commit.telemetry": 260,
  "harness.telemetry": 220,
  "harness.telemetry.capture": 70,
  "harness.telemetry.step": 180,
  "harness.telemetry.baseline": 40,
};

const GROUP_EXTRA_WEIGHTS: Readonly<Record<string, number>> = {
  "blocker.question": 25,
  "blocker.answer": 15,
  document: 12,
  "state.salvage": 5,
};

const CHANGE_EXTRA_WEIGHTS: Readonly<Record<string, number>> = {
  document: 8,
  "state.salvage": 3,
  "outbox.effect": 6,
};

const DAY_SECONDS = 86_400;
const LEASE_RENEWAL_SECONDS = 30;
const DEFAULT_LEASE_LANES = 50;
const DEFAULT_LEASE_DAYS = 365;

export type LeaseYearOptions = {
  readonly lanes?: number;
  readonly days?: number;
  readonly intervalSeconds?: number;
  readonly heartbeatsPerRenewal?: number;
};

export type FixtureOptions = {
  readonly seed?: number;
  readonly records?: number;
  readonly changeStores?: number;
  readonly layout?: FixtureLayout;
  readonly identity?: FixtureIdentityMode;
  readonly leaseYear?: LeaseYearOptions;
  readonly reuseExisting?: boolean;
};

export type FixtureQuantiles = {
  readonly min: number;
  readonly p50: number;
  readonly p90: number;
  readonly p95: number;
  readonly p99: number;
  readonly max: number;
  readonly mean: number;
  readonly totalBytes: number;
};

export type KindStats = {
  readonly count: number;
  readonly minBytes: number;
  readonly maxBytes: number;
  readonly meanBytes: number;
  readonly totalBytes: number;
};

export type StorePlan = {
  readonly shard: string;
  readonly ref: string | null;
  readonly storeIndex: number;
  readonly totalRecords: number;
  readonly entries: readonly KindEntryPlan[];
  readonly fileRelativePath: string;
};

export type KindEntryPlan = {
  readonly kind: string;
  readonly profile: SizeProfileName;
  readonly route: "group" | "change" | "change-async";
  readonly count: number;
  readonly startSequence: number;
  readonly weight: number;
};

export type FixturePlan = {
  readonly seed: number;
  readonly requestedRecords: number;
  readonly totalRecords: number;
  readonly changeStores: number;
  readonly storeCount: number;
  readonly layout: FixtureLayout;
  readonly identity: FixtureIdentityMode;
  readonly leaseYear: {
    readonly lanes: number;
    readonly days: number;
    readonly intervalSeconds: number;
    readonly heartbeatsPerRenewal: number;
    readonly leaseRecords: number;
    readonly heartbeatRecords: number;
  } | null;
  readonly quantiles: FixtureQuantiles;
  readonly kindCounts: Readonly<Record<string, number>>;
  readonly kindStats: Readonly<Record<string, KindStats>>;
  readonly kindCaps: Readonly<Record<string, number>>;
  readonly stores: readonly StorePlan[];
  readonly sampleDigest: string;
};

export type FixtureStoreFile = {
  readonly shard: string;
  readonly path: string;
  readonly bytes: number;
  readonly records: number;
};

export type FixtureBuildResult = {
  readonly outDir: string;
  readonly plan: FixturePlan;
  readonly stores: readonly FixtureStoreFile[];
  readonly totalFileBytes: number;
  readonly manifestPath: string;
};

type Rng = () => number;

const mixSeed = (parts: readonly (string | number)[]): number => {
  let hash = 2166136261;
  const text = parts.join("|");
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash >>> 0;
};

const mulberry32 = (seed: number): Rng => {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
};

const logUniform = (min: number, max: number, unit: number): number =>
  Math.round(Math.exp(Math.log(min) + unit * (Math.log(max) - Math.log(min))));

const clampToCap = (bytes: number, kind: string): number => {
  const cap = KIND_CAP_BYTES[kind];
  return cap === undefined ? bytes : Math.min(cap, bytes);
};

/** Deterministic payload target size for one record. */
export const samplePayloadBytes = (
  kind: string,
  seed: number,
  shard: string,
  entryIndex: number,
  recordIndex: number,
): number => {
  const profile = KIND_PROFILE[kind] ?? "small";
  const rng = mulberry32(mixSeed([seed, shard, kind, entryIndex, recordIndex, "size"]));
  const selector = rng();
  const unit = rng();
  let bytes: number;
  switch (profile) {
    case "tiny":
      bytes = logUniform(320, 760, unit);
      break;
    case "small":
      bytes = logUniform(360, 1_800, unit);
      break;
    case "medium":
      bytes = logUniform(520, 5_200, unit);
      break;
    case "medium16":
      bytes =
        selector < 0.95
          ? logUniform(380, 2_000, unit)
          : selector < 0.995
            ? logUniform(2_000, 8_000, unit)
            : logUniform(8_000, 16_384, unit);
      break;
    case "large64":
      bytes =
        selector < 0.96
          ? logUniform(380, 4_000, unit)
          : selector < 0.995
            ? logUniform(4_000, 24_000, unit)
            : logUniform(24_000, 65_536, unit);
      break;
    case "merge256":
      bytes =
        selector < 0.975
          ? logUniform(520, 8_000, unit)
          : selector < 0.997
            ? logUniform(8_000, 65_536, unit)
            : logUniform(65_536, 262_144, unit);
      break;
    case "telemetry":
      bytes =
        selector < 0.93
          ? logUniform(360, 2_400, unit)
          : selector < 0.994
            ? logUniform(2_400, 16_000, unit)
            : logUniform(16_000, 131_072, unit);
      break;
    case "evidence":
      bytes =
        selector < 0.9
          ? logUniform(520, 4_000, unit)
          : selector < 0.985
            ? logUniform(4_000, 32_000, unit)
            : logUniform(32_000, 262_144, unit);
      break;
  }
  return clampToCap(Math.max(320, bytes), kind);
};

/** Delivered FNV-1a 64-bit checksum over UTF-8 bytes of canonical JSON. */
export const checksumOfPayloadJson = (json: string): string => {
  const PRIME_LO = 0x1b3;
  const PRIME_HI = 0x100;
  const FNV_OFFSET_BASIS = 14695981039346656037n;
  let low = Number(FNV_OFFSET_BASIS & 0xffffffffn);
  let high = Number((FNV_OFFSET_BASIS >> 32n) & 0xffffffffn);
  let ascii = true;
  for (let index = 0; index < json.length; index += 1) {
    const byte = json.charCodeAt(index);
    if (byte > 127) {
      ascii = false;
      break;
    }
    low = (low ^ byte) >>> 0;
    const a = low * PRIME_LO;
    const b = high * PRIME_LO + low * PRIME_HI;
    low = a >>> 0;
    high = (Math.floor(a / 4294967296) + b) >>> 0;
  }
  if (!ascii) {
    low = Number(FNV_OFFSET_BASIS & 0xffffffffn);
    high = Number((FNV_OFFSET_BASIS >> 32n) & 0xffffffffn);
    for (const byte of Buffer.from(json, "utf8")) {
      low = (low ^ byte) >>> 0;
      const a = low * PRIME_LO;
      const b = high * PRIME_LO + low * PRIME_HI;
      low = a >>> 0;
      high = (Math.floor(a / 4294967296) + b) >>> 0;
    }
  }
  return `${high.toString(16).padStart(8, "0")}${low.toString(16).padStart(8, "0")}`;
};

const makeFiller = (length: number, seed: number, shard: string, entryIndex: number, recordIndex: number): string => {
  if (length <= 0) return "";
  const tag = mixSeed([seed, shard, entryIndex, recordIndex]).toString(16).padStart(8, "0");
  const unit = `gh601-synthetic-payload-${tag}-0123456789abcdef-fedcba9876543210-`;
  return unit.repeat(Math.ceil(length / unit.length)).slice(0, length);
};

const kindPayloadFields = (kind: string, ref: string | null, recordIndex: number): Record<string, string | number> => {
  const lane = `lane-${String((recordIndex % 50) + 1).padStart(2, "0")}`;
  const common = { actor: "fixture-agent", lane };
  if (kind.startsWith("queue.") || kind.startsWith("dispatch.")) {
    return { ...common, queueState: "ready", attempt: (recordIndex % 7) + 1 };
  }
  if (kind.startsWith("audit.")) {
    return { ...common, action: "audit", outcome: "ok" };
  }
  if (kind.startsWith("blocker.")) {
    return { ...common, blockerId: `${ref ?? "repo"}-Q${recordIndex}`, audience: "owner" };
  }
  if (kind.startsWith("merge.") || kind === "closeout.operation") {
    return { ...common, gate: "quality-gates", verdict: "pass" };
  }
  if (kind.startsWith("retro.")) {
    return { ...common, level: "change", evidenceRef: `evidence-${recordIndex}` };
  }
  if (kind.startsWith("harness.telemetry") || kind === "commit.telemetry") {
    return { ...common, step: `PH-01-S0${(recordIndex % 5) + 1}`, status: "ok" };
  }
  if (kind === "document") {
    return { ...common, documentVersion: (recordIndex % 9) + 1 };
  }
  if (kind === "state.salvage") {
    return { ...common, tornPosition: (recordIndex % 11) + 1 };
  }
  return { ...common, phase: "delivery", status: "ok" };
};

/** Build the canonical payload JSON string for one record with an exact target byte size. */
export const buildPayloadJson = (
  kind: string,
  ref: string | null,
  sequence: number,
  recordIndex: number,
  targetBytes: number,
  seed: number,
  shard: string,
  entryIndex: number,
): string => {
  const base: Record<string, unknown> = {
    schemaId: "gh601.fixture.record.v1",
    kind,
    repository: "repo-gh601-fixture",
    changeRef: ref,
    sequence,
    recordIndex,
    ...kindPayloadFields(kind, ref, recordIndex),
  };
  const baseJson = JSON.stringify(base);
  const fillerOverhead = 12;
  const baseBytes = baseJson.length;
  if (baseBytes + fillerOverhead > targetBytes) {
    throw new Error(
      `fixture payload target ${targetBytes} is smaller than base ${baseBytes} for ${kind} record ${recordIndex}`,
    );
  }
  const fillerLength = targetBytes - baseBytes - fillerOverhead;
  const filler = makeFiller(fillerLength, seed, shard, entryIndex, recordIndex);
  return `${baseJson.slice(0, -1)},"detail":"${filler}"}`;
};

const keyForChange = (kind: string, ref: string, recordIndex: number): string => {
  switch (kind) {
    case "blocker.question":
      return `blockers.questions:${ref}-Q${recordIndex}`;
    case "blocker.answer":
      return `blockers.answers:${ref}-Q${recordIndex}`;
    case "phase.transition":
      return `phase.transitions:${ref}`;
    case "merge.gate-verification":
      return `merge.gate-verification:${recordIndex}:${ref}`;
    case "merge.waiver":
      return `merge.waiver:${recordIndex}:${ref}`;
    case "merge.transaction":
      return `merge.transaction:${recordIndex}:${ref}`;
    case "merge.held-landing":
      return `merge.held-landing:${recordIndex}:${ref}`;
    case "merge.landing-decision":
      return `merge.landing-decision:${recordIndex}:${ref}`;
    case "closeout.operation":
      return `closeout.operations:${recordIndex}:${ref}`;
    case "economics.restart":
      return `economics/${recordIndex}/${ref}`;
    case "economics.budget-exhaustion":
      return `economics/${recordIndex}/${ref}`;
    case "commit.telemetry":
      return `commit.telemetry:${ref}`;
    case "harness.telemetry":
      return `harness.telemetry:${ref}`;
    case "harness.telemetry.capture":
      return `harness.telemetry.capture:${recordIndex}:${ref}`;
    case "harness.telemetry.step":
      return `harness.telemetry.step:${recordIndex % 20}:${ref}`;
    case "harness.telemetry.baseline":
      return `harness.telemetry.baseline:${ref}`;
    default:
      return `${kind}:${recordIndex}:${ref}`;
  }
};

const keyForGroup = (kind: string, recordIndex: number): string => {
  if (kind === "blocker.question") return `blockers.questions:repo-Q${recordIndex}`;
  if (kind === "blocker.answer") return `blockers.answers:repo-Q${recordIndex}`;
  if (kind === "document") {
    const name = GROUP_DOCUMENT_NAMES[recordIndex % GROUP_DOCUMENT_NAMES.length] ?? GROUP_DOCUMENT_NAMES[0];
    return `document:${name}`;
  }
  if (kind === "state.salvage") return "state.salvage";
  if (kind === "queue.lease") return `queue.leases:lane-${String((recordIndex % 50) + 1).padStart(2, "0")}`;
  if (kind === "daemon.heartbeat")
    return `daemon.heartbeats:lane-${String((recordIndex % 50) + 1).padStart(2, "0")}`;
  if (kind === "dispatch.lane") return `dispatch.lanes:lane-${String((recordIndex % 50) + 1).padStart(2, "0")}`;
  if (kind === "daemon.instance") return `daemon.instances:slot-${recordIndex % 4}`;
  if (kind === "outbox.effect") return `outbox.effects:${recordIndex}`;
  if (kind === "command.receipt") return `command.receipt:${recordIndex}`;
  return `${kind}:${recordIndex}`;
};

const keyForChangeExtra = (kind: string, ref: string, recordIndex: number): string => {
  if (kind === "document") return `document:phase-state.${ref}.json`;
  if (kind === "state.salvage") return "state.salvage";
  if (kind === "outbox.effect") return `outbox.async:${ref}:effect-${recordIndex}`;
  return `${kind}:${recordIndex}:${ref}`;
};

type EntrySeed = {
  readonly kind: string;
  readonly profile: SizeProfileName;
  readonly weight: number;
  readonly route: "group" | "change" | "change-async";
};

const allocateCounts = (total: number, entries: readonly EntrySeed[]): number[] => {
  const weightSum = entries.reduce((sum, entry) => sum + entry.weight, 0);
  if (entries.length === 0) return [];
  if (total < entries.length) {
    throw new Error(`store record total ${total} is below its ${entries.length} kind entries`);
  }
  const counts = entries.map((entry) => Math.max(1, Math.floor((total * entry.weight) / weightSum)));
  let assigned = counts.reduce((sum, count) => sum + count, 0);
  if (assigned < total) {
    let largest = 0;
    for (let index = 1; index < counts.length; index += 1) {
      if ((counts[index] ?? 0) > (counts[largest] ?? 0)) largest = index;
    }
    counts[largest] = (counts[largest] ?? 0) + (total - assigned);
    assigned = total;
  } else if (assigned > total) {
    let excess = assigned - total;
    const order = counts
      .map((count, index) => ({ count, index }))
      .sort((left, right) => right.count - left.count || left.index - right.index);
    for (const candidate of order) {
      if (excess === 0) break;
      const current = counts[candidate.index] ?? 0;
      const removable = Math.min(current - 1, excess);
      if (removable <= 0) continue;
      counts[candidate.index] = current - removable;
      excess -= removable;
    }
    if (excess > 0) throw new Error(`could not allocate ${total} records across ${entries.length} entries`);
  }
  return counts;
};

const groupSeeds = (): readonly EntrySeed[] => [
  ...GROUP_SHARD_KINDS.map((kind) => ({
    kind,
    profile: KIND_PROFILE[kind] ?? "small",
    weight: GROUP_KIND_WEIGHTS[kind] ?? 1,
    route: "group" as const,
  })),
  ...Object.entries(GROUP_EXTRA_WEIGHTS).map(([kind, weight]) => ({
    kind,
    profile: KIND_PROFILE[kind] ?? "small",
    weight,
    route: "group" as const,
  })),
];

const changeSeeds = (): readonly EntrySeed[] => [
  ...CHANGE_SHARD_KINDS.map((kind) => ({
    kind,
    profile: KIND_PROFILE[kind] ?? "small",
    weight: CHANGE_KIND_WEIGHTS[kind] ?? 1,
    route: "change" as const,
  })),
  ...Object.entries(CHANGE_EXTRA_WEIGHTS).map(([kind, weight]) => ({
    kind,
    profile: KIND_PROFILE[kind] ?? "small",
    weight,
    route: kind === "outbox.effect" ? ("change-async" as const) : ("change" as const),
  })),
];

const buildStorePlans = (
  options: Required<Pick<FixtureOptions, "seed" | "records" | "changeStores">> & {
    leaseYear: Required<NonNullable<LeaseYearOptions>> | null;
  },
): readonly StorePlan[] => {
  const changeRefs = Array.from(
    { length: options.changeStores },
    (_, index) => `GH-${701 + index}`,
  );
  const groupTarget = Math.floor(options.records * GROUP_RECORD_SHARE);
  const remaining = options.records - groupTarget;
  const perChange = Math.floor(remaining / options.changeStores);
  const remainder = remaining - perChange * options.changeStores;

  const stores: StorePlan[] = [];
  const resolveEntries = (seeds: readonly EntrySeed[], total: number): readonly KindEntryPlan[] => {
    const counts = allocateCounts(total, seeds);
    let nextSequence = 1;
    return seeds.map((seed, index) => {
      const count = counts[index] ?? 0;
      const entry: KindEntryPlan = {
        kind: seed.kind,
        profile: seed.profile,
        route: seed.route,
        count,
        startSequence: nextSequence,
        weight: seed.weight,
      };
      nextSequence += count;
      return entry;
    });
  };

  const groupEntries = resolveEntries(groupSeeds(), groupTarget);
  const leaseYearData = options.leaseYear;
  const enrichedGroupEntries: KindEntryPlan[] = [...groupEntries];
  if (leaseYearData !== null) {
    const renewalsPerDay = Math.floor(DAY_SECONDS / leaseYearData.intervalSeconds);
    const leaseCount = leaseYearData.lanes * renewalsPerDay * leaseYearData.days;
    const heartbeatCount = leaseCount * leaseYearData.heartbeatsPerRenewal;
    let nextSequence = groupEntries.reduce((sum, entry) => sum + entry.count, 0) + 1;
    enrichedGroupEntries.push({
      kind: "queue.lease",
      profile: "tiny",
      route: "group",
      count: leaseCount,
      startSequence: nextSequence,
      weight: 1,
    });
    nextSequence += leaseCount;
    enrichedGroupEntries.push({
      kind: "daemon.heartbeat",
      profile: "tiny",
      route: "group",
      count: heartbeatCount,
      startSequence: nextSequence,
      weight: 1,
    });
  }
  stores.push({
    shard: "group",
    ref: null,
    storeIndex: 0,
    totalRecords: groupTarget + enrichedGroupEntries.slice(groupEntries.length).reduce((sum, entry) => sum + entry.count, 0),
    entries: enrichedGroupEntries,
    fileRelativePath: `${GROUP_STORE_DIRECTORY}/${STORE_FILE_NAME}`,
  });

  for (let changeIndex = 0; changeIndex < changeRefs.length; changeIndex += 1) {
    const ref = changeRefs[changeIndex];
    if (ref === undefined) continue;
    const storeTotal = perChange + (changeIndex < remainder ? 1 : 0);
    const entries = resolveEntries(changeSeeds(), storeTotal);
    stores.push({
      shard: ref,
      ref,
      storeIndex: changeIndex + 1,
      totalRecords: storeTotal,
      entries,
      fileRelativePath: `${CHANGES_DIRECTORY}/${ref}/${STORE_FILE_NAME}`,
    });
  }
  return stores;
};

const nearestRank = (sorted: Uint32Array, rank: number): number => {
  if (sorted.length === 0) return 0;
  const position = Math.max(0, Math.min(sorted.length - 1, Math.ceil((rank / 100) * sorted.length) - 1));
  return sorted[position] ?? 0;
};

const buildKeyFor = (
  store: StorePlan,
  entry: KindEntryPlan,
  recordIndex: number,
): string => {
  if (store.ref === null) return keyForGroup(entry.kind, recordIndex);
  return entry.route === "change-async"
    ? keyForChangeExtra(entry.kind, store.ref, recordIndex)
    : keyForChange(entry.kind, store.ref, recordIndex);
};

const sampleDigestOf = (seed: number, stores: readonly StorePlan[]): string => {
  const digest = createHash("sha256");
  for (const store of stores) {
    for (let entryIndex = 0; entryIndex < store.entries.length; entryIndex += 1) {
      const entry = store.entries[entryIndex];
      if (entry === undefined || entry.count === 0) continue;
      const sampleIndexes = entry.count > 1 ? [0, entry.count - 1] : [0];
      for (const recordIndex of sampleIndexes) {
        const sequence = entry.startSequence + recordIndex;
        const key = buildKeyFor(store, entry, recordIndex);
        const targetBytes = samplePayloadBytes(
          entry.kind,
          seed,
          store.shard,
          entryIndex,
          recordIndex,
        );
        const json = buildPayloadJson(
          entry.kind,
          store.ref,
          sequence,
          recordIndex,
          targetBytes,
          seed,
          store.shard,
          entryIndex,
        );
        const checksum = checksumOfPayloadJson(json);
        digest.update(`${store.shard}\n${entry.kind}\n${key}\n${sequence}\n${checksum}\n`);
      }
    }
  }
  return digest.digest("hex");
};

/** Compute the complete fixture plan: counts, size quantiles, per-kind stats and sample digest. */
export const planFixture = (options: FixtureOptions = {}): FixturePlan => {
  const seed = options.seed ?? DEFAULT_SEED;
  const requestedRecords = options.records ?? DEFAULT_RECORDS;
  const changeStores = options.changeStores ?? DEFAULT_CHANGE_STORES;
  const layout = options.layout ?? "rowid";
  const identity = options.identity ?? "plain";
  const leaseRaw = options.leaseYear;
  const leaseData =
    leaseRaw === undefined
      ? null
      : {
          lanes: leaseRaw.lanes ?? DEFAULT_LEASE_LANES,
          days: leaseRaw.days ?? DEFAULT_LEASE_DAYS,
          intervalSeconds: leaseRaw.intervalSeconds ?? LEASE_RENEWAL_SECONDS,
          heartbeatsPerRenewal: leaseRaw.heartbeatsPerRenewal ?? 1,
        };
  const stores = buildStorePlans({ seed, records: requestedRecords, changeStores, leaseYear: leaseData });
  const totalRecords = stores.reduce((sum, store) => sum + store.totalRecords, 0);
  const sizes = new Uint32Array(totalRecords);
  const kindStats = new Map<string, { count: number; min: number; max: number; total: number }>();
  let cursor = 0;
  let totalBytes = 0;
  for (const store of stores) {
    for (let entryIndex = 0; entryIndex < store.entries.length; entryIndex += 1) {
      const entry = store.entries[entryIndex];
      if (entry === undefined) continue;
      let stats = kindStats.get(entry.kind);
      if (stats === undefined) {
        stats = { count: 0, min: Number.POSITIVE_INFINITY, max: 0, total: 0 };
        kindStats.set(entry.kind, stats);
      }
      for (let recordIndex = 0; recordIndex < entry.count; recordIndex += 1) {
        const bytes = samplePayloadBytes(entry.kind, seed, store.shard, entryIndex, recordIndex);
        sizes[cursor] = bytes;
        cursor += 1;
        totalBytes += bytes;
        stats.count += 1;
        stats.min = Math.min(stats.min, bytes);
        stats.max = Math.max(stats.max, bytes);
        stats.total += bytes;
      }
    }
  }
  const sorted = sizes.slice().sort();
  const quantiles: FixtureQuantiles = {
    min: sorted[0] ?? 0,
    p50: nearestRank(sorted, 50),
    p90: nearestRank(sorted, 90),
    p95: nearestRank(sorted, 95),
    p99: nearestRank(sorted, 99),
    max: sorted[sorted.length - 1] ?? 0,
    mean: totalRecords === 0 ? 0 : Math.round(totalBytes / totalRecords),
    totalBytes,
  };
  const kindCounts: Record<string, number> = {};
  const kindStatsOutput: Record<string, KindStats> = {};
  for (const [kind, stats] of kindStats) {
    kindCounts[kind] = stats.count;
    kindStatsOutput[kind] = {
      count: stats.count,
      minBytes: stats.min === Number.POSITIVE_INFINITY ? 0 : stats.min,
      maxBytes: stats.max,
      meanBytes: stats.count === 0 ? 0 : Math.round(stats.total / stats.count),
      totalBytes: stats.total,
    };
  }
  const sampleDigest = options.records === 0 ? "" : sampleDigestOf(seed, stores);
  return {
    seed,
    requestedRecords,
    totalRecords,
    changeStores,
    storeCount: stores.length,
    layout,
    identity,
    leaseYear:
      leaseData === null
        ? null
        : {
            lanes: leaseData.lanes,
            days: leaseData.days,
            intervalSeconds: leaseData.intervalSeconds,
            heartbeatsPerRenewal: leaseData.heartbeatsPerRenewal,
            leaseRecords:
              leaseData.lanes *
              Math.floor(DAY_SECONDS / leaseData.intervalSeconds) *
              leaseData.days,
            heartbeatRecords:
              leaseData.lanes *
              Math.floor(DAY_SECONDS / leaseData.intervalSeconds) *
              leaseData.days *
              leaseData.heartbeatsPerRenewal,
          },
    quantiles,
    kindCounts,
    kindStats: kindStatsOutput,
    kindCaps: KIND_CAP_BYTES,
    stores,
    sampleDigest,
  };
};

const SCRATCH_ROOT = (): string => resolve(process.cwd(), "tmp", "tmpdir");

/** Refuse any fixture output path outside the git-ignored tmp/tmpdir scratch root. */
export const assertScratchOutput = (outDir: string): string => {
  const scratch = SCRATCH_ROOT();
  const resolved = resolve(outDir);
  const rel = relative(scratch, resolved);
  if (rel === "" || rel.startsWith("..") || rel.startsWith("/") || rel.includes(`..`)) {
    throw new Error(
      `fixture output must live under the git-ignored scratch root tmp/tmpdir (got relative ${rel})`,
    );
  }
  return resolved;
};

const schemaSql = (layout: FixtureLayout, identity: FixtureIdentityMode): readonly string[] => {
  const identityColumns =
    identity === "generated-indexed"
      ? ", repository TEXT GENERATED ALWAYS AS (json_extract(payload, '$.repository')) STORED, change_ref TEXT GENERATED ALWAYS AS (json_extract(payload, '$.changeRef')) STORED, kind_gen TEXT GENERATED ALWAYS AS (json_extract(payload, '$.kind')) STORED"
      : "";
  const statements: string[] = [];
  if (layout === "rowid") {
    statements.push(
      `CREATE TABLE records (id INTEGER PRIMARY KEY, sequence INTEGER NOT NULL, kind TEXT NOT NULL, key TEXT NOT NULL, checksum TEXT NOT NULL, payload TEXT NOT NULL${identityColumns})`,
      "CREATE UNIQUE INDEX ux_records_key_sequence ON records(key, sequence)",
    );
  } else {
    statements.push(
      `CREATE TABLE records (sequence INTEGER NOT NULL, kind TEXT NOT NULL, key TEXT NOT NULL, checksum TEXT NOT NULL, payload TEXT NOT NULL${identityColumns}, PRIMARY KEY (key, sequence)) WITHOUT ROWID`,
    );
  }
  if (identity === "generated-indexed") {
    statements.push(
      "CREATE INDEX idx_records_identity ON records(repository, change_ref, kind_gen, sequence)",
    );
  }
  return statements;
};

/** Expose the shared fixture schema SQL for the measurement harness. */
export const fixtureSchemaSql = (
  layout: FixtureLayout = "rowid",
  identity: FixtureIdentityMode = "plain",
): readonly string[] => schemaSql(layout, identity);

const manifestPathOf = (outDir: string): string => join(outDir, "manifest.json");

/** Read an existing fixture manifest, or undefined when absent or malformed. */
export const readFixtureManifest = (outDir: string): FixtureBuildResult | undefined => {
  const path = manifestPathOf(outDir);
  if (!existsSync(path)) return undefined;
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
    if (typeof parsed !== "object" || parsed === null) return undefined;
    const candidate = parsed as Partial<FixtureBuildResult>;
    if (typeof candidate.totalFileBytes !== "number" || !Array.isArray(candidate.stores)) return undefined;
    if (typeof candidate.plan !== "object" || candidate.plan === null) return undefined;
    return {
      outDir,
      plan: candidate.plan,
      stores: candidate.stores,
      totalFileBytes: candidate.totalFileBytes,
      manifestPath: path,
    };
  } catch {
    return undefined;
  }
};

export const optionsMatchPlan = (plan: FixturePlan, options: FixtureOptions): boolean => {
  const seed = options.seed ?? DEFAULT_SEED;
  const records = options.records ?? DEFAULT_RECORDS;
  const changeStores = options.changeStores ?? DEFAULT_CHANGE_STORES;
  const layout = options.layout ?? "rowid";
  const identity = options.identity ?? "plain";
  return (
    plan.seed === seed &&
    plan.requestedRecords === records &&
    plan.changeStores === changeStores &&
    plan.layout === layout &&
    plan.identity === identity &&
    (options.leaseYear === undefined
      ? plan.leaseYear === null
      : plan.leaseYear !== null &&
        plan.leaseYear.lanes === (options.leaseYear.lanes ?? DEFAULT_LEASE_LANES) &&
        plan.leaseYear.days === (options.leaseYear.days ?? DEFAULT_LEASE_DAYS) &&
        plan.leaseYear.intervalSeconds === (options.leaseYear.intervalSeconds ?? LEASE_RENEWAL_SECONDS) &&
        plan.leaseYear.heartbeatsPerRenewal === (options.leaseYear.heartbeatsPerRenewal ?? 1))
  );
};

/** Materialize the deterministic fixture under git-ignored tmp/tmpdir. */
export const buildFixture = (options: FixtureOptions & { readonly outDir: string }): FixtureBuildResult => {
  const outDir = assertScratchOutput(options.outDir);
  if (options.reuseExisting === true) {
    const existing = readFixtureManifest(outDir);
    if (existing !== undefined && optionsMatchPlan(existing.plan, options)) {
      return existing;
    }
  }
  const plan = planFixture(options);
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  const statements = schemaSql(plan.layout, plan.identity);
  const storeFiles: FixtureStoreFile[] = [];
  for (const store of plan.stores) {
    const dbPath = resolve(outDir, store.fileRelativePath);
    mkdirSync(dirname(dbPath), { recursive: true });
    const db = new Database(dbPath, { create: true });
    try {
      db.exec("PRAGMA page_size = 4096");
      db.exec("PRAGMA journal_mode = DELETE");
      db.exec("PRAGMA synchronous = OFF");
      db.exec("PRAGMA temp_store = MEMORY");
      for (const statement of statements) db.exec(statement);
      const insert = db.prepare(
        "INSERT INTO records (sequence, kind, key, checksum, payload) VALUES (?, ?, ?, ?, ?)",
      );
      db.exec("BEGIN");
      for (let entryIndex = 0; entryIndex < store.entries.length; entryIndex += 1) {
        const entry = store.entries[entryIndex];
        if (entry === undefined) continue;
        for (let recordIndex = 0; recordIndex < entry.count; recordIndex += 1) {
          const sequence = entry.startSequence + recordIndex;
          const key = buildKeyFor(store, entry, recordIndex);
          const targetBytes = samplePayloadBytes(
            entry.kind,
            plan.seed,
            store.shard,
            entryIndex,
            recordIndex,
          );
          const json = buildPayloadJson(
            entry.kind,
            store.ref,
            sequence,
            recordIndex,
            targetBytes,
            plan.seed,
            store.shard,
            entryIndex,
          );
          const checksum = checksumOfPayloadJson(json);
          insert.run(sequence, entry.kind, key, checksum, json);
        }
      }
      db.exec("COMMIT");
      db.exec("VACUUM");
    } finally {
      db.close();
    }
    const bytes = statSync(dbPath).size;
    storeFiles.push({ shard: store.shard, path: store.fileRelativePath, bytes, records: store.totalRecords });
  }
  const totalFileBytes = storeFiles.reduce((sum, file) => sum + file.bytes, 0);
  const manifestPath = manifestPathOf(outDir);
  const manifest = { outDir, plan, stores: storeFiles, totalFileBytes, manifestPath } satisfies FixtureBuildResult;
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  return manifest;
};

const parseArgs = (argv: readonly string[]): FixtureOptions & { outDir: string; printSummary: boolean } => {
  let outDir = resolve(SCRATCH_ROOT(), "gh601-fixture");
  let records = DEFAULT_RECORDS;
  let seed = DEFAULT_SEED;
  let layout: FixtureLayout = "rowid";
  let identity: FixtureIdentityMode = "plain";
  let leaseYear: LeaseYearOptions | undefined;
  let reuseExisting = false;
  let listKind = false;
  let printSummary = true;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const next = argv[index + 1];
    if (arg === "--out" && next !== undefined) {
      outDir = resolve(process.cwd(), next);
      index += 1;
    } else if (arg === "--records" && next !== undefined) {
      records = Number(next);
      index += 1;
    } else if (arg === "--seed" && next !== undefined) {
      seed = Number(next);
      index += 1;
    } else if (arg === "--layout" && next !== undefined) {
      layout = next === "without-rowid" ? "without-rowid" : "rowid";
      index += 1;
    } else if (arg === "--identity" && next !== undefined) {
      identity = next === "generated-indexed" ? "generated-indexed" : "plain";
      index += 1;
    } else if (arg === "--lease-year") {
      leaseYear = {};
    } else if (arg === "--reuse") {
      reuseExisting = true;
    } else if (arg === "--kinds") {
      listKind = true;
    } else if (arg === "--plan-only") {
      printSummary = true;
      listKind = false;
    }
  }
  if (listKind) {
    process.stdout.write(`${JSON.stringify({ changeKinds: CHANGE_SHARD_KINDS, groupKinds: GROUP_SHARD_KINDS, all: DELIVERED_KINDS, caps: KIND_CAP_BYTES, profile: KIND_PROFILE }, null, 2)}\n`);
    process.exit(0);
  }
  const base: FixtureOptions & { outDir: string; printSummary: boolean } = {
    outDir,
    records,
    seed,
    layout,
    identity,
    reuseExisting,
    printSummary,
  };
  return leaseYear === undefined ? base : { ...base, leaseYear };
};

if (import.meta.main) {
  const argv = process.argv.slice(2);
  if (argv.includes("--plan")) {
    const options = parseArgs(argv);
    const plan = planFixture(options);
    process.stdout.write(`${JSON.stringify(plan, null, 2)}\n`);
  } else {
    const options = parseArgs(argv);
    const result = buildFixture(options);
    if (options.printSummary) {
      const summary = {
        outDir: result.outDir,
        storeCount: result.plan.storeCount,
        totalRecords: result.plan.totalRecords,
        quantiles: result.plan.quantiles,
        sampleDigest: result.plan.sampleDigest,
        totalFileBytes: result.totalFileBytes,
        stores: result.stores.map((store) => ({ shard: store.shard, records: store.records, bytes: store.bytes })),
      };
      process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
    }
  }
}

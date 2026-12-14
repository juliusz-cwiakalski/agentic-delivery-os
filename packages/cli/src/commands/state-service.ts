/**
 * The `state service` verb handlers (GH-489 API-5; AC-09, AC-11, AC-13, AC-16).
 *
 * `state service start --foreground` runs the resident service, `stop` releases
 * it cleanly, `status` reports liveness and the served shard sequences, `stats`
 * reports the named telemetry, and `migrate` loads and snapshots the existing
 * ledger idempotently. The handlers shape the already-composed verdict; every
 * runtime concern (lock, socket, ledger, snapshot, clock) is injected.
 */

/** The foreground start verdict. */
export type StateServiceStartData = {
  readonly running: boolean;
  readonly pid: number;
  readonly root: string;
  readonly socket: string;
  readonly shards: readonly { readonly root: string; readonly seq: number }[];
};

/** The stop verdict. */
export type StateServiceStopData = {
  readonly result: "stopped" | "noop";
  readonly pid?: number;
};

/** One named condition with the exact command that fixes it (GH-518 DEC-04). */
export type StateServiceCondition =
  | { readonly state: "running" | "migrated" }
  | { readonly state: "not-running"; readonly next: string }
  | { readonly state: "not-migrated"; readonly next: string };

/** The status verdict: liveness, the holder, the served shards and the guidance. */
export type StateServiceStatusData = {
  readonly running: boolean;
  readonly root: string;
  readonly socket: string;
  readonly shards: readonly { readonly root: string; readonly seq: number }[];
  readonly pid?: number;
  readonly lockToken?: string;
  /** The one service line: running, or not-running beside its fixing command. */
  readonly service: StateServiceCondition;
  /** The one shard line: migrated, or not-migrated beside its fixing command. */
  readonly shard: StateServiceCondition;
};

/**
 * The `ensure` verdict (GH-518 API-5): the composed migration's data plus the
 * two status lines. `started` is always false — ensure never starts the
 * resident service.
 */
export type StateServiceEnsureData = StateServiceMigrateData & {
  readonly service: StateServiceCondition;
  readonly shard: StateServiceCondition;
  readonly started: false;
};

/** The stats verdict: the five named telemetry facts plus their source. */
export type StateServiceStatsData = {
  readonly queueDepth: number;
  readonly fsyncLatencyMs: number;
  readonly appendRatePerSec: number;
  readonly clientWaitMs: number;
  readonly snapshotCadenceFrames: number;
  readonly source: "live" | "artifact" | "unavailable";
};

/** The migration verdict. */
export type StateServiceMigrateData = {
  readonly root: string;
  readonly snapshot: string;
  readonly seq: number;
  readonly byteOffset: number;
  readonly records: number;
  readonly snapshotsWritten: number;
  readonly alreadyFresh: boolean;
  readonly result: "migrated" | "already-current" | "dry-run";
};

type Failure = {
  readonly error: { readonly kind: string; readonly code: string; readonly summary?: string };
};

type Result<T> = { readonly data: T } | Failure;

/** The injected `state service` runtime the handlers call. */
export type StateServiceCommandRuntime = {
  readonly start: (input: {
    readonly foreground: boolean;
  }) => Promise<Result<StateServiceStartData>>;
  readonly stop: () => Promise<Result<StateServiceStopData>>;
  readonly status: () => Promise<Result<StateServiceStatusData>>;
  readonly stats: () => Promise<Result<StateServiceStatsData>>;
  readonly migrate: (input: {
    readonly dryRun: boolean;
  }) => Promise<Result<StateServiceMigrateData>>;
  /**
   * The idempotent activation (GH-518 API-5): the composed migration plus the
   * status verdict, without ever starting the resident service.
   */
  readonly ensure: (input: { readonly dryRun: boolean }) => Promise<Result<StateServiceEnsureData>>;
};

const invocationFailure = (summary: string): Failure => ({
  error: { kind: "fallback", code: "fallback.invocation", summary },
});

const renderShard = (shard: { readonly root: string; readonly seq: number }): string =>
  `${shard.root} seq=${shard.seq}`;

const renderStart = (data: StateServiceStartData): string =>
  [
    `result=${data.running ? "running" : "stopped"}`,
    `pid=${data.pid}`,
    `root=${data.root}`,
    `socket=${data.socket}`,
    `shards=${data.shards.map((shard) => renderShard(shard)).join(",") || "none"}`,
  ].join("\n");

const renderStats = (data: StateServiceStatsData): string =>
  [
    `source=${data.source}`,
    `queue_depth=${data.queueDepth}`,
    `fsync_latency_ms=${data.fsyncLatencyMs}`,
    `append_rate_per_sec=${data.appendRatePerSec}`,
    `client_wait_ms=${data.clientWaitMs}`,
    `snapshot_cadence_frames=${data.snapshotCadenceFrames}`,
  ].join("\n");

/**
 * One condition line: the state, its fixing command when it needs one, and the
 * served shards when the service is running.
 */
const renderCondition = (
  kind: "running" | "shards" | "service",
  condition: StateServiceCondition,
  shards: readonly { readonly root: string; readonly seq: number }[],
): string => {
  const next = "next" in condition ? ` next=${condition.next}` : "";
  const served =
    kind === "shards" && shards.length > 0 ? ` ${shards.map(renderShard).join(",")}` : "";
  return `${kind}=${condition.state}${next}${served}`;
};

const renderStatus = (data: StateServiceStatusData): string => {
  const next = "next" in data.service ? ` next=${data.service.next}` : "";
  return [
    `running=${String(data.running)}${next}`,
    `root=${data.root}`,
    `socket=${data.socket}`,
    ...(data.pid === undefined ? [] : [`pid=${data.pid}`]),
    renderCondition("shards", data.shard, data.shards),
  ].join("\n");
};

/**
 * Handle one `state service <verb>` invocation over the injected runtime. The
 * state command family delegates here from its own handler.
 */
export const runStateServiceCommand = async (
  runtime: StateServiceCommandRuntime | undefined,
  flags: Readonly<Record<string, string | true>>,
  positionals: readonly string[],
): Promise<Record<string, unknown>> => {
  const verb = positionals[1];
  if (runtime === undefined) {
    return invocationFailure("the state service runtime is not configured");
  }
  switch (verb) {
    case "start": {
      const result = await runtime.start({ foreground: flags["--foreground"] === true });
      if ("error" in result) return result;
      return { data: { arm: "state", verb: "service-start", ...result.data } };
    }
    case "stop": {
      const result = await runtime.stop();
      if ("error" in result) return result;
      return { data: { arm: "state", verb: "service-stop", ...result.data } };
    }
    case "status": {
      const result = await runtime.status();
      if ("error" in result) return result;
      return { data: { arm: "state", verb: "service-status", ...result.data } };
    }
    case "stats": {
      const result = await runtime.stats();
      if ("error" in result) return result;
      return { data: { arm: "state", verb: "service-stats", ...result.data } };
    }
    case "migrate": {
      const result = await runtime.migrate({ dryRun: flags["--dry-run"] === true });
      if ("error" in result) return result;
      return { data: { arm: "state", verb: "service-migrate", ...result.data } };
    }
    case "ensure": {
      const result = await runtime.ensure({ dryRun: flags["--dry-run"] === true });
      if ("error" in result) return result;
      return { data: { arm: "state", verb: "service-ensure", ...result.data } };
    }
    default:
      return invocationFailure(
        "state service requires: start, stop, status, stats, migrate, ensure",
      );
  }
};

/** Render the human `state service` verdict for the state command surface. */
export const renderStateServiceHuman = (data: unknown): string | undefined => {
  if (typeof data !== "object" || data === null) return undefined;
  switch ((data as { readonly verb?: unknown }).verb) {
    case "service-start":
      return renderStart(data as StateServiceStartData);
    case "service-status":
      return renderStatus(data as StateServiceStatusData);
    case "service-stats":
      return renderStats(data as StateServiceStatsData);
    case "service-stop": {
      const stop = data as StateServiceStopData;
      return [`result=${stop.result}`, ...(stop.pid === undefined ? [] : [`pid=${stop.pid}`])].join(
        "\n",
      );
    }
    case "service-ensure": {
      const ensure = data as StateServiceEnsureData;
      return [
        `result=${ensure.result}`,
        `seq=${ensure.seq}`,
        `byte_offset=${ensure.byteOffset}`,
        `records=${ensure.records}`,
        `snapshots_written=${ensure.snapshotsWritten}`,
        `already_fresh=${String(ensure.alreadyFresh)}`,
        renderCondition("service", ensure.service, []),
        renderCondition("shards", ensure.shard, []),
        "started=false",
      ].join("\n");
    }
    case "service-migrate": {
      const migrate = data as StateServiceMigrateData;
      return [
        `result=${migrate.result}`,
        `seq=${migrate.seq}`,
        `byte_offset=${migrate.byteOffset}`,
        `records=${migrate.records}`,
        `snapshots_written=${migrate.snapshotsWritten}`,
        `already_fresh=${String(migrate.alreadyFresh)}`,
      ].join("\n");
    }
    default:
      return undefined;
  }
};

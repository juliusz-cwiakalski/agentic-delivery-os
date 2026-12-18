/**
 * The `install status` payload assembly (F-7, F-8; DM-4, Appendix D).
 *
 * The payload is derived and never persisted: the running identity, the
 * installed record's identity and condition, the slot's identity and condition,
 * the target-stability finding as data, the state-format verdict, and the
 * managed PATH block. Field and line order are deterministic for a given
 * machine state.
 */
import {
  INSTALL_STATUS_SCHEMA,
  type InstallArtifactIdentity,
  type InstallDefinitionsCondition,
  type InstallDefinitionsStatusGroup,
  type InstallPathBlockRecord,
  type InstallRecord,
  type InstallRecordState,
  type InstallRunningIdentity,
  type InstallSlotReport,
  type InstallSlotState,
  type InstallStateFormatVerdict,
  type InstallStatusPayload,
  type InstallTargetStability,
} from "../contracts/install.js";
import {
  installDefinitionsEntriesOf,
  installDefinitionsEntryNames,
  installDefinitionsRollupDigest,
} from "./install-record.js";

/** The running identity group, with the artifact's declared path beside it. */
export const runningIdentityOf = (input: {
  readonly identity: InstallArtifactIdentity;
  readonly artifactPath: string;
}): InstallRunningIdentity => ({
  version: input.identity.version,
  commit: input.identity.commit,
  builtAt: input.identity.builtAt,
  dirty: input.identity.dirty,
  channel: input.identity.channel,
  artifactPath: input.artifactPath,
});

/** The identity fields a record repeats, without its provenance or timestamps. */
export const identityOfRecord = (record: InstallRecord): InstallArtifactIdentity => ({
  version: record.version,
  commit: record.commit,
  builtAt: record.builtAt,
  dirty: record.dirty,
  channel: record.channel,
});

/**
 * The destination facts one status read supplies (GH-415 DM-4).
 *
 * Every value arrives already read: the domain performs no I/O, so the
 * `install status` handler supplies the listing, the per-name digests (keyed
 * `agents/<basename>` / `commands/<basename>`), and the entry kinds.
 */
export type InstallDefinitionsDestinationRead = {
  readonly destination: string;
  readonly agentsDirectory: string;
  readonly commandsDirectory: string;
  readonly listedAgents: readonly string[];
  readonly listedCommands: readonly string[];
  readonly digests: Readonly<Record<string, string | undefined>>;
  readonly kinds?: Readonly<Record<string, "file" | "symlink" | "directory" | "other">>;
  /** True when an explicit override resolved outside the operator's home. */
  readonly outsideHome?: boolean;
};

/** The one remedy a non-`current` condition names: the update command (DM-4). */
export const definitionsStatusRemedyOf = (invokedIdentity: string): string =>
  `run \`${invokedIdentity} install\` from the build at the running revision; when no ` +
  "definitions source is available to the installed binary, bootstrap with " +
  "`scripts/install.sh --global` from a clone, then rebuild and install";

/**
 * Compute the definitions condition, in the declared order (GH-415 DM-4, §5.1.6).
 *
 * `absent` is decided before the digest comparison, so an emptied destination is
 * never reported `modified`; a record with no readable group is `unknown` when
 * the destination holds markdown and `absent` when it holds none. `current`
 * requires both a readable group and a matching rollup digest over the recorded
 * names, so a hand edit is reported rather than smoothed over.
 */
export const definitionsConditionOf = (input: {
  readonly record: InstallRecord | undefined;
  readonly running: InstallArtifactIdentity;
  readonly destination: InstallDefinitionsDestinationRead;
  readonly invokedIdentity: string;
}): InstallDefinitionsStatusGroup => {
  const group = input.record?.definitions;
  const destination = input.destination;
  const runningRevision = { commit: input.running.commit, dirty: input.running.dirty };
  const listed = new Set<string>([
    ...destination.listedAgents.map((name) => `agents/${name}`),
    ...destination.listedCommands.map((name) => `commands/${name}`),
  ]);
  const remedy = definitionsStatusRemedyOf(input.invokedIdentity);
  const base = {
    recordedRevision: group?.revision ?? null,
    runningRevision,
    destination: destination.destination,
    agentsDirectory: destination.agentsDirectory,
    commandsDirectory: destination.commandsDirectory,
    agents: group?.agents.length ?? destination.listedAgents.length,
    commands: group?.commands.length ?? destination.listedCommands.length,
    ...(destination.outsideHome === true ? { outsideHome: true } : {}),
  };
  if (group === undefined) {
    const condition: InstallDefinitionsCondition = listed.size === 0 ? "absent" : "unknown";
    return { condition, ...base, remedy };
  }
  const names = installDefinitionsEntryNames(group);
  if (!names.some((name) => listed.has(name))) {
    return { condition: "absent", ...base, remedy };
  }
  if (
    group.revision.commit !== runningRevision.commit ||
    group.revision.dirty !== runningRevision.dirty
  ) {
    return { condition: "stale", ...base, remedy };
  }
  const blocked = names.filter((name) => {
    const kind = destination.kinds?.[name];
    return kind === "symlink" || kind === "directory";
  });
  const missing = names.filter((name) => !listed.has(name));
  const entries = installDefinitionsEntriesOf({
    agents: group.agents,
    commands: group.commands,
    digestOf: (name) => destination.digests[name],
  });
  if (missing.length > 0 || installDefinitionsRollupDigest(entries) !== group.digest) {
    return {
      condition: "modified",
      ...base,
      ...(missing.length === 0 ? {} : { differing: missing }),
      ...(blocked.length === 0 ? {} : { blocked }),
      remedy,
    };
  }
  return {
    condition: "current",
    ...base,
    ...(blocked.length === 0 ? {} : { blocked }),
  };
};

/**
 * The record condition, decided against the RUNNING identity (DM-4).
 *
 * A readable record whose identity disagrees with the running artifact is
 * `record-stale`; this comparison never reads the destination's bytes, so a
 * candidate-artifact invocation truthfully reports `record-stale` before it has
 * installed itself.
 */
export const recordStateOf = (input: {
  readonly record: InstallRecord | undefined;
  readonly readable: boolean;
  readonly running: InstallArtifactIdentity;
}): InstallRecordState => {
  if (input.record === undefined) return input.readable ? "absent" : "unreadable";
  const record = input.record;
  const running = input.running;
  return record.version === running.version &&
    record.commit === running.commit &&
    record.builtAt === running.builtAt &&
    record.dirty === running.dirty &&
    record.channel === running.channel
    ? "current"
    : "record-stale";
};

/** The slot condition, with its identity only when the record names one. */
export const slotReportOf = (input: {
  readonly path: string;
  readonly state: InstallSlotState;
  readonly identity?: InstallArtifactIdentity;
}): InstallSlotReport => ({
  path: input.path,
  state: input.state,
  ...(input.identity === undefined ? {} : { identity: input.identity }),
});

/** Assemble the `install.status.v1` payload in its declared field order. */
export const assembleInstallStatus = (input: {
  readonly running: InstallRunningIdentity;
  readonly record: InstallRecord | undefined;
  readonly recordState: InstallRecordState;
  readonly recordPath: string;
  readonly slot: InstallSlotReport;
  readonly targetStability: InstallTargetStability;
  readonly stateFormat?: InstallStateFormatVerdict;
  readonly pathBlock?: InstallPathBlockRecord;
  readonly definitions?: InstallDefinitionsStatusGroup;
  readonly service?: {
    readonly state: "running" | "not-running";
    readonly next?: string;
    readonly pid?: number;
  };
  readonly shard?: {
    readonly state: "migrated" | "not-migrated";
    readonly next?: string;
  };
}): InstallStatusPayload => ({
  schemaVersion: INSTALL_STATUS_SCHEMA,
  running: input.running,
  installed: input.record === undefined ? null : identityOfRecord(input.record),
  recordState: input.recordState,
  recordPath: input.recordPath,
  rollback: input.slot,
  targetStability: input.targetStability,
  ...(input.stateFormat === undefined ? {} : { stateFormat: input.stateFormat }),
  pathBlock: input.pathBlock ?? null,
  ...(input.definitions === undefined ? {} : { definitions: input.definitions }),
  ...(input.service === undefined ? {} : { service: input.service }),
  ...(input.shard === undefined ? {} : { shard: input.shard }),
});

/**
 * The install record (F-8; DM-2, DEC-13).
 *
 * One record at `<config root>/install.json` under `install.record.v1`. One
 * shape, one reader tolerance (`absent`, `unreadable`, `record`), and no secret
 * field: every consumer tolerates an absent or damaged record without throwing,
 * and a record that cannot be parsed is reported unreadable rather than guessed.
 */
import {
  INSTALL_LAUNCHER_DISPOSITIONS,
  INSTALL_PROVENANCE_STATES,
  INSTALL_RECORD_SCHEMA,
  type InstallArtifactIdentity,
  type InstallDefinitionsFileEntry,
  type InstallDefinitionsRecordGroup,
  type InstallDefinitionsRevision,
  type InstallLauncherDisposition,
  type InstallPathBlockRecord,
  type InstallProvenance,
  type InstallRecord,
} from "../contracts/install.js";
import { sha256Hex } from "./sha256.js";

/** A tolerant record read. */
export type InstallRecordRead =
  | { readonly kind: "absent" }
  | { readonly kind: "unreadable"; readonly reason: string }
  | { readonly kind: "record"; readonly record: InstallRecord };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isText = (value: unknown): value is string => typeof value === "string" && value.length > 0;

const identityFrom = (value: unknown): InstallArtifactIdentity | undefined => {
  if (!isRecord(value)) return undefined;
  if (
    !isText(value.version) ||
    !isText(value.commit) ||
    !isText(value.builtAt) ||
    typeof value.dirty !== "boolean" ||
    !isText(value.channel)
  ) {
    return undefined;
  }
  return {
    version: value.version,
    commit: value.commit,
    builtAt: value.builtAt,
    dirty: value.dirty,
    channel: value.channel,
  };
};

const pathBlockFrom = (value: unknown): InstallPathBlockRecord | undefined => {
  if (!isRecord(value)) return undefined;
  return isText(value.file) && isText(value.marker)
    ? { file: value.file, marker: value.marker }
    : undefined;
};

const definitionsRevisionFrom = (value: unknown): InstallDefinitionsRevision | undefined => {
  if (!isRecord(value)) return undefined;
  return isText(value.commit) && typeof value.dirty === "boolean"
    ? { commit: value.commit, dirty: value.dirty }
    : undefined;
};

const nameListFrom = (value: unknown): readonly string[] | undefined => {
  if (!Array.isArray(value) || !value.every((entry) => typeof entry === "string")) return undefined;
  return [...(value as readonly string[])].sort((left, right) =>
    left < right ? -1 : left > right ? 1 : 0,
  );
};

/**
 * The optional definitions group, read tolerantly (GH-415 DM-3, A-6).
 *
 * A group that is absent or malformed is reported as absent: the record itself
 * never fails because of it, and the status surface reports `unknown` instead
 * of claiming a set it cannot read.
 */
const definitionsFrom = (value: unknown): InstallDefinitionsRecordGroup | undefined => {
  if (!isRecord(value)) return undefined;
  const revision = definitionsRevisionFrom(value.revision);
  const agents = nameListFrom(value.agents);
  const commands = nameListFrom(value.commands);
  if (
    revision === undefined ||
    agents === undefined ||
    commands === undefined ||
    !isText(value.digest) ||
    !isText(value.installedAt)
  ) {
    return undefined;
  }
  return { revision, agents, commands, digest: value.digest, installedAt: value.installedAt };
};

/** The sorted `subdirectory/basename` names one recorded group covers. */
export const installDefinitionsEntryNames = (
  group: InstallDefinitionsRecordGroup,
): readonly string[] =>
  [
    ...group.agents.map((name) => `agents/${name}`),
    ...group.commands.map((name) => `commands/${name}`),
  ].sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));

/**
 * The rollup digest over the sorted `name` and per-file digest pairs (DM-3).
 *
 * Pure and destination-only: it takes names and digests, never a source path,
 * so a source-derived digest cannot satisfy it. A name with no readable
 * destination file is encoded as the empty digest, which no recorded hex can
 * equal.
 */
export const installDefinitionsRollupDigest = (
  entries: readonly InstallDefinitionsFileEntry[],
): string => {
  const sorted = [...entries].sort((left, right) =>
    left.name < right.name ? -1 : left.name > right.name ? 1 : 0,
  );
  return sha256Hex(sorted.map((entry) => `${entry.name}\n${entry.digest}\n`).join(""));
};

/** The entries for one set, from a per-name destination digest read. */
export const installDefinitionsEntriesOf = (input: {
  readonly agents: readonly string[];
  readonly commands: readonly string[];
  readonly digestOf: (name: string) => string | undefined;
}): readonly InstallDefinitionsFileEntry[] => [
  ...input.agents.map((name) => ({
    name: `agents/${name}`,
    digest: input.digestOf(`agents/${name}`) ?? "",
  })),
  ...input.commands.map((name) => ({
    name: `commands/${name}`,
    digest: input.digestOf(`commands/${name}`) ?? "",
  })),
];

/**
 * Parse one record text tolerantly.
 *
 * Every required field must be present and well-formed; an identity field that
 * cannot be read makes the record unreadable, never half-populated. The four
 * legitimately absent fields (source checkout, previous slot, launcher detail,
 * PATH block) may be omitted.
 */
export const parseInstallRecord = (text: string): InstallRecordRead => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    return { kind: "unreadable", reason: "the record is not valid JSON" };
  }
  if (!isRecord(parsed)) return { kind: "unreadable", reason: "the record is not an object" };
  if (parsed.schemaVersion !== INSTALL_RECORD_SCHEMA) {
    return { kind: "unreadable", reason: "the record carries no install.record.v1 schema" };
  }
  if (
    !isText(parsed.version) ||
    !isText(parsed.commit) ||
    !isText(parsed.builtAt) ||
    typeof parsed.dirty !== "boolean" ||
    !isText(parsed.channel)
  ) {
    return { kind: "unreadable", reason: "the record's identity fields are incomplete" };
  }
  if (!isText(parsed.stateSchemaVersion)) {
    return { kind: "unreadable", reason: "the record names no accepted state format" };
  }
  if (!(INSTALL_PROVENANCE_STATES as readonly unknown[]).includes(parsed.provenance)) {
    return { kind: "unreadable", reason: "the record's provenance is not declared" };
  }
  if (!isText(parsed.installedAt)) {
    return { kind: "unreadable", reason: "the record carries no install instant" };
  }
  if (!(INSTALL_LAUNCHER_DISPOSITIONS as readonly unknown[]).includes(parsed.launcherDisposition)) {
    return { kind: "unreadable", reason: "the record's launcher disposition is not declared" };
  }
  const previous = parsed.previous === undefined ? undefined : identityFrom(parsed.previous);
  if (parsed.previous !== undefined && previous === undefined) {
    return { kind: "unreadable", reason: "the record's previous identity is incomplete" };
  }
  const pathBlock = parsed.pathBlock === undefined ? undefined : pathBlockFrom(parsed.pathBlock);
  if (parsed.pathBlock !== undefined && pathBlock === undefined) {
    return { kind: "unreadable", reason: "the record's PATH block is incomplete" };
  }
  if (parsed.sourceCheckout !== undefined && !isText(parsed.sourceCheckout)) {
    return { kind: "unreadable", reason: "the record's source checkout is not a path" };
  }
  const definitions =
    parsed.definitions === undefined ? undefined : definitionsFrom(parsed.definitions);
  return {
    kind: "record",
    record: {
      schemaVersion: INSTALL_RECORD_SCHEMA,
      version: parsed.version,
      commit: parsed.commit,
      builtAt: parsed.builtAt,
      dirty: parsed.dirty,
      channel: parsed.channel,
      stateSchemaVersion: parsed.stateSchemaVersion,
      ...(parsed.sourceCheckout === undefined
        ? {}
        : { sourceCheckout: parsed.sourceCheckout as string }),
      provenance: parsed.provenance as InstallProvenance,
      installedAt: parsed.installedAt,
      ...(previous === undefined ? {} : { previous }),
      launcherDisposition: parsed.launcherDisposition as InstallLauncherDisposition,
      ...(parsed.launcherDetail === undefined
        ? {}
        : { launcherDetail: String(parsed.launcherDetail) }),
      ...(pathBlock === undefined ? {} : { pathBlock }),
      ...(definitions === undefined ? {} : { definitions }),
    },
  };
};

/** Render the record deterministically, one JSON object and one newline. */
export const serializeInstallRecord = (record: InstallRecord): string =>
  `${JSON.stringify(
    {
      schemaVersion: record.schemaVersion,
      version: record.version,
      commit: record.commit,
      builtAt: record.builtAt,
      dirty: record.dirty,
      channel: record.channel,
      stateSchemaVersion: record.stateSchemaVersion,
      ...(record.sourceCheckout === undefined ? {} : { sourceCheckout: record.sourceCheckout }),
      provenance: record.provenance,
      installedAt: record.installedAt,
      ...(record.previous === undefined ? {} : { previous: record.previous }),
      launcherDisposition: record.launcherDisposition,
      ...(record.launcherDetail === undefined ? {} : { launcherDetail: record.launcherDetail }),
      ...(record.pathBlock === undefined ? {} : { pathBlock: record.pathBlock }),
      ...(record.definitions === undefined ? {} : { definitions: record.definitions }),
    },
    null,
    2,
  )}\n`;

/** Read a record from the file port; an absent path is the `absent` state. */
export const readInstallRecord = (input: {
  readonly exists: (path: string) => boolean;
  readonly readText: (path: string) => string | undefined;
  readonly path: string;
}): InstallRecordRead => {
  if (!input.exists(input.path)) return { kind: "absent" };
  const text = input.readText(input.path);
  if (text === undefined) return { kind: "unreadable", reason: "the record cannot be read" };
  return parseInstallRecord(text);
};

/** The record a successful replacing install writes, from its declared facts. */
export const buildInstallRecord = (input: {
  readonly identity: InstallArtifactIdentity;
  readonly stateSchemaVersion: string;
  readonly sourceCheckout?: string;
  readonly provenance: InstallProvenance;
  readonly installedAt: string;
  readonly previous?: InstallArtifactIdentity;
  readonly launcherDisposition: InstallLauncherDisposition;
  readonly launcherDetail?: string;
  readonly pathBlock?: InstallPathBlockRecord;
  readonly definitions?: InstallDefinitionsRecordGroup;
}): InstallRecord => ({
  schemaVersion: INSTALL_RECORD_SCHEMA,
  version: input.identity.version,
  commit: input.identity.commit,
  builtAt: input.identity.builtAt,
  dirty: input.identity.dirty,
  channel: input.identity.channel,
  stateSchemaVersion: input.stateSchemaVersion,
  ...(input.sourceCheckout === undefined ? {} : { sourceCheckout: input.sourceCheckout }),
  provenance: input.provenance,
  installedAt: input.installedAt,
  ...(input.previous === undefined ? {} : { previous: input.previous }),
  launcherDisposition: input.launcherDisposition,
  ...(input.launcherDetail === undefined ? {} : { launcherDetail: input.launcherDetail }),
  ...(input.pathBlock === undefined ? {} : { pathBlock: input.pathBlock }),
  ...(input.definitions === undefined ? {} : { definitions: input.definitions }),
});

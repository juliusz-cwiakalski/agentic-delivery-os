/**
 * The record pair fixture (GH-415 F15, DM-3).
 *
 * One record without the definitions group (an older binary's field set) and one
 * with it, both written as plain `install.record.v1` JSON. The pair proves the
 * reader tolerates the group's absence and its presence in both directions.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

import type {
  InstallArtifactIdentity,
  InstallDefinitionsRecordGroup,
} from "../../../../packages/core/src/contracts/install";

export type RecordFixtureInput = {
  readonly path: string;
  readonly identity: InstallArtifactIdentity;
  readonly installedAt?: string;
  readonly sourceCheckout?: string;
  readonly definitions?: InstallDefinitionsRecordGroup;
  readonly previous?: InstallArtifactIdentity;
};

const identityText = (identity: InstallArtifactIdentity): Record<string, unknown> => ({
  version: identity.version,
  commit: identity.commit,
  builtAt: identity.builtAt,
  dirty: identity.dirty,
  channel: identity.channel,
});

/** Write one `install.record.v1` record at `path` and answer its JSON. */
export const writeDefinitionsRecord = (input: RecordFixtureInput): Record<string, unknown> => {
  const record = {
    schemaVersion: "install.record.v1",
    ...identityText(input.identity),
    stateSchemaVersion: "delivery.state.v1",
    ...(input.sourceCheckout === undefined ? {} : { sourceCheckout: input.sourceCheckout }),
    provenance: "verified",
    installedAt: input.installedAt ?? "2026-12-03T10:00:00.000Z",
    ...(input.previous === undefined ? {} : { previous: identityText(input.previous) }),
    launcherDisposition: "none",
    ...(input.definitions === undefined ? {} : { definitions: input.definitions }),
  };
  mkdirSync(dirname(input.path), { recursive: true });
  writeFileSync(input.path, `${JSON.stringify(record, null, 2)}\n`);
  return record;
};

/** A definitions group for one revision and set. */
export const definitionsGroupFor = (input: {
  readonly commit: string;
  readonly dirty?: boolean;
  readonly agents: readonly string[];
  readonly commands: readonly string[];
  readonly digest: string;
  readonly installedAt?: string;
}): InstallDefinitionsRecordGroup => ({
  revision: { commit: input.commit, dirty: input.dirty ?? false },
  agents: [...input.agents],
  commands: [...input.commands],
  digest: input.digest,
  installedAt: input.installedAt ?? "2026-12-03T10:00:00.000Z",
});

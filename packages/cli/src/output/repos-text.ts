/**
 * The `repos list` human table (GH-309 F-7, AC-F7-2, NFR-3).
 *
 * Pure and byte-deterministic: the columns are `clone`, `root`, `state`,
 * `daemon`, `handover` in that order, rows are sorted by the clone identity,
 * and an
 * unreachable daemon renders its declared reason token rather than a bare
 * negative. The cells are the delivered flat table's cells with the key's
 * contract name moved from `cloneKey` to `cloneKey`; no clock, locale, width,
 * or map-iteration order participates.
 */
import type { ClonesListData, ReposListData } from "@delivery-os/core/contracts";
import { daemonCell } from "./projects-text.js";

const SEPARATOR = "  ";

const HEADER = ["CLONE", "ROOT", "STATE", "DAEMON", "HANDOVER"] as const;

/** Whether a payload is the `repos.v1` flat listing (GH-309 F-7, DM-3). */
export const isReposListData = (data: unknown): data is ReposListData =>
  typeof data === "object" &&
  data !== null &&
  !Array.isArray(data) &&
  Array.isArray((data as { readonly repos?: unknown }).repos);

/** Render the deterministic flat record set table (header always present). */
export const renderReposText = (data: ReposListData): string => {
  const rows = [...data.repos]
    .sort((left, right) =>
      left.repoKey < right.repoKey ? -1 : left.repoKey > right.repoKey ? 1 : 0,
    )
    .map((entry) =>
      [
        entry.repoKey,
        entry.root,
        entry.stateLocation,
        daemonCell(entry.daemonReachable),
        entry.handoverState,
      ].join(SEPARATOR),
    );
  return `${[HEADER.join(SEPARATOR), ...rows].join("\n")}\n`;
};

/** Whether a payload is the live `clones.v1` flat listing (GH-408 F-2). */
export const isClonesListData = (data: unknown): data is ClonesListData =>
  typeof data === "object" &&
  data !== null &&
  !Array.isArray(data) &&
  Array.isArray((data as { readonly clones?: unknown }).clones);

/** Render the live flat record set under the CLONE header (GH-408 F-2). */
export const renderClonesText = (data: ClonesListData): string => {
  const rows = [...data.clones]
    .sort((left, right) =>
      left.cloneKey < right.cloneKey ? -1 : left.cloneKey > right.cloneKey ? 1 : 0,
    )
    .map((entry) =>
      [
        entry.cloneKey,
        entry.root,
        entry.stateLocation,
        daemonCell(entry.daemonReachable),
        entry.handoverState,
      ].join(SEPARATOR),
    );
  return `${[HEADER.join(SEPARATOR), ...rows].join("\n")}\n`;
};

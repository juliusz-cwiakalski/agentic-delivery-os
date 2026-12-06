/**
 * The earlier-shape change-folder reader (GH-435 F-10, DM-7; AC-F10-1, NFR-14).
 *
 * It reads bytes only and never writes. It chooses between candidate folders
 * never: an ambiguous resolve is refused, and an absent one is reported, so no
 * command converts a change behind its lane.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/** One resolved earlier-shape folder. */
export type LegacyFolderResolution =
  | {
      readonly ok: true;
      readonly folder: string;
      readonly changeRef: string;
      readonly files: readonly string[];
    }
  | { readonly ok: false; readonly reason: "absent" | "ambiguous"; readonly detail: string };

/** One candidate the caller already discovered: a folder and the ref it names. */
export type LegacyFolderCandidate = {
  readonly folder: string;
  readonly changeRef: string;
};

/**
 * Resolve exactly one candidate. Two candidates are refused, never ranked; an
 * empty set is `absent`, never guessed from a sibling.
 */
export const resolveLegacyChangeFolder = (
  candidates: readonly LegacyFolderCandidate[],
): LegacyFolderResolution => {
  if (candidates.length === 0) {
    return { ok: false, reason: "absent", detail: "no earlier-shape folder was resolved" };
  }
  if (candidates.length > 1) {
    return {
      ok: false,
      reason: "ambiguous",
      detail: `${String(candidates.length)} candidate folders resolve; the caller must name one`,
    };
  }
  const candidate = candidates[0];
  if (candidate === undefined) {
    return { ok: false, reason: "absent", detail: "no earlier-shape folder was resolved" };
  }
  let files: string[];
  try {
    files = readdirSync(candidate.folder).sort();
  } catch {
    return {
      ok: false,
      reason: "absent",
      detail: `the folder ${candidate.folder} cannot be read`,
    };
  }
  return { ok: true, folder: candidate.folder, changeRef: candidate.changeRef, files };
};

/** Read one earlier-shape artifact's bytes; a read failure is reported, never fabricated. */
export const readLegacyArtifact = (
  folder: string,
  name: string,
):
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly detail: string } => {
  try {
    return { ok: true, text: readFileSync(join(folder, name), "utf8") };
  } catch {
    return { ok: false, detail: `the artifact ${name} cannot be read` };
  }
};

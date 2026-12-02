/**
 * The state generation (GH-434 F-4, F-10; DM-4, appendix B; AC-F4-4, AC-F10-3).
 *
 * A deterministic `gen-<n>` token over the change's event count, its event tail
 * identity and the canonical digests of its stored artifacts. A classification
 * that raises no content revision still moves the token, so a writer that read
 * the old generation is refused.
 */
import {
  CHANGE_GENERATION_PREFIX,
  type ChangeGenerationInput,
  type ChangeWriteReport,
} from "#contracts";
import { canonicalCapsuleJson } from "./capsule.js";
import { sha256Hex } from "./sha256.js";

/**
 * Compute the generation token.
 *
 * The shape is the declared one: `gen-` plus the first sixteen lowercase hex
 * characters of the SHA-256 over the canonical JSON of the identity. Artifact
 * names and digests are sorted so the token is independent of read order.
 */
export const computeChangeGeneration = (input: ChangeGenerationInput): string => {
  const artifacts = [...input.artifacts]
    .map((artifact) => ({ name: artifact.name, contentHash: artifact.contentHash }))
    .sort((left, right) => left.name.localeCompare(right.name, "en"));
  const canonical = canonicalCapsuleJson({
    ref: input.changeRef,
    eventCount: input.eventCount,
    ...(input.tailEventKey === undefined ? {} : { tailEventKey: input.tailEventKey }),
    artifacts,
  });
  return `${CHANGE_GENERATION_PREFIX}${sha256Hex(canonical).slice(0, 16)}`;
};

/** Whether a write report's before/after tokens differ (a state change landed). */
export const generationMoved = (report: ChangeWriteReport): boolean =>
  report.generationBefore !== report.generationAfter;

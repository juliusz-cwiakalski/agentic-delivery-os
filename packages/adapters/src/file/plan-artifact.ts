/**
 * Read-only delivery-plan artifact reader (GH-226 F-1, F-13; DEC-7).
 *
 * Locates the change folder through the same convention as pm-notes, prefers
 * `chg-<ref>-plan.yaml` over the legacy `chg-<ref>-plan.md` (OQ-4), and returns
 * text, absence, or a classified unreadable outcome. No writes, no spawns, no
 * network, and no clock.
 *
 * A resolved read names its provenance (GH-435 DM-10): `plan-artifact` for a
 * document read from disk. The composed seam that decides between this artifact
 * and the contract projection is the edge's: this adapter parses nothing and
 * projects nothing.
 */

import type { PlanArtifactRead } from "@delivery-os/core/contracts";
import { PLAN_ARTIFACT_DEFAULT_ORIGIN, planArtifactPath } from "@delivery-os/core/contracts";
import { locateChangeFolder } from "./change-folder.js";
import type { PmNotesFileSystemFacts } from "./pm-notes-parser.js";

const REF_PATTERN = /^[A-Z]+-[0-9]+$/;

export type PlanArtifactRequest = {
  readonly changeRef: string;
  readonly changesDirectory: string;
  readonly fs: PmNotesFileSystemFacts;
};

/** Read one change ref's plan artifact with YAML-before-markdown precedence. */
export const readPlanArtifact = (request: PlanArtifactRequest): PlanArtifactRead => {
  if (!REF_PATTERN.test(request.changeRef)) {
    return { ok: false, reason: "absent", workItemRef: request.changeRef };
  }
  const folder = locateChangeFolder(request);
  if (folder === undefined) {
    return { ok: false, reason: "absent", workItemRef: request.changeRef };
  }
  const yamlPath = planArtifactPath(request.changeRef, "yaml");
  const markdownPath = planArtifactPath(request.changeRef, "markdown");
  const yamlFile = `${folder}/${yamlPath}`;
  const markdownFile = `${folder}/${markdownPath}`;
  if (!request.fs.exists(yamlFile) && !request.fs.exists(markdownFile)) {
    return { ok: false, reason: "absent", workItemRef: request.changeRef };
  }
  const yaml = request.fs.exists(yamlFile);
  const file = yaml ? yamlFile : markdownFile;
  const path = yaml ? yamlPath : markdownPath;
  const kind = yaml ? "yaml" : "markdown";
  try {
    return {
      ok: true,
      artifact: { kind, path },
      text: request.fs.readText(file),
      origin: PLAN_ARTIFACT_DEFAULT_ORIGIN,
    };
  } catch {
    return { ok: false, reason: "unreadable", workItemRef: request.changeRef, path };
  }
};

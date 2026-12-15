/**
 * The earlier-shape compatibility projection (GH-435 F-10, DM-7; DEC-20, NFR-14).
 *
 * Read-only by construction: it projects a specification, test plan, plan and
 * ledger into the same read model the contract exposes, writes nothing, and has
 * no delete path and no fixed removal date. The reader is removed only on a
 * zero open-legacy report, and that removal is a later change (AC-F10-4).
 */
import type { ContractDocument, ContractFailure } from "#contracts";

/** The earlier-shape artifact names, in the order a reader finds them. */
export const LEGACY_ARTIFACT_SUFFIXES = [
  "-spec.md",
  "-test-plan.md",
  "-plan.yaml",
  "-plan.md",
  "-pm-notes.yaml",
] as const;

/** One earlier-shape artifact's projection. */
export type LegacyArtifactRead = {
  readonly name: string;
  readonly suffix: (typeof LEGACY_ARTIFACT_SUFFIXES)[number];
  readonly present: boolean;
};

/** The projected earlier-shape read model. */
export type LegacyChangeReadModel = {
  readonly shape: "legacy";
  readonly changeRef: string;
  readonly folder: string;
  readonly artifacts: readonly LegacyArtifactRead[];
  readonly planSource: "legacy";
  readonly warnings: readonly string[];
};

/** The one read model: a contract, or a projected earlier-shape change. */
export type ChangeReadModel =
  | { readonly shape: "contract"; readonly changeRef: string; readonly contract: ContractDocument }
  | LegacyChangeReadModel;

/** The inputs a folder read hands the projection. */
export type LegacyFolderInput = {
  readonly changeRef: string;
  readonly folder: string;
  readonly files: readonly string[];
};

const failure = (field: string, detail: string): ContractFailure => ({
  code: "change.schema.invalid",
  field,
  detail,
});

/** The one-line recovery instruction a read refusal carries for one folder. */
export const changeFolderRecoveryGuidance = (folder: string): string =>
  `Read the existing artifacts in ${folder}, then recreate the change through jaiship commands without hand-editing tool-owned state.`;

/**
 * Whether one change folder carries earlier-shape artifacts and no contract.
 * The pm-notes file exists in both shapes, so it is never evidence of the
 * earlier shape; a contract file always wins.
 */
export const isLegacyChangeFolder = (files: readonly string[], changeRef: string): boolean => {
  const prefix = `chg-${changeRef}`;
  if (files.includes(`${prefix}-contract.yaml`)) return false;
  return LEGACY_ARTIFACT_SUFFIXES.some(
    (suffix) => suffix !== "-pm-notes.yaml" && files.includes(`${prefix}${suffix}`),
  );
};

/** Project one earlier-shape folder read-only; a folder of another ref is refused. */
export const mapLegacyChangeToReadModel = (
  input: LegacyFolderInput,
):
  | { readonly ok: true; readonly model: LegacyChangeReadModel }
  | { readonly ok: false; readonly failures: readonly ContractFailure[] } => {
  const prefix = `chg-${input.changeRef}-`;
  const foreign = input.files.filter((name) => name.includes("chg-") && !name.startsWith(prefix));
  if (foreign.length > 0) {
    return {
      ok: false,
      failures: [
        failure("folder", `the folder carries another change's file: ${foreign[0] ?? ""}`),
      ],
    };
  }
  const artifacts: LegacyArtifactRead[] = LEGACY_ARTIFACT_SUFFIXES.map((suffix) => ({
    suffix,
    name: `${prefix.slice(0, -1)}${suffix}`,
    present: input.files.includes(`${prefix.slice(0, -1)}${suffix}`),
  }));
  const warnings = artifacts.some((artifact) => artifact.present)
    ? []
    : ["no earlier-shape artifact is present; the folder is empty for the compatibility reader"];
  return {
    ok: true,
    model: {
      shape: "legacy",
      changeRef: input.changeRef,
      folder: input.folder,
      artifacts,
      planSource: "legacy",
      warnings,
    },
  };
};

/** One folder's shape as the reader sees it. */
export type ChangeFolderShape = {
  readonly changeRef: string;
  readonly shape: "contract" | "legacy";
};

/** The open-legacy report: the fold over every change folder the tool knows. */
export type OpenLegacyReport = {
  readonly count: number;
  readonly folders: readonly string[];
  readonly contractFolders: number;
};

/** Fold the open-legacy population; a nonzero count blocks removal (AC-F10-4). */
export const foldOpenLegacy = (folders: readonly ChangeFolderShape[]): OpenLegacyReport => {
  const legacy = folders
    .filter((folder) => folder.shape === "legacy")
    .map((folder) => folder.changeRef);
  return {
    count: legacy.length,
    folders: [...legacy].sort(),
    contractFolders: folders.length - legacy.length,
  };
};

/** The reader may be removed only when no open change uses the earlier files. */
export const mayRemoveCompatibilityReader = (report: OpenLegacyReport): boolean =>
  report.count === 0;

/**
 * Removal is a later change with the zero report attached: this module exposes
 * no delete path, so a request to remove the reader here is refused.
 */
export const removeCompatibilityReader = (
  report: OpenLegacyReport,
): { readonly ok: false; readonly code: "change.file.legacy"; readonly detail: string } => ({
  ok: false,
  code: "change.file.legacy",
  detail:
    report.count === 0
      ? "removal is a later change carrying this zero report; no delete path exists here"
      : `${String(report.count)} open change(s) still read the earlier files`,
});

/** Resolve the read model: a contract wins; an earlier-shape folder projects. */
export const resolveChangeReadModel = (
  input: LegacyFolderInput & { readonly contract?: ContractDocument },
): ChangeReadModel | { readonly ok: false; readonly failures: readonly ContractFailure[] } => {
  if (input.contract !== undefined) {
    return { shape: "contract", changeRef: input.changeRef, contract: input.contract };
  }
  const projected = mapLegacyChangeToReadModel(input);
  return projected.ok ? projected.model : projected;
};

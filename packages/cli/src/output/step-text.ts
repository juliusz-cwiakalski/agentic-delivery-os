/**
 * The `step` family's text projections (GH-436 F-2; AC-08, AC-19).
 *
 * One landing prints the step, its phase, the status and the next allowed
 * command; a reopen prints the reason it recorded. Both render from the payload
 * only and never carry a time.
 */

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const line = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;

/** Render a `step done` landing for a person. */
export const renderStepDoneText = (data: unknown): string | undefined => {
  if (!isRecord(data) || data.arm !== "step" || data.status !== "done") return undefined;
  const head = `${data.alreadyDone === true ? "step already done" : "step done"} ${line(data.changeRef) ?? ""} ${line(data.step) ?? ""}`;
  return [
    head,
    `phase  ${line(data.phase) ?? ""}`,
    `status  done${data.appended === false ? "  (nothing appended)" : ""}`,
    ...(line(data.commitSha) === undefined ? [] : [`commit  ${line(data.commitSha) ?? ""}`]),
    `next  ${line(data.nextCommand) ?? ""}`,
  ].join("\n");
};

/** Render a `step reopen` landing for a person. */
export const renderStepReopenText = (data: unknown): string | undefined => {
  if (!isRecord(data) || data.arm !== "step" || data.status !== "pending") return undefined;
  return [
    `step reopen ${line(data.changeRef) ?? ""} ${line(data.step) ?? ""}`,
    `phase  ${line(data.phase) ?? ""}`,
    `status  pending`,
    ...(line(data.reason) === undefined ? [] : [`reason  ${line(data.reason) ?? ""}`]),
    ...(line(data.commitSha) === undefined ? [] : [`commit  ${line(data.commitSha) ?? ""}`]),
    `next  ${line(data.nextCommand) ?? ""}`,
  ].join("\n");
};

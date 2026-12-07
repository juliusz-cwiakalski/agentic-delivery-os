/**
 * The `workflow` family's text projections (GH-436 F-4; AC-09, AC-20).
 *
 * `status` prints the folded state, the shape, the branch and the next block;
 * `next` prints the state, the phase, the step, the agent, the bundle command and
 * the guards, and names the judgment question and its options when the state
 * needs one. A reopen prints the state it reopened and the reason it recorded.
 * No screen carries a timestamp or a duration.
 */

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const line = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;

const strings = (value: unknown): readonly string[] =>
  Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : [];

const nextBlock = (next: Record<string, unknown>): readonly string[] => {
  const out: string[] = [`state: ${line(next.state) ?? "?"}`];
  if (line(next.phase) !== undefined) out.push(`phase: ${line(next.phase) ?? ""}`);
  if (line(next.step) !== undefined) out.push(`step: ${line(next.step) ?? ""}`);
  out.push(`agent: ${line(next.agent) ?? "?"}`);
  if (line(next.bundle) !== undefined) out.push(`bundle: ${line(next.bundle) ?? ""}`);
  out.push("guards:");
  for (const guard of strings(next.guards)) out.push(`  - ${guard}`);
  out.push(`judgment: ${line(next.judgment) ?? "none"}`);
  const options = strings(next.options);
  if (options.length > 0) {
    out.push("options:");
    for (const option of options) out.push(`  - ${option}`);
  }
  return out;
};

/** Render the folded status for a person. */
export const renderWorkflowStatusText = (data: unknown): string | undefined => {
  if (!isRecord(data) || data.arm !== "workflow-status") return undefined;
  const next = isRecord(data.next) ? data.next : {};
  return [
    `workflow ${line(data.changeRef) ?? ""}  ${line(data.title) ?? ""}`,
    `state: ${line(data.state) ?? "?"}  shape: ${line(data.shape) ?? "?"}  branch: ${line(data.branch) ?? "?"}`,
    `flags: ${strings(data.flags).join(", ") || "none"}`,
    ...nextBlock(next),
    `next: ${line(data.nextCommand) ?? ""}`,
  ].join("\n");
};

/** Render the next allowed step for a person. */
export const renderWorkflowNextText = (data: unknown): string | undefined => {
  if (!isRecord(data) || data.arm !== "workflow-next") return undefined;
  return [
    `workflow next ${line(data.changeRef) ?? ""}`,
    ...nextBlock(data),
    `next: ${line(data.nextCommand) ?? ""}`,
  ].join("\n");
};

/** Render a recorded reopen for a person. */
export const renderWorkflowReopenText = (data: unknown): string | undefined => {
  if (!isRecord(data) || data.arm !== "workflow-reopen") return undefined;
  return [
    `workflow reopen ${line(data.changeRef) ?? ""} ${line(data.state) ?? ""}`,
    `reason: ${line(data.reason) ?? ""}`,
    ...(line(data.commitSha) === undefined ? [] : [`commit: ${line(data.commitSha) ?? ""}`]),
    `next: ${line(data.nextCommand) ?? ""}`,
  ].join("\n");
};

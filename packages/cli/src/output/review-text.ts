/**
 * The `review` family's text projections (GH-436 F-6; AC-14, AC-15, AC-16, AC-17).
 *
 * The write verbs print the finding's status and the next command; `list` prints
 * each finding with its status and route and the definition of done's verdict;
 * `rounds allowed` prints the earned-round answer; `verdict` prints the closure
 * count. Nothing carries a timestamp or an agent-typed time.
 */

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const line = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;

const listText = (value: unknown): string =>
  Array.isArray(value) ? value.map((entry) => String(entry)).join(", ") : "none";

/** Render one finding's identity, status and route. */
const findingLine = (finding: unknown): string => {
  if (!isRecord(finding)) return "?";
  return [
    line(finding.id) ?? "?",
    line(finding.status) ?? "?",
    line(finding.category) ?? "-",
    line(finding.materiality) ?? "-",
    `route=${line(finding.route) ?? "-"}`,
    finding.open === true ? "open" : "settled",
  ].join("  ");
};

/** Render a finding write (add, resolve, accept, withdraw). */
export const renderReviewWriteText = (data: unknown): string | undefined => {
  if (!isRecord(data)) return undefined;
  if (data.arm !== "review-finding-add" && data.arm !== "review-finding-write") return undefined;
  const verb = data.arm === "review-finding-add" ? "add" : (line(data.verb) ?? "write");
  return [
    `review finding ${verb} ${line(data.changeRef) ?? ""}`,
    `  ${findingLine(data.finding)}`,
    `next ${line(data.nextCommand) ?? ""}`,
  ].join("\n");
};

/** Render the folded finding list and the definition of done verdict. */
export const renderReviewFindingListText = (data: unknown): string | undefined => {
  if (!isRecord(data) || data.arm !== "review-finding-list") return undefined;
  const findings = Array.isArray(data.findings) ? data.findings : [];
  const done = isRecord(data.definitionOfDone) ? data.definitionOfDone : {};
  const out = [
    `review finding list ${line(data.changeRef) ?? ""}`,
    `findings ${String(findings.length)}`,
  ];
  if (findings.length === 0) out.push("  none");
  for (const finding of findings) out.push(`  ${findingLine(finding)}`);
  out.push(
    `definition of done  ${done.met === true ? "met" : "not met"}  open: ${listText(done.openFindings)}`,
  );
  out.push(`next ${line(data.nextCommand) ?? ""}`);
  return out.join("\n");
};

/** Render the earned-round answer. */
export const renderReviewRoundsText = (data: unknown): string | undefined => {
  if (!isRecord(data) || data.arm !== "review-rounds") return undefined;
  return [
    `review rounds allowed ${line(data.changeRef) ?? ""} round=${String(data.round ?? "?")} reader=${line(data.reader) ?? "?"}`,
    `allowed=${data.allowed === true ? "yes" : "no"} material_findings=${String(data.materialFindings ?? 0)} large=${data.largeChange === true ? "yes" : "no"} ceiling=${String(data.ceiling ?? "?")} escalation=${data.escalation === true ? "yes" : "no"}`,
    `reason ${line(data.reason) ?? ""}`,
  ].join("\n");
};

/** Render the recorded review seat line when the verdict carries one (GH-599). */
const reviewSeatLine = (seat: Record<string, unknown>): string => {
  const replaced = isRecord(seat.replacedSeat) ? seat.replacedSeat : undefined;
  const replacedText =
    replaced === undefined
      ? "none"
      : [
          line(replaced.profile) ?? "-",
          line(replaced.seat) ?? "-",
          line(replaced.provider) ?? "-",
          line(replaced.model) ?? "-",
        ].join("/");
  return [
    "seat",
    `role=${line(seat.role) ?? "-"}`,
    `seat=${line(seat.seat) ?? "-"}`,
    `provider=${line(seat.provider) ?? "-"}`,
    `model=${line(seat.model) ?? "-"}`,
    `profile=${line(seat.profile) ?? "-"}`,
    `substituted=${seat.substituted === true ? "yes" : "no"}`,
    `replacedSeat=${replacedText}`,
  ].join(" ");
};

/** Render the recorded verdict and the findings it closed. */
export const renderReviewVerdictText = (
  data: unknown,
  brand: { readonly binaryName: string },
): string | undefined => {
  if (!isRecord(data) || data.arm !== "review-verdict") return undefined;
  const lines = [
    `${brand.binaryName} review verdict ${line(data.changeRef) ?? ""} round=${String(data.round ?? "?")}`,
    `verdict ${line(data.verdict) ?? "?"}  round_earned=${data.roundEarned === true ? "yes" : "no"}`,
  ];
  if (isRecord(data.reviewSeat)) lines.push(reviewSeatLine(data.reviewSeat));
  lines.push(`closed ${listText(data.closed)}`, `next ${line(data.nextCommand) ?? ""}`);
  return lines.join("\n");
};

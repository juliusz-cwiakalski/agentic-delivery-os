/**
 * The `context` family's text projections (GH-436 F-1; AC-01, AC-03, AC-05).
 *
 * The bundle header names the shape, flags, role, phase, state, revision and
 * hash; the body lists the sections in the declared order, then the missing
 * list and the one warning an over-line bundle carries. A refused bundle names
 * the refusal and the uncovered ticket check instead, since it serves no
 * section. A section fetch prints the same section content a bundle serves.
 */

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const line = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;

const numberText = (value: unknown): string => (typeof value === "number" ? String(value) : "?");

const listText = (value: unknown): string =>
  Array.isArray(value) ? value.map((entry) => String(entry)).join(", ") : "none";

const renderBundleBody = (bundle: Record<string, unknown>): readonly string[] => {
  const header = isRecord(bundle.header) ? bundle.header : {};
  const measures = isRecord(bundle.measures) ? bundle.measures : {};
  const refusal = isRecord(bundle.refusal) ? bundle.refusal : undefined;
  const scopes = isRecord(bundle.scopes) ? bundle.scopes : undefined;
  const out: string[] = [
    `shape=${line(header.shape) ?? "?"} flags=${listText(header.flags)} role=${line(header.role) ?? "?"}${line(header.phase) === undefined ? "" : ` phase=${line(header.phase) ?? ""}`} state=${line(header.state) ?? "?"}`,
    `revision=${numberText(header.revision)} bundle=${line(header.bundle) ?? "?"}`,
    `size=${numberText(measures.bytes)}B lines=${numberText(measures.lines)} duplicate_lines=${numberText(measures.duplicateLineShare)}% words_per_criterion=${numberText(measures.wordsPerCriterion)}`,
  ];
  if (scopes !== undefined) {
    out.push("scopes:");
    out.push(`  workstation: ${line(scopes.workstation) ?? "?"}`);
    out.push(`  repositoryShared: ${line(scopes.repositoryShared) ?? "?"}`);
    out.push(`  changeLocal: ${line(scopes.changeLocal) ?? "?"}`);
  }
  if (refusal !== undefined) {
    out.push(
      `refusal: ${line(refusal.code) ?? "?"} check=${line(refusal.check) ?? "?"} — ${line(refusal.detail) ?? ""}`,
    );
    return out;
  }
  out.push("sections:");
  for (const section of Array.isArray(bundle.sections) ? bundle.sections : []) {
    out.push(`  - ${String(section)}`);
  }
  const missing = Array.isArray(bundle.missing) ? bundle.missing : [];
  if (missing.length === 0) {
    out.push("missing: none");
  } else {
    out.push("missing:");
    for (const entry of missing) {
      if (!isRecord(entry)) continue;
      out.push(`  - ${line(entry.section) ?? "?"} — ${line(entry.reason) ?? ""}`);
    }
  }
  if (isRecord(bundle.warning)) {
    out.push(
      `warning: ${line(bundle.warning.measure) ?? "?"} — sections ${listText(bundle.warning.sections)} (served whole)`,
    );
  }
  return out;
};

/** Render a bundle envelope for a person. */
export const renderContextBundleText = (data: unknown): string | undefined => {
  if (!isRecord(data) || data.arm !== "context" || !isRecord(data.bundle)) return undefined;
  const ref = line(data.ref) ?? "";
  const out = [`context bundle ${ref}`, ...renderBundleBody(data.bundle)];
  // A refused bundle serves no section, so there is no section to fetch next.
  if (!isRecord(data.bundle.refusal)) out.push(`next ${line(data.nextCommand) ?? ""}`);
  return out.join("\n");
};

/** Render one on-demand section for a person. */
export const renderContextSectionText = (data: unknown): string | undefined => {
  if (!isRecord(data) || data.arm !== "context" || line(data.section) === undefined) {
    return undefined;
  }
  const out: string[] = [
    `context section ${line(data.ref) ?? ""} ${line(data.section) ?? ""}`,
    JSON.stringify(data.value, null, 2),
    `next ${line(data.nextCommand) ?? ""}`,
  ];
  return out.join("\n");
};

/** Render the three resolved local-state scopes for a person. */
export const renderContextScopesText = (data: unknown): string | undefined => {
  if (!isRecord(data) || data.arm !== "context" || !isRecord(data.scopes)) return undefined;
  const scopes = data.scopes;
  return [
    `context scopes ${line(data.ref) ?? ""}`,
    `workstation: ${line(scopes.workstation) ?? "?"}`,
    `repositoryShared: ${line(scopes.repositoryShared) ?? "?"}`,
    `changeLocal: ${line(scopes.changeLocal) ?? "?"}`,
  ].join("\n");
};

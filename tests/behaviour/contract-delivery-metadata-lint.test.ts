/**
 * TC-DM-02 — the delivery metadata rule in `lint change` (GH-496; AC-02,
 * PROOF-02). A contract whose creation record reads `deliveryMetadata: declared`
 * carries `changeType` and `deliveryRequest`; a stored declaration satisfies the
 * full dependency chain, the conventional prefix agreement and the bounds; an
 * older contract (no marker) is never forced to adopt; the credential rule stays
 * the delivered string walk with the value never echoed.
 */
import { afterEach, describe, expect, test } from "bun:test";
import { type LintChangeOutcome, lintChange } from "@delivery-os/core";
import { stringify } from "yaml";
import {
  baseValue,
  CHANGE_REF,
  canonical,
  createHarness,
  type LintHarness,
} from "../fixtures/contract/lint/harness";

/** A synthetic credential-shaped value; it is assembled, never a stored literal. */
const SECRET = `ghp_${"z".repeat(36)}`;

let harness: LintHarness | undefined;
afterEach(() => {
  harness?.dispose();
  harness = undefined;
});

const reportOf = (outcome: LintChangeOutcome): NonNullable<LintChangeOutcome["report"]> => {
  if (outcome.ok) throw new Error("the lint passed where it was expected to refuse");
  if (outcome.report === undefined) throw new Error("the refusal carries no report");
  return outcome.report;
};

/** The valid declared value every positive case starts from. */
const deliveryValue = (): Record<string, unknown> => {
  const value = baseValue();
  value.changeType = "feat";
  value.deliveryRequest = {
    title: "feat(GH-901): write the probe",
    description: "The probe change lands with one declared delivery request.",
  };
  return value;
};

const lintOf = (target: LintHarness): LintChangeOutcome => {
  const outcome = lintChange(target.runtime, CHANGE_REF);
  target.dispose();
  return outcome;
};

describe("TC-DM-02 a creation record that declares the metadata requires the pair", () => {
  test("declared with changeType but no deliveryRequest refuses naming deliveryRequest", () => {
    const value = baseValue();
    value.changeType = "feat";
    const report = reportOf(
      lintOf(createHarness({ contract: canonical(value), deliveryMetadataDeclared: true })),
    );
    const finding = report.findings[0];
    expect(finding?.code).toBe("change.schema.invalid");
    expect(finding?.field).toBe("deliveryRequest");
    expect(report.reachedStep).toBe("parse-and-schema");
  });

  test("declared with neither key refuses both missing fields", () => {
    const report = reportOf(
      lintOf(createHarness({ contract: canonical(baseValue()), deliveryMetadataDeclared: true })),
    );
    expect(report.findings.map((finding) => finding.field)).toEqual([
      "changeType",
      "deliveryRequest",
    ]);
    expect(report.findings.every((finding) => finding.code === "change.schema.invalid")).toBe(true);
  });

  test("declared with both keys passes the metadata rule", () => {
    const outcome = lintOf(
      createHarness({ contract: canonical(deliveryValue()), deliveryMetadataDeclared: true }),
    );
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.report.verdict).toBe("pass");
  });
});

describe("TC-DM-02 the dependency chain holds whenever any key is stored", () => {
  test("a deliveryRequest without changeType is refused naming changeType", () => {
    const value = baseValue();
    value.deliveryRequest = {
      title: "feat(GH-901): write the probe",
      description: "The probe lands.",
    };
    const report = reportOf(lintOf(createHarness({ contract: stringify(value) })));
    const finding = report.findings.find((entry) => entry.field === "changeType");
    expect(finding?.code).toBe("change.schema.invalid");
    expect(finding?.detail).toContain("deliveryRequest requires changeType");
  });

  test("a squash without deliveryRequest is refused naming the dependency", () => {
    const value = baseValue();
    value.squash = {
      commitTitle: "feat(GH-901): write the probe",
      commitMessage: "The probe lands.",
    };
    const report = reportOf(lintOf(createHarness({ contract: stringify(value) })));
    const finding = report.findings[0];
    expect(finding?.code).toBe("change.schema.invalid");
    expect(finding?.detail).toContain("deliveryRequest");
  });

  test("a deliveryRequest missing description is a partial declaration", () => {
    const value = baseValue();
    value.changeType = "feat";
    value.deliveryRequest = { title: "feat(GH-901): write the probe" };
    const report = reportOf(lintOf(createHarness({ contract: stringify(value) })));
    const fields = report.findings.map((finding) => finding.field);
    expect(fields).toContain("deliveryRequest.description");
    expect(report.findings.every((finding) => finding.code === "change.schema.invalid")).toBe(true);
  });

  test("a squash missing its message is a partial declaration", () => {
    const value = deliveryValue();
    value.squash = { commitTitle: "feat(GH-901): write the probe" };
    const report = reportOf(lintOf(createHarness({ contract: stringify(value) })));
    expect(report.findings.map((finding) => finding.field)).toContain("squash.commitMessage");
  });
});

describe("TC-DM-02 the changeType and the title prefix agree", () => {
  test("changeType feat with a docs(...) title is refused at deliveryRequest.title", () => {
    const value = deliveryValue();
    value.deliveryRequest = {
      title: "docs(GH-1): rewrite the page",
      description: "The title prefix disagrees with the declared change type.",
    };
    const report = reportOf(lintOf(createHarness({ contract: canonical(value) })));
    const finding = report.findings.find((entry) => entry.field === "deliveryRequest.title");
    expect(finding?.code).toBe("change.schema.invalid");
    expect(finding?.detail).toContain("docs");
    expect(finding?.detail).toContain("feat");
  });

  test("a title with no contract header is refused at deliveryRequest.title", () => {
    const value = deliveryValue();
    value.deliveryRequest = {
      title: "rewrite the page",
      description: "The title carries no conventional prefix.",
    };
    const report = reportOf(lintOf(createHarness({ contract: canonical(value) })));
    expect(report.findings.map((finding) => finding.field)).toContain("deliveryRequest.title");
  });

  test("an agreeing prefix passes", () => {
    const value = deliveryValue();
    value.deliveryRequest = {
      title: "feat(probe): write the probe",
      description: "The prefix agrees.",
    };
    const outcome = lintOf(createHarness({ contract: canonical(value) }));
    expect(outcome.ok).toBe(true);
  });
});

describe("TC-DM-02 the declared bounds and the non-empty rule are enforced by field", () => {
  test("a 101-code-unit title is refused at deliveryRequest.title", () => {
    const value = deliveryValue();
    value.deliveryRequest = { title: `feat(${"x".repeat(96)}): y`, description: "description" };
    const report = reportOf(lintOf(createHarness({ contract: stringify(value) })));
    expect(report.findings.map((finding) => finding.field)).toContain("deliveryRequest.title");
  });

  test("a 16 385-code-unit description is refused at deliveryRequest.description", () => {
    const value = deliveryValue();
    value.deliveryRequest = {
      title: "feat(GH-901): write the probe",
      description: "x".repeat(16_385),
    };
    const report = reportOf(lintOf(createHarness({ contract: stringify(value) })));
    expect(report.findings.map((finding) => finding.field)).toContain(
      "deliveryRequest.description",
    );
  });

  test("an empty description is refused at deliveryRequest.description", () => {
    const value = deliveryValue();
    value.deliveryRequest = { title: "feat(GH-901): write the probe", description: "" };
    const report = reportOf(lintOf(createHarness({ contract: stringify(value) })));
    expect(report.findings.map((finding) => finding.field)).toContain(
      "deliveryRequest.description",
    );
  });

  test("an over-bound squash message is refused at squash.commitMessage", () => {
    const value = deliveryValue();
    value.squash = {
      commitTitle: "feat(GH-901): write the probe",
      commitMessage: "x".repeat(16_385),
    };
    const report = reportOf(lintOf(createHarness({ contract: stringify(value) })));
    expect(report.findings.map((finding) => finding.field)).toContain("squash.commitMessage");
  });
});

describe("TC-DM-02 the credential rule stays the delivered string walk", () => {
  test("a secret in the description is refused with change.secret.detected and never echoed", async () => {
    const value = deliveryValue();
    value.deliveryRequest = {
      title: "feat(GH-901): write the probe",
      description: `The probe lands. ${SECRET}`,
    };
    const target = createHarness({ contract: canonical(value) });
    const report = reportOf(lintChange(target.runtime, CHANGE_REF));
    const finding = report.findings.find((entry) => entry.code === "change.secret.detected");
    expect(finding?.field).toBe("deliveryRequest.description");
    expect(JSON.stringify(report)).not.toContain(SECRET);

    const run = await target.run(["change", CHANGE_REF]);
    expect(run.exitCode).toBe(1);
    expect((run.envelope?.error as { readonly code?: unknown } | undefined)?.code).toBe(
      "change.secret.detected",
    );
    expect(JSON.stringify(run.envelope)).not.toContain(SECRET);
    target.dispose();
  });
});

describe("TC-DM-02 an older contract is never forced to adopt", () => {
  test("a contract with none of the keys and no creation marker passes", () => {
    const outcome = lintOf(createHarness());
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.report.verdict).toBe("pass");
  });

  test("the marker is required only where the creation record reads declared", () => {
    // The same contract passes without the marker and is refused with it.
    const value = baseValue();
    value.changeType = "feat";
    const withoutMarker = lintOf(createHarness({ contract: canonical(value) }));
    expect(withoutMarker.ok).toBe(true);
    const withMarker = reportOf(
      lintOf(createHarness({ contract: canonical(value), deliveryMetadataDeclared: true })),
    );
    expect(withMarker.findings[0]?.field).toBe("deliveryRequest");
  });
});

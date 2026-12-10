/**
 * GH-410 — a credential refusal is identifier-only (TC-07): it names the
 * variable and the operation and leaks no credential value into the machine
 * envelope, the human output, the stderr stream, or the error value.
 *
 * The credential resolves to an injected canary material that the provider
 * rejects with 401. The refusal is rendered by the real production composition,
 * and the canary must appear in none of the four surfaces.
 */
import { describe, expect, test } from "bun:test";
import {
  ADMISSION_CANARY,
  createAdmissionHarness,
  scriptedIssueTransport,
} from "../fixtures/dispatch/admission";

const rejectedTransport = (requests: string[]) =>
  scriptedIssueTransport({
    requests,
    issueNumber: 301,
    response: async () => ({ status: 401, body: {} }),
  });

const machineRun = async () => {
  const requests: string[] = [];
  const harness = createAdmissionHarness({
    label: "gh410-redaction-machine-",
    credential: "resolved",
    secrets: [ADMISSION_CANARY],
    transport: rejectedTransport(requests),
  });
  try {
    const observed = await harness.run(["closeout", "GH-301", "--json"]);
    return { observed, requests };
  } finally {
    harness.dispose();
  }
};

const humanRun = async () => {
  const requests: string[] = [];
  const harness = createAdmissionHarness({
    label: "gh410-redaction-human-",
    credential: "resolved",
    secrets: [ADMISSION_CANARY],
    transport: rejectedTransport(requests),
  });
  try {
    const observed = await harness.run(["closeout", "GH-301"]);
    return { observed, requests };
  } finally {
    harness.dispose();
  }
};

describe("TC-07 a credential refusal is identifier-only and leaks no value", () => {
  test("the machine envelope names GITHUB_TOKEN and the operation and carries no canary", async () => {
    const { observed } = await machineRun();
    expect(observed.exit).toBe(1);
    const envelope = JSON.parse(observed.stdout) as {
      error?: { code?: string; summary?: string };
    };
    expect(envelope.error?.code).toBe("provider.auth.rejected");
    expect(String(envelope.error?.summary)).toContain("GITHUB_TOKEN");
    expect(String(envelope.error?.summary)).toMatch(/closeout/i);
    expect(observed.stdout).not.toContain(ADMISSION_CANARY);
    expect(observed.stderr).not.toContain(ADMISSION_CANARY);
    expect(JSON.stringify(envelope.error ?? {})).not.toContain(ADMISSION_CANARY);
  });

  test("the human output names the source and carries no canary", async () => {
    const { observed } = await humanRun();
    expect(observed.exit).toBe(1);
    expect(observed.stdout).not.toContain(ADMISSION_CANARY);
    expect(observed.stderr).not.toContain(ADMISSION_CANARY);
    expect(`${observed.stdout}${observed.stderr}`).toContain("GITHUB_TOKEN");
  });
});

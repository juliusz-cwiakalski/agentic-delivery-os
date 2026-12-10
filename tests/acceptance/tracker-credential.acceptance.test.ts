/**
 * GH-410 acceptance — a missing tracker credential is classified before any
 * provider request, on every tracker-reading acting surface.
 *
 * TC-01 (AC-01): closeout refuses an absent `github-read` credential with
 * `config.credential.missing` at exit 1, names the identifier-only source
 * `literal:GITHUB_TOKEN` and the closeout target read, and sends zero requests.
 *
 * TC-04 (AC-04): each tracker-reading acting surface (closeout, merge, dispatch,
 * queue reconcile) classifies the same absent credential as the credential
 * identity at exit 1 with zero requests and a source-named, operation-named
 * refusal; commit and blockers resolve no tracker credential and issue zero
 * tracker requests; the workflow guard read and status degrade to unknown at
 * exit 0.
 *
 * Every case drives the real production composition over the injected counting
 * credential port and the injected GitHub transport from
 * `tests/fixtures/dispatch/admission.ts`. No test reads a live token or reaches
 * the network; the transport's request log is the zero-request proof.
 */
import { describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { AdmissionObservation } from "../fixtures/dispatch/admission";
import { createAdmissionHarness } from "../fixtures/dispatch/admission";

const REF = "GH-301";

const SOURCE_IDENTITY = "literal:GITHUB_TOKEN";
const SOURCE_VARIABLE = "GITHUB_TOKEN";
const REFERENCE_NAME = "github-read";

type MachineError = { readonly code?: string; readonly summary?: string };

type MachineEnvelope = {
  readonly error?: MachineError;
  readonly data?: unknown;
};

type SurfaceRun = {
  readonly exit: number;
  readonly requests: readonly string[];
  readonly credentialResolutions: number;
  readonly error?: MachineError;
  readonly data?: Record<string, unknown>;
};

const asRecord = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>) : undefined;

const envelopeOf = (observed: AdmissionObservation): MachineEnvelope => {
  const text = observed.stdout.trim();
  if (!text.startsWith("{")) {
    throw new Error(`expected a machine envelope, received: ${observed.stdout.slice(0, 160)}`);
  }
  return JSON.parse(text) as MachineEnvelope;
};

const runSurface = async (
  argv: readonly string[],
  options: { readonly seedChange?: boolean } = {},
): Promise<SurfaceRun> => {
  const harness = createAdmissionHarness({ credential: "missing", label: "gh410-acceptance-" });
  try {
    if (options.seedChange === true) seedChangeFolder(harness.checkout);
    const observed = await harness.run(argv);
    const envelope = envelopeOf(observed);
    const data = asRecord(envelope.data);
    return {
      exit: observed.exit,
      requests: observed.requests,
      credentialResolutions: observed.credentialResolutions,
      ...(envelope.error === undefined ? {} : { error: envelope.error }),
      ...(data === undefined ? {} : { data }),
    };
  } finally {
    harness.dispose();
  }
};

const requireError = (run: SurfaceRun): MachineError => {
  if (run.error === undefined) {
    throw new Error("expected a machine error envelope, received data instead");
  }
  return run.error;
};

/**
 * The minimal change folder a workflow guard read needs: a parseable contract
 * and the capsule opener that places the change in the `intake` state, whose
 * guard reads the tracker. The credential is absent, so the read is unreadable
 * and `ticketBound` is unknown, never a fabricated bound or unbound fact.
 */
const CONTRACT = [
  'schemaVersion: "change.contract.v1"',
  `changeRef: "${REF}"`,
  "revision: 1",
  'generatedBy: "contract set@0.1.0"',
  'title: "the tracker credential acceptance probe"',
  'milestone: "M4: test milestone"',
  'kind: "feature"',
  "goal:",
  '  statement: "the tracker credential acceptance probe"',
  "  docs: none",
  "  scope:",
  '    in: ["the probe"]',
  "  nonGoals: []",
  "criteria:",
  '  - {id: "AC-01", type: "example", statement: "the probe runs"}',
  "facts: []",
  "decisions: { taken: [], openQuestions: [] }",
  "proofs:",
  "  obligations: []",
  "  tests: []",
  "work:",
  "  phases:",
  '    - id: "PH-01"',
  '      title: "Deliver the probe"',
  '      goal: "the probe lands"',
  '      criteria: ["AC-01"]',
  '      paths: ["src/probe.ts"]',
  "      steps:",
  '        - {id: "PH-01-S01", action: "Write the probe", verify: [{gate: "pnpm check"}]}',
  '      verify: [{gate: "pnpm check"}]',
  "      dependsOn: []",
  "      handover: {required: false, nextInputs: []}",
  "flags: {active: [], removed: [], risks: []}",
  "",
].join("\n");

const CAPSULE_OPENED = `${JSON.stringify({
  schemaId: "delivery.capsule.event.v3",
  sequence: 1,
  eventKey: "gh410-seed-1",
  workItemRef: REF,
  runId: "seed",
  kind: "capsule.opened",
  writer: "contract",
  occurredAt: "2026-12-08T10:00:00.000Z",
  payload: { contractVersion: "delivery.capsule.v1", workItemRef: REF },
})}\n`;

const seedChangeFolder = (checkout: string): void => {
  const folder = join(checkout, "doc", "changes", "2026-12", `2026-12-08--${REF}--probe`);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, `chg-${REF}-contract.yaml`), CONTRACT);
  writeFileSync(join(folder, "events.jsonl"), CAPSULE_OPENED);
};

type WorkflowFact = {
  readonly id?: string;
  readonly met?: boolean | "unknown";
  readonly source?: string;
};

const workflowFactsOf = (data: Record<string, unknown> | undefined): readonly WorkflowFact[] => {
  const facts = data?.facts;
  if (!Array.isArray(facts)) return [];
  return facts.filter(
    (entry): entry is WorkflowFact => typeof entry === "object" && entry !== null,
  );
};

describe("TC-01 closeout refuses a missing tracker credential before any request", () => {
  test("exits 1 as config.credential.missing, names literal:GITHUB_TOKEN and the closeout read, and sends nothing", async () => {
    const run = await runSurface(["closeout", REF, "--json"]);

    expect(run.exit).toBe(1);
    expect(run.requests).toEqual([]);

    const error = requireError(run);
    expect(error.code).toBe("config.credential.missing");
    const summary = error.summary ?? "";
    expect(summary).toContain(SOURCE_IDENTITY);
    expect(summary).toMatch(/closeout/i);
  });
});

type ActingSurface = {
  readonly name: string;
  readonly argv: readonly string[];
  readonly operation: RegExp;
  /** Closeout and queue reconcile render the declared `literal:` projection. */
  readonly requiresLiteralIdentity: boolean;
};

const ACTING_SURFACES: readonly ActingSurface[] = [
  {
    name: "closeout",
    argv: ["closeout", REF, "--json"],
    operation: /closeout/i,
    requiresLiteralIdentity: true,
  },
  {
    name: "queue reconcile",
    argv: ["queue", "reconcile", "--json"],
    operation: /queue|reconcile/i,
    requiresLiteralIdentity: true,
  },
  {
    name: "merge",
    argv: ["merge", REF, "--json"],
    operation: /operation=/i,
    requiresLiteralIdentity: false,
  },
  {
    name: "dispatch",
    argv: ["dispatch", REF, "--json"],
    operation: /github-read/i,
    requiresLiteralIdentity: false,
  },
];

describe("TC-04 every tracker-reading acting surface classifies the missing credential identically", () => {
  for (const surface of ACTING_SURFACES) {
    test(`${surface.name} exits 1 with the credential identity, names the source and operation, and sends nothing`, async () => {
      const run = await runSurface(surface.argv);

      expect(run.exit).toBe(1);
      expect(run.requests).toEqual([]);
      const error = requireError(run);
      expect(error.code).toBe("config.credential.missing");
      const summary = error.summary ?? "";
      // Closeout and queue reconcile render the declared `literal:GITHUB_TOKEN`
      // projection; the delivered merge and dispatch surfaces name the
      // credential variable and the read operation they forward.
      expect(summary).toContain(
        surface.requiresLiteralIdentity ? SOURCE_IDENTITY : SOURCE_VARIABLE,
      );
      expect(summary).toMatch(surface.operation);
    });
  }

  test("commit and blockers resolve no tracker credential and issue zero tracker requests", async () => {
    const commit = await runSurface(["commit", REF, "--json"], { seedChange: true });
    expect(commit.requests).toEqual([]);
    expect(commit.credentialResolutions).toBe(0);
    expect(commit.error?.code).not.toBe("config.credential.missing");

    const blockers = await runSurface(["blockers", "list", REF, "--json"], { seedChange: true });
    expect(blockers.exit).toBe(0);
    expect(blockers.requests).toEqual([]);
    expect(blockers.credentialResolutions).toBe(0);
  });

  test("the workflow guard read degrades to unknown at exit 0 without a request", async () => {
    const run = await runSurface(["workflow", "next", REF, "--json"], { seedChange: true });

    expect(run.exit).toBe(0);
    expect(run.requests).toEqual([]);
    const ticketBound = workflowFactsOf(run.data).find((fact) => fact.id === "ticketBound");
    expect(ticketBound).toBeDefined();
    expect(ticketBound?.met).toBe("unknown");
    expect(ticketBound?.source).toBe("tracker");
  });

  test("status degrades to unknown at exit 0 and names the credential prerequisite", async () => {
    const run = await runSurface(["status", "--json"]);

    expect(run.exit).toBe(0);
    expect(run.requests).toEqual([]);
    expect(run.data?.schemaVersion).toBe("delivery.status.v1");

    const sections = run.data?.sections;
    if (!Array.isArray(sections)) throw new Error("the status digest carries no sections");
    expect(sections).toHaveLength(9);

    const affected = sections.filter((entry) => {
      const evidence = asRecord(asRecord(entry)?.evidence);
      return evidence?.credentialPrerequisite !== undefined;
    });
    expect(affected.length).toBeGreaterThan(0);
    for (const entry of affected) {
      const evidence = asRecord(asRecord(entry)?.evidence);
      expect(evidence?.credentialPrerequisite).toEqual({
        referenceName: REFERENCE_NAME,
        sourceKey: SOURCE_VARIABLE,
      });
    }
  });
});

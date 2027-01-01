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
 *
 * GH-340 acceptance (TC-11/TC-16; contract revision 9) — multi-tracker per
 * product: per-product integrations, qualified/legacy work-item identity,
 * routing and typed zero-provider-call refusals, pinned authorized membership
 * revision, distinct/one logical issue identity, Jira+GitHub side-by-side
 * transfer, and additive tracker identity in capsule events and closeout
 * operation records through the pure closeout domain. New modules are loaded
 * dynamically so this file compiles on the base tree and each GH-340 case fails
 * as an assertion red until delivered.
 *
 * Acceptance API pinned by this carrier (coder phases implement against it):
 * - packages/core/src/domain/tracker-identity.ts (also re-exported from core
 *   index/contracts) exports:
 *   computeMembershipRevisionDigest(declaration) -> 64-hex string;
 *   parseTrackerRef(ref) -> {ok:true, kind:"jira"|"github"|"legacy",
 *     issueNumber, issueKey|owner+repo, ...} | {ok:false,
 *     error:{code:"tracker.identity-invalid", ...}};
 *   resolveTrackerWorkItem({ref, declaration, snapshot, root}) -> {ok:true,
 *     tracker:{kind,host,scope,repositoryId}, repository:{repositoryId,...},
 *     container:{kind,host,scope}, issueNumber, issueIdentity} | {ok:false,
 *     error:{code: TRACKER_ROUTING_ERROR_CODES entry, ...}};
 *   planTrackerTransfer({sourceRef, targetRef, declaration, snapshot, root})
 *     -> {ok:true, sourceTrackerIdentity, targetTrackerIdentity, issueNumber}
 *     | {ok:false, error:{code:"tracker.transfer-ambiguous"|...}}.
 *   TRACKER_ROUTING_ERROR_CODES = tracker.ambiguous, tracker.binding-missing,
 *   tracker.membership-unauthorized, tracker.identity-invalid,
 *   tracker.transfer-ambiguous.
 *   Snapshot shape: {productKey, revision, authorized, integrations,
 *   repositories:[{repositoryId, name, roots, cloneKeys}]}; resolution requires
 *   authorized === true and revision === computeMembershipRevisionDigest(
 *   declaration), otherwise tracker.membership-unauthorized. Legacy PREFIX-N is
 *   compatible with a Jira project whose key equals the prefix and with any
 *   declared GitHub repo container, so zero candidates is binding-missing and
 *   more than one is ambiguous.
 * - packages/core/src/domain/project-groups.ts validateProjectGroupsDocument
 *   validates the optional per-product integrations block (jira site/projects/
 *   credential, github/gitlab host/owner/repos/credential), refuses unknown
 *   kinds and unknown fields (material/source/trust/authorized) named by dotted
 *   field, refuses duplicate projects/repos, and carries the normalized block on
 *   the validated group.
 * - packages/adapters/src/file/product-membership-config.ts exports
 *   readProductMembershipsConfig({hostStateRoot, fs}) -> {ok:true, path,
 *   snapshots:[...]} | {ok:false, error:{code:"tracker.membership-unauthorized",
 *   ...}} reading <hostStateRoot>/product-memberships.yaml (schema
 *   delivery.products.memberships.v1, memberships: [...]) with injected
 *   {exists, readText} filesystem facts; absent/malformed/unparsable/unauthorized
 *   documents refuse typed.
 * - packages/cli/src/tracker-composition.ts exports createTrackerComposition({
 *   declaration, snapshot, root, hostCredentials:{credentials, bindings},
 *   credentialPort, transports:{github?, jira?}, jiraWorkflows?, recorder?:
 *   {history?, events?}}) -> {read({ref}), write({ref, change}),
 *   planTransfer({sourceRef, targetRef})}; read/write resolve before any
 *   provider call, route to exactly one adapter over injected ProviderTransport,
 *   append {operation, trackerIdentity} (or sourceTrackerIdentity +
 *   targetTrackerIdentity on transfer) to both recorder sinks only on success,
 *   and return {ok:false, error:{code}} with zero provider calls and zero
 *   recorder writes on every refusal.
 * - Additive optional trackerIdentity on CAPSULE_PAYLOAD_FIELDS closeout.step
 *   and step.done and on CloseoutOperationRecord (folded by the pure closeout
 *   domain); old events and records without it stay parseable and
 *   delivery.capsule.event.v5 stays unchanged.
 */
import { describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  CAPSULE_ACCEPTED_SCHEMA_IDS,
  CAPSULE_EVENT_KINDS,
  CAPSULE_PAYLOAD_FIELDS,
  CAPSULE_SCHEMA_ID,
  CAPSULE_WRITERS,
} from "../../packages/core/src/contracts/index";
import { parseCapsuleEvents, payloadFieldViolations } from "../../packages/core/src/domain/capsule";
import { validateProjectGroupsDocument } from "../../packages/core/src/domain/project-groups";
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

// ===========================================================================
// GH-340 acceptance carrier (TC-11/TC-16; contract revision 9).
// ===========================================================================

type JsonRecord = Record<string, unknown>;

const objectOf = (value: unknown, label: string): JsonRecord => {
  const record = asRecord(value);
  if (record === undefined) {
    expect(record, `${label} must be an object`).toBeDefined();
    return {};
  }
  return record;
};

const resultOf = (value: unknown, label = "result"): JsonRecord =>
  objectOf(value, `${label} must be a result object`);

const errorOf = (value: unknown, label = "result"): JsonRecord => {
  const result = resultOf(value, label);
  expect(result.ok, `${label}.ok must be false`).toBe(false);
  return objectOf(result.error, `${label}.error must be an object`);
};

const expectRefusal = (value: unknown, code: string, label = "result"): void => {
  const result = resultOf(value, label);
  expect(result.ok, `${label}.ok must be false`).toBe(false);
  expect(errorOf(result, label).code, `${label}.error.code`).toBe(code);
};

const textOf = (value: unknown): string => {
  try {
    return JSON.stringify(value) ?? "";
  } catch {
    return "";
  }
};

const moduleUrl = (relative: string): string => new URL(relative, import.meta.url).href;

const loadModule = async (relative: string): Promise<JsonRecord> => {
  try {
    const loaded: unknown = await import(moduleUrl(relative));
    return objectOf(loaded, `module ${relative}`);
  } catch {
    return {};
  }
};

const requireFunction = (
  module: JsonRecord,
  name: string,
): ((...args: readonly unknown[]) => unknown) => {
  const value = module[name];
  expect(typeof value, `${name} must be exported as a function`).toBe("function");
  if (typeof value !== "function") return () => undefined;
  return (...args: readonly unknown[]): unknown => Reflect.apply(value, undefined, args);
};

const methodOf = (target: JsonRecord, name: string): ((...args: readonly unknown[]) => unknown) => {
  const value = target[name];
  expect(typeof value, `${name} must be a method`).toBe("function");
  if (typeof value !== "function") return () => undefined;
  return (...args: readonly unknown[]): unknown => Reflect.apply(value, target, args);
};

const trackerDomain = (): Promise<JsonRecord> =>
  loadModule("../../packages/core/src/domain/tracker-identity.ts");
const membershipAdapter = (): Promise<JsonRecord> =>
  loadModule("../../packages/adapters/src/file/product-membership-config.ts");
const trackerCompositionModule = (): Promise<JsonRecord> =>
  loadModule("../../packages/cli/src/tracker-composition.ts");

const HOST_STATE_ROOT = "/host-state";
const MEMBERSHIP_PATH = `${HOST_STATE_ROOT}/product-memberships.yaml`;
const MEMBERSHIP_SCHEMA = "delivery.products.memberships.v1";

const sideBySideDeclaration = (overrides: JsonRecord = {}): JsonRecord => ({
  productKey: "product-a",
  name: "Product A",
  members: [{ root: "/w/alpha-clone-1", trackerKind: "github" }],
  integrations: {
    jira: { site: "jira.example.test", projects: ["OPS"], credential: "work" },
    github: { host: "github.com", owner: "acme", repos: ["alpha"] },
  },
  ...overrides,
});

const jiraOnlyDeclaration = (): JsonRecord => ({
  productKey: "product-a",
  name: "Product A",
  members: [{ root: "/w/alpha-clone-1", trackerKind: "jira" }],
  integrations: {
    jira: { site: "jira.example.test", projects: ["OPS"] },
  },
});

const repositories = (): JsonRecord[] => [
  {
    repositoryId: "repo-alpha",
    name: "acme/alpha",
    roots: ["/w/alpha-clone-1", "/w/alpha-clone-2"],
    cloneKeys: ["alpha-1a2b3c4d", "alpha-5e6f7a8b"],
  },
  {
    repositoryId: "repo-beta",
    name: "acme/beta",
    roots: ["/w/beta"],
    cloneKeys: ["beta-9c0d1e2f"],
  },
];

const computeDigest = async (declaration: JsonRecord): Promise<string> => {
  const domain = await trackerDomain();
  const digest = requireFunction(domain, "computeMembershipRevisionDigest")(declaration);
  return typeof digest === "string" ? digest : expectString(digest, "revision digest");
};

const expectString = (value: unknown, label: string): string => {
  expect(typeof value, `${label} must be a string`).toBe("string");
  return typeof value === "string" ? value : "";
};

const buildSnapshot = async (
  declaration: JsonRecord,
  overrides: JsonRecord = {},
): Promise<JsonRecord> => ({
  productKey: declaration.productKey,
  revision: await computeDigest(declaration),
  authorized: true,
  repositories: repositories(),
  integrations: declaration.integrations,
  ...overrides,
});

const pinYaml = (snapshot: JsonRecord): string => {
  const repositoriesValue = snapshot.repositories;
  const list = Array.isArray(repositoriesValue) ? repositoriesValue : [];
  const lines: string[] = [
    `schema: ${MEMBERSHIP_SCHEMA}`,
    "memberships:",
    `  - productKey: ${JSON.stringify(snapshot.productKey)}`,
    `    revision: ${JSON.stringify(snapshot.revision)}`,
    `    authorized: ${String(snapshot.authorized)}`,
    "    repositories:",
  ];
  for (const entry of list) {
    const repo = objectOf(entry, "repository entry");
    lines.push(
      `      - repositoryId: ${JSON.stringify(repo.repositoryId)}`,
      `        name: ${JSON.stringify(repo.name)}`,
      `        roots: ${JSON.stringify(repo.roots)}`,
      `        cloneKeys: ${JSON.stringify(repo.cloneKeys)}`,
    );
  }
  lines.push(
    "    integrations:",
    "      jira:",
    "        site: jira.example.test",
    "        projects: [OPS]",
    "        credential: work",
    "      github:",
    "        host: github.com",
    "        owner: acme",
    "        repos: [alpha]",
    "",
  );
  return lines.join("\n");
};

const injectedFs = (files: Readonly<Record<string, string>>) => ({
  exists: (path: string) => Object.hasOwn(files, path),
  readText: (path: string) => {
    const content = files[path];
    if (content === undefined) throw new Error(`missing injected file ${path}`);
    return content;
  },
});

const readPin = async (files: Readonly<Record<string, string>>): Promise<unknown> => {
  const module = await membershipAdapter();
  const read = requireFunction(module, "readProductMembershipsConfig");
  return read({ hostStateRoot: HOST_STATE_ROOT, fs: injectedFs(files) });
};

const resolveRef = async (input: JsonRecord): Promise<unknown> => {
  const domain = await trackerDomain();
  const resolve = requireFunction(domain, "resolveTrackerWorkItem");
  return resolve(input);
};

const planTransfer = async (input: JsonRecord): Promise<unknown> => {
  const domain = await trackerDomain();
  const plan = requireFunction(domain, "planTrackerTransfer");
  return plan(input);
};

type CountedCall = { readonly url: string; readonly method: string };

type CompositionFixture = {
  readonly composition: JsonRecord;
  readonly githubCalls: CountedCall[];
  readonly jiraCalls: CountedCall[];
  readonly history: JsonRecord[];
  readonly events: JsonRecord[];
  readonly credentialReferences: unknown[];
  readonly read: (input: JsonRecord) => Promise<unknown>;
  readonly write: (input: JsonRecord) => Promise<unknown>;
  readonly planTransfer: (input: JsonRecord) => unknown;
};

const trackingTransport = (
  calls: CountedCall[],
  provider: "github" | "jira",
): { readonly send: (request: unknown) => Promise<unknown> } => ({
  send: async (request: unknown) => {
    const record = objectOf(request, "provider request");
    const url = expectString(record.url, "request.url");
    const method = expectString(record.method, "request.method");
    calls.push({ url, method });
    if (provider === "github") {
      return {
        status: 200,
        body: { number: 42, title: "Acceptance issue", state: "open", labels: [] },
      };
    }
    return {
      status: 200,
      body: {
        key: "OPS-42",
        fields: { summary: "Acceptance issue", status: { name: "To Do" }, labels: [] },
      },
    };
  },
});

const compositionFor = async (
  options: {
    readonly declaration?: JsonRecord;
    readonly snapshot?: JsonRecord;
    readonly root?: string;
  } = {},
): Promise<CompositionFixture> => {
  const declaration = options.declaration ?? sideBySideDeclaration();
  const snapshot = options.snapshot ?? (await buildSnapshot(declaration));
  const githubCalls: CountedCall[] = [];
  const jiraCalls: CountedCall[] = [];
  const history: JsonRecord[] = [];
  const events: JsonRecord[] = [];
  const credentialReferences: unknown[] = [];
  const module = await trackerCompositionModule();
  const create = requireFunction(module, "createTrackerComposition");
  const composition = resultOf(
    create({
      declaration,
      snapshot,
      root: options.root ?? "/w/alpha-clone-1",
      hostCredentials: {
        credentials: {
          github: {
            profiles: {
              default: {
                sourceKey: { style: "literal", name: "GITHUB_TOKEN" },
                audience: "*",
              },
            },
          },
          jira: {
            profiles: {
              work: {
                sourceKey: { style: "literal", name: "JIRA_WORK_TOKEN" },
                audience: "*",
              },
            },
          },
        },
        bindings: {},
      },
      credentialPort: {
        resolve: (reference: unknown) => {
          credentialReferences.push(reference);
          return { ok: true, material: { value: "gh340-acceptance-canary" } };
        },
      },
      transports: {
        github: trackingTransport(githubCalls, "github"),
        jira: trackingTransport(jiraCalls, "jira"),
      },
      jiraWorkflows: {},
      recorder: {
        history: (entry: unknown) => history.push(objectOf(entry, "history entry")),
        events: (entry: unknown) => events.push(objectOf(entry, "event entry")),
      },
    }),
    "composition",
  );
  const readMethod = methodOf(composition, "read");
  const writeMethod = methodOf(composition, "write");
  const planMethod = methodOf(composition, "planTransfer");
  return {
    composition,
    githubCalls,
    jiraCalls,
    history,
    events,
    credentialReferences,
    read: async (input: JsonRecord) => await readMethod(input),
    write: async (input: JsonRecord) => await writeMethod(input),
    planTransfer: (input: JsonRecord) => planMethod(input),
  };
};

const TRACKER_IDENTITY = {
  kind: "jira",
  host: "jira.example.test",
  scope: "OPS",
  repositoryId: "repo-alpha",
} as const;

const capsuleEventLine = (
  sequence: number,
  kind: string,
  writer: string,
  payload: JsonRecord,
): string =>
  `${JSON.stringify({
    schemaId: "delivery.capsule.event.v5",
    sequence,
    eventKey: `gh340-acceptance-${sequence}`,
    workItemRef: "GH-340",
    runId: "gh340-acceptance",
    kind,
    writer,
    occurredAt: "2026-12-30T00:00:00.000Z",
    payload,
  })}\n`;

const closeoutRecord = (operationId: string, trackerIdentity?: JsonRecord): JsonRecord => ({
  schemaId: "delivery.closeout.operation.v1",
  operationId,
  workItemRef: "GH-340",
  engine: "github",
  capabilityContext: "supported",
  operation: "close-milestone",
  arguments: { milestone: "4" },
  target: { systemName: "github", entityId: "4" },
  outcome: "applied",
  evidence: [{ name: "operation", value: "close-milestone" }],
  timestamp: "2026-12-30T00:00:00Z",
  ...(trackerIdentity === undefined ? {} : { trackerIdentity }),
});

describe("GH-340 AC-01 per-product integrations validation", () => {
  test("valid jira, github and gitlab per-product blocks load and carry normalized integrations", () => {
    const document = {
      schema: "delivery.products.local.v1",
      products: [
        {
          productKey: "product-a",
          name: "Product A",
          members: [{ root: "/w/alpha-clone-1", trackerKind: "github" }],
          integrations: {
            jira: { site: "jira.example.test", projects: ["OPS"], credential: "work" },
            github: { host: "github.com", owner: "acme", repos: ["alpha"] },
            gitlab: { host: "gitlab.example.test", owner: "acme", repos: ["beta"] },
          },
        },
      ],
    };
    const parsed = resultOf(validateProjectGroupsDocument(document), "validated document");
    expect(parsed.ok).toBe(true);
    const config = objectOf(parsed.config, "config");
    const groups = config.groups;
    expect(Array.isArray(groups)).toBe(true);
    const group = objectOf(Array.isArray(groups) ? groups[0] : undefined, "group");
    const integrations = objectOf(group.integrations, "group.integrations");
    expect(objectOf(integrations.jira, "jira integration").site).toBe("jira.example.test");
    expect(objectOf(integrations.jira, "jira integration").projects).toEqual(["OPS"]);
    expect(objectOf(integrations.jira, "jira integration").credential).toBe("work");
    expect(objectOf(integrations.github, "github integration").host).toBe("github.com");
    expect(objectOf(integrations.github, "github integration").owner).toBe("acme");
    expect(objectOf(integrations.github, "github integration").repos).toEqual(["alpha"]);
    expect(objectOf(integrations.gitlab, "gitlab integration").repos).toEqual(["beta"]);
  });

  test("unknown integration kinds and material/source/trust/authorized fields refuse by dotted field", () => {
    const invalidCases: readonly {
      readonly label: string;
      readonly integrations: JsonRecord;
      readonly field: string;
    }[] = [
      {
        label: "jira material",
        integrations: {
          jira: { site: "jira.example.test", projects: ["OPS"], material: "planted-secret" },
        },
        field: "integrations.jira.material",
      },
      {
        label: "github trust",
        integrations: {
          github: { host: "github.com", owner: "acme", repos: ["alpha"], trust: true },
        },
        field: "integrations.github.trust",
      },
      {
        label: "github approved",
        integrations: {
          github: { host: "github.com", owner: "acme", repos: ["alpha"], authorized: true },
        },
        field: "integrations.github.authorized",
      },
      {
        label: "github source",
        integrations: {
          github: { host: "github.com", owner: "acme", repos: ["alpha"], source: "environment" },
        },
        field: "integrations.github.source",
      },
      {
        label: "unknown kind",
        integrations: { azure: { host: "dev.azure.com" } },
        field: "integrations.azure",
      },
      {
        label: "duplicate jira projects",
        integrations: { jira: { site: "jira.example.test", projects: ["OPS", "OPS"] } },
        field: "integrations.jira.projects",
      },
      {
        label: "duplicate github repos",
        integrations: {
          github: { host: "github.com", owner: "acme", repos: ["alpha", "alpha"] },
        },
        field: "integrations.github.repos",
      },
    ];
    for (const item of invalidCases) {
      const document = {
        schema: "delivery.products.local.v1",
        products: [
          {
            productKey: "product-a",
            name: "Product A",
            members: [{ root: "/w/alpha-clone-1", trackerKind: "github" }],
            integrations: item.integrations,
          },
        ],
      };
      const parsed = resultOf(validateProjectGroupsDocument(document), item.label);
      expect(parsed.ok, item.label).toBe(false);
      expect(textOf(parsed), item.label).toContain(item.field);
    }
  });

  test("a product without integrations and legacy member trackerKind stay valid unchanged", () => {
    const document = {
      schema: "delivery.projects.groups.v1",
      groups: [
        {
          groupKey: "product-a",
          name: "Product A",
          members: [{ root: "/w/alpha-clone-1", trackerKind: "github" }],
        },
      ],
    };
    const parsed = resultOf(validateProjectGroupsDocument(document), "legacy document");
    expect(parsed.ok).toBe(true);
    const config = objectOf(parsed.config, "config");
    const groups = config.groups;
    const group = objectOf(Array.isArray(groups) ? groups[0] : undefined, "legacy group");
    expect(group.integrations).toBeUndefined();
    const members = group.members;
    expect(Array.isArray(members)).toBe(true);
    expect(objectOf(Array.isArray(members) ? members[0] : undefined, "member").trackerKind).toBe(
      "github",
    );
  });
});

describe("GH-340 AC-02/AC-06/AC-08 reference carriers, resolution and identity", () => {
  test("qualified jira/github carriers and legacy PREFIX-N parse while malformed carriers refuse identity-invalid", async () => {
    const domain = await trackerDomain();
    const parse = requireFunction(domain, "parseTrackerRef");

    const jira = resultOf(parse("jira:OPS-42"), "jira ref");
    expect(jira.ok).toBe(true);
    expect(jira.kind).toBe("jira");
    expect(jira.issueNumber).toBe(42);
    expect(expectString(jira.issueKey, "jira issueKey")).toBe("OPS-42");

    const github = resultOf(parse("github:acme/alpha#42"), "github ref");
    expect(github.ok).toBe(true);
    expect(github.kind).toBe("github");
    expect(github.owner).toBe("acme");
    expect(github.repo).toBe("alpha");
    expect(github.issueNumber).toBe(42);

    const legacy = resultOf(parse("OPS-42"), "legacy ref");
    expect(legacy.ok).toBe(true);
    expect(legacy.kind).toBe("legacy");
    expect(legacy.issueNumber).toBe(42);

    for (const raw of [
      "jira:ops-42",
      "jira:OPS-",
      "github:acme/alpha",
      "github:acme/alpha#abc",
      "bitbucket:foo",
      "",
      "GH340",
    ]) {
      expectRefusal(parse(raw), "tracker.identity-invalid", `parse(${JSON.stringify(raw)})`);
    }
  });

  test("qualified refs resolve uniquely, legacy refs resolve only uniquely, and misses and membership failures refuse typed", async () => {
    const declaration = sideBySideDeclaration();
    const snapshot = await buildSnapshot(declaration);

    const jira = resultOf(
      await resolveRef({
        ref: "jira:OPS-42",
        declaration,
        snapshot,
        root: "/w/alpha-clone-1",
      }),
      "jira resolution",
    );
    expect(jira.ok).toBe(true);
    expect(objectOf(jira.tracker, "jira tracker").kind).toBe("jira");
    expect(objectOf(jira.tracker, "jira tracker").scope).toBe("OPS");
    expect(objectOf(jira.tracker, "jira tracker").host).toBe("jira.example.test");
    expect(objectOf(jira.repository, "jira repository").repositoryId).toBe("repo-alpha");
    expect(jira.issueNumber).toBe(42);
    expect(objectOf(jira.issueIdentity, "jira issue identity")).toBeDefined();

    const github = resultOf(
      await resolveRef({
        ref: "github:acme/alpha#42",
        declaration,
        snapshot,
        root: "/w/alpha-clone-1",
      }),
      "github resolution",
    );
    expect(github.ok).toBe(true);
    expect(objectOf(github.tracker, "github tracker").kind).toBe("github");
    expect(objectOf(github.tracker, "github tracker").scope).toBe("acme/alpha");
    expect(objectOf(github.repository, "github repository").repositoryId).toBe("repo-alpha");

    // Side by side: a bare legacy prefix matches Jira OPS and the GitHub container.
    expectRefusal(
      await resolveRef({
        ref: "OPS-42",
        declaration,
        snapshot,
        root: "/w/alpha-clone-1",
      }),
      "tracker.ambiguous",
      "side-by-side legacy",
    );

    // Single-container product: the same legacy ref resolves uniquely and equals the qualified identity.
    const jiraOnly = jiraOnlyDeclaration();
    const jiraOnlySnapshot = await buildSnapshot(jiraOnly);
    const legacy = resultOf(
      await resolveRef({
        ref: "OPS-42",
        declaration: jiraOnly,
        snapshot: jiraOnlySnapshot,
        root: "/w/alpha-clone-1",
      }),
      "legacy resolution",
    );
    expect(legacy.ok).toBe(true);
    expect(objectOf(legacy.tracker, "legacy tracker").kind).toBe("jira");
    expect(legacy.issueNumber).toBe(42);
    expect(textOf(legacy.issueIdentity)).toBe(textOf(jira.issueIdentity));

    expectRefusal(
      await resolveRef({
        ref: "github:acme/missing#42",
        declaration,
        snapshot,
        root: "/w/alpha-clone-1",
      }),
      "tracker.binding-missing",
      "missing repo binding",
    );
    expectRefusal(
      await resolveRef({
        ref: "NOPE-42",
        declaration: jiraOnly,
        snapshot: jiraOnlySnapshot,
        root: "/w/alpha-clone-1",
      }),
      "tracker.binding-missing",
      "missing legacy binding",
    );

    const unauthorized = await buildSnapshot(declaration, { authorized: false });
    expectRefusal(
      await resolveRef({
        ref: "jira:OPS-42",
        declaration,
        snapshot: unauthorized,
        root: "/w/alpha-clone-1",
      }),
      "tracker.membership-unauthorized",
      "unauthorized snapshot",
    );
    const drifted = await buildSnapshot(declaration, { revision: "0".repeat(64) });
    expectRefusal(
      await resolveRef({
        ref: "jira:OPS-42",
        declaration,
        snapshot: drifted,
        root: "/w/alpha-clone-1",
      }),
      "tracker.membership-unauthorized",
      "digest mismatch",
    );
    expectRefusal(
      await resolveRef({
        ref: "jira:OPS-42",
        declaration,
        snapshot: undefined,
        root: "/w/alpha-clone-1",
      }),
      "tracker.membership-unauthorized",
      "missing snapshot",
    );
  });

  test("two repositories sharing a numeric ID are distinct identities while two clones of one repository collapse to one logical identity", async () => {
    const declaration = sideBySideDeclaration();
    const snapshot = await buildSnapshot(declaration);

    const cloneOne = resultOf(
      await resolveRef({
        ref: "jira:OPS-42",
        declaration,
        snapshot,
        root: "/w/alpha-clone-1",
      }),
      "clone one",
    );
    const cloneTwo = resultOf(
      await resolveRef({
        ref: "jira:OPS-42",
        declaration,
        snapshot,
        root: "/w/alpha-clone-2",
      }),
      "clone two",
    );
    const otherRepo = resultOf(
      await resolveRef({
        ref: "jira:OPS-42",
        declaration,
        snapshot,
        root: "/w/beta",
      }),
      "other repository",
    );
    expect(cloneOne.ok).toBe(true);
    expect(cloneTwo.ok).toBe(true);
    expect(otherRepo.ok).toBe(true);
    expect(textOf(cloneOne.issueIdentity)).toBe(textOf(cloneTwo.issueIdentity));
    expect(textOf(cloneOne.issueIdentity)).not.toBe(textOf(otherRepo.issueIdentity));

    const serializedClone = textOf(cloneOne.issueIdentity);
    expect(serializedClone).not.toContain("alpha-clone");
    expect(serializedClone).not.toContain("alpha-1a2b3c4d");
    expect(serializedClone).not.toContain("/w/");
    expect(objectOf(cloneOne.repository, "clone repository").repositoryId).toBe("repo-alpha");
    expect(objectOf(otherRepo.repository, "other repository").repositoryId).toBe("repo-beta");
  });
});

describe("GH-340 AC-04/AC-08 Jira+GitHub side-by-side transfer planning", () => {
  test("a unique source and target plan a transfer carrying both identities while an ambiguous target refuses transfer-ambiguous", async () => {
    const declaration = sideBySideDeclaration();
    const snapshot = await buildSnapshot(declaration);
    const planned = resultOf(
      await planTransfer({
        sourceRef: "jira:OPS-42",
        targetRef: "github:acme/alpha#42",
        declaration,
        snapshot,
        root: "/w/alpha-clone-1",
      }),
      "transfer plan",
    );
    expect(planned.ok).toBe(true);
    expect(objectOf(planned.sourceTrackerIdentity, "source identity").kind).toBe("jira");
    expect(objectOf(planned.sourceTrackerIdentity, "source identity").scope).toBe("OPS");
    expect(objectOf(planned.targetTrackerIdentity, "target identity").kind).toBe("github");
    expect(objectOf(planned.targetTrackerIdentity, "target identity").scope).toBe("acme/alpha");
    expect(planned.issueNumber).toBe(42);

    const ambiguous = resultOf(
      await planTransfer({
        sourceRef: "jira:OPS-42",
        targetRef: "OPS-42",
        declaration,
        snapshot,
        root: "/w/alpha-clone-1",
      }),
      "ambiguous transfer plan",
    );
    expect(ambiguous.ok).toBe(false);
    expect(errorOf(ambiguous, "ambiguous transfer").code).toBe("tracker.transfer-ambiguous");
  });
});

describe("GH-340 AC-05 pinned authorized membership revision and host pin reader", () => {
  test("the revision digest is deterministic and sensitive to the product declaration", async () => {
    const declaration = sideBySideDeclaration();
    const digest = await computeDigest(declaration);
    expect(digest).toMatch(/^[a-f0-9]{64}$/);
    expect(await computeDigest(declaration)).toBe(digest);
    const changedSite = sideBySideDeclaration({
      integrations: {
        jira: { site: "other.example.test", projects: ["OPS"], credential: "work" },
        github: { host: "github.com", owner: "acme", repos: ["alpha"] },
      },
    });
    expect(await computeDigest(changedSite)).not.toBe(digest);
    const changedProjects = sideBySideDeclaration({
      integrations: {
        jira: { site: "jira.example.test", projects: ["OPS", "OPS2"], credential: "work" },
        github: { host: "github.com", owner: "acme", repos: ["alpha"] },
      },
    });
    expect(await computeDigest(changedProjects)).not.toBe(digest);
  });

  test("the host pin reader returns pinned snapshots and refuses absent, malformed, unparsable and unauthorized documents", async () => {
    const declaration = sideBySideDeclaration();
    const snapshot = await buildSnapshot(declaration);
    const valid = resultOf(await readPin({ [MEMBERSHIP_PATH]: pinYaml(snapshot) }), "valid pin");
    expect(valid.ok).toBe(true);
    expect(valid.path).toBe(MEMBERSHIP_PATH);
    const snapshots = valid.snapshots;
    expect(Array.isArray(snapshots)).toBe(true);
    const first = objectOf(Array.isArray(snapshots) ? snapshots[0] : undefined, "first snapshot");
    expect(first.productKey).toBe("product-a");
    expect(first.authorized).toBe(true);
    expect(first.revision).toBe(snapshot.revision);
    expect(Array.isArray(first.repositories)).toBe(true);
    expect(objectOf(first.integrations, "snapshot integrations").jira).toBeDefined();

    for (const [label, files] of [
      ["absent", {}],
      ["malformed", { [MEMBERSHIP_PATH]: "schema: [unterminated" }],
      ["unparsable", { [MEMBERSHIP_PATH]: "not a mapping" }],
      ["unauthorized", { [MEMBERSHIP_PATH]: pinYaml({ ...snapshot, authorized: false }) }],
    ] as const) {
      const refused = resultOf(await readPin(files), label);
      expect(refused.ok, label).toBe(false);
      expect(errorOf(refused, label).code, label).toBe("tracker.membership-unauthorized");
    }
  });

  test("a committed manifest cannot self-authorize a host", () => {
    const document = {
      schema: "delivery.products.local.v1",
      products: [
        {
          productKey: "product-a",
          name: "Product A",
          members: [{ root: "/w/alpha-clone-1", trackerKind: "github" }],
          integrations: {
            github: { host: "github.com", owner: "acme", repos: ["alpha"], authorized: true },
          },
        },
      ],
    };
    const parsed = resultOf(validateProjectGroupsDocument(document), "self-authorizing document");
    expect(parsed.ok).toBe(false);
    expect(textOf(parsed)).toContain("integrations.github.authorized");
  });
});

describe("GH-340 AC-03/AC-04/AC-08 production composition routing, refusals and recorder writes", () => {
  test("the closed refusal matrix returns typed errors with zero provider calls and zero history/event writes", async () => {
    const declaration = sideBySideDeclaration();
    const snapshot = await buildSnapshot(declaration);
    const validComposition = await compositionFor({ declaration, snapshot });

    const cases: readonly {
      readonly label: string;
      readonly run: (fixture: CompositionFixture) => Promise<unknown> | unknown;
      readonly code: string;
    }[] = [
      {
        label: "tracker.ambiguous",
        run: (fixture) => fixture.read({ ref: "OPS-42" }),
        code: "tracker.ambiguous",
      },
      {
        label: "tracker.binding-missing",
        run: (fixture) => fixture.read({ ref: "github:acme/missing#42" }),
        code: "tracker.binding-missing",
      },
      {
        label: "tracker.identity-invalid",
        run: (fixture) => fixture.read({ ref: "jira:ops-42" }),
        code: "tracker.identity-invalid",
      },
      {
        label: "tracker.transfer-ambiguous",
        run: (fixture) =>
          fixture.planTransfer({
            sourceRef: "jira:OPS-42",
            targetRef: "OPS-42",
          }),
        code: "tracker.transfer-ambiguous",
      },
    ];

    for (const item of cases) {
      const fixture = await compositionFor({ declaration, snapshot });
      expectRefusal(await item.run(fixture), item.code, item.label);
      expect(fixture.githubCalls, `${item.label} github calls`).toEqual([]);
      expect(fixture.jiraCalls, `${item.label} jira calls`).toEqual([]);
      expect(fixture.history, `${item.label} history writes`).toEqual([]);
      expect(fixture.events, `${item.label} event writes`).toEqual([]);
    }

    const unauthorizedSnapshot = await buildSnapshot(declaration, { authorized: false });
    const unauthorized = await compositionFor({ declaration, snapshot: unauthorizedSnapshot });
    expectRefusal(
      await unauthorized.read({ ref: "github:acme/alpha#42" }),
      "tracker.membership-unauthorized",
      "unauthorized composition",
    );
    expect(unauthorized.githubCalls).toEqual([]);
    expect(unauthorized.jiraCalls).toEqual([]);
    expect(unauthorized.history).toEqual([]);
    expect(unauthorized.events).toEqual([]);

    // The valid fixture is untouched by the refusal cases.
    expect(validComposition.githubCalls).toEqual([]);
    expect(validComposition.jiraCalls).toEqual([]);
  });

  test("unique reads and writes route to exactly one provider, use the requested credential role, and record tracker identity", async () => {
    const declaration = sideBySideDeclaration();
    const snapshot = await buildSnapshot(declaration);

    const githubReadFixture = await compositionFor({ declaration, snapshot });
    const githubRead = resultOf(
      await githubReadFixture.read({ ref: "github:acme/alpha#42" }),
      "github read",
    );
    expect(githubRead.ok).toBe(true);
    expect(githubReadFixture.githubCalls).toHaveLength(1);
    expect(githubReadFixture.githubCalls[0]?.url).toContain("/repos/acme/alpha/issues/42");
    expect(githubReadFixture.jiraCalls).toEqual([]);
    expect(githubReadFixture.history).toHaveLength(1);
    expect(githubReadFixture.events).toHaveLength(1);
    expect(objectOf(githubRead.trackerIdentity, "github tracker identity").kind).toBe("github");
    expect(objectOf(githubRead.trackerIdentity, "github tracker identity").scope).toBe(
      "acme/alpha",
    );
    expect(objectOf(githubReadFixture.history[0], "history entry").trackerIdentity).toEqual(
      githubRead.trackerIdentity,
    );
    expect(objectOf(githubReadFixture.events[0], "event entry").trackerIdentity).toEqual(
      githubRead.trackerIdentity,
    );
    expect(textOf(githubReadFixture.credentialReferences)).toContain("GITHUB_TOKEN");

    const githubWriteFixture = await compositionFor({ declaration, snapshot });
    const githubWrite = resultOf(
      await githubWriteFixture.write({
        ref: "github:acme/alpha#42",
        change: { assignee: "none" },
      }),
      "github write",
    );
    expect(githubWrite.ok).toBe(true);
    expect(githubWriteFixture.githubCalls).toHaveLength(1);
    expect(githubWriteFixture.githubCalls[0]?.method).toBe("PATCH");
    expect(githubWriteFixture.githubCalls[0]?.url).toContain("/repos/acme/alpha/issues/42");
    expect(githubWriteFixture.jiraCalls).toEqual([]);
    expect(githubWriteFixture.history).toHaveLength(1);
    expect(githubWriteFixture.events).toHaveLength(1);
    expect(objectOf(githubWriteFixture.history[0], "write history").trackerIdentity).toEqual(
      githubWrite.trackerIdentity,
    );

    const jiraReadFixture = await compositionFor({ declaration, snapshot });
    const jiraRead = resultOf(await jiraReadFixture.read({ ref: "jira:OPS-42" }), "jira read");
    expect(jiraRead.ok).toBe(true);
    expect(jiraReadFixture.jiraCalls).toHaveLength(1);
    expect(jiraReadFixture.jiraCalls[0]?.url).toContain("/rest/api/2/issue/OPS-42");
    expect(jiraReadFixture.githubCalls).toEqual([]);
    expect(jiraReadFixture.history).toHaveLength(1);
    expect(jiraReadFixture.events).toHaveLength(1);
    expect(objectOf(jiraRead.trackerIdentity, "jira tracker identity").kind).toBe("jira");
    expect(objectOf(jiraRead.trackerIdentity, "jira tracker identity").scope).toBe("OPS");
    expect(objectOf(jiraReadFixture.history[0], "jira read history").trackerIdentity).toEqual(
      jiraRead.trackerIdentity,
    );
    expect(textOf(jiraReadFixture.credentialReferences)).toContain("JIRA_WORK_TOKEN");
  });

  test("a side-by-side transfer records source and target tracker identity in history and events with zero provider calls", async () => {
    const declaration = sideBySideDeclaration();
    const snapshot = await buildSnapshot(declaration);
    const fixture = await compositionFor({ declaration, snapshot });
    const planned = resultOf(
      await Promise.resolve(
        fixture.planTransfer({
          sourceRef: "jira:OPS-42",
          targetRef: "github:acme/alpha#42",
        }),
      ),
      "composition transfer",
    );
    expect(planned.ok).toBe(true);
    expect(fixture.githubCalls).toEqual([]);
    expect(fixture.jiraCalls).toEqual([]);
    expect(fixture.history).toHaveLength(1);
    expect(fixture.events).toHaveLength(1);
    for (const entry of [fixture.history[0], fixture.events[0]]) {
      const record = objectOf(entry, "transfer record");
      expect(objectOf(record.sourceTrackerIdentity, "source identity").kind).toBe("jira");
      expect(objectOf(record.targetTrackerIdentity, "target identity").kind).toBe("github");
    }
  });
});

describe("GH-340 AC-07 additive trackerIdentity in events and closeout history", () => {
  test("capsule payloads accept optional trackerIdentity on closeout.step and step.done while old events and schema ids stay unchanged", () => {
    expect(CAPSULE_SCHEMA_ID).toBe("delivery.capsule.event.v5");
    expect([...CAPSULE_ACCEPTED_SCHEMA_IDS]).toEqual([
      "delivery.capsule.event.v1",
      "delivery.capsule.event.v2",
      "delivery.capsule.event.v3",
      "delivery.capsule.event.v4",
      "delivery.capsule.event.v5",
      "delivery.capsule.event.v6",
    ]);
    expect(CAPSULE_EVENT_KINDS).toHaveLength(19);
    expect(CAPSULE_WRITERS).toHaveLength(9);
    expect([...CAPSULE_PAYLOAD_FIELDS["closeout.step"].optional]).toContain("trackerIdentity");
    expect([...CAPSULE_PAYLOAD_FIELDS["step.done"].optional]).toContain("trackerIdentity");

    expect(
      payloadFieldViolations("closeout.step", {
        stepId: "capsule",
        outcome: "applied",
        trackerIdentity: TRACKER_IDENTITY,
      }),
    ).toEqual([]);
    expect(
      payloadFieldViolations("step.done", {
        step: "PH-01-S01",
        phase: "PH-01",
        role: "acceptance-author",
        trackerIdentity: TRACKER_IDENTITY,
      }),
    ).toEqual([]);
    expect(
      payloadFieldViolations("closeout.step", { stepId: "capsule", outcome: "applied" }),
    ).toEqual([]);
    expect(
      payloadFieldViolations("step.done", {
        step: "PH-02-S01",
        phase: "PH-02",
        role: "coder",
      }),
    ).toEqual([]);

    const text = [
      capsuleEventLine(1, "capsule.opened", "contract", {
        contractVersion: "delivery.capsule.v1",
        workItemRef: "GH-340",
      }),
      capsuleEventLine(2, "closeout.step", "closeout", { stepId: "capsule", outcome: "applied" }),
      capsuleEventLine(3, "step.done", "step", {
        step: "PH-01-S01",
        phase: "PH-01",
        role: "acceptance-author",
        trackerIdentity: TRACKER_IDENTITY,
      }),
      capsuleEventLine(4, "closeout.step", "closeout", {
        stepId: "ticket",
        outcome: "applied",
        trackerIdentity: TRACKER_IDENTITY,
      }),
    ].join("");
    const parsed = resultOf(parseCapsuleEvents(text), "parsed capsule");
    expect(parsed.ok).toBe(true);
    const events = parsed.events;
    expect(Array.isArray(events)).toBe(true);
    const list = Array.isArray(events) ? events : [];
    expect(list).toHaveLength(4);
    const oldStep = objectOf(list[1], "old closeout.step");
    expect(objectOf(oldStep.payload, "old payload").trackerIdentity).toBeUndefined();
    const newStep = objectOf(list[2], "new step.done");
    expect(objectOf(newStep.payload, "new step payload").trackerIdentity).toEqual(TRACKER_IDENTITY);
    const newCloseout = objectOf(list[3], "new closeout.step");
    expect(objectOf(newCloseout.payload, "new closeout payload").trackerIdentity).toEqual(
      TRACKER_IDENTITY,
    );
  });

  test("closeout operation records keep optional trackerIdentity through the pure fold and old records unchanged", async () => {
    const closeoutDomain = await loadModule("../../packages/core/src/domain/closeout.ts");
    const fold = requireFunction(closeoutDomain, "foldCloseoutOutcomes");

    const withIdentity = closeoutRecord("a".repeat(64), TRACKER_IDENTITY);
    const withoutIdentity = closeoutRecord("b".repeat(64));

    // An old record carries no trackerIdentity field at all, before or after JSON.
    expect(Object.hasOwn(withoutIdentity, "trackerIdentity")).toBe(false);
    const parsedOld = JSON.parse(JSON.stringify(withoutIdentity)) as JsonRecord;
    expect(parsedOld).toEqual(withoutIdentity);
    expect(Object.hasOwn(parsedOld, "trackerIdentity")).toBe(false);

    const folded = resultOf(fold([withIdentity, withoutIdentity]), "folded closeout outcomes");
    expect(Object.keys(folded).sort()).toEqual(["a".repeat(64), "b".repeat(64)].sort());
    const newFolded = objectOf(folded["a".repeat(64)], "new folded record");
    expect(newFolded.trackerIdentity).toEqual(TRACKER_IDENTITY);
    const oldFolded = objectOf(folded["b".repeat(64)], "old folded record");
    expect(Object.hasOwn(oldFolded, "trackerIdentity")).toBe(false);
    expect(oldFolded).toEqual(withoutIdentity);

    // The new record keeps trackerIdentity through a JSON roundtrip.
    const restagedNew = JSON.parse(JSON.stringify(withIdentity)) as JsonRecord;
    expect(restagedNew.trackerIdentity).toEqual(TRACKER_IDENTITY);
    expect(restagedNew).toEqual(withIdentity);

    // A member closeout observation carrying trackerIdentity preserves it in the pure plan.
    const buildPlan = requireFunction(closeoutDomain, "buildCloseoutPlan");
    const member = {
      cloneKey: "alpha-1a2b3c4d",
      pullRequest: "acme/alpha#42",
      merged: true,
      branch: "feat/GH-340/multi-tracker-per-product",
      trackerIdentity: TRACKER_IDENTITY,
    };
    const plan = resultOf(
      buildPlan({
        workspaceId: "workspace-a",
        workItemRef: "GH-340",
        provider: {
          systemName: "github",
          capabilities: {
            supportedOperations: [],
            declaredGaps: [],
            writableCarriers: [],
            readableCarriers: [],
          },
        },
        observedWorkItem: { observation: "not-found" },
        mergedRequest: { observation: "not-found" },
        dependents: { observation: "no-surface" },
        checkout: { state: "base" },
        cleanWorktree: true,
        baseRefExists: true,
        branches: [],
        checkedOutElsewhere: [],
        persisted: {},
        members: [member],
      }),
      "closeout plan",
    );
    const members = plan.members;
    expect(Array.isArray(members)).toBe(true);
    const first = objectOf(Array.isArray(members) ? members[0] : undefined, "first member plan");
    const observation = objectOf(first.observation, "member observation");
    expect(observation.trackerIdentity).toEqual(TRACKER_IDENTITY);
  });
});

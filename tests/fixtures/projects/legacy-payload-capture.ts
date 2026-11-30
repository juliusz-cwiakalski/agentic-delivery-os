/**
 * The pre-change byte baselines for the mechanical product-vocabulary rename
 * (GH-408, spec Appendix A/C, test plan section 6).
 *
 * Run this harness once on the base tree, before the first rename edit:
 *
 *   TMPDIR=$PWD/tmp/tmpdir bun run tests/fixtures/projects/legacy-payload-capture.ts
 *
 * It writes the delivered `repos.v1` and `project-groups.v1` success payloads
 * to committed goldens and one delivered error object per `projects.*` and
 * `repos.*` identity to `tests/fixtures/projects/error-objects/`. The output is
 * normalized (no absolute paths, no random keys, no timestamps) so a re-run is
 * byte-identical and a later diff stays human-reviewable.
 *
 * The harness compares delivered bytes; it never spells a retired identifier.
 * Every persisted field name it writes into a fixture comes from the delivered
 * contracts constants, and every declaration it writes comes from the
 * delivered group fixture helpers.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { hostIndexDocumentPath } from "../../../packages/adapters/src/file/host-index-store";
import { projectExitCode } from "../../../packages/cli/src/projection";
import { projectStateRoot } from "../../../packages/core/src/app/state-scope";
import {
  type ErrorTableEntry,
  ERROR_TABLE,
} from "../../../packages/core/src/contracts/error-table";
import {
  HOST_INDEX_DOCUMENT_FIELDS,
  HOST_INDEX_ENTRY_FIELDS,
  HOST_INDEX_SCHEMA,
  PROJECT_GROUP_FIELDS,
  PROJECT_GROUP_MEMBER_FIELDS,
  PROJECT_GROUPS_CONFIG_SCHEMA,
  PROJECT_IDENTITY_OUTCOMES,
  REPOS_ENTRY_FIELDS,
} from "../../../packages/core/src/contracts/projects";
import {
  createMemberCheckout,
  type MemberCheckout,
  projectGroupsDocument,
  projectGroupsConfigPathFor,
  writeProjectGroupsConfig,
} from "./groups";
import {
  createProductionProjectsHarness,
  type ProductionProjectsHarness,
  type ProductionRun,
} from "./production";
import { createHostFixture, type HostFixture } from "./state-scope";
import { createRepository, removeDirectory } from "./temp-repos";

const ROOT = process.cwd();
const REPOS_GOLDEN = "tests/golden/fixtures/repos-list.json";
const GROUPS_GOLDEN = "tests/golden/fixtures/project-groups-list.json";
const ERROR_DIR = "tests/fixtures/projects/error-objects";

const FIXED_AT = "2026-11-14T10:00:00.000Z";

type Envelope = {
  readonly data?: Record<string, unknown>;
  readonly error?: Record<string, unknown>;
};

const envelopeOf = (run: ProductionRun): Envelope => (run.envelope ?? {}) as Envelope;

const dataOf = (run: ProductionRun): Record<string, unknown> => {
  const data = envelopeOf(run).data;
  if (data === undefined) throw new Error(`no data envelope: ${run.stdout}${run.stderr}`);
  return data;
};

/** Replace every literal path or key with its placeholder, deterministically. */
const normalizeValue = (
  value: unknown,
  replacements: readonly (readonly [string, string])[],
): unknown => {
  if (typeof value === "string") {
    let next = value;
    for (const [literal, placeholder] of replacements) next = next.replaceAll(literal, placeholder);
    return next;
  }
  if (Array.isArray(value)) return value.map((entry) => normalizeValue(entry, replacements));
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, entry]) => [
        key,
        normalizeValue(entry, replacements),
      ]),
    );
  }
  return value;
};

const writeJson = (relativePath: string, value: unknown): void => {
  const path = join(ROOT, relativePath);
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
};

/**
 * One fixed index document: the persisted field names come from the delivered
 * entry-field order, so this fixture never spells a retired identifier.
 */
const indexEntry = (
  key: string,
  identifier: string,
  root: string,
  hostRoot: string,
): Record<string, unknown> => {
  const [keyField, identifierField, rootField, locationField, writtenField] =
    HOST_INDEX_ENTRY_FIELDS;
  return {
    [keyField]: key,
    [identifierField]: identifier,
    [rootField]: root,
    [locationField]: projectStateRoot(hostRoot, key),
    [writtenField]: FIXED_AT,
  };
};

const writeIndex = (
  hostRoot: string,
  entries: readonly Record<string, unknown>[],
  revision: number,
): void => {
  mkdirSync(hostRoot, { recursive: true });
  const [schemaField, revisionField, entriesField] = HOST_INDEX_DOCUMENT_FIELDS;
  writeFileSync(
    hostIndexDocumentPath(hostRoot),
    `${JSON.stringify(
      { [schemaField]: HOST_INDEX_SCHEMA, [revisionField]: revision, [entriesField]: entries },
      null,
      2,
    )}\n`,
  );
};

type FixedFixture = {
  readonly host: HostFixture;
  readonly harness: ProductionProjectsHarness;
  readonly alpha: string;
  readonly beta: string;
  readonly keys: Readonly<Record<string, string>>;
  readonly replacements: readonly (readonly [string, string])[];
  readonly dispose: () => void;
};

/** A host fixed at capture time: two fixed keys, fixed roots, one revision. */
const createFixedFixture = (label: string): FixedFixture => {
  const host = createHostFixture(label);
  const base = `${host.hostRoot}-repos`;
  const alpha = createRepository(base, "alpha");
  const beta = createRepository(base, "beta");
  const controller = createRepository(base, "controller");
  const keys = {
    alpha: "alpha-repo-1a2b3c4d",
    beta: "beta-repo-5e6f7a8b",
  };
  writeIndex(
    host.hostRoot,
    [
      indexEntry(keys.alpha, "a".repeat(32), alpha, host.hostRoot),
      indexEntry(keys.beta, "b".repeat(32), beta, host.hostRoot),
    ],
    7,
  );
  const harness = createProductionProjectsHarness({
    label: `${label}-controller`,
    host,
    workingDirectory: controller,
  });
  return {
    host,
    harness,
    alpha,
    beta,
    keys,
    replacements: [
      [alpha, "<repo-root-alpha>"],
      [beta, "<repo-root-beta>"],
      [controller, "<repo-root-controller>"],
      [base, "<repo-base>"],
      [host.hostRoot, "<host-root>"],
    ],
    dispose: () => {
      harness.dispose();
      removeDirectory(base);
      host.dispose();
    },
  };
};

const captureReposList = async (): Promise<void> => {
  const fixture = createFixedFixture("capture-repos-list");
  try {
    const run = await fixture.harness.run(["repos", "list", "--json"]);
    if (run.exitCode !== 0) throw new Error(`repos list failed: ${run.stderr}${run.stdout}`);
    const data = normalizeValue(dataOf(run), fixture.replacements) as Record<string, unknown>;
    const rows = data.repos;
    if (!Array.isArray(rows)) throw new Error("data.repos is not an array");
    for (const row of rows) {
      const missing = REPOS_ENTRY_FIELDS.filter((field) => !Object.hasOwn(row, field));
      if (missing.length > 0) throw new Error(`repos row misses ${missing.join(",")}`);
    }
    writeJson(REPOS_GOLDEN, data);
  } finally {
    fixture.dispose();
  }
};

type GroupFixture = {
  readonly host: HostFixture;
  readonly workspace: string;
  readonly members: readonly MemberCheckout[];
  readonly harness: ProductionProjectsHarness;
  readonly replacements: readonly (readonly [string, string])[];
  readonly dispose: () => void;
};

const createGroupFixture = (label: string): GroupFixture => {
  const host = createHostFixture(label);
  const workspace = `${host.hostRoot}-workspace`;
  mkdirSync(workspace, { recursive: true });
  const a = createMemberCheckout(workspace, "member-a", host);
  const b = createMemberCheckout(workspace, "member-b", host);
  const controller = createRepository(`${host.hostRoot}-controller`, "controller");
  const harness = createProductionProjectsHarness({
    label: `${label}-controller`,
    host,
    workingDirectory: controller,
  });
  const replacements: (readonly [string, string])[] = [
    [a.root, "<member-a-root>"],
    [b.root, "<member-b-root>"],
    [a.repoKey, "<member-a-key>"],
    [b.repoKey, "<member-b-key>"],
    [workspace, "<workspace>"],
    [controller, "<repo-root-controller>"],
    [host.hostRoot, "<host-root>"],
  ];
  return {
    host,
    workspace,
    members: [a, b],
    harness,
    replacements,
    dispose: () => {
      harness.dispose();
      removeDirectory(workspace);
      removeDirectory(`${host.hostRoot}-controller`);
      host.dispose();
    },
  };
};

const captureProjectGroups = async (): Promise<void> => {
  const fixture = createGroupFixture("capture-project-groups");
  try {
    const a = fixture.members[0];
    const b = fixture.members[1];
    if (a === undefined || b === undefined) throw new Error("group fixture misses a member");
    writeProjectGroupsConfig(
      fixture.harness,
      projectGroupsDocument({
        groupKey: "platform",
        workspaceRoot: fixture.workspace,
        members: [
          { selector: "root", value: a.root },
          { selector: "root", value: b.root },
        ],
      }),
    );
    const run = await fixture.harness.run(["projects", "list", "--project", "platform", "--json"]);
    if (run.exitCode !== 0) throw new Error(`group list failed: ${run.stderr}${run.stdout}`);
    const data = normalizeValue(dataOf(run), fixture.replacements) as Record<string, unknown>;
    const groups = data.groups;
    if (!Array.isArray(groups)) throw new Error("data.groups is not an array");
    const group = groups[0] as Record<string, unknown> | undefined;
    if (group === undefined) throw new Error("no group in the captured payload");
    for (const field of PROJECT_GROUP_FIELDS) {
      if (field === "workspaceRoot") continue;
      if (!Object.hasOwn(group, field)) throw new Error(`group misses ${field}`);
    }
    const members = group.members as readonly Record<string, unknown>[];
    for (const member of members) {
      for (const field of PROJECT_GROUP_MEMBER_FIELDS) {
        if (!Object.hasOwn(member, field)) throw new Error(`member misses ${field}`);
      }
    }
    writeJson(GROUPS_GOLDEN, data);
  } finally {
    fixture.dispose();
  }
};

type ErrorCapture = {
  readonly identity: string;
  /**
   * The CLI producer of the identity. `undefined` means the delivered table
   * carries the identity but no command reaches it at the base tree (a
   * delivered-but-unreached row); its object is read from the same table the
   * envelope is built from and its exit code from the delivered projection.
   */
  readonly run?: () => Promise<{
    readonly run: ProductionRun;
    readonly replacements: readonly (readonly [string, string])[];
    readonly dispose: () => void;
  }>;
};

const errorEntryOf = (code: string): ErrorTableEntry => {
  const entry = ERROR_TABLE.find((candidate) => candidate.code === code);
  if (entry === undefined) throw new Error(`no error-table row for ${code}`);
  return entry;
};

/** Assert the closed set of state-outcome markers this harness provokes. */
const assertOutcomeVocabulary = (): void => {
  if (!PROJECT_IDENTITY_OUTCOMES.includes("identity-unreadable")) {
    throw new Error("the delivered identity outcome vocabulary moved");
  }
};

const captureError = async (capture: ErrorCapture): Promise<void> => {
  if (capture.run === undefined) {
    const row = errorEntryOf(capture.identity);
    writeJson(`${ERROR_DIR}/${capture.identity}.json`, {
      code: row.code,
      summary: row.summary,
      remediationHint: row.remediationHint,
      category: row.category,
      retryable: row.retryable,
      consequence: row.consequence,
      projectionClass: row.projectionClass,
      exitCode: projectExitCode(row.projectionClass),
    });
    process.stdout.write(`${capture.identity}: read from the delivered table (no CLI producer)\n`);
    return;
  }
  const scenario = await capture.run();
  try {
    const envelope = envelopeOf(scenario.run);
    const error = envelope.error;
    if (error === undefined) {
      throw new Error(`${capture.identity}: no error envelope: ${scenario.run.stdout}`);
    }
    const row = errorEntryOf(capture.identity);
    const code = error.code;
    if (code !== capture.identity) {
      throw new Error(`${capture.identity}: delivered code was ${String(code)}`);
    }
    const captured = {
      code: row.code,
      summary: normalizeValue(error.summary ?? row.summary, scenario.replacements),
      remediationHint: normalizeValue(
        error.remediationHint ?? row.remediationHint,
        scenario.replacements,
      ),
      category: error.category ?? row.category,
      retryable: error.retryable ?? row.retryable,
      consequence: error.consequence ?? row.consequence,
      projectionClass: row.projectionClass,
      exitCode: scenario.run.exitCode,
    };
    writeJson(`${ERROR_DIR}/${capture.identity}.json`, captured);
  } finally {
    scenario.dispose();
  }
};

/** A checkout whose git metadata resolves to an empty gitdir value. */
const brokenGitdirScenario = async (label: string, argv: readonly string[]) => {
  const host = createHostFixture(label);
  const base = `${host.hostRoot}-repos`;
  const broken = join(base, "broken-gitdir");
  mkdirSync(broken, { recursive: true });
  writeFileSync(join(broken, ".git"), "gitdir:   \n");
  const harness = createProductionProjectsHarness({
    label,
    host,
    workingDirectory: broken,
    originUrl: `https://github.com/owner/${label}.git`,
  });
  const run = await harness.run(argv);
  return {
    run,
    replacements: [
      [broken, "<checkout>"],
      [base, "<repo-base>"],
      [host.hostRoot, "<host-root>"],
    ] as const,
    dispose: () => {
      harness.dispose();
      removeDirectory(base);
      host.dispose();
    },
  };
};

/** A corrupt host index read from a directory outside every work tree. */
const corruptIndexScenario = async (label: string, argv: readonly string[]) => {
  const host = createHostFixture(label);
  const base = `${host.hostRoot}-repos`;
  const checkout = createRepository(base, "corrupt-repo");
  const outside = createRepository(base, "outside-repo");
  const harness = createProductionProjectsHarness({
    label: `${label}-inside`,
    host,
    workingDirectory: checkout,
  });
  const outsideHarness = createProductionProjectsHarness({
    label: `${label}-outside`,
    host,
    workingDirectory: outside,
  });
  await harness.run(["queue", "list", "--json"]);
  mkdirSync(host.hostRoot, { recursive: true });
  writeFileSync(
    hostIndexDocumentPath(host.hostRoot),
    '{ "schema": "delivery.projects.host-index.v1", "revision": ',
  );
  const run = await outsideHarness.run(argv);
  return {
    run,
    replacements: [
      [checkout, "<checkout>"],
      [outside, "<outside-checkout>"],
      [base, "<repo-base>"],
      [host.hostRoot, "<host-root>"],
    ] as const,
    dispose: () => {
      outsideHarness.dispose();
      harness.dispose();
      removeDirectory(base);
      host.dispose();
    },
  };
};

/** A group-scoped read whose configuration path is a directory, not a file. */
const scopeUnavailableScenario = async (label: string) => {
  const fixture = createGroupFixture(label);
  const a = fixture.members[0];
  if (a === undefined) throw new Error("group fixture misses a member");
  mkdirSync(projectGroupsConfigPathFor(fixture.harness), { recursive: true });
  const run = await fixture.harness.run(["projects", "list", "--project", "platform", "--json"]);
  return {
    run,
    replacements: fixture.replacements,
    dispose: fixture.dispose,
  };
};

/** A group-scoped read whose declared document is not self-consistent. */
const configInvalidScenario = async (label: string) => {
  const fixture = createGroupFixture(label);
  writeProjectGroupsConfig(fixture.harness, `schema: ${PROJECT_GROUPS_CONFIG_SCHEMA}\ngroups: [\n`);
  const run = await fixture.harness.run(["projects", "list", "--project", "platform", "--json"]);
  return { run, replacements: fixture.replacements, dispose: fixture.dispose };
};

/** A group-scoped read of a key no document declares. */
const unknownGroupScenario = async (label: string) => {
  const fixture = createGroupFixture(label);
  const run = await fixture.harness.run(["projects", "list", "--project", "platform", "--json"]);
  return { run, replacements: fixture.replacements, dispose: fixture.dispose };
};

/** A state-opening invocation whose marker cannot be created (a file in the way). */
const stateUnavailableScenario = async (label: string) => {
  const host = createHostFixture(label);
  const base = `${host.hostRoot}-repos`;
  const checkout = join(base, "marker-blocked");
  mkdirSync(checkout, { recursive: true });
  writeFileSync(join(checkout, ".gitdir-file"), "not a directory\n");
  writeFileSync(join(checkout, ".git"), `gitdir: ${join(checkout, ".gitdir-file")}\n`);
  const harness = createProductionProjectsHarness({
    label,
    host,
    workingDirectory: checkout,
    originUrl: `https://github.com/owner/${label}.git`,
  });
  const run = await harness.run(["queue", "list", "--json"]);
  return {
    run,
    replacements: [
      [checkout, "<checkout>"],
      [base, "<repo-base>"],
      [host.hostRoot, "<host-root>"],
    ] as const,
    dispose: () => {
      harness.dispose();
      removeDirectory(base);
      host.dispose();
    },
  };
};

/** A flat read whose recorded state location exists as a regular file. */
const reposStateUnavailableScenario = async (label: string) => {
  const fixture = createFixedFixture(label);
  const blocked = projectStateRoot(fixture.host.hostRoot, fixture.keys.beta ?? "");
  removeDirectory(blocked);
  mkdirSync(join(blocked, ".."), { recursive: true });
  writeFileSync(blocked, "not a directory\n");
  const run = await fixture.harness.run(["repos", "list", "--json"]);
  return { run, replacements: fixture.replacements, dispose: fixture.dispose };
};

const CAPTURES: readonly ErrorCapture[] = [
  {
    identity: "projects.identity-unreadable",
    run: () => brokenGitdirScenario("capture-projects-identity", ["projects", "list", "--json"]),
  },
  {
    identity: "projects.registry-corrupt",
  },
  {
    identity: "projects.state-unavailable",
    run: () => stateUnavailableScenario("capture-projects-state"),
  },
  {
    identity: "projects.config-invalid",
    run: () => configInvalidScenario("capture-projects-config"),
  },
  {
    identity: "projects.unknown-group",
    run: () => unknownGroupScenario("capture-projects-unknown-group"),
  },
  {
    identity: "projects.scope-unavailable",
    run: () => scopeUnavailableScenario("capture-projects-scope"),
  },
  {
    identity: "repos.identity-unreadable",
    run: () => brokenGitdirScenario("capture-repos-identity", ["repos", "list", "--json"]),
  },
  {
    identity: "repos.registry-corrupt",
    run: () => corruptIndexScenario("capture-repos-registry", ["repos", "list", "--json"]),
  },
  {
    identity: "repos.state-unavailable",
    run: () => reposStateUnavailableScenario("capture-repos-state"),
  },
];

const main = async (): Promise<void> => {
  assertOutcomeVocabulary();
  await captureReposList();
  await captureProjectGroups();
  for (const capture of CAPTURES) await captureError(capture);
  process.stdout.write(
    `captured ${REPOS_GOLDEN}, ${GROUPS_GOLDEN}, and ${String(CAPTURES.length)} error objects\n`,
  );
};

await main();

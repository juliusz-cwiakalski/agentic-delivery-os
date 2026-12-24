/**
 * GH-546 acceptance carrier — AC-17 / PROOF-30 / TC-29.
 *
 * Authored first by the acceptance author in PH-01 before every coder phase.
 * The carrier drives the real production CLI composition (`merge`, `archive
 * retry`, `archive backfill`) over temporary repositories with an injected
 * GitHub HTTP transport and a recording annotated-tag provider. It covers:
 *
 * - the annotated archive tag on the merged pull-request head and the merge
 *   report / transaction / capsule v5 `archive.created` outcomes;
 * - a credential-hit branch commit: no tag, kept branch, typed refused outcome
 *   and owner blocker;
 * - an idempotent same-target rerun that performs no provider write;
 * - a conflicting-target refusal that never moves the existing tag;
 * - `archive retry` completing a failed tag create/read-back;
 * - `archive backfill` dry-run by default and `--apply` creating only the
 *   resolved, parsed, in-range tags while skipping the rest.
 *
 * On the base tree the archive domain module declared by the change does not
 * exist yet; the top-level runtime probe below therefore fails before any
 * assertion with a module-resolution error (obligation redKind
 * `unresolved-import`), never `assertion-failure`. The probe uses a computed
 * runtime URL so the carrier stays typecheck-clean on the base tree.
 */
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parse as parseYaml } from "yaml";
import { type FileSystemFacts, nodeFileSystemFacts } from "../../packages/adapters/src/file/index";
import { type CliStreams, runCli } from "../../packages/cli/src/index";
import { createProductionComposer } from "../../packages/cli/src/production";
import type {
  BrandIdentity,
  CredentialPort,
  HarnessSpawnRunner,
  HarnessSpawnRunnerResult,
} from "../../packages/core/src/contracts/index";
import { parseCapsuleEvents } from "../../packages/core/src/domain/capsule";
import { parseOpenItemsValue } from "../../packages/core/src/domain/change-open-items";
import {
  createNodeStateEdge,
  createStateStore,
  readMergeTransactions,
  STATE_SCHEMA_VERSION,
} from "../../packages/core/src/state/index";
import { streamStarterFromRunner } from "../fixtures/harness/stream";
import {
  brandOf,
  cloneScopeFor,
  createHostFixture,
  stateOverrideVariable,
} from "../fixtures/projects/state-scope";
import { createRepository, git, removeDirectory } from "../fixtures/projects/temp-repos";

setDefaultTimeout(120_000);

// Base-tree runtime probe: the archive domain module is declared as an add in
// PH-04. A computed runtime URL keeps this typecheck-clean on base while the
// base run fails with "Cannot find module" -> obligation ERROR
// `unresolved-import` (never FAIL `assertion-failure`).
const archiveDomainUrl = new URL("../../packages/core/src/domain/archive.ts", import.meta.url).href;
const loadArchiveDomain = async (): Promise<unknown> => await import(archiveDomainUrl);
await loadArchiveDomain();

const REF = "GH-293";
const BACKFILL_HEAD_REF = "GH-793";
const BRANCH = "feat/GH-293/engine-first-operations";
const BASE = "main-tools";
const OWNER = "owner";
const REPOSITORY_URL = `https://github.com/${OWNER}/engine-first-merge`;
const REQUEST_URL = `${REPOSITORY_URL}/pull/301`;
const CLOCK_ISO = "2026-11-18T10:00:00.000Z";
const FIXTURE_BRANCH_COMMITS = 4;
const MERGED_AT = "2026-11-18T09:30:00Z";
const MERGE_COMMIT_SHA = "b1b2c3d4e5f60718293a4b5c6d7e8f9012345678";
const TAG_NAME = "archive/2026-11-18/GH-293";
const CHANGE_FOLDER = "doc/changes/2026-11/2026-11-18--GH-293--engine-first-operations";
const SECRET_PATH = "notes/acceptance-credential-canary.txt";
// Assembled at run time so the repository carries no credential-shaped literal.
const SECRET_CANARY = ["ghp", "GH546AcceptanceCanary1234567890"].join("_");
const TAG_FIELD_LABELS = [
  "Change-Ref",
  "Title",
  "Branch",
  "Branch-Head",
  "Base",
  "Squash",
  "Request",
  "Merged-At",
  "Change-Folder",
  "Steps",
  "Commits",
] as const;

type JsonRecord = Record<string, unknown>;
type TransportRequest = {
  readonly method: string;
  readonly url: string;
  readonly body?: string;
};
type ProviderReply = { readonly status: number; readonly body: unknown };
type ReplyHandler = (request: TransportRequest) => ProviderReply;

const isRecord = (value: unknown): value is JsonRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const recordOf = (value: unknown): JsonRecord => (isRecord(value) ? value : {});

const parseJsonBody = (body: string | undefined): JsonRecord => {
  if (body === undefined) return {};
  try {
    const parsed: unknown = JSON.parse(body);
    return recordOf(parsed);
  } catch {
    return {};
  }
};

const safeDecode = (value: string): string => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

const sha1Of = (text: string): string => createHash("sha1").update(text).digest("hex");

/* ------------------------------------------------------------------------- */
/* Recording annotated-tag provider (GitHub Git Data API shapes)              */
/* ------------------------------------------------------------------------- */

type StoredTagObject = {
  readonly sha: string;
  readonly tag: string;
  readonly message: string;
  readonly object: { readonly sha: string; readonly type: string };
  readonly tagger?: unknown;
};

type StoredTag = {
  readonly tagName: string;
  readonly tagObjectSha: string;
  readonly targetSha: string;
  readonly message: string;
};

type TagObjectPost = {
  readonly sha: string;
  readonly tag: string;
  readonly message: string;
  readonly targetSha: string;
  readonly type: string;
  readonly tagger?: unknown;
};

type RefPost = {
  readonly ref: string;
  readonly tagName: string;
  readonly sha: string;
  readonly targetSha: string;
};

type TagProvider = {
  readonly tags: Map<string, StoredTag>;
  readonly tagObjects: Map<string, StoredTagObject>;
  readonly tagObjectPosts: TagObjectPost[];
  readonly refPosts: RefPost[];
  readonly tagRequests: TransportRequest[];
  failCreate: boolean;
  failReadBack: boolean;
  hideReadsUntilCreateAttempt: boolean;
  createAttempted: boolean;
  onRefCreate?: (tagName: string) => void;
  readonly seedTag: (tagName: string, targetSha: string, message: string) => StoredTag;
  readonly handle: (request: TransportRequest) => ProviderReply | undefined;
};

const createTagProvider = (): TagProvider => {
  const tags = new Map<string, StoredTag>();
  const tagObjects = new Map<string, StoredTagObject>();
  const tagObjectPosts: TagObjectPost[] = [];
  const refPosts: RefPost[] = [];
  const tagRequests: TransportRequest[] = [];
  const provider: TagProvider = {
    tags,
    tagObjects,
    tagObjectPosts,
    refPosts,
    tagRequests,
    failCreate: false,
    failReadBack: false,
    hideReadsUntilCreateAttempt: false,
    createAttempted: false,
    seedTag: (tagName, targetSha, message) => {
      const tagObjectSha = sha1Of(`seed-tag-object:${tagName}:${targetSha}:${message}`);
      tagObjects.set(tagObjectSha, {
        sha: tagObjectSha,
        tag: tagName,
        message,
        object: { sha: targetSha, type: "commit" },
      });
      const stored: StoredTag = { tagName, tagObjectSha, targetSha, message };
      tags.set(tagName, stored);
      return stored;
    },
    handle: (request) => {
      const decoded = safeDecode(request.url);
      const pathPart = decoded.split("?")[0] ?? decoded;
      const isTagEndpoint = /\/git\/(?:tags|refs|ref\/tags|matching-refs\/tags)(?:\/|$)/u.test(
        pathPart,
      );
      if (!isTagEndpoint) return undefined;
      tagRequests.push(request);
      const method = request.method.toUpperCase();
      const visible = (): boolean =>
        !provider.hideReadsUntilCreateAttempt || provider.createAttempted;
      const tagObjectBySha = (sha: string): ProviderReply => {
        if (provider.failReadBack) {
          return { status: 500, body: { message: "synthetic read-back failure" } };
        }
        const stored = tagObjects.get(sha);
        return stored === undefined
          ? { status: 404, body: { message: "Not Found" } }
          : { status: 200, body: { ...stored } };
      };
      const exactRef = (rest: string): ProviderReply => {
        if (provider.failReadBack) {
          return { status: 500, body: { message: "synthetic read-back failure" } };
        }
        if (!visible()) return { status: 404, body: { message: "Not Found" } };
        const tagName = rest.startsWith("refs/tags/") ? rest.slice("refs/tags/".length) : rest;
        const stored = tags.get(tagName);
        return stored === undefined
          ? { status: 404, body: { message: "Not Found" } }
          : {
              status: 200,
              body: {
                ref: `refs/tags/${tagName}`,
                object: { sha: stored.tagObjectSha, type: "tag" },
              },
            };
      };
      const listRefs = (prefix: string): ProviderReply => {
        if (provider.failReadBack) {
          return { status: 500, body: { message: "synthetic read-back failure" } };
        }
        if (!visible()) return { status: 200, body: [] };
        const items = [...tags.values()]
          .filter((entry) => entry.tagName.startsWith(prefix))
          .map((entry) => ({
            ref: `refs/tags/${entry.tagName}`,
            object: { sha: entry.tagObjectSha, type: "tag" },
          }));
        return { status: 200, body: items };
      };

      if (method === "POST" && /\/git\/tags$/u.test(pathPart)) {
        provider.createAttempted = true;
        if (provider.failCreate) {
          return { status: 500, body: { message: "synthetic tag write failure" } };
        }
        const body = parseJsonBody(request.body);
        const tag = typeof body.tag === "string" ? body.tag : "";
        const message = typeof body.message === "string" ? body.message : "";
        const rawObject = body.object;
        const rawType = body.type;
        if (isRecord(rawObject) || typeof rawObject !== "string" || rawObject === "") {
          return {
            status: 422,
            body: { message: "Invalid request. object must be a commit sha string." },
          };
        }
        if (rawType !== "commit") {
          return { status: 422, body: { message: "Invalid request. type must be commit." } };
        }
        const targetSha = rawObject;
        const type = rawType;
        const tagger = body.tagger;
        const sha = sha1Of(
          `created-tag-object:${tag}:${targetSha}:${message}:${String(tagObjectPosts.length)}`,
        );
        const stored: StoredTagObject = {
          sha,
          tag,
          message,
          object: { sha: targetSha, type },
          ...(tagger === undefined ? {} : { tagger }),
        };
        tagObjects.set(sha, stored);
        tagObjectPosts.push({
          sha,
          tag,
          message,
          targetSha,
          type,
          ...(tagger === undefined ? {} : { tagger }),
        });
        return { status: 201, body: { ...stored } };
      }
      if (method === "POST" && /\/git\/refs\/?$/u.test(pathPart)) {
        provider.createAttempted = true;
        if (provider.failCreate) {
          return { status: 500, body: { message: "synthetic tag ref write failure" } };
        }
        const body = parseJsonBody(request.body);
        const ref = typeof body.ref === "string" ? body.ref : "";
        const sha = typeof body.sha === "string" ? body.sha : "";
        const tagName = ref.startsWith("refs/tags/") ? ref.slice("refs/tags/".length) : ref;
        if (tags.has(tagName)) {
          return { status: 422, body: { message: "Reference already exists" } };
        }
        const object = tagObjects.get(sha);
        const targetSha = object?.object.sha ?? "";
        const stored: StoredTag = {
          tagName,
          tagObjectSha: sha,
          targetSha,
          message: object?.message ?? "",
        };
        tags.set(tagName, stored);
        refPosts.push({ ref, tagName, sha, targetSha });
        provider.onRefCreate?.(tagName);
        return { status: 201, body: { ref, object: { sha, type: "tag" } } };
      }
      if (method === "GET" && /\/git\/tags\/[0-9a-f]{40}$/u.test(pathPart)) {
        const slash = pathPart.lastIndexOf("/");
        return tagObjectBySha(slash < 0 ? "" : pathPart.slice(slash + 1));
      }
      if (method === "GET" && pathPart.includes("/git/matching-refs/tags/")) {
        const marker = "/git/matching-refs/tags/";
        const index = pathPart.indexOf(marker);
        const rest = index < 0 ? "" : pathPart.slice(index + marker.length);
        return listRefs(rest);
      }
      if (method === "GET" && pathPart.includes("/git/ref/tags/")) {
        const marker = "/git/ref/tags/";
        const index = pathPart.indexOf(marker);
        const rest = index < 0 ? "" : pathPart.slice(index + marker.length);
        return exactRef(rest);
      }
      if (method === "GET" && pathPart.includes("/git/refs/tags/")) {
        const marker = "/git/refs/tags/";
        const index = pathPart.indexOf(marker);
        const rest = index < 0 ? "" : pathPart.slice(index + marker.length);
        return listRefs(rest);
      }
      return { status: 404, body: { message: "Not Found" } };
    },
  };
  return provider;
};

/* ------------------------------------------------------------------------- */
/* Production CLI harness over a real temporary repository                    */
/* ------------------------------------------------------------------------- */

type FixtureCommit = { readonly path: string; readonly content: string };

type DefaultProvider = {
  readonly handle: ReplyHandler;
  readonly isLanded: () => boolean;
};

const createDefaultProvider = (input: {
  readonly headSha: string;
  readonly baseSha: string;
}): DefaultProvider => {
  let landed = false;
  const mergedBody = (): JsonRecord => ({
    number: 301,
    state: "closed",
    merged_at: MERGED_AT,
    merged: true,
    title: "Engine-first operations",
    html_url: REQUEST_URL,
    commits: FIXTURE_BRANCH_COMMITS,
    head: { ref: BRANCH, sha: input.headSha },
    base: { ref: BASE, sha: input.baseSha },
    merge_commit_sha: MERGE_COMMIT_SHA,
  });
  const openBody = (): JsonRecord => ({
    number: 301,
    state: "open",
    title: "Engine-first operations",
    html_url: REQUEST_URL,
    head: { ref: BRANCH, sha: input.headSha },
    base: { ref: BASE, sha: input.baseSha },
    commits: FIXTURE_BRANCH_COMMITS,
    changed_files: 1,
  });
  const handle: ReplyHandler = (request) => {
    const { method, url } = request;
    if (url.includes("/issues/")) {
      const number = Number(url.match(/issues\/(\d+)/u)?.[1] ?? 0);
      return {
        status: 200,
        body: {
          number,
          title: "Engine-first operations",
          state: "open",
          labels: [],
          updated_at: "2026-11-18T09:59:00Z",
        },
      };
    }
    if (url.includes("/check-runs")) {
      return {
        status: 200,
        body: {
          check_runs: [
            { id: 7001, name: "CI / test", status: "completed", conclusion: "success" },
            { id: 7002, name: "CI / lint", status: "completed", conclusion: "success" },
          ],
        },
      };
    }
    if (url.includes("/graphql")) return { status: 200, body: { data: {} } };
    if (url.includes("/pulls?")) {
      if (url.includes("state=closed")) {
        return {
          status: 200,
          body: landed ? [mergedBody()] : [],
        };
      }
      return { status: 200, body: landed ? [] : [openBody()] };
    }
    if (method.toUpperCase() !== "GET" && url.endsWith("/merge")) {
      landed = true;
      return { status: 200, body: { merged: true } };
    }
    if (url.includes("/pulls/301") || /\/pulls\/\d+(?:$|\?)/u.test(url)) {
      if (landed) return { status: 200, body: mergedBody() };
      return {
        status: 200,
        body: { ...openBody(), mergeable: true, mergeable_state: "clean" },
      };
    }
    return { status: 404, body: {} };
  };
  return { handle, isLanded: () => landed };
};

type StepCommit = { readonly stepId: string; readonly sha: string };

const buildCheckout = (
  base: string,
  commits: readonly FixtureCommit[],
): {
  readonly root: string;
  readonly headSha: string;
  readonly baseSha: string;
  readonly stepCommits: readonly StepCommit[];
} => {
  const root = createRepository(base, "checkout");
  git(root, ["config", "user.name", "GH-546 fixture"]);
  git(root, ["config", "user.email", "fixture@example.invalid"]);
  git(root, ["checkout", "-b", BASE]);
  git(root, ["remote", "add", "origin", `${REPOSITORY_URL}.git`]);
  const workflowDirectory = join(root, ".github/workflows");
  mkdirSync(workflowDirectory, { recursive: true });
  writeFileSync(
    join(workflowDirectory, "ci.yml"),
    [
      "jobs:",
      "  'CI / test':",
      "    steps: [echo]",
      "  'CI / lint':",
      "    steps: [echo]",
      "",
    ].join("\n"),
    "utf8",
  );
  git(root, ["add", "-A"]);
  git(root, ["commit", "-m", "chore: seed the CI workflow"]);
  const baseSha = git(root, ["rev-parse", "HEAD"]).trim();
  git(root, ["checkout", "-B", BRANCH, BASE]);
  const stepCommits: StepCommit[] = [];
  const stepCommit = (stepId: string, subject: string, files: readonly FixtureCommit[]): void => {
    for (const commit of files) {
      const file = join(root, commit.path);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, commit.content, "utf8");
      git(root, ["add", commit.path]);
    }
    git(root, ["commit", "-m", subject, "-m", `Step: ${stepId}`]);
    stepCommits.push({ stepId, sha: git(root, ["rev-parse", "HEAD"]).trim() });
  };
  stepCommit("PH-01-S01", `feat: fixture work (${REF})`, [
    { path: "notes/step-one.txt", content: "fixture step one\n" },
  ]);
  stepCommit("PH-01-S02", `feat: fixture second step (${REF})`, [
    { path: "notes/step-two.txt", content: "fixture step two\n" },
  ]);
  stepCommit("PH-01-S03", `docs(${REF}): declare the change branch`, [
    {
      path: join(CHANGE_FOLDER, `chg-${REF}-pm-notes.yaml`),
      content: [
        `change_id: ${REF}`,
        'title: "Engine-first operations"',
        `branch: ${BRANCH}`,
        "phases:",
        "  clarify_scope: { started: 2026-11-18T06:00:00.000Z, completed: 2026-11-18T06:00:00.000Z }",
        "notes: []",
        "",
      ].join("\n"),
    },
  ]);
  stepCommit("PH-02-S01", `test: fixture verification (${REF})`, [
    { path: "notes/step-four.txt", content: "fixture step four\n" },
  ]);
  commits.forEach((commit, index) => {
    const stepId = `PH-03-S${String(index + 1).padStart(2, "0")}`;
    stepCommit(stepId, `chore: fixture ${commit.path}`, [commit]);
  });
  const headSha = git(root, ["rev-parse", "HEAD"]).trim();
  return { root, headSha, baseSha, stepCommits };
};

type AcceptanceHarnessOptions = {
  readonly label: string;
  readonly commits?: readonly FixtureCommit[];
  readonly configYaml?: string;
  readonly tagProvider: TagProvider;
  readonly reply?: (request: TransportRequest, fallback: ReplyHandler) => ProviderReply | undefined;
};

type HarnessRun = {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly envelope?: Record<string, unknown>;
};

type HarnessStore = ReturnType<typeof createStateStore>;

type AcceptanceHarness = {
  readonly checkout: string;
  readonly headSha: string;
  readonly baseSha: string;
  readonly stepCommits: readonly StepCommit[];
  readonly store: HarnessStore;
  readonly requests: readonly TransportRequest[];
  readonly run: (argv: readonly string[]) => Promise<HarnessRun>;
  readonly dispose: () => void;
};

const createAcceptanceHarness = (options: AcceptanceHarnessOptions): AcceptanceHarness => {
  const brand: BrandIdentity = brandOf();
  const host = createHostFixture(options.label, { brand });
  const base = `${host.hostRoot}-acceptance-checkout`;
  const checkout = buildCheckout(base, options.commits ?? []);
  const transportRequests: TransportRequest[] = [];
  const defaultProvider = createDefaultProvider({
    headSha: checkout.headSha,
    baseSha: checkout.baseSha,
  });
  const nodeFs = nodeFileSystemFacts();
  const configurationFs: FileSystemFacts = {
    exists: (path: string) =>
      path.endsWith("config.yaml") ? options.configYaml !== undefined : nodeFs.exists(path),
    readText: (path: string) =>
      path.endsWith("config.yaml") ? (options.configYaml ?? "") : nodeFs.readText(path),
  };
  const scope = cloneScopeFor({
    cwd: checkout.root,
    hostRoot: host.hostRoot,
    home: host.home,
    brand,
  });
  if (scope.scope.kind !== "project") {
    throw new Error("the GH-546 acceptance fixture is not a project scope");
  }
  const stateLocation = scope.scope.stateLocation;
  const store = createStateStore(
    {
      level: "local",
      workspaceId: "default",
      fenceNamespace: "cli",
      schemaVersion: STATE_SCHEMA_VERSION,
      stateDirectory: stateLocation,
    },
    { driver: "jsonl", edge: createNodeStateEdge() },
  );
  const spawnRunner: HarnessSpawnRunner = async (): Promise<HarnessSpawnRunnerResult> => ({
    stdout: JSON.stringify({ session: { id: "ses-gh546" }, result: { completion: "complete" } }),
    stderr: "",
    status: 0,
    timedOut: false,
  });
  const credentials: CredentialPort = {
    resolve: () => ({ ok: true, material: { value: "synthetic-merge-read" } }),
  };
  const composeProgram = () => {
    const composer = createProductionComposer({
      harnessVersionProbe: async () => ({ status: "answered" as const, stdout: "opencode v2.3.2" }),
      environment: {
        HOME: host.home,
        PATH: "/synthetic/bin",
        [stateOverrideVariable(brand)]: host.hostRoot,
      },
      cwd: checkout.root,
      homeDirectory: host.home,
      workingName: "delivery-os",
      repositoryFacts: { originUrl: REPOSITORY_URL },
      harnessSpawnRunner: spawnRunner,
      harnessSpawnStarter: streamStarterFromRunner(spawnRunner),
      credentials,
      githubTransport: {
        send: async (request) => {
          const recorded: TransportRequest = {
            method: request.method,
            url: request.url,
            ...(request.body === undefined ? {} : { body: request.body }),
          };
          transportRequests.push(recorded);
          const tagReply = options.tagProvider.handle(recorded);
          const reply =
            tagReply ??
            options.reply?.(recorded, defaultProvider.handle) ??
            defaultProvider.handle(recorded);
          return { status: reply.status, body: reply.body };
        },
      },
      configurationFs,
      clock: { nowMs: () => Date.parse(CLOCK_ISO), nowIso: () => CLOCK_ISO },
    });
    return composer(brand);
  };
  let ordinal = 0;
  const run = async (argv: readonly string[]): Promise<HarnessRun> => {
    const out: string[] = [];
    const err: string[] = [];
    const streams: CliStreams = {
      stdout: { write: (chunk: string) => out.push(chunk) },
      stderr: { write: (chunk: string) => err.push(chunk) },
    };
    ordinal += 1;
    const program = await composeProgram();
    const exitCode = await runCli(argv, streams, {
      brand,
      clock: { now: () => Date.parse(CLOCK_ISO) },
      newRunId: () => `run-gh546-acceptance-${String(ordinal)}`,
      secrets: [],
      program,
    });
    const stdout = out.join("");
    const stderr = err.join("");
    const trimmed = stdout.trim();
    let envelope: Record<string, unknown> | undefined;
    if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
      try {
        const parsed: unknown = JSON.parse(trimmed);
        if (isRecord(parsed)) envelope = parsed;
      } catch {
        envelope = undefined;
      }
    }
    return {
      exitCode,
      stdout,
      stderr,
      ...(envelope === undefined ? {} : { envelope }),
    };
  };
  return {
    checkout: checkout.root,
    headSha: checkout.headSha,
    baseSha: checkout.baseSha,
    stepCommits: checkout.stepCommits,
    store,
    requests: transportRequests,
    run,
    dispose: () => {
      removeDirectory(base);
      host.dispose();
    },
  };
};

/* ------------------------------------------------------------------------- */
/* Observation helpers                                                        */
/* ------------------------------------------------------------------------- */

const envelopeOf = (run: HarnessRun): { data?: JsonRecord; error?: JsonRecord } => {
  const raw = run.envelope ?? {};
  const data = isRecord(raw.data) ? raw.data : undefined;
  const error = isRecord(raw.error) ? raw.error : undefined;
  return {
    ...(data === undefined ? {} : { data }),
    ...(error === undefined ? {} : { error }),
  };
};

const dataOf = (run: HarnessRun): JsonRecord => {
  const { data, error } = envelopeOf(run);
  if (data === undefined) {
    throw new Error(
      `expected a data envelope, received error=${JSON.stringify(error ?? {})} stderr=${run.stderr.slice(0, 400)}`,
    );
  }
  return data;
};

const postLandingOf = (data: JsonRecord): { readonly id: string; readonly status: string }[] => {
  const raw = data.postLanding;
  if (!Array.isArray(raw)) return [];
  return raw.filter(isRecord).map((entry) => ({
    id: String(entry.id),
    status: String(entry.status),
  }));
};

const branchExists = (root: string, branch: string): boolean => {
  try {
    git(root, ["rev-parse", "--verify", `refs/heads/${branch}`]);
    return true;
  } catch {
    return false;
  }
};

const eventsPathOf = (root: string): string => join(root, CHANGE_FOLDER, "events.jsonl");

const readArchiveEvents = (
  root: string,
): { readonly records: JsonRecord[]; readonly text: string } => {
  const file = eventsPathOf(root);
  if (!existsSync(file)) return { records: [], text: "" };
  const text = readFileSync(file, "utf8");
  const parsed = parseCapsuleEvents(text);
  if (!parsed.ok) {
    throw new Error(`events.jsonl did not parse: ${parsed.code} ${parsed.detail}`);
  }
  const records = parsed.events
    .map((event) => recordOf(event))
    .filter((event) => event.kind === "archive.created");
  return { records, text };
};

const openItemsQuestionsOf = (root: string): readonly JsonRecord[] => {
  const file = join(root, CHANGE_FOLDER, `chg-${REF}-open-items.yaml`);
  expect(existsSync(file)).toBe(true);
  if (!existsSync(file)) return [];
  const parsedYaml: unknown = parseYaml(readFileSync(file, "utf8"));
  const parsed = parseOpenItemsValue(parsedYaml);
  if (!parsed.ok) {
    throw new Error(
      `open-items document invalid: ${parsed.issues.map((issue) => `${issue.field}: ${issue.detail}`).join("; ")}`,
    );
  }
  return parsed.document.questions.map((question) => recordOf(question));
};

const assertArchiveMessage = (message: string): void => {
  const lines = message.split("\n");
  expect(lines[0]).toBe(`Archive of ${REF}`);
  let cursor = -1;
  for (const label of TAG_FIELD_LABELS) {
    const pattern = new RegExp(`^${label}:`, "u");
    const index = lines.findIndex((line, position) => position > cursor && pattern.test(line));
    expect(index, `${label} line present in order`).toBeGreaterThan(cursor);
    cursor = index;
  }
  expect(message).toContain(`Change-Ref: ${REF}`);
  expect(lines.some((line) => line.startsWith("Steps:"))).toBe(true);
  for (const line of lines) {
    expect(line.length).toBeLessThanOrEqual(120);
  }
};

const landWithDryRun = async (harness: AcceptanceHarness): Promise<HarnessRun> => {
  const dryRun = await harness.run(["merge", REF, "--dry-run", "--json"]);
  expect(dryRun.exitCode, `${dryRun.stdout}\n${dryRun.stderr}`).toBe(0);
  return harness.run(["merge", REF, "--json"]);
};

const serializedOf = (value: unknown): string => JSON.stringify(value);

const containsToken = (value: unknown, token: string): boolean =>
  serializedOf(value).toLowerCase().includes(token.toLowerCase());

/* ------------------------------------------------------------------------- */
/* Acceptance cases                                                           */
/* ------------------------------------------------------------------------- */

describe("GH-546 AC-17 command-level archive acceptance", () => {
  test("a landing creates the annotated archive tag and records capsule v5 archive.created, merge report and transaction outcomes", async () => {
    const tagProvider = createTagProvider();
    const harness = createAcceptanceHarness({ label: "gh546-accept-success", tagProvider });
    try {
      const branchAtCreate: boolean[] = [];
      tagProvider.onRefCreate = () => {
        branchAtCreate.push(branchExists(harness.checkout, BRANCH));
      };
      const run = await landWithDryRun(harness);
      expect(run.exitCode, `${run.stdout}\n${run.stderr}`).toBe(0);
      const data = dataOf(run);
      expect(data.result).toBe("merged");

      const postLanding = postLandingOf(data);
      expect(postLanding.map((step) => step.id)).toEqual([
        "archive-tag",
        "branch-deletion",
        "closeout-ready",
      ]);
      expect(postLanding.every((step) => step.status === "ok")).toBe(true);

      const archive = recordOf(data.archive);
      expect(archive.outcome).toBe("created");
      expect(archive.tagName).toBe(TAG_NAME);
      expect(archive.targetSha).toBe(harness.headSha);

      expect(tagProvider.tagObjectPosts).toHaveLength(1);
      expect(tagProvider.refPosts).toHaveLength(1);
      const postedTagObject = tagProvider.tagObjectPosts[0];
      expect(postedTagObject?.tag).toBe(TAG_NAME);
      expect(postedTagObject?.targetSha).toBe(harness.headSha);
      expect(postedTagObject?.type).toBe("commit");
      const storedTag = tagProvider.tags.get(TAG_NAME);
      expect(storedTag?.targetSha).toBe(harness.headSha);
      const tagObject =
        storedTag === undefined ? undefined : tagProvider.tagObjects.get(storedTag.tagObjectSha);
      expect(tagObject?.tag).toBe(TAG_NAME);
      expect(tagObject?.object).toEqual({ sha: harness.headSha, type: "commit" });
      const message = String(tagObject?.message ?? "");
      expect(postedTagObject?.message).toBe(message);
      assertArchiveMessage(message);
      expect(message).toContain(`Change-Ref: ${REF}`);
      expect(message).toMatch(/^Title: Engine-first operations$/mu);
      expect(message).toContain(`Branch: ${BRANCH}`);
      expect(message).toContain(`Branch-Head: ${harness.headSha}`);
      expect(message).toContain(`Base: ${harness.baseSha}`);
      expect(message).toContain(`Squash: ${MERGE_COMMIT_SHA}`);
      expect(message).toContain(`Request: ${REQUEST_URL}`);
      expect(message).toContain(`Merged-At: ${MERGED_AT}`);
      expect(message).toContain(`Change-Folder: ${CHANGE_FOLDER}`);
      expect(message).toMatch(/^Commits: 4$/mu);
      for (const step of harness.stepCommits.slice(0, 3)) {
        expect(message).toContain(`Steps: ${step.stepId} ${step.sha}`);
      }
      const postedTagger = recordOf(tagProvider.tagObjectPosts[0]?.tagger);
      expect(postedTagger.name).toBe("GH-546 fixture");
      expect(postedTagger.email).toBe("fixture@example.invalid");
      expect(branchAtCreate).toEqual([true]);
      expect(branchExists(harness.checkout, BRANCH)).toBe(false);

      const transactions = readMergeTransactions(harness.store, REF);
      expect(transactions.ok).toBe(true);
      if (!transactions.ok) return;
      expect(transactions.records).toHaveLength(1);
      const transaction = recordOf(transactions.records[0]);
      expect(transaction.result).toBe("merged");
      const transactionArchive = recordOf(transaction.archive);
      expect(transactionArchive.outcome).toBe("created");
      expect(transactionArchive.tagName).toBe(TAG_NAME);
      expect(transactionArchive.targetSha).toBe(harness.headSha);
      expect(postLandingOf(transaction)).toEqual(postLanding);

      const events = readArchiveEvents(harness.checkout);
      expect(events.records).toHaveLength(1);
      const event = events.records[0] ?? {};
      expect(event.schemaId).toBe("delivery.capsule.event.v5");
      expect(event.kind).toBe("archive.created");
      expect(event.writer).toBe("archive");
      expect(recordOf(event.payload).outcome).toBe("created");
      expect(recordOf(event.payload).tagName).toBe(TAG_NAME);
      expect(recordOf(event.payload).targetSha).toBe(harness.headSha);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("a credential finding in a branch commit creates no tag, keeps the branch, publishes an owner blocker and records a typed refused outcome", async () => {
    const tagProvider = createTagProvider();
    const harness = createAcceptanceHarness({
      label: "gh546-accept-credential",
      tagProvider,
      commits: [
        { path: SECRET_PATH, content: `token = "${SECRET_CANARY}"\n` },
        { path: "notes/benign.txt", content: "an unrelated follow-up commit\n" },
      ],
    });
    try {
      const run = await landWithDryRun(harness);
      expect(run.exitCode, `${run.stdout}\n${run.stderr}`).toBe(0);
      const data = dataOf(run);
      expect(data.result).toBe("merged");

      const postLanding = postLandingOf(data);
      expect(postLanding.map((step) => step.id)).toEqual([
        "archive-tag",
        "branch-deletion",
        "closeout-ready",
      ]);
      expect(postLanding.find((step) => step.id === "archive-tag")?.status).not.toBe("ok");
      expect(postLanding.find((step) => step.id === "branch-deletion")?.status).not.toBe("ok");

      const archive = recordOf(data.archive);
      expect(archive.outcome).toBe("refused");
      const archiveText = serializedOf(archive).toLowerCase();
      expect(archiveText).toMatch(/secret|credential/u);
      expect(serializedOf(data)).not.toContain(SECRET_CANARY);

      expect(tagProvider.tagObjectPosts).toHaveLength(0);
      expect(tagProvider.refPosts).toHaveLength(0);
      expect(tagProvider.tags.size).toBe(0);
      expect(branchExists(harness.checkout, BRANCH)).toBe(true);

      const transactions = readMergeTransactions(harness.store, REF);
      expect(transactions.ok).toBe(true);
      if (!transactions.ok) return;
      const transaction = recordOf(transactions.records[0]);
      expect(transaction.result).toBe("merged");
      expect(recordOf(transaction.archive).outcome).toBe("refused");

      const events = readArchiveEvents(harness.checkout);
      expect(events.records).toHaveLength(1);
      const event = events.records[0] ?? {};
      expect(event.schemaId).toBe("delivery.capsule.event.v5");
      expect(event.kind).toBe("archive.created");
      expect(event.writer).toBe("archive");
      expect(recordOf(event.payload).outcome).toBe("refused");
      expect(events.text).not.toContain(SECRET_CANARY);

      const questions = openItemsQuestionsOf(harness.checkout);
      expect(questions.length).toBeGreaterThan(0);
      expect(
        questions.some((question) =>
          /secret|credential|archive/iu.test(String(question.text ?? "")),
        ),
      ).toBe(true);
      const openItemsText = readFileSync(
        join(harness.checkout, CHANGE_FOLDER, `chg-${REF}-open-items.yaml`),
        "utf8",
      );
      expect(openItemsText).not.toContain(SECRET_CANARY);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("an idempotent rerun whose tag exists with the same target performs no provider write and records already-present", async () => {
    const tagProvider = createTagProvider();
    const harness = createAcceptanceHarness({ label: "gh546-accept-idempotent", tagProvider });
    try {
      const seeded = tagProvider.seedTag(TAG_NAME, harness.headSha, `Archive of ${REF}`);
      const run = await landWithDryRun(harness);
      expect(run.exitCode, `${run.stdout}\n${run.stderr}`).toBe(0);
      const data = dataOf(run);
      expect(data.result).toBe("merged");
      const archive = recordOf(data.archive);
      expect(archive.outcome).toBe("already-present");
      expect(archive.tagName).toBe(TAG_NAME);
      expect(archive.targetSha).toBe(harness.headSha);

      expect(tagProvider.tagObjectPosts).toHaveLength(0);
      expect(tagProvider.refPosts).toHaveLength(0);
      const stored = tagProvider.tags.get(TAG_NAME);
      expect(stored?.tagObjectSha).toBe(seeded.tagObjectSha);
      expect(stored?.targetSha).toBe(harness.headSha);
      expect(branchExists(harness.checkout, BRANCH)).toBe(false);
      const postLanding = postLandingOf(data);
      expect(postLanding.map((step) => step.id)).toEqual([
        "archive-tag",
        "branch-deletion",
        "closeout-ready",
      ]);
      expect(postLanding.every((step) => step.status === "ok")).toBe(true);

      const events = readArchiveEvents(harness.checkout);
      expect(events.records).toHaveLength(1);
      const event = events.records[0] ?? {};
      expect(event.schemaId).toBe("delivery.capsule.event.v5");
      expect(event.writer).toBe("archive");
      expect(recordOf(event.payload).outcome).toBe("already-present");
      expect(recordOf(event.payload).tagName).toBe(TAG_NAME);
      expect(recordOf(event.payload).targetSha).toBe(harness.headSha);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("a conflicting existing target refuses the archive with a typed outcome and never moves the tag or deletes the branch", async () => {
    const tagProvider = createTagProvider();
    tagProvider.hideReadsUntilCreateAttempt = true;
    const harness = createAcceptanceHarness({ label: "gh546-accept-conflict", tagProvider });
    try {
      const otherTarget = "d".repeat(40);
      const seeded = tagProvider.seedTag(TAG_NAME, otherTarget, `Archive of ${REF}`);
      const run = await landWithDryRun(harness);
      expect(run.exitCode, `${run.stdout}\n${run.stderr}`).toBe(0);
      const data = dataOf(run);
      expect(data.result).toBe("merged");
      const archive = recordOf(data.archive);
      expect(archive.outcome).toBe("refused");

      const postLanding = postLandingOf(data);
      expect(postLanding.map((step) => step.id)).toEqual([
        "archive-tag",
        "branch-deletion",
        "closeout-ready",
      ]);
      expect(postLanding.find((step) => step.id === "archive-tag")?.status).not.toBe("ok");
      expect(postLanding.find((step) => step.id === "branch-deletion")?.status).not.toBe("ok");
      expect(branchExists(harness.checkout, BRANCH)).toBe(true);

      const stored = tagProvider.tags.get(TAG_NAME);
      expect(stored?.tagObjectSha).toBe(seeded.tagObjectSha);
      expect(stored?.targetSha).toBe(otherTarget);

      const events = readArchiveEvents(harness.checkout);
      expect(events.records).toHaveLength(1);
      const event = events.records[0] ?? {};
      expect(event.schemaId).toBe("delivery.capsule.event.v5");
      expect(event.writer).toBe("archive");
      expect(recordOf(event.payload).outcome).toBe("refused");
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("a failed tag create keeps the branch, records a refused outcome and archive retry completes the tag on the merged head", async () => {
    const tagProvider = createTagProvider();
    tagProvider.failCreate = true;
    const harness = createAcceptanceHarness({ label: "gh546-accept-retry", tagProvider });
    try {
      const failed = await landWithDryRun(harness);
      expect(failed.exitCode, `${failed.stdout}\n${failed.stderr}`).toBe(0);
      const failedData = dataOf(failed);
      expect(failedData.result).toBe("merged");
      expect(recordOf(failedData.archive).outcome).toBe("refused");
      expect(branchExists(harness.checkout, BRANCH)).toBe(true);
      expect(tagProvider.tags.size).toBe(0);
      const failedEvent = readArchiveEvents(harness.checkout);
      expect(failedEvent.records).toHaveLength(1);
      expect(recordOf(failedEvent.records[0]?.payload).outcome).toBe("refused");

      tagProvider.failCreate = false;
      const refPostsBefore = tagProvider.refPosts.length;
      const retry = await harness.run(["archive", "retry", REF, "--json"]);
      expect(retry.exitCode, `${retry.stdout}\n${retry.stderr}`).toBe(0);
      const retryData = dataOf(retry);
      expect(containsToken(retryData, TAG_NAME)).toBe(true);
      expect(containsToken(retryData, "created")).toBe(true);

      const stored = tagProvider.tags.get(TAG_NAME);
      expect(stored?.targetSha).toBe(harness.headSha);
      expect(tagProvider.refPosts.length).toBe(refPostsBefore + 1);
      expect(tagProvider.refPosts.at(-1)?.tagName).toBe(TAG_NAME);
      const tagObject =
        stored === undefined ? undefined : tagProvider.tagObjects.get(stored.tagObjectSha);
      assertArchiveMessage(String(tagObject?.message ?? ""));
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("archive backfill defaults to dry-run and --apply archives only resolved parsed in-range landed requests", async () => {
    const tagProvider = createTagProvider();
    const harness = createAcceptanceHarness({
      label: "gh546-accept-backfill",
      tagProvider,
      reply: (request, fallback) => {
        if (request.url.includes("/pulls?") && request.url.includes("state=closed")) {
          return {
            status: 200,
            body: [
              {
                number: 701,
                state: "closed",
                merged_at: "2026-11-10T12:00:00Z",
                merged: true,
                head: { ref: "feat/GH-791/backfill-existing", sha: harness.headSha },
                base: { ref: BASE },
                title: "feat: already archived",
              },
              {
                number: 702,
                state: "closed",
                merged_at: "2026-11-12T12:00:00Z",
                merged: true,
                head: { ref: "feat/GH-793/backfill-resolved", sha: harness.headSha },
                base: { ref: BASE },
                title: "feat: resolved entry",
              },
              {
                number: 703,
                state: "closed",
                merged_at: "2026-11-13T12:00:00Z",
                merged: true,
                head: { ref: "feat/GH-794/unresolved-head", sha: "e".repeat(40) },
                base: { ref: BASE },
                title: "feat: unresolved head",
              },
              {
                number: 704,
                state: "closed",
                merged_at: "2026-11-14T12:00:00Z",
                merged: true,
                head: { ref: "release/no-ref", sha: harness.headSha },
                base: { ref: BASE },
                title: "release without tracker ref",
              },
              {
                number: 705,
                state: "closed",
                merged_at: "2026-10-01T12:00:00Z",
                merged: true,
                head: { ref: "feat/GH-799/too-old", sha: harness.headSha },
                base: { ref: BASE },
                title: "feat: before since",
              },
            ],
          };
        }
        return fallback(request);
      },
    });
    try {
      const existingTagName = "archive/2026-11-10/GH-791";
      const existingSeeded = tagProvider.seedTag(
        existingTagName,
        harness.headSha,
        "Archive of GH-791",
      );
      const targetTagName = "archive/2026-11-12/GH-793";

      const dryRun = await harness.run(["archive", "backfill", "--since", "2026-11-01", "--json"]);
      expect(dryRun.exitCode, `${dryRun.stdout}\n${dryRun.stderr}`).toBe(0);
      const dryData = dataOf(dryRun);
      expect(containsToken(dryData, BACKFILL_HEAD_REF)).toBe(true);
      expect(containsToken(dryData, "planned")).toBe(true);
      expect(containsToken(dryData, "skipped")).toBe(true);
      expect(tagProvider.tagObjectPosts).toHaveLength(0);
      expect(tagProvider.refPosts).toHaveLength(0);
      expect(harness.requests.some((request) => request.url.includes("state=closed"))).toBe(true);
      expect(harness.requests.some((request) => /[?&]per_page=25(?:&|$)/u.test(request.url))).toBe(
        true,
      );

      const apply = await harness.run([
        "archive",
        "backfill",
        "--since",
        "2026-11-01",
        "--apply",
        "--json",
      ]);
      expect(apply.exitCode, `${apply.stdout}\n${apply.stderr}`).toBe(0);
      const applyData = dataOf(apply);
      expect(containsToken(applyData, BACKFILL_HEAD_REF)).toBe(true);
      expect(containsToken(applyData, "created")).toBe(true);

      expect(tagProvider.refPosts).toHaveLength(1);
      expect(tagProvider.refPosts[0]?.tagName).toBe(targetTagName);
      expect(tagProvider.tags.get(targetTagName)?.targetSha).toBe(harness.headSha);
      expect(tagProvider.tags.has("archive/2026-11-13/GH-794")).toBe(false);
      expect(tagProvider.tags.has("archive/2026-11-14/GH-704")).toBe(false);
      expect(tagProvider.tags.has("archive/2026-10-01/GH-799")).toBe(false);
      const existingAfter = tagProvider.tags.get(existingTagName);
      expect(existingAfter?.tagObjectSha).toBe(existingSeeded.tagObjectSha);
      expect(existingAfter?.targetSha).toBe(harness.headSha);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("the recording tag provider rejects a nested-object POST /git/tags body with HTTP 422 and stores the flat request", () => {
    const tagProvider = createTagProvider();
    const targetSha = "1".repeat(40);
    const nested = tagProvider.handle({
      method: "POST",
      url: "https://api.github.invalid/repos/group-placeholder/project-placeholder/git/tags",
      body: JSON.stringify({
        tag: TAG_NAME,
        message: "Archive message",
        object: { sha: targetSha, type: "commit" },
        tagger: { name: "Fixture", email: "fixture@example.invalid" },
      }),
    });
    expect(nested?.status).toBe(422);
    expect(tagProvider.tagObjects.size).toBe(0);
    expect(tagProvider.tagObjectPosts).toHaveLength(0);
    expect(tagProvider.refPosts).toHaveLength(0);

    const missingType = tagProvider.handle({
      method: "POST",
      url: "https://api.github.invalid/repos/group-placeholder/project-placeholder/git/tags",
      body: JSON.stringify({
        tag: TAG_NAME,
        message: "Archive message",
        object: targetSha,
        tagger: { name: "Fixture", email: "fixture@example.invalid" },
      }),
    });
    expect(missingType?.status).toBe(422);
    expect(tagProvider.tagObjects.size).toBe(0);

    const flat = tagProvider.handle({
      method: "POST",
      url: "https://api.github.invalid/repos/group-placeholder/project-placeholder/git/tags",
      body: JSON.stringify({
        tag: TAG_NAME,
        message: "Archive message",
        object: targetSha,
        type: "commit",
        tagger: { name: "Fixture", email: "fixture@example.invalid" },
      }),
    });
    expect(flat?.status).toBe(201);
    expect(tagProvider.tagObjectPosts).toHaveLength(1);
    expect(tagProvider.tagObjectPosts[0]?.tag).toBe(TAG_NAME);
    expect(tagProvider.tagObjectPosts[0]?.targetSha).toBe(targetSha);
    expect(tagProvider.tagObjectPosts[0]?.type).toBe("commit");
    expect(tagProvider.tagObjectPosts[0]?.message).toBe("Archive message");
    expect(tagProvider.tagObjects.size).toBe(1);
  }, 30_000);
});

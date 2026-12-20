/**
 * The contract write/CLI harness (GH-435 phase 4).
 *
 * A temporary change folder, the delivered contract store adapter, the delivered
 * capsule producer, a recording commit primitive and the delivered command
 * definition. Nothing here is production code: every port is wired the way the
 * production composition wires it, so the cases exercise the real order.
 */

import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createChangeLockPort, parseContractYaml } from "@delivery-os/adapters/file";
import {
  type ContractWriteOutcome,
  type ContractWriteRequest,
  type ContractWriteRuntime,
  type ImpactFacts,
  type ImpactScanDiagnostics,
  parseCapsuleEvents,
  parseContractDocument,
  runContractWrite,
} from "@delivery-os/core";
import type {
  CapsuleEvent,
  ChangeRegisterGrammar,
  ContractDocument,
  ContractFileStore,
  ContractMilestoneExpectation,
  ContractYamlPort,
} from "@delivery-os/core/contracts";
import { createContractFileStore } from "../../../../packages/adapters/src/file/contract";
import { createCapsuleProducerPort } from "../../../../packages/cli/src/edge";
import type { SurfaceMapRead } from "../../../../packages/core/src/domain/surface-map";
import type {
  ContractCommandRuntime,
  ContractReadResult,
  ContractRevisionRecord,
} from "../../../packages/cli/src/commands/contract";

/** The fixed clock and identity every case injects. */
export const NOW = "2026-12-04T10:00:00Z";
export const CHANGE_REF = "GH-901";
export const FOLDER = "doc/changes/2026-12/2026-12-04--GH-901--probe";

/** The injected register grammar: the prefixes the contract allocates. */
export const GRAMMAR: ChangeRegisterGrammar = {
  schemaVersion: "id-prefix.v1",
  separator: "-",
  prefixPattern: "^[A-Z][A-Z0-9]*$",
  segmentPattern: "^[a-z0-9][a-z0-9-]*$",
  numericPattern: "^[0-9]{2,}$",
  casePolicy: "uppercase",
  rows: [
    { prefix: "AC", bodyStyle: "numeric", widths: [2], scoped: false },
    { prefix: "PROOF", bodyStyle: "numeric", widths: [2], scoped: false },
    { prefix: "VFACT", bodyStyle: "numeric", widths: [2], scoped: false },
    { prefix: "PH", bodyStyle: "numeric", widths: [2], scoped: true },
    { prefix: "RSK", bodyStyle: "numeric", widths: [2], scoped: false },
    { prefix: "RFIND", bodyStyle: "numeric", widths: [2], scoped: false },
    { prefix: "DEC", bodyStyle: "numeric", widths: [2], scoped: false },
    { prefix: "OQ", bodyStyle: "numeric", widths: [2], scoped: false },
    { prefix: "NG", bodyStyle: "numeric", widths: [2], scoped: false },
    { prefix: "ALT", bodyStyle: "numeric", widths: [2], scoped: false },
    { prefix: "TC", bodyStyle: "numeric", widths: [2], scoped: false },
    { prefix: "DM", bodyStyle: "numeric", widths: [2], scoped: false },
    { prefix: "API", bodyStyle: "numeric", widths: [2], scoped: false },
  ],
};

/** The YAML port the commands compose: the delivered parser, no second parse. */
export const yaml: ContractYamlPort = {
  parse: (text) => {
    const parsed = parseContractYaml(text, "repository-committed", "contract");
    return parsed.ok ? { ok: true, value: parsed.facts.values } : { ok: false, reason: "parse" };
  },
};

/** One commit the transaction requested. */
export type RecordedCommit = {
  readonly files: readonly string[];
  readonly subject: string;
  readonly body?: string;
};

export type Harness = {
  readonly root: string;
  readonly changesDirectory: string;
  readonly folder: string;
  readonly store: ContractFileStore;
  readonly runtime: ContractWriteRuntime;
  readonly command: ContractCommandRuntime;
  readonly commits: RecordedCommit[];
  readonly capsuleRefusals: number;
  setCapsuleRefusal(refuse: boolean): void;
  setCommitRefusal(refuse: boolean): void;
  readContractFile(): string | undefined;
  writeContractFile(text: string): void;
  events(): readonly CapsuleEvent[];
  appendGateOutcome(input: {
    readonly headSha: string;
    readonly gates: readonly unknown[];
    readonly gateSet?: string;
    readonly eventKey?: string;
  }): void;
  appendContractWritten(input: {
    readonly revision: number;
    readonly sections: readonly string[];
    readonly reason: string;
    readonly throughCommand: string;
    readonly eventKey?: string;
  }): void;
  setHeadSha(sha: string | undefined): void;
  setDiff(diff: readonly string[] | undefined): void;
  hash(file: string): string;
  treeHash(): string;
  dispose(): void;
};

const sha = (text: string): string => createHash("sha256").update(text).digest("hex");

/** A minimal valid contract at revision 1 for `CHANGE_REF`. */
export const CONTRACT_V1 = [
  'schemaVersion: "change.contract.v1"',
  `changeRef: "${CHANGE_REF}"`,
  "revision: 1",
  'generatedBy: "contract set@0.1.0"',
  'title: "the probe change"',
  'kind: "feature"',
  'changeType: "feat"',
  "deliveryRequest:",
  '  title: "feat(GH-901): the probe change"',
  '  description: "The probe change lands with one declared delivery request."',
  "goal:",
  '  statement: "the probe change"',
  "  docs: none",
  "  scope:",
  '    in: ["the probe"]',
  "  nonGoals: []",
  "criteria:",
  '  - {id: "AC-01", type: "example", statement: "the first criterion"}',
  '  - {id: "AC-02", type: "example", statement: "the second criterion"}',
  "facts:",
  '  - {id: "VFACT-01", statement: "the check runs",',
  '     check: {kind: "command", target: "bun test", observed: "exit 0"}}',
  "decisions: {taken: [], openQuestions: []}",
  "proofs: {obligations: [], tests: []}",
  "work:",
  "  phases:",
  '    - {id: "PH-01", title: "Deliver the probe", goal: "the probe lands",',
  '       criteria: ["AC-01"], paths: ["packages/core/src/index.ts"],',
  "       dependsOn: [], verify: [], steps: [],",
  "       handover: {required: false, nextInputs: []}}",
  "flags: {active: [], removed: [], risks: []}",
  "",
].join("\n");

/** Build one harness over a fresh temporary repository. */
export const createHarness = (
  options: {
    readonly contract?: string;
    readonly hasOwnerAnswer?: (ref: string, flag: string) => boolean;
    /** The milestone expectation the parser enforces (S-2): absent is unread. */
    readonly milestone?: ContractMilestoneExpectation;
    /** The injected directory fact (GH-526 API-4); absent skips only that check. */
    readonly pathIsDirectory?: (path: string) => boolean;
    /** The injected offline impact facts (GH-544); absent skips the impact refusal. */
    readonly impact?: ImpactFacts;
    /** The corpus-bound diagnostics disclosed by the injected impact facts (GH-544). */
    readonly diagnostics?: ImpactScanDiagnostics;
    /** The committed diff the path-sync --from-diff trigger reconciles. */
    readonly diff?: readonly string[];
    /** The deleted paths inside the committed diff. */
    readonly deletedPaths?: readonly string[];
    /** The merge-base surface-map read the trigger consults. */
    readonly surfaceMap?: SurfaceMapRead;
    /** The owner-signed flags the surface-map rule reads. */
    readonly signedFlags?: readonly string[];
    /** The current HEAD SHA the trigger compares against the recorded lint head. */
    readonly headSha?: string;
    /** The ordered per-path commit messages (newest-first) attribution walks. */
    readonly pathCommitMessages?: (path: string) => readonly string[] | undefined;
    /** The async per-path commit read the production composition supplies. */
    readonly readPathCommitMessages?: (path: string) => Promise<{
      readonly messages?: readonly string[];
      readonly failure?: string;
    }>;
  } = {},
): Harness => {
  const root = mkdtempSync(join(tmpdir(), "gh435-contract-"));
  const folder = join(root, FOLDER);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "chg-GH-901-opener.txt"), "the change folder\n");
  if (options.contract !== undefined) {
    writeFileSync(join(folder, "chg-GH-901-contract.yaml"), options.contract);
  }
  const changesDirectory = join(root, "doc/changes");
  const store = createContractFileStore({ changesDirectory });
  const lockPort = createChangeLockPort({ nowMs: () => 0 });
  const commits: RecordedCommit[] = [];
  let capsuleRefusals = 0;
  let refuseCapsule = false;
  let refuseCommit = false;

  const events = (path: string): readonly CapsuleEvent[] => {
    const file = `${path}/events.jsonl`;
    if (!existsSync(file)) return [];
    const parsed = parseCapsuleEvents(readFileSync(file, "utf8"));
    return parsed.ok ? parsed.events : [];
  };
  const producer = createCapsuleProducerPort({ changesDirectory, nowIso: () => NOW });
  let currentHeadSha = options.headSha;
  let currentDiff = options.diff;
  let fixtureEventCounter = 0;

  const generationFacts = (
    path: string,
  ): {
    eventCount: number;
    tailEventKey?: string;
    artifacts: { name: string; contentHash: string }[];
  } => {
    const list = events(path);
    const artifacts: { name: string; contentHash: string }[] = [];
    for (const name of ["chg-GH-901-contract.yaml"]) {
      const file = `${path}/${name}`;
      if (!existsSync(file)) continue;
      artifacts.push({ name, contentHash: sha(readFileSync(file, "utf8")) });
    }
    const tail = list[list.length - 1];
    return {
      eventCount: list.length,
      ...(tail === undefined ? {} : { tailEventKey: tail.eventKey }),
      artifacts,
    };
  };

  const runtime: ContractWriteRuntime = {
    store,
    repository: {
      commit: async (request) => {
        if (refuseCommit) {
          return {
            ok: false,
            code: "commit.staging-blocked-untracked",
            detail: "the tree is dirty",
          };
        }
        commits.push({
          files: request.files,
          subject: request.subject,
          ...(request.body === undefined ? {} : { body: request.body }),
        });
        return { ok: true, sha: `commit-${String(commits.length)}` };
      },
    },
    yaml,
    grammar: GRAMMAR,
    lockPath: (ref) => join(root, "state", "change-locks", `${ref}.lock`),
    lock: { port: lockPort, sleep: () => undefined, maxAttempts: 1, retryMs: 1 },
    generationFacts,
    capsule: {
      append: (event) => {
        if (refuseCapsule) {
          capsuleRefusals += 1;
          return { ok: false, code: "capsule.byte-cap", detail: "the capsule refuses the append" };
        }
        const appended = producer.append({
          changeRef: event.changeRef,
          writer: "contract",
          kind: event.kind,
          eventKey: event.eventKey,
          payload: event.payload,
          runId: "contract-write",
        });
        return appended.ok
          ? { ok: true, appended: appended.appended }
          : { ok: false, code: appended.code, detail: appended.detail };
      },
      eventKeys: (path) => events(path).map((event) => event.eventKey),
      lastAppliedEventKey: (path, kind) => {
        const matching = events(path).filter((event) => event.kind === kind);
        return matching[matching.length - 1]?.eventKey;
      },
      eventPayload: (path, eventKey) =>
        events(path).find((event) => event.eventKey === eventKey)?.payload,
      snapshot: (path) => {
        const file = `${path}/events.jsonl`;
        return {
          folder: path,
          bytes: existsSync(file) ? readFileSync(file, "utf8") : undefined,
        };
      },
      restore: (snapshot) => {
        const file = `${snapshot.folder}/events.jsonl`;
        if (snapshot.bytes === undefined) {
          if (existsSync(file)) rmSync(file);
          return;
        }
        writeFileSync(file, snapshot.bytes, "utf8");
      },
    },
    evidence: {
      hasVfact: () => true,
      hasOwnerAnswer: options.hasOwnerAnswer ?? (() => false),
    },
    secretScan: (value) => /-----BEGIN [A-Z ]*PRIVATE KEY-----/u.test(value),
    ...(options.milestone === undefined ? {} : { milestone: options.milestone }),
    ...(options.pathIsDirectory === undefined ? {} : { pathIsDirectory: options.pathIsDirectory }),
    ...(options.impact === undefined
      ? {}
      : {
          impact:
            options.diagnostics === undefined
              ? options.impact
              : (() => {
                  const diagnostics = options.diagnostics;
                  return { ...options.impact, diagnostics: () => diagnostics };
                })(),
        }),
    ...(options.surfaceMap === undefined ? {} : { surfaceMap: options.surfaceMap }),
    ...(options.signedFlags === undefined ? {} : { signedFlags: options.signedFlags }),
    ...(options.pathCommitMessages === undefined
      ? {}
      : { pathCommitMessages: options.pathCommitMessages }),
    ...(options.deletedPaths === undefined ? {} : { deletedPaths: options.deletedPaths }),
    ...(options.readPathCommitMessages === undefined
      ? {}
      : { readPathCommitMessages: options.readPathCommitMessages }),
    get diff(): readonly string[] | undefined {
      return currentDiff;
    },
    get headSha(): string | undefined {
      return currentHeadSha;
    },
    get events(): readonly CapsuleEvent[] {
      return events(folder);
    },
  };

  const locate = (): { readonly folder: string; readonly file: string } => ({
    folder,
    file: join(folder, "chg-GH-901-contract.yaml"),
  });

  const read = (): ContractReadResult => {
    const located = locate();
    const text = store.read(located.file);
    if (text === undefined) {
      return {
        ok: false,
        code: "change.schema.invalid",
        detail: `no contract is stored at ${located.file}; write it with contract set ${CHANGE_REF}`,
      };
    }
    const parsed = parseContractDocument(text, yaml);
    if (!parsed.ok) {
      const first = parsed.failures[0];
      return {
        ok: false,
        code: first?.code ?? "change.schema.invalid",
        detail: `${first?.field ?? "document"} ${first?.detail ?? "is invalid"}`,
      };
    }
    return {
      ok: true,
      ref: CHANGE_REF,
      folder,
      file: located.file,
      text,
      document: parsed.document,
    };
  };

  // S-3: mirror the production history read: every identifier the applied
  // event records as stored is a record of the revision that first stored it,
  // so `contract ids` reports an author-named identifier's first store.
  const history = (): readonly ContractRevisionRecord[] => {
    const seen = new Set<string>();
    return events(folder).flatMap((event) => {
      if (event.kind !== "contract.written" && event.kind !== "change.classified") return [];
      const payload = event.payload;
      const minted = Array.isArray(payload.allocations)
        ? payload.allocations.flatMap((allocation) => {
            if (
              typeof allocation !== "object" ||
              allocation === null ||
              Array.isArray(allocation)
            ) {
              return [];
            }
            const record = allocation as { readonly prefix?: unknown; readonly id?: unknown };
            return typeof record.prefix === "string" && typeof record.id === "string"
              ? [{ prefix: record.prefix, id: record.id }]
              : [];
          })
        : [];
      const allocated = new Set(minted.map((entry) => entry.id));
      const stored = Array.isArray(payload.storedIds)
        ? payload.storedIds.filter((entry): entry is string => typeof entry === "string")
        : [];
      const firstStored = stored
        .filter((id) => !allocated.has(id) && !seen.has(id))
        .map((id) => ({ prefix: id.includes("-S") ? "PH" : (id.split("-")[0] ?? ""), id }));
      for (const id of [...allocated, ...firstStored.map((entry) => entry.id)]) seen.add(id);
      return [
        {
          revision: typeof payload.revision === "number" ? payload.revision : 0,
          sections: Array.isArray(payload.sections)
            ? payload.sections.filter((entry): entry is string => typeof entry === "string")
            : [],
          throughCommand:
            typeof payload.throughCommand === "string" ? payload.throughCommand : event.kind,
          reason: typeof payload.reason === "string" ? payload.reason : "",
          ...(typeof payload.flag === "string" ? { flag: payload.flag } : {}),
          ...(minted.length + firstStored.length === 0
            ? {}
            : { allocations: [...minted, ...firstStored] }),
        },
      ];
    });
  };

  const command: ContractCommandRuntime = {
    readFile: (path) => {
      try {
        return readFileSync(path, "utf8");
      } catch {
        return undefined;
      }
    },
    yaml,
    read,
    history,
    apply: async (request: ContractWriteRequest) => runContractWrite(runtime, request),
    generatedBy: "contract set@0.1.0",
    formPath: () => join(root, ".ai/local/contracts", "GH-901-form.yaml"),
    writeForm: (path, text) => {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, text, "utf8");
      return true;
    },
  };

  return {
    root,
    changesDirectory,
    folder: FOLDER,
    store,
    runtime,
    command,
    commits,
    get capsuleRefusals(): number {
      return capsuleRefusals;
    },
    setCapsuleRefusal: (refuse) => {
      refuseCapsule = refuse;
    },
    setCommitRefusal: (refuse) => {
      refuseCommit = refuse;
    },
    readContractFile: () => store.read(locate().file),
    writeContractFile: (text) => writeFileSync(locate().file, text, "utf8"),
    events: () => events(folder),
    appendGateOutcome: (input) => {
      fixtureEventCounter += 1;
      const appended = producer.append({
        changeRef: CHANGE_REF,
        writer: "verify",
        kind: "gate.outcome",
        eventKey: input.eventKey ?? `gate-fixture-${String(fixtureEventCounter)}`,
        payload: {
          gateSet: input.gateSet ?? "change.lint.v1",
          headSha: input.headSha,
          gates: [...input.gates],
        },
        runId: "fixture-gate",
      });
      if (!appended.ok) {
        throw new Error(
          `the fixture gate outcome did not append: ${appended.code} ${appended.detail}`,
        );
      }
    },
    appendContractWritten: (input) => {
      fixtureEventCounter += 1;
      const appended = producer.append({
        changeRef: CHANGE_REF,
        writer: "contract",
        kind: "contract.written",
        eventKey: input.eventKey ?? `contract-fixture-${String(fixtureEventCounter)}`,
        payload: {
          revision: input.revision,
          sections: [...input.sections],
          reason: input.reason,
          throughCommand: input.throughCommand,
        },
        runId: "fixture-contract",
      });
      if (!appended.ok) {
        throw new Error(
          `the fixture contract event did not append: ${appended.code} ${appended.detail}`,
        );
      }
    },
    setHeadSha: (sha) => {
      currentHeadSha = sha;
    },
    setDiff: (diff) => {
      currentDiff = diff;
    },
    hash: (file) => {
      const path = join(root, file);
      return existsSync(path) ? sha(readFileSync(path, "utf8")) : "";
    },
    treeHash: () => {
      const names = existsSync(folder)
        ? [...readdirSync(folder, { withFileTypes: true })]
            .filter((entry) => entry.isFile())
            .map((entry) => entry.name)
            .sort()
        : [];
      return sha(
        names.map((name) => `${name}:${sha(readFileSync(join(folder, name), "utf8"))}`).join("\n"),
      );
    },
    dispose: () => rmSync(root, { recursive: true, force: true }),
  };
};

/** Run one write through the delivered transaction with declared defaults. */
export const write = (
  harness: Harness,
  request: Partial<ContractWriteRequest> = {},
): Promise<ContractWriteOutcome> =>
  runContractWrite(harness.runtime, {
    changeRef: CHANGE_REF,
    role: "contract-author",
    verb: "add",
    idempotencyKey: "idem-11111111111111111111111111111111",
    generatedBy: "contract add@0.1.0",
    section: "criteria",
    form: { item: { type: "example", statement: "a new criterion" } },
    ...request,
  });

/** Invoke the delivered command definition over the harness runtime. */
export const invoke = async (
  harness: Harness,
  argv: readonly string[],
  flags: Readonly<Record<string, string | true>>,
): Promise<Record<string, unknown>> => {
  const { createContractCommandDefinition } = await import(
    "../../../../packages/cli/src/commands/contract"
  );
  const definition = createContractCommandDefinition(harness.command);
  const outcome = (await definition.handler({
    command: "contract",
    positionals: argv,
    flags,
    argv: ["contract", ...argv],
    brand: { binaryName: "jaiship" },
  } as never)) as Record<string, unknown>;
  // The delivered handler answers the envelope's `{ data }`/`{ error }` shape
  // (F-1); a direct handler call unwraps the success so a case reads the record.
  return "data" in outcome ? (outcome.data as Record<string, unknown>) : outcome;
};

/** Write one form file into the temporary root and answer its path. */
export const writeForm = (harness: Harness, name: string, text: string): string => {
  const path = join(harness.root, name);
  writeFileSync(path, text, "utf8");
  return path;
};

/** The work-form item for one new criterion. */
export const criterionItem = (statement: string): string =>
  `{item: {type: "example", statement: ${JSON.stringify(statement)}}}\n`;

/** The stored contract a case reads back. */
export const storedContract = (harness: Harness): ContractDocument => {
  const read = harness.command.read(CHANGE_REF);
  if (!read.ok) throw new Error(`the harness contract is not readable: ${read.detail}`);
  return read.document;
};

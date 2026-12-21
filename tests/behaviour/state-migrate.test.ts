/**
 * TC-MIGRATE-003 — `state migrate` converts after a backup in one commit and
 * changes no value (AC-F10-3, AC-G1-10, NFR-14, DEC-16).
 *
 * The cases build a temporary git repository per fixture, commit the
 * earlier-shape change folder as the backup, and run the delivered `state`
 * command definition over the delivered contract store, capsule producer and
 * commit primitive. Nothing here is production code; every port is wired the
 * way the production composition wires it.
 */
import { afterEach, describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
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
import { createChangeLockPort, parseConfigYaml } from "@delivery-os/adapters/file";
import {
  type ChangeMigrateOutcome,
  type ChangeMigrateRuntime,
  type ContractYamlPort,
  type MigrationMappingEntry,
  parseCapsuleEvents,
  parseContractDocument,
  runChangeMigrate,
} from "@delivery-os/core";
import { CAPSULE_MAX_EVENT_PAYLOAD_BYTES, type CapsuleEvent } from "@delivery-os/core/contracts";
import { createContractFileStore } from "../../packages/adapters/src/file/contract";
import {
  createStateCommandDefinition,
  type StateCommandRuntime,
} from "../../packages/cli/src/commands/state";
import { createCapsuleProducerPort } from "../../packages/cli/src/edge";
import { LEDGER, LEDGER_MILESTONE, LEDGER_NONE } from "../fixtures/contract/migrate/ledger";

const CHANGE_REF = "GH-901";
const NOW = "2026-12-04T10:00:00Z";
const FOLDER = "doc/changes/2026-12/2026-12-04--GH-901--probe";

const SPEC = [
  "# CHANGE SPECIFICATION",
  "",
  "## 1. SUMMARY",
  "",
  "One change converts its earlier files into one contract.",
  "",
  "## 17. ACCEPTANCE CRITERIA",
  "",
  "| ID | Criterion | Linked |",
  "|----|-----------|--------|",
  "| AC-01 | the first criterion | F-1 |",
  "| AC-02 | the second criterion | F-1 |",
  "",
].join("\n");

const TEST_PLAN = [
  "# CHANGE TEST PLAN",
  "",
  "#### TC-01 - the conversion is one commit",
  "",
  "**Test file**: `tests/behaviour/probe.test.ts`",
  '**Case**: `"the probe converts"`',
  "",
].join("\n");

const PLAN = [
  "schemaVersion: delivery.plan.v1",
  'workItemRef: "GH-901"',
  "tier:",
  '  name: "full"',
  "phases:",
  "  - id: 1",
  '    title: "Write the contract"',
  "    kind: delivery",
  '    summary: "the earlier phase lands"',
  "    scope:",
  "      files:",
  '        - "packages/core/src/domain/probe.ts"',
  "      folders:",
  '        - "docs"',
  "    criteria:",
  '      - "AC-01"',
  '      - "AC-02"',
  "    verify:",
  '      - "bun test tests/behaviour/probe.test.ts"',
  "    dependsOn: []",
  "",
].join("\n");

const NOTES = LEDGER;

/** An earlier-shape specification with `count` criteria rows (2-digit ids). */
const bigSpec = (count: number): string =>
  [
    "# CHANGE SPECIFICATION",
    "",
    "## 1. SUMMARY",
    "",
    "One change converts its earlier files into one contract.",
    "",
    "## 17. ACCEPTANCE CRITERIA",
    "",
    "| ID | Criterion | Linked |",
    "|----|-----------|--------|",
    ...Array.from(
      { length: count },
      (_, index) =>
        `| AC-${String(index + 1).padStart(2, "0")} | the criterion ${String(index + 1)} | F-1 |`,
    ),
    "",
  ].join("\n");

/** An earlier-shape test plan with `count` TC blocks; the conversion names each. */
const bigTestPlan = (count: number): string =>
  [
    "# CHANGE TEST PLAN",
    "",
    ...Array.from({ length: count }, (_, index) => {
      const id = `TC-${String(index + 1).padStart(3, "0")}`;
      return [
        `#### ${id} - the case ${String(index + 1)}`,
        "",
        "**Test file**: `tests/behaviour/probe.test.ts`",
        `**Case**: \`"the case ${String(index + 1)}"\``,
        "",
      ].join("\n");
    }),
  ].join("\n");

const yaml: ContractYamlPort = {
  parse: (text) => {
    const parsed = parseConfigYaml(text, "repository-committed", "fixture");
    return parsed.ok ? { ok: true, value: parsed.facts.values } : { ok: false, reason: "parse" };
  },
};

type Fixture = {
  readonly root: string;
  readonly changesDirectory: string;
  readonly folder: string;
  readonly backupSha: string;
  readonly runtime: ChangeMigrateRuntime;
  readonly command: StateCommandRuntime;
  run(
    argv: readonly string[],
    flags?: Record<string, string | true>,
  ): Promise<Record<string, unknown>>;
  head(): string;
  commitCount(): number;
  events(): readonly CapsuleEvent[];
  contractBytes(): string | undefined;
  treeHash(): string;
  dispose(): void;
};

const git = (root: string, args: readonly string[]): string =>
  execFileSync("git", [...args], { cwd: root, encoding: "utf8" }).trim();

const sha = (text: string): string => createHash("sha256").update(text).digest("hex");

const writeFile = (root: string, relative: string, text: string): void => {
  const path = join(root, relative);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
};

const createFixture = (files: Record<string, string> = {}): Fixture => {
  const root = mkdtempSync(join(tmpdir(), "gh435-migrate-"));
  writeFile(root, `${FOLDER}/chg-${CHANGE_REF}-spec.md`, SPEC);
  writeFile(root, `${FOLDER}/chg-${CHANGE_REF}-test-plan.md`, TEST_PLAN);
  writeFile(root, `${FOLDER}/chg-${CHANGE_REF}-plan.yaml`, PLAN);
  writeFile(root, `${FOLDER}/chg-${CHANGE_REF}-pm-notes.yaml`, NOTES);
  for (const [relative, text] of Object.entries(files)) writeFile(root, relative, text);

  git(root, ["init", "-q"]);
  git(root, ["config", "commit.gpgsign", "false"]);
  git(root, ["config", "user.email", "fixture@example.invalid"]);
  git(root, ["config", "user.name", "Synthetic Fixture"]);
  git(root, ["add", "-A"]);
  git(root, ["commit", "-qm", "the earlier shape"]);
  const backupSha = git(root, ["rev-parse", "HEAD"]);

  const changesDirectory = join(root, "doc/changes");
  const folder = join(root, FOLDER);
  const store = createContractFileStore({ changesDirectory });
  const lockPort = createChangeLockPort({ nowMs: () => 0 });
  const producer = createCapsuleProducerPort({ changesDirectory, nowIso: () => NOW });

  const events = (): readonly CapsuleEvent[] => {
    const file = `${folder}/events.jsonl`;
    if (!existsSync(file)) return [];
    const parsed = parseCapsuleEvents(readFileSync(file, "utf8"));
    return parsed.ok ? parsed.events : [];
  };

  const runtime: ChangeMigrateRuntime = {
    store,
    repository: {
      commit: async (request) => {
        try {
          git(root, ["add", "--", ...request.files]);
          git(root, [
            "commit",
            "-qm",
            request.subject,
            ...(request.body === undefined ? [] : ["-m", request.body]),
          ]);
          return { ok: true, sha: git(root, ["rev-parse", "HEAD"]) };
        } catch (error) {
          return {
            ok: false,
            code: "commit.staging-blocked-untracked",
            detail: error instanceof Error ? error.message : "the commit failed",
          };
        }
      },
    },
    yaml,
    lockPath: (ref) => join(root, ".state", "change-locks", `${ref}.lock`),
    lock: { port: lockPort, sleep: () => undefined, maxAttempts: 1, retryMs: 1 },
    generationFacts: (path) => {
      const list = events();
      const artifacts: { name: string; contentHash: string }[] = [];
      for (const name of [`chg-${CHANGE_REF}-contract.yaml`, `chg-${CHANGE_REF}-open-items.yaml`]) {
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
    },
    capsule: {
      append: (event) => {
        const appended = producer.append({
          changeRef: event.changeRef,
          writer: "contract",
          kind: event.kind,
          eventKey: event.eventKey,
          payload: event.payload,
          runId: "state-migrate",
        });
        return appended.ok
          ? { ok: true, appended: appended.appended }
          : { ok: false, code: appended.code, detail: appended.detail };
      },
      eventKeys: () => events().map((event) => event.eventKey),
    },
    headSha: async () => git(root, ["rev-parse", "HEAD"]),
    readSource: (_path, ref) => {
      const readText = (name: string): string | undefined => {
        const file = `${folder}/chg-${ref}-${name}`;
        return existsSync(file) ? readFileSync(file, "utf8") : undefined;
      };
      return {
        spec: readText("spec.md"),
        testPlan: readText("test-plan.md"),
        plan: readText("plan.yaml"),
        notes: readText("pm-notes.yaml"),
      };
    },
    role: "pm",
  };

  const command: StateCommandRuntime = {
    repairedBy: "pm",
    readFile: (path) => (existsSync(path) ? readFileSync(path, "utf8") : undefined),
    committedBlob: () => undefined,
    decode: (text) => {
      const parsed = yaml.parse(text);
      return parsed.ok ? parsed.value : undefined;
    },
    writeFile: (path, text) => writeFileSync(path, text, "utf8"),
    commit: runtime.repository.commit,
    migrate: (request) => runChangeMigrate(runtime, request),
  };

  return {
    root,
    changesDirectory,
    folder,
    backupSha,
    runtime,
    command,
    run: async (argv, flags = {}) => {
      const definition = createStateCommandDefinition(command);
      const outcome = await definition.handler({
        command: "state",
        positionals: argv,
        flags,
        argv: ["state", ...argv],
        brand: { binaryName: "jaiship" },
      } as never);
      const record = outcome as Record<string, unknown>;
      // Q-2: a success answers the envelope's `{ data }`; a refusal `{ error }`.
      return "data" in record ? (record.data as Record<string, unknown>) : record;
    },
    head: () => git(root, ["rev-parse", "HEAD"]),
    commitCount: () => Number.parseInt(git(root, ["rev-list", "--count", "HEAD"]), 10),
    events,
    contractBytes: () => {
      const file = `${folder}/chg-${CHANGE_REF}-contract.yaml`;
      return existsSync(file) ? readFileSync(file, "utf8") : undefined;
    },
    treeHash: () => {
      const names = existsSync(folder) ? [...readdirSync(folder)].sort() : [];
      return sha(
        names.map((name) => `${name}:${sha(readFileSync(join(folder, name), "utf8"))}`).join("\n"),
      );
    },
    dispose: () => rmSync(root, { recursive: true, force: true }),
  };
};

let fixture: Fixture | undefined;
afterEach(() => {
  fixture?.dispose();
  fixture = undefined;
});

const migrate = async (
  target: Fixture,
  flags: Record<string, string | true> = {},
): Promise<ChangeMigrateOutcome> => {
  const outcome = await target.run(["migrate", CHANGE_REF], flags);
  if ("error" in outcome) {
    const error = outcome.error as { readonly code?: unknown; readonly summary?: unknown };
    return {
      ok: false,
      code: String(error.code ?? ""),
      detail: String(error.summary ?? ""),
      writtenBytes: 0,
    };
  }
  return {
    ok: true,
    report: {
      changeRef: String(outcome.ref ?? ""),
      folder: target.folder,
      contractFile: String(outcome.contract ?? ""),
      openItemsFile: String(outcome.openItems ?? ""),
      openItemsOutcome: outcome.openItemsOutcome === "present" ? "present" : "created",
      ...(typeof outcome.backupSha === "string" ? { backupSha: outcome.backupSha } : {}),
      ...(typeof outcome.commitSha === "string" ? { commitSha: outcome.commitSha } : {}),
      revision: 1,
      mapping: (outcome.mapping as readonly MigrationMappingEntry[] | undefined) ?? [],
      writtenBytes: typeof outcome.writtenBytes === "number" ? outcome.writtenBytes : 0,
      alreadyMigrated: outcome.alreadyMigrated === true,
    },
  };
};

describe("TC-MIGRATE-003 state migrate converts after a backup in one commit and changes no value", () => {
  test("state migrate converts after a backup in one commit and changes no value", async () => {
    fixture = createFixture();
    const before = fixture.head();
    const folderBefore = fixture.treeHash();

    // 1. --dry-run prints the mapping and writes nothing.
    const dry = await migrate(fixture, { "--dry-run": true });
    expect(dry.ok).toBe(true);
    if (!dry.ok) return;
    expect(dry.report.writtenBytes).toBe(0);
    expect(dry.report.mapping.length).toBeGreaterThan(0);
    // T-2: the dry run's mapping names where a verify string lands: beside the
    // phase slot that holds the citation, one entry per command definition names
    // `work.commands[k]`, its tool-minted name and its argument vector.
    const definitionEntry = dry.report.mapping.find((entry) =>
      entry.to.startsWith("work.commands[0]"),
    );
    expect(definitionEntry).toEqual({
      from: "chg-GH-901-plan.yaml#phases[0].verify",
      to: "work.commands[0] (cmd-01)",
      value: "bun test tests/behaviour/probe.test.ts",
      form: "renamed",
    });
    expect(fixture.contractBytes()).toBeUndefined();
    expect(fixture.head()).toBe(before);
    expect(fixture.treeHash()).toBe(folderBefore);

    // 2. A real run converts in one commit after the backup commit.
    const applied = await migrate(fixture);
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    expect(applied.report.backupSha).toBe(fixture.backupSha);
    expect(applied.report.commitSha).toBe(fixture.head());
    expect(git(fixture.root, ["rev-parse", "HEAD^"])).toBe(fixture.backupSha);
    // F-34: the backup is the commit that already carries the earlier-shape
    // files, so the reading is its TREE (git ls-tree), not the files a commit
    // changed; the conversion commit follows it.
    const backupFiles = git(fixture.root, ["ls-tree", "-r", "--name-only", fixture.backupSha])
      .trim()
      .split("\n");
    expect(backupFiles.some((file) => file.endsWith("-spec.md"))).toBe(true);
    expect(backupFiles.some((file) => file.endsWith("-plan.yaml"))).toBe(true);
    expect(fixture.commitCount()).toBe(2);
    expect(applied.report.openItemsOutcome).toBe("created");
    const contractBytes = fixture.contractBytes();
    expect(contractBytes).toBeDefined();
    expect(existsSync(`${fixture.folder}/chg-${CHANGE_REF}-open-items.yaml`)).toBe(true);

    // 3. Every projected value equals its earlier value and no value changed.
    const parsed = parseContractDocument(contractBytes ?? "", yaml);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const document = parsed.document;
    expect(document.title).toBe("One change converts its earlier files into one contract.");
    expect(document.goal.statement).toBe(document.title);
    expect(document.criteria.map((criterion) => [criterion.id, criterion.statement])).toEqual([
      ["AC-01", "the first criterion"],
      ["AC-02", "the second criterion"],
    ]);
    expect(document.proofs.tests[0]?.path).toBe("tests/behaviour/probe.test.ts");
    expect(document.proofs.tests[0]?.case).toBe("the probe converts");
    expect(document.work.phases[0]?.title).toBe("Write the contract");
    expect(document.work.phases[0]?.goal).toBe("the earlier phase lands");
    expect(document.work.phases[0]?.criteria).toEqual(["AC-01", "AC-02"]);
    expect(document.work.phases[0]?.paths[0]?.path).toBe("packages/core/src/domain/probe.ts");
    expect(document.work.phases[0]?.paths[1]?.path).toBe("docs/");
    // S-1 (DM-1, AC-F1-8): the conversion stores the compact form, so an inline
    // verify command becomes a citation of one definition rather than the
    // intermediate spec the tool's own lint would refuse.
    expect(document.work.phases[0]?.verify[0]).toEqual({ kind: "cite", name: "cmd-01" });
    expect(document.work.commands).toEqual([
      {
        name: "cmd-01",
        spec: {
          argv: ["bun", "test", "tests/behaviour/probe.test.ts"],
          cwd: ".",
          origin: "author",
        },
      },
    ]);
    // A `verbatim` mapping entry's value survives byte for byte in the stored file.
    for (const entry of applied.report.mapping) {
      if (entry.form !== "verbatim") continue;
      expect(contractBytes ?? "").toContain(JSON.stringify(entry.value));
    }

    // 4. The second run is idempotent: no second commit, the same mapping.
    const head = fixture.head();
    const again = await migrate(fixture);
    expect(again.ok).toBe(true);
    if (!again.ok) return;
    expect(again.report.alreadyMigrated).toBe(true);
    expect(again.report.writtenBytes).toBe(0);
    expect(again.report.mapping).toEqual(applied.report.mapping);
    expect(fixture.head()).toBe(head);
    expect(fixture.commitCount()).toBe(2);

    // The one conversion event is the delivered `contract.written`, under the
    // contract writer, naming `state migrate` as the through-command.
    const written = fixture.events().filter((event) => event.kind === "contract.written");
    expect(written).toHaveLength(1);
    expect(written[0]?.writer).toBe("contract");
    expect(written[0]?.payload.throughCommand).toBe("state migrate");
    // S-3, T-3: the conversion's own event names only the identifiers NEW to
    // the change's history; a fresh conversion has no earlier applied event, so
    // every stored identifier is new and the reader unions it as before.
    expect(written[0]?.payload.storedIds).toEqual(["AC-01", "AC-02", "TC-01", "PH-01"]);
  }, 30_000);

  test("a milestone-carrying ledger converts and places its milestone verbatim when the expectation is unknown (Q-3)", async () => {
    // The runtime supplies no milestone expectation (undefined), which is the
    // production shape when neither the tracker nor the ledger resolves one.
    // The ledger's milestone must be placed verbatim, never refused by a
    // synthetic "no milestone" rule.
    fixture = createFixture({
      [`${FOLDER}/chg-${CHANGE_REF}-pm-notes.yaml`]: LEDGER_MILESTONE,
    });
    const applied = await migrate(fixture);
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    expect(applied.report.commitSha).toBe(fixture.head());
    const parsed = parseContractDocument(fixture.contractBytes() ?? "", yaml);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.milestone).toBe("M4: test milestone");
    const entry = applied.report.mapping.find((mapping) => mapping.to === "milestone");
    expect(entry?.form).toBe("verbatim");
    expect(entry?.value).toBe("M4: test milestone");
  }, 30_000);

  test("a ledger whose milestone is the literal none converts when the expectation is unknown (S-2)", async () => {
    // S-2 (DEC-21, AC-F1-1): `none` is the exemption's literal, never a
    // milestone title. With an unknown expectation (the unread tracker) no rule
    // applies and the literal is placed verbatim; no fact nobody read is claimed.
    fixture = createFixture({
      [`${FOLDER}/chg-${CHANGE_REF}-pm-notes.yaml`]: LEDGER_NONE,
    });
    const applied = await migrate(fixture);
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    const parsed = parseContractDocument(fixture.contractBytes() ?? "", yaml);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.milestone).toBe("none");
    const entry = applied.report.mapping.find((mapping) => mapping.to === "milestone");
    expect(entry?.form).toBe("verbatim");
    expect(entry?.value).toBe("none");
    // The committed header is the exemption, not a milestone title.
    expect(fixture.contractBytes()).toContain("milestone: none");
  }, 30_000);

  test("a fact with no home refuses change.migrate.loss with zero bytes and no commit", async () => {
    // The phase declares `interactions`, which `change.contract.v1` has no field for.
    const planWithInteractions = [
      PLAN.trimEnd(),
      "    interactions:",
      "      - kind: contract-file",
      '        target: "packages/core/src/domain/probe.ts"',
      "        role: producer",
      "",
    ].join("\n");
    fixture = createFixture({ [`${FOLDER}/chg-${CHANGE_REF}-plan.yaml`]: planWithInteractions });
    const before = fixture.head();
    const folderBefore = fixture.treeHash();

    const refused = await migrate(fixture);
    expect(refused.ok).toBe(false);
    if (refused.ok) return;
    expect(refused.code).toBe("change.migrate.loss");
    expect(refused.detail).toContain("phases[0].interactions");
    expect(refused.writtenBytes).toBe(0);
    expect(fixture.contractBytes()).toBeUndefined();
    expect(existsSync(`${fixture.folder}/chg-${CHANGE_REF}-open-items.yaml`)).toBe(false);
    expect(fixture.head()).toBe(before);
    expect(fixture.treeHash()).toBe(folderBefore);

    // A shell-string verify command has no argument-vector home either.
    fixture.dispose();
    const planWithShell = PLAN.replace(
      '      - "bun test tests/behaviour/probe.test.ts"',
      '      - "bun test tests/behaviour/probe.test.ts | tee out.log"',
    );
    fixture = createFixture({ [`${FOLDER}/chg-${CHANGE_REF}-plan.yaml`]: planWithShell });
    const shellBefore = fixture.head();
    const shellRefused = await migrate(fixture);
    expect(shellRefused.ok).toBe(false);
    if (shellRefused.ok) return;
    expect(shellRefused.code).toBe("change.migrate.loss");
    expect(shellRefused.detail).toContain("phases[0].verify");
    expect(fixture.head()).toBe(shellBefore);
    expect(fixture.contractBytes()).toBeUndefined();
  }, 30_000);

  test("an existing open-items file is preserved and not restaged", async () => {
    fixture = createFixture({
      [`${FOLDER}/chg-${CHANGE_REF}-open-items.yaml`]: [
        'schemaVersion: "change.open-items.v1"',
        `changeRef: "${CHANGE_REF}"`,
        "revision: 1",
        'generatedBy: "state repair@0.1.0"',
        "blockers: []",
        "questions: []",
        "decisions: []",
        "",
      ].join("\n"),
    });
    const before = readFileSync(`${fixture.folder}/chg-${CHANGE_REF}-open-items.yaml`, "utf8");
    const applied = await migrate(fixture);
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    expect(applied.report.openItemsOutcome).toBe("present");
    expect(readFileSync(`${fixture.folder}/chg-${CHANGE_REF}-open-items.yaml`, "utf8")).toBe(
      before,
    );
  }, 30_000);

  test("a conversion whose event exceeds the capsule cap answers the declared identity (U-2)", async () => {
    // 99 criteria plus 400 tests name about 500 stored identifiers, so the
    // conversion's own `contract.written` payload is over the 4 KiB cap.
    fixture = createFixture({
      [`${FOLDER}/chg-${CHANGE_REF}-spec.md`]: bigSpec(99),
      [`${FOLDER}/chg-${CHANGE_REF}-test-plan.md`]: bigTestPlan(400),
    });
    const before = fixture.head();
    const folderBefore = fixture.treeHash();

    const refused = await migrate(fixture);
    expect(refused.ok).toBe(false);
    if (refused.ok) return;
    expect(refused.code).toBe("change.budget.exceeded");
    expect(refused.detail).toContain(String(CAPSULE_MAX_EVENT_PAYLOAD_BYTES));
    expect(refused.detail).toContain("cannot be split by section");
    expect(refused.writtenBytes).toBe(0);
    // Nothing landed: no contract, no event, the same tree and HEAD.
    expect(fixture.contractBytes()).toBeUndefined();
    expect(fixture.events()).toHaveLength(0);
    expect(fixture.head()).toBe(before);
    expect(fixture.treeHash()).toBe(folderBefore);
  }, 30_000);
});

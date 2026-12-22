/**
 * TC-MIGRATE-003 and AC-F10-3 — the first check of the documented flow after a
 * conversion: `lint change` accepts the contract `state migrate` wrote for a
 * plan that declares a verify list (S-1, DM-1, AC-F1-8).
 *
 * The conversion compacts the projected document with the gate names the
 * contract write and the lint compose, so a verify slot lands as a citation of
 * a definition (or of a declared repository gate) instead of the intermediate
 * inline command the lint refuses with `change.canonical.diverges`. Every port
 * is wired the way the production composition wires it; nothing here is
 * production code.
 */
import { afterEach, describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createChangeLockPort } from "@delivery-os/adapters/file";
import {
  type ChangeMigrateRuntime,
  type ContractWriteRuntime,
  parseCapsuleEvents,
  parseContractDocument,
  runChangeMigrate,
  runContractWrite,
} from "@delivery-os/core";
import type { CapsuleEvent } from "@delivery-os/core/contracts";
import { createContractFileStore } from "../../packages/adapters/src/file/contract";
import { createLintCommandDefinition } from "../../packages/cli/src/commands/lint";
import { createCapsuleProducerPort } from "../../packages/cli/src/edge";
import { type CliDependencies, runCli } from "../../packages/cli/src/index";
import { GRAMMAR, SHIPPED_GENERATED_BY, yaml } from "../fixtures/contract/lint/harness";
import { bufferSink, SYNTHETIC_BRAND } from "../golden/helpers";

const CHANGE_REF = "GH-903";
const NOW = "2026-12-04T10:00:00Z";
const FOLDER = "doc/changes/2026-12/2026-12-04--GH-903--migrate-probe";
const CONTRACT_FILE = `chg-${CHANGE_REF}-contract.yaml`;
const VERIFY = ["bun", "test", "tests/behaviour/probe.test.ts"];
const GATES = ["pnpm check", "git diff --check"];

const SPEC = [
  "# CHANGE SPECIFICATION",
  "",
  "## 1. SUMMARY",
  "",
  "One converted change passes the lint the documented flow runs next.",
  "",
  "## 17. ACCEPTANCE CRITERIA",
  "",
  "| ID | Criterion | Linked |",
  "|----|-----------|--------|",
  "| AC-01 | the conversion passes its own lint | F-10 |",
  "",
].join("\n");

const TEST_PLAN = [
  "# CHANGE TEST PLAN",
  "",
  "#### TC-01 - the conversion passes the lint",
  "",
  "**Test file**: `tests/behaviour/probe.test.ts`",
  '**Case**: `"the conversion passes the lint"`',
  "",
].join("\n");

const plan = (verify: readonly string[]): string =>
  [
    "schemaVersion: delivery.plan.v1",
    `workItemRef: "${CHANGE_REF}"`,
    "tier:",
    '  name: "full"',
    "phases:",
    "  - id: 1",
    '    title: "Write the contract"',
    "    kind: delivery",
    '    summary: "the first phase lands"',
    "    scope:",
    "      files:",
    '        - "packages/core/src/domain/probe.ts"',
    "      folders:",
    '        - "docs"',
    "    criteria:",
    '      - "AC-01"',
    "    verify:",
    ...verify.map((command) => `      - "${command}"`),
    "    dependsOn: []",
    "  - id: 2",
    '    title: "Land the second phase"',
    "    kind: delivery",
    '    summary: "the second phase lands"',
    "    scope:",
    "      files:",
    '        - "packages/core/src/domain/probe.ts"',
    "      folders: []",
    "    criteria:",
    '      - "AC-01"',
    "    verify:",
    '      - "pnpm check"',
    "    dependsOn: [1]",
    "",
  ].join("\n");

type Fixture = {
  readonly root: string;
  readonly folder: string;
  readonly runtime: ChangeMigrateRuntime;
  migrate(): ReturnType<typeof runChangeMigrate>;
  addObligation(): ReturnType<typeof runContractWrite>;
  contractBytes(): string | undefined;
  lint(): Promise<{ readonly exitCode: number; readonly envelope?: Record<string, unknown> }>;
  dispose(): void;
};

const git = (root: string, args: readonly string[]): string =>
  execFileSync("git", [...args], { cwd: root, encoding: "utf8" }).trim();

const writeFile = (root: string, relative: string, text: string): void => {
  const path = join(root, relative);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
};

const eventsOf = (folder: string): readonly CapsuleEvent[] => {
  const file = join(folder, "events.jsonl");
  if (!existsSync(file)) return [];
  const parsed = parseCapsuleEvents(readFileSync(file, "utf8"));
  return parsed.ok ? parsed.events : [];
};

const createFixture = (planText: string): Fixture => {
  const root = mkdtempSync(join(tmpdir(), "gh435-lint-after-migrate-"));
  writeFile(root, `${FOLDER}/chg-${CHANGE_REF}-spec.md`, SPEC);
  writeFile(root, `${FOLDER}/chg-${CHANGE_REF}-test-plan.md`, TEST_PLAN);
  writeFile(root, `${FOLDER}/chg-${CHANGE_REF}-plan.yaml`, planText);
  writeFile(root, `${FOLDER}/chg-${CHANGE_REF}-pm-notes.yaml`, 'variant: "full"\n');
  writeFile(root, "packages/core/src/domain/probe.ts", "export const probe = 1;\n");
  writeFile(root, "tests/behaviour/probe.test.ts", "// the probe test path\n");
  writeFile(root, "docs/README.md", "# docs\n");

  git(root, ["init", "-q"]);
  git(root, ["config", "commit.gpgsign", "false"]);
  git(root, ["config", "user.email", "fixture@example.invalid"]);
  git(root, ["config", "user.name", "Synthetic Fixture"]);
  git(root, ["add", "-A"]);
  git(root, ["commit", "-qm", "the earlier shape"]);

  const changesDirectory = join(root, "doc/changes");
  const folder = join(root, FOLDER);
  const store = createContractFileStore({ changesDirectory });
  const lockPort = createChangeLockPort({ nowMs: () => 0 });
  const producer = createCapsuleProducerPort({ changesDirectory, nowIso: () => NOW });
  const file = join(folder, CONTRACT_FILE);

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
      const list = eventsOf(path);
      const artifacts: { name: string; contentHash: string }[] = [];
      for (const name of [CONTRACT_FILE, `chg-${CHANGE_REF}-open-items.yaml`]) {
        const candidate = join(path, name);
        if (!existsSync(candidate)) continue;
        artifacts.push({
          name,
          contentHash: createHash("sha256").update(readFileSync(candidate, "utf8")).digest("hex"),
        });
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
      eventKeys: () => eventsOf(folder).map((event) => event.eventKey),
      lastAppliedEventKey: (_path, kind) => {
        const matching = eventsOf(folder).filter((event) => event.kind === kind);
        return matching[matching.length - 1]?.eventKey;
      },
      eventPayload: (_path, eventKey) =>
        eventsOf(folder).find((event) => event.eventKey === eventKey)?.payload,
      snapshot: (path) => {
        const eventsFile = join(path, "events.jsonl");
        return {
          folder: path,
          bytes: existsSync(eventsFile) ? readFileSync(eventsFile, "utf8") : undefined,
        };
      },
      restore: (snapshot) => {
        const eventsFile = join(snapshot.folder, "events.jsonl");
        if (snapshot.bytes === undefined) {
          if (existsSync(eventsFile)) rmSync(eventsFile);
          return;
        }
        writeFileSync(eventsFile, snapshot.bytes, "utf8");
      },
    },
    headSha: async () => git(root, ["rev-parse", "HEAD"]),
    readSource: (_path, ref) => {
      const readText = (name: string): string | undefined => {
        const candidate = join(folder, `chg-${ref}-${name}`);
        return existsSync(candidate) ? readFileSync(candidate, "utf8") : undefined;
      };
      return {
        spec: readText("spec.md"),
        testPlan: readText("test-plan.md"),
        plan: readText("plan.yaml"),
        notes: readText("pm-notes.yaml"),
      };
    },
    role: "pm",
    gateNames: GATES,
  };

  const lint = async (): Promise<{
    readonly exitCode: number;
    readonly envelope?: Record<string, unknown>;
  }> => {
    const lintRuntime = {
      read: (ref: string) => {
        const candidate = join(folder, `chg-${ref}-contract.yaml`);
        if (!existsSync(candidate)) return { ok: false as const, reason: "missing" as const };
        return {
          ok: true as const,
          folder,
          file: candidate,
          bytes: readFileSync(candidate, "utf8"),
        };
      },
      yaml,
      grammar: GRAMMAR,
      allowlist: [["bun", "test"]] as readonly (readonly string[])[],
      worktreeRoot: root,
      pathExists: (path: string) => existsSync(join(root, path)),
      diff: [] as readonly string[],
      secretScan: () => false,
      shippedGeneratedBy: SHIPPED_GENERATED_BY,
      mirrors: [{ argv: VERIFY, job: "ts-test" }],
      gateNames: GATES,
    };
    const command = {
      readPmNotes: () => ({ ok: false as const, reason: "missing" as const }),
      readRegistry: () => ({
        ok: true as const,
        verifiedEmpty: true,
        recordCount: 0,
        verification: [] as readonly string[],
        projection: { present: false },
      }),
      change: lintRuntime,
      readHeadSha: async () => "sha-lint-after-migrate",
      capsule: producer,
    };
    const stdout = bufferSink();
    const stderr = bufferSink();
    const deps: CliDependencies = {
      brand: SYNTHETIC_BRAND,
      clock: { now: () => 1 },
      newRunId: () => "run-lint-after-migrate",
      secrets: [],
      program: { commands: { lint: createLintCommandDefinition(command) } },
    };
    const exitCode = await runCli(
      ["--json", "lint", "change", CHANGE_REF],
      { stdout, stderr },
      deps,
    );
    const text = stdout.value.trim();
    return {
      exitCode,
      ...(text.length === 0 ? {} : { envelope: JSON.parse(text) as Record<string, unknown> }),
    };
  };

  // The delivered write runtime, wired over the same store, capsule and commit
  // primitive, so a later author write (the one proof obligation the earlier
  // shape never carried) is a real write and not a hand-edited file.
  const writeRuntime: ContractWriteRuntime = {
    store,
    repository: runtime.repository,
    yaml,
    grammar: GRAMMAR,
    lockPath: runtime.lockPath,
    lock: runtime.lock,
    generationFacts: runtime.generationFacts,
    capsule: runtime.capsule as ContractWriteRuntime["capsule"],
    secretScan: () => false,
    gateNames: GATES,
  };

  return {
    root,
    folder,
    runtime,
    migrate: () => runChangeMigrate(runtime, { changeRef: CHANGE_REF, dryRun: false }),
    addObligation: () =>
      runContractWrite(writeRuntime, {
        changeRef: CHANGE_REF,
        role: "contract-author",
        verb: "add",
        section: "proofs",
        idempotencyKey: "idem-90390390390390390390390390390390",
        generatedBy: "contract add@0.1.0",
        form: {
          item: {
            criterion: "AC-01",
            establishes: "the converted change passes the lint the flow runs next",
            observable: "the lint verdict",
            predicate: "it exits zero",
            method: "test",
            test: "TC-01",
            notProven: "an unrun lint",
            expectedOnBase: "red",
            requiredForMerge: true,
          },
        },
      }),
    contractBytes: () => (existsSync(file) ? readFileSync(file, "utf8") : undefined),
    lint,
    dispose: () => rmSync(root, { recursive: true, force: true }),
  };
};

let fixture: Fixture | undefined;
afterEach(() => {
  fixture?.dispose();
  fixture = undefined;
});

const documentOf = (bytes: string) => {
  const parsed = parseContractDocument(bytes, yaml);
  if (!parsed.ok)
    throw new Error(`the converted contract does not parse: ${parsed.failures[0]?.detail ?? ""}`);
  return parsed.document;
};

describe("TC-MIGRATE-003 a converted plan with a verify list reaches the lint's proof join with only the true coverage miss", () => {
  test("state migrate writes the compact form and lint change reaches the proof join", async () => {
    fixture = createFixture(plan(["bun test tests/behaviour/probe.test.ts"]));

    const applied = await fixture.migrate();
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;

    // The stored form is the compact form: phase one's inline command is a
    // citation of one definition; phase two's declared gate is a gate citation
    // and adds no definition.
    const document = documentOf(fixture.contractBytes() ?? "");
    expect(document.work.phases[0]?.verify[0]).toEqual({ kind: "cite", name: "cmd-01" });
    expect(document.work.phases[1]?.verify[0]).toEqual({ kind: "gate", name: "pnpm check" });
    expect(document.work.commands).toEqual([
      { name: "cmd-01", spec: { argv: VERIFY, cwd: ".", origin: "author" } },
    ]);

    // The lint the documented flow runs first accepts the stored form: the
    // canonical step passes, so the run reaches the proof join instead of
    // stopping at `change.canonical.diverges` (S-1, DM-1, AC-F1-8).
    const linted = await fixture.lint();
    const report = linted.envelope?.detail as
      | {
          readonly report?: {
            readonly verdict?: unknown;
            readonly reachedStep?: unknown;
            readonly steps?: readonly { readonly id?: unknown; readonly status?: unknown }[];
            readonly findings?: readonly { readonly code?: unknown }[];
          };
        }
      | undefined;
    expect(report?.report?.steps?.[0]).toMatchObject({ id: "parse-and-schema", status: "pass" });
    expect(report?.report?.steps?.[1]).toMatchObject({ id: "identifiers", status: "pass" });
    expect(report?.report?.reachedStep).toBe("proof-join");
    // The remaining finding is the earlier shape's own missing proof
    // obligation, a true coverage fact the conversion never invents; it is not
    // a stored-form divergence and not a duplicate identifier.
    expect(report?.report?.findings?.map((finding) => finding.code)).toEqual([
      "change.coverage.missing",
    ]);

    // The written bytes are the compact bytes: a second run is idempotent and
    // writes nothing, and the lint reads the same stored form.
    const again = await fixture.migrate();
    expect(again.ok).toBe(true);
    if (!again.ok) return;
    expect(again.report.alreadyMigrated).toBe(true);
    expect(again.report.writtenBytes).toBe(0);
    const reLinted = await fixture.lint();
    const reReport = reLinted.envelope?.detail as
      | { readonly report?: { readonly reachedStep?: unknown } }
      | undefined;
    expect(reReport?.report?.reachedStep).toBe("proof-join");
  }, 30_000);

  test("with the one author-owned proof obligation the earlier shape never carried, the lint exits 0", async () => {
    // The conversion is lossless: it carries the criteria and tests the earlier
    // shape declared and invents no proof obligation. The first check reports
    // that true coverage miss; once the author supplies the obligation through
    // the delivered write, the same converted contract passes every step.
    fixture = createFixture(plan(["bun test tests/behaviour/probe.test.ts"]));
    const applied = await fixture.migrate();
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;

    const written = await fixture.addObligation();
    expect(written.ok).toBe(true);
    if (!written.ok) return;
    expect(written.report.allocations).toEqual([{ prefix: "PROOF", id: "PROOF-01" }]);

    const linted = await fixture.lint();
    expect(linted.exitCode).toBe(0);
    const data = linted.envelope?.data as
      | { readonly verdict?: unknown; readonly reachedStep?: unknown }
      | undefined;
    expect(data?.verdict).toBe("pass");
    expect(data?.reachedStep).toBe("measures");
  }, 30_000);

  test("a plan without a verify list still converts and its canonical step is accepted", async () => {
    fixture = createFixture(plan([]));

    const applied = await fixture.migrate();
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    const document = documentOf(fixture.contractBytes() ?? "");
    expect(document.work.phases[0]?.verify).toEqual([]);
    expect(document.work.commands).toBeUndefined();
    const linted = await fixture.lint();
    const report = linted.envelope?.detail as
      | {
          readonly report?: {
            readonly reachedStep?: unknown;
            readonly findings?: readonly { readonly code?: unknown }[];
          };
        }
      | undefined;
    expect(report?.report?.reachedStep).toBe("proof-join");
    expect(report?.report?.findings?.map((finding) => finding.code)).toEqual([
      "change.coverage.missing",
    ]);
  }, 30_000);
});

describe("TC-MIGRATE-003 the conversion remains one transaction", () => {
  test("the conversion's contract.written carries the through-command and the compact bytes", async () => {
    fixture = createFixture(plan(["bun test tests/behaviour/probe.test.ts"]));
    const applied = await fixture.migrate();
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    const written = eventsOf(fixture.folder).filter((event) => event.kind === "contract.written");
    expect(written).toHaveLength(1);
    expect(written[0]?.payload.throughCommand).toBe("state migrate");
  }, 30_000);
});

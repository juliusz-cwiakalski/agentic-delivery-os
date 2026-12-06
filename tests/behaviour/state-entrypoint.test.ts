/**
 * TC-MIGRATE-003 and TC-MIGRATE-001 — the `state` family answers the shipped
 * entrypoint (GH-435 F-10, Q-2).
 *
 * The edge's `outcomeFromResult` requires exactly one of `{ data }` or
 * `{ error }`; a handler that returns its success record bare is classified
 * `fallback.internal` after the conversion already landed. These cases drive
 * `runCli` itself, for `state migrate --dry-run`, `state migrate` and
 * `state repair` — the class the handler-level suites cannot see. They stub no
 * behaviour the handler owns: the migrate and repair runtimes answer the real
 * outcome shapes the delivered suites prove.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ChangeMigrateOutcome } from "@delivery-os/core";
import { parse } from "yaml";
import {
  createStateCommandDefinition,
  type StateCommandRuntime,
} from "../../packages/cli/src/commands/state";
import { runCli } from "../../packages/cli/src/index";
import { bufferSink, SYNTHETIC_BRAND } from "../golden/helpers";

const ROOT = process.cwd();
const REF = "GH-901";
const FOLDER = "doc/changes/2026-12/2026-12-04--GH-901--probe";

const healthy = readFileSync(join(ROOT, "tests/fixtures/open-items/healthy.yaml"), "utf8");
const handEdited = readFileSync(join(ROOT, "tests/fixtures/open-items/hand-edited.yaml"), "utf8");

/** The migrate report a real conversion returns; the mapping is the dry run's output. */
const migrateReport = (dryRun: boolean): ChangeMigrateOutcome => ({
  ok: true,
  report: {
    changeRef: REF,
    folder: FOLDER,
    contractFile: `${FOLDER}/chg-${REF}-contract.yaml`,
    openItemsFile: `${FOLDER}/chg-${REF}-open-items.yaml`,
    openItemsOutcome: "created",
    backupSha: "backup-sha",
    ...(dryRun ? {} : { commitSha: "commit-sha" }),
    revision: 1,
    mapping: [
      {
        from: `chg-${REF}-spec.md#1. SUMMARY`,
        to: "title",
        value: "One change converts its earlier files.",
        form: "verbatim",
      },
    ],
    writtenBytes: dryRun ? 0 : 128,
    alreadyMigrated: false,
  },
});

const runtime = (): StateCommandRuntime => ({
  repairedBy: "pm",
  readFile: (path) => {
    if (path.endsWith("healthy.yaml")) return healthy;
    if (path.endsWith("missing.yaml")) return undefined;
    return handEdited;
  },
  committedBlob: () => healthy,
  decode: (text) => {
    try {
      return parse(text);
    } catch {
      return undefined;
    }
  },
  writeFile: () => undefined,
  commit: async () => ({ ok: true, sha: "commit-sha" }),
  migrate: async (request) => migrateReport(request.dryRun),
});

type Run = {
  readonly exitCode: number;
  readonly envelope?: Record<string, unknown>;
  readonly human: string;
};

const run = async (argv: readonly string[], json: boolean): Promise<Run> => {
  const stdout = bufferSink();
  const stderr = bufferSink();
  const definition = createStateCommandDefinition(runtime());
  const exitCode = await runCli(
    [...(json ? ["--json"] : []), "state", ...argv],
    { stdout, stderr },
    {
      brand: SYNTHETIC_BRAND,
      clock: { now: () => 1 },
      newRunId: () => "run-state-entrypoint",
      secrets: [],
      program: { commands: { state: definition } },
    },
  );
  const text = stdout.value.trim();
  const envelope =
    json && text.length > 0 ? (JSON.parse(text) as Record<string, unknown>) : undefined;
  return { exitCode, envelope, human: text };
};

const dataOf = (outcome: Run): Record<string, unknown> => {
  expect(outcome.exitCode).toBe(0);
  expect(outcome.envelope?.data).toBeDefined();
  return outcome.envelope?.data as Record<string, unknown>;
};

describe("TC-MIGRATE-003 the state family answers the shipped entrypoint with exit 0", () => {
  test("state migrate --dry-run prints its mapping and state migrate reports its success", async () => {
    const dry = await run(["migrate", REF, "--dry-run"], true);
    const dryData = dataOf(dry);
    expect(dryData.arm).toBe("change");
    expect(dryData.dryRun).toBe(true);
    expect(dryData.writtenBytes).toBe(0);
    expect((dryData.mapping as readonly unknown[]).length).toBeGreaterThan(0);

    const dryHuman = await run(["migrate", REF, "--dry-run"], false);
    expect(dryHuman.exitCode).toBe(0);
    expect(dryHuman.human).toContain("--dry-run");
    expect(dryHuman.human).toContain("nothing written");
    expect(dryHuman.human).toContain("chg-GH-901-spec.md#1. SUMMARY -> title");

    const applied = await run(["migrate", REF], true);
    const appliedData = dataOf(applied);
    expect(appliedData.arm).toBe("change");
    expect(appliedData.commitSha).toBe("commit-sha");
    expect(appliedData.writtenBytes).toBe(128);

    const appliedHuman = await run(["migrate", REF], false);
    expect(appliedHuman.exitCode).toBe(0);
    expect(appliedHuman.human).toContain("state migrate (change arm) GH-901");
  });

  test("state repair reports its success data through the entrypoint", async () => {
    // The repair reads hand-edited bytes against the healthy committed blob and
    // commits the canonical emission; the stub decode is irrelevant to the
    // result contract this case proves (the repair suite owns the decision).
    const repaired = await run(["repair", REF, "--file", "chg-GH-901-open-items.yaml"], true);
    const data = dataOf(repaired);
    expect(data.arm).toBe("change");
    expect(data.commitSha).toBe("commit-sha");

    const human = await run(["repair", REF, "--file", "chg-GH-901-open-items.yaml"], false);
    expect(human.exitCode).toBe(0);
    expect(human.human).toContain("state repair (change arm)");
  });

  test("a refusal still answers its declared error, not a bare record", async () => {
    // `state migrate` without a ref is refused before any runtime call.
    const refused = await run(["migrate"], true);
    expect(refused.exitCode).not.toBe(0);
    expect((refused.envelope?.error as { readonly code?: unknown } | undefined)?.code).toBe(
      "fallback.invocation",
    );

    // S-9 (TC-MIGRATE-001): the same rejection class is proven for `state
    // repair` through `runCli`, not only at the handler level. A missing file is
    // the handler's own `change.repair.unsafe`, carried as the envelope error.
    const repairRefused = await run(["repair", REF, "--file", "chg-GH-901-missing.yaml"], true);
    expect(repairRefused.exitCode).not.toBe(0);
    expect((repairRefused.envelope?.error as { readonly code?: unknown } | undefined)?.code).toBe(
      "change.repair.unsafe",
    );
  });
});

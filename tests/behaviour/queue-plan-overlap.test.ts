/**
 * GH-497 AC-01 (PROOF-01, TC-01) — `queue plan --overlap` through the real edge
 * composition: the payload, the bounded human render, and the refusals.
 */
import { describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { nodePmNotesFileSystemFacts } from "../../packages/adapters/src/file/index";
import { readDeclaredScopePaths } from "../../packages/cli/src/edge";
import type { PlanScope } from "../../packages/core/src/contracts";
import { deriveContractPlan } from "../../packages/core/src/domain/contract-scope";
import {
  computeDeliveryOrder,
  declaredPathsOfScope,
} from "../../packages/core/src/domain/plan-overlap";
import {
  CHANGE_REF,
  CONTRACT_V1,
  createHarness as createWriteHarness,
  invoke as invokeWrite,
  storedContract,
} from "../fixtures/contract/write/harness";
import { createQueueEdgeHarness } from "../fixtures/queue/cli/harness";

const SCOPES: Readonly<Record<string, PlanScope>> = {
  "GH-320": { files: ["packages/core/src/a.ts"] },
  "GH-321": { files: ["packages/core/src/a.ts", "packages/core/src/b.ts"] },
  "GH-310": { files: ["doc/spec/features/feature-probe.md"] },
};

const overlapRead = (refs: readonly string[]) => ({
  ok: true as const,
  data: computeDeliveryOrder({
    entries: refs.map((ref) => ({
      ref,
      declaration: SCOPES[ref] === undefined ? ("missing" as const) : ("declared" as const),
      scope: SCOPES[ref] ?? {},
    })),
    laneCap: 2,
  }),
});

const json = (text: string): Record<string, unknown> => JSON.parse(text) as Record<string, unknown>;

describe("TC-07 a path added through path-sync participates in declared-path overlap", () => {
  test("a path-sync addition participates in declared-path overlap and queue plan --overlap with GH-497 ordering rules", async () => {
    const SOLO = "packages/core/src/solo.ts";
    const SHARED = "packages/core/src/contracts/shared.ts";
    const OTHER_REF = "GH-950";
    const contractFor = (ref: string, paths: readonly string[]): string =>
      CONTRACT_V1.replaceAll("GH-901", ref).replace(
        'paths: ["packages/core/src/index.ts"]',
        `paths: [${paths.map((path) => JSON.stringify(path)).join(", ")}]`,
      );
    const writeFolder = (changesDirectory: string, ref: string, text: string): void => {
      const folder = join(changesDirectory, "2026-12", `2026-12-04--${ref}--other`);
      mkdirSync(folder, { recursive: true });
      writeFileSync(join(folder, `chg-${ref}-contract.yaml`), text, "utf8");
    };

    const target = createWriteHarness({ contract: contractFor(CHANGE_REF, [SOLO]) });
    try {
      const beforeFlags = storedContract(target).flags;
      const formPath = join(target.root, "path-sync-overlap.yaml");
      writeFileSync(formPath, `phase: "PH-01"\nadd:\n  - ${SHARED}\n`, "utf8");
      const synced = await invokeWrite(target, ["path-sync", CHANGE_REF, "--from-file", formPath], {
        "--from-file": formPath,
        "--role": "coder",
      });
      expect(synced.arm).toBe("contract");
      expect(storedContract(target).flags).toEqual(beforeFlags);

      // The comparator contract receives the same path through contract revise.
      writeFolder(target.changesDirectory, "GH-902", contractFor("GH-902", [SOLO]));
      const reviseForm = join(target.root, "revise-overlap.yaml");
      writeFileSync(
        reviseForm,
        [
          "section: work",
          "item:",
          '  id: "PH-01"',
          '  title: "Deliver the probe"',
          '  goal: "the probe lands"',
          '  criteria: ["AC-01"]',
          `  paths: [${JSON.stringify(SOLO)}, ${JSON.stringify(SHARED)}]`,
          "  dependsOn: []",
          "  verify: []",
          "  steps: []",
          "  handover: {required: false, nextInputs: []}",
          "",
        ].join("\n"),
        "utf8",
      );
      const revised = await invokeWrite(
        target,
        ["revise", "GH-902", "--reason", "declare the shared path", "--from-file", reviseForm],
        {
          "--reason": "declare the shared path",
          "--from-file": reviseForm,
          "--role": "contract-author",
        },
      );
      expect(revised.arm).toBe("contract");

      // The other contract-only ref declares the shared path.
      writeFolder(target.changesDirectory, OTHER_REF, contractFor(OTHER_REF, [SHARED]));

      const fs = nodePmNotesFileSystemFacts();
      const scopeOf = (ref: string): PlanScope => {
        const read = readDeclaredScopePaths({ changesDirectory: target.changesDirectory, fs }, ref);
        if (read.status !== "resolved") throw new Error(`${ref} did not resolve`);
        return read.scope;
      };
      const syncScope = scopeOf(CHANGE_REF);
      const reviseScope = scopeOf("GH-902");
      expect(syncScope).toEqual(reviseScope);
      expect(declaredPathsOfScope(syncScope)).toContain(SHARED);

      const projected = deriveContractPlan({
        changeRef: CHANGE_REF,
        work: storedContract(target).work,
      });
      expect(projected.phases[0]?.scope.files).toContain(SHARED);

      const patterns = { contract: ["packages/core/src/contracts/**"] };
      const orderFor = (leftRef: string) =>
        computeDeliveryOrder({
          entries: [leftRef, OTHER_REF].map((ref) => ({
            ref,
            declaration: "declared" as const,
            scope: scopeOf(ref),
          })),
          laneCap: 2,
          patterns,
          surfaceMap: "read",
        });
      const syncOrder = orderFor(CHANGE_REF);
      const reviseOrder = orderFor("GH-902");
      expect(syncOrder.matrix[0]?.verdict).toBe("run-in-sequence");
      expect(syncOrder.matrix[0]?.sharedPaths).toEqual([SHARED]);
      expect(syncOrder.matrix[0]?.reason).toBe(reviseOrder.matrix[0]?.reason);
      expect(syncOrder.matrix[0]?.ordering?.replace(CHANGE_REF, "GH-902")).toBe(
        reviseOrder.matrix[0]?.ordering,
      );
      expect(syncOrder.sharedFiles).toEqual([{ path: SHARED, refs: [CHANGE_REF, OTHER_REF] }]);
      expect(syncOrder.conflictFlags.find((row) => row.flag === "shared-contract")?.paths).toEqual([
        SHARED,
      ]);

      const queueHarness = createQueueEdgeHarness("path-sync-overlap", {
        overrides: {
          readOverlap: (refs) => ({
            ok: true as const,
            data: computeDeliveryOrder({
              entries: refs.map((ref) => ({
                ref,
                declaration: "declared" as const,
                scope: scopeOf(ref),
              })),
              laneCap: 2,
              patterns,
              surfaceMap: "read",
            }),
          }),
        },
      });
      try {
        const run = await queueHarness.run([
          "queue",
          "plan",
          "--overlap",
          CHANGE_REF,
          OTHER_REF,
          "--json",
        ]);
        expect(run.exitCode).toBe(0);
        const data = json(run.stdout).data as {
          readonly matrix: readonly {
            readonly verdict?: string;
            readonly sharedPaths?: readonly string[];
          }[];
          readonly order: readonly {
            readonly ref: string;
            readonly reason: string;
            readonly after: readonly string[];
          }[];
        };
        expect(data.matrix[0]?.verdict).toBe("run-in-sequence");
        expect(data.matrix[0]?.sharedPaths).toEqual([SHARED]);
        expect(data.order.map((step) => step.ref)).toEqual([CHANGE_REF, OTHER_REF]);
        expect(data.order[1]).toMatchObject({
          ref: OTHER_REF,
          reason: "serialized-after",
          after: [CHANGE_REF],
        });
      } finally {
        queueHarness.dispose();
      }
    } finally {
      target.dispose();
    }
  });
});

describe("TC-01 queue plan --overlap reports the matrix and the order", () => {
  test("the machine payload carries the schema, the matrix and the waves", async () => {
    const harness = createQueueEdgeHarness("overlap-read", {
      overrides: { readOverlap: overlapRead },
    });
    try {
      const run = await harness.run(["queue", "plan", "--overlap", "GH-320", "GH-321", "--json"]);
      expect(run.exitCode).toBe(0);
      const data = json(run.stdout).data as Record<string, unknown>;
      expect(data.schemaVersion).toBe("delivery.queue-overlap.v1");
      expect(data.laneCap).toBe(2);
      expect((data.matrix as unknown[]).length).toBe(1);
      expect((data.order as { ref: string }[]).map((step) => step.ref)).toEqual([
        "GH-320",
        "GH-321",
      ]);
      expect(data.nextWave).toEqual(["GH-320"]);
    } finally {
      harness.dispose();
    }
  });

  test("the human render names the order, the waves and the next wave", async () => {
    const harness = createQueueEdgeHarness("overlap-human", {
      overrides: { readOverlap: overlapRead },
    });
    try {
      const run = await harness.run(["queue", "plan", "--overlap", "GH-320", "GH-321", "GH-310"]);
      expect(run.exitCode).toBe(0);
      expect(run.stdout).toContain("overlap refs=3");
      expect(run.stdout).toContain("wave 0: GH-310, GH-320 (independent)");
      expect(run.stdout).toContain("wave 1: GH-321 (serialized-after)");
      expect(run.stdout).toContain("surface-map=unreadable");
      expect(run.stdout).toContain("shared: packages/core/src/a.ts (GH-320, GH-321)");
      expect(run.stdout).toContain("next: GH-310, GH-320");
    } finally {
      harness.dispose();
    }
  });

  test("a composition with no overlap read refuses rather than answering an empty success", async () => {
    const harness = createQueueEdgeHarness("overlap-absent");
    try {
      const run = await harness.run(["queue", "plan", "--overlap", "GH-320", "--json"]);
      expect(run.exitCode).toBe(1);
      const error = json(run.stdout).error as Record<string, unknown>;
      expect(error.code).toBe("fallback.invocation");
      expect(String(error.summary)).toContain("overlap-unavailable");
    } finally {
      harness.dispose();
    }
  });

  test("the form's grammar is refused before any read", async () => {
    const calls: (readonly string[])[] = [];
    const harness = createQueueEdgeHarness("overlap-grammar", {
      overrides: {
        readOverlap: (refs) => {
          calls.push(refs);
          return overlapRead(refs);
        },
      },
    });
    try {
      for (const argv of [
        ["queue", "plan", "--overlap", "--next", "3"],
        ["queue", "plan", "--overlap", "not-a-ref"],
        ["queue", "plan", "--overlap", "GH-320", "GH-320"],
        ["queue", "plan", "--overlap", "GH-320", "--ref", "GH-320"],
      ]) {
        const run = await harness.run([...argv, "--json"]);
        expect(run.exitCode).toBe(1);
      }
      expect(calls).toEqual([]);
    } finally {
      harness.dispose();
    }
  });
});

describe("GH-439 same-repository pairwise conflict verdicts and lock classes (AC-04, AC-05)", () => {
  const REPO_ID = "github.com/acme/widgets";
  const OTHER_REPO_ID = "github.com/acme/other";
  const table = {
    schemaVersion: "delivery.lock-classes.v1" as const,
    hard: ["packages/core/src/contracts/**", "packages/core/src/domain/contract-*.ts"],
    soft: ["packages/cli/src/production.ts", "shared/**"],
  };
  const HARD_PATH = "packages/core/src/contracts/queue.ts";
  const SOFT_PATH = "packages/cli/src/production.ts";

  const entry = (
    ref: string,
    path: string,
    options: {
      readonly repository?: string;
      readonly storedWriteAt?: string;
      readonly compiledLock?: "hard" | "soft";
    } = {},
  ) => ({
    ref,
    declaration: "declared" as const,
    scope: { files: [path] },
    ...(options.repository === undefined ? {} : { repository: options.repository }),
    ...(options.storedWriteAt === undefined ? {} : { storedWriteAt: options.storedWriteAt }),
    ...(options.compiledLock === undefined
      ? {}
      : {
          compiledScope: {
            ref,
            ...(options.repository === undefined ? {} : { repository: options.repository }),
            ...(options.storedWriteAt === undefined
              ? {}
              : { storedWriteAt: options.storedWriteAt }),
            paths: [
              {
                path,
                access: "write" as const,
                edit: "modify" as const,
                lockClass: options.compiledLock,
              },
            ],
          },
        }),
  });

  test("a same-repository hard overlap carries additive verdict, class, lock class and deterministic order", () => {
    const entries = [
      entry("GH-441", HARD_PATH, {
        repository: REPO_ID,
        storedWriteAt: "2026-12-29T10:00:00Z",
      }),
      entry("GH-440", HARD_PATH, {
        repository: REPO_ID,
        storedWriteAt: "2026-12-29T11:00:00Z",
      }),
    ];
    const data = computeDeliveryOrder({
      entries,
      laneCap: 2,
      lockClasses: table,
      repository: REPO_ID,
    });
    const row = data.matrix[0];
    expect(row?.verdict).toBe("run-in-sequence");
    expect(row?.sharedPaths).toEqual([HARD_PATH]);
    expect(row?.conflictVerdict).toBe("serialize");
    expect(row?.conflictClass).toBe("write-overlap");
    expect(row?.lockClass).toBe("hard");
    expect(row?.conflictReason).toBe("hard-lock");
    expect(row?.order).toEqual(["GH-441", "GH-440"]);
    for (const ref of ["GH-440", "GH-441"]) {
      const step = data.order.find((candidate) => candidate.ref === ref);
      expect(step?.conflictVerdict).toBe("serialize");
      expect(step?.conflictClass).toBe("write-overlap");
      expect(step?.lockClass).toBe("hard");
      expect(step?.order).toEqual(["GH-441", "GH-440"]);
    }

    const swapped = computeDeliveryOrder({
      entries: [...entries].reverse(),
      laneCap: 2,
      lockClasses: table,
      repository: REPO_ID,
    });
    expect(swapped.matrix[0]).toEqual(row);
    expect(swapped.order.map((step) => step.ref)).toEqual(data.order.map((step) => step.ref));
  });

  test("a same-repository soft overlap yields parallel with lockClass soft and advisory order", () => {
    const entries = [
      entry("GH-450", SOFT_PATH, {
        repository: REPO_ID,
        storedWriteAt: "2026-12-29T10:00:00Z",
      }),
      entry("GH-451", SOFT_PATH, {
        repository: REPO_ID,
        storedWriteAt: "2026-12-29T11:00:00Z",
      }),
    ];
    const data = computeDeliveryOrder({
      entries,
      laneCap: 2,
      lockClasses: table,
      repository: REPO_ID,
    });
    const row = data.matrix[0];
    expect(row?.verdict).toBe("parallel");
    expect(row?.sharedPaths).toEqual([SOFT_PATH]);
    expect(row?.conflictVerdict).toBe("parallel");
    expect(row?.conflictClass).toBe("write-overlap");
    expect(row?.lockClass).toBe("soft");
    expect(row?.conflictReason).toBe("soft-overlap");
    expect(row?.order).toEqual(["GH-450", "GH-451"]);
    for (const ref of ["GH-450", "GH-451"]) {
      const step = data.order.find((candidate) => candidate.ref === ref);
      expect(step?.conflictVerdict).toBe("parallel");
      expect(step?.lockClass).toBe("soft");
      expect(step?.order).toEqual(["GH-450", "GH-451"]);
    }
    expect(data.waves.map((wave) => wave.refs)).toEqual([["GH-450", "GH-451"]]);
  });

  test("a different-repository pair reports no conflict even for an identical hard path", () => {
    const entries = [
      entry("GH-460", HARD_PATH, { repository: REPO_ID }),
      entry("GH-461", HARD_PATH, { repository: OTHER_REPO_ID }),
    ];
    const data = computeDeliveryOrder({
      entries,
      laneCap: 2,
      lockClasses: table,
      repository: REPO_ID,
    });
    const row = data.matrix[0];
    expect(row?.verdict).toBe("parallel");
    expect(row?.sharedPaths).toEqual([]);
    expect(row?.conflictVerdict).toBe("parallel");
    expect(row?.conflictClass).toBe("disjoint");
    expect(row?.lockClass).toBe("none");
    expect(row?.conflictReason).toBe("different-repository");
    expect(data.sharedFiles).toEqual([]);
    expect(data.waves.map((wave) => wave.refs)).toEqual([["GH-460", "GH-461"]]);
    for (const ref of ["GH-460", "GH-461"]) {
      const step = data.order.find((candidate) => candidate.ref === ref);
      expect(step?.conflictVerdict).toBe("parallel");
      expect(step?.conflictClass).toBe("disjoint");
      expect(step?.lockClass).toBe("none");
    }
  });

  test("a requesting contract escalation to hard refuses a soft table class as serialize hard", () => {
    const entries = [
      entry("GH-470", SOFT_PATH, {
        repository: REPO_ID,
        storedWriteAt: "2026-12-29T10:00:00Z",
        compiledLock: "hard",
      }),
      entry("GH-471", SOFT_PATH, {
        repository: REPO_ID,
        storedWriteAt: "2026-12-29T11:00:00Z",
        compiledLock: "soft",
      }),
    ];
    const data = computeDeliveryOrder({
      entries,
      laneCap: 2,
      lockClasses: table,
      repository: REPO_ID,
    });
    const row = data.matrix[0];
    expect(row?.verdict).toBe("run-in-sequence");
    expect(row?.conflictVerdict).toBe("serialize");
    expect(row?.conflictClass).toBe("write-overlap");
    expect(row?.lockClass).toBe("hard");
    expect(row?.conflictReason).toBe("hard-lock");
    expect(row?.order).toEqual(["GH-470", "GH-471"]);
  });

  test("a hard glob overlap with a soft exact path serializes and keeps the covered path", () => {
    const globPath = "packages/core/src/domain/**";
    const concretePath = "packages/core/src/domain/contract-write.ts";
    const entries = [
      {
        ref: "GH-480",
        declaration: "declared" as const,
        scope: { files: [SOFT_PATH], packages: [globPath] },
        repository: REPO_ID,
        storedWriteAt: "2026-12-29T10:00:00Z",
        compiledScope: {
          ref: "GH-480",
          repository: REPO_ID,
          storedWriteAt: "2026-12-29T10:00:00Z",
          paths: [
            {
              path: SOFT_PATH,
              access: "write" as const,
              edit: "modify" as const,
              lockClass: "soft" as const,
            },
            {
              path: globPath,
              access: "write" as const,
              edit: "modify" as const,
              lockClass: "hard" as const,
            },
          ],
        },
      },
      {
        ref: "GH-481",
        declaration: "declared" as const,
        scope: { files: [SOFT_PATH, concretePath] },
        repository: REPO_ID,
        storedWriteAt: "2026-12-29T11:00:00Z",
        compiledScope: {
          ref: "GH-481",
          repository: REPO_ID,
          storedWriteAt: "2026-12-29T11:00:00Z",
          paths: [
            {
              path: SOFT_PATH,
              access: "write" as const,
              edit: "modify" as const,
              lockClass: "soft" as const,
            },
            {
              path: concretePath,
              access: "write" as const,
              edit: "modify" as const,
              lockClass: "hard" as const,
            },
          ],
        },
      },
    ];
    const data = computeDeliveryOrder({
      entries,
      laneCap: 2,
      lockClasses: table,
      repository: REPO_ID,
    });
    const row = data.matrix[0];
    expect(row?.verdict).toBe("run-in-sequence");
    expect(row?.sharedPaths).toEqual([SOFT_PATH, concretePath]);
    expect(row?.conflictVerdict).toBe("serialize");
    expect(row?.conflictClass).toBe("write-overlap");
    expect(row?.lockClass).toBe("hard");
    expect(row?.conflictReason).toBe("hard-lock");
    expect(row?.order).toEqual(["GH-480", "GH-481"]);
  });

  test("a soft glob overlap keeps the covered path on the parallel row", () => {
    const softGlob = "shared/**";
    const coveredPath = "shared/notes.md";
    const entries = [
      {
        ref: "GH-490",
        declaration: "declared" as const,
        scope: { files: [SOFT_PATH], packages: [softGlob] },
        repository: REPO_ID,
        storedWriteAt: "2026-12-29T10:00:00Z",
        compiledScope: {
          ref: "GH-490",
          repository: REPO_ID,
          storedWriteAt: "2026-12-29T10:00:00Z",
          paths: [SOFT_PATH, softGlob].map((path) => ({
            path,
            access: "write" as const,
            edit: "modify" as const,
            lockClass: "soft" as const,
          })),
        },
      },
      {
        ref: "GH-491",
        declaration: "declared" as const,
        scope: { files: [SOFT_PATH, coveredPath] },
        repository: REPO_ID,
        storedWriteAt: "2026-12-29T11:00:00Z",
        compiledScope: {
          ref: "GH-491",
          repository: REPO_ID,
          storedWriteAt: "2026-12-29T11:00:00Z",
          paths: [SOFT_PATH, coveredPath].map((path) => ({
            path,
            access: "write" as const,
            edit: "modify" as const,
            lockClass: "soft" as const,
          })),
        },
      },
    ];
    const data = computeDeliveryOrder({
      entries,
      laneCap: 2,
      lockClasses: table,
      repository: REPO_ID,
    });
    const row = data.matrix[0];
    expect(row?.verdict).toBe("parallel");
    expect(row?.sharedPaths).toEqual([SOFT_PATH, coveredPath]);
    expect(row?.conflictVerdict).toBe("parallel");
    expect(row?.conflictClass).toBe("write-overlap");
    expect(row?.lockClass).toBe("soft");
    expect(row?.conflictReason).toBe("soft-overlap");
    expect(row?.order).toEqual(["GH-490", "GH-491"]);
    expect(data.waves.map((wave) => wave.refs)).toEqual([["GH-490", "GH-491"]]);
  });
});

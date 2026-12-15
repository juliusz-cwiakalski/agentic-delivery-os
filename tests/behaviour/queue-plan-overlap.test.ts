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

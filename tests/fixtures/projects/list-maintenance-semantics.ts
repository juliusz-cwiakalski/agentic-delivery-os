/**
 * GH-661 deterministic projects list and maintenance helper.
 *
 * Extracts the deterministic functional assertions that live beside
 * TC-PROJ-037: 25 real checkouts are listed, a seeded 200-entry index is
 * reported with its revision, maintenance performs one read and at most one
 * write, the list path writes nothing and the fold stays filesystem-free.
 * No latency budget is measured or asserted here, so this coverage survives a
 * later transfer of the latency predicate to a dedicated CI job.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  hostIndexDocumentPath,
  readHostIndexFile,
} from "../../../packages/adapters/src/file/host-index-store";
import { appendDispatchHandover } from "../../../packages/core/src/app/dispatch-ledger";
import { maintainHostIndex } from "../../../packages/core/src/app/host-index";
import { projectsContainerPath } from "../../../packages/core/src/app/state-scope";
import {
  HOST_INDEX_ENTRY_FIELDS,
  HOST_INDEX_SCHEMA,
} from "../../../packages/core/src/contracts/projects";
import { makeHandover } from "../dispatch/ledger";
import { hostIndexDocumentTextOf, hostIndexEntriesOf, hostIndexRevisionOf } from "./host-index";
import {
  createProductionProjectsHarness,
  type ProductionProjectsHarness,
  type ProductionRun,
} from "./production";
import { createHostFixture } from "./state-scope";
import { createRepository, removeDirectory } from "./temp-repos";

export const DETERMINISTIC_PROJECTS_CASE_ID =
  "TC-PROJ-037 deterministic projects list and maintenance semantics";

export type ProjectsListMaintenanceObservation = {
  readonly allExitCodesZero: boolean;
  readonly hostIndexEntries25: number;
  readonly projectsListed25: number;
  readonly seededProjectsListed: number;
  readonly seededRevision: number | undefined;
  readonly hostIndexRevision: number;
  readonly maintenanceNextDefined: boolean;
  readonly maintenanceRevision: number | undefined;
  readonly queueListReads: number;
  readonly queueListWrites: number;
  readonly listWritesDelta: number;
  readonly foldSourceHasRuntimeIo: boolean;
};

const [, IDENTIFIER_FIELD] = HOST_INDEX_ENTRY_FIELDS;

const exitOf = (run: ProductionRun): number => run.exitCode;

const projectsOf = (run: ProductionRun): readonly unknown[] => {
  const data = run.envelope?.data as { readonly projects?: readonly unknown[] } | undefined;
  return data?.projects ?? [];
};

/** Run the deterministic projects list and maintenance semantics once. */
export const runProjectsListMaintenanceSemantics =
  async (): Promise<ProjectsListMaintenanceObservation> => {
    const host25 = createHostFixture("gh661-det-25");
    const host200 = createHostFixture("gh661-det-200");
    const base25 = `${host25.hostRoot}-repos`;
    const base200 = `${host200.hostRoot}-repos`;
    const harnesses25: ProductionProjectsHarness[] = [];
    const harnesses200: ProductionProjectsHarness[] = [];
    let allExitCodesZero = true;
    try {
      for (let index = 0; index < 25; index += 1) {
        const checkout = createRepository(base25, `det-${String(index).padStart(2, "0")}`);
        const harness = createProductionProjectsHarness({
          label: `gh661-det-${String(index).padStart(2, "0")}`,
          host: host25,
          workingDirectory: checkout,
          originUrl: `https://github.com/owner/det-${String(index)}.git`,
        });
        harnesses25.push(harness);
        const listed = await harness.run(["queue", "list", "--json"]);
        if (exitOf(listed) !== 0) allExitCodesZero = false;
        const record = {
          ...makeHandover({ recordedAt: "2026-11-11T08:00:00.000Z" }),
          repository: `github.com/owner/det-${String(index)}`,
        };
        const appended = appendDispatchHandover(harness.store, `fence-${String(index)}`, record);
        if (!appended.ok) allExitCodesZero = false;
      }
      const hostIndexEntries25 = hostIndexEntriesOf(host25.hostRoot).length;
      const driver25 = harnesses25[0] as ProductionProjectsHarness;
      const listed25 = await driver25.run(["projects", "list", "--flat", "--json"]);
      if (exitOf(listed25) !== 0) allExitCodesZero = false;
      const projectsListed25 = projectsOf(listed25).length;

      const checkout200 = createRepository(base200, "det-driver");
      const harness200 = createProductionProjectsHarness({
        label: "gh661-det-driver",
        host: host200,
        workingDirectory: checkout200,
        originUrl: "https://github.com/owner/det-driver.git",
      });
      harnesses200.push(harness200);
      const queueList200 = await harness200.run(["queue", "list", "--json"]);
      if (exitOf(queueList200) !== 0) allExitCodesZero = false;

      const seeded = Array.from({ length: 200 }, (_, index) => {
        const cloneKey = `seeded-${String(index).padStart(3, "0")}-00000000`;
        const stateLocation = `${projectsContainerPath(host200.hostRoot)}/${cloneKey}`;
        mkdirSync(stateLocation, { recursive: true, mode: 0o700 });
        const checkoutRoot = join(base200, `seeded-root-${String(index)}`);
        mkdirSync(checkoutRoot, { recursive: true });
        return {
          cloneKey,
          [IDENTIFIER_FIELD]: `${String(index).padStart(8, "0")}${"0".repeat(24)}`,
          root: checkoutRoot,
          stateLocation,
          lastWrittenAt: "2026-11-11T08:00:00.000Z",
        };
      });
      writeFileSync(hostIndexDocumentPath(host200.hostRoot), hostIndexDocumentTextOf(seeded, 5));

      const listed200 = await harness200.run(["projects", "list", "--flat", "--json"]);
      if (exitOf(listed200) !== 0) allExitCodesZero = false;
      const data200 = listed200.envelope?.data as {
        readonly projects?: readonly unknown[];
        readonly hostIndexRevision?: number;
      };
      const seededProjectsListed = data200.projects?.length ?? 0;
      const seededRevision = data200.hostIndexRevision;
      const hostIndexRevision = hostIndexRevisionOf(host200.hostRoot);

      const document = hostIndexEntriesOf(host200.hostRoot);
      const read = readHostIndexFile(host200.hostRoot);
      const parsed =
        read.state === "present"
          ? (JSON.parse(read.text) as {
              schema: string;
              revision: number;
              projects: typeof document;
            })
          : undefined;
      const maintained = maintainHostIndex({
        hostRoot: host200.hostRoot,
        document:
          parsed === undefined
            ? undefined
            : {
                schema: HOST_INDEX_SCHEMA,
                revision: parsed.revision,
                projects: parsed.projects,
              },
        corrupt: false,
        registration: {
          cloneKey: harness200.cloneKey,
          [IDENTIFIER_FIELD]: `${"a".repeat(8)}${"0".repeat(24)}`,
          root: harness200.checkout,
          stateLocation: harness200.stateLocation,
          recordedAt: "2026-11-11T09:00:00.000Z",
        },
        probe: (recordedRoot) =>
          existsSync(recordedRoot) ? { state: "uncertain" } : { state: "absent" },
      });

      const before = {
        reads: harness200.hostIndexAccess.reads,
        writes: harness200.hostIndexAccess.writes,
      };
      const queueListAfter = await harness200.run(["queue", "list", "--json"]);
      if (exitOf(queueListAfter) !== 0) allExitCodesZero = false;
      const queueListReads = harness200.hostIndexAccess.reads - before.reads;
      const queueListWrites = harness200.hostIndexAccess.writes - before.writes;

      const beforeList = harness200.hostIndexAccess.writes;
      const listAfter = await harness200.run(["projects", "list", "--flat", "--json"]);
      if (exitOf(listAfter) !== 0) allExitCodesZero = false;
      const listWritesDelta = harness200.hostIndexAccess.writes - beforeList;

      const foldSource = readFileSync(
        join(process.cwd(), "packages/core/src/app/host-index.ts"),
        "utf8",
      );
      const foldSourceHasRuntimeIo =
        foldSource.includes("node:fs") ||
        foldSource.includes("readdir") ||
        foldSource.includes("scandir");

      return {
        allExitCodesZero,
        hostIndexEntries25,
        projectsListed25,
        seededProjectsListed,
        seededRevision,
        hostIndexRevision,
        maintenanceNextDefined: maintained.next !== undefined,
        maintenanceRevision: maintained.revision,
        queueListReads,
        queueListWrites,
        listWritesDelta,
        foldSourceHasRuntimeIo,
      };
    } finally {
      for (const harness of harnesses25) harness.dispose();
      for (const harness of harnesses200) harness.dispose();
      removeDirectory(base25);
      removeDirectory(base200);
      host25.dispose();
      host200.dispose();
    }
  };

/** Violations of the deterministic projects semantics, each naming the case ID. */
export const projectsSemanticsViolations = (
  observed: ProjectsListMaintenanceObservation,
): readonly string[] => {
  const violations: string[] = [];
  if (!observed.allExitCodesZero) {
    violations.push(`${DETERMINISTIC_PROJECTS_CASE_ID}: a command or append exited non-zero`);
  }
  if (observed.hostIndexEntries25 !== 25) {
    violations.push(
      `${DETERMINISTIC_PROJECTS_CASE_ID}: host index entries ${observed.hostIndexEntries25} !== 25`,
    );
  }
  if (observed.projectsListed25 !== 25) {
    violations.push(
      `${DETERMINISTIC_PROJECTS_CASE_ID}: projects listed ${observed.projectsListed25} !== 25`,
    );
  }
  if (observed.seededProjectsListed !== 200) {
    violations.push(
      `${DETERMINISTIC_PROJECTS_CASE_ID}: seeded projects listed ${observed.seededProjectsListed} !== 200`,
    );
  }
  if (observed.seededRevision !== 5 || observed.hostIndexRevision !== 5) {
    violations.push(
      `${DETERMINISTIC_PROJECTS_CASE_ID}: seeded revision ${observed.seededRevision ?? "missing"} / host index revision ${observed.hostIndexRevision} !== 5`,
    );
  }
  if (observed.maintenanceNextDefined && observed.maintenanceRevision !== 6) {
    violations.push(
      `${DETERMINISTIC_PROJECTS_CASE_ID}: maintenance revision ${observed.maintenanceRevision ?? "missing"} / next defined ${String(observed.maintenanceNextDefined)} is not the single registered fold at revision 6`,
    );
  }
  if (observed.queueListReads !== 1) {
    violations.push(
      `${DETERMINISTIC_PROJECTS_CASE_ID}: maintaining invocation reads ${observed.queueListReads} !== 1`,
    );
  }
  if (observed.queueListWrites > 1) {
    violations.push(
      `${DETERMINISTIC_PROJECTS_CASE_ID}: maintaining invocation writes ${observed.queueListWrites} > 1`,
    );
  }
  if (observed.listWritesDelta !== 0) {
    violations.push(
      `${DETERMINISTIC_PROJECTS_CASE_ID}: list path maintenance writes ${observed.listWritesDelta} !== 0`,
    );
  }
  if (observed.foldSourceHasRuntimeIo) {
    violations.push(
      `${DETERMINISTIC_PROJECTS_CASE_ID}: maintenance fold source performs filesystem I/O`,
    );
  }
  return violations;
};

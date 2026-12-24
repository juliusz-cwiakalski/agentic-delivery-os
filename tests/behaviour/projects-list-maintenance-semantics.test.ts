/**
 * GH-661 local companion for TC-PROJ-037 deterministic semantics.
 *
 * The latency predicate measures p95 list and maintenance timings. This
 * companion keeps the deterministic listing, revision and maintenance-count
 * semantics local when that predicate transfers to a dedicated CI job, and
 * carries a planted regression control naming the regressed case.
 */
import { describe, expect, test } from "bun:test";
import {
  DETERMINISTIC_PROJECTS_CASE_ID,
  type ProjectsListMaintenanceObservation,
  projectsSemanticsViolations,
  runProjectsListMaintenanceSemantics,
} from "../fixtures/projects/list-maintenance-semantics";

const conformingObservation = (): ProjectsListMaintenanceObservation => ({
  allExitCodesZero: true,
  hostIndexEntries25: 25,
  projectsListed25: 25,
  seededProjectsListed: 200,
  seededRevision: 5,
  hostIndexRevision: 5,
  maintenanceNextDefined: false,
  maintenanceRevision: 6,
  queueListReads: 1,
  queueListWrites: 1,
  listWritesDelta: 0,
  foldSourceHasRuntimeIo: false,
});

describe("TC-PROJ-037 deterministic projects list and maintenance semantics (local companion)", () => {
  test("projects list counts, seeded revision, maintenance counts and fold purity hold", async () => {
    const observed = await runProjectsListMaintenanceSemantics();
    expect(projectsSemanticsViolations(observed)).toEqual([]);
    expect(observed.projectsListed25).toBe(25);
    expect(observed.seededProjectsListed).toBe(200);
    expect(observed.queueListReads).toBe(1);
  }, 60_000);

  test("a planted projects regression fails naming the regressed case", () => {
    const planted: ProjectsListMaintenanceObservation = {
      ...conformingObservation(),
      seededProjectsListed: 199,
      listWritesDelta: 1,
    };
    const violations = projectsSemanticsViolations(planted);
    expect(violations.length).toBeGreaterThanOrEqual(2);
    expect(violations[0]).toContain(DETERMINISTIC_PROJECTS_CASE_ID);
    expect(
      violations.some((violation) => violation.includes("seeded projects listed 199 !== 200")),
    ).toBe(true);
    expect(
      violations.some((violation) => violation.includes("list path maintenance writes 1")),
    ).toBe(true);
  }, 30_000);
});

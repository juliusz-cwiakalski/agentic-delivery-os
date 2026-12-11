/**
 * TC-05 — the protected-touch rule and the map read (GH-437 AC-04, AC-05;
 * PROOF-04, PROOF-05).
 *
 * The read is the merge-base read and an absent or unreadable read is reported
 * unreadable, never empty. A protected touch fires `change.map.protected` unless
 * `protected-path` is active and the owner's delivered `change.classified`
 * signature names it (VFACT-23); a flag-list path is not a protected touch.
 */
import { describe, expect, test } from "bun:test";
import type { SurfaceMap } from "../../packages/core/src/contracts/surface-map";
import {
  checkSurfaceMap,
  protectedTouches,
  SURFACE_MAP_DECLARATION_PATH,
  SURFACE_MAP_RULE_CODES,
  surfaceMapReport,
  surfaceMapVersion,
  unflaggedSurfaces,
} from "../../packages/core/src/domain/surface-map";

const MAP: SurfaceMap = {
  schemaVersion: "delivery.surface-map.v1",
  flags: {
    contract: ["packages/core/src/contracts/**"],
    security: ["packages/core/src/state/**"],
  },
  protected: ["packages/core/src/state/**"],
  thinCoverageBelow: 0.6,
};

const readOf = (base: SurfaceMap | undefined, head: SurfaceMap | undefined = base) => ({
  status: "read" as const,
  base: { ref: "base-sha", ...(base === undefined ? {} : { map: base }) },
  head: { ref: "head-sha", ...(head === undefined ? {} : { map: head }) },
});

describe("TC-05 the map version and the read's report", () => {
  test("the version is stable for one map and moves with its content", () => {
    const version = surfaceMapVersion(MAP);
    expect(version.startsWith("delivery.surface-map.v1#")).toBe(true);
    expect(
      surfaceMapVersion({ ...MAP, flags: { ...MAP.flags }, protected: [...MAP.protected] }),
    ).toBe(version);
    expect(
      surfaceMapVersion({ ...MAP, protected: ["packages/core/src/state/**", "src/x.ts"] }),
    ).not.toBe(version);
  });

  test("a read reports its version and both refs; absent and unreadable read unreadable, never empty", () => {
    const read = surfaceMapReport(readOf(MAP), [...SURFACE_MAP_RULE_CODES]);
    expect(read).toMatchObject({
      status: "read",
      version: surfaceMapVersion(MAP),
      baseRef: "base-sha",
      headRef: "head-sha",
    });
    expect([...(read.codes ?? [])]).toEqual(["change.map.protected", "change.map.narrowed"]);

    for (const absent of [
      surfaceMapReport(undefined, [...SURFACE_MAP_RULE_CODES]),
      surfaceMapReport({ status: "unreadable", detail: "no merge base" }, [
        ...SURFACE_MAP_RULE_CODES,
      ]),
    ]) {
      expect(absent.status).toBe("unreadable");
      expect((absent.detail ?? "").length).toBeGreaterThan(0);
      expect((absent.detail ?? "").toLowerCase()).toContain("unreadable");
      expect(absent.status).not.toBe("read");
    }
  });

  test("a base with no map still opens the gate for a map-touching diff", () => {
    const touches = protectedTouches(undefined, [SURFACE_MAP_DECLARATION_PATH]);
    expect(touches).toEqual([
      {
        path: SURFACE_MAP_DECLARATION_PATH,
        flag: "protected-path",
        pattern: SURFACE_MAP_DECLARATION_PATH,
      },
    ]);
    const verdict = checkSurfaceMap({
      read: readOf(undefined, MAP),
      changedPaths: [SURFACE_MAP_DECLARATION_PATH],
      activeFlags: ["contract"],
      signedFlags: [],
    });
    expect(verdict.findings.map((finding) => finding.code)).toEqual(["change.map.protected"]);
  });
});

describe("TC-05 a protected touch needs the flag and the owner's sign-off", () => {
  test("the protected list and the map itself are protected touches; a flag-list path is not", () => {
    const touches = protectedTouches(MAP, [
      SURFACE_MAP_DECLARATION_PATH,
      "packages/core/src/state/driver/ledger.ts",
      "packages/core/src/contracts/error-table.ts",
    ]);
    expect(touches.map((touch) => touch.path)).toEqual([
      SURFACE_MAP_DECLARATION_PATH,
      "packages/core/src/state/driver/ledger.ts",
    ]);
    for (const touch of touches) expect(touch.flag).toBe("protected-path");
  });

  test("a protected touch fires without the flag, with the flag alone, and with the signature alone", () => {
    const changedPaths = ["packages/core/src/state/driver/ledger.ts"];
    for (const input of [
      { activeFlags: [] as readonly string[], signedFlags: [] as readonly string[] },
      { activeFlags: ["protected-path"], signedFlags: [] },
      { activeFlags: [], signedFlags: ["protected-path"] },
    ]) {
      const verdict = checkSurfaceMap({ read: readOf(MAP), changedPaths, ...input });
      expect(verdict.findings).toHaveLength(1);
      const finding = verdict.findings[0];
      expect(finding?.code).toBe("change.map.protected");
      expect(finding?.field).toBe("packages/core/src/state/driver/ledger.ts");
      expect(finding?.detail).toContain("--flag protected-path");
    }
  });

  test("the flag active with the owner's signature fires nothing", () => {
    const verdict = checkSurfaceMap({
      read: readOf(MAP),
      changedPaths: [SURFACE_MAP_DECLARATION_PATH, "packages/core/src/state/driver/ledger.ts"],
      activeFlags: ["protected-path"],
      signedFlags: ["protected-path"],
    });
    expect(verdict.findings).toEqual([]);
    expect(verdict.report.status).toBe("read");
  });

  test("an unreadable read raises no finding and says why", () => {
    const verdict = checkSurfaceMap({
      read: { status: "unreadable", detail: "the merge base is unresolvable" },
      changedPaths: [SURFACE_MAP_DECLARATION_PATH],
      activeFlags: [],
      signedFlags: [],
    });
    expect(verdict.findings).toEqual([]);
    expect(verdict.report.status).toBe("unreadable");
    expect(verdict.report.detail).toContain("merge base");
  });
});

describe("TC-06 a mapped surface the contract does not flag is reported", () => {
  test("a mapped path whose flag the contract lacks is an unflagged surface", () => {
    const touches = unflaggedSurfaces(
      MAP,
      ["packages/core/src/contracts/error-table.ts", "packages/core/src/state/driver/ledger.ts"],
      ["contract"],
    );
    expect(touches).toEqual([
      {
        path: "packages/core/src/state/driver/ledger.ts",
        flag: "security",
        pattern: "packages/core/src/state/**",
      },
      {
        path: "packages/core/src/state/driver/ledger.ts",
        flag: "protected-path",
        pattern: "packages/core/src/state/**",
      },
    ]);
  });

  test("a mapped path whose flag the contract carries is not reported", () => {
    const touches = unflaggedSurfaces(
      MAP,
      ["packages/core/src/contracts/error-table.ts"],
      ["contract"],
    );
    expect(touches).toEqual([]);
  });
});

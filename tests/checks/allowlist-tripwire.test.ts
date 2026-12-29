/**
 * TC-TRIP-001 — the allowlist tripwire mutation suite (F-7, DEC-13).
 *
 * The suite drives `runTripwire` with fixture change-sets — tree-invariant
 * shape, never base-branch diffs — so every widening path fails loudly, every
 * legitimate path passes, and the absence of committed tracker-host
 * coordinates never fails the gate while the enumeration mechanism stays
 * demonstrably live.
 */
import { describe, expect, test } from "bun:test";
import {
  type AllowlistEntry,
  COMMAND_ALLOWLIST,
} from "../../packages/adapters/src/credentials/allowlist";
import {
  type CommittedDeclaration,
  declarationFailures,
  enumerateHostCoordinates,
  profileHostSlotFailures,
  runTripwire,
  SHIPPED_TABLE_SNAPSHOT,
  tableSnapshotFailures,
} from "../../scripts/checks/allowlist-tripwire";

const ghDeclaration = (args: readonly string[]): CommittedDeclaration => ({
  path: "tests/fixtures/config/tripwire-fixture.yaml",
  configPath: "github.credential.sourceKey",
  sourceKey: { style: "command", program: "/usr/bin/gh", args },
});

const widenedTable = (): readonly AllowlistEntry[] => [
  ...COMMAND_ALLOWLIST,
  {
    program: "pass",
    prefix: ["show"],
    hostAwareRefusal: false,
  },
];

describe("TC-TRIP-001 mutation arms", () => {
  test("mutation 1: a widened table without the allowlist module in the change-set fails naming the drift", () => {
    const failures = tableSnapshotFailures(widenedTable(), false);
    expect(failures.length).toBeGreaterThan(0);
    expect(failures[0]).toContain("allowlist-tripwire");
    expect(failures[0]).toContain("shipped snapshot");
  });

  test("mutation 1b: a mutated pinned entry fails by name without widening", () => {
    const mutated = COMMAND_ALLOWLIST.map((entry) =>
      entry.program === "gh" ? { ...entry, prefix: ["auth", "token", "--extra"] } : entry,
    );
    const failures = tableSnapshotFailures(mutated, undefined);
    expect(failures.some((failure) => failure.includes("gh"))).toBe(true);
  });

  test("mutation 2/3: a committed declaration the table refuses fails naming the surface", () => {
    const failures = declarationFailures(
      [ghDeclaration(["auth", "token", "--hostname", "example.com", "--config", "x"])],
      COMMAND_ALLOWLIST,
    );
    expect(failures.length).toBe(1);
    expect(failures[0]).toContain("tests/fixtures/config/tripwire-fixture.yaml");
    expect(failures[0]).toContain("github.credential.sourceKey");
    expect(failures[0]).toContain("shipped table");
  });

  test("mutation 3b: a profile-supplied hostname is refused, never accepted as effective argv", () => {
    const failures = declarationFailures(
      [ghDeclaration(["auth", "token", "--hostname", "example.com"])],
      COMMAND_ALLOWLIST,
    );
    expect(failures.length).toBe(1);
    expect(failures[0]).toMatch(/host|hostname|github\.credential/i);
  });

  test("mutation 3d: a profile supplying the host slot fails naming the surface", () => {
    const profile: CommittedDeclaration = {
      path: "tests/fixtures/config/host-profile.yaml",
      configPath: "credentials.github.profiles.default.sourceKey",
      sourceKey: {
        style: "command",
        program: "/usr/bin/gh",
        args: ["auth", "token", "--hostname=example.com"],
      },
    };
    const failures = profileHostSlotFailures([profile]);
    expect(failures.length).toBe(1);
    expect(failures[0]).toContain("tests/fixtures/config/host-profile.yaml");
    expect(failures[0]).toContain("credentials.github.profiles.default.sourceKey");
    expect(failures[0]).toMatch(/host/);
  });

  test("mutation 3c: a harness-export declaration without the -- terminator is drift", () => {
    const failures = declarationFailures(
      [
        {
          path: "doc/templates/config.template.yaml",
          configPath: "provider.credentials.export.sourceKey",
          sourceKey: {
            style: "command",
            program: "/usr/bin/opencode",
            args: ["auth", "export", "deepseek"],
          },
        },
      ],
      COMMAND_ALLOWLIST,
    );
    expect(failures.length).toBe(1);
    expect(failures[0]).toContain("effective argv");
  });

  test("mutation 4: the clean tree passes — no declarations, no drift, exit 0 shape", () => {
    const failures = runTripwire({
      liveTable: COMMAND_ALLOWLIST,
      committedDeclarations: [],
      declaredHostCoordinates: [],
    });
    expect(failures).toEqual([]);
  });

  test("mutation 4b: the snapshot equals the shipped table (the pin is live)", () => {
    expect(tableSnapshotFailures(COMMAND_ALLOWLIST, undefined)).toEqual([]);
    expect(SHIPPED_TABLE_SNAPSHOT).toHaveLength(2);
    const ghPin = SHIPPED_TABLE_SNAPSHOT.find((entry) => entry.program === "gh");
    expect(ghPin?.valueFlag).toBeUndefined();
    expect(ghPin?.bindingSuppliedSlot).toEqual({ slot: "host", active: true });
  });

  test("mutation 4c: adding a profile value flag to the binding-supplied entry drifts from the snapshot", () => {
    const mutated = COMMAND_ALLOWLIST.map((entry) =>
      entry.program === "gh"
        ? { ...entry, valueFlag: { name: "--hostname", slot: "host" as const } }
        : entry,
    );
    expect(tableSnapshotFailures(mutated, undefined).length).toBeGreaterThan(0);
  });

  test("mutation 5: absence of host coordinates never fails; adding one is enumerated live", () => {
    expect(enumerateHostCoordinates([])).toEqual([]);
    const enumerated = enumerateHostCoordinates(["integrations.github.host"]);
    expect(enumerated).toEqual(["integrations.github.host"]);
    // The coordinate enumeration never contributes a failure: the gate passes
    // with coordinates present, naming them for the record.
    const failures = runTripwire({
      liveTable: COMMAND_ALLOWLIST,
      committedDeclarations: [],
      declaredHostCoordinates: enumerated,
    });
    expect(failures).toEqual([]);
  });

  test("mutation 5b: invalid committed integrations.<kind>.host fails naming the surface; a valid host passes", () => {
    const invalid = runTripwire({
      liveTable: COMMAND_ALLOWLIST,
      committedDeclarations: [],
      declaredHostCoordinates: ["integrations.github.host"],
      declaredHosts: [
        {
          path: "tests/fixtures/config/host.yaml",
          coordinate: "integrations.github.host",
          host: "bad_host!",
        },
      ],
    });
    expect(invalid.length).toBeGreaterThan(0);
    expect(invalid[0]).toContain("tests/fixtures/config/host.yaml");
    expect(invalid[0]).toContain("integrations.github.host");
    const valid = runTripwire({
      liveTable: COMMAND_ALLOWLIST,
      committedDeclarations: [],
      declaredHostCoordinates: ["integrations.github.host"],
      declaredHosts: [
        {
          path: "tests/fixtures/config/host.yaml",
          coordinate: "integrations.github.host",
          host: "github.com",
        },
      ],
    });
    expect(valid).toEqual([]);
  });

  test("mutation 5c: a committed profile supplying the host slot fails through runTripwire", () => {
    const failures = runTripwire({
      liveTable: COMMAND_ALLOWLIST,
      committedDeclarations: [],
      declaredHostCoordinates: [],
      profileDeclarations: [
        {
          path: "tests/fixtures/config/host-profile.yaml",
          configPath: "credentials.github.profiles.default.sourceKey",
          sourceKey: {
            style: "command",
            program: "/usr/bin/gh",
            args: ["auth", "token", "--hostname", "example.com"],
          },
        },
      ],
    });
    expect(failures.length).toBeGreaterThan(0);
    expect(failures[0]).toContain("tests/fixtures/config/host-profile.yaml");
  });

  test("mutation 6: the allowlist module in the change-set admits a reviewed widening", () => {
    const failures = runTripwire({
      liveTable: widenedTable(),
      committedDeclarations: [],
      declaredHostCoordinates: [],
      allowlistModuleInChangeSet: true,
    });
    expect(failures).toEqual([]);
  });

  test("vacuity control: a table-matching declaration with the exact table argv passes", () => {
    const failures = declarationFailures([ghDeclaration(["auth", "token"])], COMMAND_ALLOWLIST);
    expect(failures).toEqual([]);
  });
});

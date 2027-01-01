/**
 * TC-EVT-074 — the composite additivity claim: no new wire type, record kind,
 * schema version, migration, dependency, capsule event, effect kind, state file,
 * or file location.
 */
import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CAPSULE_EVENT_KINDS } from "../../packages/core/src/contracts/capsule";
import { EFFECT_KINDS } from "../../packages/core/src/contracts/effects";
import { ERROR_TABLE } from "../../packages/core/src/contracts/error-table";

const ROOT = process.cwd();
const baseline = JSON.parse(
  readFileSync(join(ROOT, "tests/fixtures/events/additivity-baseline.json"), "utf8"),
) as {
  readonly dependencies: Readonly<Record<string, Readonly<Record<string, string>>>>;
  readonly lockfileSha256: string;
  readonly capsuleEventKinds: readonly string[];
  readonly effectKinds: readonly string[];
  readonly stateFiles: readonly string[];
  readonly writableRoots: readonly string[];
};

const manifests = (): Record<string, Record<string, string>> => {
  const paths = ["package.json"];
  for (const entry of readdirSync(join(ROOT, "packages"), { withFileTypes: true })) {
    if (entry.isDirectory()) paths.push(`packages/${entry.name}/package.json`);
  }
  const sets: Record<string, Record<string, string>> = {};
  for (const path of paths.sort()) {
    const manifest = JSON.parse(readFileSync(join(ROOT, path), "utf8")) as {
      name?: string;
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
      peerDependencies?: Record<string, string>;
      optionalDependencies?: Record<string, string>;
    };
    const key = manifest.name ?? path;
    const dependencies: Record<string, string> = {};
    for (const field of [
      "dependencies",
      "devDependencies",
      "peerDependencies",
      "optionalDependencies",
    ] as const) {
      for (const [name, range] of Object.entries(manifest[field] ?? {})) dependencies[name] = range;
    }
    sets[key] = Object.fromEntries(
      Object.entries(dependencies).sort(([left], [right]) => (left < right ? -1 : 1)),
    );
  }
  return sets;
};

describe("TC-EVT-074 additivity inventory", () => {
  test("every package manifest keeps its dependency set and the lockfile is unchanged", () => {
    expect(manifests()).toEqual(baseline.dependencies);
    const digest = createHash("sha256")
      .update(readFileSync(join(ROOT, "pnpm-lock.yaml")))
      .digest("hex");
    expect(digest).toBe(baseline.lockfileSha256);
  });

  test("the capsule event vocabulary is the baseline fifteen-kind set plus the GH-438 gate.run kind, the GH-546 archive.created kind, and the GH-557 pause-frame kinds", () => {
    expect([...CAPSULE_EVENT_KINDS]).toEqual([
      ...baseline.capsuleEventKinds,
      "gate.run",
      "archive.created",
      "delivery.paused",
      "delivery.resumed",
    ]);
  });

  test("no outbox effect kind was added; the telemetry/metric contract files are exactly the four", () => {
    expect([...EFFECT_KINDS]).toEqual([...baseline.effectKinds]);
    const telemetry = readdirSync(join(ROOT, "packages/core/src/contracts")).filter((file) =>
      /telemetry|metric|trace/iu.test(file),
    );
    // GH-291 declares the telemetry v2 contract beside the delivered harness one;
    // GH-299 declares the metrics read-side vocabulary, which carries no effect kind.
    // GH-436 adds the host-local read-telemetry contract, which carries no effect kind.
    expect(telemetry.sort()).toEqual([
      "harness-telemetry.ts",
      "metrics.ts",
      "read-telemetry.ts",
      "telemetry.ts",
    ]);
  });

  test("the state tier's file set adds only the declared telemetry storage", () => {
    const files = readdirSync(join(ROOT, "packages/core/src/state"))
      .filter((file) => file.endsWith(".ts"))
      .sort();
    // GH-291 adds exactly one state-tier module beside the delivered set;
    // GH-299 adds the read-only metrics composition, which carries no kind;
    // GH-348 adds the two additive loop record kinds in one state module.
    expect(files).toEqual(
      [...baseline.stateFiles, "loop.ts", "metrics-reads.ts", "telemetry.ts"].sort(),
    );
    expect(files.filter((file) => /event|taxonomy/iu.test(file))).toEqual([]);
  });

  test("the error-table kind set gains exactly the one events kind with three rows", () => {
    const kinds = [...new Set(ERROR_TABLE.map((entry) => entry.domainKind))].sort();
    expect(kinds.filter((kind) => kind === "events")).toHaveLength(1);
    expect(ERROR_TABLE.filter((entry) => entry.domainKind === "events")).toHaveLength(3);
    // GH-309 adds the `repos` kind, GH-297 the `board` kind, GH-296 the
    // `ceremony` kind, GH-298 the `steer` kind, GH-299 the `metrics` kind,
    // GH-295 the `supervise` kind, GH-346 the `install` kind, and GH-434 the
    // `change` kind (its eight rows introduce one new domain kind), and GH-521
    // the `message` kind (its twenty rows introduce one new domain kind).
    expect(kinds).toHaveLength(34);
    expect(kinds.filter((kind) => kind === "install")).toHaveLength(1);
  });

  test("the declared writable-root set is unchanged", () => {
    expect(baseline.writableRoots).toEqual(["<project state directory>", "<host root>"]);
  });
});

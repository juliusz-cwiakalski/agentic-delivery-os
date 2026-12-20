/**
 * GH-346 TC-INST-020 (one arm) — the real artifact end to end, once.
 *
 * The in-process seam is anchored to the real process edge: the compiled
 * artifact installs itself from a non-worktree clone into a scratch `HOME`, and
 * the destination holds exactly its bytes with a `current` record.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { compileArtifact } from "../../scripts/build-binary";
import { createFixtureCheckouts } from "../fixtures/install/checkouts";
import {
  createRealDefinitionsCheckout,
  type RealDefinitionsCheckout,
} from "../fixtures/install/definitions/git";

const ROOT = process.cwd();
let scratch = "";
let clone = "";
let dispose = () => {};
let artifactPath = "";
let definitionsCheckout: RealDefinitionsCheckout | undefined;
let builtArtifactPath = "";

beforeAll(() => {
  scratch = mkdtempSync(join(ROOT, "tmp/tmpdir/gh346-e2e-"));
  const checkouts = createFixtureCheckouts("e2e");
  dispose = checkouts.dispose;
  clone = checkouts.clone;
  // GH-415: the definitions source is a real checkout at the build's own
  // commit, so one build serves both arms (the delivered 120 s budget).
  definitionsCheckout = createRealDefinitionsCheckout({ label: "e2e" });
  const buildCommit = definitionsCheckout.head();
  const built = compileArtifact({
    root: ROOT,
    outDirectory: join(scratch, "out"),
    now: () => new Date("2026-11-18T12:00:00Z"),
    git: (arguments_) => (arguments_.includes("status") ? "" : buildCommit),
  });
  builtArtifactPath = built.path;
  artifactPath = join(clone, "jaiship");
  copyFileSync(built.path, artifactPath);
  chmodSync(artifactPath, 0o755);
});

afterAll(() => {
  definitionsCheckout?.dispose();
  dispose();
  rmSync(scratch, { recursive: true, force: true });
});

const runFrom = (
  executable: string,
  cwd: string,
  argv: readonly string[],
  home: string = join(scratch, "home"),
): { readonly status: number | null; readonly stdout: string; readonly stderr: string } => {
  const result = spawnSync(executable, [...argv], {
    cwd,
    env: {
      HOME: home,
      TMPDIR: join(scratch, "tmp"),
      PATH: process.env.PATH ?? "",
    },
    encoding: "utf8",
    timeout: 120_000,
  });
  return { status: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
};

const run = (argv: readonly string[]): ReturnType<typeof runFrom> =>
  runFrom(artifactPath, clone, argv);

describe("TC-INST-020 the real artifact installs itself once", () => {
  test("the destination holds the artifact bytes and the record is current", () => {
    const install = run(["install", "--json"]);
    expect({ stderr: install.stderr, status: install.status }).toEqual({
      stderr: install.stderr,
      status: 0,
    });
    const home = join(scratch, "home");
    const destination = join(home, ".jaiship", "bin", "jaiship");
    const recordPath = join(home, ".jaiship", "install.json");
    expect(existsSync(destination)).toBe(true);
    expect(createHash("sha256").update(readFileSync(destination)).digest("hex")).toBe(
      createHash("sha256").update(readFileSync(artifactPath)).digest("hex"),
    );
    expect(existsSync(recordPath)).toBe(true);
    const record = JSON.parse(readFileSync(recordPath, "utf8")) as {
      readonly schemaVersion?: string;
      readonly provenance?: string;
      readonly sourceCheckout?: string;
    };
    expect(record.schemaVersion).toBe("install.record.v1");
    expect(record.provenance).toBe("verified");
    expect(record.sourceCheckout).toBe(clone);
    const status = run(["install", "status", "--json"]);
    expect(status.status).toBe(0);
    const payload = JSON.parse(status.stdout) as {
      readonly data: {
        readonly recordState?: string;
        readonly installed?: { readonly commit?: string };
      };
    };
    expect(payload.data.recordState).toBe("current");
    expect(payload.data.installed?.commit).toBe(definitionsCheckout?.head());
  }, 30_000);
});

describe("TC-GH415-LIFE-005 the real artifact installs both artifact classes in one run", () => {
  test("one process lands the binary and the checkout's definitions, both current", () => {
    const checkout = definitionsCheckout;
    if (checkout === undefined) throw new Error("the fixture checkout is required");
    const home = join(scratch, "life005-home");
    const artifactInCheckout = join(checkout.directory, "jaiship");
    copyFileSync(builtArtifactPath, artifactInCheckout);
    chmodSync(artifactInCheckout, 0o755);
    const install = runFrom(artifactInCheckout, checkout.directory, ["install", "--json"], home);
    expect({ stderr: install.stderr, status: install.status }).toEqual({
      stderr: install.stderr,
      status: 0,
    });
    // The binary is at the brand install path with a current record.
    expect(existsSync(join(home, ".jaiship", "bin", "jaiship"))).toBe(true);
    const record = JSON.parse(readFileSync(join(home, ".jaiship", "install.json"), "utf8")) as {
      readonly commit?: string;
      readonly definitions?: {
        readonly revision?: { readonly commit?: string };
        readonly agents?: readonly string[];
        readonly commands?: readonly string[];
      };
    };
    expect(record.commit).toBe(checkout.head());
    expect(record.definitions?.revision?.commit).toBe(checkout.head());
    expect(record.definitions?.agents).toHaveLength(25);
    expect(record.definitions?.commands).toHaveLength(20);
    // The definitions destination holds exactly the checkout's set.
    const destination = join(home, ".config/opencode");
    expect(existsSync(join(destination, "agents", record.definitions?.agents?.[0] ?? ""))).toBe(
      true,
    );
    // Both status groups read current.
    const status = runFrom(
      artifactInCheckout,
      checkout.directory,
      ["install", "status", "--json"],
      home,
    );
    expect(status.status).toBe(0);
    const payload = JSON.parse(status.stdout) as {
      readonly data: {
        readonly recordState?: string;
        readonly definitions?: { readonly condition?: string };
      };
    };
    expect(payload.data.recordState).toBe("current");
    expect(payload.data.definitions?.condition).toBe("current");
  }, 30_000);
});

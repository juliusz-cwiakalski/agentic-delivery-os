/**
 * TC-04 (GH-474, AC-04) — the commitlint probe resolves its binary and names an
 * execution failure.
 *
 * With the repository-local install present under `<cwd>/node_modules/.bin` the
 * probe spawns that path; without it, the bare name. The exported production
 * child mapping keeps a failed spawn's own code, so the probe reports
 * `commitlint could not be executed:` instead of a rejection sentence.
 */
import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  type CommitlintProbeRunner,
  commitlintExecFileRunner,
  createCommitlintProbe,
} from "../../packages/adapters/src/file";

const TEMP_ROOT = join(process.cwd(), "tmp", "tmpdir");

const scratchDirectory = (label: string): string => {
  mkdirSync(TEMP_ROOT, { recursive: true });
  return mkdtempSync(join(TEMP_ROOT, `${label}-`));
};

/** A cwd the probe treats as commitlint-configured. */
const configuredDirectory = (label: string): string => {
  const root = scratchDirectory(label);
  writeFileSync(join(root, ".commitlintrc.json"), "{}\n");
  return root;
};

/** A cwd that carries the repository-local binary as well as a configuration. */
const locallyInstalledDirectory = (label: string): string => {
  const root = configuredDirectory(label);
  const binDirectory = join(root, "node_modules", ".bin");
  mkdirSync(binDirectory, { recursive: true });
  writeFileSync(join(binDirectory, "commitlint"), "#!/bin/sh\nexit 0\n");
  return root;
};

const recordingRunner =
  (seen: string[]): CommitlintProbeRunner =>
  (file) => {
    seen.push(file);
    return Promise.resolve({ stdout: "", stderr: "", status: 0 });
  };

const MESSAGE = { subject: "feat(GH-474): blockers answer", breaking: false };

describe("TC-04 the probe spawns the resolved binary", () => {
  test("a cwd carrying node_modules/.bin/commitlint spawns that path", async () => {
    const root = locallyInstalledDirectory("commitlint-local");
    try {
      const seen: string[] = [];
      const probe = createCommitlintProbe({ cwd: root, runner: recordingRunner(seen) });
      const outcome = await probe.check(MESSAGE);
      expect(outcome.status).toBe("valid");
      expect(seen).toEqual([join(root, "node_modules", ".bin", "commitlint")]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("a cwd without the local install spawns the bare commitlint name", async () => {
    const root = configuredDirectory("commitlint-bare");
    try {
      const seen: string[] = [];
      const probe = createCommitlintProbe({ cwd: root, runner: recordingRunner(seen) });
      const outcome = await probe.check(MESSAGE);
      expect(outcome.status).toBe("valid");
      expect(seen).toEqual(["commitlint"]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("TC-04 the production mapping names an execution failure", () => {
  /** A path inside the scratch temporary directory that no binary occupies. */
  const absentBinary = (): string => join(scratchDirectory("commitlint-absent"), "commitlint");

  test("a spawn that does not execute reports status 1, no output and its own code", async () => {
    const binary = absentBinary();
    const result = await commitlintExecFileRunner(binary, ["--version"], {
      cwd: process.cwd(),
      timeout: 5_000,
    });
    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe("");
    expect(typeof result.spawnCode).toBe("string");
    expect((result.spawnCode ?? "").length).toBeGreaterThan(0);
  });

  test("the probe over that failed spawn reports the named cause, never a rejection", async () => {
    const root = configuredDirectory("commitlint-failure");
    const binary = absentBinary();
    try {
      const probe = createCommitlintProbe({
        cwd: root,
        runner: (_file, args, options) => commitlintExecFileRunner(binary, args, options),
      });
      const outcome = await probe.check(MESSAGE);
      expect(outcome.status).toBe("invalid");
      const first = outcome.errors[0] ?? "";
      expect(first.startsWith("commitlint could not be executed:")).toBe(true);
      expect(outcome.errors).not.toContain("commitlint rejected the message");
      expect(outcome.errors).not.toContain("commitlint could not be executed");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("TC-05 default 15000 ms timeout and timeout mapping", () => {
  test("a configured probe passes the delivered default timeout of 15000 ms to the runner", async () => {
    const root = configuredDirectory("commitlint-default-timeout");
    try {
      const seen: { readonly timeout: number; readonly file: string }[] = [];
      const probe = createCommitlintProbe({
        cwd: root,
        runner: (file, _args, options) => {
          seen.push({ file, timeout: options.timeout });
          return Promise.resolve({ stdout: "", stderr: "", status: 0 });
        },
      });
      const outcome = await probe.check(MESSAGE);
      expect(outcome.status).toBe("valid");
      expect(seen).toHaveLength(1);
      expect(seen[0]?.timeout).toBe(15_000);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("an absent configuration returns absent with zero runner calls", async () => {
    const root = scratchDirectory("commitlint-absent-config");
    try {
      let calls = 0;
      const probe = createCommitlintProbe({
        cwd: root,
        runner: () => {
          calls += 1;
          return Promise.resolve({ stdout: "", stderr: "", status: 0 });
        },
      });
      const outcome = await probe.check(MESSAGE);
      expect(outcome).toEqual({ status: "absent", errors: [] });
      expect(calls).toBe(0);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("a timed-out or killed child maps to one bounded timeout detail with no retry", async () => {
    const root = configuredDirectory("commitlint-timeout");
    try {
      for (const result of [
        { stdout: "", stderr: "", status: 1, timedOut: true },
        { stdout: "", stderr: "", status: 1, killed: true },
        { stdout: "", stderr: "", status: 1, spawnCode: "ETIMEDOUT" },
      ] as const) {
        let calls = 0;
        const probe = createCommitlintProbe({
          cwd: root,
          runner: () => {
            calls += 1;
            return Promise.resolve(result);
          },
        });
        const outcome = await probe.check(MESSAGE);
        expect(outcome.status).toBe("invalid");
        expect(outcome.errors).toEqual([
          "commitlint could not be executed: timeout after 15000 ms",
        ]);
        expect(calls).toBe(1);
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

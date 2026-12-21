/**
 * GH-412 TC-FETCH-001 (contract arm) — the fetch seam's house style: the fixed
 * argv `fetch --no-tags --refmap= <remote> <base>`, the remote-name guard, one
 * attempt, the 60 000 ms default, closed causes, and no credential read.
 */
import { describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  createGitFetchSeam,
  type GitFetchRunnerResult,
} from "../../packages/adapters/src/git/fetch";
import { createConfiguredCheckout } from "../fixtures/dispatch/parity/temp-repo";

const FETCHED = "1111111111111111111111111111111111111111";

const configured = (input: {
  readonly remote?: string;
  readonly extraConfig?: readonly string[];
}) => {
  const checkout = createConfiguredCheckout({
    label: `gh412-fetch-${input.remote ?? "origin"}`,
    remotes: input.remote === undefined ? [] : [input.remote],
    ...(input.extraConfig === undefined ? {} : { extraConfig: input.extraConfig }),
  });
  return checkout;
};

const writeFetchHead = (checkout: { readonly directory: string }): void => {
  mkdirSync(join(checkout.directory, ".git"), { recursive: true });
  writeFileSync(
    join(checkout.directory, ".git", "FETCH_HEAD"),
    `${FETCHED}\t\tbranch 'main-tools' of /fixtures/remote.git\n`,
  );
};

const recording = (result: GitFetchRunnerResult) => {
  const calls: { readonly file: string; readonly args: readonly string[] }[] = [];
  return {
    calls,
    runner: (file: string, args: readonly string[]) => {
      calls.push({ file, args });
      return Promise.resolve(result);
    },
  };
};

describe("TC-FETCH-001 the fetch seam's fixed argv and guards", () => {
  test("the argv is fetch --no-tags --refmap= <remote> <base>", async () => {
    const checkout = configured({ remote: "origin" });
    writeFetchHead(checkout);
    const recorder = recording({ stdout: "", stderr: "", status: 0, timedOut: false });
    try {
      const seam = createGitFetchSeam({ cwd: checkout.directory, childRunner: recorder.runner });
      const outcome = await seam.fetchBase({ branch: "feat/GH-412/x", baseRef: "main-tools" });
      expect(outcome).toEqual({ outcome: "fetched", head: FETCHED });
      expect(recorder.calls).toHaveLength(1);
      expect(recorder.calls[0]?.args).toEqual([
        "fetch",
        "--no-tags",
        "--refmap=",
        "origin",
        "main-tools",
      ]);
    } finally {
      checkout.dispose();
    }
  }, 30_000);

  test("a missing remote refuses before any child starts", async () => {
    const checkout = configured({});
    const recorder = recording({ stdout: "", stderr: "", status: 0, timedOut: false });
    try {
      const seam = createGitFetchSeam({ cwd: checkout.directory, childRunner: recorder.runner });
      const outcome = await seam.fetchBase({ branch: "feat/GH-412/x", baseRef: "main-tools" });
      expect(outcome).toEqual({ outcome: "refused", cause: "remote-unavailable" });
      expect(recorder.calls).toHaveLength(0);
    } finally {
      checkout.dispose();
    }
  }, 30_000);

  test("an option-looking remote is refused before any child starts", async () => {
    const checkout = configured({ remote: "-x" });
    const recorder = recording({ stdout: "", stderr: "", status: 0, timedOut: false });
    try {
      const seam = createGitFetchSeam({ cwd: checkout.directory, childRunner: recorder.runner });
      const outcome = await seam.fetchBase({ branch: "feat/GH-412/x", baseRef: "main-tools" });
      expect(outcome).toEqual({ outcome: "refused", cause: "remote-unavailable" });
      expect(recorder.calls).toHaveLength(0);
    } finally {
      checkout.dispose();
    }
  }, 30_000);

  test("each child failure maps to its closed cause", async () => {
    const cases: readonly [GitFetchRunnerResult, string][] = [
      [{ stdout: "", stderr: "", status: 0, timedOut: true }, "timed-out"],
      [{ stdout: "", stderr: "", status: 1, timedOut: false, spawnFailed: true }, "spawn-failed"],
      [
        { stdout: "", stderr: "fatal: Authentication failed", status: 1, timedOut: false },
        "auth-rejected",
      ],
      [
        {
          stdout: "",
          stderr: "fatal: could not read from remote repository",
          status: 1,
          timedOut: false,
        },
        "remote-unavailable",
      ],
      [{ stdout: "", stderr: "fatal: odd", status: 1, timedOut: false }, "unclassified"],
    ];
    for (const [result, cause] of cases) {
      const checkout = configured({ remote: "origin" });
      const recorder = recording(result);
      try {
        const seam = createGitFetchSeam({ cwd: checkout.directory, childRunner: recorder.runner });
        const outcome = await seam.fetchBase({ branch: "feat/GH-412/x", baseRef: "main-tools" });
        expect(outcome).toEqual({ outcome: "refused", cause });
        expect(recorder.calls).toHaveLength(1);
      } finally {
        checkout.dispose();
      }
    }
  }, 30_000);

  test("the default bound is the declared 60 000 ms", async () => {
    const source = await Bun.file(join(process.cwd(), "packages/adapters/src/git/fetch.ts")).text();
    expect(source).toContain("FETCH_DEFAULT_TIMEOUT_MS = 60_000");
  }, 30_000);
});

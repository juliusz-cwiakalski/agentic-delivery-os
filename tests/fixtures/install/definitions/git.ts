/**
 * The fake install git port (GH-415 F16/F17, DM-7).
 *
 * Records every read the definitions step issues, so a case can assert the
 * declared order, the read bound (at most once each per run), and the absence of
 * a remote read. A read that cannot be performed is modelled as `unreadable`;
 * a candidate that does not resolve is a topology read that answers `unbound`.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type {
  InstallGitCommitRead,
  InstallGitRead,
  InstallGitStatusRead,
} from "../../../../packages/core/src/contracts/install";

const ROOT = process.cwd();

export type GitReadCall =
  | { readonly read: "checkout"; readonly directory: string }
  | { readonly read: "commit"; readonly directory: string }
  | { readonly read: "status"; readonly directory: string; readonly paths: readonly string[] };

export type FakeGit = {
  readonly readCheckout: (directory: string) => InstallGitRead;
  readonly readCommit: (directory: string) => InstallGitCommitRead;
  readonly readStatus: (directory: string, paths: readonly string[]) => InstallGitStatusRead;
};

export type FakeGitPort = {
  readonly git: FakeGit;
  /** Every read, in issue order. */
  readonly log: () => readonly GitReadCall[];
  /** The reads of one kind, in issue order. */
  readonly reads: (read: GitReadCall["read"]) => readonly GitReadCall[];
  readonly reset: () => void;
};

/** The stable-checkout read a resolved candidate answers. */
export const resolvedCheckout = (checkoutRoot: string): InstallGitRead => ({
  kind: "resolved",
  checkoutRoot,
  gitDir: `${checkoutRoot}/.git`,
  commonDir: `${checkoutRoot}/.git`,
});

/**
 * Compose the fake port.
 *
 * `checkout` answers the per-directory topology read (`resolved` by default for
 * the named checkout root). `commit` is the commit a resolved candidate reports;
 * `undefined` models a read that cannot be performed. `clean` is the
 * path-scoped status verdict; `undefined` models an unreadable status read.
 */
export const createFakeGitPort = (input: {
  readonly checkout?: string;
  readonly commit?: string | undefined;
  readonly clean?: boolean | undefined;
  readonly changed?: readonly string[];
  readonly resolveRecordedCheckout?: boolean;
}): FakeGitPort => {
  let calls: GitReadCall[] = [];
  const port: FakeGitPort = {
    git: {
      readCheckout: (directory) => {
        calls = [...calls, { read: "checkout", directory }];
        if (input.checkout !== undefined && directory === input.checkout) {
          return resolvedCheckout(input.checkout);
        }
        if (input.resolveRecordedCheckout === true && directory === input.checkout) {
          return resolvedCheckout(directory);
        }
        return { kind: "unbound" };
      },
      readCommit: (directory) => {
        calls = [...calls, { read: "commit", directory }];
        return input.commit === undefined
          ? { kind: "unreadable", reason: "no git on PATH" }
          : { kind: "read", commit: input.commit };
      },
      readStatus: (directory, paths) => {
        calls = [...calls, { read: "status", directory, paths }];
        return input.clean === undefined
          ? { kind: "unreadable", reason: "the status read failed" }
          : { kind: "read", clean: input.clean, paths: input.changed ?? [] };
      },
    },
    log: () => calls,
    reads: (read) => calls.filter((call) => call.read === read),
    reset: () => {
      calls = [];
    },
  };
  return port;
};

/** One real scratch git checkout carrying the definitions source set. */
export type RealDefinitionsCheckout = {
  readonly directory: string;
  /** The checkout's full HEAD commit. */
  readonly head: () => string;
  /** Run one git command in the checkout; a refusal throws. */
  readonly git: (arguments_: readonly string[]) => string;
  dispose: () => void;
};

const gitEnv = (): NodeJS.ProcessEnv => ({
  ...process.env,
  GIT_AUTHOR_NAME: "GH-415",
  GIT_AUTHOR_EMAIL: "gh415@example.invalid",
  GIT_COMMITTER_NAME: "GH-415",
  GIT_COMMITTER_EMAIL: "gh415@example.invalid",
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_SYSTEM: "/dev/null",
});

/**
 * Create a real checkout at one commit (F5..F8): the definitions source is
 * committed (so a clean tree reports an empty path-scoped status), and each
 * mutation arm edits or adds one file afterwards.
 */
export const createRealDefinitionsCheckout = (input: {
  readonly label: string;
  readonly agents?: number;
  readonly commands?: number;
}): RealDefinitionsCheckout => {
  const base = mkdtempSync(join(ROOT, `tmp/tmpdir/gh415-realcheckout-${input.label}-`));
  const directory = join(base, "checkout");
  mkdirSync(join(directory, ".opencode", "agents"), { recursive: true });
  mkdirSync(join(directory, ".opencode", "commands"), { recursive: true });
  for (let index = 1; index <= (input.agents ?? 25); index += 1) {
    writeFileSync(
      join(directory, ".opencode", "agents", `agent-${String(index).padStart(2, "0")}.md`),
      `# agent ${index}\n`,
    );
  }
  for (let index = 1; index <= (input.commands ?? 20); index += 1) {
    writeFileSync(
      join(directory, ".opencode", "commands", `command-${String(index).padStart(2, "0")}.md`),
      `# command ${index}\n`,
    );
  }
  writeFileSync(join(directory, ".gitignore"), "ignored-definition.md\n");
  writeFileSync(join(directory, "README.md"), "# fixture checkout\n");
  const run = (arguments_: readonly string[]): string =>
    execFileSync("git", [...arguments_], {
      cwd: directory,
      encoding: "utf8",
      env: gitEnv(),
      stdio: ["ignore", "pipe", "pipe"],
    });
  run(["init", "--quiet", "--initial-branch=main"]);
  run(["add", "."]);
  run(["commit", "--quiet", "-m", "definitions at X"]);
  return {
    directory,
    head: () => run(["rev-parse", "HEAD"]).trim(),
    git: run,
    dispose: () => rmSync(base, { recursive: true, force: true }),
  };
};

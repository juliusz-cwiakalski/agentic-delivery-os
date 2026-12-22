/**
 * GH-415 TC-GH415-SRC-001..006, TC-GH415-DEF-014 and TC-GH415-CON-007.
 *
 * The definitions source: the declared resolution order, the running-commit
 * verification, the total cleanliness rule over a real checkout, the fallback
 * to the recorded checkout, the read bound, the unperformable read, and the
 * failure consequence of every condition.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInstallSourceRead, processGitRunner } from "../../packages/adapters/src/git/index";
import { createInstallCommandDefinition } from "../../packages/cli/src/commands/install";
import { resolveBrandIdentity } from "../../packages/core/src/branding";
import {
  createFixtureArtifact,
  type FixtureArtifact,
  removeFixtureArtifact,
} from "../fixtures/install/artifact";
import {
  destinationNamesOf,
  plantDirectoryAtProductName,
  seedDestination,
} from "../fixtures/install/definitions/destination";
import {
  createFakeGitPort,
  createRealDefinitionsCheckout,
  type RealDefinitionsCheckout,
  resolvedCheckout,
} from "../fixtures/install/definitions/git";
import {
  definitionsGroupFor,
  writeDefinitionsRecord,
} from "../fixtures/install/definitions/record";
import {
  createDefinitionsSource,
  type DefinitionsSourceFixture,
} from "../fixtures/install/definitions/source";
import { createSpyFilePort } from "../fixtures/install/definitions/spies";
import {
  createInstallRuntime,
  createInstallScratch,
  fixtureIdentity,
  type InstallScratch,
  readRecordText,
  snapshotTree,
} from "../fixtures/install/home";

const brand = (() => {
  const resolved = resolveBrandIdentity({ workingName: "jaiship" });
  if (!resolved.ok) throw new Error("the resolver rejected jaiship");
  return resolved.value;
})();

const IDENTITY = fixtureIdentity();
const OTHER = fixtureIdentity({ commit: "9".repeat(40) });
const realGit = createInstallSourceRead({ runner: processGitRunner });

type Output = {
  readonly data?: Record<string, unknown>;
  readonly error?: { readonly code?: string };
};
const dataOf = (outcome: Output): Record<string, unknown> => outcome.data ?? {};

const invoke = async (
  runtime: Parameters<typeof createInstallCommandDefinition>[0],
  flags: Readonly<Record<string, string | true>> = {},
): Promise<Output> => {
  const definition = createInstallCommandDefinition(runtime);
  return (await definition.handler({
    command: "install",
    flags,
    argv: ["install"],
    positionals: [],
    brand,
  } as never)) as Output;
};

let running: FixtureArtifact;

beforeAll(() => {
  running = createFixtureArtifact("gh415-src-running");
});

afterAll(() => {
  removeFixtureArtifact(running);
});

const definitionsOf = (outcome: Output): Record<string, unknown> =>
  (dataOf(outcome).definitions as Record<string, unknown> | undefined) ?? {};

const recordGroupOf = (scratch: InstallScratch): Record<string, unknown> | undefined => {
  const text = readRecordText(scratch);
  return text === undefined
    ? undefined
    : (JSON.parse(text) as { readonly definitions?: Record<string, unknown> }).definitions;
};

describe("TC-GH415-DEF-014 a source with no *.md is unavailable, never a vacuous success", () => {
  test("an empty source directory set reports unavailable and creates no destination", async () => {
    const scratch = createInstallScratch("gh415-def014");
    const source = createDefinitionsSource({ label: "empty", agents: 0, commands: 0 });
    try {
      const fake = createFakeGitPort({
        checkout: source.checkout,
        commit: IDENTITY.commit,
        clean: true,
      });
      const outcome = await invoke(
        createInstallRuntime({
          scratch,
          runningArtifactPath: running.path,
          identity: IDENTITY,
          git: resolvedCheckout(source.checkout),
          commitRead: fake.git.readCommit,
          statusRead: fake.git.readStatus,
          environment: { HOME: scratch.home },
        }),
      );
      expect(definitionsOf(outcome).disposition).toBe("unavailable");
      expect(definitionsOf(outcome).cause).toBe("no-source");
      expect(existsSync(`${scratch.home}/.config/opencode`)).toBe(false);
      expect(recordGroupOf(scratch)).toBeUndefined();
      expect(String(definitionsOf(outcome).remedy)).toContain("scripts/install.sh --global");
    } finally {
      source.dispose();
      scratch.dispose();
    }
  }, 30_000);
});

describe("TC-GH415-SRC-001 a checkout at another commit reports revision-mismatch", () => {
  test("nothing is written, both revisions are named, the group is unchanged", async () => {
    const scratch = createInstallScratch("gh415-src001");
    const source = createDefinitionsSource({ label: "moved" });
    try {
      seedDestination({ destinationRoot: `${scratch.home}/.config/opencode`, source });
      const groupW = definitionsGroupFor({
        commit: OTHER.commit,
        agents: source.agents,
        commands: source.commands,
        digest: "2".repeat(64),
      });
      writeDefinitionsRecord({
        path: scratch.recordPath,
        identity: OTHER,
        definitions: groupW,
      });
      const before = snapshotTree(`${scratch.home}/.config/opencode`);
      const fake = createFakeGitPort({
        checkout: source.checkout,
        commit: OTHER.commit,
        clean: true,
      });
      const outcome = await invoke(
        createInstallRuntime({
          scratch,
          runningArtifactPath: running.path,
          identity: IDENTITY,
          git: resolvedCheckout(source.checkout),
          commitRead: fake.git.readCommit,
          statusRead: fake.git.readStatus,
          environment: { HOME: scratch.home },
        }),
      );
      expect(outcome.error).toBeUndefined();
      expect(definitionsOf(outcome).disposition).toBe("revision-mismatch");
      const remedy = String(definitionsOf(outcome).remedy);
      expect(remedy).toContain(IDENTITY.commit.slice(0, 7));
      expect(remedy).toContain(OTHER.commit.slice(0, 7));
      expect(snapshotTree(`${scratch.home}/.config/opencode`)).toEqual(before);
      expect(recordGroupOf(scratch)).toEqual(groupW);
    } finally {
      source.dispose();
      scratch.dispose();
    }
  }, 30_000);
});

describe("TC-GH415-SRC-002 no resolvable checkout or an unperformable read", () => {
  test("arm A: no checkout reports unavailable no-source and the binary installs", async () => {
    const scratch = createInstallScratch("gh415-src002a");
    try {
      const outcome = await invoke(
        createInstallRuntime({
          scratch,
          runningArtifactPath: running.path,
          identity: IDENTITY,
          environment: { HOME: scratch.home },
        }),
      );
      expect(outcome.error).toBeUndefined();
      expect(existsSync(scratch.destinationPath)).toBe(true);
      expect((dataOf(outcome).recordState as string) ?? "").toBe("current");
      expect(definitionsOf(outcome).disposition).toBe("unavailable");
      expect(definitionsOf(outcome).cause).toBe("no-source");
      expect(String(definitionsOf(outcome).remedy)).toContain("scripts/install.sh --global");
      expect(existsSync(`${scratch.home}/.config/opencode`)).toBe(false);
    } finally {
      scratch.dispose();
    }
  }, 30_000);

  test("arm B: an unperformable read is unavailable git-unreadable and terminal", async () => {
    const scratch = createInstallScratch("gh415-src002b");
    const source = createDefinitionsSource({ label: "unreadable" });
    try {
      const fake = createFakeGitPort({ checkout: source.checkout, commit: undefined, clean: true });
      const outcome = await invoke(
        createInstallRuntime({
          scratch,
          runningArtifactPath: running.path,
          identity: IDENTITY,
          git: resolvedCheckout(source.checkout),
          commitRead: fake.git.readCommit,
          statusRead: fake.git.readStatus,
          environment: { HOME: scratch.home },
        }),
      );
      expect(outcome.error).toBeUndefined();
      expect(existsSync(scratch.destinationPath)).toBe(true);
      expect(definitionsOf(outcome).disposition).toBe("unavailable");
      expect(definitionsOf(outcome).cause).toBe("git-unreadable");
      expect(existsSync(`${scratch.home}/.config/opencode`)).toBe(false);
      // Terminal: exactly one commit read and no status read.
      expect(fake.reads("commit")).toHaveLength(1);
      expect(fake.reads("status")).toHaveLength(0);
    } finally {
      source.dispose();
      scratch.dispose();
    }
  }, 30_000);
});

describe("TC-GH415-SRC-003 a dirty definition source reports source-dirty naming both paths", () => {
  test("a real checkout with one modified and one untracked definition writes nothing", async () => {
    const scratch = createInstallScratch("gh415-src003");
    const checkout = createRealDefinitionsCheckout({ label: "dirty" });
    try {
      const identity = fixtureIdentity({ commit: checkout.head() });
      // One modified tracked definition and one untracked definition.
      writeFileSync(
        join(checkout.directory, ".opencode", "agents", "agent-01.md"),
        "# modified after the commit\n",
      );
      writeFileSync(
        join(checkout.directory, ".opencode", "commands", "untracked.md"),
        "# untracked definition\n",
      );
      const destination = `${scratch.home}/.config/opencode`;
      const groupW = definitionsGroupFor({
        commit: OTHER.commit,
        agents: ["agent-01.md"],
        commands: ["untracked.md"],
        digest: "3".repeat(64),
      });
      writeDefinitionsRecord({ path: scratch.recordPath, identity: OTHER, definitions: groupW });
      const before = snapshotTree(destination);
      const outcome = await invoke(
        createInstallRuntime({
          scratch,
          runningArtifactPath: running.path,
          identity,
          git: resolvedCheckout(checkout.directory),
          commitRead: realGit.readCommit,
          statusRead: realGit.readStatus,
          environment: { HOME: scratch.home },
        }),
      );
      expect(outcome.error).toBeUndefined();
      expect(definitionsOf(outcome).disposition).toBe("source-dirty");
      const offending = definitionsOf(outcome).offending as readonly string[];
      expect(offending.join("\n")).toContain("agent-01.md");
      expect(offending.join("\n")).toContain("untracked.md");
      expect(snapshotTree(destination)).toEqual(before);
      expect(existsSync(scratch.destinationPath)).toBe(true);
      expect(recordGroupOf(scratch)).toEqual(groupW);
    } finally {
      checkout.dispose();
      scratch.dispose();
    }
  }, 30_000);
});

describe("TC-GH415-SRC-004 every non-empty path-scoped status form is source-dirty", () => {
  const arms: readonly {
    readonly name: string;
    readonly mutate: (checkout: RealDefinitionsCheckout) => void;
  }[] = [
    {
      name: "unstaged tracked modification",
      mutate: (checkout) =>
        writeFileSync(join(checkout.directory, ".opencode", "agents", "agent-01.md"), "# edited\n"),
    },
    {
      name: "staged modification",
      mutate: (checkout) => {
        writeFileSync(join(checkout.directory, ".opencode", "agents", "agent-02.md"), "# staged\n");
        checkout.git(["add", ".opencode/agents/agent-02.md"]);
      },
    },
    {
      name: "staged addition",
      mutate: (checkout) => {
        writeFileSync(join(checkout.directory, ".opencode", "agents", "added.md"), "# added\n");
        checkout.git(["add", ".opencode/agents/added.md"]);
      },
    },
    {
      name: "staged rename",
      mutate: (checkout) =>
        checkout.git(["mv", ".opencode/agents/agent-03.md", ".opencode/agents/agent-03-moved.md"]),
    },
    {
      name: "deletion",
      mutate: (checkout) => rmSync(join(checkout.directory, ".opencode", "agents", "agent-04.md")),
    },
    {
      name: "untracked file",
      mutate: (checkout) =>
        writeFileSync(join(checkout.directory, ".opencode", "commands", "extra.md"), "# extra\n"),
    },
    {
      name: "ignored file",
      mutate: (checkout) =>
        writeFileSync(
          join(checkout.directory, ".opencode", "agents", "ignored-definition.md"),
          "# ignored\n",
        ),
    },
  ];
  for (const arm of arms) {
    test(`${arm.name} is source-dirty with zero writes`, async () => {
      const scratch = createInstallScratch(`gh415-src004-${arm.name.replace(/\s+/gu, "-")}`);
      const checkout = createRealDefinitionsCheckout({
        label: `src004-${arm.name.replace(/\s+/gu, "-")}`,
      });
      try {
        const identity = fixtureIdentity({ commit: checkout.head() });
        arm.mutate(checkout);
        const destination = `${scratch.home}/.config/opencode`;
        const outcome = await invoke(
          createInstallRuntime({
            scratch,
            runningArtifactPath: running.path,
            identity,
            git: resolvedCheckout(checkout.directory),
            commitRead: realGit.readCommit,
            statusRead: realGit.readStatus,
            environment: { HOME: scratch.home },
          }),
        );
        expect({ arm: arm.name, disposition: definitionsOf(outcome).disposition }).toEqual({
          arm: arm.name,
          disposition: "source-dirty",
        });
        expect(snapshotTree(destination)).toEqual([]);
      } finally {
        checkout.dispose();
        scratch.dispose();
      }
    }, 30_000);
  }

  test("the clean control installs (the detector is not always dirty)", async () => {
    const scratch = createInstallScratch("gh415-src004-clean");
    const checkout = createRealDefinitionsCheckout({ label: "src004-clean" });
    try {
      const outcome = await invoke(
        createInstallRuntime({
          scratch,
          runningArtifactPath: running.path,
          identity: fixtureIdentity({ commit: checkout.head() }),
          git: resolvedCheckout(checkout.directory),
          commitRead: realGit.readCommit,
          statusRead: realGit.readStatus,
          environment: { HOME: scratch.home },
        }),
      );
      expect(definitionsOf(outcome).disposition).toBe("installed");
      expect(destinationNamesOf(`${scratch.home}/.config/opencode`, "agents")).toHaveLength(25);
    } finally {
      checkout.dispose();
      scratch.dispose();
    }
  }, 30_000);
});

describe("TC-GH415-SRC-005 a reverted source installs X; a committed source needs a rebuilt artifact", () => {
  test("the revert arm installs X with the same artifact", async () => {
    const scratch = createInstallScratch("gh415-src005-revert");
    const checkout = createRealDefinitionsCheckout({ label: "revert" });
    try {
      const identity = fixtureIdentity({ commit: checkout.head() });
      writeFileSync(join(checkout.directory, ".opencode", "agents", "agent-01.md"), "# dirty\n");
      writeFileSync(
        join(checkout.directory, ".opencode", "commands", "untracked.md"),
        "# untracked\n",
      );
      const runtime = createInstallRuntime({
        scratch,
        runningArtifactPath: running.path,
        identity,
        git: resolvedCheckout(checkout.directory),
        commitRead: realGit.readCommit,
        statusRead: realGit.readStatus,
        environment: { HOME: scratch.home },
      });
      const first = await invoke(runtime);
      expect(definitionsOf(first).disposition).toBe("source-dirty");
      // Revert the named edits so the source is clean at X, then re-run the same artifact.
      checkout.git(["checkout", "--", "."]);
      rmSync(join(checkout.directory, ".opencode", "commands", "untracked.md"), { force: true });
      const second = await invoke(runtime);
      expect(definitionsOf(second).disposition).toBe("installed");
      const group = recordGroupOf(scratch) as { readonly revision?: { readonly commit?: string } };
      expect(group.revision?.commit).toBe(identity.commit);
    } finally {
      checkout.dispose();
      scratch.dispose();
    }
  }, 30_000);

  test("the commit arm reports revision-mismatch, and a rebuilt artifact at Y installs Y", async () => {
    const scratch = createInstallScratch("gh415-src005-commit");
    const checkout = createRealDefinitionsCheckout({ label: "commit" });
    try {
      const x = checkout.head();
      writeFileSync(join(checkout.directory, ".opencode", "agents", "agent-01.md"), "# dirty\n");
      const atX = createInstallRuntime({
        scratch,
        runningArtifactPath: running.path,
        identity: fixtureIdentity({ commit: x }),
        git: resolvedCheckout(checkout.directory),
        commitRead: realGit.readCommit,
        statusRead: realGit.readStatus,
        environment: { HOME: scratch.home },
      });
      const dirty = await invoke(atX);
      expect(definitionsOf(dirty).disposition).toBe("source-dirty");
      checkout.git(["add", "-A"]);
      checkout.git(["commit", "--quiet", "-m", "definitions at Y"]);
      const y = checkout.head();
      expect(y).not.toBe(x);
      // The same artifact (identity X) now correctly reports revision-mismatch.
      const mismatch = await invoke(atX);
      expect(definitionsOf(mismatch).disposition).toBe("revision-mismatch");
      const remedy = String(definitionsOf(mismatch).remedy);
      expect(remedy).toContain(x.slice(0, 7));
      expect(remedy).toContain(y.slice(0, 7));
      // A rebuilt artifact at Y installs Y's set.
      const atY = createInstallRuntime({
        scratch,
        runningArtifactPath: running.path,
        identity: fixtureIdentity({ commit: y }),
        git: resolvedCheckout(checkout.directory),
        commitRead: realGit.readCommit,
        statusRead: realGit.readStatus,
        environment: { HOME: scratch.home },
      });
      const installed = await invoke(atY);
      expect(definitionsOf(installed).disposition).toBe("installed");
      const group = recordGroupOf(scratch) as { readonly revision?: { readonly commit?: string } };
      expect(group.revision?.commit).toBe(y);
    } finally {
      checkout.dispose();
      scratch.dispose();
    }
  }, 30_000);
});

describe("TC-GH415-SRC-006 the recorded source fallback and the two local git reads", () => {
  test("arm 1: the recorded checkout is the fallback and is accepted at X", async () => {
    const scratch = createInstallScratch("gh415-src006a");
    const source = createDefinitionsSource({ label: "recorded" });
    try {
      writeDefinitionsRecord({
        path: scratch.recordPath,
        identity: IDENTITY,
        sourceCheckout: source.checkout,
      });
      const fake = createFakeGitPort({
        checkout: source.checkout,
        commit: IDENTITY.commit,
        clean: true,
      });
      const outcome = await invoke(
        createInstallRuntime({
          scratch,
          runningArtifactPath: running.path,
          identity: IDENTITY,
          git: { kind: "unbound" },
          checkoutRead: (directory) =>
            directory === source.checkout ? resolvedCheckout(source.checkout) : { kind: "unbound" },
          commitRead: fake.git.readCommit,
          statusRead: fake.git.readStatus,
          environment: { HOME: scratch.home },
        }),
      );
      expect(definitionsOf(outcome).disposition).toBe("installed");
      // Exactly one commit read and one status read, both on the recorded checkout.
      expect(fake.reads("commit")).toHaveLength(1);
      expect(fake.reads("status")).toHaveLength(1);
      const status = fake.reads("status")[0];
      expect(status?.directory).toBe(source.checkout);
      if (status?.read === "status") {
        expect(status.paths).toEqual([
          `${source.checkout}/.opencode/agents`,
          `${source.checkout}/.opencode/commands`,
        ]);
      }
    } finally {
      source.dispose();
      scratch.dispose();
    }
  }, 30_000);

  test("arm 2: neither candidate resolves reports unavailable and writes nothing", async () => {
    const scratch = createInstallScratch("gh415-src006b");
    try {
      const fake = createFakeGitPort({});
      const outcome = await invoke(
        createInstallRuntime({
          scratch,
          runningArtifactPath: running.path,
          identity: IDENTITY,
          git: { kind: "unbound" },
          commitRead: fake.git.readCommit,
          statusRead: fake.git.readStatus,
          environment: { HOME: scratch.home },
        }),
      );
      expect(definitionsOf(outcome).disposition).toBe("unavailable");
      expect(fake.reads("commit")).toHaveLength(0);
      expect(fake.reads("status")).toHaveLength(0);
      expect(snapshotTree(`${scratch.home}/.config/opencode`)).toEqual([]);
    } finally {
      scratch.dispose();
    }
  }, 30_000);

  test("arm 3: the artifact directory wins and the recorded checkout is never read", async () => {
    const scratch = createInstallScratch("gh415-src006c");
    const artifactCheckout = createDefinitionsSource({ label: "artifact-wins" });
    const recordedCheckout = createDefinitionsSource({ label: "recorded-loses" });
    try {
      writeDefinitionsRecord({
        path: scratch.recordPath,
        identity: IDENTITY,
        sourceCheckout: recordedCheckout.checkout,
      });
      const fake = createFakeGitPort({
        checkout: artifactCheckout.checkout,
        commit: IDENTITY.commit,
        clean: true,
      });
      const outcome = await invoke(
        createInstallRuntime({
          scratch,
          runningArtifactPath: running.path,
          identity: IDENTITY,
          git: resolvedCheckout(artifactCheckout.checkout),
          commitRead: fake.git.readCommit,
          statusRead: fake.git.readStatus,
          environment: { HOME: scratch.home },
        }),
      );
      expect(definitionsOf(outcome).disposition).toBe("installed");
      expect(fake.log().filter((call) => call.directory === recordedCheckout.checkout)).toEqual([]);
      expect(fake.reads("commit")).toHaveLength(1);
      expect(fake.reads("status")).toHaveLength(1);
    } finally {
      artifactCheckout.dispose();
      recordedCheckout.dispose();
      scratch.dispose();
    }
  }, 30_000);
});

describe("TC-GH415-CON-007 a definitions condition never refuses a completed artifact install", () => {
  test("every condition is reported data at the delivered outcome and exit", async () => {
    const conditions: readonly {
      readonly condition: string;
      readonly run: () => Promise<Output>;
    }[] = [
      {
        condition: "unavailable",
        run: async () => {
          const scratch = createInstallScratch("gh415-con007-unavailable");
          return invoke(
            createInstallRuntime({
              scratch,
              runningArtifactPath: running.path,
              identity: IDENTITY,
              environment: { HOME: scratch.home },
            }),
          );
        },
      },
      {
        condition: "revision-mismatch",
        run: async () => {
          const scratch = createInstallScratch("gh415-con007-mismatch");
          const source = createDefinitionsSource({ label: "mismatch" });
          const fake = createFakeGitPort({
            checkout: source.checkout,
            commit: OTHER.commit,
            clean: true,
          });
          return invoke(
            createInstallRuntime({
              scratch,
              runningArtifactPath: running.path,
              identity: IDENTITY,
              git: resolvedCheckout(source.checkout),
              commitRead: fake.git.readCommit,
              statusRead: fake.git.readStatus,
              environment: { HOME: scratch.home },
            }),
          );
        },
      },
      {
        condition: "source-dirty",
        run: async () => {
          const scratch = createInstallScratch("gh415-con007-dirty");
          const source = createDefinitionsSource({ label: "dirty" });
          const fake = createFakeGitPort({
            checkout: source.checkout,
            commit: IDENTITY.commit,
            clean: false,
            changed: ["agents/agent-01.md"],
          });
          return invoke(
            createInstallRuntime({
              scratch,
              runningArtifactPath: running.path,
              identity: IDENTITY,
              git: resolvedCheckout(source.checkout),
              commitRead: fake.git.readCommit,
              statusRead: fake.git.readStatus,
              environment: { HOME: scratch.home },
            }),
          );
        },
      },
      {
        condition: "blocked",
        run: async () => {
          const scratch = createInstallScratch("gh415-con007-blocked");
          const source = createDefinitionsSource({ label: "blocked" });
          const fake = createFakeGitPort({
            checkout: source.checkout,
            commit: IDENTITY.commit,
            clean: true,
          });
          plantDirectoryAtProductName({
            destinationRoot: `${scratch.home}/.config/opencode`,
            subdirectory: "agents",
            name: source.agents[0] ?? "",
          });
          return invoke(
            createInstallRuntime({
              scratch,
              runningArtifactPath: running.path,
              identity: IDENTITY,
              git: resolvedCheckout(source.checkout),
              commitRead: fake.git.readCommit,
              statusRead: fake.git.readStatus,
              environment: { HOME: scratch.home },
            }),
          );
        },
      },
      {
        condition: "failed",
        run: async () => {
          const scratch = createInstallScratch("gh415-con007-failed");
          const source = createDefinitionsSource({ label: "failed" });
          const fake = createFakeGitPort({
            checkout: source.checkout,
            commit: IDENTITY.commit,
            clean: true,
          });
          const spy = createSpyFilePort({ failCopyAt: 2 });
          return invoke(
            createInstallRuntime({
              scratch,
              runningArtifactPath: running.path,
              identity: IDENTITY,
              git: resolvedCheckout(source.checkout),
              commitRead: fake.git.readCommit,
              statusRead: fake.git.readStatus,
              fs: spy.port,
              environment: { HOME: scratch.home },
            }),
          );
        },
      },
    ];
    for (const arm of conditions) {
      const outcome = await arm.run();
      // The artifact outcome is the delivered success, never a refusal.
      expect({ condition: arm.condition, error: outcome.error?.code ?? null }).toEqual({
        condition: arm.condition,
        error: null,
      });
      expect({ condition: arm.condition, outcome: dataOf(outcome).outcome }).toEqual({
        condition: arm.condition,
        outcome: "installed",
      });
      expect({ condition: arm.condition, disposition: definitionsOf(outcome).disposition }).toEqual(
        {
          condition: arm.condition,
          disposition: arm.condition,
        },
      );
      // The condition is carried as a loud advisory line, beside the outcome member.
      const advisories = (dataOf(outcome).advisories as readonly string[]) ?? [];
      expect(
        advisories.some((line) => line.includes(`definitions ${arm.condition}`)),
        arm.condition,
      ).toBe(true);
    }
  }, 30_000);
});

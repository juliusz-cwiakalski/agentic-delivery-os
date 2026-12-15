/**
 * GH-529 TC-05 — status providers section projects the per-profile effective
 * peak policies (sorted, capped at eight with omitted accounting and
 * source-truncated evidence), renders one deterministic human
 * `peak-policy <profile> <mode> windows=<n>` line per rendered policy, omits
 * the field when no profiles are declared, and fails the provider config read
 * closed as `config-invalid` with failureCode `config.value.invalid` when the
 * profile branch is malformed.
 */
import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { stringify } from "yaml";
import { createEnvironmentCredentialPort } from "../../packages/adapters/src/credentials/index";
import { nodeFileSystemFacts } from "../../packages/adapters/src/file/index";
import { nodeRepositoryIo } from "../../packages/adapters/src/repo/index";
import { createConfigProgram, type StatusComposition } from "../../packages/cli/src/edge";
import { runCli } from "../../packages/cli/src/index";
import { aggregateStatus } from "../../packages/core/src/domain/index";
import {
  STATUS_MAX_PROFILE_PEAK_POLICIES,
  type StatusProviderConfigRead,
} from "../../packages/core/src/contracts/index";
import { openStore, makeIdentity } from "../fixtures/state/harness";
import {
  anonymousInstance,
  baseFacts,
  NOW_ISO,
  NOW_MS,
  providerConfig,
  providerConfigRead,
  providers,
  sectionById,
} from "../fixtures/status/harness";
import { SYNTHETIC_BRAND } from "../golden/helpers";

const ROOT = join(process.cwd(), "tmp", "tmpdir");
const SEAT = { model: "deepseek-chat", pacingClass: "execution", capability: "text-only" };
const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri"] as const;

const OVERRIDE = {
  graceSeconds: 60,
  windows: [
    {
      timezone: "UTC",
      startSecondsOfDay: 12 * 3_600,
      endSecondsOfDay: 13 * 3_600,
      multiplier: 2,
      bufferBeforeSeconds: 300,
      bufferAfterSeconds: 300,
      days: [...WEEKDAYS],
    },
  ],
};

const profile = (providers: readonly string[], extra: Record<string, unknown> = {}) => ({
  tier: "build",
  providers: [...providers],
  seats: { pm: SEAT },
  ...extra,
});

const baseDocument = (profiles: Record<string, unknown> | undefined): Record<string, unknown> => ({
  provider: {
    defaultChain: "default",
    credentials: {},
    entries: {
      deepseek: { class: "pay-per-token" },
      other: { class: "subscription" },
    },
    chains: {
      default: { entries: ["deepseek"], allowPaidFallback: false },
    },
    ...(profiles === undefined
      ? {}
      : {
          profiles: {
            tiers: { build: {} },
            profiles,
            ...(Object.keys(profiles).length === 0
              ? {}
              : { preferenceChain: { base: Object.keys(profiles)[0], fallbacks: [] } }),
          },
        }),
  },
});

const withProfilesBranch = (branch: Record<string, unknown>): Record<string, unknown> => {
  const document = baseDocument(undefined) as { provider: Record<string, unknown> };
  document.provider.profiles = branch;
  return document;
};

type StatusProgramRun = {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
  cleanup: () => void;
};

const runStatusWithDocument = async (
  label: string,
  document: Record<string, unknown>,
): Promise<StatusProgramRun> => {
  mkdirSync(ROOT, { recursive: true });
  const root = mkdtempSync(join(ROOT, `gh529-status-${label}-`));
  const checkout = join(root, "checkout");
  const home = join(root, "home");
  mkdirSync(join(checkout, ".git"), { recursive: true });
  mkdirSync(join(checkout, ".jaiship"), { recursive: true });
  mkdirSync(home, { recursive: true });
  writeFileSync(join(checkout, ".jaiship", "config.yaml"), stringify(document));
  const store = openStore(makeIdentity(join(root, "state"))).store;
  const composition: StatusComposition = {
    store,
    credentials: createEnvironmentCredentialPort({ environment: {}, brand: SYNTHETIC_BRAND }),
    transport: {
      send: async () => {
        throw new Error("status must not call the provider transport in this fixture");
      },
    },
    repository: { cwd: checkout, io: nodeRepositoryIo() },
    localContext: {
      path: join(checkout, ".ai", "local", "pm-context.yaml"),
      fs: nodeFileSystemFacts(),
    },
    clock: { nowMs: () => NOW_MS, nowIso: () => NOW_ISO },
    github: { instance: anonymousInstance() },
  };
  const program = createConfigProgram({
    workingName: "jaiship",
    environment: { HOME: home, PATH: "/usr/bin" },
    cwd: checkout,
    homeDirectory: home,
    platform: "linux",
    fs: nodeFileSystemFacts(),
    repositoryIo: nodeRepositoryIo(),
    status: composition,
  });
  if (!program.ok) throw new Error("the config program did not compose");
  let stdout = "";
  let stderr = "";
  const exitCode = await runCli(
    ["--json", "status"],
    {
      stdout: { write: (chunk: string) => (stdout += chunk) },
      stderr: { write: (chunk: string) => (stderr += chunk) },
    },
    {
      brand: program.brand,
      clock: { now: () => NOW_MS },
      newRunId: () => `run-gh529-status-${label}`,
      secrets: program.secrets,
      program: program.program,
    },
  );
  return {
    exitCode,
    stdout,
    stderr,
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
};

const runHumanWithDocument = async (
  label: string,
  document: Record<string, unknown>,
): Promise<{ readonly exitCode: number; readonly stdout: string }> => {
  mkdirSync(ROOT, { recursive: true });
  const root = mkdtempSync(join(ROOT, `gh529-status-human-${label}-`));
  const checkout = join(root, "checkout");
  const home = join(root, "home");
  mkdirSync(join(checkout, ".git"), { recursive: true });
  mkdirSync(join(checkout, ".jaiship"), { recursive: true });
  mkdirSync(home, { recursive: true });
  writeFileSync(join(checkout, ".jaiship", "config.yaml"), stringify(document));
  const store = openStore(makeIdentity(join(root, "state"))).store;
  const composition: StatusComposition = {
    store,
    credentials: createEnvironmentCredentialPort({ environment: {}, brand: SYNTHETIC_BRAND }),
    transport: {
      send: async () => {
        throw new Error("status must not call the provider transport in this fixture");
      },
    },
    repository: { cwd: checkout, io: nodeRepositoryIo() },
    localContext: {
      path: join(checkout, ".ai", "local", "pm-context.yaml"),
      fs: nodeFileSystemFacts(),
    },
    clock: { nowMs: () => NOW_MS, nowIso: () => NOW_ISO },
    github: { instance: anonymousInstance() },
  };
  const program = createConfigProgram({
    workingName: "jaiship",
    environment: { HOME: home, PATH: "/usr/bin" },
    cwd: checkout,
    homeDirectory: home,
    platform: "linux",
    fs: nodeFileSystemFacts(),
    repositoryIo: nodeRepositoryIo(),
    status: composition,
  });
  if (!program.ok) throw new Error("the config program did not compose");
  let stdout = "";
  let stderr = "";
  const exitCode = await runCli(
    ["status"],
    {
      stdout: { write: (chunk: string) => (stdout += chunk) },
      stderr: { write: (chunk: string) => (stderr += chunk) },
    },
    {
      brand: program.brand,
      clock: { now: () => NOW_MS },
      newRunId: () => `run-gh529-human-${label}`,
      secrets: program.secrets,
      program: program.program,
    },
  );
  rmSync(root, { recursive: true, force: true });
  return { exitCode, stdout };
};

const envelopeData = (stdout: string): Record<string, unknown> => {
  const parsed = JSON.parse(stdout) as Record<string, unknown>;
  const data = parsed.data;
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    throw new Error("status envelope has no data object");
  }
  return data as Record<string, unknown>;
};

const providersSection = (stdout: string): Record<string, unknown> => {
  const data = envelopeData(stdout);
  const sections = data.sections;
  if (!Array.isArray(sections)) throw new Error("status digest has no sections");
  const found = sections.find(
    (section): section is Record<string, unknown> =>
      typeof section === "object" &&
      section !== null &&
      (section as { readonly id?: unknown }).id === "providers",
  );
  if (found === undefined) throw new Error("providers section missing");
  return found;
};

describe("GH-529 TC-05 status peakPolicies projection", () => {
  const baselineDocument = () =>
    baseDocument({
      "p-overridden": profile(["other"], { peakPolicy: { override: OVERRIDE } }),
      "p-inherited": profile(["deepseek"]),
      "p-disabled": profile(["deepseek"], { peakPolicy: { enabled: false } }),
    });

  test("machine output carries sorted disabled/inherited/overridden policies and human prints one line each", async () => {
    const machine = await runStatusWithDocument("baseline", baselineDocument());
    try {
      expect(machine.exitCode).toBe(0);
      const section = providersSection(machine.stdout);
      expect(section.peakPolicies).toEqual([
        { profile: "p-disabled", mode: "disabled", windowCount: 0 },
        { profile: "p-inherited", mode: "inherited", windowCount: 2, graceSeconds: 300 },
        { profile: "p-overridden", mode: "overridden", windowCount: 1, graceSeconds: 60 },
      ]);
    } finally {
      machine.cleanup();
    }

    const human = await runHumanWithDocument("baseline", baselineDocument());
    expect(human.exitCode).toBe(0);
    const lines = human.stdout.split("\n").filter((line) => line.startsWith("peak-policy "));
    expect(lines).toEqual([
      "peak-policy p-disabled disabled windows=0",
      "peak-policy p-inherited inherited windows=2",
      "peak-policy p-overridden overridden windows=1",
    ]);
  });

  test("more than eight profiles truncate at eight with omitted accounting and source-truncated", async () => {
    const profiles = Object.fromEntries(
      Array.from({ length: 10 }, (_, index) => [`p-${String(index)}`, profile(["deepseek"])]),
    );
    const machine = await runStatusWithDocument("cap", baseDocument(profiles));
    try {
      expect(machine.exitCode).toBe(0);
      const section = providersSection(machine.stdout);
      const policies = section.peakPolicies as readonly { readonly profile: string }[];
      expect(policies).toHaveLength(STATUS_MAX_PROFILE_PEAK_POLICIES);
      expect(policies.map((policy) => policy.profile)).toEqual(
        Array.from({ length: 8 }, (_, index) => `p-${String(index)}`),
      );
      expect(section.counts).toMatchObject({ omitted: 2 });
      expect((section.evidence as { readonly reasons?: readonly string[] }).reasons).toContain(
        "source-truncated",
      );
    } finally {
      machine.cleanup();
    }
  });

  test("an absent or empty profile branch omits peakPolicies and leaves human output free of peak-policy lines", async () => {
    const absent = await runStatusWithDocument("absent", baseDocument(undefined));
    try {
      expect(absent.exitCode).toBe(0);
      const section = providersSection(absent.stdout);
      expect(section.state).toBe("observed");
      expect(section).not.toHaveProperty("peakPolicies");
    } finally {
      absent.cleanup();
    }
    const empty = await runStatusWithDocument("empty", baseDocument({}));
    try {
      expect(empty.exitCode).toBe(0);
      const section = providersSection(empty.stdout);
      expect(section.state).toBe("observed");
      expect(section).not.toHaveProperty("peakPolicies");
    } finally {
      empty.cleanup();
    }
    const human = await runHumanWithDocument("absent", baseDocument(undefined));
    expect(human.exitCode).toBe(0);
    expect(human.stdout.split("\n").some((line) => line.startsWith("peak-policy "))).toBe(false);
  });

  test("a malformed profile branch fails the config read closed as config-invalid with config.value.invalid", async () => {
    const malformed = baseDocument({
      bad: profile(["deepseek"], { peakPolicy: { enabled: "yes" } }),
    });
    const machine = await runStatusWithDocument("invalid", malformed);
    try {
      expect(machine.exitCode).toBe(0);
      const section = providersSection(machine.stdout);
      expect(section.state).toBe("unknown");
      expect((section.evidence as { readonly reasons?: readonly string[] }).reasons).toContain(
        "config-invalid",
      );
      const sources = (
        section.evidence as { readonly sources?: readonly Record<string, unknown>[] }
      ).sources;
      expect(sources?.[0]).toMatchObject({
        source: "provider-config",
        failureCode: "config.value.invalid",
      });
      const text = JSON.stringify(section);
      expect(text).not.toContain("provider.chain.invalid");
      expect(text).not.toContain("provider.profile.invalid");
    } finally {
      machine.cleanup();
    }
  });

  test("a semantically invalid profile branch (undeclared provider or tier) fails closed as config-invalid with config.value.invalid", async () => {
    const cases = [
      ["undeclared-provider", baseDocument({ p: profile(["ghost"]) })],
      ["undeclared-tier", baseDocument({ p: profile(["deepseek"], { tier: "ghost-tier" }) })],
    ] as const;
    for (const [label, document] of cases) {
      const machine = await runStatusWithDocument(`invalid-${label}`, document);
      try {
        expect(machine.exitCode).toBe(0);
        const section = providersSection(machine.stdout);
        expect(section.state).toBe("unknown");
        expect((section.evidence as { readonly reasons?: readonly string[] }).reasons).toContain(
          "config-invalid",
        );
        const sources = (
          section.evidence as { readonly sources?: readonly Record<string, unknown>[] }
        ).sources;
        expect(sources?.[0]).toMatchObject({
          source: "provider-config",
          failureCode: "config.value.invalid",
        });
        const text = JSON.stringify(section);
        expect(text).not.toContain("provider.chain.invalid");
        expect(text).not.toContain("provider.profile.invalid");
        expect(text).not.toContain("ghost");
      } finally {
        machine.cleanup();
      }
    }
  });

  test("an empty profiles map with an invalid preferenceChain or watch credentialRef fails closed as config-invalid with config.value.invalid", async () => {
    const cases = [
      [
        "empty-invalid-chain",
        withProfilesBranch({
          tiers: { build: {} },
          profiles: {},
          preferenceChain: { base: "ghost", fallbacks: [] },
        }),
      ],
      [
        "empty-invalid-watch",
        withProfilesBranch({
          tiers: { build: {} },
          profiles: {},
          watch: {
            deepseek: {
              mapping: "deepseek-balance",
              endpoint: "https://api.example/balance",
              credentialRef: "missing-cred",
            },
          },
        }),
      ],
    ] as const;
    for (const [label, document] of cases) {
      const machine = await runStatusWithDocument(label, document);
      try {
        expect(machine.exitCode).toBe(0);
        const section = providersSection(machine.stdout);
        expect(section.state).toBe("unknown");
        expect((section.evidence as { readonly reasons?: readonly string[] }).reasons).toContain(
          "config-invalid",
        );
        const sources = (
          section.evidence as { readonly sources?: readonly Record<string, unknown>[] }
        ).sources;
        expect(sources?.[0]).toMatchObject({
          source: "provider-config",
          failureCode: "config.value.invalid",
        });
        const text = JSON.stringify(section);
        expect(text).not.toContain("provider.chain.invalid");
        expect(text).not.toContain("provider.profile.invalid");
      } finally {
        machine.cleanup();
      }
    }
  });

  test("a grammar-valid unknown effective zone projects its declared mode with status exit 0 and no status zone preflight", async () => {
    const unknownZoneOverride = {
      ...OVERRIDE,
      windows: OVERRIDE.windows.map((window) => ({ ...window, timezone: "Mars/Olympus" })),
    };
    const document = baseDocument({
      "p-overridden": profile(["deepseek"], {
        peakPolicy: { override: unknownZoneOverride },
      }),
    });
    const machine = await runStatusWithDocument("unknown-zone", document);
    try {
      expect(machine.exitCode).toBe(0);
      const section = providersSection(machine.stdout);
      expect(section.peakPolicies).toEqual([
        { profile: "p-overridden", mode: "overridden", windowCount: 1, graceSeconds: 60 },
      ]);
      const text = JSON.stringify(section);
      expect(text).not.toContain("provider.peak.zone-unknown");
      expect(text).not.toContain("config-invalid");
    } finally {
      machine.cleanup();
    }
  });

  test("the domain projection caps and counts peakPolicies beside entries and parks without mutating inputs", () => {
    const configRead: StatusProviderConfigRead = {
      ...providerConfigRead(providerConfig()),
      peakPolicies: Array.from({ length: 9 }, (_, index) => ({
        profile: `z-${String(9 - index)}`,
        mode: "inherited" as const,
        windowCount: 2,
        graceSeconds: 300,
      })),
    };
    const facts = baseFacts({
      providers: providers({ config: configRead, parks: { ok: true, parks: [] } }),
    });
    const section = sectionById(aggregateStatus(facts).sections, "providers");
    expect(section.peakPolicies).toHaveLength(STATUS_MAX_PROFILE_PEAK_POLICIES);
    expect(section.peakPolicies?.map((policy) => policy.profile)).toEqual([
      "z-1",
      "z-2",
      "z-3",
      "z-4",
      "z-5",
      "z-6",
      "z-7",
      "z-8",
    ]);
    expect(section.counts.omitted).toBe(1);
    expect(section.truncated).toBe(true);
    expect(section.evidence.reasons).toContain("source-truncated");
  });
});

/**
 * TC-PROV-036/041..044/046 — provider command envelopes, exits, human/machine
 * output, invalid flags, and exact-code classification through `runCli`.
 */
import { describe, expect, test } from "bun:test";
import type {
  CredentialPort,
  ProviderClock,
  QuotaTransport,
  StateStorePort,
} from "@delivery-os/core/contracts";
import {
  createProviderObservationRecord,
  persistProviderObservation,
  providerObservationRecordKey,
  type QuotaProjectionSample,
} from "@delivery-os/core/provider";
import { assertEnvelopeContract } from "@delivery-os/testkit";
import { createConfigProgram } from "../../packages/cli/src/edge";
import { helpEntryFor, renderHelp } from "../../packages/cli/src/help";
import { type CliDependencies, runCli } from "../../packages/cli/src/index";
import { resolveBrandIdentity } from "../../packages/core/src/branding";
import { makeIdentity, makeTempRoot, openStore, removeRoot } from "../fixtures/state/harness";

const NOW = Date.UTC(2026, 0, 1, 0, 0, 0);

const CONFIG = `provider:
  defaultChain: default
  credentials:
    zai:
      sourceKey:
        style: literal
        name: ZAI_API_KEY
  entries:
    p0:
      class: subscription
      quota:
        endpoint: https://p0.test/quota
        credentialRef: zai
  chains:
    default:
      entries:
        - p0
      allowPaidFallback: false
`;

type Sink = { write: (chunk: string) => void; readonly value: string };
const sink = (): Sink => {
  let text = "";
  return {
    write: (chunk) => {
      text += chunk;
    },
    get value() {
      return text;
    },
  };
};

const credentialPort: CredentialPort = {
  resolve: () => ({ ok: true, material: { value: "CANARY-SECRET" } }),
};
const clock: ProviderClock = { nowMs: () => NOW };

const transport = (status: number, body: unknown): QuotaTransport => ({
  send: async () => ({ status, bodyText: JSON.stringify(body) }),
});
const clear = transport(200, { code: 200, success: true, data: { limits: [] } });
const exhausted = transport(200, {
  code: 200,
  success: true,
  data: { limits: [{ type: "TOKENS_LIMIT", percentage: 100, nextResetTime: NOW + 3600 * 1000 }] },
});
const outage: QuotaTransport = {
  send: async () => {
    throw new Error("network down");
  },
};

type RunOptions = {
  readonly config?: string;
  readonly credentialPort?: CredentialPort;
  readonly clock?: ProviderClock;
  readonly projectionSamples?: Readonly<Record<string, readonly QuotaProjectionSample[]>>;
};

const run = async (
  args: readonly string[],
  quota: QuotaTransport,
  reuse?: { readonly store: StateStorePort; readonly root: string },
  options?: RunOptions,
): Promise<{
  exitCode: number;
  stdout: string;
  stderr: string;
  store: StateStorePort;
  root: string;
}> => {
  const root = reuse?.root ?? makeTempRoot("provider-cli");
  const store = reuse?.store ?? openStore(makeIdentity(root)).store;
  let counter = 0;
  const program = createConfigProgram({
    workingName: "synthetic",
    environment: {},
    cwd: "/repo",
    homeDirectory: "/home/synthetic",
    platform: "linux",
    fs: {
      exists: (path) => path === "/repo/.synthetic/config.yaml",
      readText: (path) => {
        if (path !== "/repo/.synthetic/config.yaml") throw new Error("missing file");
        return options?.config ?? CONFIG;
      },
    },
    repositoryIo: {
      exists: (path) => path === "/repo/.git",
      isFile: () => false,
      readText: () => "",
    },
    provider: {
      clock: options?.clock ?? clock,
      credentialPort: options?.credentialPort ?? credentialPort,
      transport: quota,
      sleep: { sleep: async () => undefined },
      stateStore: store,
      newFenceToken: () => `fence-${counter++}`,
      ...(options?.projectionSamples === undefined
        ? {}
        : { projectionSamples: options.projectionSamples }),
    },
  });
  if (!program.ok) throw new Error("program composition failed");
  const stdout = sink();
  const stderr = sink();
  const deps: CliDependencies = {
    brand: program.brand,
    clock: { now: () => NOW },
    newRunId: () => "run-provider-cli",
    secrets: program.secrets,
    program: program.program,
  };
  const exitCode = await runCli(["provider", ...args], { stdout, stderr }, deps);
  return { exitCode, stdout: stdout.value, stderr: stderr.value, store, root };
};

describe("TC-PROV-041 resolve machine and human output", () => {
  test("a clear chain returns one success envelope and exit 0", async () => {
    const result = await run(["resolve", "--json"], clear);
    try {
      expect(result.exitCode).toBe(0);
      const envelope = JSON.parse(result.stdout) as Record<string, unknown>;
      expect(assertEnvelopeContract(envelope)).toEqual([]);
      expect(envelope.data).toMatchObject({
        decision: { kind: "selected", providerName: "p0", costClass: "subscription" },
        chain: "default",
      });
      expect(result.stdout).not.toContain("CANARY-SECRET");
    } finally {
      removeRoot(result.root);
    }
  });

  test("a parked chain carries the park and announcement", async () => {
    const result = await run(["resolve", "--json"], exhausted);
    try {
      expect(result.exitCode).toBe(0);
      const envelope = JSON.parse(result.stdout) as {
        data: { decision: { kind: string; park?: { cause: string } }; announcements: unknown[] };
      };
      expect(envelope.data.decision.kind).toBe("parked");
      expect(envelope.data.decision.park?.cause).toBe("chain-exhausted");
      expect(envelope.data.announcements.length).toBeGreaterThan(0);
    } finally {
      removeRoot(result.root);
    }
  });

  test("human mode prints the selected provider or park summary", async () => {
    const selected = await run(["resolve"], clear);
    try {
      expect(selected.exitCode).toBe(0);
      expect(selected.stdout).toContain("selected p0");
    } finally {
      removeRoot(selected.root);
    }
    const parked = await run(["resolve"], exhausted);
    try {
      expect(parked.exitCode).toBe(0);
      expect(parked.stdout).toContain("parked chain:default");
    } finally {
      removeRoot(parked.root);
    }
  });

  test("warnings go to stderr, not into the JSON envelope", async () => {
    const result = await run(["resolve", "--json"], outage);
    try {
      expect(result.exitCode).toBe(0);
      const envelope = JSON.parse(result.stdout) as { data: { announcements: unknown[] } };
      expect(envelope.data.announcements.length).toBeGreaterThan(0);
      expect(result.stderr).toContain("provider p0 is parked");
    } finally {
      removeRoot(result.root);
    }
  });
});

describe("TC-PROV-036/042 quota surface", () => {
  test("successful quota returns per-provider state and announcements", async () => {
    const result = await run(["quota", "--json"], clear);
    try {
      expect(result.exitCode).toBe(0);
      const envelope = JSON.parse(result.stdout) as {
        data: { providers: Array<{ providerName: string; status: string }> };
      };
      expect(envelope.data.providers[0]).toMatchObject({ providerName: "p0", status: "clear" });
    } finally {
      removeRoot(result.root);
    }
  });

  test("a failing quota is classified provider.outage with exit 2", async () => {
    const result = await run(["quota", "--json"], outage);
    try {
      expect(result.exitCode).toBe(2);
      const envelope = JSON.parse(result.stdout) as {
        error: { code: string; summary: string };
      };
      expect(envelope.error.code).toBe("provider.outage");
      expect(envelope.error.summary).toContain("provider.quota.unreachable");
      expect(result.stderr).toContain("provider.outage");
      expect(result.stderr).not.toContain("CANARY-SECRET");
    } finally {
      removeRoot(result.root);
    }
  });

  test("quota persists zero state", async () => {
    const result = await run(["quota", "--json"], exhausted);
    try {
      expect(result.exitCode).toBe(0);
      const integrity = result.store.checkIntegrity();
      expect(integrity.ok && integrity.value.evidence.verifiedEmpty).toBe(true);
    } finally {
      removeRoot(result.root);
    }
  });
});

describe("TC-PROV-043 parks list", () => {
  test("parks list is read-only across repeated reads on one populated store", async () => {
    const resolved = await run(["resolve", "--json"], exhausted);
    try {
      expect(resolved.exitCode).toBe(0);
      const before = resolved.store.checkIntegrity();
      if (!before.ok) throw new Error("integrity failed");
      const projectionBefore = resolved.store.read({
        requiredKeys: ["document:provider-parks.json"],
      });

      const first = await run(["parks", "list", "--json"], clear, resolved);
      const second = await run(["parks", "list", "--json"], clear, resolved);
      expect(first.exitCode).toBe(0);
      expect(second.exitCode).toBe(0);
      expect(first.stdout).toBe(second.stdout);
      const envelope = JSON.parse(first.stdout) as { data: { parks: Array<{ state: string }> } };
      expect(Array.isArray(envelope.data.parks)).toBe(true);
      expect(envelope.data.parks.length).toBeGreaterThan(0);
      expect(envelope.data.parks.every((park) => park.state === "active")).toBe(true);

      const after = resolved.store.checkIntegrity();
      if (!after.ok) throw new Error("integrity failed");
      expect(after.value.evidence.recordCount).toBe(before.value.evidence.recordCount);
      const projectionAfter = resolved.store.read({
        requiredKeys: ["document:provider-parks.json"],
      });
      expect(projectionAfter).toEqual(projectionBefore);
    } finally {
      removeRoot(resolved.root);
    }
  });
});

describe("TC-PROV-044/046 invalid flags and exact-code classification", () => {
  test("invalid grammar and flags produce one valid failure envelope", async () => {
    for (const args of [
      ["nope", "--json"],
      ["resolve", "--provider", "p0", "--json"],
      ["resolve", "--chain", "--json"],
      ["parks", "list", "--all=false", "--json"],
    ] as const) {
      const result = await run(args, clear);
      try {
        expect(result.exitCode, args.join(" ")).toBe(1);
        const envelope = JSON.parse(result.stdout) as { error?: { code: string } };
        expect(envelope.error?.code, args.join(" ")).toBeTruthy();
        expect(result.stderr.length).toBeGreaterThan(0);
      } finally {
        removeRoot(result.root);
      }
    }
  });
});

/* ------------------------- GH-420 TC-11 provider explain ---------------- */

const EXPLAIN_NOW = Date.UTC(2026, 0, 1, 6, 30, 0);
const RESET_EXHAUST = EXPLAIN_NOW + 1_800_000;
const RESET_EXPIRE = EXPLAIN_NOW + 7_200_000;
const RESET_CLEAR = EXPLAIN_NOW + 3_600_000;

const DISABLED_OVERRIDE = `        peakPolicy:
          enabled: false
          override:
            graceSeconds: 300
            windows:
              - { timezone: UTC, startSecondsOfDay: 21600, endSecondsOfDay: 36000, multiplier: 3, bufferBeforeSeconds: 300, bufferAfterSeconds: 600, days: [mon, tue, wed, thu, fri] }
`;

const DISABLED_NO_OVERRIDE = `        peakPolicy:
          enabled: false
`;

const explainConfig = (primaryPolicy: string): string => `provider:
  defaultChain: ch
  credentials:
    zai:
      sourceKey:
        style: literal
        name: ZAI_API_KEY
  entries:
    p0:
      class: subscription
    p1:
      class: pay-per-token
  chains:
    ch:
      entries:
        - p0
        - p1
      allowPaidFallback: true
  profiles:
    tiers:
      t:
        description: explain tier
    profiles:
      primary:
        tier: t
        providers: [p0]
        seats:
          seat:
            model: p0-model
            pacingClass: judgment
            capability: text-only
${primaryPolicy}      fallback:
        tier: t
        providers: [p1]
        seats:
          seat:
            model: p1-model
            pacingClass: judgment
            capability: text-only
    preferenceChain:
      base: primary
      fallbacks: [fallback]
    watch:
      p0:
        mapping: coding-plan-windows
        endpoint: https://p0.test/quota
        credentialRef: zai
        thresholdPercent: 100
        maxAgeSeconds: 900
        headroomPercent: 80
        expirePercent: 50
        burnWindowSeconds: 3600
      p1:
        mapping: coding-plan-windows
        endpoint: https://p1.test/quota
        credentialRef: zai
        thresholdPercent: 100
        maxAgeSeconds: 900
`;

const seedObservation = (
  store: StateStorePort,
  record: Parameters<typeof createProviderObservationRecord>[0],
  fenceToken: string,
): void => {
  const persisted = persistProviderObservation({
    store,
    fenceToken,
    record: createProviderObservationRecord(record),
  });
  if (!persisted.ok) throw new Error(`seed failed: ${persisted.error.code}`);
};

const p0Samples: readonly QuotaProjectionSample[] = [
  {
    observedAtMs: EXPLAIN_NOW - 1_800_000,
    limits: [
      { type: "TOKENS_LIMIT", percentage: 50, resetEpochMs: RESET_EXHAUST },
      { type: "TOKENS_LIMIT", percentage: 9, resetEpochMs: RESET_EXPIRE },
    ],
  },
];

const seedExplainStore = (store: StateStorePort): void => {
  seedObservation(
    store,
    {
      providerName: "p0",
      observedAtMs: EXPLAIN_NOW,
      source: "watch:p0",
      condition: "clear",
      limits: [
        { type: "TOKENS_LIMIT", percentage: 60, resetEpochMs: RESET_EXHAUST },
        { type: "TOKENS_LIMIT", percentage: 10, resetEpochMs: RESET_EXPIRE },
      ],
    },
    "seed-p0",
  );
  seedObservation(
    store,
    {
      providerName: "p1",
      observedAtMs: EXPLAIN_NOW - 1_250_000,
      source: "watch:p1",
      condition: "clear",
      limits: [{ type: "TOKENS_LIMIT", percentage: 55, resetEpochMs: RESET_CLEAR }],
    },
    "seed-p1",
  );
};

type ExplainLimit = {
  readonly type: string;
  readonly percentage: number;
  readonly resetEpochMs?: number;
  readonly burnRate?: number;
  readonly projectedAtReset?: number;
  readonly verdict?: string;
  readonly reason?: string;
};

type ExplainProvider = {
  readonly providerName: string;
  readonly observation?: {
    readonly source: string;
    readonly observedAtMs: number;
    readonly observedAt: string;
    readonly ageSeconds: number;
    readonly maxAgeSeconds: number;
    readonly freshness: string;
    readonly condition: string;
  };
  readonly limits: readonly ExplainLimit[];
  readonly maxAgeSeconds: number;
  readonly headroomPercent: number;
  readonly expirePercent: number;
  readonly burnWindowSeconds: number;
};

type ExplainProfile = {
  readonly profile: string;
  readonly eligibility: { readonly verdict: string };
  readonly providers: readonly ExplainProvider[];
};

type ExplainData = {
  readonly profiles: readonly ExplainProfile[];
  readonly nomination: {
    readonly outcome: string;
    readonly profile?: string;
    readonly eligibility: readonly { readonly profile: string; readonly verdict: string }[];
  };
};

const explainRun = async (
  args: readonly string[],
  options?: {
    readonly config?: string;
    readonly projectionSamples?: Readonly<Record<string, readonly QuotaProjectionSample[]>>;
    readonly seed?: (store: StateStorePort) => void;
  },
): Promise<{
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly data?: ExplainData;
  readonly error?: { readonly code?: string; readonly summary?: string };
  readonly stateChanged: boolean;
  readonly credentialCalls: number;
  readonly transportCalls: number;
}> => {
  const root = makeTempRoot("provider-cli-explain");
  const store = openStore(makeIdentity(root)).store;
  (options?.seed ?? seedExplainStore)(store);
  const integrityBefore = store.checkIntegrity();
  const docBefore = store.read({ requiredKeys: [providerObservationRecordKey("p0")] });
  let credentialCalls = 0;
  let transportCalls = 0;
  const countingCredential: CredentialPort = {
    resolve: () => {
      credentialCalls += 1;
      return { ok: true, material: { value: "CANARY-SECRET" } };
    },
  };
  const countingTransport: QuotaTransport = {
    send: async () => {
      transportCalls += 1;
      throw new Error("provider explain must not fetch");
    },
  };
  try {
    const result = await run(
      ["explain", ...args],
      countingTransport,
      { store, root },
      {
        config: explainConfig(options?.config ?? DISABLED_OVERRIDE),
        credentialPort: countingCredential,
        clock: { nowMs: () => EXPLAIN_NOW },
        projectionSamples: options?.projectionSamples ?? { p0: p0Samples },
      },
    );
    const parsed = (result.stdout.trim().startsWith("{") ? JSON.parse(result.stdout) : {}) as {
      readonly data?: ExplainData;
      readonly error?: { readonly code?: string; readonly summary?: string };
    };
    const integrityAfter = store.checkIntegrity();
    const docAfter = store.read({ requiredKeys: [providerObservationRecordKey("p0")] });
    const countBefore = integrityBefore.ok ? integrityBefore.value.evidence.recordCount : -1;
    const countAfter = integrityAfter.ok ? integrityAfter.value.evidence.recordCount : -2;
    return {
      exitCode: result.exitCode,
      stdout: result.stdout,
      stderr: result.stderr,
      ...(parsed.data === undefined ? {} : { data: parsed.data }),
      ...(parsed.error === undefined ? {} : { error: parsed.error }),
      stateChanged:
        countBefore !== countAfter || JSON.stringify(docBefore) !== JSON.stringify(docAfter),
      credentialCalls,
      transportCalls,
    };
  } finally {
    removeRoot(root);
  }
};

describe("GH-420 TC-11 provider explain is read-only and projects the effective schedule", () => {
  test("JSON lists observation, freshness, limits, projection, verdict and nomination with zero writes/fetch/credential reads", async () => {
    const result = await explainRun(["--json"]);
    expect(result.exitCode).toBe(0);
    expect(result.data).toBeDefined();
    const primary = result.data?.profiles.find((profile) => profile.profile === "primary");
    expect(primary?.eligibility.verdict).toBe("eligible");
    const p0 = primary?.providers.find((provider) => provider.providerName === "p0");
    expect(p0?.observation).toMatchObject({
      source: "watch:p0",
      observedAt: new Date(EXPLAIN_NOW).toISOString(),
      ageSeconds: 0,
      maxAgeSeconds: 900,
      freshness: "fresh",
      condition: "clear",
    });
    expect(p0?.headroomPercent).toBe(80);
    expect(p0?.expirePercent).toBe(50);
    expect(p0?.burnWindowSeconds).toBe(3600);
    const [exhaust, expire] = p0?.limits ?? [];
    expect(exhaust).toMatchObject({
      type: "TOKENS_LIMIT",
      percentage: 60,
      resetEpochMs: RESET_EXHAUST,
      verdict: "will-exhaust",
    });
    expect(exhaust?.burnRate).toBeCloseTo(10 / 1800, 10);
    expect(exhaust?.projectedAtReset).toBeCloseTo(90, 10);
    expect(exhaust?.reason).toContain("headroomPercent 80");
    expect(expire).toMatchObject({
      type: "TOKENS_LIMIT",
      percentage: 10,
      resetEpochMs: RESET_EXPIRE,
      verdict: "will-expire",
    });
    expect(expire?.projectedAtReset).toBeCloseTo(22, 10);
    expect(expire?.reason).toContain("headroom relaxed to exhaustion threshold 100");

    const fallback = result.data?.profiles.find((profile) => profile.profile === "fallback");
    const p1 = fallback?.providers.find((provider) => provider.providerName === "p1");
    expect(p1?.observation).toMatchObject({
      source: "watch:p1",
      ageSeconds: 1250,
      maxAgeSeconds: 900,
      freshness: "stale",
    });
    expect(p1?.limits[0]).toMatchObject({
      type: "TOKENS_LIMIT",
      percentage: 55,
      resetEpochMs: RESET_CLEAR,
      burnRate: 0,
      projectedAtReset: 55,
      verdict: "clear",
    });
    expect(result.data?.nomination).toMatchObject({
      outcome: "selected",
      profile: "primary",
    });
    expect(result.data?.nomination.eligibility.map((entry) => entry.profile)).toEqual([
      "primary",
      "fallback",
    ]);
    expect(result.data?.nomination.eligibility[1]?.verdict).toBe("shadowed");
    expect(result.stateChanged).toBe(false);
    expect(result.credentialCalls).toBe(0);
    expect(result.transportCalls).toBe(0);
    expect(result.stdout).not.toContain("CANARY-SECRET");
  });

  test("recorded observation history yields non-zero burnRate and will-exhaust with zero injected samples", async () => {
    const result = await explainRun(["--json"], {
      projectionSamples: {},
      seed: (store) => {
        seedExplainStore(store);
        seedObservation(
          store,
          {
            providerName: "p0",
            observedAtMs: EXPLAIN_NOW - 1_800_000,
            source: "watch:p0 earlier",
            condition: "clear",
            limits: [
              { type: "TOKENS_LIMIT", percentage: 50, resetEpochMs: RESET_EXHAUST },
              { type: "TOKENS_LIMIT", percentage: 9, resetEpochMs: RESET_EXPIRE },
            ],
          },
          "seed-p0-earlier",
        );
      },
    });
    expect(result.exitCode).toBe(0);
    expect(result.data).toBeDefined();
    const primary = result.data?.profiles.find((profile) => profile.profile === "primary");
    const p0 = primary?.providers.find((provider) => provider.providerName === "p0");
    const [exhaust] = p0?.limits ?? [];
    expect(exhaust).toMatchObject({
      type: "TOKENS_LIMIT",
      percentage: 60,
      resetEpochMs: RESET_EXHAUST,
      verdict: "will-exhaust",
    });
    expect(exhaust?.burnRate).toBeGreaterThan(0);
    expect(exhaust?.burnRate).toBeCloseTo(10 / 1800, 10);
    expect(exhaust?.projectedAtReset).toBeCloseTo(90, 10);
    expect(exhaust?.reason).toContain("headroomPercent 80");
    expect(result.stateChanged).toBe(false);
    expect(result.credentialCalls).toBe(0);
    expect(result.transportCalls).toBe(0);
  });

  test("a disabled policy's retained override schedule changes the projected figure and verdict", async () => {
    const withOverride = await explainRun(["--json"]);
    const withoutOverride = await explainRun(["--json"], {
      config: DISABLED_NO_OVERRIDE,
    });
    const firstLimit = (result: typeof withOverride) =>
      result.data?.profiles
        .find((profile) => profile.profile === "primary")
        ?.providers.find((provider) => provider.providerName === "p0")?.limits[0];
    expect(firstLimit(withOverride)).toMatchObject({ verdict: "will-exhaust" });
    expect(firstLimit(withOverride)?.projectedAtReset).toBeCloseTo(90, 10);
    expect(firstLimit(withoutOverride)).toMatchObject({ verdict: "clear" });
    expect(firstLimit(withoutOverride)?.projectedAtReset).toBeCloseTo(70, 10);
  });

  test("human mode renders observation, limits, projection and nomination", async () => {
    const result = await explainRun([]);
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("profile primary (tier t) eligibility=eligible");
    expect(result.stdout).toContain("provider p0: observation source=watch:p0");
    expect(result.stdout).toContain(
      `observedAt=${new Date(EXPLAIN_NOW).toISOString()} ageSeconds=0 maxAgeSeconds=900 freshness=fresh condition=clear`,
    );
    expect(result.stdout).toContain(
      `TOKENS_LIMIT 60% reset=${new Date(RESET_EXHAUST).toISOString()}`,
    );
    expect(result.stdout).toContain("burnRate=");
    expect(result.stdout).toContain("projectedAtReset=");
    expect(result.stdout).toContain("verdict=will-exhaust");
    expect(result.stdout).toContain("reason=");
    expect(result.stdout).toContain("provider p1: observation source=watch:p1");
    expect(result.stdout).toContain("freshness=stale");
    expect(result.stdout).toContain("nomination=selected primary");
    expect(result.stdout).not.toContain("CANARY-SECRET");
  });

  test("filters narrow to one profile or provider and unknown filters refuse classified invalid input", async () => {
    const byProfile = await explainRun(["--profile", "fallback", "--json"]);
    expect(byProfile.exitCode).toBe(0);
    expect(byProfile.data?.profiles.map((profile) => profile.profile)).toEqual(["fallback"]);
    expect(byProfile.data?.profiles[0]?.providers.map((provider) => provider.providerName)).toEqual(
      ["p1"],
    );

    const byProvider = await explainRun(["--provider", "p1", "--json"]);
    expect(byProvider.exitCode).toBe(0);
    expect(byProvider.data?.profiles.map((profile) => profile.profile)).toEqual(["fallback"]);
    expect(
      byProvider.data?.profiles[0]?.providers.map((provider) => provider.providerName),
    ).toEqual(["p1"]);

    for (const args of [
      ["--profile", "unknown", "--json"],
      ["--provider", "unknown", "--json"],
      ["--chain", "ch", "--json"],
      ["extra", "--json"],
    ] as const) {
      const result = await explainRun(args);
      expect(result.exitCode, args.join(" ")).toBe(1);
      expect(result.error?.code, args.join(" ")).toBe("input.value.rejected");
      expect(result.stderr.length).toBeGreaterThan(0);
    }
  });

  test("provider help lists the eighth subcommand explain with usage", () => {
    const family = helpEntryFor(["provider"]);
    expect(family).toBeDefined();
    const brand = resolveBrandIdentity({ workingName: "synthetic" });
    if (!brand.ok || family === undefined) throw new Error("help entry unavailable");
    const rendered = renderHelp(family, brand.value);
    expect(rendered).toContain("provider explain [--profile <name>] [--provider <name>]");
  });
});

import { type ConfigCatalog, LANE_DEFAULTS, PRODUCTION_CATALOG } from "./catalog.js";

/** The shipped overridable provider defaults (GH-182 DEC-3, DEC-13). */
export const PRODUCTION_DEFAULTS = {
  provider: {
    credentials: {
      zai: {
        sourceKey: { style: "literal", name: "ZAI_API_KEY" },
      },
    },
    // GH-529 DEC-01: the shipped central peak defaults. DeepSeek is the
    // ticket's named provider; other providers are declarable/overridable
    // through the config layers, and the legacy entry peak stays for
    // provider-engine chain resolution.
    peakDefaults: {
      deepseek: {
        graceSeconds: 300,
        windows: [
          {
            timezone: "UTC",
            startSecondsOfDay: 3600,
            endSecondsOfDay: 14400,
            multiplier: 2,
            bufferBeforeSeconds: 1800,
            bufferAfterSeconds: 300,
            days: ["mon", "tue", "wed", "thu", "fri"],
          },
          {
            timezone: "UTC",
            startSecondsOfDay: 21600,
            endSecondsOfDay: 36000,
            multiplier: 2,
            bufferBeforeSeconds: 300,
            bufferAfterSeconds: 600,
            days: ["mon", "tue", "wed", "thu", "fri"],
          },
        ],
      },
    },
    entries: {
      "zai-coding-plan": {
        class: "subscription",
        enabled: true,
        peak: {
          timezone: "UTC",
          startSecondsOfDay: 21600,
          endSecondsOfDay: 36000,
          bufferSeconds: 7200,
        },
        quota: {
          enabled: true,
          endpoint: "https://api.z.ai/api/monitor/usage/quota/limit",
          credentialRef: "zai",
          timeoutMs: 15000,
          thresholdPercent: 100,
          maxSleepLoops: 24,
          outageParkTtlSeconds: 300,
          credentialParkTtlSeconds: 900,
          capParkTtlSeconds: 300,
        },
      },
    },
    chains: {},
    // GH-234 DEC-9: the profile-model branch ships empty. No tier, profile,
    // preference chain, rung, goal priority, or threshold is invented.
    profiles: {},
  },
  commit: {
    phaseCommit: true,
  },
  github: {
    credential: {
      // The tracker credential reference default (DM-5): exactly the
      // hard-coded value it replaces — the literal GITHUB_TOKEN variable.
      sourceKey: { style: "literal", name: "GITHUB_TOKEN" },
    },
  },
  // GH-336 DEC-01: the Jira tracker credential default and empty per-prefix
  // workflow map; an absent prefix falls back to the delivered seed.
  jira: {
    credential: {
      sourceKey: { style: "literal", name: "JIRA_TOKEN" },
    },
    workflows: {},
  },
  merge: {
    "gate-freshness": 1800,
    "held-landing-budget": 1800,
  },
  landing: {
    "engine-owned": false,
  },
  verify: {
    "preflight-max-concurrent-commands": 2,
    "max-concurrent-gate-batteries": 2,
  },
  harness: {
    kind: "opencode",
    mode: "per-invocation-private-server",
    execution: {
      kind: "host",
    },
    stores: {
      opencode: {
        // GH-335: the harness's own data directory, not its state directory.
        // A leading `~/` is expanded at the runtime-aware edge; the harness's
        // `OPENCODE_DB` override is honoured there through the injected
        // environment record (core reads no ambient environment).
        databasePath: "~/.local/share/opencode/opencode.db",
      },
      "claude-code": {
        sessionDirectory: ".local/state/claude-code",
      },
    },
    environment: [
      { name: "PATH" },
      { name: "HOME" },
      { name: "TMPDIR", optional: true },
      { name: "DELIVERY_WORK_PATH" },
      { name: "GITHUB_TOKEN", credentialRef: "github-read" },
    ],
  },
  lane: {
    "liveness-interval": 30000,
    "restart-budget": 3,
    // GH-412 DM-2/DM-3/DM-10: the shipped cap reproduces today;
    // min-paid-balance-per-lane defaults to 0; paid-balance is absent by
    // default; ci-wait is 30 minutes, above the owner's measured ~28-minute
    // gate battery for this repository.
    "max-concurrent-lanes": LANE_DEFAULTS.maxConcurrentLanes,
    "min-paid-balance-per-lane": LANE_DEFAULTS.minPaidBalancePerLane,
    "ci-wait": LANE_DEFAULTS.ciWaitMs,
    // GH-426 DM-4: the resume-start bound, derived from LANE_DEFAULTS.
    "resume-start-bound": LANE_DEFAULTS.resumeStartBoundMs,
    "provisioning-bound": LANE_DEFAULTS.provisioningBoundMs,
    // GH-596 DEC-04: the environmental gate-stop threshold and cool-down defaults.
    "environmental-load-threshold": LANE_DEFAULTS.environmentalLoadThreshold,
    "environmental-cool-down": LANE_DEFAULTS.environmentalCoolDownMs,
  },
  queue: {
    "lease-ttl": 90000,
    "park-recheck": {
      "provider-window": 60000,
      "provider-quota": 300000,
      preemption: 60000,
    },
  },
  coordinator: {
    "stuck-window": 600000,
    "kill-grace": 20000,
    "restart-budget": 10,
    "resume-context-limit": 100000,
    "collection-interval": 30000,
    "progress-bound": 300000,
  },
  daemon: {
    "heartbeat-interval": 5000,
    "heartbeat-cycle": 60000,
    "lock-staleness": 30000,
    "poll-interval": 60000,
    "watch-poll-interval": 5000,
    "response-timeout": 2000,
    "subscription-buffer": 256,
    "frame-max-bytes": 65536,
    "reconcile-max-lanes": 200,
    transport: "unix",
  },
  poll: {
    github: { "base-interval": 5000, "max-interval": 60000, "min-spacing": 1000 },
    gitlab: { "base-interval": 5000, "max-interval": 60000, "min-spacing": 1000 },
    jira: { "base-interval": 5000, "max-interval": 60000, "min-spacing": 1000 },
  },
  archive: {
    enabled: true,
    sign: false,
  },
  compaction: {
    enabled: true,
    "soft-limit-tokens": 120000,
    boundaries: { phase: true, workflow: true, review: true },
    roles: {},
    profiles: {},
    models: {},
  },
  // GH-593 DEC-01: opt-in resource accounting ships off with the owner-fixed
  // sample interval, retention and sink byte bounds.
  resources: {
    enabled: false,
    sampleIntervalMs: 1000,
    retentionDays: 7,
    maxBytes: 16777216,
  },
} as const;

const isPlainRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const cloneValue = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(cloneValue);
  if (isPlainRecord(value)) {
    const clone: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(value)) clone[key] = cloneValue(child);
    return clone;
  }
  return value;
};

const mergeDefaults = (
  target: Record<string, unknown>,
  incoming: Readonly<Record<string, unknown>>,
): void => {
  for (const [key, value] of Object.entries(incoming)) {
    const current = target[key];
    if (isPlainRecord(current) && isPlainRecord(value)) {
      mergeDefaults(current, value);
      continue;
    }
    target[key] = cloneValue(value);
  }
};

/** Collect typed catalog defaults plus the shipped production defaults. */
export const defaultsFor = (catalog: ConfigCatalog): Record<string, unknown> => {
  const collect = (fields: ConfigCatalog): Record<string, unknown> => {
    const values: Record<string, unknown> = {};
    for (const [key, field] of Object.entries(fields)) {
      if ("default" in field && field.default !== undefined)
        values[key] = cloneValue(field.default);
      else if (field.type === "object") {
        const nested = collect(field.fields);
        if (Object.keys(nested).length) values[key] = nested;
      }
    }
    return values;
  };
  const collected = collect(catalog);
  if (catalog === PRODUCTION_CATALOG) {
    mergeDefaults(collected, PRODUCTION_DEFAULTS as unknown as Readonly<Record<string, unknown>>);
  }
  return collected;
};

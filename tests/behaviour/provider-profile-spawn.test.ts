/**
 * TC-PROFILE-003 (spawn half), 033, 034, 058 — resolution before every spawn,
 * the data-v1 record reaching the deny-by-default spawn seam, and the
 * milestone-seam evaluability note (external evidence not asserted here).
 */
import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse, parseDocument } from "yaml";
import {
  createReviewCommandDefinition,
  type ReviewCommandRuntime,
  type ReviewSeatResolutionOutcome,
  type ReviewSeatResolveInput,
} from "../../packages/cli/src/commands/review";
import { createResolvedProviderProbe } from "../../packages/cli/src/edge";
import { runCli } from "../../packages/cli/src/index";
import { createProductionComposer } from "../../packages/cli/src/production";
import type {
  BrandIdentity,
  ContractDocument,
  ContractYamlPort,
  CredentialPort,
  HarnessExecutionEnvironmentDescriptor,
  ProviderDescriptor,
  ProviderProfileConfiguration,
  StateStorePort,
} from "../../packages/core/src/contracts/index";
import { parseContractDocument } from "../../packages/core/src/domain/contract-document";
import { buildHarnessSpawnEnvironment } from "../../packages/core/src/domain/harness-spawn-env";
import { resolveBinding } from "../../packages/core/src/domain/index";
import {
  buildProfileEnvRecord,
  createProviderFactsProbe,
  createProviderObservationRecord,
  envRecordNameForSeat,
  persistProviderObservation,
  readProviderObservation,
  readProviderObservationHistory,
  readProviderObservations,
  resolveProfileForSpawn,
  runProfileSpawn,
  selectProfile,
} from "../../packages/core/src/provider/index";
import { createParkRecord, parkView } from "../../packages/core/src/provider/parks";
import {
  createNodeStateEdge,
  createSingleStateStore,
  STATE_SCHEMA_VERSION,
} from "../../packages/core/src/state/index";
import { cloneScopeFor } from "../fixtures/projects/state-scope";
import { createRepository, git } from "../fixtures/projects/temp-repos";
import {
  mixedChain,
  noSupplierChain,
  profile,
  seat,
  substitutionChain,
} from "../fixtures/provider/profile/selection/fixtures";
import { bufferSink, SYNTHETIC_BRAND } from "../golden/helpers";

const NOW = 1_700_000_000_000;
const NAME_PREFIX = "ADOS";

const facts = {
  "coding-plan": { available: true, condition: "clear", blockers: [], source: "clear" },
  deepseek: { available: true, condition: "clear", blockers: [], source: "clear" },
};

const recordingSpawnPort = () => {
  const environments: Array<Readonly<Record<string, string>>> = [];
  return {
    environments,
    port: {
      spawn: (environment: Readonly<Record<string, string>>) => {
        environments.push(environment);
      },
    },
  };
};

describe("TC-PROFILE-033 resolution runs before every spawn; refusal stops the spawn", () => {
  test("a resolving case calls the spawn port once after resolution", () => {
    const recorder = recordingSpawnPort();
    const outcome = runProfileSpawn({
      profiles: mixedChain(),
      probe: createProviderFactsProbe(facts),
      nowMs: NOW,
      agent: "pm",
      namePrefix: NAME_PREFIX,
      spawnPort: recorder.port,
    });
    expect(outcome.ok).toBe(true);
    expect(recorder.environments).toHaveLength(1);
    if (!outcome.ok) return;
    expect(recorder.environments[0]).toEqual(outcome.variables);
  }, 30_000);

  test("an empty configuration refuses without calling the spawn port", () => {
    const recorder = recordingSpawnPort();
    const outcome = runProfileSpawn({
      profiles: { tiers: {}, profiles: {} },
      probe: createProviderFactsProbe({}),
      nowMs: NOW,
      namePrefix: NAME_PREFIX,
      spawnPort: recorder.port,
    });
    expect(outcome.ok).toBe(false);
    expect(recorder.environments).toHaveLength(0);
    if (outcome.ok) return;
    expect(outcome.code).toBe("provider.profile.absent");
  }, 30_000);

  test("an all-ineligible chain refuses without calling the spawn port", () => {
    const recorder = recordingSpawnPort();
    const outcome = runProfileSpawn({
      profiles: mixedChain(),
      probe: createProviderFactsProbe({
        "coding-plan": {
          available: false,
          condition: "quota-exhausted",
          blockers: [],
          source: "x",
        },
        deepseek: { available: false, condition: "provider-outage", blockers: [], source: "y" },
      }),
      nowMs: NOW,
      namePrefix: NAME_PREFIX,
      spawnPort: recorder.port,
    });
    expect(outcome.ok).toBe(false);
    expect(recorder.environments).toHaveLength(0);
    if (outcome.ok) return;
    expect(outcome.code).toBe("provider.profile.unavailable");
  }, 30_000);
});

describe("TC-PROFILE-034 --for-spawn emits a data-v1 record into the spawn seam", () => {
  test("the record has the exact grammar and the declared variables reach the seam", () => {
    const outcome = resolveProfileForSpawn({
      profiles: mixedChain(),
      probe: createProviderFactsProbe(facts),
      nowMs: NOW,
      agent: "pm",
      namePrefix: NAME_PREFIX,
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.envRecord.recordFormat).toBe("data-v1");
    const lines = outcome.envRecord.serialized.split("\n");
    expect(lines[0]).toBe("# model-env data-v1");
    expect(lines[lines.length - 1]).toBe("");
    expect(lines.slice(1, -1).every((line) => line.startsWith("set "))).toBe(true);
    for (const line of lines.slice(1, -1)) {
      const name = line.slice(4).split("=")[0] ?? "";
      expect(name.startsWith("OC_ADOS_AGENT_")).toBe(true);
    }

    const descriptor: HarnessExecutionEnvironmentDescriptor = {
      kind: "opencode",
      workDirectory: "/work",
      environment: Object.keys(outcome.variables).map((name) => ({
        kind: "variable" as const,
        name,
      })),
    };
    const credentials: CredentialPort = {
      resolve: () => ({
        ok: false,
        code: "config.credential.missing",
        domainKind: "config",
        category: "user",
        retryable: false,
        consequence: "not_landed",
        projectionClass: "user-validation",
      }),
    };
    const built = buildHarnessSpawnEnvironment({
      descriptor,
      parentEnvironment: { DECOY_PARENT_SECRET: "decoy" },
      credentials,
      record: outcome.variables,
    });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.value).toEqual(outcome.variables);
    expect(built.value.DECOY_PARENT_SECRET).toBeUndefined();
  }, 30_000);

  test("the deny-by-default invariant still holds for an undeclared record name", () => {
    const outcome = resolveProfileForSpawn({
      profiles: mixedChain(),
      probe: createProviderFactsProbe(facts),
      nowMs: NOW,
      namePrefix: NAME_PREFIX,
    });
    if (!outcome.ok) throw new Error("resolution failed");
    const descriptor: HarnessExecutionEnvironmentDescriptor = {
      kind: "opencode",
      workDirectory: "/work",
      environment: [{ kind: "variable", name: "OC_ADOS_AGENT_PM_MODEL" }],
    };
    const built = buildHarnessSpawnEnvironment({
      descriptor,
      parentEnvironment: {},
      credentials: {
        resolve: () => ({
          ok: false,
          code: "config.credential.missing",
          domainKind: "config",
          category: "user",
          retryable: false,
          consequence: "not_landed",
          projectionClass: "user-validation",
        }),
      },
      record: { ...outcome.variables, UNDECLARED_SECRET: "x" },
    });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(Object.keys(built.value)).toEqual(["OC_ADOS_AGENT_PM_MODEL"]);
    expect(built.value.UNDECLARED_SECRET).toBeUndefined();
  }, 30_000);

  test("size limits are enforced on the built record", () => {
    const built = buildProfileEnvRecord({
      seatModels: { pm: "x".repeat(200) },
      seats: { pm: { model: "x", pacingClass: "judgment", capability: "text-only" } },
      namePrefix: NAME_PREFIX,
      policy: { maxLineBytes: 20 },
    });
    expect(built.ok).toBe(false);
    if (built.ok) return;
    expect(built.error.code).toBe("provider.env-record.oversized");
  }, 30_000);
});

describe("TC-PROFILE-058 milestone seam evaluability", () => {
  test("the seam exposes the documented envelope and exit-relevant outcome; external evidence is not asserted", () => {
    const outcome = resolveProfileForSpawn({
      profiles: mixedChain(),
      probe: createProviderFactsProbe(facts),
      nowMs: NOW,
      agent: "pm",
      namePrefix: NAME_PREFIX,
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.selection.ok).toBe(true);
    if (!outcome.selection.ok) return;
    expect(outcome.selection.decision.profile.length).toBeGreaterThan(0);
    expect(outcome.selection.decision.envRecord?.recordFormat).toBe("data-v1");
    // AC-F8-8's zero-manual-override evidence arrives via M1-S9 (GH-239) and
    // M1-S22 (GH-223); it is deliberately not asserted by this suite.
    expect(outcome.envRecord.serialized.includes("MANUAL_OVERRIDE")).toBe(false);
  }, 30_000);
});

/* ------------------------------------------------------------------------- *
 * GH-377 — truthful --for-spawn: per-seat agreement and all-or-nothing.
 * ------------------------------------------------------------------------- */

const seatEntries: Readonly<Record<string, ProviderDescriptor>> = {
  a: { name: "a", class: "subscription", enabled: true },
  b: { name: "b", class: "subscription", enabled: true },
  parked: { name: "parked", class: "pay-per-token", enabled: true },
};

const parkedProbe = (kind: "park" | "none") => {
  if (kind === "none") {
    return createResolvedProviderProbe(seatEntries, NOW, undefined, {
      parks: { ok: true, value: [] },
    });
  }
  const park = createParkRecord({
    subjectKind: "provider",
    subjectName: "parked",
    cause: "quota-exhausted",
    conditions: ["quota-exhausted"],
    createdAtMs: NOW - 1_000,
    expiresAtMs: NOW + 3_600_000,
    evidence: {},
  });
  return createResolvedProviderProbe(seatEntries, NOW, undefined, {
    parks: { ok: true, value: [parkView(park, NOW)] },
  });
};

describe("GH-377 TC-PROFILE-072 the env record and the spawn binding agree for every seat", () => {
  test("one string serves the seat map, the record, and the binding; no parked provider is named", () => {
    const credentials: CredentialPort = {
      resolve: () => ({
        ok: false,
        code: "config.credential.missing",
        domainKind: "config",
        category: "user",
        retryable: false,
        consequence: "not_landed",
        projectionClass: "user-validation",
      }),
    };
    for (const kind of ["none", "park"] as const) {
      const profiles = substitutionChain();
      const probe = parkedProbe(kind);
      const outcome = resolveProfileForSpawn({
        profiles,
        probe,
        nowMs: NOW,
        agent: "pm",
        namePrefix: NAME_PREFIX,
      });
      if (!outcome.ok) throw new Error(`resolution failed for ${kind}`);
      const profile = profiles.profiles[outcome.selection.decision.profile];
      if (profile === undefined) throw new Error("selected profile missing");
      for (const [seatName, seat] of Object.entries(profile.seats)) {
        const expected = outcome.selection.decision.seatModels[seatName];
        if (expected === undefined) throw new Error(`seat ${seatName} missing`);
        const name = envRecordNameForSeat(seatName, seat, NAME_PREFIX);
        const entry = outcome.envRecord.entries.find(
          (candidate) => candidate.operation === "set" && candidate.name === name,
        );
        expect(entry?.operation === "set" ? entry.value : undefined, `${kind}/${seatName}`).toBe(
          expected,
        );
        const provider = expected.includes("/") ? expected.split("/")[0] : undefined;
        if (provider !== undefined) {
          expect(probe.probe(provider).available, `${kind}/${provider}`).toBe(true);
        }
      }

      const descriptor: HarnessExecutionEnvironmentDescriptor = {
        kind: "opencode",
        workDirectory: "/work",
        environment: Object.keys(outcome.variables).map((name) => ({
          kind: "variable" as const,
          name,
        })),
      };
      const built = buildHarnessSpawnEnvironment({
        descriptor,
        parentEnvironment: {},
        credentials,
        record: outcome.variables,
      });
      expect(built.ok, kind).toBe(true);
      if (!built.ok) return;
      expect(built.value, kind).toEqual(outcome.variables);
    }
  }, 30_000);
});

describe("GH-377 TC-PROFILE-073 emission is all-or-nothing", () => {
  test("an unsatisfiable seat emits no record, no variables, and calls no spawn port", () => {
    const recorder = recordingSpawnPort();
    const outcome = runProfileSpawn({
      profiles: noSupplierChain(),
      probe: parkedProbe("park"),
      nowMs: NOW,
      agent: "pm",
      namePrefix: NAME_PREFIX,
      spawnPort: recorder.port,
    });
    expect(outcome.ok).toBe(false);
    expect(recorder.environments).toHaveLength(0);
    if (outcome.ok) return;
    expect(outcome.code).toBe("provider.profile.unavailable");
    expect(outcome.summary).toContain("pm");
    expect(outcome.summary).toContain("parked");
    expect("envRecord" in outcome).toBe(false);
  }, 30_000);
});

/* ------------------------------ GH-599 review round-start ------------------------------ */

const REVIEW_CONTRACT = `schemaVersion: "change.contract.v1"
changeRef: "GH-599"
revision: 1
generatedBy: "contract set@0.1.0"
title: "Fixture contract"
kind: "feature"
goal:
  statement: "The fixture is a valid stored contract."
  docs: none
  scope: { in: ["One fixture."], interfaces: [] }
  nonGoals: []
criteria:
  - { id: "AC-01", type: "property", statement: "The fixture parses." }
facts: []
decisions: { taken: [], openQuestions: [] }
proofs: { obligations: [], tests: [] }
work:
  phases:
    - id: "PH-01"
      title: "Prove the fixture"
      goal: "One phase."
      criteria: ["AC-01"]
      paths: ["tests/fixtures/contract/valid/minimal.yaml"]
      steps:
        - { id: "PH-01-S01", action: "First step.", verify: [{ gate: "pnpm check" }] }
      verify: [{ gate: "pnpm check" }]
      dependsOn: []
      handover: { required: false, nextInputs: [] }
flags: { active: [], removed: [], risks: [] }
`;

const reviewYamlPort: ContractYamlPort = {
  parse: (text) => {
    const document = parseDocument(text, { schema: "core", uniqueKeys: true, prettyErrors: false });
    if (document.errors.length > 0) return { ok: false, reason: "parse" };
    return { ok: true, value: document.toJS() };
  },
};

const reviewDocument = (): ContractDocument => {
  const parsed = parseContractDocument(REVIEW_CONTRACT, reviewYamlPort, {
    milestone: { required: false },
  });
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.failures));
  return parsed.document;
};

const reviewerSeatChain = (withSupplier: boolean): ProviderProfileConfiguration => ({
  tiers: { regular: { name: "regular" }, fallback: { name: "fallback" } },
  profiles: {
    primary: profile({
      name: "primary",
      tier: "regular",
      providers: ["a"],
      seats: { reviewer: seat("parked/parked-model", "judgment", "text-only") },
    }),
    ...(withSupplier
      ? {
          secondary: profile({
            name: "secondary",
            tier: "fallback",
            providers: ["b"],
            seats: { reviewer: seat("b/secondary-model", "judgment", "text-only") },
          }),
        }
      : {
          narrow: profile({
            name: "narrow",
            tier: "fallback",
            providers: ["b"],
            seats: { coder: seat("b/coder-model", "execution", "text-only") },
          }),
        }),
  },
  preferenceChain: withSupplier
    ? { base: "primary", fallbacks: ["secondary"], order: ["primary", "secondary"] }
    : { base: "primary", fallbacks: ["narrow"], order: ["primary", "narrow"] },
});

/** GH-599 RFIND-10: a single-profile chain whose provider itself is parked. */
const parkedProviderChain = (): ProviderProfileConfiguration => ({
  tiers: { regular: { name: "regular" } },
  profiles: {
    primary: profile({
      name: "primary",
      tier: "regular",
      providers: ["parked"],
      seats: { reviewer: seat("parked/parked-model", "judgment", "text-only") },
    }),
  },
  preferenceChain: { base: "primary", fallbacks: [], order: ["primary"] },
});

const reviewerSeatResolver =
  (profiles: ProviderProfileConfiguration) =>
  (input: ReviewSeatResolveInput): ReviewSeatResolutionOutcome => {
    const selection = selectProfile(
      {
        profiles,
        probe: parkedProbe("park"),
        nowMs: NOW,
        agent: "reviewer",
      },
      { reviewerSeat: { role: input.role } },
    );
    if (!selection.ok) {
      return { ok: false, code: selection.code, summary: selection.summary };
    }
    const resolution = selection.decision.reviewerSeatResolution;
    if (resolution === undefined) {
      return {
        ok: false,
        code: "provider.profile.unavailable",
        summary: "no reviewer seat was resolved",
      };
    }
    const selectedProfile = profiles.profiles[selection.decision.profile];
    if (selectedProfile === undefined) {
      return {
        ok: false,
        code: "provider.profile.invalid",
        summary: `selected profile ${selection.decision.profile} is not declared`,
      };
    }
    const binding = resolveBinding(
      { seats: selectedProfile.seats, agentOverrides: selectedProfile.agentOverrides },
      selection.decision,
      "reviewer",
    );
    if (binding.outcome !== "binding") {
      return {
        ok: false,
        code: "provider.profile.invalid",
        summary: `the reviewer seat did not bind in profile ${selection.decision.profile}`,
      };
    }
    return {
      ok: true,
      resolution: binding.binding.reviewerSeatResolution ?? resolution,
      resolvedModel: binding.binding.resolvedModel,
    };
  };

type ReviewRoundHarness = {
  readonly runtime: ReviewCommandRuntime;
  readonly writes: { readonly path: string; readonly text: string }[];
  readonly commits: {
    readonly files: readonly string[];
    readonly message: unknown;
    readonly body?: string;
  }[];
  readonly order: string[];
  readonly resolverInputs: ReviewSeatResolveInput[];
};

const reviewRoundHarness = (profiles: ProviderProfileConfiguration): ReviewRoundHarness => {
  const writes: { readonly path: string; readonly text: string }[] = [];
  const commits: ReviewRoundHarness["commits"] = [];
  const order: string[] = [];
  const resolverInputs: ReviewSeatResolveInput[] = [];
  const resolver = reviewerSeatResolver(profiles);
  const runtime: ReviewCommandRuntime = {
    read: () => ({ ok: true, ref: "GH-599", document: reviewDocument() }),
    events: () => ({
      ok: true,
      events: [],
      folder: "/changes/2026-12/gh-599",
      file: "/changes/2026-12/gh-599/events.jsonl",
    }),
    append: (request) => {
      order.push(`append:${request.kind}`);
      return { ok: true, appended: true, sequence: 1, eventKey: request.eventKey };
    },
    commit: async (paths, message, body) => {
      order.push("commit");
      commits.push({ files: paths, message, ...(body === undefined ? {} : { body }) });
      return { ok: true, sha: `review-sha-${String(commits.length)}` };
    },
    nowIso: () => new Date(NOW).toISOString(),
    runId: "review-write",
    resolveReviewerSeat: (input) => {
      order.push("resolve");
      resolverInputs.push(input);
      return resolver(input);
    },
    writeTextFile: (path, text) => {
      order.push("write");
      writes.push({ path, text });
      return true;
    },
  };
  return { runtime, writes, commits, order, resolverInputs };
};

const runReview = async (
  h: ReviewRoundHarness,
  argv: readonly string[],
  flags: Record<string, string> = {},
): Promise<Record<string, unknown>> => {
  const definition = createReviewCommandDefinition(h.runtime);
  return (await definition.handler({
    command: "review",
    flags,
    argv: [],
    positionals: [...argv],
    brand: { binaryName: "jaiship", workingName: "jaiship" } as never,
  })) as Record<string, unknown>;
};

describe("GH-599 TC-03 review round-start refuses with no supplier and writes the substituted receipt", () => {
  test("a recorded-unavailable reviewer seat with no later supplier refuses naming seat and provider and writes nothing", async () => {
    const h = reviewRoundHarness(reviewerSeatChain(false));
    const result = await runReview(h, ["round-start", "GH-599"], {
      "--round": "1",
      "--role": "reviewer",
    });
    const error = result.error as Record<string, unknown> | undefined;
    expect(error?.kind).toBe("provider");
    expect(error?.code).toBe("provider.profile.unavailable");
    const summary = String(error?.summary ?? "");
    expect(summary).toContain("reviewer");
    expect(summary).toContain("parked");
    expect(h.writes).toHaveLength(0);
    expect(h.commits).toHaveLength(0);
    expect(h.order).toEqual(["resolve"]);
    expect(h.resolverInputs).toEqual([{ changeRef: "GH-599", round: 1, role: "reviewer" }]);
  }, 30_000);

  test("an all-profile-ineligible chain with recorded unavailability refuses naming the reviewer seat and provider", async () => {
    const h = reviewRoundHarness(parkedProviderChain());
    const result = await runReview(h, ["round-start", "GH-599"], {
      "--round": "1",
      "--role": "reviewer",
    });
    const error = result.error as Record<string, unknown> | undefined;
    expect(error?.kind).toBe("provider");
    expect(error?.code).toBe("provider.profile.unavailable");
    const summary = String(error?.summary ?? "");
    expect(summary).toContain("reviewer");
    expect(summary).toContain("parked");
    expect(h.writes).toHaveLength(0);
    expect(h.commits).toHaveLength(0);
    expect(h.order).toEqual(["resolve"]);
  }, 30_000);

  test("a later supplier writes the substituted receipt and answers the resolved model after resolution", async () => {
    const h = reviewRoundHarness(reviewerSeatChain(true));
    const result = await runReview(h, ["round-start", "GH-599"], {
      "--round": "1",
      "--role": "reviewer",
    });
    expect(result.error).toBeUndefined();
    const data = result.data as Record<string, unknown>;
    const expectedRecord = {
      seat: "reviewer",
      role: "reviewer",
      provider: "b",
      model: "secondary-model",
      profile: "secondary",
      substituted: true,
      replacedSeat: {
        profile: "primary",
        seat: "reviewer",
        provider: "parked",
        model: "parked-model",
      },
    };
    expect(data.arm).toBe("review-round-start");
    expect(data.resolvedModel).toBe("b/secondary-model");
    expect(data.reviewSeat).toEqual(expectedRecord);
    const receiptPath = "/changes/2026-12/gh-599/code-review/round-start-1.yaml";
    expect(h.writes).toHaveLength(1);
    expect(h.writes[0]?.path).toBe(receiptPath);
    const receipt = parse(h.writes[0]?.text ?? "") as Record<string, unknown>;
    expect(receipt.review_seat).toEqual(expectedRecord);
    expect(h.commits).toHaveLength(1);
    expect(h.commits[0]?.files).toEqual([receiptPath]);
    expect(h.order[0]).toBe("resolve");
    expect(h.order.indexOf("resolve")).toBeLessThan(h.order.indexOf("write"));
    expect(h.order.indexOf("write")).toBeLessThan(h.order.indexOf("commit"));
    expect(h.order.some((entry) => entry.startsWith("append:"))).toBe(false);
  }, 30_000);
});

/* ------------------------------ GH-599 RFIND-12 production seam ------------------------------ */

const productionBrand = (): BrandIdentity => ({
  ...SYNTHETIC_BRAND,
  configDirectoryName: ".jaiship",
  stateDirectoryName: ".jaiship-state",
});

const productionProviderConfig = (mode: "substitute" | "refuse"): string =>
  mode === "substitute"
    ? [
        "provider:",
        "  entries:",
        "    a:",
        "      class: subscription",
        "      enabled: true",
        "    b:",
        "      class: subscription",
        "      enabled: true",
        "    parked:",
        "      class: subscription",
        "      enabled: true",
        "  profiles:",
        "    tiers:",
        "      regular: {}",
        "      fallback: {}",
        "    profiles:",
        "      primary:",
        "        tier: regular",
        "        providers: [a]",
        "        seats:",
        "          reviewer:",
        "            model: parked/parked-model",
        "            pacingClass: judgment",
        "            capability: text-only",
        "      secondary:",
        "        tier: fallback",
        "        providers: [b]",
        "        seats:",
        "          reviewer:",
        "            model: b/secondary-model",
        "            pacingClass: judgment",
        "            capability: text-only",
        "    preferenceChain:",
        "      base: primary",
        "      fallbacks: [secondary]",
        "",
      ].join("\n")
    : [
        "provider:",
        "  entries:",
        "    parked:",
        "      class: subscription",
        "      enabled: true",
        "  profiles:",
        "    tiers:",
        "      regular: {}",
        "    profiles:",
        "      primary:",
        "        tier: regular",
        "        providers: [parked]",
        "        seats:",
        "          reviewer:",
        "            model: parked/parked-model",
        "            pacingClass: judgment",
        "            capability: text-only",
        "    preferenceChain:",
        "      base: primary",
        "      fallbacks: []",
        "",
      ].join("\n");

const PRODUCTION_REVIEW_FOLDER =
  "doc/changes/2026-12/2026-12-07--GH-599--review-seat-production-probe";

const PRODUCTION_REVIEW_CONTRACT = (): string =>
  [
    'schemaVersion: "change.contract.v1"',
    'changeRef: "GH-599"',
    "revision: 1",
    'generatedBy: "contract set@0.1.0"',
    'title: "the review seat production probe"',
    'milestone: "M6: test milestone"',
    'kind: "feature"',
    "goal:",
    '  statement: "the review seat production probe"',
    "  docs: none",
    "  scope:",
    '    in: ["the probe"]',
    "  nonGoals: []",
    "criteria:",
    '  - {id: "AC-01", type: "example", statement: "the probe runs"}',
    "facts: []",
    "decisions: { taken: [], openQuestions: [] }",
    "proofs:",
    "  obligations:",
    '    - {id: "PROOF-01", criterion: "AC-01", establishes: "the probe runs",',
    '       observable: "the test result", predicate: "it exits zero", method: "test",',
    '       notProven: "an unrun probe", test: "TC-01", expectedOnBase: "red",',
    "       requiredForMerge: true}",
    "  tests:",
    '    - {id: "TC-01", path: "tests/behaviour/probe.test.ts", case: "the probe runs"}',
    "work:",
    "  phases:",
    '    - id: "PH-01"',
    '      title: "Deliver the probe"',
    '      goal: "the probe lands"',
    '      criteria: ["AC-01"]',
    '      paths: ["src/probe.ts"]',
    "      steps:",
    '        - {id: "PH-01-S01", action: "Write the probe", verify: [{gate: "pnpm check"}]}',
    '      verify: [{gate: "pnpm check"}]',
    "      dependsOn: []",
    "      handover: {required: true, nextInputs: []}",
    "flags: {active: [], removed: [], risks: []}",
    "",
  ].join("\n");

const PRODUCTION_REVIEW_EVENTS = `${JSON.stringify({
  schemaId: "delivery.capsule.event.v3",
  sequence: 1,
  eventKey: "seed-1",
  workItemRef: "GH-599",
  runId: "seed",
  kind: "capsule.opened",
  writer: "contract",
  occurredAt: "2026-12-07T10:00:00.000Z",
  payload: { contractVersion: "delivery.capsule.v1", workItemRef: "GH-599" },
})}\n`;

type ProductionReviewRun = {
  readonly exitCode: number;
  readonly envelope?: Record<string, unknown>;
  readonly stderr: string;
};

const runProductionReview = async (
  program: import("../../packages/cli/src/index").CommandProgram,
  brand: BrandIdentity,
  argv: readonly string[],
): Promise<ProductionReviewRun> => {
  const stdout = bufferSink();
  const stderr = bufferSink();
  const exitCode = await runCli(
    ["--json", ...argv],
    { stdout, stderr },
    {
      brand,
      clock: { now: () => NOW },
      newRunId: () => "run-review-seat-production",
      secrets: [],
      program,
    },
  );
  const text = stdout.value.trim();
  return {
    exitCode,
    ...(text.length === 0 ? {} : { envelope: JSON.parse(text) as Record<string, unknown> }),
    stderr: stderr.value,
  };
};

const dataOfRun = (outcome: ProductionReviewRun): Record<string, unknown> =>
  (outcome.envelope?.data ?? {}) as Record<string, unknown>;

describe("GH-599 RFIND-12 shipped production resolver and park port", () => {
  test("the composed review commands park a provider and resolve/substitute or refuse naming seat and provider", async () => {
    const saved = {
      GIT_CONFIG_GLOBAL: process.env.GIT_CONFIG_GLOBAL,
      GIT_CONFIG_SYSTEM: process.env.GIT_CONFIG_SYSTEM,
      GIT_AUTHOR_NAME: process.env.GIT_AUTHOR_NAME,
      GIT_AUTHOR_EMAIL: process.env.GIT_AUTHOR_EMAIL,
      GIT_COMMITTER_NAME: process.env.GIT_COMMITTER_NAME,
      GIT_COMMITTER_EMAIL: process.env.GIT_COMMITTER_EMAIL,
    };
    process.env.GIT_CONFIG_GLOBAL = "/dev/null";
    process.env.GIT_CONFIG_SYSTEM = "/dev/null";
    process.env.GIT_AUTHOR_NAME = "GH-599 fixture";
    process.env.GIT_AUTHOR_EMAIL = "fixture@example.invalid";
    process.env.GIT_COMMITTER_NAME = "GH-599 fixture";
    process.env.GIT_COMMITTER_EMAIL = "fixture@example.invalid";
    mkdirSync(join(process.cwd(), "tmp", "tmpdir"), { recursive: true });
    const base = mkdtempSync(join(process.cwd(), "tmp", "tmpdir", "gh599-review-seat-"));
    const repo = createRepository(base, "checkout");
    const home = join(base, "home");
    mkdirSync(home, { recursive: true });
    try {
      const folder = join(repo, PRODUCTION_REVIEW_FOLDER);
      mkdirSync(join(repo, ".jaiship"), { recursive: true });
      writeFileSync(
        join(repo, ".jaiship/config.yaml"),
        productionProviderConfig("substitute"),
        "utf8",
      );
      mkdirSync(join(folder, "code-review"), { recursive: true });
      writeFileSync(join(folder, "chg-GH-599-contract.yaml"), PRODUCTION_REVIEW_CONTRACT(), "utf8");
      writeFileSync(join(folder, "events.jsonl"), PRODUCTION_REVIEW_EVENTS, "utf8");
      git(repo, ["add", "-A"]);
      git(repo, ["commit", "-m", "chore: seed the review seat probe"]);

      const brand = productionBrand();
      const program = (await createProductionComposer({
        harnessVersionProbe: async () => ({
          status: "answered" as const,
          stdout: "opencode v2.3.2",
        }),
        environment: {
          HOME: home,
          PATH: "/usr/bin:/bin",
          GIT_CONFIG_GLOBAL: "/dev/null",
          GIT_CONFIG_SYSTEM: "/dev/null",
        },
        cwd: repo,
        homeDirectory: home,
        workingName: brand.binaryName,
        processId: 4242,
        signalHost: { once: () => undefined, removeListener: () => undefined },
        clock: { nowMs: () => NOW, nowIso: () => new Date(NOW).toISOString() },
      })(brand, {
        command: "review",
        groupScoped: false,
      })) as import("../../packages/cli/src/index").CommandProgram;

      const refusedLaunch = await runProductionReview(program, brand, [
        "review",
        "launch-refused",
        "GH-599",
        "--round",
        "1",
        "--provider",
        "parked",
        "--failure-class",
        "quota",
        "--wait-seconds",
        "300",
      ]);
      expect(refusedLaunch.exitCode).toBe(0);
      const launchData = dataOfRun(refusedLaunch);
      expect(launchData.arm).toBe("review-launch-refused");
      expect(launchData.recorded).toBe(true);
      expect((launchData.park as ProviderParkRecord).cause).toBe("quota-exhausted");

      const started = await runProductionReview(program, brand, [
        "review",
        "round-start",
        "GH-599",
        "--round",
        "1",
        "--role",
        "reviewer",
      ]);
      expect(started.exitCode).toBe(0);
      const startData = dataOfRun(started);
      expect(startData.arm).toBe("review-round-start");
      expect(startData.resolvedModel).toBe("b/secondary-model");
      expect(startData.reviewSeat).toEqual({
        seat: "reviewer",
        role: "reviewer",
        provider: "b",
        model: "secondary-model",
        profile: "secondary",
        substituted: true,
        replacedSeat: {
          profile: "primary",
          seat: "reviewer",
          provider: "parked",
          model: "parked-model",
        },
      });
      const receiptPath = join(folder, "code-review", "round-start-1.yaml");
      expect(existsSync(receiptPath)).toBe(true);
      expect(readFileSync(receiptPath, "utf8")).toContain("profile: secondary");

      // Rewrite the provider chain with no later supplier: the shipped
      // resolver must refuse naming the reviewer seat and the parked provider.
      writeFileSync(join(repo, ".jaiship/config.yaml"), productionProviderConfig("refuse"), "utf8");
      const startedRefused = await runProductionReview(program, brand, [
        "review",
        "round-start",
        "GH-599",
        "--round",
        "2",
        "--role",
        "reviewer",
      ]);
      expect(startedRefused.exitCode).toBe(2);
      const error = startedRefused.envelope?.error as Record<string, unknown> | undefined;
      expect(error?.code).toBe("provider.profile.unavailable");
      const summary = String(error?.summary ?? "");
      expect(summary).toContain("reviewer");
      expect(summary).toContain("parked");
      expect(existsSync(join(folder, "code-review", "round-start-2.yaml"))).toBe(false);
    } finally {
      rmSync(base, { recursive: true, force: true });
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  }, 120_000);
});

/* ------------------------------ GH-721 round-start observation refresh ------------------------------ */

const productionWatchProviderConfig = (): string =>
  [
    "provider:",
    "  credentials:",
    "    provider-a:",
    "      sourceKey:",
    "        style: literal",
    "        name: PROVIDER_A_KEY",
    "  entries:",
    "    a:",
    "      class: subscription",
    "      enabled: true",
    "    b:",
    "      class: subscription",
    "      enabled: true",
    "  profiles:",
    "    tiers:",
    "      regular: {}",
    "      fallback: {}",
    "    profiles:",
    "      primary:",
    "        tier: regular",
    "        providers: [a]",
    "        seats:",
    "          reviewer:",
    "            model: a/reviewer-model",
    "            pacingClass: judgment",
    "            capability: text-only",
    "      secondary:",
    "        tier: fallback",
    "        providers: [b]",
    "        seats:",
    "          reviewer:",
    "            model: b/secondary-model",
    "            pacingClass: judgment",
    "            capability: text-only",
    "    preferenceChain:",
    "      base: primary",
    "      fallbacks: [secondary]",
    "    watch:",
    "      a:",
    "        mapping: coding-plan-windows",
    "        endpoint: https://a.example/quota",
    "        credentialRef: provider-a",
    "        maxAgeSeconds: 900",
    "",
  ].join("\n");

const PRODUCTION_REVIEW_ENVIRONMENT_KEYS = [
  "GIT_CONFIG_GLOBAL",
  "GIT_CONFIG_SYSTEM",
  "GIT_AUTHOR_NAME",
  "GIT_AUTHOR_EMAIL",
  "GIT_COMMITTER_NAME",
  "GIT_COMMITTER_EMAIL",
] as const;

const withProductionReviewEnvironment = async (
  label: string,
  body: (base: string) => Promise<void>,
): Promise<void> => {
  const saved: Record<string, string | undefined> = {};
  for (const key of PRODUCTION_REVIEW_ENVIRONMENT_KEYS) saved[key] = process.env[key];
  process.env.GIT_CONFIG_GLOBAL = "/dev/null";
  process.env.GIT_CONFIG_SYSTEM = "/dev/null";
  process.env.GIT_AUTHOR_NAME = "GH-721 fixture";
  process.env.GIT_AUTHOR_EMAIL = "fixture@example.invalid";
  process.env.GIT_COMMITTER_NAME = "GH-721 fixture";
  process.env.GIT_COMMITTER_EMAIL = "fixture@example.invalid";
  mkdirSync(join(process.cwd(), "tmp", "tmpdir"), { recursive: true });
  const base = mkdtempSync(join(process.cwd(), "tmp", "tmpdir", label));
  try {
    await body(base);
  } finally {
    rmSync(base, { recursive: true, force: true });
    for (const key of PRODUCTION_REVIEW_ENVIRONMENT_KEYS) {
      const value = saved[key];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
};

const seedProductionReviewFixture = (input: {
  readonly base: string;
  readonly config: string;
}): { readonly repo: string; readonly home: string; readonly brand: BrandIdentity; readonly folder: string } => {
  const brand = productionBrand();
  const repo = createRepository(input.base, "checkout");
  const home = join(input.base, "home");
  mkdirSync(home, { recursive: true });
  const folder = join(repo, PRODUCTION_REVIEW_FOLDER);
  mkdirSync(join(repo, ".jaiship"), { recursive: true });
  writeFileSync(join(repo, ".jaiship/config.yaml"), input.config, "utf8");
  mkdirSync(join(folder, "code-review"), { recursive: true });
  writeFileSync(join(folder, "chg-GH-599-contract.yaml"), PRODUCTION_REVIEW_CONTRACT(), "utf8");
  writeFileSync(join(folder, "events.jsonl"), PRODUCTION_REVIEW_EVENTS, "utf8");
  git(repo, ["add", "-A"]);
  git(repo, ["commit", "-m", "chore: seed the review seat probe"]);
  return { repo, home, brand, folder };
};

const productionReviewStore = (input: {
  readonly repo: string;
  readonly home: string;
  readonly brand: BrandIdentity;
}): StateStorePort => {
  const hostRoot = join(input.home, input.brand.stateDirectoryName);
  const scopeOutcome = cloneScopeFor({
    cwd: input.repo,
    hostRoot,
    home: input.home,
    brand: input.brand,
  });
  return createSingleStateStore(
    {
      level: "local",
      workspaceId: "default",
      fenceNamespace: "cli",
      schemaVersion: STATE_SCHEMA_VERSION,
      stateDirectory: scopeOutcome.scope.stateLocation,
    },
    { driver: "jsonl", edge: createNodeStateEdge() },
  );
};

const seedProviderObservation = (input: {
  readonly store: StateStorePort;
  readonly observedAtMs: number;
}): void => {
  const record = createProviderObservationRecord({
    providerName: "a",
    observedAtMs: input.observedAtMs,
    source: "fixture seeded observation",
    condition: "clear",
    limits: [],
  });
  const persisted = persistProviderObservation({
    store: input.store,
    fenceToken: "gh721-seed-observation",
    record,
  });
  if (!persisted.ok) {
    throw new Error(`seeding provider observation failed: ${persisted.error.code}`);
  }
};

const productionWatchProgram = async (input: {
  readonly repo: string;
  readonly home: string;
  readonly brand: BrandIdentity;
  readonly calls: string[];
}): Promise<import("../../packages/cli/src/index").CommandProgram> => {
  const clearBody = readFileSync(
    join(process.cwd(), "tests/fixtures/provider/watch/coding-plan/live-clear.json"),
    "utf8",
  );
  return (await createProductionComposer({
    harnessVersionProbe: async () => ({
      status: "answered" as const,
      stdout: "opencode v2.3.2",
    }),
    environment: {
      HOME: input.home,
      PATH: "/usr/bin:/bin",
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_CONFIG_SYSTEM: "/dev/null",
    },
    cwd: input.repo,
    homeDirectory: input.home,
    workingName: input.brand.binaryName,
    processId: 4242,
    signalHost: { once: () => undefined, removeListener: () => undefined },
    clock: { nowMs: () => NOW, nowIso: () => new Date(NOW).toISOString() },
    credentials: {
      resolve: () => ({ ok: true as const, material: { value: "synthetic-provider-key" } }),
    },
    providerQuotaTransport: {
      send: async (request) => {
        input.calls.push(request.endpoint);
        return { status: 200, bodyText: clearBody };
      },
    },
  })(input.brand, {
    command: "review",
    groupScoped: false,
  })) as import("../../packages/cli/src/index").CommandProgram;
};

describe("GH-721 production review round-start refreshes stale provider observations", () => {
  test("a stale admission observation older than maxAgeSeconds refreshes once and the reviewer round starts", async () => {
    await withProductionReviewEnvironment("gh721-review-stale-", async (base) => {
      const fixture = seedProductionReviewFixture({
        base,
        config: productionWatchProviderConfig(),
      });
      const store = productionReviewStore(fixture);
      seedProviderObservation({ store, observedAtMs: NOW - 901_000 });
      const calls: string[] = [];
      const program = await productionWatchProgram({ ...fixture, calls });

      const started = await runProductionReview(program, fixture.brand, [
        "review",
        "round-start",
        "GH-599",
        "--round",
        "1",
        "--role",
        "reviewer",
      ]);
      expect(started.exitCode).toBe(0);
      const startData = dataOfRun(started);
      expect(startData.arm).toBe("review-round-start");
      expect(startData.resolvedModel).toBe("a/reviewer-model");
      expect(startData.reviewSeat).toEqual({
        seat: "reviewer",
        role: "reviewer",
        provider: "a",
        model: "reviewer-model",
        profile: "primary",
        substituted: false,
      });
      const receiptPath = join(fixture.folder, "code-review", "round-start-1.yaml");
      expect(existsSync(receiptPath)).toBe(true);
      const committedReceipt = git(fixture.repo, [
        "show",
        `HEAD:${PRODUCTION_REVIEW_FOLDER}/code-review/round-start-1.yaml`,
      ]);
      expect(committedReceipt).toContain("review_seat:");
      expect(committedReceipt).toContain("provider: a");
      expect(calls).toEqual(["https://a.example/quota"]);
      const latest = readProviderObservation(store, "a");
      expect(latest.ok).toBe(true);
      if (latest.ok) expect(latest.value?.observedAtMs).toBe(NOW);
    });
  }, 120_000);

  test("a fresh provider observation starts the round with zero transport fetch calls and zero new observation writes", async () => {
    await withProductionReviewEnvironment("gh721-review-fresh-", async (base) => {
      const fixture = seedProductionReviewFixture({
        base,
        config: productionWatchProviderConfig(),
      });
      const store = productionReviewStore(fixture);
      seedProviderObservation({ store, observedAtMs: NOW });
      const historyBefore = readProviderObservationHistory(store);
      expect(historyBefore.ok).toBe(true);
      const calls: string[] = [];
      const program = await productionWatchProgram({ ...fixture, calls });

      const started = await runProductionReview(program, fixture.brand, [
        "review",
        "round-start",
        "GH-599",
        "--round",
        "1",
        "--role",
        "reviewer",
      ]);
      expect(started.exitCode).toBe(0);
      const startData = dataOfRun(started);
      expect(startData.arm).toBe("review-round-start");
      expect(startData.resolvedModel).toBe("a/reviewer-model");
      expect(startData.reviewSeat).toEqual({
        seat: "reviewer",
        role: "reviewer",
        provider: "a",
        model: "reviewer-model",
        profile: "primary",
        substituted: false,
      });
      expect(existsSync(join(fixture.folder, "code-review", "round-start-1.yaml"))).toBe(true);
      expect(calls).toEqual([]);
      const historyAfter = readProviderObservationHistory(store);
      expect(historyAfter.ok).toBe(true);
      if (historyBefore.ok && historyAfter.ok) {
        expect(historyAfter.value).toHaveLength(historyBefore.value.length);
        expect(historyAfter.value.every((record) => record.observedAtMs === NOW)).toBe(true);
      }
    });
  }, 120_000);
});

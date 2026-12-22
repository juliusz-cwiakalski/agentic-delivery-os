/**
 * TC-PROFILE-003 (spawn half), 033, 034, 058 — resolution before every spawn,
 * the data-v1 record reaching the deny-by-default spawn seam, and the
 * milestone-seam evaluability note (external evidence not asserted here).
 */
import { describe, expect, test } from "bun:test";
import { parse, parseDocument } from "yaml";
import {
  createReviewCommandDefinition,
  type ReviewCommandRuntime,
  type ReviewSeatResolutionOutcome,
  type ReviewSeatResolveInput,
} from "../../packages/cli/src/commands/review";
import { createResolvedProviderProbe } from "../../packages/cli/src/edge";
import type {
  ContractDocument,
  ContractYamlPort,
  CredentialPort,
  HarnessExecutionEnvironmentDescriptor,
  ProviderDescriptor,
  ProviderProfileConfiguration,
} from "../../packages/core/src/contracts/index";
import { parseContractDocument } from "../../packages/core/src/domain/contract-document";
import { buildHarnessSpawnEnvironment } from "../../packages/core/src/domain/harness-spawn-env";
import { resolveBinding } from "../../packages/core/src/domain/index";
import {
  buildProfileEnvRecord,
  createProviderFactsProbe,
  envRecordNameForSeat,
  resolveProfileForSpawn,
  runProfileSpawn,
  selectProfile,
} from "../../packages/core/src/provider/index";
import { createParkRecord, parkView } from "../../packages/core/src/provider/parks";
import {
  mixedChain,
  noSupplierChain,
  profile,
  seat,
  substitutionChain,
} from "../fixtures/provider/profile/selection/fixtures";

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
  });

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
  });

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
  });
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
  });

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
  });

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
  });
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
  });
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
  });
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
  });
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
  });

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
  });
});

/**
 * GH-422 F-4, DEC-5, DEC-14, DEC-17 (TC-SEATB-ADMIT-001, -002, -004).
 *
 * The binding-coverage gate refuses immediately after the nomination, before
 * the credential preflight and the one lease claim, on the delivered
 * `provider.profile.invalid`, with the pinned bounded summary, naming the
 * unbound roster agents in roster order and appending nothing. The given is
 * reachable from a validated configuration, the roster's third source makes an
 * agent no profile binds refusable, and a single-seat profile binds every agent.
 */
import { describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml, stringify as stringifyYaml } from "yaml";
import { runEntrypoint } from "../../packages/cli/src/entrypoint";
import {
  composeSeatBindingCoverageGate,
  createProductionComposer,
  readCheckoutSeatAgents,
  renderSeatBindingCoverageSummary,
} from "../../packages/cli/src/production";
import { runDispatch } from "../../packages/core/src/app/dispatch";
import {
  readDispatchAttempts,
  readDispatchDivergences,
} from "../../packages/core/src/app/dispatch-ledger";
import type { ProviderProfileConfiguration } from "../../packages/core/src/contracts/index";
import { evaluateSeatBindingCoverage } from "../../packages/core/src/domain/seat-binding-coverage";
import { targetSeatName } from "../../packages/core/src/provider/profile";
import {
  bindingSeatName,
  resolveSeatBindingSet,
} from "../../packages/core/src/provider/seat-binding";
import { readsFrom } from "../fixtures/dispatch/golden/harness";
import { createDispatchState } from "../fixtures/dispatch/harness";
import { createPropagationHarness } from "../fixtures/harness/propagation-harness";
import { NAME_PREFIX, readProfiles, reverseKeyOrder } from "../fixtures/seat-binding/binding-set";
import { bufferSink } from "../golden/helpers";

const ROOT = process.cwd();
const TMP = join(ROOT, "tmp/tmpdir");

const checkoutAgents = (): readonly string[] => [
  "bootstrapper",
  "ceo",
  "coder",
  "editor",
  "runner",
];

const gateFor = (profiles: ProviderProfileConfiguration, agents: readonly string[]) => {
  const set = resolveSeatBindingSet({
    profiles,
    profileName: "delivery",
    checkoutAgents: agents,
    namePrefix: NAME_PREFIX,
  });
  const coverage = evaluateSeatBindingCoverage(set);
  return {
    set,
    coverage,
    port: () =>
      coverage.unbound.length === 0
        ? { ok: true as const }
        : { ok: false as const, summary: renderSeatBindingCoverageSummary("delivery", coverage) },
  };
};

const partial = (): ProviderProfileConfiguration => {
  const profiles = readProfiles(ROOT);
  const delivery = profiles.profiles.delivery;
  if (delivery === undefined) throw new Error("the delivery profile is absent");
  return {
    ...profiles,
    profiles: {
      ...profiles.profiles,
      delivery: {
        ...delivery,
        seats: Object.fromEntries(
          Object.entries(delivery.seats).filter(([seat]) => seat !== "editor"),
        ),
      },
    },
  };
};

const singleSeat = (): ProviderProfileConfiguration => {
  const profiles = readProfiles(ROOT);
  const delivery = profiles.profiles.delivery;
  if (delivery === undefined) throw new Error("the delivery profile is absent");
  const seat = delivery.seats.pm;
  if (seat === undefined) throw new Error("the pm seat is absent");
  return {
    ...profiles,
    profiles: {
      ...profiles.profiles,
      delivery: { ...delivery, seats: { "only-seat": seat }, agentOverrides: {} },
    },
  };
};

/** Two seats, no overrides, and NO second profile: the roster is these two only. */
const twoSeats = (): ProviderProfileConfiguration => {
  const profiles = readProfiles(ROOT);
  const delivery = profiles.profiles.delivery;
  if (delivery === undefined) throw new Error("the delivery profile is absent");
  const seats = Object.fromEntries(
    Object.entries(delivery.seats).filter(([seat]) => seat === "pm" || seat === "coder"),
  );
  return {
    tiers: profiles.tiers,
    profiles: {
      delivery: { ...delivery, seats, agentOverrides: {} },
    },
  };
};

type Observation = {
  claims: number;
  spawns: number;
  resumes: number;
  publishes: number;
};

const dispatch = async (gate: () => { ok: true } | { ok: false; summary: string }) => {
  const state = createDispatchState("gh422-admission");
  const harness = createPropagationHarness({ versionVerdict: "inside" });
  const observed: Observation = { claims: 0, spawns: 0, resumes: 0, publishes: 0 };
  const result = await runDispatch({
    store: state.store,
    fenceToken: state.fenceToken,
    harness: harness.port,
    harnessKind: "opencode",
    descriptor: { kind: "host", workDirectory: state.root, environment: [] },
    prompt: "synthetic",
    ref: "GH-422",
    evidenceClass: "production",
    repository: "github.com/owner/repo",
    handoverState: "authoritative",
    nowIso: () => "2026-12-01T00:00:00.000Z",
    newAttemptId: () => "attempt-1",
    newDivergenceId: () => "DIV-1",
    readTruth: async () => readsFrom(),
    nominate: () => ({ ok: true, profile: "delivery" }),
    seatBindingCoverage: gate,
    claimLease: () => {
      observed.claims += 1;
      return { ok: true, leaseId: "lease-1" };
    },
    releaseLease: () => true,
    phaseLedger: { completed: 0, total: 9, variant: "full" },
    harnessAdmission: async () => ({
      ok: false,
      error: { kind: "config", code: "stop-after-gate", summary: "sentinel" },
    }),
  });
  return {
    result,
    observed,
    state,
    attempts: readDispatchAttempts(state.store).records,
    divergences: readDispatchDivergences(state.store).records,
    invocations: harness.invocations,
  };
};

describe("TC-SEATB-ADMIT-001 the refusal", () => {
  test("a validated partial profile refuses by identity with the pinned summary and zero effects", async () => {
    const gate = gateFor(partial(), checkoutAgents());
    expect(gate.coverage.unbound).toEqual(["editor"]);
    const run = await dispatch(gate.port);
    expect(run.result.ok).toBe(false);
    if (run.result.ok) return;
    expect(run.result.error).toMatchObject({ kind: "provider", code: "provider.profile.invalid" });
    expect(run.result.error.summary).toBe(
      "profile delivery does not bind seat editor (23/24 seats bound; unbound: editor)",
    );
    expect(run.observed.claims).toBe(0);
    expect(run.invocations).toHaveLength(0);
    expect(run.attempts).toHaveLength(0);
    expect(run.divergences).toHaveLength(0);
  }, 30_000);

  test("the summary names at most three seats and an exact counted remainder", () => {
    const coverage = { bound: 20, required: 25, unbound: ["a", "b", "c", "d", "e"] };
    expect(renderSeatBindingCoverageSummary("delivery", coverage)).toBe(
      "profile delivery does not bind seat a (20/25 seats bound; unbound: a, b, c +2 more)",
    );
  }, 30_000);

  test("values are single-lined and bounded at the delivered 64-character rule", () => {
    const long = `${"x".repeat(70)}\nsecond`;
    const summary = renderSeatBindingCoverageSummary(long, {
      bound: 24,
      required: 25,
      unbound: [long],
    });
    expect(summary).not.toContain("\n");
    const named = summary.slice(summary.indexOf("seat ") + 5, summary.indexOf(" ("));
    expect([...named].length).toBeLessThanOrEqual(64);
  }, 30_000);

  test("two key-insertion orders render byte-identical summaries", () => {
    const profiles = partial();
    const first = gateFor(profiles, checkoutAgents());
    const reversed = gateFor(reverseKeyOrder(profiles), checkoutAgents());
    expect(reversed.port()).toEqual(first.port());
  }, 30_000);

  test("the composed gate admits a complete profile and refuses a partial one", () => {
    const complete = composeSeatBindingCoverageGate({
      namePrefix: NAME_PREFIX,
      loadProfiles: () => ({ ok: true, profiles: readProfiles(ROOT) }),
      readCheckoutAgents: () => ({ ok: true, agents: checkoutAgents() }),
    });
    expect(complete({ profile: "delivery" })).toEqual({ ok: true });

    const partialGate = composeSeatBindingCoverageGate({
      namePrefix: NAME_PREFIX,
      loadProfiles: () => ({ ok: true, profiles: partial() }),
      readCheckoutAgents: () => ({ ok: true, agents: checkoutAgents() }),
    });
    const refused = partialGate({ profile: "delivery" });
    expect(refused.ok).toBe(false);
    if (refused.ok) return;
    expect(refused.summary).toBe(
      "profile delivery does not bind seat editor (23/24 seats bound; unbound: editor)",
    );
  }, 30_000);

  test("the composed gate resolves the one set through the recorded callback", () => {
    const resolved: string[] = [];
    const gate = composeSeatBindingCoverageGate({
      namePrefix: NAME_PREFIX,
      loadProfiles: () => ({ ok: true, profiles: readProfiles(ROOT) }),
      readCheckoutAgents: () => ({ ok: true, agents: checkoutAgents() }),
      onResolved: (set) => resolved.push(set.profile),
    });
    expect(gate({ profile: "delivery" })).toEqual({ ok: true });
    expect(resolved).toEqual(["delivery"]);
    // A refusal never records a set.
    const refusing = composeSeatBindingCoverageGate({
      namePrefix: NAME_PREFIX,
      loadProfiles: () => ({ ok: true, profiles: partial() }),
      readCheckoutAgents: () => ({ ok: true, agents: checkoutAgents() }),
      onResolved: (set) => resolved.push(set.profile),
    });
    refusing({ profile: "delivery" });
    expect(resolved).toEqual(["delivery"]);
  }, 30_000);

  test("the gate resolves the set with the selection's substitution-applied models", () => {
    const seatModels = { pm: "zai-coding-plan/glm-5.4" };
    let resolved: ReturnType<typeof resolveSeatBindingSet> | undefined;
    const gate = composeSeatBindingCoverageGate({
      namePrefix: NAME_PREFIX,
      loadProfiles: () => ({ ok: true, profiles: readProfiles(ROOT) }),
      readCheckoutAgents: () => ({ ok: true, agents: checkoutAgents() }),
      readSeatModels: () => seatModels,
      onResolved: (set) => {
        resolved = set;
      },
    });
    expect(gate({ profile: "delivery" })).toEqual({ ok: true });
    const pm = resolved?.entries.find((entry) => entry.agent === "pm");
    // The declared pm seat model differs, so the map is what supplies the value.
    expect(pm?.model).toBe("zai-coding-plan/glm-5.4");
  }, 30_000);

  test("a rejected configuration refuses before any roster or set is computed", () => {
    let read = false;
    const gate = composeSeatBindingCoverageGate({
      namePrefix: NAME_PREFIX,
      loadProfiles: () => ({
        ok: false,
        summary: "provider configuration rejected (config.value.invalid)",
      }),
      readCheckoutAgents: () => {
        read = true;
        return { ok: true, agents: [] };
      },
    });
    expect(gate({ profile: "delivery" })).toEqual({
      ok: false,
      summary: "provider configuration rejected (config.value.invalid)",
    });
    expect(read).toBe(false);
  }, 30_000);

  test("the checkout's third source is what makes an omitted seat visible", () => {
    // A two-seat profile over an EMPTY checkout source is a complete roster of
    // its own two seats, so the gate admits: the omission is invisible.
    const withoutCheckout = composeSeatBindingCoverageGate({
      namePrefix: NAME_PREFIX,
      loadProfiles: () => ({ ok: true, profiles: twoSeats() }),
      readCheckoutAgents: () => ({ ok: true, agents: [] }),
    });
    expect(withoutCheckout({ profile: "delivery" })).toEqual({ ok: true });

    // With the checkout's definitions the same profile refuses by name (DEC-17).
    const withCheckout = composeSeatBindingCoverageGate({
      namePrefix: NAME_PREFIX,
      loadProfiles: () => ({ ok: true, profiles: twoSeats() }),
      readCheckoutAgents: () => ({ ok: true, agents: checkoutAgents() }),
    });
    const outcome = withCheckout({ profile: "delivery" });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.summary).toContain("unbound:");
    expect(outcome.summary).toContain("bootstrapper");
  }, 30_000);

  test("a missing agent directory is an empty source; an unreadable one refuses", () => {
    const root = mkdtempSync(join(TMP, "gh422-gate-roster-"));
    try {
      expect(readCheckoutSeatAgents(join(root, ".opencode/agents"))).toEqual({
        ok: true,
        agents: [],
      });
      mkdirSync(join(root, ".opencode/agents"), { recursive: true });
      const unreadable = readCheckoutSeatAgents(join(root, ".opencode/agents"), () => {
        throw new Error("EACCES");
      });
      expect(unreadable).toEqual({
        ok: false,
        summary: "the checkout's agent definitions could not be read",
      });
      const gate = composeSeatBindingCoverageGate({
        namePrefix: NAME_PREFIX,
        loadProfiles: () => ({ ok: true, profiles: readProfiles(ROOT) }),
        readCheckoutAgents: () => unreadable,
      });
      expect(gate({ profile: "delivery" })).toEqual({
        ok: false,
        summary: "the checkout's agent definitions could not be read",
      });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);
});

describe("TC-SEATB-ADMIT-002 the given is reachable and the single-seat arm admits", () => {
  test("the delivered rule lends the first seat while the binding reads unbound", () => {
    const config = partial();
    const delivery = config.profiles.delivery;
    if (delivery === undefined) throw new Error("the delivery profile is absent");
    expect(targetSeatName(delivery, "editor")).toBe(Object.keys(delivery.seats).sort()[0]);
    expect(bindingSeatName(delivery, "editor")).toBeUndefined();
  }, 30_000);

  test("a single-seat profile binds every roster agent and is admitted", async () => {
    const gate = gateFor(singleSeat(), checkoutAgents());
    expect(gate.coverage.unbound).toEqual([]);
    const run = await dispatch(gate.port);
    // It passes the gate and reaches the sentinel harness admission.
    expect(run.observed.claims).toBe(0);
    if (!run.result.ok) expect(run.result.error.code).toBe("stop-after-gate");
  }, 30_000);

  test("a complete profile is admitted and reaches the preflight", async () => {
    const gate = gateFor(readProfiles(ROOT), ["bootstrapper", "ceo", "coder", "editor", "runner"]);
    expect(gate.coverage.unbound).toEqual([]);
    const run = await dispatch(gate.port);
    if (!run.result.ok) expect(run.result.error.code).toBe("stop-after-gate");
  }, 30_000);
});

describe("TC-SEATB-ADMIT-004 the checkout source", () => {
  test("an agent definition no profile binds is refused by name at 24/25", async () => {
    const agents = [...checkoutAgents(), "architect"];
    const gate = gateFor(readProfiles(ROOT), agents);
    expect(gate.coverage.required).toBe(25);
    expect(gate.coverage.bound).toBe(24);
    expect(gate.coverage.unbound).toEqual(["architect"]);
    const run = await dispatch(gate.port);
    expect(run.result.ok).toBe(false);
    if (run.result.ok) return;
    expect(run.result.error.summary).toBe(
      "profile delivery does not bind seat architect (24/25 seats bound; unbound: architect)",
    );
  }, 30_000);

  test("a configuration-only roster would read 24/24 and admit", () => {
    const configOnly = ["bootstrapper", "ceo", "coder", "editor", "runner"];
    const gate = gateFor(readProfiles(ROOT), configOnly);
    expect(gate.coverage.bound).toBe(24);
    expect(gate.coverage.required).toBe(24);
    expect(gate.coverage.unbound).toEqual([]);
  }, 30_000);

  test("the union is not an intersection: a removed definition keeps its seat", () => {
    const agents = checkoutAgents().filter((agent) => agent !== "editor");
    const gate = gateFor(readProfiles(ROOT), agents);
    expect(gate.coverage.unbound).toEqual([]);
    expect(gate.set.entries.find((entry) => entry.agent === "editor")?.seat).toBe("editor");
  }, 30_000);

  test("a non-roster agent is not refused at admission", () => {
    const gate = gateFor(readProfiles(ROOT), checkoutAgents());
    // `general` is in no roster source here (the composition's checkout list does
    // not carry it), so it is not refused; the pivot detects it `unbound` instead
    // (RSK-11, the stated limit).
    expect(gate.set.entries.some((entry) => entry.agent === "general")).toBe(false);
    expect(gate.coverage.unbound).toEqual([]);
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* TC-SEATB-ADMIT-001 step 8 — the composed path supplies and reaches the gate */
/* ------------------------------------------------------------------------- */

type ComposedRun = {
  readonly exit: number;
  readonly code: string | undefined;
  readonly summary: string | undefined;
};

/**
 * The production composition over a SCRATCH checkout: the committed profile
 * document with every profile but `delivery` removed, and (when asked) the
 * `editor` seat removed from it. The lane's own worktree supplies the agent
 * definitions, so the checkout source is what makes `editor` visible.
 */
const composedCheckout = (input: {
  readonly label: string;
  readonly omitEditorSeat: boolean;
  readonly editorDefinition: boolean;
}): { readonly root: string; readonly home: string; readonly checkout: string } => {
  mkdirSync(TMP, { recursive: true });
  const root = mkdtempSync(join(TMP, `gh422-composed-${input.label}-`));
  const home = join(root, "home");
  const checkout = join(root, "checkout");
  mkdirSync(home, { recursive: true });
  mkdirSync(checkout, { recursive: true });
  execFileSync("git", ["init", "--quiet", checkout]);
  execFileSync("git", [
    "-C",
    checkout,
    "remote",
    "add",
    "origin",
    "https://github.com/owner/repo.git",
  ]);
  mkdirSync(join(checkout, ".jaiship"), { recursive: true });
  const document = parseYaml(readFileSync(join(ROOT, ".jaiship/config.yaml"), "utf8")) as {
    provider: {
      profiles: {
        profiles: Record<string, { seats: Record<string, unknown> }>;
        preferenceChain: { base: string; fallbacks: readonly string[] };
      };
    };
  };
  const delivery = document.provider.profiles.profiles.delivery;
  if (delivery === undefined) throw new Error("the delivery profile is absent");
  if (input.omitEditorSeat) delete delivery.seats.editor;
  document.provider.profiles.profiles = { delivery };
  document.provider.profiles.preferenceChain = {
    base: document.provider.profiles.preferenceChain.base,
    fallbacks: [],
  };
  writeFileSync(join(checkout, ".jaiship/config.yaml"), stringifyYaml(document));
  if (input.editorDefinition) {
    mkdirSync(join(checkout, ".opencode/agents"), { recursive: true });
    writeFileSync(
      join(checkout, ".opencode/agents/editor.md"),
      "---\ndescription: editor\nmode: all\n---\n",
    );
  }
  return { root, home, checkout };
};

const runComposedDispatch = async (input: {
  readonly home: string;
  readonly checkout: string;
  readonly composition?: typeof createProductionComposer;
}): Promise<ComposedRun> => {
  const stdout = bufferSink();
  const stderr = bufferSink();
  const environment = {
    HOME: input.home,
    PATH: process.env.PATH ?? "/usr/bin:/bin",
    GITHUB_TOKEN: "synthetic-gh541-github-token",
  };
  const composeProgram = (input.composition ?? createProductionComposer)({
    environment,
    cwd: input.checkout,
    homeDirectory: input.home,
    workingName: "jaiship",
    processId: process.pid,
    // The composition clock is injected so provider peak windows never depend
    // on the wall clock; it matches the entrypoint clock below.
    clock: {
      nowMs: () => Date.parse("2026-12-01T00:00:00Z"),
      nowIso: () => "2026-12-01T00:00:00.000Z",
    },
    harnessVersionProbe: async () => ({ status: "answered" as const, stdout: "opencode v2.3.2" }),
    dispatchDelay: async () => {},
    harnessSpawnRunner: async () => ({
      stdout: "[]",
      stderr: "",
      status: 0,
      timedOut: false,
    }),
    // GH-420: admission refreshes fresh quota observations before nomination;
    // supply clear, deterministic observations so the seat-binding gate is reached.
    credentials: {
      resolve: () => ({ ok: true as const, material: { value: "synthetic-provider-key" } }),
    },
    providerQuotaTransport: {
      send: async (request) => ({
        status: 200,
        bodyText: request.endpoint.includes("deepseek")
          ? JSON.stringify({
              is_available: true,
              balance_infos: [
                {
                  currency: "USD",
                  total_balance: "100.00",
                  granted_balance: "0.00",
                  topped_up_balance: "100.00",
                },
              ],
            })
          : JSON.stringify({
              code: 200,
              success: true,
              data: {
                limits: [
                  {
                    type: "TOKENS_LIMIT",
                    unit: "tokens",
                    number: 1000,
                    percentage: 10,
                    nextResetTime: Date.parse("2027-01-01T00:00:00Z"),
                  },
                ],
              },
            }),
      }),
    },
  });
  const exit = await runEntrypoint(["dispatch", "GH-422", "--json"], {
    streams: { stdout, stderr },
    environment,
    configuredWorkingName: "jaiship",
    composeProgram,
    clock: { now: () => Date.parse("2026-12-01T00:00:00Z") },
    newRunId: () => "run-composed-gate",
  });
  let envelope: { error?: { code?: string; summary?: string } } | undefined;
  try {
    envelope = JSON.parse(stdout.value) as { error?: { code?: string; summary?: string } };
  } catch {
    envelope = undefined;
  }
  return { exit, code: envelope?.error?.code, summary: envelope?.error?.summary };
};

/**
 * Load a MUTANT copy of `production.ts` with every relative specifier rewritten
 * to an absolute `.ts` path, so the composer under test is the delivered one
 * with exactly the named edit. This is the removal control: the same scratch
 * checkout and the same document, with the injection deleted.
 */
const mutantComposer = async (
  label: string,
  mutate: (source: string) => string,
): Promise<typeof createProductionComposer> => {
  const stamp = `${label}-${String(Date.now())}-${Math.random().toString(16).slice(2)}`;
  const dir = join(TMP, "mutants", `gh422-production-${stamp}`);
  mkdirSync(dir, { recursive: true });
  const source = readFileSync(join(ROOT, "packages/cli/src/production.ts"), "utf8");
  const rewritten = source.replace(
    /(from\s*|import\s*\(\s*)["'](\.[^"']+)["']/gu,
    (_match, prefix: string, specifier: string) =>
      `${prefix}${JSON.stringify(join(ROOT, "packages/cli/src", specifier.replace(/\.js$/u, ".ts")))}`,
  );
  if (/from\s*["']\./u.test(rewritten)) {
    throw new Error("the production copy still carries a relative import");
  }
  const file = join(dir, "production.ts");
  writeFileSync(file, mutate(rewritten));
  const module = (await import(`${file}?mutant=${stamp}`)) as {
    createProductionComposer: typeof createProductionComposer;
  };
  return module.createProductionComposer;
};

describe("TC-SEATB-ADMIT-001 step 8 the composed dispatch supplies the gate", () => {
  test("the production composer reaches the coverage gate and refuses the partial document", async () => {
    const scratch = composedCheckout({
      label: "refuse",
      omitEditorSeat: true,
      editorDefinition: true,
    });
    try {
      const run = await runComposedDispatch(scratch);
      expect(run.exit).toBe(1);
      expect(run.code).toBe("provider.profile.invalid");
      expect(run.summary).toBe(
        "profile delivery does not bind seat editor (23/24 seats bound; unbound: editor)",
      );
    } finally {
      rmSync(scratch.root, { recursive: true, force: true });
    }
  }, 30_000);

  test("the checkout source flips the outcome: the same composition admits without it", async () => {
    const scratch = composedCheckout({
      label: "admit",
      omitEditorSeat: true,
      editorDefinition: false,
    });
    try {
      const run = await runComposedDispatch(scratch);
      // The roster without the checkout definition is the profile's own 24
      // seats, so the coverage gate admits and the run continues to a later
      // seam — never the coverage refusal.
      expect(run.code).not.toBe("provider.profile.invalid");
      expect(run.summary ?? "").not.toContain("does not bind seat");
    } finally {
      rmSync(scratch.root, { recursive: true, force: true });
    }
  }, 30_000);
});

describe("TC-SEATB-ADMIT-001 step 8 the gate's removal changes the outcome", () => {
  test("a composer with the injection deleted no longer refuses the partial document", async () => {
    const scratch = composedCheckout({
      label: "removed",
      omitEditorSeat: true,
      editorDefinition: true,
    });
    try {
      const composition = await mutantComposer("seat-gate-removed", (source) => {
        const marker = "      seatBindingCoverage: seatBindingCoverageGate,\n";
        if (!source.includes(marker)) throw new Error("the gate injection marker is absent");
        return source.replace(marker, "      seatBindingCoverage: undefined,\n");
      });
      const run = await runComposedDispatch({ ...scratch, composition });
      // The same checkout, document and workspace; only the injection is gone.
      expect(run.code).not.toBe("provider.profile.invalid");
      expect(run.summary ?? "").not.toContain("does not bind seat");
    } finally {
      rmSync(scratch.root, { recursive: true, force: true });
    }
  }, 30_000);
});

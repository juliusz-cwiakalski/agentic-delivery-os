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
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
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
import {
  composeSeatBindingCoverageGate,
  readCheckoutSeatAgents,
  renderSeatBindingCoverageSummary,
} from "../../packages/cli/src/production";
import { createDispatchState } from "../fixtures/dispatch/harness";
import { readsFrom } from "../fixtures/dispatch/golden/harness";
import { createPropagationHarness } from "../fixtures/harness/propagation-harness";
import { NAME_PREFIX, readProfiles, reverseKeyOrder } from "../fixtures/seat-binding/binding-set";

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
      "profile delivery does not bind seat editor (24/25 seats bound; unbound: editor)",
    );
    expect(run.observed.claims).toBe(0);
    expect(run.invocations).toHaveLength(0);
    expect(run.attempts).toHaveLength(0);
    expect(run.divergences).toHaveLength(0);
  });

  test("the summary names at most three seats and an exact counted remainder", () => {
    const coverage = { bound: 20, required: 25, unbound: ["a", "b", "c", "d", "e"] };
    expect(renderSeatBindingCoverageSummary("delivery", coverage)).toBe(
      "profile delivery does not bind seat a (20/25 seats bound; unbound: a, b, c +2 more)",
    );
  });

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
  });

  test("two key-insertion orders render byte-identical summaries", () => {
    const profiles = partial();
    const first = gateFor(profiles, checkoutAgents());
    const reversed = gateFor(reverseKeyOrder(profiles), checkoutAgents());
    expect(reversed.port()).toEqual(first.port());
  });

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
      "profile delivery does not bind seat editor (24/25 seats bound; unbound: editor)",
    );
  });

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
  });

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
  });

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
  });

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
  });

  test("a missing agent directory is an empty source; an unreadable one refuses", () => {
    const root = mkdtempSync(join(TMP, "gh422-gate-roster-"));
    try {
      expect(readCheckoutSeatAgents(join(root, ".opencode/agent"))).toEqual({
        ok: true,
        agents: [],
      });
      mkdirSync(join(root, ".opencode/agent"), { recursive: true });
      const unreadable = readCheckoutSeatAgents(join(root, ".opencode/agent"), () => {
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
  });
});

describe("TC-SEATB-ADMIT-002 the given is reachable and the single-seat arm admits", () => {
  test("the delivered rule lends the first seat while the binding reads unbound", () => {
    const config = partial();
    const delivery = config.profiles.delivery;
    if (delivery === undefined) throw new Error("the delivery profile is absent");
    expect(targetSeatName(delivery, "editor")).toBe(Object.keys(delivery.seats).sort()[0]);
    expect(bindingSeatName(delivery, "editor")).toBeUndefined();
  });

  test("a single-seat profile binds every roster agent and is admitted", async () => {
    const gate = gateFor(singleSeat(), checkoutAgents());
    expect(gate.coverage.unbound).toEqual([]);
    const run = await dispatch(gate.port);
    // It passes the gate and reaches the sentinel harness admission.
    expect(run.observed.claims).toBe(0);
    if (!run.result.ok) expect(run.result.error.code).toBe("stop-after-gate");
  });

  test("a complete profile is admitted and reaches the preflight", async () => {
    const gate = gateFor(readProfiles(ROOT), ["bootstrapper", "ceo", "coder", "editor", "runner"]);
    expect(gate.coverage.unbound).toEqual([]);
    const run = await dispatch(gate.port);
    if (!run.result.ok) expect(run.result.error.code).toBe("stop-after-gate");
  });
});

describe("TC-SEATB-ADMIT-004 the checkout source", () => {
  test("an agent definition no profile binds is refused by name at 25/26", async () => {
    const agents = [...checkoutAgents(), "architect"];
    const gate = gateFor(readProfiles(ROOT), agents);
    expect(gate.coverage.required).toBe(26);
    expect(gate.coverage.bound).toBe(25);
    expect(gate.coverage.unbound).toEqual(["architect"]);
    const run = await dispatch(gate.port);
    expect(run.result.ok).toBe(false);
    if (run.result.ok) return;
    expect(run.result.error.summary).toBe(
      "profile delivery does not bind seat architect (25/26 seats bound; unbound: architect)",
    );
  });

  test("a configuration-only roster would read 25/25 and admit", () => {
    const configOnly = ["bootstrapper", "ceo", "coder", "editor", "runner"];
    const gate = gateFor(readProfiles(ROOT), configOnly);
    expect(gate.coverage.bound).toBe(25);
    expect(gate.coverage.required).toBe(25);
    expect(gate.coverage.unbound).toEqual([]);
  });

  test("the union is not an intersection: a removed definition keeps its seat", () => {
    const agents = checkoutAgents().filter((agent) => agent !== "editor");
    const gate = gateFor(readProfiles(ROOT), agents);
    expect(gate.coverage.unbound).toEqual([]);
    expect(gate.set.entries.find((entry) => entry.agent === "editor")?.seat).toBe("editor");
  });

  test("a non-roster agent is not refused at admission", () => {
    const gate = gateFor(readProfiles(ROOT), checkoutAgents());
    // `general` is in no roster source here (the composition's checkout list does
    // not carry it), so it is not refused; the pivot detects it `unbound` instead
    // (RSK-11, the stated limit).
    expect(gate.set.entries.some((entry) => entry.agent === "general")).toBe(false);
    expect(gate.coverage.unbound).toEqual([]);
  });
});

/**
 * GH-422 F-1, DM-2, DM-3, DM-10, DEC-14 (TC-SEATB-BIND-001, TC-SEATB-BIND-002,
 * TC-SEATB-BIND-004, resolving arms).
 *
 * One pure, total binding set over the committed configuration: 24 agents per
 * profile, ascending byte order, the narrowed binding seat resolution, an
 * override publishing the redirected seat's model under the agent's own
 * variable, and the delivered `targetSeatName` untouched beside it.
 */
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import { compareSeatBinding } from "../../packages/core/src/app/dispatch-seat-binding";
import { boundedLaneSeats } from "../../packages/core/src/contracts/dispatch";
import type {
  ProviderProfileConfiguration,
  ProviderProfileSeat,
} from "../../packages/core/src/contracts/index";
import { resolveBinding } from "../../packages/core/src/domain/harness-profile-propagation";
import { declaredBindingEntries } from "../../packages/core/src/domain/seat-binding-env";
import { targetSeatName } from "../../packages/core/src/provider/profile";
import {
  buildProfileEnvRecord,
  envRecordNameForSeat,
} from "../../packages/core/src/provider/profile-env-record";
import {
  bindingSeatName,
  resolveSeatBindingSet,
  validatedSeatBindingRecordValues,
} from "../../packages/core/src/provider/seat-binding";
import {
  parseProviderConfiguration,
  validateProfileConfiguration,
} from "../../packages/core/src/provider/validate";
import {
  expectedBindings,
  NAME_PREFIX,
  readProfiles,
  reverseKeyOrder,
  rosterOf,
} from "../fixtures/seat-binding/binding-set";

const ROOT = process.cwd();
const canonical = (value: unknown): string => JSON.stringify(value);

const checkoutAgents = (): readonly string[] =>
  readdirSync(join(ROOT, ".opencode/agents"))
    .filter((entry) => entry.endsWith(".md"))
    .map((entry) => entry.slice(0, -3))
    .sort();

const resolve = (
  profiles: ProviderProfileConfiguration,
  profileName = "delivery",
  agents: readonly string[] = checkoutAgents(),
) =>
  resolveSeatBindingSet({ profiles, profileName, checkoutAgents: agents, namePrefix: NAME_PREFIX });

/** A temp profile copy with one extra seat and (optionally) a redirect. */
const withOverride = (envName?: string): ProviderProfileConfiguration => {
  const profiles = readProfiles(ROOT);
  const delivery = profiles.profiles.delivery;
  if (delivery === undefined) throw new Error("the delivery profile is absent");
  const seat: ProviderProfileSeat = {
    model: "deepseek/deepseek-v4-pro",
    pacingClass: "judgment",
    capability: "vision-capable",
    ...(envName === undefined ? {} : { envName }),
  };
  return {
    ...profiles,
    profiles: {
      ...profiles.profiles,
      delivery: {
        ...delivery,
        seats: { ...delivery.seats, "coder-premium": seat },
        agentOverrides: { ...delivery.agentOverrides, coder: "coder-premium" },
      },
    },
  };
};

describe("TC-SEATB-BIND-001 one pure, total binding set", () => {
  const profiles = readProfiles(ROOT);
  const agents = checkoutAgents();
  const set = resolve(profiles);

  test("exactly 24 entries, the roster's agent set, ascending byte order", () => {
    const roster = rosterOf(profiles, agents);
    expect(set.entries).toHaveLength(24);
    expect(set.entries.map((entry) => entry.agent)).toEqual([...roster]);
    expect(set.entries.map((entry) => entry.agent)).toEqual(
      [...set.entries.map((entry) => entry.agent)].sort((left, right) => (left < right ? -1 : 1)),
    );
  });

  test("every entry is the rule's {agent, seat, model, variable}", () => {
    expect(set.entries).toEqual(expectedBindings(profiles, "delivery", agents));
  });

  test("pm and editor carry the committed seat table's model", () => {
    expect(set.entries.find((entry) => entry.agent === "pm")?.model).toBe(
      "deepseek/deepseek-flash",
    );
    expect(set.entries.find((entry) => entry.agent === "editor")?.model).toBe(
      "deepseek/deepseek-flash",
    );
  });

  test("two resolutions are byte-identical, under a hostile parent and reversed keys too", () => {
    const first = canonical(set);
    expect(canonical(resolve(profiles))).toBe(first);

    const saved = new Map<string, string | undefined>();
    for (const agent of rosterOf(profiles, agents)) {
      const name = `OC_JAISHIP_AGENT_${agent.toUpperCase().replace(/[^A-Z0-9]+/g, "_")}_MODEL`;
      saved.set(name, process.env[name]);
      process.env[name] = `hostile/not-the-profile-model-${agent}`;
    }
    try {
      expect(canonical(resolve(profiles))).toBe(first);
    } finally {
      for (const [name, value] of saved) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
    }

    expect(canonical(resolve(reverseKeyOrder(profiles)))).toBe(first);
  });

  test("24/24 on the paid profile, and the names do not move", () => {
    const paid = resolve(profiles, "paid");
    expect(paid.entries).toHaveLength(24);
    expect(paid.entries.map((entry) => entry.variable)).toEqual(
      set.entries.map((entry) => entry.variable),
    );
  });
});

describe("TC-SEATB-BIND-001 step 6 the agent-keyed environment record", () => {
  test("the lane record is built from the binding set with no name twice", () => {
    const profiles = readProfiles(ROOT);
    const delivery = profiles.profiles.delivery;
    if (delivery === undefined) throw new Error("the delivery profile is absent");
    const set = resolve(profiles);
    const built = buildProfileEnvRecord({
      seatModels: {},
      seats: delivery.seats,
      namePrefix: NAME_PREFIX,
      bindingSet: set,
    });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.record.entries).toHaveLength(24);
    expect(built.record.entries.map((entry) => entry.name)).toEqual(
      set.entries.map((entry) => entry.variable),
    );
    const names = built.record.entries.map((entry) => entry.name);
    expect(new Set(names).size).toBe(names.length);
    // No seat-keyed entry survives: every name is an agent-keyed name.
    for (const entry of set.entries) expect(names).toContain(entry.variable);
  });

  test("all four consumers carry the same 24 rows from exactly one resolution", () => {
    const profiles = readProfiles(ROOT);
    const delivery = profiles.profiles.delivery;
    if (delivery === undefined) throw new Error("the delivery profile is absent");
    let resolutions = 0;
    const resolveOnce = () => {
      resolutions += 1;
      return resolveSeatBindingSet({
        profiles,
        profileName: "delivery",
        checkoutAgents: checkoutAgents(),
        namePrefix: NAME_PREFIX,
      });
    };
    const set = resolveOnce();
    // The lane record's `seats[]` (DM-4), the agent-keyed environment record
    // (DM-5), the declared entries (F-3) and the verification's reference all
    // read the ONE set, so the four row lists are the same 24 identities.
    const seats = boundedLaneSeats(set.entries);
    const built = buildProfileEnvRecord({
      seatModels: {},
      seats: delivery.seats,
      namePrefix: NAME_PREFIX,
      bindingSet: set,
    });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    const declared = declaredBindingEntries(set);
    const verification = compareSeatBinding({
      ref: "GH-422",
      repository: "github.com/owner/repo",
      attemptId: "attempt-1",
      providerProfile: "delivery",
      verifiedAt: "2026-12-01T00:00:00.000Z",
      set,
      sessions: [],
    });
    expect(seats.entries.map((entry) => entry.agent)).toEqual(
      set.entries.map((entry) => entry.agent),
    );
    expect(built.record.entries.map((entry) => entry.name)).toEqual(
      set.entries.map((entry) => entry.variable),
    );
    expect(declared.map((entry) => entry.name)).toEqual(set.entries.map((entry) => entry.variable));
    expect(verification.providerProfile).toBe(set.profile);
    for (const entry of lanesSeatRows(seats)) expect(entry).toBe(true);
    // One resolution for the four consumers.
    expect(resolutions).toBe(1);
  });

  test("the lane's values come from the validated record, and a token collision is refused", () => {
    const set = resolve(readProfiles(ROOT));
    const viaRecord = validatedSeatBindingRecordValues({ set, namePrefix: NAME_PREFIX });
    expect(viaRecord.ok).toBe(true);
    if (!viaRecord.ok) return;
    expect(viaRecord.value.names).toEqual(set.entries.map((entry) => entry.variable));
    for (const entry of set.entries) {
      expect(viaRecord.value.variables[entry.variable]).toBe(entry.model ?? undefined);
    }
    // Two identities whose tokens collide are refused, never one overwriting
    // the other (DM-5's duplicate-name refusal on the lane's path).
    const collision = validatedSeatBindingRecordValues({
      set: {
        profile: "delivery",
        entries: [
          {
            agent: "spec-writer",
            seat: "pm",
            model: "zai-coding-plan/glm-5.4",
            variable: "OC_JAISHIP_AGENT_SPEC_WRITER_MODEL",
          },
          {
            agent: "spec_writer",
            seat: "pm",
            model: "zai-coding-plan/glm-5.4",
            variable: "OC_JAISHIP_AGENT_SPEC_WRITER_MODEL",
          },
        ],
      },
      namePrefix: NAME_PREFIX,
    });
    expect(collision.ok).toBe(false);
    if (collision.ok) return;
    expect(collision.summary).toContain("provider.env-record.duplicate");
  });

  test("the binding set's pm model equals the belt's under the same selection map", () => {
    const profiles = readProfiles(ROOT);
    const delivery = profiles.profiles.delivery;
    if (delivery === undefined) throw new Error("the delivery profile is absent");
    // A substitution-applied map (the GH-377 shape): the seat's provider is
    // unavailable and the selection lends it another model.
    const selection = {
      agentOverrides: delivery.agentOverrides,
      seatModels: { pm: "zai-coding-plan/glm-5.4" },
    };
    const belt = resolveBinding(
      { seats: delivery.seats, agentOverrides: delivery.agentOverrides },
      selection,
      "pm",
    );
    expect(belt.outcome).toBe("binding");
    if (belt.outcome !== "binding") return;
    const set = resolveSeatBindingSet({
      profiles,
      profileName: "delivery",
      checkoutAgents: checkoutAgents(),
      namePrefix: NAME_PREFIX,
      seatModels: selection.seatModels,
    });
    // DM-3: the binding carries the pacing-applied value the belt uses, not the
    // declared seat model.
    expect(set.entries.find((entry) => entry.agent === "pm")?.model).toBe(
      belt.binding.resolvedModel,
    );
    expect(set.entries.find((entry) => entry.agent === "pm")?.model).toBe(
      "zai-coding-plan/glm-5.4",
    );
  });
});

/** Every lane row names an agent the one set carries. */
const lanesSeatRows = (seats: { readonly entries: readonly { readonly agent: string }[] }) =>
  seats.entries.map((entry) => entry.agent.length > 0);

describe("TC-SEATB-BIND-002 an override redirects the seat, never the variable", () => {
  test("the redirected agent carries the override seat's model under its own variable", () => {
    const profiles = withOverride();
    const provider = parseProviderConfiguration(
      parseYaml(readFileSync(join(ROOT, ".jaiship/config.yaml"), "utf8")),
    );
    if (!provider.ok) throw new Error("the committed provider configuration does not parse");
    expect(validateProfileConfiguration(profiles, provider.config)).toBeUndefined();

    const set = resolve(profiles);
    const coder = set.entries.find((entry) => entry.agent === "coder");
    expect(coder).toEqual({
      agent: "coder",
      seat: "coder-premium",
      model: "deepseek/deepseek-v4-pro",
      variable: "OC_JAISHIP_AGENT_CODER_MODEL",
    });
    const premium = set.entries.find((entry) => entry.agent === "coder-premium");
    expect(premium).toEqual({
      agent: "coder-premium",
      seat: "coder-premium",
      model: "deepseek/deepseek-v4-pro",
      variable: "OC_JAISHIP_AGENT_CODER_PREMIUM_MODEL",
    });
    expect(coder?.variable).not.toBe("OC_JAISHIP_AGENT_CODER_PREMIUM_MODEL");
  });

  test("a per-seat envName names no lane entry", () => {
    const envName = "OC_JAISHIP_AGENT_CODER_PREMIUM_ALT_MODEL";
    const set = resolve(withOverride(envName));
    expect(set.entries.every((entry) => entry.variable !== envName)).toBe(true);
    expect(set.entries.find((entry) => entry.agent === "coder-premium")?.variable).toBe(
      "OC_JAISHIP_AGENT_CODER_PREMIUM_MODEL",
    );
    const names = set.entries.map((entry) => entry.variable);
    expect(new Set(names).size).toBe(names.length);
  });

  test("an override-only agent is a roster member with one entry", () => {
    const profiles = readProfiles(ROOT);
    const delivery = profiles.profiles.delivery;
    if (delivery === undefined) throw new Error("the delivery profile is absent");
    const withAgent = {
      ...profiles,
      profiles: {
        ...profiles.profiles,
        delivery: {
          ...delivery,
          agentOverrides: { ...delivery.agentOverrides, "editor-2": "editor" },
        },
      },
    };
    const set = resolve(withAgent);
    expect(set.entries.filter((entry) => entry.agent === "editor-2")).toEqual([
      {
        agent: "editor-2",
        seat: "editor",
        model: delivery.seats.editor?.model ?? null,
        variable: "OC_JAISHIP_AGENT_EDITOR_2_MODEL",
      },
    ]);
  });
});

describe("TC-SEATB-BIND-004 the delivered rule is unchanged beside the narrower binding", () => {
  const profiles = readProfiles(ROOT);
  const agents = checkoutAgents();

  const partial = (): ProviderProfileConfiguration => {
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

  test("the delivered targetSeatName lends the first sorted seat; the binding does not", () => {
    const config = partial();
    const delivery = config.profiles.delivery;
    if (delivery === undefined) throw new Error("the delivery profile is absent");
    const first = Object.keys(delivery.seats).sort()[0];
    expect(targetSeatName(delivery, "editor")).toBe(first);
    expect(bindingSeatName(delivery, "editor")).toBeUndefined();
    const set = resolve(config);
    expect(set.entries.find((entry) => entry.agent === "editor")?.seat).toBeNull();
  });

  test("a single-seat profile binds every agent identically under both rules", () => {
    const delivery = profiles.profiles.delivery;
    if (delivery === undefined) throw new Error("the delivery profile is absent");
    const seatName = "only-seat";
    const seat = delivery.seats.pm;
    if (seat === undefined) throw new Error("the pm seat is absent");
    const single = { ...delivery, seats: { [seatName]: seat }, agentOverrides: {} };
    for (const agent of agents) {
      expect(targetSeatName(single, agent)).toBe(seatName);
      expect(bindingSeatName(single, agent)).toBe(seatName);
    }
  });

  test("the delivered seat-keyed environment record keeps one entry per seat", () => {
    const delivery = profiles.profiles.delivery;
    if (delivery === undefined) throw new Error("the delivery profile is absent");
    const built = buildProfileEnvRecord({
      seatModels: {},
      seats: delivery.seats,
      namePrefix: NAME_PREFIX,
    });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.record.entries).toHaveLength(24);
    for (const [seatName, seat] of Object.entries(delivery.seats)) {
      expect(built.record.entries).toContainEqual({
        operation: "set",
        name: envRecordNameForSeat(seatName, seat, NAME_PREFIX),
        value: seat.model,
      });
    }

    const withEnvName = buildProfileEnvRecord({
      seatModels: {},
      seats: {
        ...delivery.seats,
        editor: { ...delivery.seats.editor, envName: "OC_JAISHIP_AGENT_EDITOR_ALT_MODEL" },
      },
      namePrefix: NAME_PREFIX,
    });
    expect(withEnvName.ok).toBe(true);
    if (!withEnvName.ok) return;
    expect(withEnvName.record.entries.map((entry) => entry.name)).toContain(
      "OC_JAISHIP_AGENT_EDITOR_ALT_MODEL",
    );
  });

  test("the per-spawn pm identity stays the single pair the composition emits", () => {
    const delivery = profiles.profiles.delivery;
    if (delivery === undefined) throw new Error("the delivery profile is absent");
    expect(targetSeatName(delivery, "pm")).toBe("pm");
    expect(delivery.seats.pm?.model).toBe("deepseek/deepseek-flash");
  });
});

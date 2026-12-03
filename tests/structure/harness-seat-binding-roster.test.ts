/**
 * GH-422 F-1, DM-10, DEC-17 (TC-SEATB-BIND-003).
 *
 * The roster is the union of the configuration's declared seats, every
 * `agentOverrides` key and the checkout's agent definitions, injected as a
 * sorted list, so an agent definition no profile binds is in the roster and
 * unbound rather than invisible. The resolution reads no filesystem of its own.
 */
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  resolveSeatBindingSet,
  seatBindingRoster,
} from "../../packages/core/src/provider/seat-binding";
import { NAME_PREFIX, readProfiles, rosterOf } from "../fixtures/seat-binding/binding-set";

const ROOT = process.cwd();

const checkoutIdentities = (): readonly string[] =>
  readdirSync(join(ROOT, ".opencode/agents"))
    .filter((entry) => entry.endsWith(".md"))
    .map((entry) => entry.slice(0, -3))
    .sort();

const canonical = (value: unknown): string => JSON.stringify(value);

describe("TC-SEATB-BIND-003 the three-source roster", () => {
  test("the injected list is the checkout's own definition set", () => {
    const injected = checkoutIdentities();
    const fromDirectory = readdirSync(join(ROOT, ".opencode/agents"))
      .filter((entry) => entry.endsWith(".md"))
      .map((entry) => entry.slice(0, -3));
    expect([...injected].sort()).toEqual([...fromDirectory].sort());
    expect(injected.length).toBe(25);
  });

  test("every checkout identity is in the roster and the roster is ordered by byte order", () => {
    const profiles = readProfiles(ROOT);
    const agents = checkoutIdentities();
    const roster = rosterOf(profiles, agents);
    expect(roster).toEqual(seatBindingRoster({ profiles, checkoutAgents: agents }));
    for (const agent of agents) expect(roster, agent).toContain(agent);
    expect(roster.filter((agent) => !agents.includes(agent))).toEqual([]);
    expect([...roster]).toEqual([...roster].sort((left, right) => (left < right ? -1 : 1)));
    expect(roster.length).toBe(agents.length);
  });

  test("an agent definition with no seat is in the roster and unbound", () => {
    const profiles = readProfiles(ROOT);
    const agents = [...checkoutIdentities(), "architect"].sort();
    const roster = seatBindingRoster({ profiles, checkoutAgents: agents });
    expect(roster).toContain("architect");
    const set = resolveSeatBindingSet({
      profiles,
      profileName: "delivery",
      checkoutAgents: agents,
      namePrefix: NAME_PREFIX,
    });
    expect(set.entries.find((entry) => entry.agent === "architect")).toEqual({
      agent: "architect",
      seat: null,
      model: null,
      variable: "OC_JAISHIP_AGENT_ARCHITECT_MODEL",
    });
  });

  test("a seat removed from one profile keeps the identity, and from every profile too", () => {
    const profiles = readProfiles(ROOT);
    const agents = checkoutIdentities();
    const oneRemoved = {
      ...profiles,
      profiles: {
        ...profiles.profiles,
        delivery: {
          ...profiles.profiles.delivery,
          seats: Object.fromEntries(
            Object.entries(profiles.profiles.delivery?.seats ?? {}).filter(
              ([seat]) => seat !== "editor",
            ),
          ),
        },
      },
    };
    expect(rosterOf(oneRemoved, agents)).toContain("editor");
    const binding = resolveSeatBindingSet({
      profiles: oneRemoved,
      profileName: "delivery",
      checkoutAgents: agents,
      namePrefix: NAME_PREFIX,
    });
    expect(binding.entries.find((entry) => entry.agent === "editor")?.seat).toBeNull();

    const allRemoved = {
      ...profiles,
      profiles: Object.fromEntries(
        Object.entries(profiles.profiles).map(([name, profile]) => [
          name,
          {
            ...profile,
            seats: Object.fromEntries(
              Object.entries(profile.seats).filter(([seat]) => seat !== "editor"),
            ),
          },
        ]),
      ),
    };
    expect(rosterOf(allRemoved, agents)).toContain("editor");
  });

  test("two injection orders produce a byte-identical set", () => {
    const profiles = readProfiles(ROOT);
    const agents = checkoutIdentities();
    const forward = resolveSeatBindingSet({
      profiles,
      profileName: "delivery",
      checkoutAgents: agents,
      namePrefix: NAME_PREFIX,
    });
    const reversed = resolveSeatBindingSet({
      profiles,
      profileName: "delivery",
      checkoutAgents: [...agents].reverse(),
      namePrefix: NAME_PREFIX,
    });
    expect(canonical(reversed)).toBe(canonical(forward));
  });

  test("the resolution is pure: it imports no filesystem, environment or process access", () => {
    const source = readFileSync(join(ROOT, "packages/core/src/provider/seat-binding.ts"), "utf8");
    for (const forbidden of [
      "node:fs",
      "readFile",
      "readdir",
      "process.env",
      "node:child_process",
    ]) {
      expect(source).not.toContain(forbidden);
    }
  });
});

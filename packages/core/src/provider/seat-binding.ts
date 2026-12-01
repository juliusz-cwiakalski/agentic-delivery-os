/**
 * The seat binding set (GH-422 F-1, DM-2, DM-3, DM-10; DEC-1, DEC-14, DEC-17).
 *
 * One pure function of the nominated profile and the three-source roster: for
 * every roster agent, in ascending byte order of the agent identity, the seat
 * the binding seat resolution names, that seat's resolved model, and the
 * agent-keyed variable name. The roster's third source (the checkout's agent
 * definitions) is injected as a sorted list, so this module performs no
 * filesystem read, reads no ambient environment, no store, no network and no
 * harness: identical inputs produce identical output.
 *
 * The delivered `targetSeatName` is not edited or reused: its unconditional
 * first-sorted-seat fallback stays on the delivered selection paths, and the
 * narrower binding seat resolution below is what makes an unbound seat
 * reachable and therefore refusable at admission (DEC-14).
 */
import {
  type ProviderProfile,
  type ProviderProfileConfiguration,
  type SeatBindingEntry,
  type SeatBindingSet,
} from "#contracts";
import { envRecordNameForAgent, buildProfileEnvRecord } from "./profile-env-record.js";

export type SeatBindingResolutionInput = {
  readonly profiles: ProviderProfileConfiguration;
  readonly profileName: string;
  /** The checkout's agent identities, read once at the composition edge. */
  readonly checkoutAgents: readonly string[];
  /** The brand prefix the derived names use (this repository pins `JAISHIP_`). */
  readonly namePrefix: string;
  /** The pacing-applied seat models, when the caller has them; else declared. */
  readonly seatModels?: Readonly<Record<string, string>>;
};

/** Ascending byte order of an ASCII identity (never locale collation). */
const byteOrder = (values: readonly string[]): readonly string[] =>
  [...values].sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));

/**
 * The three-source roster (DM-10, DEC-17): every seat name the configuration
 * declares, every key of every profile's `agentOverrides`, and the injected
 * checkout identities. A union, never an intersection, ordered by ascending
 * byte order of the agent identity.
 */
export const seatBindingRoster = (input: {
  readonly profiles: ProviderProfileConfiguration;
  readonly checkoutAgents: readonly string[];
}): readonly string[] => {
  const agents = new Set<string>();
  for (const profile of Object.values(input.profiles.profiles)) {
    for (const seatName of Object.keys(profile.seats)) agents.add(seatName);
    for (const agentName of Object.keys(profile.agentOverrides)) agents.add(agentName);
  }
  for (const agent of input.checkoutAgents) agents.add(agent);
  return byteOrder([...agents]);
};

/** The seat the binding seat resolution names, or `undefined` when unbound. */
export const bindingSeatName = (profile: ProviderProfile, agent: string): string | undefined => {
  const override = profile.agentOverrides[agent];
  if (override !== undefined) return override;
  if (profile.seats[agent] !== undefined) return agent;
  const declared = Object.keys(profile.seats);
  return declared.length === 1 ? declared[0] : undefined;
};

/**
 * Resolve the binding set. A profile the configuration does not declare binds
 * no seat, so every roster agent resolves unbound and admission refuses: the
 * failure is closed, never a silent complete set.
 */
export const resolveSeatBindingSet = (input: SeatBindingResolutionInput): SeatBindingSet => {
  const profile = input.profiles.profiles[input.profileName];
  const roster = seatBindingRoster(input);
  const entries: SeatBindingEntry[] = roster.map((agent) => {
    const variable = envRecordNameForAgent(agent, input.namePrefix);
    if (profile === undefined) return { agent, seat: null, model: null, variable };
    const seatName = bindingSeatName(profile, agent);
    if (seatName === undefined) return { agent, seat: null, model: null, variable };
    const seat = profile.seats[seatName];
    const model = input.seatModels?.[seatName] ?? seat?.model ?? null;
    return { agent, seat: seatName, model, variable };
  });
  return { profile: input.profileName, entries };
};

/**
 * The lane's binding values from the VALIDATED `data-v1` record (GH-422 DM-5,
 * DEC-3; review F-5): the same `buildProfileEnvRecord` the standalone
 * `provider profile resolve --for-spawn` uses, so the duplicate-name refusal,
 * the name allowlist and the record limits apply on the lane's path too. A
 * record the contract refuses is returned as the refusal, never applied
 * partially.
 */
export type SeatBindingRecordValues = {
  readonly variables: Readonly<Record<string, string>>;
  readonly names: readonly string[];
};

export const validatedSeatBindingRecordValues = (input: {
  readonly set: SeatBindingSet;
  readonly namePrefix: string;
}):
  | { readonly ok: true; readonly value: SeatBindingRecordValues }
  | { readonly ok: false; readonly summary: string } => {
  // The allowlist is the product's OWN grammar for the supplied prefix, derived
  // rather than copied, so the compatibility alias (`delivery-os` -> a
  // two-token prefix) validates exactly like the primary name and an
  // undeclared name is still refused.
  const prefix = input.namePrefix.replace(/_+$/, "").toUpperCase();
  const built = buildProfileEnvRecord({
    seatModels: {},
    seats: {},
    namePrefix: input.namePrefix,
    policy: { namePattern: `^OC_${prefix}_AGENT_[A-Z0-9_]+_MODEL$` },
    bindingSet: input.set,
  });
  if (!built.ok) {
    return {
      ok: false,
      summary: `the lane's binding record was refused (${built.error.code}): ${built.error.detail}`,
    };
  }
  const variables: Record<string, string> = {};
  const names: string[] = [];
  for (const entry of built.record.entries) {
    if (entry.operation !== "set") continue;
    variables[entry.name] = entry.value;
    names.push(entry.name);
  }
  return { ok: true, value: { variables, names } };
};

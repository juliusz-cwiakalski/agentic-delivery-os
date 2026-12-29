/**
 * TC-11 (GH-437 AC-11, PROOF-11) — a second reviewer seat runs only in round 1,
 * only for a change flagged `security`, and on a model different from the first
 * seat's; a second seat whose resolved model equals the first seat's is refused,
 * naming the seat rows.
 *
 * The committed `.jaiship/config.yaml` declares one reviewer seat per profile, so
 * no second seat runs by default. The fixture `two-reviewer-seats.yaml` declares
 * two reviewer rows beside it: the `delivery` profile puts them on distinct
 * models (admitted) and the `equal-models` profile on one model (refused). The
 * prompts carry the same rule for the reviewer and the PM that dispatches it.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";

const ROOT = process.cwd();
const CONFIG = ".jaiship/config.yaml";
const FIXTURE = "tests/fixtures/config/two-reviewer-seats.yaml";

const read = (relative: string): string => readFileSync(join(ROOT, relative), "utf8");

type Seat = { readonly name: string; readonly model: string };
type Seats = Record<string, { readonly model?: unknown }>;

type ProfileDocument = {
  readonly provider?: {
    readonly profiles?: {
      readonly profiles?: Record<string, { readonly seats?: Seats }>;
    };
  };
};

/** The reviewer seat rows a profile declares, in declaration order. */
const reviewerRows = (seats: Seats | undefined): readonly Seat[] =>
  Object.entries(seats ?? {})
    .filter(([name]) => /^reviewer(?:-|$)/u.test(name))
    .map(([name, value]) => ({ name, model: String(value.model ?? "") }));

/**
 * The documented rule as one predicate: a second reviewer seat is admitted only
 * when its resolved model differs from the first seat's; an equal model is
 * refused and the refusal names both rows.
 */
const secondSeatRefusal = (rows: readonly Seat[]): string | undefined => {
  const [first, second] = rows;
  if (first === undefined || second === undefined) return undefined;
  if (second.model.length === 0) return undefined;
  return first.model === second.model
    ? `the second seat ${second.name} resolves to ${second.model}, equal to ${first.name}'s ${first.model}; refusing the second seat`
    : undefined;
};

const profilesOf = (relative: string): Record<string, { readonly seats?: Seats }> =>
  (parseYaml(read(relative)) as ProfileDocument).provider?.profiles?.profiles ?? {};

describe("TC-11 the second seat is security-only in round one", () => {
  test("the committed configuration declares one reviewer seat per profile", () => {
    const profiles = profilesOf(CONFIG);
    expect(Object.keys(profiles).sort()).toEqual(["delivery", "paid", "subscription"]);
    for (const [name, profile] of Object.entries(profiles)) {
      expect(reviewerRows(profile.seats), name).toHaveLength(1);
      expect(secondSeatRefusal(reviewerRows(profile.seats)), name).toBeUndefined();
    }
  });

  test("two reviewer rows on distinct models are admitted beside the one-seat config", () => {
    const seat = profilesOf(FIXTURE).delivery?.seats;
    const rows = reviewerRows(seat);
    expect(rows.map((row) => row.name)).toEqual(["reviewer", "reviewer-second"]);
    expect(rows[0]?.model).not.toBe(rows[1]?.model);
    expect(secondSeatRefusal(rows)).toBeUndefined();
  });

  test("two reviewer rows on one resolved model are refused, naming both rows", () => {
    const rows = reviewerRows(profilesOf(FIXTURE)["equal-models"]?.seats);
    expect(rows).toHaveLength(2);
    expect(rows[0]?.model).toBe(rows[1]?.model);
    const refusal = secondSeatRefusal(rows);
    expect(refusal).toBeDefined();
    expect(refusal).toContain("reviewer-second");
    expect(refusal).toContain("reviewer");
    expect(refusal).toContain(rows[1]?.model ?? "no-model");
  });

  test("the reviewer and the PM prompts carry round one, security and the distinct-model rule", () => {
    const reviewer = read(".opencode/agents/reviewer.md");
    expect(reviewer).toContain(
      "A second seat joins round 1 only for a change whose flags include `security`",
    );
    expect(reviewer).toContain("no round after the first does");
    expect(reviewer).toContain(
      "a second seat whose resolved model equals the first seat's is refused, naming the seat rows",
    );
    const pm = read(".opencode/agents/pm.md");
    expect(pm).toContain(
      "Dispatch the second reviewer seat only when the change carries `security`, only in round 1",
    );
    expect(pm).toContain(
      "a second seat whose resolved model equals the first seat's is refused, naming the seat rows",
    );
  });
});

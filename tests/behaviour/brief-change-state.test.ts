/**
 * TC-07 (GH-436, AC-07) — the PM brief as state plus typed open items.
 *
 * The brief change envelope carries the folded state, the ranked typed open
 * items, the flags with their unmet add-ons, one line per accepted decision, the
 * last handover summary and the missing list. It carries no timestamp, no
 * duration, no token count and no retrospective note: the store holds a
 * `raisedAt` and the projection must not forward it.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { parse, parseDocument } from "yaml";
import type { ChangeBriefRuntime } from "../../packages/cli/src/commands/brief";
import { createBriefCommandDefinition } from "../../packages/cli/src/commands/brief";
import {
  createReviewCommandDefinition,
  type ReviewCommandRuntime,
} from "../../packages/cli/src/commands/review";
import { renderChangeBriefText } from "../../packages/cli/src/output/change-brief-text";
import {
  createProductionReviewSeatReader,
  type ProductionReviewSeatReader,
} from "../../packages/cli/src/production";
import {
  CHANGE_OPEN_ITEMS_SCHEMA_ID,
  type ChangeOpenItemsDocument,
  type ContractDocument,
  type ContractYamlPort,
  type ReviewSeatRecord,
  type WorkflowState,
} from "../../packages/core/src/contracts/index";
import { changeBriefProjection, ownerAddOnsOf } from "../../packages/core/src/domain/change-brief";
import { parseContractDocument } from "../../packages/core/src/domain/contract-document";

const port: ContractYamlPort = {
  parse: (text) => {
    const document = parseDocument(text, { schema: "core", uniqueKeys: true, prettyErrors: false });
    if (document.errors.length > 0) {
      const message = document.errors[0]?.message ?? "";
      return /unique|duplicat/iu.test(message)
        ? { ok: false, reason: "duplicate-key" }
        : { ok: false, reason: "parse" };
    }
    return { ok: true, value: document.toJS() };
  },
};

const MINIMAL = `schemaVersion: "change.contract.v1"
changeRef: "GH-999"
revision: 7
generatedBy: "contract set@0.1.0"
title: "Fixture contract"
kind: "feature"
milestone: none
goal:
  statement: "The fixture is a valid stored contract."
  docs: none
  scope:
    in: ["One declared fixture."]
    interfaces: []
  nonGoals: []
criteria:
  - { id: "AC-01", type: "property", statement: "The fixture parses and re-emits." }
facts: []
decisions:
  taken:
    - { id: "DEC-01", question: "Which choice?", choice: "The accepted one.", why: "It holds.", consequences: [], status: "accepted" }
    - { id: "DEC-02", question: "Which old choice?", choice: "The superseded one.", why: "It moved.", consequences: [], status: "superseded" }
  openQuestions: []
proofs:
  obligations: []
  tests: []
work:
  phases:
    - id: "PH-01"
      title: "Prove the fixture parses"
      goal: "One phase proves the fixture."
      criteria: ["AC-01"]
      paths: ["tests/fixtures/contract/valid/minimal.yaml"]
      steps:
        - id: "PH-01-S01"
          action: "Assert the fixture parses and re-emits."
          verify: [{ gate: "pnpm check" }]
      verify: [{ gate: "pnpm check" }]
      dependsOn: []
      handover: { required: false, nextInputs: [] }
flags:
  active: ["data", "contract"]
  removed: []
  risks: []
`;

const documentOf = (): ContractDocument => {
  const parsed = parseContractDocument(MINIMAL, port, { milestone: { required: false } });
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.failures));
  return parsed.document;
};

const OPEN_ITEMS: ChangeOpenItemsDocument = {
  schemaVersion: CHANGE_OPEN_ITEMS_SCHEMA_ID,
  changeRef: "GH-999",
  revision: 2,
  generatedBy: "blockers publish@0.1.0",
  blockers: [
    {
      ref: 1,
      text: "The host must confirm the transport.",
      owner: "owner",
      due: "PH-01",
      raisedAt: "2026-12-01T10:00:00.000Z",
    },
  ],
  questions: [
    {
      ref: 2,
      text: "Which rule applies?",
      owner: "pm",
      askedAt: "2026-12-01T11:00:00.000Z",
      default: "The lighter rule.",
      expires: "2026-12-08",
    },
  ],
  decisions: [],
};

const HANDOVER = {
  phase: "PH-01",
  done: ["The fixture parses."],
  deviations: ["None."],
};

const runtimeOf = (state: WorkflowState): ChangeBriefRuntime => {
  const document = documentOf();
  return {
    read: () => ({ ok: true, ref: "GH-999", document }),
    openItems: () => ({ ok: true, document: OPEN_ITEMS }),
    handover: () => HANDOVER,
    state: () => state,
  };
};

const runChangeBrief = async (
  state: WorkflowState,
  runtime: ChangeBriefRuntime = runtimeOf(state),
): Promise<Record<string, unknown>> => {
  // The portfolio arm is not exercised here; the status runtime is never called.
  const definition = createBriefCommandDefinition({} as never, runtime);
  const result = (await definition.handler({
    command: "brief",
    flags: {},
    argv: [],
    positionals: ["change", "GH-999"],
    brand: { binaryName: "jaiship" } as never,
  })) as Record<string, unknown>;
  return result;
};

describe("TC-07 the brief carries state and open items and no timing", () => {
  test("the envelope carries state, open items, flags, accepted decisions and the handover", async () => {
    const result = await runChangeBrief("delivery");
    expect(result.error).toBeUndefined();
    const data = result.data as Record<string, unknown>;
    expect(data.schemaVersion).toBe("delivery.change-brief.v1");
    expect(data.changeRef).toBe("GH-999");
    expect(data.state).toBe("delivery");
    const openItems = data.openItems as readonly Record<string, unknown>[];
    expect(openItems.map((item) => `${String(item.list)}#${String(item.ref)}`)).toEqual([
      "blockers#1",
      "questions#2",
    ]);
    const flags = data.flags as readonly Record<string, unknown>[];
    expect(flags.map((flag) => flag.flag)).toEqual(["data", "contract"]);
    const dataAddOns = (flags[0]?.addOns ?? []) as readonly Record<string, unknown>[];
    // The delivery state reaches the pre-code reader and the rehearsal add-ons
    // but not the gate-time consumer check the contract flag also owes.
    expect(dataAddOns.every((addOn) => addOn.met === true)).toBe(true);
    const contractAddOns = (flags[1]?.addOns ?? []) as readonly Record<string, unknown>[];
    expect(contractAddOns.find((addOn) => addOn.name === "a consumer check")?.met).toBe(false);
    const decisions = data.decisions as readonly Record<string, unknown>[];
    expect(decisions).toEqual([{ id: "DEC-01", choice: "The accepted one." }]);
    expect(data.handover).toEqual({
      state: "present",
      phase: "PH-01",
      done: ["The fixture parses."],
      deviations: ["None."],
    });
    expect(data.missing).toEqual([]);
  });

  test("a verified absence is classified, never silent", async () => {
    const payload = changeBriefProjection({ document: documentOf(), state: "contract" });
    expect(payload.missing).toEqual(["open-items", "handover"]);
    expect(payload.handover).toEqual({ state: "absent" });
    expect(payload.openItems).toEqual([]);
  });

  test("no timestamp, duration, token count or retrospective note travels", async () => {
    const result = await runChangeBrief("delivery");
    const text = JSON.stringify(result.data);
    expect(text).not.toMatch(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/u);
    expect(text).not.toContain("raisedAt");
    expect(text).not.toContain("askedAt");
    expect(text.toLowerCase()).not.toContain("duration");
    expect(text.toLowerCase()).not.toContain("tokens");
    expect(text.toLowerCase()).not.toContain("retrospective");
  });

  test("GH-517 the owner add-on rule drives the flag line", () => {
    const base = documentOf();
    const document: ContractDocument = {
      ...base,
      flags: { ...base.flags, active: ["irreversible"] },
    };
    const unmet = changeBriefProjection({
      document,
      state: "review",
      ownerAddOns: ownerAddOnsOf({
        activeFlags: document.flags.active,
        state: "review",
        signedFlags: [],
        touchesMap: false,
      }),
    });
    const irreversible = unmet.flags.find((flag) => flag.flag === "irreversible");
    expect(irreversible?.addOns.find((addOn) => addOn.name === "sign-off")?.met).toBe(false);
    const met = changeBriefProjection({
      document,
      state: "review",
      ownerAddOns: ownerAddOnsOf({
        activeFlags: document.flags.active,
        state: "review",
        signedFlags: ["irreversible"],
        touchesMap: false,
      }),
    });
    const signed = met.flags.find((flag) => flag.flag === "irreversible");
    expect(signed?.addOns.find((addOn) => addOn.name === "sign-off")?.met).toBe(true);
  });

  test("the human screen names the state and the next command, and no time", async () => {
    const result = await runChangeBrief("delivery");
    const text = renderChangeBriefText(result.data, {
      binaryName: "jaiship",
    } as never);
    expect(text).toBeDefined();
    expect(text).toContain("state  delivery");
    expect(text).toContain("unmet: a consumer check");
    expect(text).toContain("next  workflow next GH-999");
    expect(text).not.toMatch(/\d{4}-\d{2}-\d{2}T/u);
  });
});

describe("GH-599 TC-09 brief change reports substituted review rounds through the shared reader", () => {
  const substitutedRecord: ReviewSeatRecord = {
    seat: "coder",
    role: "coder",
    provider: "b",
    model: "secondary-model",
    profile: "secondary",
    substituted: true,
    replacedSeat: GH599_REPLACED_SEAT,
  };

  test("a producer-written substituted round is shown with role/seat, profile, provider/model and replacedSeat", async () => {
    const artifact = await produceSeatArtifact({ role: "coder", record: substitutedRecord });
    const reader = seatReaderForArtifacts([
      { name: "review-iter-1.yaml", text: artifact, readable: true },
    ]);
    const runtime: ChangeBriefRuntime = {
      ...runtimeOf("delivery"),
      readReviewSeats: (changeRef) => reader(changeRef),
    };
    const result = await runChangeBrief("delivery", runtime);
    expect(result.error).toBeUndefined();
    const data = result.data as Record<string, unknown>;
    expect(data.schemaVersion).toBe("delivery.change-brief.v1");
    expect(data.changeRef).toBe("GH-999");
    expect(data.openItems as readonly unknown[]).toHaveLength(2);
    expect(data.handover).toEqual({
      state: "present",
      phase: "PH-01",
      done: ["The fixture parses."],
      deviations: ["None."],
    });
    const rounds = data.substitutedRounds as readonly Record<string, unknown>[];
    expect(rounds).toHaveLength(1);
    expect(rounds[0]).toMatchObject({
      round: 1,
      role: "coder",
      seat: "coder",
      profile: "secondary",
      provider: "b",
      model: "secondary-model",
      substituted: true,
      independent: false,
      nonIndependent: true,
      independentReview: "unsatisfied",
      replacedSeat: GH599_REPLACED_SEAT,
    });
    const text = renderChangeBriefText(result.data, {
      binaryName: "jaiship",
    } as never);
    expect(text).toBeDefined();
    expect(text).toContain("substituted rounds:");
    expect(text).toContain("role coder seat coder");
    expect(text).toContain("profile secondary");
    expect(text).toContain("provider b model secondary-model");
    expect(text).toContain("replaced primary/reviewer (parked/parked-model)");
    expect(text).toContain("independent review unsatisfied");
    expect(text).not.toMatch(/\d{4}-\d{2}-\d{2}T/u);
  });

  test("a change without a seat record adds no substituted-round output and keeps the no-timing rule", async () => {
    const reader: ProductionReviewSeatReader = seatReaderForArtifacts([]);
    const runtime: ChangeBriefRuntime = {
      ...runtimeOf("delivery"),
      readReviewSeats: (changeRef) => reader(changeRef),
    };
    const result = await runChangeBrief("delivery", runtime);
    expect(result.error).toBeUndefined();
    const data = result.data as Record<string, unknown>;
    expect(data).not.toHaveProperty("substitutedRounds");
    const text = renderChangeBriefText(result.data, {
      binaryName: "jaiship",
    } as never);
    expect(text).toBeDefined();
    expect(text).not.toContain("substituted rounds");
    expect(text).not.toMatch(/\d{4}-\d{2}-\d{2}T/u);
    const legacy = await runChangeBrief("delivery");
    expect(JSON.stringify(legacy.data)).toBe(JSON.stringify(result.data));
  });
});

/* ------------------------------ GH-599 review seat producer helper ------------------------------ */

const GH599_REPLACED_SEAT = {
  profile: "primary",
  seat: "reviewer",
  provider: "parked",
  model: "parked-model",
} as const;

const parseSeatYaml = (
  text: string,
): { readonly ok: true; readonly value: unknown } | { readonly ok: false } => {
  try {
    return { ok: true, value: parse(text) };
  } catch {
    return { ok: false };
  }
};

const seatReaderForArtifacts = (
  artifacts: readonly {
    readonly name: string;
    readonly text: string;
    readonly readable: boolean;
  }[],
): ProductionReviewSeatReader =>
  createProductionReviewSeatReader({
    listReviewArtifacts: () => ({ ok: true, artifacts }),
    parseYaml: parseSeatYaml,
  });

const produceSeatArtifact = async (input: {
  readonly role: string;
  readonly record: ReviewSeatRecord;
  readonly round?: number;
}): Promise<string> => {
  const round = input.round ?? 1;
  const folder = "/changes/2026-12/fixture";
  const files = new Map<string, string>();
  const parsedPort = {
    parse: (text: string) => {
      try {
        return { ok: true as const, value: parse(text) };
      } catch {
        return { ok: false as const, reason: "parse" as const };
      }
    },
  };
  const contract = parseContractDocument(
    readFileSync("tests/fixtures/contract/valid/minimal.yaml", "utf8"),
    parsedPort,
    { milestone: { required: false } },
  );
  if (!contract.ok) throw new Error("fixture contract did not parse");
  let sequence = 0;
  const runtime: ReviewCommandRuntime = {
    read: () => ({ ok: true, ref: "GH-999", document: contract.document }),
    events: () => ({
      ok: true,
      events: [],
      folder,
      file: `${folder}/events.jsonl`,
    }),
    append: () => {
      sequence += 1;
      return { ok: true, appended: true, sequence, eventKey: "seat-fixture-event" };
    },
    commit: async () => ({ ok: true, sha: "seat-fixture-sha" }),
    nowIso: () => "2026-12-22T00:00:00.000Z",
    runId: "review-seat-fixture",
    readTextFile: (path) => files.get(path),
    writeTextFile: (path, text) => {
      files.set(path, text);
      return true;
    },
    parseYaml: parseSeatYaml,
    resolveReviewerSeat: () => ({
      ok: true,
      resolution: input.record,
      resolvedModel: `${input.record.provider}/${input.record.model}`,
    }),
  };
  const definition = createReviewCommandDefinition(runtime);
  const invoke = async (positionals: readonly string[], flags: Readonly<Record<string, string>>) =>
    (await definition.handler({
      command: "review",
      flags: { ...flags },
      argv: [],
      positionals: [...positionals],
      brand: { binaryName: "jaiship", workingName: "jaiship" } as never,
    })) as Record<string, unknown>;
  const started = await invoke(["round-start", "GH-999"], {
    "--round": String(round),
    "--role": input.role,
  });
  if (started.error !== undefined) {
    throw new Error(`round-start failed: ${JSON.stringify(started.error)}`);
  }
  const verdict = await invoke(["verdict", "GH-999"], {
    "--reader": "reviewer",
    "--round": String(round),
    "--verdict": "pass",
  });
  if (verdict.error !== undefined) {
    throw new Error(`verdict failed: ${JSON.stringify(verdict.error)}`);
  }
  const artifact = files.get(`${folder}/code-review/review-iter-${round}.yaml`);
  if (artifact === undefined) throw new Error("the review artifact was not written");
  return artifact;
};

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
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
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
import { declareQueueEntry } from "../../packages/core/src/app/index";
import {
  CHANGE_OPEN_ITEMS_SCHEMA_ID,
  type ChangeOpenItemsDocument,
  type ContractDocument,
  type ContractYamlPort,
  type ReviewSeatRecord,
  type WorkflowState,
} from "../../packages/core/src/contracts/index";
import {
  changeBriefProjection,
  type ChangeBriefOpenPause,
  openPauseOfFrames,
  ownerAddOnsOf,
} from "../../packages/core/src/domain/change-brief";
import { parseContractDocument } from "../../packages/core/src/domain/contract-document";
import { createParityHarness } from "../fixtures/dispatch/parity/harness";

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

describe("GH-439 AC-06 brief carries additive same-repository conflict verdicts", () => {
  const HARD_CONFLICT = {
    ref: "GH-998",
    refs: ["GH-998", "GH-999"],
    verdict: "serialize" as const,
    conflictClass: "write-overlap" as const,
    lockClass: "hard" as const,
    overlappingPaths: ["packages/core/src/contracts/queue.ts"],
    reason: "hard-lock" as const,
    order: ["GH-998", "GH-999"],
  };
  const SOFT_CONFLICT = {
    ref: "GH-997",
    refs: ["GH-997", "GH-999"],
    verdict: "parallel" as const,
    conflictClass: "write-overlap" as const,
    lockClass: "soft" as const,
    overlappingPaths: ["packages/cli/src/production.ts"],
    reason: "soft-overlap" as const,
    order: ["GH-997", "GH-999"],
  };

  test("same-repository hard and soft conflicts render in the payload and human output while existing surfaces stay intact", async () => {
    const runtime: ChangeBriefRuntime = {
      ...runtimeOf("delivery"),
      readConflicts: async () => [HARD_CONFLICT, SOFT_CONFLICT],
    };
    const result = await runChangeBrief("delivery", runtime);
    expect(result.error).toBeUndefined();
    const data = result.data as Record<string, unknown>;
    expect(data.conflicts).toEqual([HARD_CONFLICT, SOFT_CONFLICT]);
    const legacy = await runChangeBrief("delivery");
    const { conflicts: _conflicts, ...withoutConflicts } = data;
    expect(withoutConflicts).toEqual(legacy.data as Record<string, unknown>);
    expect(data.openItems as readonly unknown[]).toHaveLength(2);
    expect(data.handover).toEqual({
      state: "present",
      phase: "PH-01",
      done: ["The fixture parses."],
      deviations: ["None."],
    });

    const text = renderChangeBriefText(result.data, { binaryName: "jaiship" } as never);
    expect(text).toBeDefined();
    expect(text).toContain("conflicts:");
    expect(text).toContain("GH-998");
    expect(text).toContain("verdict=serialize");
    expect(text).toContain("class=write-overlap");
    expect(text).toContain("lock=hard");
    expect(text).toContain("reason=hard-lock");
    expect(text).toContain("refs=GH-998, GH-999");
    expect(text).toContain("paths=packages/core/src/contracts/queue.ts");
    expect(text).toContain("order=GH-998, GH-999");
    expect(text).toContain("GH-997");
    expect(text).toContain("verdict=parallel");
    expect(text).toContain("lock=soft");
    expect(text).toContain("reason=soft-overlap");
    expect(text).toContain("paths=packages/cli/src/production.ts");
    expect(text).toContain("state  delivery");
    expect(text).toContain("next  workflow next GH-999");
    expect(text).not.toMatch(/\d{4}-\d{2}-\d{2}T/u);
  });

  test("no same-repository conflict (including an other-repository-only pair) adds no verdict field or lines", async () => {
    const runtime: ChangeBriefRuntime = {
      ...runtimeOf("delivery"),
      readConflicts: async () => [],
    };
    const result = await runChangeBrief("delivery", runtime);
    expect(result.error).toBeUndefined();
    const data = result.data as Record<string, unknown>;
    expect(data).not.toHaveProperty("conflicts");
    const legacy = await runChangeBrief("delivery");
    expect(JSON.stringify(data)).toBe(JSON.stringify(legacy.data));
    const text = renderChangeBriefText(result.data, { binaryName: "jaiship" } as never);
    expect(text).toBeDefined();
    expect(text).not.toContain("conflicts:");
    expect(text).not.toContain("verdict=");
  });

  test("the projection omits an empty conflict list and includes supplied entries", () => {
    const omitted = changeBriefProjection({
      document: documentOf(),
      state: "delivery",
      conflicts: [],
    });
    expect(omitted).not.toHaveProperty("conflicts");
    const included = changeBriefProjection({
      document: documentOf(),
      state: "delivery",
      conflicts: [HARD_CONFLICT, SOFT_CONFLICT],
    });
    expect(included.conflicts).toEqual([HARD_CONFLICT, SOFT_CONFLICT]);
  });
});

describe("GH-439 AC-06 production brief filters conflicts to the same repository", () => {
  const SHARED = "packages/core/src/shared-brief.ts";
  const contractFor = (ref: string): string =>
    readFileSync("tests/fixtures/contract/valid/minimal.yaml", "utf8")
      .replaceAll("GH-999", ref)
      .replace('- "tests/fixtures/contract/valid/minimal.yaml"', `- ${JSON.stringify(SHARED)}`);
  const writeContract = (checkout: string, ref: string, slug: string): void => {
    const folder = join(checkout, "doc", "changes", "2026-11", `2026-11-19--${ref}--${slug}`);
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, `chg-${ref}-contract.yaml`), contractFor(ref), "utf8");
  };

  test("a same-repository ready change is rendered while an other-repository change is omitted", async () => {
    const same = createParityHarness({ label: "gh439-brief-same-repo", extraRefs: ["GH-348"] });
    try {
      writeContract(same.checkout, "GH-347", "parity-fixture");
      writeContract(same.checkout, "GH-348", "other");
      const run = await same.run(["brief", "change", "GH-347", "--json"]);
      expect(run.exit, run.stderr).toBe(0);
      const data = (run.envelope?.data ?? {}) as Record<string, unknown>;
      expect(data.conflicts).toEqual([
        {
          ref: "GH-348",
          refs: ["GH-347", "GH-348"],
          verdict: "serialize",
          conflictClass: "write-overlap",
          lockClass: "hard",
          overlappingPaths: [SHARED],
          reason: "hard-lock",
          order: ["GH-347", "GH-348"],
        },
      ]);
      const human = await same.run(["brief", "change", "GH-347"]);
      expect(human.exit, human.stderr).toBe(0);
      expect(human.stdout).toContain("conflicts:");
      expect(human.stdout).toContain(
        "GH-348  verdict=serialize  class=write-overlap  lock=hard  reason=hard-lock",
      );
      expect(human.stdout).toContain(`paths=${SHARED}`);
      expect(human.stdout).toContain("order=GH-347, GH-348");
    } finally {
      same.dispose();
    }

    const other = createParityHarness({ label: "gh439-brief-other-repo" });
    try {
      writeContract(other.checkout, "GH-347", "parity-fixture");
      writeContract(other.checkout, "GH-349", "other-repo");
      const seeded = declareQueueEntry(other.store, {
        ref: "GH-349",
        repository: "github.com/owner/other",
        repositoryRoot: "/other",
        priority: 1,
        recordedAt: new Date(other.clock.nowMs()).toISOString(),
        fenceToken: "seed-other-repo",
      });
      expect(seeded.ok).toBe(true);
      const run = await other.run(["brief", "change", "GH-347", "--json"]);
      expect(run.exit, run.stderr).toBe(0);
      const data = (run.envelope?.data ?? {}) as Record<string, unknown>;
      expect(data).not.toHaveProperty("conflicts");
      const human = await other.run(["brief", "change", "GH-347"]);
      expect(human.exit, human.stderr).toBe(0);
      expect(human.stdout).not.toContain("conflicts:");
      expect(human.stdout).not.toContain("verdict=");
    } finally {
      other.dispose();
    }
  }, 30_000);
});

describe("GH-557 the brief open pause", () => {
  const runtimeWithPause = (
    state: WorkflowState,
    openPause: ChangeBriefOpenPause | undefined,
  ): ChangeBriefRuntime => ({ ...runtimeOf(state), readOpenPause: () => openPause });

  test("an open pause rides the payload with its cause, start and declared end", async () => {
    const open = await runChangeBrief(
      "delivery",
      runtimeWithPause("delivery", {
        cause: "owner-hold",
        startedAt: "2027-01-05T03:00:00.000Z",
      }),
    );
    expect((open.data as Record<string, unknown>).openPause).toEqual({
      cause: "owner-hold",
      startedAt: "2027-01-05T03:00:00.000Z",
    });
    const expiry = await runChangeBrief(
      "delivery",
      runtimeWithPause("delivery", {
        cause: "maintenance",
        startedAt: "2027-01-05T03:00:00.000Z",
        until: "2027-01-05T04:00:00.000Z",
      }),
    );
    expect((expiry.data as Record<string, unknown>).openPause).toEqual({
      cause: "maintenance",
      startedAt: "2027-01-05T03:00:00.000Z",
      until: "2027-01-05T04:00:00.000Z",
    });
  });

  test("the human text prints the open pause line beside the delivered sections", async () => {
    const result = await runChangeBrief(
      "delivery",
      runtimeWithPause("delivery", {
        cause: "owner-hold",
        startedAt: "2027-01-05T03:00:00.000Z",
      }),
    );
    const text = renderChangeBriefText(result.data, { binaryName: "jaiship" } as never);
    expect(text).toContain("open pause  cause=owner-hold  started=2027-01-05T03:00:00.000Z");
    expect(text).toContain("state  delivery");
    expect(text).toContain("next  workflow next GH-999");
  });

  test("no pause stands: the payload and human text are byte-identical to the delivered answer", async () => {
    const withReader = await runChangeBrief("delivery", runtimeWithPause("delivery", undefined));
    const withoutReader = await runChangeBrief("delivery");
    expect(withReader.data).toEqual(withoutReader.data);
    expect(JSON.stringify(withReader.data)).not.toContain("openPause");
    const text = renderChangeBriefText(withReader.data, { binaryName: "jaiship" } as never);
    const delivered = renderChangeBriefText(withoutReader.data, {
      binaryName: "jaiship",
    } as never);
    expect(text).toBe(delivered);
  });

  test("the selector reads the change's own frames: open, closed and absent", () => {
    const paused = {
      kind: "delivery.paused",
      payload: { cause: "owner-hold", startedAt: "2027-01-05T03:00:00.000Z", episodeId: "e1" },
    };
    expect(openPauseOfFrames([paused])).toEqual({
      cause: "owner-hold",
      startedAt: "2027-01-05T03:00:00.000Z",
    });
    const resumed = {
      kind: "delivery.resumed",
      payload: { episodeId: "e1", resumedBy: "operator" },
    };
    expect(openPauseOfFrames([paused, resumed])).toBeUndefined();
    expect(openPauseOfFrames([])).toBeUndefined();
    expect(openPauseOfFrames([{ kind: "capsule.opened", payload: {} }])).toBeUndefined();
  });
});

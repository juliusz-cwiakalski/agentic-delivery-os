/**
 * TC-CLI-004 — `contract classify` writes only flags and appends one
 * classification event (AC-F2-4, AC-G1-6, EVT-CHANGE-CLASSIFIED, DEC-17).
 */
import { afterEach, describe, expect, test } from "bun:test";
import {
  CHANGE_REF,
  createHarness,
  type Harness,
  invoke,
  storedContract,
} from "../fixtures/contract/write/harness";

const CONTRACT_AT_FOUR = [
  'schemaVersion: "change.contract.v1"',
  `changeRef: "${CHANGE_REF}"`,
  "revision: 4",
  'generatedBy: "contract set@0.1.0"',
  'title: "the probe change"',
  'kind: "feature"',
  "goal:",
  '  statement: "the probe change"',
  "  docs: none",
  "  scope:",
  '    in: ["the probe"]',
  "  nonGoals: []",
  "criteria:",
  '  - {id: "AC-01", type: "example", statement: "the first criterion"}',
  "facts:",
  '  - {id: "VFACT-02", statement: "the removal is verified",',
  '     check: {kind: "read", target: "packages/core/src/index.ts", observed: "present"}}',
  "decisions: {taken: [], openQuestions: []}",
  "proofs: {obligations: [], tests: []}",
  "work:",
  "  phases:",
  '    - {id: "PH-01", title: "deliver the probe", goal: "it lands", criteria: ["AC-01"],',
  '       paths: ["packages/core/src/index.ts"], dependsOn: [], verify: [], steps: [],',
  "       handover: {required: false, nextInputs: []}}",
  "flags: {active: [], removed: [], risks: []}",
  "",
].join("\n");

let harness: Harness | undefined;
afterEach(() => {
  harness?.dispose();
  harness = undefined;
});

describe("TC-CLI-004 contract classify writes only flags and appends one classification event", () => {
  test("contract classify writes only flags and appends one classification event", async () => {
    const target = createHarness({ contract: CONTRACT_AT_FOUR });
    harness = target;

    const confirmed = await invoke(
      target,
      ["classify", CHANGE_REF, "--confirm", "contract,thin-coverage"],
      {
        "--confirm": "contract,thin-coverage",
        "--role": "pm",
      },
    );
    expect(confirmed.arm).toBe("contract");
    // A classification raises no content revision.
    expect(confirmed.revision).toBe(4);
    const classified = target.events().filter((event) => event.kind === "change.classified");
    expect(classified).toHaveLength(1);
    expect(Object.keys(classified[0]?.payload ?? {}).sort()).toEqual([
      "changeRef",
      "flag",
      "flags",
      "reason",
      "revision",
    ]);
    expect(storedContract(target).flags.active).toEqual(["contract", "thin-coverage"]);

    const removed = await invoke(
      target,
      ["classify", CHANGE_REF, "--remove", "thin-coverage", "--reason", "VFACT-02"],
      { "--remove": "thin-coverage", "--reason": "VFACT-02", "--role": "pm" },
    );
    expect(removed.arm).toBe("contract");
    expect(removed.revision).toBe(4);
    expect(storedContract(target).flags.removed).toEqual([
      { flag: "thin-coverage", reason: "VFACT-02" },
    ]);

    // A PM removal without a VFACT- is refused.
    const withoutFact = await invoke(target, ["classify", CHANGE_REF, "--remove", "contract"], {
      "--remove": "contract",
      "--role": "pm",
    });
    expect((withoutFact.error as { code?: string } | undefined)?.code).toBe(
      "change.role.forbidden",
    );
    expect(String((withoutFact.error as { summary?: string } | undefined)?.summary)).toContain(
      "VFACT-",
    );

    // An owner-only flag is removed only after the owner's answer.
    const ownerFlag = await invoke(target, ["classify", CHANGE_REF, "--confirm", "security"], {
      "--confirm": "security",
      "--role": "owner",
    });
    expect(ownerFlag.arm).toBe("contract");
    const noAnswer = await invoke(target, ["classify", CHANGE_REF, "--remove", "security"], {
      "--remove": "security",
      "--role": "owner",
    });
    expect((noAnswer.error as { code?: string } | undefined)?.code).toBe("change.role.forbidden");

    // A writer holding the old generation is stale after the classification.
    const stale = await invoke(
      target,
      ["classify", CHANGE_REF, "--confirm", "data", "--expect-generation", "gen-0000000000000000"],
      { "--confirm": "data", "--role": "owner", "--expect-generation": "gen-0000000000000000" },
    );
    expect((stale.error as { code?: string } | undefined)?.code).toBe("change.generation.stale");
    expect(String((stale.error as { summary?: string } | undefined)?.summary)).toContain("gen-");
  });

  test("a re-confirmation is recorded and a no-change retry replays (N-4)", async () => {
    const target = createHarness({ contract: CONTRACT_AT_FOUR });
    harness = target;
    const confirmArgs = ["classify", CHANGE_REF, "--confirm", "contract"];
    const confirmFlags = { "--confirm": "contract", "--role": "pm" } as const;

    const first = await invoke(target, confirmArgs, confirmFlags);
    expect(first.replayed).toBe(false);
    const remove = await invoke(
      target,
      ["classify", CHANGE_REF, "--remove", "contract", "--reason", "VFACT-02"],
      { "--remove": "contract", "--reason": "VFACT-02", "--role": "pm" },
    );
    expect(remove.replayed).toBe(false);
    const events = (): number =>
      target.events().filter((event) => event.kind === "change.classified").length;
    expect(events()).toBe(2);

    // The re-confirm repeats the first request but leaves a different flag
    // state, so it is a recorded event, not a duplicate of the first confirm.
    const reconfirm = await invoke(target, confirmArgs, confirmFlags);
    expect(reconfirm.replayed).toBe(false);
    expect(events()).toBe(3);
    expect(storedContract(target).flags.active).toContain("contract");

    // A plain retry of the last classification answers as a replay.
    const retry = await invoke(target, confirmArgs, confirmFlags);
    expect(retry.replayed).toBe(true);
    expect(events()).toBe(3);
  });

  test("an owner-signed flag is removable (F-27)", async () => {
    const target = createHarness({
      contract: CONTRACT_AT_FOUR,
      hasOwnerAnswer: (_ref, flag) => flag === "security",
    });
    harness = target;
    const confirmed = await invoke(target, ["classify", CHANGE_REF, "--confirm", "security"], {
      "--confirm": "security",
      "--role": "owner",
    });
    expect(confirmed.arm).toBe("contract");
    const removed = await invoke(target, ["classify", CHANGE_REF, "--remove", "security"], {
      "--remove": "security",
      "--role": "owner",
    });
    expect(removed.arm).toBe("contract");
    expect(storedContract(target).flags.active).not.toContain("security");
    // The classification carries every applied flag (F-31), not only the first.
    const event = target
      .events()
      .filter((entry) => entry.kind === "change.classified")
      .at(-1);
    expect(event?.payload.flags).toEqual(["security"]);
  });
});

describe("GH-553 owner-only confirmation requires the owner role (TC-01, TC-02)", () => {
  const OWNER_ONLY_FLAGS = ["security", "data", "irreversible", "protected-path"] as const;
  const PM_FLAGS = ["contract", "environment-bound", "first-of-a-kind", "thin-coverage"] as const;

  test("PM-role confirm of each owner-only flag is refused before any write, and a mixed confirm refuses whole", async () => {
    const target = createHarness({ contract: CONTRACT_AT_FOUR });
    harness = target;
    const before = target.readContractFile();

    for (const flag of OWNER_ONLY_FLAGS) {
      const refused = await invoke(target, ["classify", CHANGE_REF, "--confirm", flag], {
        "--confirm": flag,
        "--role": "pm",
      });
      const error = refused.error as
        | { readonly code?: unknown; readonly summary?: unknown }
        | undefined;
      expect(error?.code).toBe("change.role.forbidden");
      expect(String(error?.summary)).toContain(
        `${flag} is confirmed only by the owner's answer to a gate`,
      );
      expect(String(error?.summary)).toContain("field flags.active");
      expect(target.readContractFile()).toBe(before);
      expect(target.events()).toHaveLength(0);
      expect(target.commits).toHaveLength(0);
      expect(storedContract(target).revision).toBe(4);
      expect(storedContract(target).flags.active).not.toContain(flag);
    }

    const mixed = await invoke(target, ["classify", CHANGE_REF, "--confirm", "contract,security"], {
      "--confirm": "contract,security",
      "--role": "pm",
    });
    const mixedError = mixed.error as
      | { readonly code?: unknown; readonly summary?: unknown }
      | undefined;
    expect(mixedError?.code).toBe("change.role.forbidden");
    expect(String(mixedError?.summary)).toContain(
      "security is confirmed only by the owner's answer to a gate",
    );
    expect(target.readContractFile()).toBe(before);
    expect(target.events()).toHaveLength(0);
    expect(target.commits).toHaveLength(0);
    expect(storedContract(target).revision).toBe(4);
    expect(storedContract(target).flags.active).toEqual([]);
  });

  test("PM-role confirm of an already-active owner-only flag is refused before the replay answer", async () => {
    const activeOwnerOnly = CONTRACT_AT_FOUR.replace(
      "flags: {active: [], removed: [], risks: []}",
      'flags: {active: ["security", "data", "irreversible", "protected-path"], removed: [], risks: []}',
    );
    for (const flag of OWNER_ONLY_FLAGS) {
      const target = createHarness({ contract: activeOwnerOnly });
      harness = target;
      const before = target.readContractFile();

      const refused = await invoke(target, ["classify", CHANGE_REF, "--confirm", flag], {
        "--confirm": flag,
        "--role": "pm",
      });
      const error = refused.error as
        | { readonly code?: unknown; readonly summary?: unknown }
        | undefined;
      expect(refused.arm).not.toBe("contract");
      expect(error?.code).toBe("change.role.forbidden");
      expect(String(error?.summary)).toContain(
        `${flag} is confirmed only by the owner's answer to a gate`,
      );
      expect(String(error?.summary)).toContain("field flags.active");
      expect(target.readContractFile()).toBe(before);
      expect(target.events()).toHaveLength(0);
      expect(target.commits).toHaveLength(0);
      expect(storedContract(target).revision).toBe(4);
      expect(storedContract(target).flags.active).toContain(flag);
      target.dispose();
      harness = undefined;
    }

    const mixedTarget = createHarness({ contract: activeOwnerOnly });
    harness = mixedTarget;
    const mixedBefore = mixedTarget.readContractFile();
    const mixed = await invoke(
      mixedTarget,
      ["classify", CHANGE_REF, "--confirm", "contract,security"],
      { "--confirm": "contract,security", "--role": "pm" },
    );
    const mixedError = mixed.error as
      | { readonly code?: unknown; readonly summary?: unknown }
      | undefined;
    expect(mixedError?.code).toBe("change.role.forbidden");
    expect(String(mixedError?.summary)).toContain(
      "security is confirmed only by the owner's answer to a gate",
    );
    expect(mixedTarget.readContractFile()).toBe(mixedBefore);
    expect(mixedTarget.events()).toHaveLength(0);
    expect(mixedTarget.commits).toHaveLength(0);
    expect(storedContract(mixedTarget).flags.active).not.toContain("contract");
    mixedTarget.dispose();
    harness = undefined;

    const allActive = activeOwnerOnly.replace(
      'flags: {active: ["security", "data", "irreversible", "protected-path"], removed: [], risks: []}',
      'flags: {active: ["contract", "security", "data", "irreversible", "protected-path"], removed: [], risks: []}',
    );
    const replayTarget = createHarness({ contract: allActive });
    harness = replayTarget;
    const replayBefore = replayTarget.readContractFile();
    const allActiveMixed = await invoke(
      replayTarget,
      ["classify", CHANGE_REF, "--confirm", "contract,security"],
      { "--confirm": "contract,security", "--role": "pm" },
    );
    const allActiveError = allActiveMixed.error as
      | { readonly code?: unknown; readonly summary?: unknown }
      | undefined;
    expect(allActiveError?.code).toBe("change.role.forbidden");
    expect(String(allActiveError?.summary)).toContain(
      "security is confirmed only by the owner's answer to a gate",
    );
    expect(replayTarget.readContractFile()).toBe(replayBefore);
    expect(replayTarget.events()).toHaveLength(0);
    expect(replayTarget.commits).toHaveLength(0);
  });

  test("PM flags confirm and remove with a VFACT-, owner-only flags confirm with the owner role, and owner removal needs the owner answer", async () => {
    for (const flag of PM_FLAGS) {
      const target = createHarness({ contract: CONTRACT_AT_FOUR });
      harness = target;
      const confirmed = await invoke(target, ["classify", CHANGE_REF, "--confirm", flag], {
        "--confirm": flag,
        "--role": "pm",
      });
      expect(confirmed.arm).toBe("contract");
      expect(storedContract(target).flags.active).toContain(flag);
      expect(target.events().filter((event) => event.kind === "change.classified")).toHaveLength(1);

      const before = target.readContractFile();
      const withoutFact = await invoke(target, ["classify", CHANGE_REF, "--remove", flag], {
        "--remove": flag,
        "--role": "pm",
      });
      const error = withoutFact.error as { readonly code?: unknown } | undefined;
      expect(error?.code).toBe("change.role.forbidden");
      expect(target.readContractFile()).toBe(before);
      expect(storedContract(target).flags.active).toContain(flag);

      const removed = await invoke(
        target,
        ["classify", CHANGE_REF, "--remove", flag, "--reason", "VFACT-02"],
        { "--remove": flag, "--reason": "VFACT-02", "--role": "pm" },
      );
      expect(removed.arm).toBe("contract");
      expect(storedContract(target).flags.active).not.toContain(flag);
      expect(storedContract(target).flags.removed).toEqual([{ flag, reason: "VFACT-02" }]);
      target.dispose();
      harness = undefined;
    }

    for (const flag of OWNER_ONLY_FLAGS) {
      let answered = false;
      const target = createHarness({
        contract: CONTRACT_AT_FOUR,
        hasOwnerAnswer: (_ref, candidate) => answered && candidate === flag,
      });
      harness = target;
      const confirmed = await invoke(target, ["classify", CHANGE_REF, "--confirm", flag], {
        "--confirm": flag,
        "--role": "owner",
      });
      expect(confirmed.arm).toBe("contract");
      expect(storedContract(target).flags.active).toContain(flag);

      const before = target.readContractFile();
      const refused = await invoke(target, ["classify", CHANGE_REF, "--remove", flag], {
        "--remove": flag,
        "--role": "owner",
      });
      const error = refused.error as { readonly code?: unknown } | undefined;
      expect(error?.code).toBe("change.role.forbidden");
      expect(target.readContractFile()).toBe(before);
      expect(storedContract(target).flags.active).toContain(flag);

      answered = true;
      const removed = await invoke(target, ["classify", CHANGE_REF, "--remove", flag], {
        "--remove": flag,
        "--role": "owner",
      });
      expect(removed.arm).toBe("contract");
      expect(storedContract(target).flags.active).not.toContain(flag);
      expect(storedContract(target).flags.removed).toEqual([{ flag, reason: "classify write" }]);
      target.dispose();
      harness = undefined;
    }
  });
});

describe("TC-CLI-004 classify on a change with no contract and with an unknown milestone (R-2, N-14)", () => {
  test("a change with no contract answers the stored-document refusal and names the first action", async () => {
    const target = createHarness();
    harness = target;
    const refused = await invoke(target, ["classify", CHANGE_REF, "--confirm", "contract"], {
      "--confirm": "contract",
      "--role": "pm",
    });
    const error = refused.error as
      | { readonly code?: unknown; readonly summary?: unknown }
      | undefined;
    expect(error?.code).toBe("change.schema.invalid");
    expect(String(error?.summary)).toContain("no contract is stored");
    expect(String(error?.summary)).toContain(`next: contract set ${CHANGE_REF}`);
    expect(target.events()).toHaveLength(0);
    expect(target.commits).toHaveLength(0);
  });

  test("classify passes a milestone-carrying contract when the milestone source is unreadable (N-14)", async () => {
    const withMilestone = CONTRACT_AT_FOUR.replace(
      'kind: "feature"',
      'kind: "feature"\nmilestone: "M4: test milestone"',
    );
    const target = createHarness({ contract: withMilestone });
    harness = target;
    const confirmed = await invoke(target, ["classify", CHANGE_REF, "--confirm", "contract"], {
      "--confirm": "contract",
      "--role": "pm",
    });
    expect(confirmed.arm).toBe("contract");
    expect(storedContract(target).flags.active).toEqual(["contract"]);
  });
});

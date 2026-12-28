/**
 * TC-03 — a PM correction is recorded with its evidence and the shape
 * recomputes; a removal without a resolvable `VFACT-`, or an owner-only removal
 * without the owner's answer, is refused with nothing written (GH-437 PH-02;
 * AC-03, PROOF-03).
 */
import { afterEach, describe, expect, test } from "bun:test";
import { deriveWorkflowShape } from "@delivery-os/core";
import {
  CHANGE_REF,
  CONTRACT_V1,
  createHarness,
  type Harness,
  invoke,
  storedContract,
} from "../fixtures/contract/write/harness";

const CONTRACT_WITH_FLAG = CONTRACT_V1.replace(
  "flags: {active: [], removed: [], risks: []}",
  'flags: {active: ["environment-bound"], removed: [], risks: []}',
);

let harness: Harness | undefined;
afterEach(() => {
  harness?.dispose();
  harness = undefined;
});

describe("TC-03 a PM correction is recorded with its VFACT-", () => {
  test("a removal with a resolvable VFACT- lands, recomputes the shape and records the event", async () => {
    const target = createHarness({ contract: CONTRACT_WITH_FLAG });
    harness = target;

    const removed = await invoke(
      target,
      [
        "classify",
        CHANGE_REF,
        "--remove",
        "environment-bound",
        "--reason",
        "VFACT-01: the touched surface is not environment-bound",
      ],
      {
        "--remove": "environment-bound",
        "--reason": "VFACT-01: the touched surface is not environment-bound",
        "--role": "pm",
      },
    );
    expect(removed.arm).toBe("contract");
    expect(storedContract(target).flags.active).toEqual([]);
    expect(storedContract(target).flags.removed).toEqual([
      {
        flag: "environment-bound",
        reason: "VFACT-01: the touched surface is not environment-bound",
      },
    ]);
    // The shape recomputes from the stored flags: one phase and one active flag
    // is flagged, and the removal leaves light.
    expect(deriveWorkflowShape(storedContract(target))).toBe("light");
    const classified = target.events().filter((event) => event.kind === "change.classified");
    expect(classified).toHaveLength(1);
    expect(classified[0]?.payload.reference).toBe(
      "VFACT-01: the touched surface is not environment-bound",
    );
  });

  test("a PM removal without a VFACT- is refused and writes nothing", async () => {
    const target = createHarness({ contract: CONTRACT_WITH_FLAG });
    harness = target;
    const before = target.readContractFile();

    const refused = await invoke(
      target,
      ["classify", CHANGE_REF, "--remove", "environment-bound"],
      { "--remove": "environment-bound", "--role": "pm" },
    );
    const error = refused.error as
      | { readonly code?: unknown; readonly summary?: unknown }
      | undefined;
    expect(error?.code).toBe("change.role.forbidden");
    expect(String(error?.summary)).toContain("VFACT-");
    expect(target.events()).toHaveLength(0);
    expect(target.readContractFile()).toBe(before);
    expect(deriveWorkflowShape(storedContract(target))).toBe("flagged");
  });

  test("GH-553 regression matrix covers all four owner-only flags and preserved PM flows", async () => {
    const ownerFlags = ["security", "data", "irreversible", "protected-path"] as const;
    for (const flag of ownerFlags) {
      let answered = false;
      const target = createHarness({
        contract: CONTRACT_V1,
        hasOwnerAnswer: (_ref, candidate) => answered && candidate === flag,
      });
      harness = target;
      const before = target.readContractFile();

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
      expect(String(error?.summary)).toContain("flags.active");
      expect(target.readContractFile()).toBe(before);
      expect(target.events()).toHaveLength(0);
      expect(target.commits).toHaveLength(0);
      expect(storedContract(target).revision).toBe(1);
      expect(storedContract(target).flags.active).not.toContain(flag);

      const confirmed = await invoke(target, ["classify", CHANGE_REF, "--confirm", flag], {
        "--confirm": flag,
        "--role": "owner",
      });
      expect(confirmed.arm).toBe("contract");
      expect(storedContract(target).flags.active).toContain(flag);
      expect(target.events().filter((event) => event.kind === "change.classified")).toHaveLength(1);
      expect(target.commits).toHaveLength(1);

      const afterConfirm = target.readContractFile();
      const unsignedRemoval = await invoke(target, ["classify", CHANGE_REF, "--remove", flag], {
        "--remove": flag,
        "--role": "owner",
      });
      const removalError = unsignedRemoval.error as { readonly code?: unknown } | undefined;
      expect(removalError?.code).toBe("change.role.forbidden");
      expect(target.readContractFile()).toBe(afterConfirm);
      expect(storedContract(target).flags.active).toContain(flag);
      expect(target.events().filter((event) => event.kind === "change.classified")).toHaveLength(1);
      expect(target.commits).toHaveLength(1);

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

    const pmFlags = ["contract", "environment-bound", "first-of-a-kind", "thin-coverage"] as const;
    for (const flag of pmFlags) {
      const target = createHarness({ contract: CONTRACT_V1 });
      harness = target;
      const confirmed = await invoke(target, ["classify", CHANGE_REF, "--confirm", flag], {
        "--confirm": flag,
        "--role": "pm",
      });
      expect(confirmed.arm).toBe("contract");
      expect(storedContract(target).flags.active).toContain(flag);

      const before = target.readContractFile();
      const refused = await invoke(target, ["classify", CHANGE_REF, "--remove", flag], {
        "--remove": flag,
        "--role": "pm",
      });
      const error = refused.error as
        | { readonly code?: unknown; readonly summary?: unknown }
        | undefined;
      expect(error?.code).toBe("change.role.forbidden");
      expect(String(error?.summary)).toContain("VFACT-");
      expect(target.readContractFile()).toBe(before);
      expect(storedContract(target).flags.active).toContain(flag);

      const reason = "VFACT-01: removal is verified";
      const removed = await invoke(
        target,
        ["classify", CHANGE_REF, "--remove", flag, "--reason", reason],
        { "--remove": flag, "--reason": reason, "--role": "pm" },
      );
      expect(removed.arm).toBe("contract");
      expect(storedContract(target).flags.active).not.toContain(flag);
      expect(storedContract(target).flags.removed).toEqual([{ flag, reason }]);
      expect(target.commits).toHaveLength(2);
      target.dispose();
      harness = undefined;
    }
  });

  test("an owner-only flag is refused until the owner's answer is recorded", async () => {
    const unsigned = createHarness({ contract: CONTRACT_WITH_FLAG });
    harness = unsigned;
    const confirmed = await invoke(unsigned, ["classify", CHANGE_REF, "--confirm", "security"], {
      "--confirm": "security",
      "--role": "owner",
    });
    expect(confirmed.arm).toBe("contract");
    const before = unsigned.readContractFile();
    const refused = await invoke(unsigned, ["classify", CHANGE_REF, "--remove", "security"], {
      "--remove": "security",
      "--role": "owner",
    });
    const error = refused.error as { readonly code?: unknown } | undefined;
    expect(error?.code).toBe("change.role.forbidden");
    expect(unsigned.readContractFile()).toBe(before);
    expect(storedContract(unsigned).flags.active).toContain("security");
    unsigned.dispose();
    harness = undefined;

    const signed = createHarness({
      contract: CONTRACT_WITH_FLAG,
      hasOwnerAnswer: (_ref, flag) => flag === "security",
    });
    harness = signed;
    await invoke(signed, ["classify", CHANGE_REF, "--confirm", "security"], {
      "--confirm": "security",
      "--role": "owner",
    });
    const removed = await invoke(signed, ["classify", CHANGE_REF, "--remove", "security"], {
      "--remove": "security",
      "--role": "owner",
    });
    expect(removed.arm).toBe("contract");
    expect(storedContract(signed).flags.active).not.toContain("security");
    expect(storedContract(signed).flags.removed).toEqual([
      { flag: "security", reason: "classify write" },
    ]);
  });
});

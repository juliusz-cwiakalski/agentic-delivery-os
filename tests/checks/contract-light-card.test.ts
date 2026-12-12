/**
 * TC-CARD-001 — the interim light-card rule holds only for a typed block or a
 * complete diagnosis in one phase, the contract author's recorded role is the
 * commit `Role:` trailer value, and no classification is invented (GH-435 F-11,
 * AC-F11-1, DEC-15).
 */
import { describe, expect, test } from "bun:test";
import { decideLightCard } from "@delivery-os/core";
import { CAPSULE_PAYLOAD_FIELDS, CHANGE_WRITER_ROLES } from "@delivery-os/core/contracts";

describe("TC-CARD-001 the light-card rule holds only for a typed block or complete diagnosis in one phase", () => {
  test("the light-card rule holds only for a typed block or complete diagnosis in one phase", () => {
    // 1. A typed block and a complete diagnosis each permit the PM's card.
    const typed = decideLightCard({
      typedBlock: "present",
      diagnosis: "incomplete",
      expectedPhases: 1,
    });
    expect([typed.shape, typed.author]).toEqual(["light-card", "pm"]);
    const diagnosed = decideLightCard({
      typedBlock: "absent",
      diagnosis: "complete",
      expectedPhases: 1,
    });
    expect([diagnosed.shape, diagnosed.author]).toEqual(["light-card", "pm"]);

    // 2. No diagnosis routes to the contract author.
    const undiagnosed = decideLightCard({
      typedBlock: "absent",
      diagnosis: "absent",
      expectedPhases: 1,
    });
    expect([undiagnosed.shape, undiagnosed.author]).toEqual(["contract", "contract-author"]);
    expect(undiagnosed.reason).toContain("neither a typed block nor a complete diagnosis");
    const malformed = decideLightCard({
      typedBlock: "malformed",
      diagnosis: "incomplete",
      expectedPhases: 1,
    });
    expect(malformed.author).toBe("contract-author");

    // 3. A change that does not fit one phase routes to the contract author.
    const phased = decideLightCard({
      typedBlock: "present",
      diagnosis: "complete",
      expectedPhases: 3,
    });
    expect([phased.shape, phased.author]).toEqual(["contract", "contract-author"]);
    expect(phased.reason).toContain("3 phases");

    // 4. The recorded role is the commit trailer value; the closed event payload
    //    carries no role.
    expect(typed.recordedRole).toBe("contract-author");
    expect(typed.roleChannel).toBe("commit-role-trailer");
    expect(CHANGE_WRITER_ROLES).toContain("contract-author");
    for (const decision of [typed, diagnosed, undiagnosed, malformed, phased]) {
      expect(decision.recordedRole).toBe("contract-author");
    }
    expect([...CAPSULE_PAYLOAD_FIELDS["contract.written"].required].sort()).toEqual([
      "reason",
      "revision",
      "sections",
      "throughCommand",
    ]);
    expect(CAPSULE_PAYLOAD_FIELDS["contract.written"].optional).toEqual([
      "allocations",
      "aliases",
      "deliveryMetadata",
      "storedIds",
    ]);
    expect(CAPSULE_PAYLOAD_FIELDS["contract.written"].required).not.toContain("role");

    // 5. The readiness gate still runs on every shape until T4.
    for (const decision of [typed, diagnosed, undiagnosed, malformed, phased]) {
      expect(decision.readinessGate).toBe("every-shape-until-T4");
    }

    // 6. The rule is a decision over declared inputs, never a model call.
    for (const decision of [typed, diagnosed, undiagnosed, malformed, phased]) {
      expect(decision.modelCall).toBe(false);
    }
    // The same inputs yield the same decision, byte for byte.
    expect(
      decideLightCard({ typedBlock: "present", diagnosis: "complete", expectedPhases: 1 }),
    ).toEqual(typed);
  });
});

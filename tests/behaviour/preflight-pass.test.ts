/**
 * TC-PREFLIGHT-007 — a pass writes no artifact byte while the gate runtime
 * appends exactly one non-gating `gate.outcome`, a capsule refusal is disclosed
 * beside the unchanged verdict, every miss exits 1 with an envelope `RFIND-`,
 * and no model, provider or network call is reached (GH-435 F-5, AC-F5-7,
 * EVT-GATE-OUTCOME, NFR-4, NFR-5).
 */
import { describe, expect, test } from "bun:test";
import {
  compactContract,
  emitContractDocument,
  PREFLIGHT_GATE_SET,
  parseContractValue,
  payloadFieldViolations,
  runPreflight,
} from "@delivery-os/core";
import { CAPSULE_EVENT_KINDS, CAPSULE_PAYLOAD_FIELDS } from "@delivery-os/core/contracts";
import {
  baseValue,
  CHANGE_REF,
  canonical,
  createPreflightHarness,
} from "../fixtures/contract/preflight/harness";

/** The artifacts a run could write; the capsule event log is not one. */
const artifacts = (harness: ReturnType<typeof createPreflightHarness>): readonly string[] =>
  harness.folderFiles().filter((name) => name !== "events.jsonl");

describe("TC-PREFLIGHT-007 a pass writes no artifact byte, the gate runtime appends one non-gating gate.outcome, and every miss exits 1", () => {
  test("a pass writes no artifact byte, the gate runtime appends one non-gating gate.outcome, and every miss exits 1", async () => {
    // 1. Snapshot the artifacts and the capsule tail.
    const harness = createPreflightHarness();
    try {
      const beforeArtifacts = artifacts(harness);
      const beforeBytes = harness.contractBytes();
      const beforeEvents = harness.events().length;

      // 2. A clean run exits 0 and changes no artifact byte.
      const outcome = await harness.run([CHANGE_REF]);
      expect(outcome.exitCode).toBe(0);
      expect(artifacts(harness)).toEqual(beforeArtifacts);
      expect(harness.contractBytes()).toBe(beforeBytes);

      // 3. Exactly one gate.outcome under the delivered verify writer and payload.
      const gateEvents = harness
        .events()
        .filter((event) => event.kind === "gate.outcome")
        .slice(beforeEvents);
      expect(gateEvents).toHaveLength(1);
      const event = gateEvents[0];
      expect(event?.writer).toBe("verify");
      expect(Object.keys(event?.payload ?? {}).sort()).toEqual(["gateSet", "gates", "headSha"]);
      expect(payloadFieldViolations("gate.outcome", event?.payload ?? {})).toEqual([]);
      expect([...CAPSULE_PAYLOAD_FIELDS["gate.outcome"].required].sort()).toEqual([
        "gateSet",
        "gates",
        "headSha",
      ]);
      expect(CAPSULE_PAYLOAD_FIELDS["gate.outcome"].optional).toEqual([
        "tier",
        "productTreeHash",
        "baseTreeHash",
        "toolchainHash",
        "reusedFromSha",
      ]);
      const payload = event?.payload ?? {};
      expect(payload.gateSet).toBe(PREFLIGHT_GATE_SET);
      expect(payload.headSha).toBe("sha-preflight-1");
      const gates = payload.gates;
      expect(gates.map((entry) => entry.gateId)).toEqual([
        "citations",
        "versions",
        "commands",
        "literals",
        "gates",
        "obligations",
        "typed-block",
      ]);
      // The append is non-gating and still uses the delivered gate.outcome kind;
      // GH-438 adds gate.run beside it under envelope v4.
      expect(CAPSULE_EVENT_KINDS).toContain("gate.outcome");
      expect(CAPSULE_EVENT_KINDS).toContain("gate.run");
      const data = outcome.envelope?.data as Record<string, unknown>;
      expect(data.verdict).toBe("pass");
      expect((data.gateOutcome as Record<string, unknown>).appended).toBe(true);

      // 4. A capsule refusal is disclosed beside the unchanged verdict.
      const refusing = createPreflightHarness({ refuseCapsule: true });
      try {
        const refused = await refusing.run([CHANGE_REF]);
        expect(refused.exitCode).toBe(0);
        const refusedData = refused.envelope?.data as Record<string, unknown>;
        expect(refusedData.verdict).toBe("pass");
        expect(refusedData.gateOutcome).toMatchObject({
          appended: false,
          code: "capsule.event-cap",
        });
        expect(artifacts(refusing)).toEqual(["chg-GH-902-contract.yaml"]);
      } finally {
        refusing.dispose();
      }

      // 5. A miss exits 1 with the mechanical identifier and no finding store.
      const failing = createPreflightHarness({ pathExists: () => false });
      try {
        const missed = await failing.run([CHANGE_REF]);
        expect(missed.exitCode).toBe(1);
        const error = missed.envelope?.error as Record<string, unknown>;
        expect(String(error.summary)).toMatch(/finding RFIND-[0-9]{2}$/u);
        // F-25: the field, the finding, the report and the gate append are
        // carried through the envelope's `detail`, not lost in the prose.
        const detail = missed.envelope?.detail as Record<string, unknown>;
        expect(detail.field).toBeDefined();
        expect(String(detail.finding)).toMatch(/^RFIND-[0-9]{2}$/u);
        expect(detail.report).toBeDefined();
        expect((detail.gateOutcome as { readonly appended?: boolean }).appended).toBe(true);
        expect(artifacts(failing)).toEqual(["chg-GH-902-contract.yaml"]);
        // The miss still records its one non-gating gate.outcome.
        expect(failing.events().filter((event) => event.kind === "gate.outcome")).toHaveLength(1);
      } finally {
        failing.dispose();
      }

      // 6. No model, provider or network port is reached: the runtime is the
      //    only source of every fact, and it reached no gateway.
      const report = await runPreflight(harness.runtime, CHANGE_REF);
      expect(report.ok).toBe(true);
      expect(harness.runs.every((run) => run.argv[0] === "bun")).toBe(true);
      // No artifact byte is written by the domain run either.
      expect(harness.contractBytes()).toBe(canonical(baseValue()));
    } finally {
      harness.dispose();
    }
  });
});

describe("TC-PREFLIGHT-007 an unreadable milestone source is disclosed and applies no rule (N-14)", () => {
  test("the preflight passes a milestone-carrying contract offline and discloses that the rule was not applied", async () => {
    const value = baseValue();
    value.milestone = "M4: test milestone";
    const parsed = parseContractValue(value);
    if (!parsed.ok) throw new Error("the milestone fixture does not parse");
    const compacted = compactContract(parsed.document, {
      gateNames: ["pnpm check", "git diff --check"],
    });
    if (!compacted.ok) throw new Error("the milestone fixture does not compact");
    const harness = createPreflightHarness({
      contract: emitContractDocument(compacted.document),
    });
    try {
      // The production provider resolves the milestone and answers `undefined`
      // when the source cannot be read (no tracker, no pm-notes milestone).
      const runtime = { ...harness.runtime, milestone: async () => undefined };
      const outcome = await runPreflight(runtime, CHANGE_REF);
      expect(outcome.ok).toBe(true);
      if (!outcome.ok) return;
      expect(outcome.report.disclosures).toEqual([
        "the milestone source is unreadable; the milestone rule was not applied",
      ]);
      expect(outcome.report.counts.misses).toBe(0);
    } finally {
      harness.dispose();
    }
  });

  test("a none header passes when the source is unreadable and when it was read as no milestone (S-2)", async () => {
    // The base contract carries `milestone: none`; the exemption's literal is
    // never read as a milestone title, and no rule runs on an unread fact.
    const unreadHarness = createPreflightHarness();
    try {
      const unread = await runPreflight(
        { ...unreadHarness.runtime, milestone: async () => undefined },
        CHANGE_REF,
      );
      expect(unread.ok).toBe(true);
      if (!unread.ok) return;
      expect(unread.report.counts.misses).toBe(0);
      expect(unread.report.disclosures).toEqual([
        "the milestone source is unreadable; the milestone rule was not applied",
      ]);
    } finally {
      unreadHarness.dispose();
    }

    const readNoneHarness = createPreflightHarness();
    try {
      const readNone = await runPreflight(
        { ...readNoneHarness.runtime, milestone: { required: false } },
        CHANGE_REF,
      );
      expect(readNone.ok).toBe(true);
      if (!readNone.ok) return;
      expect(readNone.report.counts.misses).toBe(0);
      expect(readNone.report.disclosures).toBeUndefined();
    } finally {
      readNoneHarness.dispose();
    }
  });
});

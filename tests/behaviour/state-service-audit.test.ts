/**
 * TC-05 / AC-05 / PROOF-05 (GH-489 PH-02) — after the service writes, `state
 * verify` finds the ledger append-only, sequence- and checksum-continuous, and a
 * torn tail is still detected with its position; a mid-record tear is refused
 * `state.store.torn` with zero mutation.
 */
import { describe, expect, test } from "bun:test";
import { chmodSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createNodeServiceEdge } from "../../packages/adapters/src/service/index";
import { STATE_SCHEMA_VERSION } from "../../packages/core/src/contracts/index";
import { buildRecord, serializeRecord, verifyLedger } from "../../packages/core/src/state/ledger";
import {
  createNodeStateEdge,
  createStateStore,
} from "../../packages/core/src/state/index";
import {
  createStateServiceEngine,
  createStateServiceGroupCommitWriter,
} from "../../packages/core/src/state/service/index";

const encoder = new TextEncoder();

const identityOf = (root: string) => ({
  level: "local" as const,
  workspaceId: "default",
  fenceNamespace: "cli",
  schemaVersion: STATE_SCHEMA_VERSION,
  stateDirectory: root,
});

const appendRecords = (
  writer: ReturnType<typeof createStateServiceGroupCommitWriter>,
  ledgerPath: string,
  count: number,
): void => {
  for (let ordinal = 1; ordinal <= count; ordinal += 1) {
    const committed = writer.appendBatch({ path: ledgerPath }, [
      { kind: "audit", recordKey: `audit:${ordinal}`, payload: { ordinal } },
    ]);
    if (!committed.ok) throw new Error(`append failed: ${committed.detail}`);
  }
};

describe("TC-05 ledger audit after service writes", () => {
  test("state verify stays continuous and a terminal tear is recovered", () => {
    const root = mkdtempSync(join(tmpdir(), "gh489-audit-"));
    try {
      chmodSync(root, 0o700);
      const edge = createNodeServiceEdge();
      const ledgerPath = join(root, "ledger.default.jsonl");
      const store = createStateStore(identityOf(root), {
        driver: "jsonl",
        edge: createNodeStateEdge(),
      });
      const engine = createStateServiceEngine();
      const writer = createStateServiceGroupCommitWriter(edge, engine);
      appendRecords(writer, ledgerPath, 10);

      const integrity = store.checkIntegrity();
      expect(integrity.ok).toBe(true);
      if (integrity.ok) {
        expect(integrity.value.evidence.recordCount).toBe(10);
      }
      expect(verifyLedger(edge.readText(ledgerPath) ?? "").status).toBe("verified");

      // A crash wrote a partial frame (no trailing newline): the delivered verify
      // still reports it with its position.
      const partial = encoder.encode('{"schemaVersion":"delivery.state.v1","kind":"partial"');
      edge.writeAt(ledgerPath, edge.byteSize(ledgerPath), partial);
      const torn = verifyLedger(edge.readText(ledgerPath) ?? "");
      expect(torn.status).toBe("torn");
      if (torn.status === "torn") {
        expect(torn.variant).toBe("truncated-tail");
        expect(torn.position).toBe(11);
      }

      // The next group commit truncates the terminal partial frame and lands.
      const recovered = writer.appendBatch({ path: ledgerPath }, [
        { kind: "audit", recordKey: "audit:11", payload: { ordinal: 11 } },
      ]);
      expect(recovered.ok).toBe(true);
      const afterRecovery = store.checkIntegrity();
      expect(afterRecovery.ok).toBe(true);
      if (afterRecovery.ok) expect(afterRecovery.value.evidence.recordCount).toBe(11);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("a mid-record tear is refused state.store.torn with zero mutation", () => {
    const root = mkdtempSync(join(tmpdir(), "gh489-audit-mid-"));
    try {
      chmodSync(root, 0o700);
      const edge = createNodeServiceEdge();
      const ledgerPath = join(root, "ledger.default.jsonl");
      const first = buildRecord("audit", "audit:1", 1, { ordinal: 1 });
      const second = buildRecord("audit", "audit:2", 2, { ordinal: 2 });
      const midRecord =
        serializeRecord(first) + '{"garbage":true}\n' + serializeRecord(second);
      edge.writeAt(ledgerPath, 0, encoder.encode(midRecord));
      const before = edge.readText(ledgerPath);

      const engine = createStateServiceEngine();
      const writer = createStateServiceGroupCommitWriter(edge, engine);
      const refused = writer.appendBatch({ path: ledgerPath }, [
        { kind: "audit", recordKey: "audit:3", payload: { ordinal: 3 } },
      ]);
      expect(refused.ok).toBe(false);
      if (!refused.ok) {
        expect(refused.code).toBe("state.store.torn");
        expect(refused.position).toBe(2);
      }
      // Zero mutation: the torn ledger is byte-identical after the refusal.
      expect(edge.readText(ledgerPath)).toBe(before);
      const verification = verifyLedger(before ?? "");
      expect(verification.status).toBe("torn");
      if (verification.status === "torn") expect(verification.position).toBe(2);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

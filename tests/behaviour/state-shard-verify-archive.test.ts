/**
 * GH-487 TC-04 (AC-04, AC-30): state verify covers sealed segments, their
 * continuity, the manifest digests and the group store's audit chain; a
 * tampered segment or manifest digest refuses instead of being served.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { sealByCloseout } from "../fixtures/state/split-harness";
import {
  acquire,
  append,
  archiveManifest,
  archiveSegments,
  manifestFiles,
  makeRoot,
  openStore,
  removeRoot,
  runState,
  ledgerIn,
  readRecords,
  groupLedgerPath,
  identityFor,
  shardDirectory,
  shardExists,
  tamperChecksumAt,
  tamperDigestInJson,
} from "../fixtures/state/shard-harness";
import { mutateAuditRecord, seedAuditPairs } from "../fixtures/state/harness";

const REF = "GH-487";

describe("AC-04 verify covers the archive", () => {
  test("a healthy archive verifies; a tampered segment and a tampered digest refuse", async () => {
    const root = makeRoot("verify-archive");
    try {
      const store = openStore(root);
      const handle = acquire(store, "writer");
      sealByCloseout(store, handle, REF);
      store.releaseFence(handle);
      const shard = shardDirectory(root, REF);
      expect(shardExists(root, REF)).toBe(true);
      const segments = archiveSegments(shard);
      const manifests = manifestFiles(shard);
      expect(segments).toHaveLength(1);
      expect(manifests).toHaveLength(1);
      expect(archiveManifest(shard)).toBeDefined();

      const healthy = await runState(["--shard", REF], store);
      expect(healthy.exitCode).toBe(0);

      const segment = segments[0];
      if (segment === undefined) return;
      const pristine = readFileSync(segment);
      tamperChecksumAt(segment, 1);
      const torn = await runState(["--shard", REF], store);
      expect(torn.exitCode).toBe(2);
      expect(`${torn.stdout}${torn.stderr}`).toMatch(/torn|checksum|manifest/iu);

      writeFileSync(segment, pristine, { mode: 0o600 });
      const manifest = manifests[0];
      if (manifest === undefined) return;
      tamperDigestInJson(manifest);
      const digest = await runState(["--shard", REF], store);
      expect(digest.exitCode).toBe(2);
      expect(`${digest.stdout}${digest.stderr}`).toMatch(/torn|digest|manifest/iu);
    } finally {
      removeRoot(root);
    }
  });
});

describe("RFIND-13 state verify checks the audit keyed chain", () => {
  test("an intact chain passes and a rewritten record with a recomputed checksum refuses", async () => {
    const root = makeRoot("verify-audit-chain");
    try {
      const store = openStore(root);
      seedAuditPairs(store, 2);
      const healthy = await runState(["--shard", "group"], store);
      expect(healthy.exitCode).toBe(0);

      // Rewrite one audit payload and recompute the unkeyed FNV checksum: the
      // frame verifier passes, the keyed chain does not.
      mutateAuditRecord(
        identityFor(root),
        { kind: "audit.invocation", occurrence: 0 },
        (payload) => {
          payload.runId = "tampered-run";
        },
      );
      const tampered = await runState(["--shard", "group"], store);
      expect(tampered.exitCode).toBe(2);
      expect(`${tampered.stdout}${tampered.stderr}`).toMatch(/torn|audit|chain/iu);
    } finally {
      removeRoot(root);
    }
  });
});

describe("RFIND-17 state.salvage is shard-local", () => {
  test("a change shard's salvage lands in that shard and verifies there", async () => {
    const root = makeRoot("salvage-shard");
    try {
      const store = openStore(root);
      const seed = store.acquireFence("seed", REF);
      if (!seed.ok) throw new Error(seed.error.code);
      for (const index of [1, 2]) {
        expect(
          append(store, seed.value.handle, {
            kind: "phase.transition",
            recordKey: `phase.transitions:${REF}`,
            payload: { changeRef: REF, phaseId: `PH-0${index}`, operation: "complete" },
            workItemRef: REF,
          }).ok,
        ).toBe(true);
      }
      store.releaseFence(seed.value.handle);

      const shard = shardDirectory(root, REF);
      const ledger = ledgerIn(shard);
      if (ledger === undefined) throw new Error("no shard ledger");
      const text = readFileSync(ledger, "utf8");
      writeFileSync(ledger, text.slice(0, -10), { mode: 0o600 });

      const fence = store.acquireFence("salvage-writer", REF);
      expect(fence.ok).toBe(true);
      if (!fence.ok) return;
      const salvaged = store.salvage(fence.value.handle);
      expect(salvaged.ok).toBe(true);
      if (salvaged.ok) expect(salvaged.value.salvaged).toBe(true);
      store.releaseFence(fence.value.handle);

      expect(readRecords(ledger).some((record) => record.kind === "state.salvage")).toBe(true);
      if (existsSync(groupLedgerPath(root))) {
        expect(
          readRecords(groupLedgerPath(root)).some((record) => record.kind === "state.salvage"),
        ).toBe(false);
      }
      const verified = await runState(["--shard", REF], store);
      expect(verified.exitCode).toBe(0);
    } finally {
      removeRoot(root);
    }
  });
});

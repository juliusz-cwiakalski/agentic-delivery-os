/**
 * GH-487 TC-04 (AC-04, AC-30): state verify covers sealed segments, their
 * continuity, the manifest digests and the group store's audit chain; a
 * tampered segment or manifest digest refuses instead of being served.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";
import { sealByCloseout } from "../fixtures/state/split-harness";
import {
  acquire,
  archiveManifest,
  archiveSegments,
  manifestFiles,
  makeRoot,
  openStore,
  removeRoot,
  runState,
  shardDirectory,
  shardExists,
  tamperChecksumAt,
  tamperDigestInJson,
} from "../fixtures/state/shard-harness";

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

/**
 * TC-08 / PROOF-08 — the current-truth state spec and the state command
 * reference state the new trust boundary honestly (GH-486 AC-08).
 *
 * The assertions read the committed pages: a size-fresh indexed read serves
 * without a whole-ledger verification, a tear is detected by a size-changing
 * rebuild or the explicit verify (never assumed on every read), and neither
 * page claims a whole-ledger verification on every read.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const STATE_LAYER = "doc/spec/features/feature-state-layer.md";
const STATE_REF = "doc/planning/oss-tooling/milestones/m6/commands/state.md";
const TDR_0004 = "doc/decisions/TDR-0004-state-storage-engine.md";

const read = (relative: string): string => {
  const path = join(ROOT, relative);
  if (!existsSync(path)) throw new Error(`expected page is missing: ${relative}`);
  return readFileSync(path, "utf8");
};

const bullet = (text: string, label: string): string => {
  const start = text.indexOf(label);
  if (start < 0) throw new Error(`expected marker is missing: ${label}`);
  const rest = text.slice(start);
  const end = rest.indexOf("\n- **");
  return end < 0 ? rest : rest.slice(0, end);
};

const sectionBetween = (text: string, startHeading: string, endHeading: string): string => {
  const start = text.indexOf(startHeading);
  if (start < 0) throw new Error(`expected heading is missing: ${startHeading}`);
  const rest = text.slice(start);
  const end = rest.indexOf(endHeading);
  if (end < 0) throw new Error(`expected heading is missing: ${endHeading}`);
  return rest.slice(0, end);
};

const lineWith = (text: string, prefix: string): string => {
  const line = text.split("\n").find((candidate) => candidate.startsWith(prefix));
  if (line === undefined) throw new Error(`expected line is missing: ${prefix}`);
  return line;
};

/** The post-creation mechanism this change replaces; neither page may keep it. */
const STALE_PERMISSION_WORDING: readonly RegExp[] = [
  /applied after creation/i,
  /mode[- ]set[- ]after[- ]creation/i,
  /\bmode set after creation\b/i,
  /\bset after creation\b/i,
];

/** Over-claims this change rules out: whole-ledger verification is never per read. */
const OVER_CLAIMS: readonly RegExp[] = [
  /every read verifies the whole ledger/i,
  /verifies the whole ledger on every read/i,
  /each read verifies the whole ledger/i,
  /whole-ledger verification on every read/i,
];

describe("TC-08 the current truth states the new trust boundary", () => {
  test("the tear-detection bullet states the size-fresh boundary and explicit-verify detection", () => {
    const tear = bullet(read(STATE_LAYER), "**Torn-state detection:**");
    expect(tear.length).toBeGreaterThan(0);
    // The size-fresh boundary is named, plus the explicit verify and a rebuild.
    for (const token of [
      "size-fresh",
      "byte size",
      "whole-ledger verification",
      "state verify",
      "checkIntegrity",
      "rebuild",
    ]) {
      expect(tear, token).toContain(token);
    }
    // A size-changing rebuild is one detection path, and the mid-file tamper is explicit-only.
    expect(tear).toContain("size change");
    expect(tear).toContain("mid-file");
    // The old unconditional claim is gone without the size-fresh qualification.
    expect(tear).not.toMatch(/detected before any value returns/i);
  });

  test("the state-layer page names the bounded-tail append and the size-fresh indexed read", () => {
    const text = read(STATE_LAYER);
    for (const token of [
      "size-fresh",
      "byte size",
      "bounded constant tail window",
      "256 KiB",
      "never the whole ledger",
      "state verify",
      "--wait-ms",
      "--no-wait",
    ]) {
      expect(text, token).toContain(token);
    }
  });

  test("neither page claims a whole-ledger verification on every read", () => {
    for (const page of [STATE_LAYER, STATE_REF]) {
      const text = read(page);
      for (const pattern of OVER_CLAIMS) {
        expect(text).not.toMatch(pattern);
      }
    }
  });

  test("the state reference names the bounded tail, verify, fence wait, overrides and telemetry", () => {
    const text = read(STATE_REF);
    for (const token of [
      "bounded tail",
      "state verify",
      "fence wait",
      "--wait-ms",
      "--no-wait",
      "telemetry",
      "attempts",
      "bound",
    ]) {
      expect(text, token).toContain(token);
    }
    // The delivered default bound, its cap, the environment override and the
    // pacing are named, not just the flag overrides (GH-518 DEC-03).
    expect(text).toContain("8,000 ms");
    expect(text).toContain("30,000 ms");
    expect(text).toContain("JAISHIP_STATE_FENCE_WAIT_MS");
    expect(text).toContain("500 ms");
  });
});

describe("TC-05 the reconciled permission contract states atomic creation at 0700/0600", () => {
  test("the least-privilege permissions bullet states atomic creation with no wider transient mode", () => {
    const permissions = bullet(read(STATE_LAYER), "**Least-privilege permissions:**");
    expect(permissions.length).toBeGreaterThan(0);
    for (const token of [
      "POSIX mode `0700`",
      "`0600`",
      "atomically at creation",
      "before any file is observable",
      "no wider transient mode",
      "independent of the inherited umask",
      "open verifies",
      "state.permission.denied",
      "current-user-only ACL",
    ]) {
      expect(permissions, token).toContain(token);
    }
  });

  test("the Windows platform contract POSIX line states atomic creation and keeps the Windows ACL contract and OQ-2 conditional", () => {
    const contract = sectionBetween(
      read(STATE_LAYER),
      "### Windows platform contract",
      "### Evidence model",
    );
    const posix = lineWith(contract, "- On POSIX the exact bits");
    for (const token of [
      "`0700` (directory)",
      "`0600` (file)",
      "applied atomically at creation",
      "before any file is observable",
      "no wider transient mode",
      "independent of the inherited umask",
      "verified on open",
    ]) {
      expect(posix, token).toContain(token);
    }
    const windows = lineWith(
      contract,
      "- On Windows an equivalent ACL restricted to the current user",
    );
    for (const token of [
      "current user",
      "`icacls`",
      "applied at creation",
      "verified on open",
      "state.permission.denied",
    ]) {
      expect(windows, token).toContain(token);
    }
    expect(contract).toContain("OQ-2");
  });

  test("TDR-0004 §6 states the POSIX exact bits at creation and keeps the Windows ACL and Proposed status", () => {
    const text = read(TDR_0004);
    expect(text).toMatch(/^status: Proposed\s*$/m);
    const section = sectionBetween(
      text,
      "### 6. Windows ACL mechanism",
      "### Constraint Compliance Attestation",
    );
    for (const token of [
      "`win32`",
      "icacls <path> /inheritance:r /grant:r <currentUser>:F",
      "current user",
      "verifies it on open",
      "exact bits 0700/0600 are set at creation",
      "umask cannot widen them",
      "no wider transient mode is exposed",
      "exact-bit checks verify them on open",
    ]) {
      expect(section, token).toContain(token);
    }
  });

  test("neither reconciled page keeps applied-after-creation or mode-set-after-creation wording", () => {
    for (const page of [STATE_LAYER, TDR_0004]) {
      const text = read(page);
      for (const pattern of STALE_PERMISSION_WORDING) {
        expect(text).not.toMatch(pattern);
      }
    }
  });
});

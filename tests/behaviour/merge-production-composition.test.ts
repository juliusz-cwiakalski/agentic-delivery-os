/**
 * TC-ENGINE-050..053 — the production merge composition performs real reads over
 * a real checkout and classifies every refusal by the resolved error-table row.
 *
 * The composition is the shipped `createProductionComposer`; only the provider
 * transport, the credential port, the configuration filesystem, and the spawn
 * seams are injected, so every branch under test is a production branch. The
 * declared exit is always derived from the row (`projectExitCode`), never
 * transcribed.
 */
import { describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createGitMergeSeam } from "@delivery-os/adapters/git";
import {
  buildLandingText,
  emitContractDocument,
  FAST_TIER_STEP_IDS,
  GATE_CHAIN_STEP_IDS,
  GATE_SET_FULL,
  mergeBaseProductTreeIdentity,
  parseCapsuleEvents,
  parseContractValue,
  productTreeIdentity,
  toolchainIdentity,
} from "@delivery-os/core";
import { GITHUB_CLI_MAX_OUTPUT_BYTES } from "../../packages/adapters/src/github/cli-transport";
import { MERGE_COMPOSITION_EMITTABLE_CODES } from "../../packages/cli/src/production";
import { projectExitCode } from "../../packages/cli/src/projection";
import {
  appendDispatchLane,
  appendDispatchLanePush,
  queueParkRecordKey,
  readDispatchLanePushes,
  readDispatchLaneSyncs,
  readQueueParks,
  releaseLandedPeakParks,
  standingPeakPark,
} from "../../packages/core/src/app/index";
import {
  DISPATCH_LANE_PAYLOAD_SCHEMA,
  DISPATCH_LANE_PUSH_PAYLOAD_SCHEMA,
  ERROR_TABLE,
  MERGE_LANDING_DECISION_SCHEMA,
  MERGE_MAX_HUMAN_BYTES,
  MERGE_TRANSACTION_SCHEMA,
  QUEUE_PARK_RECORD_KIND,
  type QueueParkRecord,
  STATE_CHANGE_SHARD_KINDS,
  STATE_ROUTED_KIND_COUNT,
  type StateStorePort,
} from "../../packages/core/src/contracts/index";
import { createParkRecord, evaluateParkRecord } from "../../packages/core/src/domain/index";
import {
  appendMergeGateVerification,
  appendMergeTransaction,
  appendPhaseTransition,
  readBlockerLedger,
  readMergeGateVerifications,
  readMergeLandingDecisions,
  readMergeTransactions,
  readMergeWaivers,
} from "../../packages/core/src/state/index";
import { verificationRecord } from "../fixtures/merge/harness";
import {
  createMergeProductionHarness,
  MERGE_PROD_BASE,
  MERGE_PROD_BRANCH,
  MERGE_PROD_OWNER,
  MERGE_PROD_REF,
  MERGE_PROD_REPOSITORY,
  type MergeProductionHarness,
  type MergeProviderReply,
  type MergeTransportRequest,
} from "../fixtures/merge/production-composition";
import { createNoNetworkGuard } from "../fixtures/verify-gates/cases/network-guard";
import {
  createVerifyGatesProductionHarness,
  normalizeProductionBytes,
  VG_PROD_REF,
  VG_PROD_REPOSITORY,
} from "../fixtures/verify-gates/production-composition";

const exitOf = (code: string): number => {
  const row = ERROR_TABLE.find((entry) => entry.code === code);
  if (row === undefined) throw new Error(`no declared row for ${code}`);
  return projectExitCode(row.projectionClass);
};

const envelopeOf = (run: {
  readonly envelope?: Record<string, unknown>;
}): { readonly data?: Record<string, unknown>; readonly error?: Record<string, unknown> } =>
  (run.envelope ?? {}) as {
    readonly data?: Record<string, unknown>;
    readonly error?: Record<string, unknown>;
  };

const seedVerification = (harness: MergeProductionHarness): void => {
  const read = readMergeGateVerifications(harness.store, MERGE_PROD_REF);
  if (!read.ok || read.records.length === 0) throw new Error("the dry run recorded nothing");
  const last = read.records.at(-1);
  if (last === undefined) throw new Error("no verification record");
  const appended = appendMergeGateVerification(harness.store, {
    record: { ...last, headSha: "0".repeat(40), verifiedAt: "2026-11-18T06:00:00.000Z" },
    fenceToken: "fixture-stale-seed",
  });
  if (!appended.ok) throw new Error(`stale seed failed: ${appended.error.code}`);
};

// The healthy provider reply is the fixture's own composed default: its open
// list carries the real branch tips the checkout holds, so the resolution's
// bounded record read observes the records the fixture committed (GH-366).

describe("TC-ENGINE-050 the production dry run is real, declared, and honest", () => {
  test("exit 0 with the delivered report, one verification record, and real reads", async () => {
    const guard = createNoNetworkGuard();
    const harness = createMergeProductionHarness({ label: "gh293-prod-dry" });
    try {
      const run = await harness.run(["merge", MERGE_PROD_REF, "--dry-run", "--json"]);
      expect(run.exitCode, run.stderr).toBe(0);
      const data = envelopeOf(run).data;
      if (data === undefined) throw new Error("no dry-run data");
      expect(data.result).toBe("verified");
      expect(data.headSha).toBe(harness.headSha);
      expect(Object.hasOwn(data, "squashSha")).toBe(false);
      expect(JSON.stringify(data)).not.toContain("transaction");

      const verifications = readMergeGateVerifications(harness.store, MERGE_PROD_REF);
      expect(verifications.ok && verifications.records).toHaveLength(1);
      const transactions = readMergeTransactions(harness.store, MERGE_PROD_REF);
      expect(transactions.ok && transactions.records).toEqual([]);
      const waivers = readMergeWaivers(harness.store, MERGE_PROD_REF);
      expect(waivers.ok && waivers.records).toEqual([]);

      // The dry run performs the work-item and check-run reads; the
      // request-detail read belongs to the landing path (TC-ENGINE-053).
      const calls = harness.transportCalls.join("\n");
      expect(calls).toContain("/issues/293");
      expect(calls).toContain("/check-runs");
      expect(harness.credentialReads()).toBeGreaterThan(0);
      expect(guard.calls).toEqual([]);

      const text = await harness.run(["merge", MERGE_PROD_REF, "--dry-run"]);
      expect(text.stdout).not.toContain("result=merged");
      expect(text.exitCode).toBe(0);
    } finally {
      guard.restore();
      harness.dispose();
    }
  }, 30_000);

  test("the owner principal is the checkout's repository owner, observable through the waiver effect", async () => {
    const harness = createMergeProductionHarness({
      label: "gh293-prod-principal",
      configYaml: `merge:\n  gate-freshness: 900\n  deploy-expectations:\n    steps: [smoke]\n`,
    });
    try {
      const ownerRun = await harness.run([
        "merge",
        MERGE_PROD_REF,
        "--dry-run",
        "--waive",
        "owner-gate",
        "--waived-by",
        MERGE_PROD_OWNER,
        "--json",
      ]);
      expect(ownerRun.exitCode, ownerRun.stderr).toBe(0);
      const authorizations = envelopeOf(ownerRun).data?.authorizations as
        | readonly Record<string, unknown>[]
        | undefined;
      expect(authorizations?.[0]).toMatchObject({
        gateId: "owner-gate",
        authorizer: MERGE_PROD_OWNER,
        authorized: true,
        gateClass: "owner-review",
      });
      const waivers = readMergeWaivers(harness.store, MERGE_PROD_REF);
      expect(waivers.ok && waivers.records).toEqual([]);

      // A different principal names the repository, the repository name, or a
      // bare ref — none of them is the owner component.
      for (const principal of ["engine-first-merge", "owner/engine-first-merge", MERGE_PROD_REF]) {
        const refused = await harness.run([
          "merge",
          MERGE_PROD_REF,
          "--waive",
          "owner-gate",
          "--waived-by",
          principal,
          "--json",
        ]);
        expect(refused.exitCode, principal).toBe(exitOf("merge.waiver-unauthorized"));
        expect(envelopeOf(refused).error?.code).toBe("merge.waiver-unauthorized");
        expect(String(envelopeOf(refused).error?.summary)).not.toContain("fallback.internal");
      }
      expect(readMergeWaivers(harness.store, MERGE_PROD_REF).ok).toBe(true);
      const after = readMergeWaivers(harness.store, MERGE_PROD_REF);
      expect(after.ok && after.records).toEqual([]);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("the configuration branch exposes exactly the four declared keys", async () => {
    const { readFileSync } = await import("node:fs");
    const catalog = readFileSync(
      join(process.cwd(), "packages/core/src/config/catalog.ts"),
      "utf8",
    );
    const branch = catalog.slice(catalog.indexOf("const MERGE_BRANCH"));
    const keys = [
      ...branch
        .slice(0, branch.indexOf("} as const satisfies"))
        .matchAll(/^\s{4}"?([a-z-]+)"?: \{/gmu),
    ].map((match) => match[1]);
    expect(keys).toEqual(["gate-freshness", "gates", "deploy-expectations", "held-landing-budget"]);
    for (const forbidden of ["owner-principal", "branch-name", "base-ref"]) {
      expect(catalog).not.toContain(forbidden);
    }
  }, 30_000);

  test("a ref with a digit in its prefix validates and resolves like any other ref", async () => {
    // The command's grammar and the composition's ref resolution read one
    // declared pattern, so `ABC2-12` is no longer validated and then refused as
    // unresolvable: the tracker read addresses issue 12.
    const harness = createMergeProductionHarness({
      label: "gh293-prod-digit-prefix",
    });
    try {
      const run = await harness.run(["merge", "ABC2-12", "--dry-run", "--json"]);
      expect(run.exitCode, run.stderr).toBe(0);
      expect(envelopeOf(run).data?.result).toBe("verified");
      const calls = harness.transportCalls.join("\n");
      expect(calls).toContain("/issues/12");
      expect(run.stdout).not.toContain("merge.transaction-aborted");
      expect(run.stdout).not.toContain("fallback.internal");
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

describe("TC-ENGINE-051 a failing gate is a classified refusal at exit 1", () => {
  test("a declared merge-surface job gate refuses by its declared family identity", async () => {
    const guard = createNoNetworkGuard();
    const harness = createMergeProductionHarness({
      label: "gh293-prod-gate",
      configYaml: `merge:\n  gates:\n    schemaVersion: delivery.merge.gates.v1\n    entries:\n      - {id: lifecycle-finalization, recipe: lifecycle-finalization, surface: battery}\n      - {id: ci-green, recipe: ci-green, surface: battery}\n      - {id: push-parity, recipe: push-parity, surface: battery}\n      - {id: owner-gate, recipe: owner-gate, surface: battery, class: owner-review}\n      - {id: squash-preflight, recipe: squash-preflight, surface: battery}\n      - {id: tracker-freshness, recipe: tracker-freshness, surface: merge}\n      - {id: ci-required, recipe: required-ci-job, surface: merge, job: "CI / test"}\n`,
    });
    try {
      harness.setReply((url) =>
        url.includes("/check-runs")
          ? {
              status: 200,
              body: {
                check_runs: [
                  { id: 1, name: "CI / test", status: "completed", conclusion: "failure" },
                ],
              },
            }
          : harness.defaultReply(url),
      );
      const run = await harness.run(["merge", MERGE_PROD_REF, "--dry-run", "--json"]);
      expect(run.exitCode).toBe(1);
      const code = String(envelopeOf(run).error?.code);
      expect(code).toBe("merge.gate.ci-required.failed");
      expect(code).not.toBe("fallback.internal");
      const verifications = readMergeGateVerifications(harness.store, MERGE_PROD_REF);
      expect(verifications.ok && verifications.records).toHaveLength(1);
      expect(readMergeTransactions(harness.store, MERGE_PROD_REF).ok).toBe(true);
      const transactions = readMergeTransactions(harness.store, MERGE_PROD_REF);
      expect(transactions.ok && transactions.records).toEqual([]);
      const text = await harness.run(["merge", MERGE_PROD_REF, "--dry-run"]);
      // Text mode renders the classified refusal on stderr.
      expect(text.stderr).toContain("merge.gate.ci-required.failed");
      expect(guard.calls).toEqual([]);
    } finally {
      guard.restore();
      harness.dispose();
    }
  }, 30_000);
});

describe("TC-ENGINE-052 a missing credential is config at exit 1", () => {
  test("every invocation cell refuses config.credential.missing and never contains the defect", async () => {
    const harness = createMergeProductionHarness({
      label: "gh293-prod-credential",
    });
    try {
      // The landing path refuses the state read before any provider read, so a
      // fresh verification is recorded first and the credential port is then
      // switched to the declared refusal.
      const dry = await harness.run(["merge", MERGE_PROD_REF, "--dry-run", "--json"]);
      expect(dry.exitCode, dry.stderr).toBe(0);
      harness.setCredential("missing");
      const callsBefore = harness.transportCalls.length;
      const verificationsBefore = readMergeGateVerifications(harness.store, MERGE_PROD_REF);
      if (!verificationsBefore.ok) throw new Error("verification read failed");
      const recordsBefore = verificationsBefore.records.length;
      const row = ERROR_TABLE.find((entry) => entry.code === "config.credential.missing");
      expect(row?.projectionClass).toBe("user-validation");
      expect(exitOf("config.credential.missing")).toBe(1);
      for (const argv of [
        ["merge", MERGE_PROD_REF, "--dry-run", "--json"],
        ["merge", MERGE_PROD_REF, "--dry-run"],
        ["merge", MERGE_PROD_REF, "--json"],
        ["merge", MERGE_PROD_REF],
      ] as const) {
        const run = await harness.run(argv);
        expect(run.exitCode, argv.join(" ")).toBe(1);
        expect(run.exitCode).not.toBe(2);
        const serialized = `${run.stdout}\n${run.stderr}`;
        expect(serialized).not.toContain("fallback.internal");
        if (run.envelope !== undefined) {
          const error = envelopeOf(run).error ?? {};
          // The classified envelope carries the row's declared facts; the row is
          // the oracle for the domain kind (`kind` is not a payload member).
          expect(error.code).toBe("config.credential.missing");
          expect(error.category).toBe(row?.category);
          expect(error.retryable).toBe(row?.retryable);
          expect(error.consequence).toBe(row?.consequence);
          expect(row?.domainKind).toBe("config");
        } else {
          expect(run.stderr).toContain("config.credential.missing");
        }
      }
      // No request left the process on any refused cell.
      expect(harness.transportCalls.slice(callsBefore)).toEqual([]);
      const verifications = readMergeGateVerifications(harness.store, MERGE_PROD_REF);
      expect(verifications.ok && verifications.records.length).toBe(recordsBefore);
      expect(readMergeTransactions(harness.store, MERGE_PROD_REF).ok).toBe(true);
      expect(readMergeWaivers(harness.store, MERGE_PROD_REF).ok).toBe(true);
      expect(
        (MERGE_COMPOSITION_EMITTABLE_CODES as readonly string[]).includes(
          "config.credential.missing",
        ),
      ).toBe(true);
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

describe("GH-366 the diagnostics contract cells (phase 2)", () => {
  test("TC-MRG-020/021 an absent token names the reference, the environment variable, and the attempted operation, and is never the generic abort", async () => {
    const guard = createNoNetworkGuard();
    const harness = createMergeProductionHarness({
      label: "gh366-prod-credential-naming",
    });
    try {
      const dry = await harness.run(["merge", MERGE_PROD_REF, "--dry-run", "--json"]);
      expect(dry.exitCode).toBe(0);
      harness.setCredential("missing");
      const run = await harness.run(["merge", MERGE_PROD_REF, "--json"]);
      expect(run.exitCode).toBe(exitOf("config.credential.missing"));
      const error = envelopeOf(run).error ?? {};
      expect(error.code).toBe("config.credential.missing");
      const summary = String(error.summary ?? "");
      // The declared reference name and the environment variable are named as
      // dedicated evidence, and the operation that required them is the
      // dedicated `operation=` field — never the generic abort row.
      expect(summary).toContain("credential-reference=github-read");
      expect(summary).toContain("credential-source=GITHUB_TOKEN");
      expect(summary).toMatch(/operation=github-[a-z-]+/);
      expect(error.code).not.toBe("merge.transaction-aborted");
      expect(summary).not.toContain("merge.transaction-aborted");
      expect(summary).toContain("command=merge");
      expect(summary).toContain(`ref=${MERGE_PROD_REF}`);
    } finally {
      harness.dispose();
      guard.restore();
    }
  }, 30_000);

  test("TC-MRG-022 an unresolvable work item names its own identity, the invocation ref, and the read operation", async () => {
    const guard = createNoNetworkGuard();
    const harness = createMergeProductionHarness({
      label: "gh366-prod-work-item-unresolved",
    });
    try {
      const dry = await harness.run(["merge", MERGE_PROD_REF, "--dry-run", "--json"]);
      expect(dry.exitCode).toBe(0);
      harness.setReply((url) => {
        if (url.includes("/issues/")) return { status: 404, body: {} };
        return harness.defaultReply(url);
      });
      const run = await harness.run(["merge", MERGE_PROD_REF, "--json"]);
      expect(run.exitCode).toBe(exitOf("merge.work-item-unresolved"));
      const error = envelopeOf(run).error ?? {};
      expect(error.code).toBe("merge.work-item-unresolved");
      const summary = String(error.summary ?? "");
      expect(summary).toContain("command=merge");
      expect(summary).toContain(`ref=${MERGE_PROD_REF}`);
      expect(summary).toContain("operation=github-work-item");
      expect(summary).not.toContain("merge.transaction-aborted");
      expect(summary).not.toContain("fallback.internal");
    } finally {
      harness.dispose();
      guard.restore();
    }
  }, 30_000);

  test("TC-MRG-051 the unverified-state remediation names the exact prior command and target", async () => {
    const guard = createNoNetworkGuard();
    const harness = createMergeProductionHarness({
      label: "gh366-prod-state-unverified",
    });
    try {
      // No verification record exists: the freshness precondition is unmet.
      const run = await harness.run(["merge", MERGE_PROD_REF, "--json"]);
      expect(run.exitCode).toBe(exitOf("merge.state-unverified"));
      expect(run.exitCode).toBe(2);
      const error = envelopeOf(run).error ?? {};
      expect(error.code).toBe("merge.state-unverified");
      const summary = String(error.summary ?? "");
      // The remediation names the producing command and the target form, and
      // the read that observed the absence names the delivery registry.
      expect(summary).toContain("verify gates <ref>");
      expect(summary).toContain("for the same work item, then re-run");
      expect(summary).not.toContain("Produce a gate verification with `verify gates` and retry");
      expect(summary).toContain("operation=delivery-registry");
      expect(summary).toContain("command=merge");
      expect(summary).toContain(`ref=${MERGE_PROD_REF}`);
      // The documented row carries the same remediation (the sync check binds
      // it; this pins the LF-2 sentence on the page).
      expect(readFileSync("doc/spec/features/feature-result-contract.md", "utf8")).toContain(
        "Produce the verification with `verify gates <ref>` for the same work item, then re-run",
      );
    } finally {
      harness.dispose();
      guard.restore();
    }
  }, 30_000);
});

describe("GH-366 the change-branch resolution and convergence (phase 3)", () => {
  /** A merged closed-page entry for the fixture branch. */
  const mergedEntry = (input: {
    readonly number: number;
    readonly branch: string;
    readonly sha: string;
  }) => ({
    number: input.number,
    state: "closed",
    merged_at: "2026-11-18T09:00:00Z",
    merged: true,
    head: { ref: input.branch, sha: input.sha },
    base: { ref: "main-tools" },
  });

  test("TC-MRG-049/043 a converged re-run replays from provider truth with zero record reads and lands nothing", async () => {
    const guard = createNoNetworkGuard();
    const harness = createMergeProductionHarness({ label: "gh366-prod-converged-replay" });
    try {
      // The open page offers nothing to resolve; the closed scan exposes exactly
      // one matched identity for the ref.
      harness.setReply((url) => {
        if (url.includes("state=open")) return { status: 200, body: [] };
        if (url.includes("state=closed")) {
          return {
            status: 200,
            body: [
              mergedEntry({
                number: 301,
                branch: MERGE_PROD_BRANCH,
                sha: harness.headSha,
              }),
            ],
          };
        }
        return harness.defaultReply(url);
      });
      const run = await harness.run(["merge", MERGE_PROD_REF, "--json"]);
      expect(run.exitCode, run.stderr).toBe(0);
      const data = envelopeOf(run).data;
      expect(data?.replayed).toBe(true);
      expect(String(data?.squashSha)).toBe(harness.headSha);
      // Zero record reads and zero record-read git invocations: the head object
      // is absent from the checkout for the replay (the convergence attempt
      // decides before any record read), so a run that read would refuse.
      const calls = harness.transportCalls;
      // Per-path multiset: the open list once, the closed scan once, and the
      // read's own delivered review-thread query once — three in all (TC-MRG-053).
      expect(calls.filter((url) => url.includes("state=open"))).toHaveLength(1);
      expect(calls.filter((url) => url.includes("state=closed"))).toHaveLength(1);
      expect(calls.filter((url) => url.includes("/graphql"))).toHaveLength(1);
      expect(calls).not.toContain("/issues/293");
      // The record-less replay's own record-keeping: one replayed transaction
      // with an empty post-landing list, zero landings.
      const transactions = readMergeTransactions(harness.store, MERGE_PROD_REF);
      expect(transactions.ok && transactions.records).toHaveLength(1);
      const record = transactions.ok ? (transactions.records.at(-1) ?? {}) : {};
      expect(record.replayed).toBe(true);
      expect(record.postLanding).toEqual([]);
      // Zero landings: the three reads are the whole exchange — the only POST
      // is the merged read's own delivered review-thread query, and no landing
      // request is issued.
      expect(harness.transportRequests).toHaveLength(3);
      expect(
        harness.transportRequests.filter((request) => request.url.endsWith("/merge")),
      ).toHaveLength(0);
      const serialized = `${run.stdout}\n${run.stderr}`;
      expect(serialized).not.toContain("merge.branch-unresolved");
      expect(serialized).not.toContain("declared-at-head");
      expect(serialized).not.toContain("protection-rule");
    } finally {
      harness.dispose();
      guard.restore();
    }
  }, 30_000);

  test("TC-MRG-049 cell (i) more than one matched identity aborts naming EACH and presenting none as the request", async () => {
    const guard = createNoNetworkGuard();
    const harness = createMergeProductionHarness({ label: "gh366-prod-duplicate-merged" });
    try {
      harness.setReply((url) => {
        if (url.includes("state=open")) return { status: 200, body: [] };
        if (url.includes("state=closed")) {
          return {
            status: 200,
            body: [
              mergedEntry({ number: 301, branch: MERGE_PROD_BRANCH, sha: harness.headSha }),
              mergedEntry({ number: 300, branch: "fix/GH-293/earlier", sha: "b".repeat(40) }),
            ],
          };
        }
        return harness.defaultReply(url);
      });
      const run = await harness.run(["merge", MERGE_PROD_REF, "--json"]);
      expect(run.exitCode).toBe(exitOf("merge.transaction-aborted"));
      const error = envelopeOf(run).error ?? {};
      expect(error.code).toBe("merge.transaction-aborted");
      const summary = String(error.summary ?? "");
      expect(summary).toContain("matched-identities=#301,#300");
      expect(summary).toContain("operation=github-delivery-request-list");
      expect(envelopeOf(run).data?.replayed).toBeUndefined();
      // The act-requiring duplicate cause refuses again on a plain re-run.
      const again = await harness.run(["merge", MERGE_PROD_REF, "--json"]);
      expect(again.exitCode).toBe(exitOf("merge.transaction-aborted"));
      expect(envelopeOf(again).error?.code).toBe("merge.transaction-aborted");
    } finally {
      harness.dispose();
      guard.restore();
    }
  }, 30_000);

  test("TC-MRG-005/049 cell (ii) the empty matched-identity set refuses no-open-request as a decidable zero", async () => {
    const guard = createNoNetworkGuard();
    const harness = createMergeProductionHarness({ label: "gh366-prod-empty-set" });
    try {
      harness.setReply((url) => {
        if (url.includes("state=open")) return { status: 200, body: [] };
        if (url.includes("state=closed")) return { status: 200, body: [] };
        return harness.defaultReply(url);
      });
      const run = await harness.run(["merge", MERGE_PROD_REF, "--json"]);
      expect(run.exitCode).toBe(exitOf("merge.request-unresolved"));
      const error = envelopeOf(run).error ?? {};
      expect(error.code).toBe("merge.request-unresolved");
      const summary = String(error.summary ?? "");
      expect(summary).toContain("request-reason=no-open-request");
      // The observed empty set is named: the zero is decided, not assumed.
      expect(summary).toContain("matched-identities=none");
      expect(summary).toContain("open=0");
      // Per-path: the open list once and the closed scan once; the thread
      // query is not issued without a selected match.
      expect(harness.transportCalls.filter((url) => url.includes("state=open"))).toHaveLength(1);
      expect(harness.transportCalls.filter((url) => url.includes("state=closed"))).toHaveLength(1);
      expect(harness.transportCalls.filter((url) => url.includes("/graphql"))).toHaveLength(0);
    } finally {
      harness.dispose();
      guard.restore();
    }
  }, 30_000);

  test("TC-MRG-052 every fault input class of the merged read refuses the ONE declared provider identity", async () => {
    const guard = createNoNetworkGuard();
    for (const [label, status, body] of [
      ["transport", 502, {}],
      ["payload", 200, "not-an-array"],
      ["auth-rejection", 401, {}],
    ] as const) {
      const harness = createMergeProductionHarness({ label: `gh366-prod-fault-${label}` });
      try {
        harness.setReply((url) => {
          if (url.includes("state=open")) return { status: 200, body: [] };
          if (url.includes("state=closed")) return { status, body };
          return harness.defaultReply(url);
        });
        const run = await harness.run(["merge", MERGE_PROD_REF, "--json"]);
        // The single delivered outcome for every fault class at this seam:
        // `provider.outage` naming the list operation — never
        // `no-open-request`, never the abort row, never folded into zero.
        expect(run.exitCode, label).toBe(exitOf("provider.outage"));
        const error = envelopeOf(run).error ?? {};
        expect(error.code, label).toBe("provider.outage");
        const summary = String(error.summary ?? "");
        expect(summary, label).toContain("operation=github-delivery-request-list");
        expect(summary, label).not.toContain("no-open-request");
        expect(summary, label).not.toContain("merge.request-unresolved");
        expect(summary, label).not.toContain("merge.transaction-aborted");
        // Per-path: the fault spends TWO — the open list and the faulted read.
        expect(harness.transportCalls.filter((url) => url.includes("state=open"))).toHaveLength(1);
        expect(harness.transportCalls.filter((url) => url.includes("state=closed"))).toHaveLength(
          1,
        );
      } finally {
        harness.dispose();
      }
    }
    guard.restore();
  }, 30_000);

  test("TC-MRG-006 a saturated bounded page refuses ambiguous-open-request before the candidate count, even with zero matches", async () => {
    const guard = createNoNetworkGuard();
    const harness = createMergeProductionHarness({ label: "gh366-prod-saturated" });
    try {
      const page = Array.from({ length: 120 }, (_, index) => ({
        number: 10_000 + index,
        state: "open",
        head: { ref: `feat/other/${String(index)}`, sha: "c".repeat(40) },
        base: { ref: "main-tools" },
      }));
      harness.setReply((url) => {
        if (url.includes("state=open")) return { status: 200, body: page };
        return harness.defaultReply(url);
      });
      const run = await harness.run(["merge", MERGE_PROD_REF, "--json"]);
      expect(run.exitCode).toBe(exitOf("merge.request-unresolved"));
      const error = envelopeOf(run).error ?? {};
      expect(error.code).toBe("merge.request-unresolved");
      const summary = String(error.summary ?? "");
      expect(summary).toContain("request-reason=ambiguous-open-request");
      expect(summary).toContain("open=120");
      // Zero convention-matching entries, and no convergence read was taken:
      // the saturation refusal spends exactly one provider request.
      expect(harness.transportCalls.filter((url) => url.includes("state=open"))).toHaveLength(1);
      expect(harness.transportCalls.filter((url) => url.includes("state=closed"))).toHaveLength(0);
    } finally {
      harness.dispose();
      guard.restore();
    }
  }, 30_000);

  test("TC-MRG-006/007/042 the open-page refusal cells: over-cap, non-full-SHA head, and the duplicate-open abort", async () => {
    const guard = createNoNetworkGuard();
    const entry = (input: {
      readonly branch: string;
      readonly sha?: string;
      readonly number: number;
    }) => ({
      number: input.number,
      state: "open",
      head: { ref: input.branch, ...(input.sha === undefined ? {} : { sha: input.sha }) },
      base: { ref: "main-tools" },
    });

    // Over-cap: more than three convention-matching candidates.
    {
      const harness = createMergeProductionHarness({ label: "gh366-prod-over-cap" });
      try {
        harness.setReply((url) => {
          if (url.includes("state=open")) {
            return {
              status: 200,
              body: [1, 2, 3, 4].map((index) =>
                entry({
                  branch: `fix/GH-293/candidate-${String(index)}`,
                  sha: "d".repeat(40),
                  number: 400 + index,
                }),
              ),
            };
          }
          return harness.defaultReply(url);
        });
        const run = await harness.run(["merge", MERGE_PROD_REF, "--json"]);
        expect(run.exitCode).toBe(exitOf("merge.request-unresolved"));
        expect(String(envelopeOf(run).error?.summary)).toContain(
          "request-reason=ambiguous-open-request",
        );
        expect(String(envelopeOf(run).error?.summary)).toContain("candidates=4");
      } finally {
        harness.dispose();
      }
    }

    // A candidate whose asserted head is not a full hex SHA refuses and is never read.
    {
      const harness = createMergeProductionHarness({ label: "gh366-prod-short-sha" });
      try {
        harness.setReply((url) => {
          if (url.includes("state=open")) {
            return {
              status: 200,
              body: [entry({ branch: MERGE_PROD_BRANCH, sha: "abc123", number: 301 })],
            };
          }
          return harness.defaultReply(url);
        });
        const run = await harness.run(["merge", MERGE_PROD_REF, "--json"]);
        expect(run.exitCode).toBe(exitOf("merge.request-unresolved"));
        const summary = String(envelopeOf(run).error?.summary);
        expect(summary).toContain("request-reason=head-unresolved");
        expect(summary).toContain(MERGE_PROD_BRANCH);
        // The unusable candidate is never read: the work-item read never ran.
        expect(harness.transportCalls.filter((url) => url.includes("/issues/"))).toHaveLength(0);
      } finally {
        harness.dispose();
      }
    }

    // The duplicate-open abort: more than one open entry whose source ref equals
    // the resolved branch refuses the abort row naming each identity.
    {
      const harness = createMergeProductionHarness({ label: "gh366-prod-duplicate-open" });
      try {
        harness.setReply((url) => {
          if (url.includes("state=open")) {
            return {
              status: 200,
              body: [
                entry({ branch: MERGE_PROD_BRANCH, sha: harness.headSha, number: 301 }),
                entry({ branch: MERGE_PROD_BRANCH, sha: harness.duplicateHeadSha, number: 300 }),
              ],
            };
          }
          return harness.defaultReply(url);
        });
        const run = await harness.run(["merge", MERGE_PROD_REF, "--json"]);
        expect(run.exitCode).toBe(exitOf("merge.transaction-aborted"));
        const summary = String(envelopeOf(run).error?.summary);
        expect(summary).toContain("matched-identities=#301,#300");
        // The duplicate-open abort spends exactly one provider request.
        expect(harness.transportCalls.filter((url) => url.includes("state=open"))).toHaveLength(1);
        expect(harness.transportCalls.filter((url) => url.includes("state=closed"))).toHaveLength(
          0,
        );
      } finally {
        harness.dispose();
      }
    }
    guard.restore();
  }, 30_000);

  test("TC-MRG-055 a mixed duplicate pair — one accepted, one refused member — aborts naming both identities", async () => {
    const guard = createNoNetworkGuard();
    const entry = (input: {
      readonly branch: string;
      readonly sha?: string;
      readonly number: number;
    }) => ({
      number: input.number,
      state: "open",
      head: { ref: input.branch, ...(input.sha === undefined ? {} : { sha: input.sha }) },
      base: { ref: "main-tools" },
    });

    // The mixed duplicate pair: both source refs equal the resolved branch, one
    // member accepted (declared branch, full-SHA head) and one refused (a head
    // that is not a full hex SHA, the TC-MRG-007 input shape). The duplicate
    // rule ranges over the candidate set (spec §5.1 F-1 step 5), so the pair
    // aborts naming BOTH identities instead of silently resolving through its
    // accepted member — and the refused member's head-unresolved reason never
    // masks the abort.
    {
      const harness = createMergeProductionHarness({ label: "gh366-prod-duplicate-mixed" });
      try {
        harness.setReply((url) => {
          if (url.includes("state=open")) {
            return {
              status: 200,
              body: [
                entry({ branch: MERGE_PROD_BRANCH, sha: harness.headSha, number: 301 }),
                entry({ branch: MERGE_PROD_BRANCH, sha: "abc123", number: 300 }),
              ],
            };
          }
          return harness.defaultReply(url);
        });
        const run = await harness.run(["merge", MERGE_PROD_REF, "--json"]);
        expect(run.exitCode).toBe(exitOf("merge.transaction-aborted"));
        const error = envelopeOf(run).error ?? {};
        expect(error.code).toBe("merge.transaction-aborted");
        const summary = String(error.summary ?? "");
        expect(summary).toContain("matched-identities=#301,#300");
        expect(summary).toContain("operation=github-delivery-request-list");
        expect(summary).toContain("request-reason=duplicate-open-request");
        // The refused member's own reason does not surface: the duplicate abort
        // governs the mixed pair rather than the head guard firing first.
        expect(summary).not.toContain("head-unresolved");
        expect(summary).not.toContain("merge.request-unresolved");
        // Never resolved through the accepted member.
        const serialized = `${run.stdout}\n${run.stderr}`;
        expect(serialized).not.toContain("declared-at-head");
        expect(envelopeOf(run).data?.replayed).toBeUndefined();
        // The page-decided duplicate decision precedes every record read and
        // spends exactly one provider request: the bounded open-request list.
        expect(harness.transportCalls.filter((url) => url.includes("state=open"))).toHaveLength(1);
        expect(harness.transportCalls.filter((url) => url.includes("state=closed"))).toHaveLength(
          0,
        );
        expect(harness.transportRequests).toHaveLength(1);
        // Nothing landed: zero appended transactions.
        const transactions = readMergeTransactions(harness.store, MERGE_PROD_REF);
        expect(transactions.ok && transactions.records).toHaveLength(0);
        // The act-requiring duplicate cause refuses again on a plain re-run.
        const again = await harness.run(["merge", MERGE_PROD_REF, "--json"]);
        expect(again.exitCode).toBe(exitOf("merge.transaction-aborted"));
        expect(envelopeOf(again).error?.code).toBe("merge.transaction-aborted");
        expect(String(envelopeOf(again).error?.summary ?? "")).toContain(
          "matched-identities=#301,#300",
        );
      } finally {
        harness.dispose();
      }
    }

    // Paired control (plan v17): a distinct-ref disagreement still resolves
    // through its accepted member — the duplicate rule is keyed on the resolved
    // branch's source ref, not on any refusal elsewhere in the candidate set.
    {
      const harness = createMergeProductionHarness({ label: "gh366-prod-distinct-disagrees" });
      try {
        harness.setReply((url) => {
          if (url.includes("state=open")) {
            return {
              status: 200,
              body: [
                entry({ branch: MERGE_PROD_BRANCH, sha: harness.headSha, number: 301 }),
                entry({
                  branch: "fix/GH-293/duplicate",
                  sha: harness.duplicateHeadSha,
                  number: 300,
                }),
              ],
            };
          }
          return harness.defaultReply(url);
        });
        const dry = await harness.run(["merge", MERGE_PROD_REF, "--dry-run", "--json"]);
        expect(dry.exitCode, dry.stderr).toBe(0);
        expect(envelopeOf(dry).data?.resolution).toMatchObject({
          source: "declared-at-head",
          branch: MERGE_PROD_BRANCH,
          requestIdentity: "#301",
          candidateCount: 2,
        });
        // Per-path on a resolved dry run: exactly one provider request.
        expect(harness.transportCalls.filter((url) => url.includes("state=open"))).toHaveLength(1);
        expect(harness.transportCalls.filter((url) => url.includes("state=closed"))).toHaveLength(
          0,
        );
      } finally {
        harness.dispose();
      }
    }
    guard.restore();
  }, 30_000);

  test("TC-MRG-001/003 a base-checkout invocation resolves the request head and the declaration is read at that head", async () => {
    const guard = createNoNetworkGuard();
    const harness = createMergeProductionHarness({ label: "gh366-prod-resolution-facts" });
    try {
      const dry = await harness.run(["merge", MERGE_PROD_REF, "--dry-run", "--json"]);
      expect(dry.exitCode, dry.stderr).toBe(0);
      const data = envelopeOf(dry).data;
      // The dry run describes the same resolved object the real merge would land.
      expect(data?.resolution).toMatchObject({
        source: "declared-at-head",
        branch: MERGE_PROD_BRANCH,
        requestIdentity: "#301",
        candidateCount: 1,
        headSha: harness.headSha,
      });
      expect(data?.headSha).toBe(harness.headSha);
      // Per-path on a resolved dry run: exactly one delivery-request provider
      // request (the open list); no merged read, no mergeability read.
      expect(harness.transportCalls.filter((url) => url.includes("state=open"))).toHaveLength(1);
      expect(harness.transportCalls.filter((url) => url.includes("state=closed"))).toHaveLength(0);
      // The real merge agrees (the healthy landing lands once at the resolved head).
      const live = await harness.run(["merge", MERGE_PROD_REF, "--json"]);
      expect(live.exitCode, live.stderr).toBe(0);
      expect(envelopeOf(live).data?.landing).toMatchObject({ requestState: "merged" });
      expect(envelopeOf(live).data?.resolution).toMatchObject({ branch: MERGE_PROD_BRANCH });
    } finally {
      harness.dispose();
      guard.restore();
    }
  }, 30_000);

  test("TC-MRG-004 the declaration cap boundary: 256 characters are accepted and 257 are refused", async () => {
    const guard = createNoNetworkGuard();
    // Exactly 256 characters: the record's declaration equals its own source
    // ref and is accepted.
    {
      const harness = createMergeProductionHarness({ label: "gh366-prod-cap-256" });
      try {
        harness.setReply((url) => {
          if (url.includes("state=open")) {
            return {
              status: 200,
              body: [
                {
                  number: 302,
                  state: "open",
                  head: { ref: harness.cap256.ref, sha: harness.cap256.headSha },
                  base: { ref: "main-tools" },
                },
              ],
            };
          }
          return harness.defaultReply(url);
        });
        const run = await harness.run(["merge", MERGE_PROD_REF, "--dry-run", "--json"]);
        expect(run.exitCode, run.stderr).toBe(0);
        expect(envelopeOf(run).data?.resolution).toMatchObject({
          branch: harness.cap256.ref,
          candidateCount: 1,
        });
        expect(harness.cap256.ref).toHaveLength(256);
      } finally {
        harness.dispose();
      }
    }
    // 257 characters: the value is over the declared cap and is refused,
    // never truncated.
    {
      const harness = createMergeProductionHarness({ label: "gh366-prod-cap-257" });
      try {
        harness.setReply((url) => {
          if (url.includes("state=open")) {
            return {
              status: 200,
              body: [
                {
                  number: 303,
                  state: "open",
                  head: { ref: harness.cap257.ref, sha: harness.cap257.headSha },
                  base: { ref: "main-tools" },
                },
              ],
            };
          }
          return harness.defaultReply(url);
        });
        const run = await harness.run(["merge", MERGE_PROD_REF, "--json"]);
        expect(run.exitCode).toBe(exitOf("merge.branch-unresolved"));
        const summary = String(envelopeOf(run).error?.summary);
        expect(summary).toContain("branch-reason=declaration-unusable");
        expect(harness.cap257.ref).toHaveLength(257);
      } finally {
        harness.dispose();
      }
    }
    guard.restore();
  }, 30_000);

  test("TC-MRG-050 the pinned mergeability oracle: a no-mergeability list entry plus a clean single request LANDS once", async () => {
    const guard = createNoNetworkGuard();
    const harness = createMergeProductionHarness({ label: "gh366-prod-mergeability" });
    try {
      // The fixture's open list carries no mergeability fields (the list
      // endpoint cannot); the single request reports mergeable and clean. The
      // landing decision reads mergeability from the single request.
      const dry = await harness.run(["merge", MERGE_PROD_REF, "--dry-run", "--json"]);
      expect(dry.exitCode, dry.stderr).toBe(0);
      const live = await harness.run(["merge", MERGE_PROD_REF, "--json"]);
      expect(live.exitCode, live.stderr).toBe(0);
      expect(envelopeOf(live).data?.landing).toMatchObject({ requestState: "merged" });
      // The transport log: the single request read once before the landing
      // (the mergeability decision) and once after it (the GH-546 landing-facts
      // read for the archive tag); the open-list URL NOT re-requested.
      const singles = harness.transportCalls.filter(
        (url) => url.includes("/pulls/") && !url.endsWith("/merge"),
      );
      expect(singles).toHaveLength(2);
      const openLists = harness.transportCalls.filter((url) => url.includes("state=open"));
      expect(openLists).toHaveLength(2); // dry run + live run, one each
      expect(harness.transportCalls.some((url) => url.endsWith("/merge"))).toBe(true);
      // The refusal never fires for the list entry's missing fields.
      const serialized = `${live.stdout}\n${live.stderr}`;
      expect(serialized).not.toContain("merge.mergeability-unknown");
    } finally {
      harness.dispose();
      guard.restore();
    }
  }, 30_000);

  test("TC-MRG-050 the fault cell: a fault of the single-request read names the detail operation from ERROR_TABLE", async () => {
    const guard = createNoNetworkGuard();
    const harness = createMergeProductionHarness({ label: "gh366-prod-mergeability-fault" });
    try {
      // A fresh verification is recorded first (the freshness precondition),
      // then the single-request read faults; the open list stays healthy.
      const dry = await harness.run(["merge", MERGE_PROD_REF, "--dry-run", "--json"]);
      expect(dry.exitCode).toBe(0);
      harness.setReply((url) => {
        if (url.includes("/pulls/") && !url.endsWith("/merge")) {
          return { status: 503, body: {} };
        }
        return harness.defaultReply(url);
      });
      const run = await harness.run(["merge", MERGE_PROD_REF, "--json"]);
      const row = ERROR_TABLE.find((entry) => entry.code === "provider.outage");
      expect(row).toBeDefined();
      expect(run.exitCode).toBe(exitOf("provider.outage"));
      expect(envelopeOf(run).error?.code).toBe("provider.outage");
      const summary = String(envelopeOf(run).error?.summary ?? "");
      expect(summary).toContain("operation=github-delivery-request-detail");
      expect(summary).not.toContain("no-open-request");
      expect(summary).not.toContain("merge.transaction-aborted");
    } finally {
      harness.dispose();
      guard.restore();
    }
  }, 30_000);
});

describe("TC-ENGINE-053 read and state faults stay classified on every path", () => {
  test("provider, state, and request faults are classified by their declared rows", async () => {
    const guard = createNoNetworkGuard();
    try {
      for (const reply of [
        () => ({ status: 500, body: {} }) as MergeProviderReply,
        () => ({ status: 401, body: {} }) as MergeProviderReply,
      ]) {
        const harness = createMergeProductionHarness({ label: "gh293-prod-fault", reply });
        try {
          const run = await harness.run(["merge", MERGE_PROD_REF, "--dry-run", "--json"]);
          const code = String(envelopeOf(run).error?.code);
          expect(["provider.outage", "provider.auth.rejected"]).toContain(code);
          expect(run.exitCode).toBe(exitOf(code));
          expect(String(envelopeOf(run).error?.summary)).not.toContain("fallback.internal");
          expect((MERGE_COMPOSITION_EMITTABLE_CODES as readonly string[]).includes(code)).toBe(
            true,
          );
        } finally {
          harness.dispose();
        }
      }

      const failingAppend = (base: StateStorePort): StateStorePort => ({
        ...base,
        append: () => ({
          ok: false as const,
          error: {
            kind: "state" as const,
            code: "state.write.failed" as const,
            consequence: "not_landed" as const,
            location: { path: "synthetic-store" },
          },
        }),
      });
      const stateHarness = createMergeProductionHarness({
        label: "gh293-prod-state",
        stateStoreWrap: failingAppend,
      });
      try {
        const run = await stateHarness.run(["merge", MERGE_PROD_REF, "--dry-run", "--json"]);
        expect(run.exitCode).toBe(exitOf("merge.state-unverified"));
        expect(envelopeOf(run).error?.code).toBe("merge.state-unverified");
        expect(String(envelopeOf(run).error?.summary)).not.toContain("fallback.internal");
        expect(
          (MERGE_COMPOSITION_EMITTABLE_CODES as readonly string[]).includes(
            "merge.state-unverified",
          ),
        ).toBe(true);
      } finally {
        stateHarness.dispose();
      }

      const staleHarness = createMergeProductionHarness({
        label: "gh293-prod-stale",
      });
      try {
        const dry = await staleHarness.run(["merge", MERGE_PROD_REF, "--dry-run", "--json"]);
        expect(dry.exitCode).toBe(0);
        seedVerification(staleHarness);
        const stale = await staleHarness.run(["merge", MERGE_PROD_REF, "--json"]);
        expect(stale.exitCode).toBe(exitOf("merge.gates-stale"));
        expect(envelopeOf(stale).error?.code).toBe("merge.gates-stale");
        expect(readMergeTransactions(staleHarness.store, MERGE_PROD_REF).ok).toBe(true);
        const transactions = readMergeTransactions(staleHarness.store, MERGE_PROD_REF);
        expect(transactions.ok && transactions.records).toEqual([]);
      } finally {
        staleHarness.dispose();
      }

      const unresolvedHarness = createMergeProductionHarness({
        label: "gh293-prod-unresolved",
      });
      try {
        const dry = await unresolvedHarness.run(["merge", MERGE_PROD_REF, "--dry-run", "--json"]);
        expect(dry.exitCode).toBe(0);
        unresolvedHarness.setReply((url) => {
          if (url.includes("/pulls?")) return { status: 200, body: [] };
          if (url.includes("/pulls/")) return { status: 404, body: {} };
          return harness.defaultReply(url);
        });
        const unresolved = await unresolvedHarness.run(["merge", MERGE_PROD_REF, "--json"]);
        // The pre-resolution placeholder routing (phase 2): the two
        // request-resolution returns refuse the request row's own identity.
        expect(unresolved.exitCode).toBe(exitOf("merge.request-unresolved"));
        expect(envelopeOf(unresolved).error?.code).toBe("merge.request-unresolved");
        expect(String(envelopeOf(unresolved).error?.summary)).not.toContain("fallback.internal");
        expect(
          (MERGE_COMPOSITION_EMITTABLE_CODES as readonly string[]).includes(
            "merge.transaction-aborted",
          ),
        ).toBe(true);
        // Nothing landed: no squash commit exists on the base branch.
        expect(existsSync(join(unresolvedHarness.checkout, "feature.txt"))).toBe(false);
      } finally {
        unresolvedHarness.dispose();
      }
      expect(guard.calls).toEqual([]);
    } finally {
      guard.restore();
    }
  }, 30_000);
});

describe("TC-ENGINE-054 the configuration-read branch is classified, never contained", () => {
  test("an unreadable, malformed, or invalid configuration document is its declared refusal", async () => {
    const guard = createNoNetworkGuard();
    try {
      // Three cells, three declared rows: the acquisition's own malformed/read
      // refusal, the declared gate-set refusal, and the declared freshness
      // refusal. Each one is the composition's configuration document, never a
      // provider read and never the contained `fallback.internal`. The gate-set
      // and freshness values pass the typed catalog (a string version and a
      // finite number), so only their own declared refusals can produce the
      // code — a valid freshness refuses nothing (TC-ENGINE-050).
      const cells: readonly {
        readonly label: string;
        readonly configYaml: string;
        readonly code: string;
      }[] = [
        {
          label: "malformed",
          configYaml: "merge: [unterminated\n",
          code: "config.file.malformed",
        },
        {
          label: "invalid-gates",
          configYaml:
            "merge:\n  gates:\n    schemaVersion: delivery.merge.gates.v0\n    entries: []\n",
          code: "config.value.invalid",
        },
        {
          label: "invalid-freshness",
          configYaml: "merge:\n  gate-freshness: -5\n",
          code: "config.value.invalid",
        },
      ];
      for (const cell of cells) {
        const harness = createMergeProductionHarness({
          label: `gh293-prod-config-${cell.label}`,
          configYaml: cell.configYaml,
        });
        try {
          const run = await harness.run(["merge", MERGE_PROD_REF, "--dry-run", "--json"]);
          expect(run.exitCode, cell.label).toBe(exitOf(cell.code));
          expect(exitOf(cell.code), cell.label).toBe(1);
          const error = envelopeOf(run).error ?? {};
          expect(error.code, cell.label).toBe(cell.code);
          expect(String(error.summary), cell.label).not.toContain("fallback.internal");
          // The refusal precedes every provider read and every append.
          expect(harness.transportCalls, cell.label).toEqual([]);
          const verifications = readMergeGateVerifications(harness.store, MERGE_PROD_REF);
          expect(verifications.ok && verifications.records, cell.label).toEqual([]);
          const transactions = readMergeTransactions(harness.store, MERGE_PROD_REF);
          expect(transactions.ok && transactions.records, cell.label).toEqual([]);
          // The forwarded identity is a declared member, not an incidental code.
          expect(
            (MERGE_COMPOSITION_EMITTABLE_CODES as readonly string[]).includes(cell.code),
            cell.label,
          ).toBe(true);
        } finally {
          harness.dispose();
        }
      }
      expect(guard.calls).toEqual([]);
    } finally {
      guard.restore();
    }
  }, 30_000);
});

describe("GH-388 the native merge sequence at the production composition", () => {
  const productionGolden = (): { readonly machine: { readonly stdout: string } } =>
    JSON.parse(
      readFileSync(
        join(process.cwd(), "tests/fixtures/verify-gates/golden/production-success.json"),
        "utf8",
      ),
    ) as { readonly machine: { readonly stdout: string } };

  test("TC-MERGE-040 verify gates then plain merge lands with no --dry-run anywhere", async () => {
    const guard = createNoNetworkGuard();
    const harness = createVerifyGatesProductionHarness({ label: "gh388-native-sequence" });
    try {
      // Step 1: verify gates — exit 0 with the byte-identical report.
      const verify = await harness.run(["--json", "verify", "gates", VG_PROD_REF]);
      expect(verify.exitCode, verify.stderr).toBe(0);
      const golden = productionGolden();
      const identity = {
        headSha: harness.headSha,
        checkout: harness.checkout,
        hostRoot: harness.host.hostRoot,
      };
      expect(normalizeProductionBytes(verify.stdout, identity)).toBe(golden.machine.stdout);
      // Step 2: the verification count is exactly one.
      const records = readMergeGateVerifications(harness.store, VG_PROD_REF);
      expect(records.ok && records.records).toHaveLength(1);
      // Step 3: plain merge, no flags — the documented native sequence.
      const merge = await harness.run(["--json", "merge", VG_PROD_REF]);
      // Step 4: the landing proceeds with the provider squash SHA.
      expect(merge.exitCode, merge.stderr).toBe(0);
      const data = (merge.envelope?.data ?? {}) as Record<string, unknown>;
      expect(data.result).toBe("merged");
      expect(data.squashSha).toBe("c1d2e3f4a5b60718293a4b5c6d7e8f9012345678");
      // Step 5a: no invocation's argv contains --dry-run (recorded, asserted).
      expect(harness.invocations.length).toBe(2);
      for (const argv of harness.invocations) {
        expect(argv.join(" ")).not.toContain("--dry-run");
      }
      // Step 5b: the verification count is still exactly one — merge consumed
      // the record and appended no verification of its own.
      const after = readMergeGateVerifications(harness.store, VG_PROD_REF);
      expect(after.ok && after.records).toHaveLength(1);
      // Step 5c: the transaction record exists once; no waivers.
      const transactions = readMergeTransactions(harness.store, VG_PROD_REF);
      expect(transactions.ok && transactions.records).toHaveLength(1);
      const waivers = readMergeWaivers(harness.store, VG_PROD_REF);
      expect(waivers.ok && waivers.records).toEqual([]);
      // Step 5d: the landing call count is exactly one, at the expected head.
      const landingCalls = harness.transportRequests.filter((request) =>
        request.url.endsWith("/merge"),
      );
      expect(landingCalls.length).toBeLessThanOrEqual(1);
      expect(landingCalls).toHaveLength(1);
      expect(landingCalls[0]?.body ?? "").toContain(harness.headSha);
      // The landing read-back observes the merged request state.
      const landing = data.landing as Record<string, unknown> | undefined;
      expect(String(landing?.requestState ?? "")).toBe("merged");
      expect(guard.calls).toEqual([]);
    } finally {
      guard.restore();
      harness.dispose();
    }
  }, 30_000);

  test("TC-MERGE-041 the absence refusal composes nothing and the remediation sequence converges", async () => {
    const guard = createNoNetworkGuard();
    const harness = createVerifyGatesProductionHarness({ label: "gh388-absence-fail-closed" });
    try {
      // A fresh harness whose ledger holds no verification record.
      const before = readMergeGateVerifications(harness.store, VG_PROD_REF);
      expect(before.ok && before.records).toEqual([]);
      // Step 1: plain merge refuses state-unverified exactly as delivered.
      const refusal = await harness.run(["--json", "merge", VG_PROD_REF]);
      expect(refusal.exitCode).toBe(exitOf("merge.state-unverified"));
      expect(refusal.exitCode).toBe(2);
      const error = envelopeOf(refusal).error ?? {};
      expect(error.code).toBe("merge.state-unverified");
      const summary = String(error.summary ?? "");
      expect(summary).toContain("state=absent");
      expect(summary).toContain("operation=delivery-registry");
      // Step 2: option (B) is absent — the refusal path composes nothing:
      // zero verification appends, zero gate evaluations (no check-run page
      // on the refusal path), zero landing calls, zero transaction and waiver
      // records, and no landing decision read composed.
      const after = readMergeGateVerifications(harness.store, VG_PROD_REF);
      expect(after.ok && after.records).toEqual([]);
      expect(harness.transportCalls.filter((url) => url.includes("/check-runs"))).toEqual([]);
      expect(harness.transportCalls.filter((url) => url.endsWith("/merge"))).toEqual([]);
      const transactions = readMergeTransactions(harness.store, VG_PROD_REF);
      expect(transactions.ok && transactions.records).toEqual([]);
      const waivers = readMergeWaivers(harness.store, VG_PROD_REF);
      expect(waivers.ok && waivers.records).toEqual([]);
      expect(harness.transportCalls.filter((url) => url.includes("/pulls/"))).toEqual([]);
      // Step 3: the remediation, executed exactly — verify gates, then merge.
      const verify = await harness.run(["--json", "verify", "gates", VG_PROD_REF]);
      expect(verify.exitCode, verify.stderr).toBe(0);
      const merge = await harness.run(["--json", "merge", VG_PROD_REF]);
      expect(merge.exitCode, merge.stderr).toBe(0);
      const data = (merge.envelope?.data ?? {}) as Record<string, unknown>;
      expect(data.result).toBe("merged");
      expect(data.squashSha).toBe("c1d2e3f4a5b60718293a4b5c6d7e8f9012345678");
      // The sequence's verification count: exactly one (the remediation run).
      const converged = readMergeGateVerifications(harness.store, VG_PROD_REF);
      expect(converged.ok && converged.records).toHaveLength(1);
      const transactionsAfter = readMergeTransactions(harness.store, VG_PROD_REF);
      expect(transactionsAfter.ok && transactionsAfter.records).toHaveLength(1);
      expect(
        harness.transportRequests.filter((request) => request.url.endsWith("/merge")),
      ).toHaveLength(1);
      expect(guard.calls).toEqual([]);
    } finally {
      guard.restore();
      harness.dispose();
    }
  }, 30_000);
});

/**
 * TC-CLOSEOUT-001 / review F-3 (Decision 2) — the PROVIDER-LANDING contract:
 * production lands through the provider API; the retired local squashLand
 * seam is reverted to its delivered form and stays with zero composed
 * callers. The post-landing deletion DEFERS as satisfied-by-closeout when the
 * resolved branch is checked out in the lane's worktree (closeout's delivered
 * order removes the worktree, THEN deletes the branch). Hermetic: real
 * temporary repositories with real linked worktrees, no remotes.
 */
describe("GH-421 TC-18 production composition reads lane switch evidence with the injected clock", () => {
  test("verify gates cites bounded substituted-seats names and merge lands the composed block", async () => {
    const clockIso = "2026-12-30T10:00:00.000Z";
    const clockMs = Date.parse(clockIso);
    const parsedContract = parseContractValue({
      schemaVersion: "change.contract.v1",
      changeRef: VG_PROD_REF,
      revision: 1,
      generatedBy: "contract set@0.1.0",
      title: "Fixture delivery title",
      kind: "feature",
      changeType: "feat",
      deliveryRequest: {
        title: "feat(GH-388): fixture delivery title",
        description: "Fixture delivery description.",
      },
      squash: {
        commitTitle: "feat(GH-388): fixture delivery title",
        commitMessage: "Fixture squash message.",
      },
      goal: {
        statement: "Fixture delivery metadata.",
        docs: "none",
        scope: { in: ["the fixture"], interfaces: [] },
        nonGoals: [],
      },
      criteria: [{ id: "AC-01", type: "example", statement: "The fixture passes." }],
      facts: [],
      decisions: { taken: [], openQuestions: [] },
      proofs: { obligations: [], tests: [] },
      work: {
        phases: [
          {
            id: "PH-01",
            title: "Deliver fixture phase",
            goal: "Phase 1 delivers the fixture.",
            criteria: ["AC-01"],
            paths: ["doc/changes"],
            steps: [],
            verify: [],
            dependsOn: [],
            handover: { required: false, nextInputs: [] },
          },
        ],
      },
      flags: { active: [], removed: [], risks: [] },
    });
    if (!parsedContract.ok) throw new Error(JSON.stringify(parsedContract.failures));
    const contractYaml = emitContractDocument(parsedContract.document);
    const harness = createVerifyGatesProductionHarness({
      label: "gh421-substituted-seats",
      contractYaml,
      clockIso: () => clockIso,
      clockMs: () => clockMs,
    });
    try {
      const appended = appendDispatchLane(harness.store, "gh421-seed-lane", {
        schema: DISPATCH_LANE_PAYLOAD_SCHEMA,
        ref: VG_PROD_REF,
        repository: VG_PROD_REPOSITORY,
        attemptId: "attempt-gh421",
        sessionId: "ses-gh421",
        harnessKind: "opencode",
        owner: { processId: 1, startedAt: "2026-12-30T09:00:00.000Z" },
        iterationOrdinal: 1,
        restartsConsumed: 0,
        state: "active",
        recordedAt: "2026-12-30T10:00:00.000Z",
        seatSwitches: [
          {
            switchId: "switch-1",
            seat: "pm",
            fromProvider: "coding-plan",
            fromModel: "coding-plan/claude-opus",
            fromProfile: "delivery",
            toProvider: "deepseek",
            toModel: "deepseek/deepseek-reasoner",
            toProfile: "backup",
            cause: "peak-window",
            switchedAt: "2026-12-30T09:55:00.000Z",
            endedAt: "2026-12-30T09:57:05.900Z",
          },
          {
            switchId: "switch-2",
            seat: "coder",
            fromProvider: "minimax",
            toProvider: "deepseek",
            toModel: "deepseek-chat",
            toProfile: "backup",
            cause: "quota-exhausted",
            switchedAt: "2026-12-30T09:58:00.000Z",
          },
        ],
      });
      expect(appended.ok).toBe(true);
      const verify = await harness.run(["--json", "verify", "gates", VG_PROD_REF]);
      expect(verify.exitCode, verify.stderr).toBe(0);
      const verifyEnvelope = JSON.parse(verify.stdout) as {
        readonly data?: {
          readonly gates?: readonly {
            readonly id: string;
            readonly citation: {
              readonly names: readonly {
                readonly kind: string;
                readonly values: readonly string[];
                readonly omitted: number;
              }[];
            };
          }[];
        };
      };
      const squashGate = verifyEnvelope.data?.gates?.find((gate) => gate.id === "squash-preflight");
      const substituted = squashGate?.citation.names.find(
        (list) => list.kind === "substituted-seats",
      );
      expect(substituted?.values).toEqual([
        "pm:coding-plan/claude-opus->deepseek/deepseek-reasoner cause=peak-window 125s",
        "coder:minimax->deepseek/deepseek-chat cause=quota-exhausted 120s",
      ]);
      expect(substituted?.omitted).toBe(0);
      const merge = await harness.run(["--json", "merge", VG_PROD_REF]);
      expect(merge.exitCode, merge.stderr).toBe(0);
      const landing = harness.transportRequests.find(
        (request) => request.method === "PUT" && request.url.endsWith("/merge"),
      );
      expect(landing).toBeDefined();
      const body = JSON.parse(landing?.body ?? "{}") as { readonly commit_message?: string };
      expect(body.commit_message).toContain("Substituted seats:");
      expect(body.commit_message).toContain(
        "- pm: coding-plan/claude-opus -> deepseek/deepseek-reasoner cause=peak-window 125s",
      );
      expect(body.commit_message).toContain(
        "- coder: minimax -> deepseek/deepseek-chat cause=quota-exhausted 120s",
      );
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

describe("TC-CLOSEOUT-001 the provider-landing contract and the post-landing deferral", () => {
  test("the retired squashLand refuses a worktree-invoked landing (checkout-failed)", async () => {
    // Delivered behaviour restored: from a linked worktree whose base is
    // parked in the main checkout, `git checkout <base>` refuses
    // (already-used-by-worktree) — the retired seam is not production's
    // landing path.
    const base = mkdtempSync(join(tmpdir(), "gh404-retire-"));
    const main = join(base, "main");
    const worktree = join(base, "worktree");
    mkdirSync(main, { recursive: true });
    const git = (cwd: string, args: readonly string[]): string =>
      execFileSync("git", [...args], { cwd, encoding: "utf8" }).trim();
    git(main, ["init", "-q", "-b", "base"]);
    git(main, ["config", "user.email", "gh404@example.invalid"]);
    git(main, ["config", "user.name", "GH-404"]);
    git(main, ["commit", "-q", "--allow-empty", "-m", "base"]);
    const branch = "feat/GH-404/retired";
    git(main, ["worktree", "add", "-q", worktree, "-b", branch]);
    writeFileSync(join(worktree, "delivery.txt"), "delivery\n");
    git(worktree, ["add", "delivery.txt"]);
    git(worktree, ["commit", "-q", "-m", "delivery work"]);
    try {
      const seam = createGitMergeSeam({ cwd: worktree, timeoutMs: 30_000 });
      const landed = await seam.squashLand({
        branch,
        baseRef: "base",
        message: "landing",
      });
      expect(landed.ok).toBe(false);
      if (!landed.ok) expect(landed.code).toBe("checkout-failed");
      // The worktree-invoked deletion port defers: production composes
      // isBranchCheckedOutInLinkedWorktree over the same seam.
      const deferred = await seam.isBranchCheckedOutInLinkedWorktree({
        branch,
      });
      expect(deferred).toBe(true);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  }, 30_000);

  test("the delivered squashLand still lands a main-checkout invocation", async () => {
    const base = mkdtempSync(join(tmpdir(), "gh404-mainland-"));
    const main = join(base, "main");
    const worktree = join(base, "worktree");
    mkdirSync(main, { recursive: true });
    const git = (cwd: string, args: readonly string[]): string =>
      execFileSync("git", [...args], { cwd, encoding: "utf8" }).trim();
    git(main, ["init", "-q", "-b", "base"]);
    git(main, ["config", "user.email", "gh404@example.invalid"]);
    git(main, ["config", "user.name", "GH-404"]);
    git(main, ["commit", "-q", "--allow-empty", "-m", "base"]);
    const branch = "feat/GH-404/mainland";
    git(main, ["worktree", "add", "-q", worktree, "-b", branch]);
    writeFileSync(join(worktree, "delivery.txt"), "delivery\n");
    git(worktree, ["add", "delivery.txt"]);
    git(worktree, ["commit", "-q", "-m", "delivery work"]);
    try {
      const seam = createGitMergeSeam({ cwd: main, timeoutMs: 30_000 });
      const landed = await seam.squashLand({
        branch,
        baseRef: "base",
        message: "landing from main",
      });
      expect(landed.ok).toBe(true);
      if (!landed.ok) return;
      expect(landed.containedOnBase).toBe(true);
      expect(git(main, ["rev-parse", "base"])).toBe(landed.squashSha);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  }, 30_000);

  test("the post-landing deletion proceeds for a non-worktree branch", async () => {
    // The detection seam: a branch checked out in the MAIN checkout is not
    // "in a linked worktree" — the delivered deletion runs.
    const base = mkdtempSync(join(tmpdir(), "gh404-nodefer-"));
    const main = join(base, "main");
    mkdirSync(main, { recursive: true });
    const git = (cwd: string, args: readonly string[]): string =>
      execFileSync("git", [...args], { cwd, encoding: "utf8" }).trim();
    git(main, ["init", "-q", "-b", "base"]);
    git(main, ["config", "user.email", "gh404@example.invalid"]);
    git(main, ["config", "user.name", "GH-404"]);
    git(main, ["commit", "-q", "--allow-empty", "-m", "base"]);
    const branch = "feat/GH-404/nodefer";
    git(main, ["checkout", "-q", "-b", branch]);
    try {
      const seam = createGitMergeSeam({ cwd: main, timeoutMs: 30_000 });
      const checkedOut = await seam.isBranchCheckedOutInLinkedWorktree({ branch });
      expect(checkedOut).toBe(false);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  }, 30_000);
});

/**
 * GH-496 (RFIND-22) — the production `mergeContractAtHead` classification over
 * the real bounded git seam. Each case plants the contract at the request's own
 * asserted head and asserts the port's classification (readable/absent and the
 * three unreadable reasons), never the refusal rendering.
 */
describe("GH-496 the production contract read classifies every record arm", () => {
  const CONTRACT_DIR = "doc/changes/2026-11/2026-11-18--GH-293--delivery-metadata";
  const CONTRACT_FILE = `${CONTRACT_DIR}/chg-GH-293-contract.yaml`;
  const REQUEST_TITLE = "feat(GH-293): the declared request title";
  const SQUASH_TITLE = "feat(GH-293): the declared landing title";
  const SQUASH_MESSAGE = "The declared landing message.";

  const contractText = (): string => {
    const value = {
      schemaVersion: "change.contract.v1",
      changeRef: MERGE_PROD_REF,
      revision: 1,
      generatedBy: "contract set@0.1.0",
      title: "the delivery metadata probe",
      kind: "feature",
      changeType: "feat",
      deliveryRequest: {
        title: REQUEST_TITLE,
        description: "The declared request description.",
      },
      squash: { commitTitle: SQUASH_TITLE, commitMessage: SQUASH_MESSAGE },
      goal: {
        statement: "the delivery metadata probe",
        docs: "none",
        scope: { in: ["the probe"], interfaces: [] },
        nonGoals: [],
      },
      criteria: [{ id: "AC-01", type: "example", statement: "the probe passes" }],
      facts: [],
      decisions: { taken: [], openQuestions: [] },
      proofs: { obligations: [], tests: [] },
      work: {
        phases: [
          {
            id: "PH-01",
            title: "Write the probe contract",
            goal: "the probe lands",
            criteria: ["AC-01"],
            paths: ["doc/changes"],
            steps: [],
            verify: [],
            dependsOn: [],
            handover: { required: false, nextInputs: [] },
          },
        ],
      },
      flags: { active: [], removed: [], risks: [] },
    };
    const parsed = parseContractValue(value);
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.failures));
    return emitContractDocument(parsed.document);
  };

  const pullOf = (headSha: string, title: string): Record<string, unknown> => ({
    number: 301,
    state: "open",
    title,
    head: { ref: MERGE_PROD_BRANCH, sha: headSha },
    base: { ref: "main-tools" },
    commits: 1,
    changed_files: 1,
    mergeable: true,
    mergeable_state: "clean",
  });

  const replyWith =
    (headSha: string, title: string): MergeProviderReply =>
    (url) => {
      if (url.endsWith("/merge")) {
        return {
          status: 200,
          body: { merged: true, sha: "6666666666666666666666666666666666666666" },
        };
      }
      if (/\/pulls\/\d+$/u.test(url)) return { status: 200, body: pullOf(headSha, title) };
      if (url.includes("/pulls?")) return { status: 200, body: [pullOf(headSha, title)] };
      if (url.includes("/issues/")) {
        return {
          status: 200,
          body: {
            number: 293,
            title: "Engine-first operations",
            state: "open",
            labels: [],
            updated_at: "2026-11-18T09:59:00Z",
          },
        };
      }
      if (url.includes("/check-runs")) {
        return {
          status: 200,
          body: {
            check_runs: [
              { id: 7001, name: "CI / test", status: "completed", conclusion: "success" },
              { id: 7002, name: "CI / lint", status: "completed", conclusion: "success" },
            ],
          },
        };
      }
      if (url.includes("/graphql")) return { status: 200, body: { data: {} } };
      return { status: 404, body: {} };
    };

  const plantCiWorkflow = (checkout: string): void => {
    mkdirSync(join(checkout, ".github", "workflows"), { recursive: true });
    writeFileSync(
      join(checkout, ".github", "workflows", "ci.yml"),
      "jobs:\n  'CI / test':\n    steps: [echo]\n  'CI / lint':\n    steps: [echo]\n",
    );
  };

  // A CI runner carries no git identity and may carry no user/system config;
  // every write in this block supplies one explicitly and isolates config.
  const GIT_ENV = {
    ...process.env,
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_SYSTEM: "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_TERMINAL_PROMPT: "0",
    GIT_AUTHOR_NAME: "GH-496 fixture",
    GIT_AUTHOR_EMAIL: "fixture@example.invalid",
    GIT_COMMITTER_NAME: "GH-496 fixture",
    GIT_COMMITTER_EMAIL: "fixture@example.invalid",
  };
  const gitFixture = (checkout: string, args: readonly string[]): string =>
    execFileSync("git", [...args], { cwd: checkout, encoding: "utf8", env: GIT_ENV }).trim();

  const plantContract = (
    checkout: string,
    kind: "readable" | "unparseable" | "over-cap" | "read-failed",
  ): string => {
    const fullPath = join(checkout, CONTRACT_FILE);
    mkdirSync(join(checkout, CONTRACT_DIR), { recursive: true });
    if (kind === "readable") {
      writeFileSync(fullPath, contractText(), "utf8");
      gitFixture(checkout, ["add", "doc/changes"]);
    } else if (kind === "unparseable") {
      writeFileSync(
        fullPath,
        'schemaVersion: "change.contract.v1"\nchangeRef: [unclosed\n',
        "utf8",
      );
      gitFixture(checkout, ["add", "doc/changes"]);
    } else if (kind === "over-cap") {
      writeFileSync(fullPath, "x".repeat(262_145), "utf8");
      gitFixture(checkout, ["add", "doc/changes"]);
    } else {
      const head = gitFixture(checkout, ["rev-parse", "HEAD"]);
      gitFixture(checkout, [
        "update-index",
        "--add",
        "--cacheinfo",
        `160000,${head},${CONTRACT_FILE}`,
      ]);
    }
    gitFixture(checkout, ["commit", "-m", `fixture contract (${kind})`]);
    return gitFixture(checkout, ["rev-parse", "HEAD"]);
  };

  const probe = async (
    kind: "readable" | "absent" | "unparseable" | "over-cap" | "read-failed",
  ) => {
    const harness = createMergeProductionHarness({ label: `gh496-contract-${kind}` });
    plantCiWorkflow(harness.checkout);
    const headSha = kind === "absent" ? harness.headSha : plantContract(harness.checkout, kind);
    harness.setReply(replyWith(headSha, REQUEST_TITLE));
    const dry = await harness.run(["merge", MERGE_PROD_REF, "--dry-run", "--json"]);
    expect(dry.exitCode, dry.stderr).toBe(0);
    const run = await harness.run(["merge", MERGE_PROD_REF, "--json"]);
    const landing = harness.transportRequests.find(
      (request) => request.method === "PUT" && request.url.endsWith("/pulls/301/merge"),
    );
    const body =
      landing === undefined
        ? undefined
        : (JSON.parse(landing.body ?? "{}") as Record<string, unknown>);
    return { harness, run, body };
  };

  test("a present readable contract classifies as declared and lands its squash pair", async () => {
    const { harness, run, body } = await probe("readable");
    try {
      expect(run.exitCode, run.stderr).toBe(0);
      const expected = buildLandingText({
        changeRef: MERGE_PROD_REF,
        deliveryRequest: {
          title: REQUEST_TITLE,
          description: "The declared request description.",
        },
        closes: false,
        generatedBy: `${harness.brand.binaryName}/0.0.0+templates/1`,
        evidence: [],
        squash: { commitTitle: SQUASH_TITLE, commitMessage: SQUASH_MESSAGE },
      });
      if (!expected.ok) throw new Error(expected.code);
      expect(body?.commit_title).toBe(expected.title);
      expect(body?.commit_message).toBe(expected.body);
      expect(String(body?.commit_message)).toContain(SQUASH_MESSAGE);
      expect(String(body?.commit_message)).toContain(`Refs: ${MERGE_PROD_REF}`);
      expect(String(body?.commit_message)).toContain(
        `Generated-by: ${harness.brand.binaryName}/0.0.0+templates/1`,
      );
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("an absent contract classifies as the compatibility path", async () => {
    const { harness, run, body } = await probe("absent");
    try {
      expect(run.exitCode, run.stderr).toBe(0);
      expect(body?.commit_title).toBe(REQUEST_TITLE);
      expect(body?.commit_message).toBe("Landed by the delivery lifecycle merge primitive.");
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("an unparseable contract classifies as unparseable", async () => {
    const { harness, run } = await probe("unparseable");
    try {
      expect(run.exitCode).toBe(1);
      const error = envelopeOf(run).error;
      expect(error?.code).toBe("merge.delivery-metadata-unreadable");
      expect(String(error?.summary)).toContain("contract-reason=unparseable");
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("an over-cap contract classifies as over-cap", async () => {
    const { harness, run } = await probe("over-cap");
    try {
      expect(run.exitCode).toBe(1);
      const error = envelopeOf(run).error;
      expect(error?.code).toBe("merge.delivery-metadata-unreadable");
      expect(String(error?.summary)).toContain("contract-reason=over-cap");
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("an unreadable record classifies as read-failed", async () => {
    const { harness, run } = await probe("read-failed");
    try {
      expect(run.exitCode).toBe(1);
      const error = envelopeOf(run).error;
      expect(error?.code).toBe("merge.delivery-metadata-unreadable");
      expect(String(error?.summary)).toContain("contract-reason=read-failed");
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* GH-495 AC-06 — landing releases the ref's standing peak-window park        */
/* ------------------------------------------------------------------------- */

const seedPark = (store: StateStorePort, record: QueueParkRecord, token: string): void => {
  const acquired = store.acquireFence(token);
  if (!acquired.ok) throw new Error(`park seed fence refused: ${acquired.error.code}`);
  try {
    const appended = store.append(acquired.value.handle, {
      kind: QUEUE_PARK_RECORD_KIND,
      recordKey: queueParkRecordKey(record.ref),
      payload: record as never,
    });
    if (!appended.ok) throw new Error(`park seed append refused: ${appended.error.code}`);
  } finally {
    store.releaseFence(acquired.value.handle);
  }
};

const STANDBY_PARK_REF = "GH-499";
const PARK_UNTIL = "2026-11-18T10:00:00.000Z";

const peakPark = (ref: string): QueueParkRecord =>
  createParkRecord({
    ref,
    cause: "peak-window",
    condition: { type: "provider-window", expiresAt: PARK_UNTIL },
    recheckMs: 60_000,
    evaluatedAt: "2026-11-18T06:30:00.000Z",
    recordedAt: "2026-11-18T06:30:00.000Z",
    providerProfile: "delivery",
    until: PARK_UNTIL,
    graceDeadline: "2026-11-18T06:30:20.000Z",
    windowEnd: PARK_UNTIL,
    stoppedAt: "2026-11-18T06:30:20.000Z",
    preservation: "preserved",
    episodeId: `episode-${ref}`,
  });

const ownerHoldPark = (ref: string): QueueParkRecord =>
  createParkRecord({
    ref,
    cause: "owner-hold",
    condition: { type: "preemption" },
    recheckMs: 60_000,
    evaluatedAt: "2026-11-18T06:00:00.000Z",
    recordedAt: "2026-11-18T06:00:00.000Z",
  });

const parksOf = (store: StateStorePort, ref: string): readonly QueueParkRecord[] => {
  const read = readQueueParks(store);
  if (!read.ok) throw new Error(`park read refused: ${read.code}`);
  return read.records.filter((park) => park.ref === ref);
};

describe("GH-495 AC-06 a merged landing releases the ref's own peak-window park", () => {
  test("the merged path releases only the landed ref's peak-window park and admits a later resume", async () => {
    const harness = createVerifyGatesProductionHarness({ label: "gh495-landed-park-release" });
    try {
      seedPark(harness.store, peakPark(VG_PROD_REF), "fixture-peak-seed");
      seedPark(harness.store, ownerHoldPark(STANDBY_PARK_REF), "fixture-hold-seed");
      const holdBytes = JSON.stringify(parksOf(harness.store, STANDBY_PARK_REF));
      expect(
        standingPeakPark(readQueueParks(harness.store).records, VG_PROD_REF),
        "the seeded park refuses an admission before the landing",
      ).toBeDefined();

      const verify = await harness.run(["--json", "verify", "gates", VG_PROD_REF]);
      expect(verify.exitCode, verify.stderr).toBe(0);
      const merge = await harness.run(["--json", "merge", VG_PROD_REF]);
      expect(merge.exitCode, merge.stderr).toBe(0);
      expect(envelopeOf(merge).data?.result).toBe("merged");

      // One released transition for the landed ref, keeping the episode fields.
      const landed = parksOf(harness.store, VG_PROD_REF);
      expect(landed.map((park) => park.recoveryState)).toEqual(["parked", "released"]);
      const released = landed.at(-1);
      expect(released?.episodeId).toBe(`episode-${VG_PROD_REF}`);
      expect(released?.until).toBe(PARK_UNTIL);
      // The delivered admission read no longer sees a standing park, and the
      // released record evaluates as no park.
      const read = readQueueParks(harness.store);
      expect(read.ok).toBe(true);
      if (!read.ok) return;
      expect(standingPeakPark(read.records, VG_PROD_REF)).toBeUndefined();
      expect(released).toBeDefined();
      if (released === undefined) return;
      expect(evaluateParkRecord(released, Date.parse("2026-11-18T07:00:00.000Z")).state).toBe(
        "none",
      );
      // The separate ref's operator hold is byte-unchanged.
      expect(JSON.stringify(parksOf(harness.store, STANDBY_PARK_REF))).toBe(holdBytes);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("the act releases once, is a no-op on a second call, and never releases another cause", async () => {
    const harness = createVerifyGatesProductionHarness({ label: "gh495-park-act" });
    try {
      seedPark(harness.store, peakPark(VG_PROD_REF), "fixture-act-peak");
      seedPark(harness.store, ownerHoldPark(STANDBY_PARK_REF), "fixture-act-hold");
      const holdBytes = JSON.stringify(parksOf(harness.store, STANDBY_PARK_REF));
      const first = releaseLandedPeakParks(harness.store, {
        ref: VG_PROD_REF,
        nowIso: "2026-11-18T07:00:00.000Z",
        fenceToken: "fixture-release-1",
      });
      expect(first).toEqual({ ok: true, released: 1 });
      const second = releaseLandedPeakParks(harness.store, {
        ref: VG_PROD_REF,
        nowIso: "2026-11-18T07:00:01.000Z",
        fenceToken: "fixture-release-2",
      });
      expect(second).toEqual({ ok: true, released: 0 });
      // The operator hold of another ref is never released here.
      const hold = releaseLandedPeakParks(harness.store, {
        ref: STANDBY_PARK_REF,
        nowIso: "2026-11-18T07:00:02.000Z",
        fenceToken: "fixture-release-3",
      });
      expect(hold).toEqual({ ok: true, released: 0 });
      expect(JSON.stringify(parksOf(harness.store, STANDBY_PARK_REF))).toBe(holdBytes);
      expect(parksOf(harness.store, VG_PROD_REF).map((park) => park.recoveryState)).toEqual([
        "parked",
        "released",
      ]);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("the dry-run, refused and no-park paths append nothing", async () => {
    const dry = createVerifyGatesProductionHarness({ label: "gh495-park-dry" });
    try {
      seedPark(dry.store, peakPark(VG_PROD_REF), "fixture-dry-seed");
      const before = JSON.stringify(parksOf(dry.store, VG_PROD_REF));
      const run = await dry.run(["--json", "merge", VG_PROD_REF, "--dry-run"]);
      expect(run.exitCode, run.stderr).toBe(0);
      expect(JSON.stringify(parksOf(dry.store, VG_PROD_REF))).toBe(before);
    } finally {
      dry.dispose();
    }

    const refused = createVerifyGatesProductionHarness({ label: "gh495-park-refused" });
    try {
      seedPark(refused.store, peakPark(VG_PROD_REF), "fixture-refused-seed");
      const before = JSON.stringify(parksOf(refused.store, VG_PROD_REF));
      const run = await refused.run(["--json", "merge", VG_PROD_REF]);
      expect(run.exitCode).toBe(2);
      expect(envelopeOf(run).error?.code).toBe("merge.state-unverified");
      expect(JSON.stringify(parksOf(refused.store, VG_PROD_REF))).toBe(before);
    } finally {
      refused.dispose();
    }

    const none = createVerifyGatesProductionHarness({ label: "gh495-park-none" });
    try {
      const verify = await none.run(["--json", "verify", "gates", VG_PROD_REF]);
      expect(verify.exitCode, verify.stderr).toBe(0);
      const run = await none.run(["--json", "merge", VG_PROD_REF]);
      expect(run.exitCode, run.stderr).toBe(0);
      expect(envelopeOf(run).data?.result).toBe("merged");
      expect(parksOf(none.store, VG_PROD_REF)).toEqual([]);
    } finally {
      none.dispose();
    }
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* GH-495 RFIND-17 — a failed park release is disclosed, never a failed merge */
/* ------------------------------------------------------------------------- */

describe("GH-495 RFIND-17 a failed landed-ref park release is disclosed and never fails the merge", () => {
  test("the merge reports merged, the park stands, and the bounded warning is emitted", async () => {
    let refuseParkAppends = false;
    const harness = createVerifyGatesProductionHarness({
      label: "gh495-park-release-failed",
      stateStoreWrap: (inner) =>
        ({
          ...inner,
          append: (handle, request) => {
            if (refuseParkAppends && request.kind === QUEUE_PARK_RECORD_KIND) {
              return {
                ok: false as const,
                error: {
                  code: "state.write.failed",
                  location: { path: inner.identity.stateDirectory },
                },
              };
            }
            return inner.append(handle, request);
          },
        }) as StateStorePort,
    });
    try {
      seedPark(harness.store, peakPark(VG_PROD_REF), "fixture-failed-release-seed");
      const before = JSON.stringify(parksOf(harness.store, VG_PROD_REF));
      const verify = await harness.run(["--json", "verify", "gates", VG_PROD_REF]);
      expect(verify.exitCode, verify.stderr).toBe(0);
      // Arm the refusal for the release append only.
      refuseParkAppends = true;
      const merge = await harness.run(["--json", "merge", VG_PROD_REF]);
      // The landing itself succeeds; the release failure never rewrites it.
      expect(merge.exitCode, merge.stderr).toBe(0);
      expect(envelopeOf(merge).data?.result).toBe("merged");
      // The park stands byte-unchanged, and the failure is disclosed on stderr.
      expect(JSON.stringify(parksOf(harness.store, VG_PROD_REF))).toBe(before);
      expect(merge.stderr).toContain("merge.park-release-failed");
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

describe("TC-07 the convergence replay reads by delivery-request identity", () => {
  const mergedBody = (harness: MergeProductionHarness): Record<string, unknown> => ({
    number: 301,
    state: "closed",
    merged_at: "2026-11-18T09:30:00Z",
    merged: true,
    head: { ref: MERGE_PROD_BRANCH, sha: harness.headSha },
    base: { ref: "main-tools" },
    merge_commit_sha: "b1b2c3d4e5f60718293a4b5c6d7e8f9012345678",
  });

  const seedTransaction = (harness: MergeProductionHarness, deliveryRequest?: string): void => {
    const appended = appendMergeTransaction(harness.store, {
      record: {
        schema: MERGE_TRANSACTION_SCHEMA,
        changeRef: MERGE_PROD_REF,
        result: "landing-unverified",
        ...(deliveryRequest === undefined ? {} : { deliveryRequest }),
        replayed: false,
        landing: { shaOnBase: "unknown", requestState: "unknown" },
        refresh: { attempts: 0, outcome: "not-attempted" },
        waiverRefs: [],
        postLanding: [],
        recordedAt: "2026-11-18T09:00:00.000Z",
      },
      fenceToken: "fixture-replay-identity-seed",
    });
    if (!appended.ok) throw new Error(`transaction seed failed: ${appended.error.code}`);
  };

  test("a recorded deliveryRequest reads the request by number and never issues the open-list merged-truth read", async () => {
    const guard = createNoNetworkGuard();
    const harness = createMergeProductionHarness({ label: "gh493-prod-by-number" });
    try {
      seedTransaction(harness, "301");
      harness.setReply((url) => {
        if (url.includes("state=open")) return { status: 200, body: [] };
        if (/\/pulls\/301$/u.test(url)) return { status: 200, body: mergedBody(harness) };
        // The closed merged list must never be the merged-truth precondition.
        if (url.includes("state=closed")) return { status: 500, body: {} };
        return harness.defaultReply(url);
      });
      const run = await harness.run(["merge", MERGE_PROD_REF, "--json"]);
      expect(run.exitCode, run.stderr).toBe(0);
      expect(envelopeOf(run).data?.result).toBe("merged");
      expect(harness.transportCalls.some((url) => url.includes("state=closed"))).toBe(false);
      expect(harness.transportCalls.some((url) => /\/merge$/u.test(url))).toBe(false);
      expect(harness.transportCalls.some((url) => /\/pulls\/301$/u.test(url))).toBe(true);
    } finally {
      harness.dispose();
      guard.restore();
    }
  }, 30_000);

  test("the fallback delivered merged read uses the declared 20-entry page limit", async () => {
    const guard = createNoNetworkGuard();
    const harness = createMergeProductionHarness({ label: "gh493-prod-fallback-limit" });
    try {
      harness.setReply((url) => {
        if (url.includes("state=open")) return { status: 200, body: [] };
        if (url.includes("state=closed")) return { status: 200, body: [] };
        return harness.defaultReply(url);
      });
      const run = await harness.run(["merge", MERGE_PROD_REF, "--json"]);
      expect(run.exitCode, run.stderr).toBe(exitOf("merge.request-unresolved"));
      const closed = harness.transportCalls.filter((url) => url.includes("state=closed"));
      expect(closed).toHaveLength(1);
      expect(closed[0]).toContain("per_page=20");
      expect(closed[0]).not.toContain("per_page=100");
    } finally {
      harness.dispose();
      guard.restore();
    }
  }, 30_000);

  test("a genuine by-number fault reports provider.outage naming operation=github-delivery-request-detail", async () => {
    const guard = createNoNetworkGuard();
    const harness = createMergeProductionHarness({ label: "gh493-prod-by-number-fault" });
    try {
      seedTransaction(harness, "301");
      harness.setReply((url) => {
        if (url.includes("state=open")) return { status: 200, body: [] };
        if (/\/pulls\/301$/u.test(url)) return { status: 500, body: {} };
        return harness.defaultReply(url);
      });
      const run = await harness.run(["merge", MERGE_PROD_REF, "--json"]);
      expect(run.exitCode, run.stderr).toBe(exitOf("provider.outage"));
      expect(envelopeOf(run).error?.code).toBe("provider.outage");
      expect(String(envelopeOf(run).error?.summary)).toContain(
        "operation=github-delivery-request-detail",
      );
    } finally {
      harness.dispose();
      guard.restore();
    }
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* GH-493 RFIND-05 — a definite 4xx landing stays definite through the seam    */
/* ------------------------------------------------------------------------- */

describe("GH-493 RFIND-05 a definite 4xx landing through the shipped mergeLanding seam", () => {
  test("a 409 on PUT /pulls/<n>/merge refuses merge.sync-required behind-unconfirmed, appends no transaction, and issues exactly one landing", async () => {
    const guard = createNoNetworkGuard();
    const harness = createMergeProductionHarness({ label: "gh493-prod-definite-4xx" });
    try {
      // Seed the freshness precondition with the dry run (which lands nothing),
      // then make the provider answer a definite 4xx on the landing call. The 409
      // body is a non-"already merged" message, so the adapter carries the status
      // to the production seam instead of taking the already-merged read-back.
      const dry = await harness.run(["merge", MERGE_PROD_REF, "--dry-run", "--json"]);
      expect(dry.exitCode, dry.stderr).toBe(0);
      const landingsBefore = harness.transportRequests.filter((request) =>
        request.url.endsWith("/merge"),
      ).length;
      expect(landingsBefore).toBe(0);
      harness.setReply((url) =>
        url.endsWith("/merge")
          ? { status: 409, body: { message: "Head branch is not up to date" } }
          : harness.defaultReply(url),
      );

      const run = await harness.run(["merge", MERGE_PROD_REF, "--json"]);
      expect(run.exitCode, run.stderr).toBe(1);
      const error = envelopeOf(run).error ?? {};
      expect(error.code).toBe("merge.sync-required");
      const summary = String(error.summary ?? "");
      expect(summary).toContain("evidence=behind-unconfirmed");
      // A definite refusal is never the indeterminate GH-493 terminal state and
      // never the declared provider outage identity: dropping httpStatus at the
      // seam would make this a landing-unverified, which these assertions catch.
      expect(error.code).not.toBe("merge.landing-unverified");
      expect(error.code).not.toBe("provider.outage");

      // Exactly one landing reached the transport, at the verified head, and no
      // transaction was appended for the definite refusal.
      const landings = harness.transportRequests.filter((request) =>
        request.url.endsWith("/merge"),
      );
      expect(landings).toHaveLength(1);
      expect(landings[0]?.body ?? "").toContain(harness.headSha);
      const transactions = readMergeTransactions(harness.store, MERGE_PROD_REF);
      expect(transactions.ok && transactions.records).toEqual([]);
      expect(guard.calls).toEqual([]);
    } finally {
      harness.dispose();
      guard.restore();
    }
  }, 30_000);

  test("a control: a 2xx landing without merged truth records exactly one landing-unverified transaction", async () => {
    const guard = createNoNetworkGuard();
    const harness = createMergeProductionHarness({ label: "gh493-prod-indeterminate-2xx" });
    try {
      const dry = await harness.run(["merge", MERGE_PROD_REF, "--dry-run", "--json"]);
      expect(dry.exitCode, dry.stderr).toBe(0);
      // A 2xx that does not assert merged truth is the indeterminate landing: the
      // write may have fired, so exactly one landing-unverified record is
      // appended and the run refuses merge.landing-unverified.
      harness.setReply((url) =>
        url.endsWith("/merge")
          ? { status: 200, body: { merged: false } }
          : harness.defaultReply(url),
      );

      const run = await harness.run(["merge", MERGE_PROD_REF, "--json"]);
      expect(run.exitCode, run.stderr).toBe(2);
      const error = envelopeOf(run).error ?? {};
      expect(error.code).toBe("merge.landing-unverified");

      const landings = harness.transportRequests.filter((request) =>
        request.url.endsWith("/merge"),
      );
      expect(landings).toHaveLength(1);
      const transactions = readMergeTransactions(harness.store, MERGE_PROD_REF);
      expect(transactions.ok).toBe(true);
      if (!transactions.ok) return;
      expect(transactions.records).toHaveLength(1);
      expect(transactions.records[0]?.result).toBe("landing-unverified");
      expect(transactions.records[0]?.deliveryRequest).toBe("301");
      expect(guard.calls).toEqual([]);
    } finally {
      harness.dispose();
      guard.restore();
    }
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* GH-568 TC-06 — bounded fix-ticket listing on the production merge path    */
/* ------------------------------------------------------------------------- */

type CiWaiverReplyMode = {
  readonly headSha: string;
  readonly failingCheckName?: string;
  readonly baseFailsSameName: boolean;
  readonly commentStatus: number;
};

const seedCiFailureVerification = (harness: MergeProductionHarness): void => {
  const base = verificationRecord();
  const record = {
    ...base,
    changeRef: MERGE_PROD_REF,
    headSha: harness.headSha,
    verifiedAt: "2026-11-18T09:59:00.000Z",
    gates: base.gates.map((gate) =>
      gate.id === "ci-green"
        ? {
            ...gate,
            verdict: "fail" as const,
            reason: "ci-failed",
            citation: {
              ...gate.citation,
              identity: { changeRef: MERGE_PROD_REF, headSha: harness.headSha },
              names: [{ kind: "failed-jobs" as const, values: ["CI / test"], omitted: 0 }],
              reasons: ["ci-failed" as const],
            },
          }
        : gate,
    ),
  };
  const appended = appendMergeGateVerification(harness.store, {
    record: record as never,
    fenceToken: "gh568-ci-waiver-seed",
  });
  if (!appended.ok) throw new Error(`ci failure seed refused: ${appended.error.code}`);
};

const ciWaiverReply =
  (
    mode: CiWaiverReplyMode,
    fallback: (url: string) => MergeProviderReply,
    events?: string[],
  ): ((url: string) => MergeProviderReply) =>
  (url) => {
    if (url.endsWith("/merge")) events?.push("provider:land");
    if (url.includes("/issues/900/comments")) {
      events?.push("provider:comment");
      return mode.commentStatus >= 400
        ? { status: mode.commentStatus, body: { message: "synthetic comment write failure" } }
        : { status: 201, body: { id: 501, body: "listing" } };
    }
    if (url.includes("/actions/runs")) {
      return { status: 200, body: { total_count: 0, workflow_runs: [] } };
    }
    if (url.includes("/check-runs")) {
      const failingName = mode.failingCheckName ?? "CI / test";
      if (url.includes(mode.headSha)) {
        return {
          status: 200,
          body: {
            check_runs: [
              { id: 7101, name: failingName, status: "completed", conclusion: "failure" },
              { id: 7102, name: "CI / lint", status: "completed", conclusion: "success" },
            ],
          },
        };
      }
      if (mode.baseFailsSameName) {
        return {
          status: 200,
          body: {
            check_runs: [
              { id: 7201, name: failingName, status: "completed", conclusion: "failure" },
              { id: 7202, name: "CI / lint", status: "completed", conclusion: "success" },
            ],
          },
        };
      }
      return {
        status: 200,
        body: {
          check_runs: [
            { id: 7301, name: "CI / test", status: "completed", conclusion: "success" },
            { id: 7302, name: "CI / lint", status: "completed", conclusion: "success" },
          ],
        },
      };
    }
    return fallback(url);
  };

const ciWaiverArgs = (extra: readonly string[] = []): readonly string[] => [
  "merge",
  MERGE_PROD_REF,
  "--waive",
  "ci-green",
  "--waived-by",
  "reviewer-principal",
  "--waive-reason",
  "systemic CI failure",
  "--waive-fix-ticket",
  "GH-900",
  ...extra,
  "--json",
];

const commentRequestsOf = (harness: MergeProductionHarness) =>
  harness.transportRequests.filter((request) => request.url.includes("/issues/900/comments"));

describe("GH-568 TC-06 CI waiver listing on the production composition", () => {
  test("an authorized waiver writes one bounded listing before the waiver record and landing", async () => {
    const events: string[] = [];
    const harness = createMergeProductionHarness({
      label: "gh568-prod-ci-waiver",
      stateStoreWrap: (store) =>
        ({
          ...store,
          append: (handle: unknown, request: Record<string, unknown>) => {
            events.push(`append:${String(request.kind ?? "unknown")}`);
            return store.append(handle as never, request as never);
          },
        }) as StateStorePort,
    });
    try {
      seedCiFailureVerification(harness);
      const mode: CiWaiverReplyMode = {
        headSha: harness.headSha,
        baseFailsSameName: true,
        commentStatus: 201,
      };
      harness.setReply((url) => ciWaiverReply(mode, harness.defaultReply, events)(url));

      const run = await harness.run(ciWaiverArgs());
      expect(run.exitCode, run.stderr).toBe(0);
      const waivers = readMergeWaivers(harness.store, MERGE_PROD_REF);
      expect(waivers.ok).toBe(true);
      if (!waivers.ok) return;
      expect(waivers.records).toHaveLength(1);
      expect(waivers.records[0]).toMatchObject({
        schema: "delivery.merge.waiver.v1",
        gateId: "ci-green",
        gateClass: "ci-failure",
        authorizer: "reviewer-principal",
        reason: "systemic CI failure",
        failureClass: "systemic",
        fixTicket: "GH-900",
        authorizedAt: "2026-11-18T10:00:00.000Z",
      });
      expect(waivers.records[0]?.checks).toContain("CI / test");

      const comments = commentRequestsOf(harness);
      expect(comments).toHaveLength(1);
      expect(comments[0]?.method).toBe("POST");
      const body = String(comments[0]?.body ?? "");
      for (const token of [
        MERGE_PROD_REF,
        "reviewer-principal",
        "2026-11-18T10:00:00",
        "systemic",
        "CI / test",
        "GH-900",
        "systemic CI failure",
      ]) {
        expect(body, token).toContain(token);
      }
      expect(body.length).toBeLessThanOrEqual(MERGE_MAX_HUMAN_BYTES);

      const commentIndex = events.indexOf("provider:comment");
      const waiverIndex = events.indexOf("append:merge.waiver");
      const landIndex = events.indexOf("provider:land");
      expect(commentIndex).toBeGreaterThanOrEqual(0);
      expect(waiverIndex).toBeGreaterThan(commentIndex);
      expect(landIndex).toBeGreaterThan(waiverIndex);
      expect(
        harness.transportRequests.filter(
          (request) => request.method === "PUT" && request.url.endsWith("/merge"),
        ),
      ).toHaveLength(1);
      const transactions = readMergeTransactions(harness.store, MERGE_PROD_REF);
      expect(transactions.ok && transactions.records).toHaveLength(1);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("dry-run evaluates authorization with no listing comment, no waiver record and no landing", async () => {
    const harness = createMergeProductionHarness({
      label: "gh568-prod-ci-waiver-dry",
    });
    try {
      seedCiFailureVerification(harness);
      const mode: CiWaiverReplyMode = {
        headSha: harness.headSha,
        baseFailsSameName: true,
        commentStatus: 201,
      };
      harness.setReply((url) => ciWaiverReply(mode, harness.defaultReply)(url));

      const run = await harness.run(ciWaiverArgs(["--dry-run"]));
      expect(run.exitCode, run.stderr).toBe(0);
      expect(commentRequestsOf(harness)).toHaveLength(0);
      expect(
        harness.transportRequests.filter((request) => request.url.endsWith("/merge")),
      ).toHaveLength(0);
      const waivers = readMergeWaivers(harness.store, MERGE_PROD_REF);
      expect(waivers.ok && waivers.records).toEqual([]);
      const transactions = readMergeTransactions(harness.store, MERGE_PROD_REF);
      expect(transactions.ok && transactions.records).toEqual([]);
      const authorizations = envelopeOf(run).data?.authorizations as
        | readonly Record<string, unknown>[]
        | undefined;
      expect(authorizations?.[0]).toMatchObject({
        gateId: "ci-green",
        authorized: true,
        gateClass: "ci-failure",
      });
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("an adapter declaring no write-comment capability refuses fix-ticket-listing-unsupported", async () => {
    const harness = createMergeProductionHarness({
      label: "gh568-prod-ci-waiver-no-capability",
      githubCapabilities: {
        supportedOperations: [
          "read-work-item",
          "write-work-item",
          "transition-work-item",
          "read-delivery-request",
          "write-delivery-request",
          "read-pipeline-run",
          "resolve-delivery-thread",
          "merge-delivery-request",
          "close-milestone",
        ],
        declaredGaps: [{ operation: "write-comment", reason: "provider-unsupported" }],
        writableCarriers: [],
        readableCarriers: [],
      },
    });
    try {
      seedCiFailureVerification(harness);
      const mode: CiWaiverReplyMode = {
        headSha: harness.headSha,
        baseFailsSameName: true,
        commentStatus: 201,
      };
      harness.setReply((url) => ciWaiverReply(mode, harness.defaultReply)(url));

      const run = await harness.run(ciWaiverArgs());
      expect(run.exitCode).toBe(exitOf("merge.waiver-unauthorized"));
      const error = envelopeOf(run).error ?? {};
      expect(error.code).toBe("merge.waiver-unauthorized");
      expect(JSON.stringify(error)).toContain("fix-ticket-listing-unsupported");
      expect(commentRequestsOf(harness)).toHaveLength(0);
      expect(
        harness.transportRequests.filter((request) => request.url.endsWith("/merge")),
      ).toHaveLength(0);
      const waivers = readMergeWaivers(harness.store, MERGE_PROD_REF);
      expect(waivers.ok && waivers.records).toEqual([]);
      const transactions = readMergeTransactions(harness.store, MERGE_PROD_REF);
      expect(transactions.ok && transactions.records).toEqual([]);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("empty, whitespace, URL and slug fix-ticket references are refused input.value.rejected at grammar time", async () => {
    const harness = createMergeProductionHarness({
      label: "gh568-prod-ci-waiver-grammar",
    });
    try {
      for (const bad of [
        "",
        "   ",
        "feature-branch",
        "GH-900/slug",
        "https://github.com/owner/engine-first-merge/issues/900",
      ]) {
        const run = await harness.run([
          "merge",
          MERGE_PROD_REF,
          "--waive",
          "ci-green",
          "--waived-by",
          "reviewer-principal",
          "--waive-reason",
          "systemic CI failure",
          "--waive-fix-ticket",
          bad,
          "--json",
        ]);
        expect(run.exitCode, JSON.stringify(bad)).toBe(1);
        expect(envelopeOf(run).error?.code, JSON.stringify(bad)).toBe("input.value.rejected");
        const waivers = readMergeWaivers(harness.store, MERGE_PROD_REF);
        expect(waivers.ok && waivers.records).toEqual([]);
      }
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("a failed listing comment write refuses with no waiver record and no landing", async () => {
    const harness = createMergeProductionHarness({
      label: "gh568-prod-ci-waiver-failed-listing",
    });
    try {
      seedCiFailureVerification(harness);
      const mode: CiWaiverReplyMode = {
        headSha: harness.headSha,
        baseFailsSameName: true,
        commentStatus: 500,
      };
      harness.setReply((url) => ciWaiverReply(mode, harness.defaultReply)(url));

      const run = await harness.run(ciWaiverArgs());
      expect(run.exitCode).not.toBe(0);
      expect(commentRequestsOf(harness)).toHaveLength(1);
      expect(
        harness.transportRequests.filter((request) => request.url.endsWith("/merge")),
      ).toHaveLength(0);
      const waivers = readMergeWaivers(harness.store, MERGE_PROD_REF);
      expect(waivers.ok && waivers.records).toEqual([]);
      const transactions = readMergeTransactions(harness.store, MERGE_PROD_REF);
      expect(transactions.ok && transactions.records).toEqual([]);
      expect(JSON.stringify(envelopeOf(run).error ?? "")).not.toContain("fallback.internal");
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* GH-541 TC-04 / TC-14 production open-lane sync after a landing            */
/* ------------------------------------------------------------------------- */

const CHANGE_FOLDER = "doc/changes/2026-11/2026-11-18--GH-293--engine-first-operations";
const SYNC_CONFIG_YAML = [
  "verify:",
  "  tiers:",
  "    fast:",
  ...FAST_TIER_STEP_IDS.map((id) => `      - "${id}"`),
  "    full:",
  ...GATE_CHAIN_STEP_IDS.map((id) => `      - "${id}"`),
  "",
].join("\n");
const SYNC_GIT_ENV = {
  ...process.env,
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_SYSTEM: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_TERMINAL_PROMPT: "0",
  GIT_AUTHOR_NAME: "GH-541 fixture",
  GIT_AUTHOR_EMAIL: "fixture@example.invalid",
  GIT_COMMITTER_NAME: "GH-541 fixture",
  GIT_COMMITTER_EMAIL: "fixture@example.invalid",
};
const openGit = (cwd: string, args: readonly string[]): string =>
  execFileSync("git", [...args], {
    cwd,
    encoding: "utf8",
    env: SYNC_GIT_ENV,
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
const openGitRaw = (cwd: string, args: readonly string[]): string =>
  execFileSync("git", [...args], {
    cwd,
    encoding: "utf8",
    env: SYNC_GIT_ENV,
    stdio: ["ignore", "pipe", "pipe"],
  });
const treeEntriesOf = (cwd: string, commitSha: string) => {
  const output = openGitRaw(cwd, ["ls-tree", "-r", "-z", "--full-tree", commitSha]);
  const records = output.split("\0");
  if (records.at(-1) === "") records.pop();
  return records.map((record) => {
    const tab = record.indexOf("\t");
    const [mode, type, blobSha] = record.slice(0, tab).split(" ");
    return {
      path: record.slice(tab + 1),
      mode: mode ?? "",
      type: type ?? "",
      blobSha: blobSha ?? "",
    };
  });
};
const openBody = (ref: string, sha: string) => [
  {
    number: 901,
    state: "open",
    head: { ref, sha },
    base: { ref: "main-tools" },
    commits: 1,
    changed_files: 1,
  },
];

describe("GH-541 TC-04 production sync --open", () => {
  test("(a) an open request with no recorded lane worktree is skipped with one open-list read and no sync or push act", async () => {
    const guard = createNoNetworkGuard();
    const harness = createMergeProductionHarness({
      label: "gh541-open-skip",
      configYaml: SYNC_CONFIG_YAML,
    });
    try {
      harness.setReply((url) => {
        if (url.includes("/pulls?") && url.includes("state=open")) {
          return {
            status: 200,
            body: openBody("feat/GH-541/skipped", "a".repeat(40)),
          };
        }
        return { status: 404, body: {} };
      });
      const run = await harness.run(["sync", "--open", "--json"]);
      expect(run.exitCode, run.stderr).toBe(0);
      const data = envelopeOf(run).data as {
        readonly entries?: readonly Record<string, unknown>[];
      };
      expect(data.entries).toHaveLength(1);
      expect(data.entries?.[0]).toMatchObject({
        ref: "GH-541",
        sync: { outcome: "skipped", reason: "no-lane-worktree" },
        verification: { mode: "none", passed: true },
        publication: { outcome: "none" },
      });
      const openReads = harness.transportCalls.filter(
        (url) => url.includes("/pulls?") && url.includes("state=open"),
      );
      expect(openReads).toHaveLength(1);
      expect(harness.transportCalls).toHaveLength(1);
      const syncs = readDispatchLaneSyncs(harness.store);
      expect(syncs.ok && syncs.records).toEqual([]);
      const pushes = readDispatchLanePushes(harness.store);
      expect(pushes.ok && pushes.records).toEqual([]);
      expect(openGit(harness.checkout, ["rev-parse", "HEAD"])).toBe(harness.headSha);
      expect(guard.calls).toEqual([]);
    } finally {
      harness.dispose();
      guard.restore();
    }
  }, 30_000);

  test("(b)+(c) an active recorded-worktree lane syncs engine mode, reuses a green full-tier gate outcome, publishes through lane push, and leaves the lane-owned no-work arm honest", async () => {
    const guard = createNoNetworkGuard();
    const harness = createMergeProductionHarness({
      label: "gh541-open-publish",
      configYaml: SYNC_CONFIG_YAML,
    });
    try {
      const checkout = harness.checkout;
      openGit(checkout, ["config", "user.name", "GH-541 fixture"]);
      openGit(checkout, ["config", "user.email", "fixture@example.invalid"]);
      openGit(checkout, ["branch", "-D", "fix/GH-293/duplicate"]);
      openGit(checkout, ["checkout", "--detach", "HEAD"]);
      const lanePath = join(harness.host.hostRoot, "gh541-lane-worktree");
      const remote = join(harness.host.hostRoot, "gh541-remote.git");
      openGit(harness.host.hostRoot, ["init", "--bare", "--quiet", remote]);
      openGit(checkout, ["worktree", "add", "--quiet", lanePath, MERGE_PROD_BRANCH]);
      writeFileSync(join(lanePath, ".bun-version"), "1.4.4\n");
      writeFileSync(
        join(lanePath, "package.json"),
        `${JSON.stringify({ name: "gh541-fixture", private: true, packageManager: "pnpm@10.0.0" })}\n`,
      );
      writeFileSync(join(lanePath, "pnpm-lock.yaml"), "lockfileVersion: 9.0\n");
      openGit(lanePath, ["add", ".bun-version", "package.json", "pnpm-lock.yaml"]);
      openGit(lanePath, ["commit", "--quiet", "-m", "chore: fixture toolchain pins"]);
      const laneHeadBefore = openGit(lanePath, ["rev-parse", "HEAD"]);
      openGit(checkout, ["remote", "set-url", "origin", remote]);
      openGit(lanePath, ["push", "--quiet", "origin", `HEAD:refs/heads/${MERGE_PROD_BRANCH}`]);
      openGit(checkout, [
        "push",
        "--quiet",
        "origin",
        "refs/heads/main-tools:refs/heads/main-tools",
      ]);
      const baseMover = join(harness.host.hostRoot, "gh541-base-mover");
      openGit(checkout, ["worktree", "add", "--quiet", baseMover, "main-tools"]);
      openGit(baseMover, ["commit", "--allow-empty", "--quiet", "-m", "feat: move base"]);
      const movedBaseHead = openGit(baseMover, ["rev-parse", "HEAD"]);
      openGit(baseMover, ["push", "--quiet", "origin", "main-tools"]);
      openGit(checkout, ["worktree", "remove", baseMover]);
      openGit(checkout, ["update-ref", "refs/remotes/origin/main-tools", movedBaseHead]);

      const seededLane = appendDispatchLane(harness.store, "gh541-seed-lane", {
        schema: "delivery.dispatch.lane.v1",
        ref: MERGE_PROD_REF,
        repository: MERGE_PROD_REPOSITORY,
        attemptId: "attempt-gh541",
        sessionId: "ses-gh541",
        harnessKind: "opencode",
        owner: { processId: 4242, startedAt: "2026-11-18T09:00:00.000Z" },
        iterationOrdinal: 1,
        restartsConsumed: 0,
        state: "active",
        worktreePath: lanePath,
        baseRef: "main-tools",
        recordedAt: "2026-11-18T10:00:00.000Z",
      });
      expect(seededLane.ok).toBe(true);

      const productTreeHash = productTreeIdentity({
        entries: treeEntriesOf(lanePath, laneHeadBefore),
        changeFolder: CHANGE_FOLDER,
        changeRef: MERGE_PROD_REF,
      }).digest;
      const baseTreeHash = mergeBaseProductTreeIdentity({
        entries: treeEntriesOf(lanePath, movedBaseHead),
        changeFolder: CHANGE_FOLDER,
        changeRef: MERGE_PROD_REF,
      }).digest;
      const manifest = JSON.parse(readFileSync(join(lanePath, "package.json"), "utf8")) as {
        readonly packageManager: string;
      };
      const toolchainHash = toolchainIdentity({
        bunVersion: readFileSync(join(lanePath, ".bun-version"), "utf8").trim(),
        packageManager: manifest.packageManager,
        lockfileSha: createHash("sha256")
          .update(readFileSync(join(lanePath, "pnpm-lock.yaml")))
          .digest("hex"),
      }).digest;
      const changeFolderPath = join(lanePath, CHANGE_FOLDER);
      mkdirSync(changeFolderPath, { recursive: true });
      const seedEvents = [
        {
          schemaId: "delivery.capsule.event.v3",
          sequence: 1,
          eventKey: "seed-gh541-opened",
          workItemRef: MERGE_PROD_REF,
          runId: "seed",
          kind: "capsule.opened",
          writer: "contract",
          occurredAt: "2026-11-18T09:00:00.000Z",
          payload: { contractVersion: "delivery.capsule.v1", workItemRef: MERGE_PROD_REF },
        },
        {
          schemaId: "delivery.capsule.event.v3",
          sequence: 2,
          eventKey: "seed-gh541-gate",
          workItemRef: MERGE_PROD_REF,
          runId: "seed",
          kind: "gate.outcome",
          writer: "verify",
          occurredAt: "2026-11-18T09:30:00.000Z",
          payload: {
            gateSet: GATE_SET_FULL,
            headSha: laneHeadBefore,
            gates: [{ gate: "fixture", verdict: "pass" }],
            tier: "full",
            productTreeHash,
            baseTreeHash,
            toolchainHash,
          },
        },
      ];
      const eventsFile = join(changeFolderPath, "events.jsonl");
      writeFileSync(eventsFile, `${seedEvents.map((event) => JSON.stringify(event)).join("\n")}\n`);

      harness.setReply((url) => {
        if (url.includes("/pulls?") && url.includes("state=open")) {
          return {
            status: 200,
            body: openBody(MERGE_PROD_BRANCH, laneHeadBefore),
          };
        }
        return { status: 404, body: {} };
      });

      const openRun = await harness.run(["sync", "--open", "--json"]);
      expect(openRun.exitCode, `${openRun.stdout}\n${openRun.stderr}`).toBe(0);
      const data = envelopeOf(openRun).data as {
        readonly entries?: readonly {
          readonly ref: string;
          readonly sync: Record<string, unknown>;
          readonly verification: Record<string, unknown>;
          readonly publication: Record<string, unknown>;
        }[];
      };
      expect(data.entries).toHaveLength(1);
      const entry = data.entries?.[0];
      expect(entry?.ref).toBe(MERGE_PROD_REF);
      expect(entry?.sync.outcome).toBe("synced");
      expect(entry?.verification).toMatchObject({ mode: "reuse", passed: true });
      const syncedHead = entry?.sync.headAfter;
      expect(typeof syncedHead).toBe("string");
      if (typeof syncedHead !== "string") return;
      expect(entry?.publication).toMatchObject({ outcome: "pushed", head: syncedHead });
      expect(openGit(lanePath, ["rev-parse", "HEAD"])).toBe(syncedHead);
      expect(openGit(remote, ["rev-parse", `refs/heads/${MERGE_PROD_BRANCH}`])).toBe(syncedHead);
      const parents = openGit(lanePath, ["rev-list", "--parents", "-n", "1", "HEAD"]).split(" ");
      expect(parents[1]).toBe(laneHeadBefore);
      expect(parents[2]).toBe(movedBaseHead);
      expect(
        harness.transportCalls.filter(
          (url) => url.includes("/pulls?") && url.includes("state=open"),
        ),
      ).toHaveLength(1);

      const syncs = readDispatchLaneSyncs(harness.store);
      expect(syncs.ok).toBe(true);
      if (!syncs.ok) return;
      expect(syncs.records).toHaveLength(1);
      expect(syncs.records[0]).toMatchObject({
        ref: MERGE_PROD_REF,
        outcome: "synced",
        trigger: "open-sync",
        headAfter: syncedHead,
      });
      expect(syncs.records[0]?.iteration).toBeUndefined();
      const pushes = readDispatchLanePushes(harness.store);
      expect(pushes.ok).toBe(true);
      if (!pushes.ok) return;
      expect(pushes.records).toHaveLength(1);
      expect(pushes.records[0]).toMatchObject({
        ref: MERGE_PROD_REF,
        branch: MERGE_PROD_BRANCH,
        verdict: "pushed",
        head: syncedHead,
      });
      const parsedEvents = parseCapsuleEvents(readFileSync(eventsFile, "utf8"));
      expect(parsedEvents.ok).toBe(true);
      if (!parsedEvents.ok) return;
      const gateEvents = parsedEvents.events.filter((event) => event.kind === "gate.outcome");
      expect(gateEvents.length).toBeGreaterThanOrEqual(2);
      expect(gateEvents.at(-1)?.payload).toMatchObject({
        gateSet: GATE_SET_FULL,
        headSha: syncedHead,
        tier: "full",
        reusedFromSha: laneHeadBefore,
      });

      const transportsBeforeLaneSync = harness.transportCalls.length;
      const laneRun = await harness.run(["sync", MERGE_PROD_REF, "--json"]);
      expect(laneRun.exitCode, laneRun.stderr).toBe(0);
      const laneData = envelopeOf(laneRun).data as {
        readonly laneSync?: Record<string, unknown>;
      };
      expect(laneData.laneSync).toMatchObject({
        outcome: "up-to-date",
        consumed: false,
        recorded: true,
      });
      expect(laneData.laneSync?.iteration).toBeUndefined();
      expect(openGit(lanePath, ["rev-parse", "HEAD"])).toBe(syncedHead);
      expect(openGit(remote, ["rev-parse", `refs/heads/${MERGE_PROD_BRANCH}`])).toBe(syncedHead);
      expect(harness.transportCalls).toHaveLength(transportsBeforeLaneSync);
      const syncsAfterLane = readDispatchLaneSyncs(harness.store);
      expect(syncsAfterLane.ok).toBe(true);
      if (!syncsAfterLane.ok) return;
      expect(syncsAfterLane.records).toHaveLength(2);
      expect(syncsAfterLane.records[1]?.outcome).toBe("up-to-date");
      expect(syncsAfterLane.records[1]?.iteration).toBeUndefined();
      const pushesAfterLane = readDispatchLanePushes(harness.store);
      expect(pushesAfterLane.ok && pushesAfterLane.records).toHaveLength(1);
      const eventsAfterLane = parseCapsuleEvents(readFileSync(eventsFile, "utf8"));
      expect(eventsAfterLane.ok).toBe(true);
      if (!eventsAfterLane.ok) return;
      expect(eventsAfterLane.events.filter((event) => event.kind === "gate.outcome")).toHaveLength(
        gateEvents.length,
      );

      const mover = join(harness.host.hostRoot, "gh541-next-base-mover");
      openGit(harness.host.hostRoot, ["clone", "--quiet", remote, "gh541-next-base-mover"]);
      openGit(mover, ["checkout", "--quiet", "main-tools"]);
      writeFileSync(join(mover, "next-base.txt"), "next\n");
      openGit(mover, ["add", "next-base.txt"]);
      openGit(mover, ["commit", "--quiet", "-m", "feat: next landing"]);
      openGit(mover, ["push", "--quiet", "origin", "main-tools"]);
      const laneOwnedMerge = await harness.run(["sync", MERGE_PROD_REF, "--json"]);
      expect(laneOwnedMerge.exitCode, laneOwnedMerge.stderr).toBe(0);
      const laneOwnedData = envelopeOf(laneOwnedMerge).data as {
        readonly laneSync?: Record<string, unknown>;
      };
      expect(laneOwnedData.laneSync).toMatchObject({
        outcome: "synced",
        consumed: true,
        iteration: 1,
      });
      const finalSyncs = readDispatchLaneSyncs(harness.store);
      expect(finalSyncs.ok).toBe(true);
      if (!finalSyncs.ok) return;
      expect(finalSyncs.records.at(-1)).toMatchObject({
        ref: MERGE_PROD_REF,
        outcome: "synced",
        iteration: 1,
      });
      expect(finalSyncs.records.at(-1)?.trigger).toBeUndefined();
      expect(guard.calls).toEqual([]);
    } finally {
      harness.dispose();
      guard.restore();
    }
  }, 30_000);
});

describe("GH-541 TC-14 unlanded lane facts resolve in the lane worktree", () => {
  test("a lane whose change folder exists only in its lane worktree syncs, reverifies and publishes from the main checkout", async () => {
    const guard = createNoNetworkGuard();
    const harness = createMergeProductionHarness({
      label: "gh541-tc14-unlanded-lane",
      configYaml: SYNC_CONFIG_YAML,
    });
    try {
      const checkout = harness.checkout;
      openGit(checkout, ["config", "user.name", "GH-541 fixture"]);
      openGit(checkout, ["config", "user.email", "fixture@example.invalid"]);
      openGit(checkout, ["branch", "-D", "fix/GH-293/duplicate"]);
      // The invoking checkout stands at the base without the lane's change
      // folder; the lane worktree alone carries the unlanded change folder.
      openGit(checkout, ["checkout", "--detach", "main-tools"]);
      const lanePath = join(harness.host.hostRoot, "gh541-tc14-lane-worktree");
      const remote = join(harness.host.hostRoot, "gh541-tc14-remote.git");
      openGit(harness.host.hostRoot, ["init", "--bare", "--quiet", remote]);
      openGit(checkout, ["worktree", "add", "--quiet", lanePath, MERGE_PROD_BRANCH]);
      expect(existsSync(join(checkout, CHANGE_FOLDER))).toBe(false);
      expect(existsSync(join(lanePath, CHANGE_FOLDER, "chg-GH-293-pm-notes.yaml"))).toBe(true);
      writeFileSync(join(lanePath, ".bun-version"), "1.4.4\n");
      writeFileSync(
        join(lanePath, "package.json"),
        `${JSON.stringify({ name: "gh541-fixture", private: true, packageManager: "pnpm@10.0.0" })}\n`,
      );
      writeFileSync(join(lanePath, "pnpm-lock.yaml"), "lockfileVersion: 9.0\n");
      openGit(lanePath, ["add", ".bun-version", "package.json", "pnpm-lock.yaml"]);
      openGit(lanePath, ["commit", "--quiet", "-m", "chore: fixture toolchain pins"]);
      const laneHeadBefore = openGit(lanePath, ["rev-parse", "HEAD"]);
      openGit(checkout, ["remote", "set-url", "origin", remote]);
      openGit(lanePath, ["push", "--quiet", "origin", `HEAD:refs/heads/${MERGE_PROD_BRANCH}`]);
      openGit(checkout, [
        "push",
        "--quiet",
        "origin",
        "refs/heads/main-tools:refs/heads/main-tools",
      ]);
      const baseMover = join(harness.host.hostRoot, "gh541-tc14-base-mover");
      openGit(checkout, ["worktree", "add", "--quiet", baseMover, "main-tools"]);
      openGit(baseMover, ["commit", "--allow-empty", "--quiet", "-m", "feat: move base"]);
      const movedBaseHead = openGit(baseMover, ["rev-parse", "HEAD"]);
      openGit(baseMover, ["push", "--quiet", "origin", "main-tools"]);
      openGit(checkout, ["worktree", "remove", baseMover]);
      openGit(checkout, ["update-ref", "refs/remotes/origin/main-tools", movedBaseHead]);
      const checkoutHeadBefore = openGit(checkout, ["rev-parse", "HEAD"]);

      const seededLane = appendDispatchLane(harness.store, "gh541-seed-lane-tc14", {
        schema: "delivery.dispatch.lane.v1",
        ref: MERGE_PROD_REF,
        repository: MERGE_PROD_REPOSITORY,
        attemptId: "attempt-gh541",
        sessionId: "ses-gh541",
        harnessKind: "opencode",
        owner: { processId: 4242, startedAt: "2026-11-18T09:00:00.000Z" },
        iterationOrdinal: 1,
        restartsConsumed: 0,
        state: "active",
        worktreePath: lanePath,
        baseRef: "main-tools",
        recordedAt: "2026-11-18T10:00:00.000Z",
      });
      expect(seededLane.ok).toBe(true);

      const productTreeHash = productTreeIdentity({
        entries: treeEntriesOf(lanePath, laneHeadBefore),
        changeFolder: CHANGE_FOLDER,
        changeRef: MERGE_PROD_REF,
      }).digest;
      const baseTreeHash = mergeBaseProductTreeIdentity({
        entries: treeEntriesOf(lanePath, movedBaseHead),
        changeFolder: CHANGE_FOLDER,
        changeRef: MERGE_PROD_REF,
      }).digest;
      const manifest = JSON.parse(readFileSync(join(lanePath, "package.json"), "utf8")) as {
        readonly packageManager: string;
      };
      const toolchainHash = toolchainIdentity({
        bunVersion: readFileSync(join(lanePath, ".bun-version"), "utf8").trim(),
        packageManager: manifest.packageManager,
        lockfileSha: createHash("sha256")
          .update(readFileSync(join(lanePath, "pnpm-lock.yaml")))
          .digest("hex"),
      }).digest;
      const changeFolderPath = join(lanePath, CHANGE_FOLDER);
      mkdirSync(changeFolderPath, { recursive: true });
      const seedEvents = [
        {
          schemaId: "delivery.capsule.event.v3",
          sequence: 1,
          eventKey: "seed-gh541-opened",
          workItemRef: MERGE_PROD_REF,
          runId: "seed",
          kind: "capsule.opened",
          writer: "contract",
          occurredAt: "2026-11-18T09:00:00.000Z",
          payload: { contractVersion: "delivery.capsule.v1", workItemRef: MERGE_PROD_REF },
        },
        {
          schemaId: "delivery.capsule.event.v3",
          sequence: 2,
          eventKey: "seed-gh541-gate",
          workItemRef: MERGE_PROD_REF,
          runId: "seed",
          kind: "gate.outcome",
          writer: "verify",
          occurredAt: "2026-11-18T09:30:00.000Z",
          payload: {
            gateSet: GATE_SET_FULL,
            headSha: laneHeadBefore,
            gates: [{ gate: "fixture", verdict: "pass" }],
            tier: "full",
            productTreeHash,
            baseTreeHash,
            toolchainHash,
          },
        },
      ];
      const eventsFile = join(changeFolderPath, "events.jsonl");
      writeFileSync(eventsFile, `${seedEvents.map((event) => JSON.stringify(event)).join("\n")}\n`);

      harness.setReply((url) => {
        if (url.includes("/pulls?") && url.includes("state=open")) {
          return {
            status: 200,
            body: openBody(MERGE_PROD_BRANCH, laneHeadBefore),
          };
        }
        return { status: 404, body: {} };
      });

      const openRun = await harness.run(["sync", "--open", "--json"]);
      expect(openRun.exitCode, `${openRun.stdout}\n${openRun.stderr}`).toBe(0);
      const data = envelopeOf(openRun).data as {
        readonly entries?: readonly {
          readonly ref: string;
          readonly laneWorktreePath?: string;
          readonly sync: Record<string, unknown>;
          readonly verification: Record<string, unknown>;
          readonly publication: Record<string, unknown>;
        }[];
      };
      expect(data.entries).toHaveLength(1);
      const entry = data.entries?.[0];
      expect(entry?.ref).toBe(MERGE_PROD_REF);
      expect(entry?.laneWorktreePath).toBe(lanePath);
      expect(entry?.sync).toMatchObject({
        outcome: "synced",
        branch: MERGE_PROD_BRANCH,
      });
      const syncedHead = entry?.sync.headAfter;
      expect(typeof syncedHead).toBe("string");
      if (typeof syncedHead !== "string") return;
      expect(entry?.verification).toMatchObject({ mode: "reuse", passed: true });
      expect(entry?.publication).toMatchObject({ outcome: "pushed", head: syncedHead });

      expect(openGit(lanePath, ["rev-parse", "HEAD"])).toBe(syncedHead);
      const parents = openGit(lanePath, ["rev-list", "--parents", "-n", "1", "HEAD"]).split(" ");
      expect(parents[1]).toBe(laneHeadBefore);
      expect(parents[2]).toBe(movedBaseHead);
      expect(openGit(remote, ["rev-parse", `refs/heads/${MERGE_PROD_BRANCH}`])).toBe(syncedHead);

      const syncs = readDispatchLaneSyncs(harness.store);
      expect(syncs.ok).toBe(true);
      if (!syncs.ok) return;
      expect(syncs.records).toHaveLength(1);
      expect(syncs.records[0]).toMatchObject({
        ref: MERGE_PROD_REF,
        outcome: "synced",
        branch: MERGE_PROD_BRANCH,
        trigger: "open-sync",
        headAfter: syncedHead,
      });
      expect(syncs.records[0]?.iteration).toBeUndefined();

      const pushes = readDispatchLanePushes(harness.store);
      expect(pushes.ok).toBe(true);
      if (!pushes.ok) return;
      expect(pushes.records).toHaveLength(1);
      expect(pushes.records[0]).toMatchObject({
        ref: MERGE_PROD_REF,
        branch: MERGE_PROD_BRANCH,
        verdict: "pushed",
        head: syncedHead,
      });

      const parsedEvents = parseCapsuleEvents(readFileSync(eventsFile, "utf8"));
      expect(parsedEvents.ok).toBe(true);
      if (!parsedEvents.ok) return;
      const gateEvents = parsedEvents.events.filter((event) => event.kind === "gate.outcome");
      expect(gateEvents.length).toBeGreaterThanOrEqual(2);
      expect(gateEvents.at(-1)?.payload).toMatchObject({
        gateSet: GATE_SET_FULL,
        headSha: syncedHead,
        tier: "full",
        reusedFromSha: laneHeadBefore,
      });

      // The invoking checkout stayed untouched: no lane facts were resolved
      // from or written to it.
      expect(existsSync(join(checkout, CHANGE_FOLDER))).toBe(false);
      expect(openGit(checkout, ["rev-parse", "HEAD"])).toBe(checkoutHeadBefore);
      expect(guard.calls).toEqual([]);
    } finally {
      harness.dispose();
      guard.restore();
    }
  }, 30_000);
});

// ---------------------------------------------------------------------------
// GH-565 AC-03 — the flag-off shadow pass through the production composition.
// ---------------------------------------------------------------------------

describe("GH-565 AC-03 flag-off landing classification writes one shadow decision", () => {
  const contractText = [
    'schemaVersion: "change.contract.v1"',
    `changeRef: "${VG_PROD_REF}"`,
    "revision: 1",
    'generatedBy: "contract set@0.1.0"',
    `title: "Fixture ${VG_PROD_REF}"`,
    'kind: "feature"',
    "milestone: none",
    "goal:",
    '  statement: "Fixture over the delivered production composition."',
    "  docs: none",
    "  scope:",
    "    in:",
    '      - "One fixture."',
    "    interfaces: []",
    "  nonGoals: []",
    "criteria:",
    '  - { id: "AC-01", type: "property", statement: "The fixture parses." }',
    "facts: []",
    "decisions:",
    "  taken: []",
    "  openQuestions: []",
    "proofs:",
    "  obligations: []",
    "  tests: []",
    "work:",
    "  phases:",
    '    - id: "PH-01"',
    '      title: "Fixture phase"',
    '      goal: "One fixture phase."',
    '      criteria: ["AC-01"]',
    "      paths:",
    '        - "tests/fixtures/contract/valid/minimal.yaml"',
    "      steps:",
    '        - id: "PH-01-S01"',
    '          action: "Assert the fixture parses."',
    '          verify: [{ gate: "bun test" }]',
    '      verify: [{ gate: "bun test" }]',
    "      dependsOn: []",
    "      handover:",
    "        required: false",
    "        nextInputs: []",
    "flags:",
    "  active: []",
    "  removed: []",
    "  risks: []",
    "notes: []",
    "",
  ].join("\n");
  const seedPrContract = (harness: VerifyGatesProductionHarness): void => {
    const folder = join(
      harness.checkout,
      `doc/changes/2026-11/2026-11-23--${VG_PROD_REF}--verify-gates-persistence`,
    );
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, `chg-${VG_PROD_REF}-contract.yaml`), contractText, "utf8");
    const states = [
      "intake",
      "contract",
      "preflight",
      "pre_code_read",
      "delivery",
      "review",
      "gates",
      "dod",
      "pr",
    ];
    const baseMs = Date.parse("2026-11-23T09:50:00.000Z");
    states.forEach((state, index) => {
      const appended = appendPhaseTransition(harness.store, {
        changeRef: VG_PROD_REF,
        phaseId: state,
        operation: "complete",
        timestamp: new Date(baseMs + index * 1000).toISOString(),
        fenceToken: `gh565-pr-state-${String(index)}`,
      });
      if (!appended.ok) throw new Error(`transition seed refused: ${appended.error.code}`);
    });
  };

  test("verify gates at pr writes one closed ready shadow record with no landing or wake, and a repeat appends nothing", async () => {
    const guard = createNoNetworkGuard();
    const harness = createVerifyGatesProductionHarness({ label: "gh565-production-shadow" });
    seedPrContract(harness);
    try {
      const before = harness.transportRequests.length;
      const run = await harness.run(["--json", "verify", "gates", VG_PROD_REF]);
      expect(run.exitCode, run.stderr).toBe(0);
      expect(
        harness.transportRequests.slice(before).filter((request) => request.url.endsWith("/merge")),
      ).toHaveLength(0);
      const transactions = readMergeTransactions(harness.store, VG_PROD_REF);
      expect(transactions.ok && transactions.records).toEqual([]);
      const ledger = readBlockerLedger(harness.store);
      expect(ledger.ok && ledger.value.questions).toEqual([]);

      const read = readMergeLandingDecisions(harness.store, VG_PROD_REF);
      expect(read.ok).toBe(true);
      if (!read.ok) return;
      expect(read.records).toHaveLength(1);
      const record = read.records[0];
      expect(record).toMatchObject({
        schema: MERGE_LANDING_DECISION_SCHEMA,
        changeRef: VG_PROD_REF,
        headSha: harness.headSha,
        class: "ready",
        action: "land",
        applied: false,
        engineOwned: false,
      });
      expect(record?.reason).toBeUndefined();
      expect(record?.verdict).toMatchObject({
        headSha: harness.headSha,
        result: "verified",
      });
      expect(record?.verdict.gateSet.schemaVersion).toBe("delivery.merge.gates.v1");
      expect(record?.verdict.gateSet.ids).toContain("ci-green");

      const repeat = await harness.run(["--json", "verify", "gates", VG_PROD_REF]);
      expect(repeat.exitCode, repeat.stderr).toBe(0);
      const after = readMergeLandingDecisions(harness.store, VG_PROD_REF);
      expect(after.ok && after.records).toHaveLength(1);
      const transactionsAfter = readMergeTransactions(harness.store, VG_PROD_REF);
      expect(transactionsAfter.ok && transactionsAfter.records).toEqual([]);

      expect(STATE_ROUTED_KIND_COUNT).toBe(65);
      expect(STATE_CHANGE_SHARD_KINDS).toHaveLength(16);
      expect(STATE_CHANGE_SHARD_KINDS).toContain("merge.landing-decision");
      expect(guard.calls).toEqual([]);
    } finally {
      guard.restore();
      harness.dispose();
    }
  }, 60_000);

  const landingConfigYaml = (enabled: boolean): string =>
    `landing:\n  engine-owned: ${enabled ? "true" : "false"}\n`;
  const seedOpenOwnerGate = (harness: VerifyGatesProductionHarness): void => {
    const folder = join(
      harness.checkout,
      `doc/changes/2026-11/2026-11-23--${VG_PROD_REF}--verify-gates-persistence`,
    );
    writeFileSync(
      join(folder, `chg-${VG_PROD_REF}-open-items.yaml`),
      [
        'schemaVersion: "change.open-items.v1"',
        `changeRef: "${VG_PROD_REF}"`,
        "revision: 1",
        'generatedBy: "blockers publish@0.1.0"',
        "blockers: []",
        "questions:",
        "  - ref: 1",
        '    text: "Approve the landing policy gate for this change"',
        '    owner: "owner"',
        '    askedAt: "2026-11-23T09:00:00Z"',
        "decisions: []",
        "",
      ].join("\n"),
      "utf8",
    );
  };
  const landingQuestionsOf = (harness: VerifyGatesProductionHarness) => {
    const ledger = readBlockerLedger(harness.store);
    if (!ledger.ok) return [];
    return ledger.value.questions.filter((question) =>
      String(question.id).startsWith(`q-landing-${VG_PROD_REF}-`),
    );
  };

  test("AC-04 flag-on ready lands once through the merge transaction naming the verdict and replays without a second landing", async () => {
    const guard = createNoNetworkGuard();
    const harness = createVerifyGatesProductionHarness({
      label: "gh565-production-ready",
      configYaml: landingConfigYaml(true),
    });
    seedPrContract(harness);
    try {
      let landingCalls = 0;
      const base = harness.defaultReply;
      harness.setReply((url) => {
        if (url.endsWith("/merge")) landingCalls += 1;
        return base(url);
      });
      const run = await harness.run(["--json", "verify", "gates", VG_PROD_REF]);
      expect(run.exitCode, run.stderr).toBe(0);
      expect(landingCalls).toBe(1);
      const transactions = readMergeTransactions(harness.store, VG_PROD_REF);
      expect(transactions.ok).toBe(true);
      if (!transactions.ok) return;
      expect(transactions.records).toHaveLength(1);
      expect(transactions.records[0]).toMatchObject({ result: "merged", changeRef: VG_PROD_REF });
      const mergedSha = transactions.records[0]?.squashSha;
      expect(mergedSha).toBeDefined();
      const decisions = readMergeLandingDecisions(harness.store, VG_PROD_REF);
      expect(decisions.ok).toBe(true);
      if (!decisions.ok) return;
      expect(decisions.records).toHaveLength(1);
      const record = decisions.records[0];
      expect(record).toMatchObject({
        schema: MERGE_LANDING_DECISION_SCHEMA,
        changeRef: VG_PROD_REF,
        headSha: harness.headSha,
        class: "ready",
        action: "land",
        applied: true,
        engineOwned: true,
        landing: { transactionKey: `merge.transaction:${VG_PROD_REF}`, squashSha: mergedSha },
      });
      expect(record?.verdict).toMatchObject({
        headSha: harness.headSha,
        result: "verified",
      });
      expect(record?.verdict.gateSet.ids).toContain("ci-green");
      expect(landingQuestionsOf(harness)).toEqual([]);

      const replay = await harness.run(["--json", "merge", VG_PROD_REF]);
      expect(replay.exitCode, replay.stderr).toBe(0);
      expect(landingCalls).toBe(1);
      const transactionsAfter = readMergeTransactions(harness.store, VG_PROD_REF);
      expect(transactionsAfter.ok && transactionsAfter.records).toHaveLength(1);
      const decisionsAfter = readMergeLandingDecisions(harness.store, VG_PROD_REF);
      expect(decisionsAfter.ok && decisionsAfter.records).toHaveLength(1);
      expect(guard.calls).toEqual([]);
    } finally {
      guard.restore();
      harness.dispose();
    }
  }, 60_000);

  test("AC-05 flag-on gate wakes once through the bounded owner question, never lands, and is observed on the next status read", async () => {
    const guard = createNoNetworkGuard();
    const harness = createVerifyGatesProductionHarness({
      label: "gh565-production-gate",
      configYaml: landingConfigYaml(true),
    });
    seedPrContract(harness);
    seedOpenOwnerGate(harness);
    try {
      let landingCalls = 0;
      const base = harness.defaultReply;
      harness.setReply((url) => {
        if (url.endsWith("/merge")) landingCalls += 1;
        return base(url);
      });
      const run = await harness.run(["--json", "verify", "gates", VG_PROD_REF]);
      expect(run.exitCode, run.stderr).toBe(0);
      expect(landingCalls).toBe(0);
      const transactions = readMergeTransactions(harness.store, VG_PROD_REF);
      expect(transactions.ok && transactions.records).toEqual([]);
      const expectedId = `q-landing-${VG_PROD_REF}-${harness.headSha.slice(0, 12)}`;
      const questions = landingQuestionsOf(harness);
      expect(questions).toHaveLength(1);
      const question = questions[0];
      expect(question).toMatchObject({
        id: expectedId,
        type: "decision-needed",
        audience: "owner",
        options: ["sign the owner gate", "waive with recorded reason", "bounce with resume prompt"],
      });
      expect(String(question?.question).length).toBeLessThanOrEqual(120);
      expect(String(question?.question)).toContain(VG_PROD_REF);
      expect(String(question?.question).toLowerCase()).toContain("gate");
      const decisions = readMergeLandingDecisions(harness.store, VG_PROD_REF);
      expect(decisions.ok).toBe(true);
      if (!decisions.ok) return;
      expect(decisions.records).toHaveLength(1);
      const record = decisions.records[0];
      expect(record).toMatchObject({ class: "gate", action: "wake", engineOwned: true });
      expect(record?.wake?.questionId).toBe(expectedId);
      expect(record?.wake?.brief.length).toBeGreaterThan(0);
      expect(record?.wake?.brief.length).toBeLessThanOrEqual(400);
      expect(record?.wake?.brief).toContain(VG_PROD_REF);
      const verification = record?.wake?.verification ?? "";
      expect(verification.length).toBeGreaterThan(0);
      expect(verification.length).toBeLessThanOrEqual(400);
      expect(verification).toContain(harness.headSha.slice(0, 12));
      expect(verification).toContain(String(record?.verdict.verifiedAt));
      for (const gateId of record?.verdict.gateSet.ids ?? []) {
        expect(verification).toContain(gateId);
      }
      expect(verification.toLowerCase()).toContain("owner-gate");
      expect(verification).toContain("open-items");

      const statusRun = await harness.run(["--json", "status"]);
      expect(statusRun.exitCode, statusRun.stderr).toBe(0);
      const sections = Array.isArray(statusRun.envelope?.data?.sections)
        ? (statusRun.envelope?.data?.sections as readonly Record<string, unknown>[])
        : [];
      const typed = sections.find((section) => section.id === "typed-questions");
      expect(typed?.state).toBe("observed");
      const typedQuestions = Array.isArray(typed?.questions)
        ? (typed?.questions as readonly Record<string, unknown>[])
        : [];
      expect(typedQuestions.filter((entry) => entry.id === expectedId)).toHaveLength(1);

      const repeat = await harness.run(["--json", "verify", "gates", VG_PROD_REF]);
      expect(repeat.exitCode, repeat.stderr).toBe(0);
      expect(landingCalls).toBe(0);
      expect(landingQuestionsOf(harness)).toHaveLength(1);
      const decisionsAfter = readMergeLandingDecisions(harness.store, VG_PROD_REF);
      expect(decisionsAfter.ok && decisionsAfter.records).toHaveLength(1);
      expect(guard.calls).toEqual([]);
    } finally {
      guard.restore();
      harness.dispose();
    }
  }, 60_000);

  test("AC-07 unfinished landing keeps the delivered transaction state, reports the failure, and performs no second landing", async () => {
    const guard = createNoNetworkGuard();
    const unverified = createVerifyGatesProductionHarness({
      label: "gh565-production-unverified",
      configYaml: landingConfigYaml(true),
    });
    seedPrContract(unverified);
    try {
      let landingCalls = 0;
      const base = unverified.defaultReply;
      unverified.setReply((url) => {
        if (url.endsWith("/merge")) {
          landingCalls += 1;
          return { status: 200, body: { merged: false } };
        }
        return base(url);
      });
      const run = await unverified.run(["--json", "verify", "gates", VG_PROD_REF]);
      expect(landingCalls).toBe(1);
      const transactions = readMergeTransactions(unverified.store, VG_PROD_REF);
      expect(transactions.ok && transactions.records).toHaveLength(1);
      if (transactions.ok) {
        expect(transactions.records[0]).toMatchObject({
          changeRef: VG_PROD_REF,
          result: "landing-unverified",
        });
      }
      const decisions = readMergeLandingDecisions(unverified.store, VG_PROD_REF);
      expect(decisions.ok && decisions.records).toHaveLength(1);
      if (decisions.ok) {
        expect(decisions.records[0]?.failure?.code).toBe("merge.landing-unverified");
        expect(decisions.records[0]?.failure?.outcome).toBeDefined();
      }
      const combined = `${run.stdout}\n${run.stderr}`;
      expect(combined).toContain("merge.landing-unverified");
      expect(combined).not.toContain("result=merged");
      const repeat = await unverified.run(["--json", "verify", "gates", VG_PROD_REF]);
      expect(repeat.exitCode, repeat.stderr).toBe(0);
      expect(landingCalls).toBe(1);
      const transactionsAfter = readMergeTransactions(unverified.store, VG_PROD_REF);
      expect(transactionsAfter.ok && transactionsAfter.records).toHaveLength(1);
    } finally {
      unverified.dispose();
    }

    const syncRequired = createVerifyGatesProductionHarness({
      label: "gh565-production-sync-required",
      configYaml: landingConfigYaml(true),
    });
    seedPrContract(syncRequired);
    try {
      let landingCalls = 0;
      const base = syncRequired.defaultReply;
      syncRequired.setReply((url) => {
        if (url.endsWith("/merge")) {
          landingCalls += 1;
          return { status: 409, body: { message: "Head branch is not up to date" } };
        }
        return base(url);
      });
      const run = await syncRequired.run(["--json", "verify", "gates", VG_PROD_REF]);
      expect(landingCalls).toBe(1);
      const transactions = readMergeTransactions(syncRequired.store, VG_PROD_REF);
      expect(transactions.ok && transactions.records).toEqual([]);
      const decisions = readMergeLandingDecisions(syncRequired.store, VG_PROD_REF);
      expect(decisions.ok && decisions.records).toHaveLength(1);
      if (decisions.ok) {
        expect(decisions.records[0]?.failure?.code).toBe("merge.sync-required");
        expect(decisions.records[0]?.failure?.outcome).toBeDefined();
      }
      expect(`${run.stdout}\n${run.stderr}`).toContain("merge.sync-required");
      const repeat = await syncRequired.run(["--json", "verify", "gates", VG_PROD_REF]);
      expect(repeat.exitCode, repeat.stderr).toBe(0);
      expect(landingCalls).toBe(1);
      const transactionsAfter = readMergeTransactions(syncRequired.store, VG_PROD_REF);
      expect(transactionsAfter.ok && transactionsAfter.records).toEqual([]);
      expect(guard.calls).toEqual([]);
    } finally {
      guard.restore();
      syncRequired.dispose();
    }
  }, 60_000);

  test("AC-12 concurrent ready passes hold one decision, one transaction and at most one landing call", async () => {
    const guard = createNoNetworkGuard();
    const harness = createVerifyGatesProductionHarness({
      label: "gh565-production-concurrent-ready",
      configYaml: landingConfigYaml(true),
    });
    seedPrContract(harness);
    try {
      let landingCalls = 0;
      const base = harness.defaultReply;
      harness.setReply((url) => {
        if (url.endsWith("/merge")) landingCalls += 1;
        return base(url);
      });
      const [first, second] = await Promise.all([
        harness.run(["--json", "verify", "gates", VG_PROD_REF]),
        harness.run(["--json", "verify", "gates", VG_PROD_REF]),
      ]);
      expect(first.exitCode).toBeDefined();
      expect(second.exitCode).toBeDefined();
      expect(landingCalls).toBe(1);
      const decisions = readMergeLandingDecisions(harness.store, VG_PROD_REF);
      expect(decisions.ok && decisions.records).toHaveLength(1);
      if (decisions.ok) {
        expect(decisions.records[0]).toMatchObject({
          class: "ready",
          action: "land",
          applied: true,
          engineOwned: true,
        });
      }
      const transactions = readMergeTransactions(harness.store, VG_PROD_REF);
      expect(transactions.ok && transactions.records).toHaveLength(1);
      expect(guard.calls).toEqual([]);
    } finally {
      guard.restore();
      harness.dispose();
    }
  }, 60_000);

  test("AC-12 concurrent gate passes hold one decision and one deterministic wake question with no landing", async () => {
    const guard = createNoNetworkGuard();
    const harness = createVerifyGatesProductionHarness({
      label: "gh565-production-concurrent-gate",
      configYaml: landingConfigYaml(true),
    });
    seedPrContract(harness);
    seedOpenOwnerGate(harness);
    try {
      let landingCalls = 0;
      const base = harness.defaultReply;
      harness.setReply((url) => {
        if (url.endsWith("/merge")) landingCalls += 1;
        return base(url);
      });
      const [first, second] = await Promise.all([
        harness.run(["--json", "verify", "gates", VG_PROD_REF]),
        harness.run(["--json", "verify", "gates", VG_PROD_REF]),
      ]);
      expect(first.exitCode).toBeDefined();
      expect(second.exitCode).toBeDefined();
      expect(landingCalls).toBe(0);
      const transactions = readMergeTransactions(harness.store, VG_PROD_REF);
      expect(transactions.ok && transactions.records).toEqual([]);
      const questions = landingQuestionsOf(harness);
      expect(questions).toHaveLength(1);
      expect(questions[0]?.id).toBe(`q-landing-${VG_PROD_REF}-${harness.headSha.slice(0, 12)}`);
      const decisions = readMergeLandingDecisions(harness.store, VG_PROD_REF);
      expect(decisions.ok && decisions.records).toHaveLength(1);
      if (decisions.ok) {
        expect(decisions.records[0]).toMatchObject({ class: "gate", action: "wake" });
      }
      expect(guard.calls).toEqual([]);
    } finally {
      guard.restore();
      harness.dispose();
    }
  }, 60_000);

  test("AC-05 wake-append failure records closed failure fields and warns, and a wake-less gate record retries on the next pass", async () => {
    const guard = createNoNetworkGuard();
    let failWakeAppend = true;
    const harness = createVerifyGatesProductionHarness({
      label: "gh565-production-wake-append-failed",
      configYaml: landingConfigYaml(true),
      stateStoreWrap: (inner) =>
        ({
          ...inner,
          append: (handle, request) => {
            if (failWakeAppend && request.kind === "blocker.question") {
              return {
                ok: false as const,
                error: {
                  kind: "state" as const,
                  code: "state.write.failed" as const,
                  consequence: "not_landed" as const,
                  location: { path: "synthetic-store" },
                },
              };
            }
            return inner.append(handle as never, request as never);
          },
        }) as unknown as StateStorePort,
    });
    seedPrContract(harness);
    seedOpenOwnerGate(harness);
    try {
      let landingCalls = 0;
      const base = harness.defaultReply;
      harness.setReply((url) => {
        if (url.endsWith("/merge")) landingCalls += 1;
        return base(url);
      });
      const first = await harness.run(["--json", "verify", "gates", VG_PROD_REF]);
      expect(first.exitCode, first.stderr).toBe(0);
      expect(landingCalls).toBe(0);
      expect(landingQuestionsOf(harness)).toEqual([]);
      const firstDecisions = readMergeLandingDecisions(harness.store, VG_PROD_REF);
      expect(firstDecisions.ok && firstDecisions.records).toHaveLength(1);
      if (firstDecisions.ok) {
        const failed = firstDecisions.records[0];
        expect(failed?.failure).toMatchObject({
          code: "state.write.failed",
          outcome: "wake-append-failed",
        });
        expect(failed?.wake).toBeUndefined();
      }
      expect(first.stderr).toContain("state.write.failed");

      failWakeAppend = false;
      const retry = await harness.run(["--json", "verify", "gates", VG_PROD_REF]);
      expect(retry.exitCode, retry.stderr).toBe(0);
      expect(landingCalls).toBe(0);
      const questions = landingQuestionsOf(harness);
      expect(questions).toHaveLength(1);
      const expectedId = `q-landing-${VG_PROD_REF}-${harness.headSha.slice(0, 12)}`;
      expect(questions[0]?.id).toBe(expectedId);
      const retried = readMergeLandingDecisions(harness.store, VG_PROD_REF);
      expect(retried.ok && retried.records.length).toBeGreaterThan(1);
      if (retried.ok) {
        const wakeRecord = retried.records.find((record) => record.wake?.questionId === expectedId);
        expect(wakeRecord).toBeDefined();
        expect(wakeRecord?.failure).toBeUndefined();
      }
      expect(guard.calls).toEqual([]);
    } finally {
      guard.restore();
      harness.dispose();
    }
  }, 60_000);
});

/* ------------------------------------------------------------------------- */
/* GH-546 TC-15 same-day archive tag suffixing at the production composition */
/* ------------------------------------------------------------------------- */

type FakeArchiveTag = {
  readonly tagName: string;
  readonly tagObjectSha: string;
  readonly targetSha: string;
  readonly message: string;
};

type FakeTagObject = {
  readonly sha: string;
  readonly tag: string;
  readonly message: string;
  readonly object: { readonly sha: string; readonly type: "commit" };
};

type FakeTagObjectPost = {
  readonly tag: string;
  readonly message: string;
  readonly targetSha: string;
  readonly type: "commit";
  readonly tagger?: unknown;
};

type FakeArchiveTagProvider = {
  readonly tags: Map<string, FakeArchiveTag>;
  readonly tagObjects: Map<string, FakeTagObject>;
  readonly refPosts: Array<{ readonly tagName: string; readonly targetSha: string }>;
  readonly tagObjectPosts: FakeTagObjectPost[];
  failReadBack: boolean;
  tagCreateStatus: number | undefined;
  readBackMessageOverride: string | undefined;
  readonly seed: (tagName: string, targetSha: string, message: string) => FakeArchiveTag;
  readonly handle: (url: string, request?: MergeTransportRequest) => MergeProviderReply | undefined;
};

const createFakeArchiveTagProvider = (): FakeArchiveTagProvider => {
  const tags = new Map<string, FakeArchiveTag>();
  const tagObjects = new Map<string, FakeTagObject>();
  const refPosts: Array<{ readonly tagName: string; readonly targetSha: string }> = [];
  const tagObjectPosts: FakeTagObjectPost[] = [];
  const provider: FakeArchiveTagProvider = {
    tags,
    tagObjects,
    refPosts,
    tagObjectPosts,
    failReadBack: false,
    tagCreateStatus: undefined,
    readBackMessageOverride: undefined,
    seed: (tagName, targetSha, message) => {
      const tagObjectSha = createHash("sha1")
        .update(`tc15-tag-object:${tagName}:${targetSha}:${message}`)
        .digest("hex");
      tagObjects.set(tagObjectSha, {
        sha: tagObjectSha,
        tag: tagName,
        message,
        object: { sha: targetSha, type: "commit" },
      });
      const stored: FakeArchiveTag = { tagName, tagObjectSha, targetSha, message };
      tags.set(tagName, stored);
      return stored;
    },
    handle: (url, request) => {
      if (request === undefined) return undefined;
      const decoded = (() => {
        try {
          return decodeURIComponent(url);
        } catch {
          return url;
        }
      })();
      const pathPart = decoded.split("?")[0] ?? decoded;
      const method = request.method.toUpperCase();
      const readBackFailure = (): MergeProviderReply => ({
        status: 500,
        body: { message: "Synthetic read-back failure" },
      });
      const refMarker = "/git/ref/tags/";
      const refIndex = pathPart.indexOf(refMarker);
      if (method === "GET" && refIndex >= 0) {
        if (provider.failReadBack) return readBackFailure();
        const tagName = pathPart.slice(refIndex + refMarker.length);
        const stored = tags.get(tagName);
        if (stored === undefined) return { status: 404, body: { message: "Not Found" } };
        return {
          status: 200,
          body: {
            ref: `refs/tags/${tagName}`,
            object: { sha: stored.tagObjectSha, type: "tag" },
          },
        };
      }
      if (method === "GET" && pathPart.includes("/git/tags/")) {
        if (provider.failReadBack) return readBackFailure();
        const sha = pathPart.slice(pathPart.lastIndexOf("/") + 1);
        const stored = tagObjects.get(sha);
        if (stored === undefined) return { status: 404, body: { message: "Not Found" } };
        return {
          status: 200,
          body:
            provider.readBackMessageOverride === undefined
              ? { ...stored }
              : { ...stored, message: provider.readBackMessageOverride },
        };
      }
      if (method === "POST" && /\/git\/tags$/u.test(pathPart)) {
        if (provider.tagCreateStatus !== undefined) {
          return {
            status: provider.tagCreateStatus,
            body: { message: `Synthetic HTTP ${String(provider.tagCreateStatus)}` },
          };
        }
        const body = jsonBody(request.body);
        const tag = typeof body.tag === "string" ? body.tag : "";
        const message = typeof body.message === "string" ? body.message : "";
        const rawObject = body.object;
        if (typeof rawObject !== "string" || rawObject === "" || body.type !== "commit") {
          return {
            status: 422,
            body: {
              message: "Invalid request. object must be a commit sha string and type commit.",
            },
          };
        }
        const targetSha = rawObject;
        const type = "commit" as const;
        const tagger = body.tagger;
        const tagObjectSha = createHash("sha1")
          .update(`tc15-created:${tag}:${targetSha}:${String(tagObjects.size)}`)
          .digest("hex");
        const stored: FakeTagObject = {
          sha: tagObjectSha,
          tag,
          message,
          object: { sha: targetSha, type },
        };
        tagObjects.set(tagObjectSha, stored);
        tagObjectPosts.push({
          tag,
          message,
          targetSha,
          type,
          ...(tagger === undefined ? {} : { tagger }),
        });
        return { status: 201, body: { ...stored } };
      }
      if (method === "POST" && /\/git\/refs\/?$/u.test(pathPart)) {
        const body = jsonBody(request.body);
        const ref = typeof body.ref === "string" ? body.ref : "";
        const sha = typeof body.sha === "string" ? body.sha : "";
        const tagName = ref.startsWith("refs/tags/") ? ref.slice("refs/tags/".length) : ref;
        if (tags.has(tagName)) {
          return { status: 422, body: { message: "Reference already exists" } };
        }
        const tagObject = tagObjects.get(sha);
        const stored: FakeArchiveTag = {
          tagName,
          tagObjectSha: sha,
          targetSha: tagObject?.object.sha ?? "",
          message: tagObject?.message ?? "",
        };
        tags.set(tagName, stored);
        refPosts.push({ tagName, targetSha: stored.targetSha });
        return { status: 201, body: { ref, object: { sha, type: "tag" } } };
      }
      return undefined;
    },
  };
  return provider;
};

const jsonBody = (body: string | undefined): Record<string, unknown> => {
  if (body === undefined) return {};
  try {
    const parsed: unknown = JSON.parse(body);
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
};

const configureArchiveGitIdentity = (checkout: string): void => {
  openGit(checkout, ["config", "user.name", "GH-546 fixture"]);
  openGit(checkout, ["config", "user.email", "fixture@example.invalid"]);
};

describe("GH-546 TC-15 same-day archive tags suffix only a repeated tag name", () => {
  test("GH-546 a second same-day landing of the same change produces archive/<UTC-date>/<ref>-2 and a third -3 without moving the first tag, while a distinct change landing on the same UTC date receives the unsuffixed archive/<UTC-date>/<otherRef>", async () => {
    const guard = createNoNetworkGuard();
    const firstTag = "archive/2026-11-18/GH-293";
    const secondTag = `${firstTag}-2`;
    const thirdTag = `${firstTag}-3`;
    const otherTag = "archive/2026-11-18/ABC2-12";
    const tagProviderFor = (harness: MergeProductionHarness) => {
      const provider = createFakeArchiveTagProvider();
      const base = harness.defaultReply;
      harness.setReply((url, request) => provider.handle(url, request) ?? base(url));
      return provider;
    };
    try {
      // Second same-day landing: the first tag exists at another target, so
      // the landing takes -2 and leaves the first tag byte-identical.
      {
        const harness = createMergeProductionHarness({ label: "gh546-tc15-second" });
        try {
          configureArchiveGitIdentity(harness.checkout);
          const provider = tagProviderFor(harness);
          const firstTarget = openGit(harness.checkout, ["rev-parse", "HEAD~1"]);
          const seeded = provider.seed(firstTag, firstTarget, "Archive of GH-293 (first landing)");
          openGit(harness.checkout, [
            "tag",
            "-a",
            firstTag,
            "-m",
            "Archive of GH-293 (first landing)",
            firstTarget,
          ]);
          const dry = await harness.run(["merge", MERGE_PROD_REF, "--dry-run", "--json"]);
          expect(dry.exitCode, dry.stderr).toBe(0);
          const live = await harness.run(["merge", MERGE_PROD_REF, "--json"]);
          expect(live.exitCode, live.stderr).toBe(0);
          const data = envelopeOf(live).data ?? {};
          expect(data.result).toBe("merged");
          const archive = (data.archive ?? {}) as Record<string, unknown>;
          expect(archive.outcome).toBe("created");
          expect(archive.tagName).toBe(secondTag);
          expect(archive.targetSha).toBe(harness.headSha);

          const storedFirst = provider.tags.get(firstTag);
          expect(storedFirst?.tagObjectSha).toBe(seeded.tagObjectSha);
          expect(storedFirst?.targetSha).toBe(firstTarget);
          const storedSecond = provider.tags.get(secondTag);
          expect(storedSecond?.targetSha).toBe(harness.headSha);
          expect(provider.refPosts).toEqual([{ tagName: secondTag, targetSha: harness.headSha }]);
          expect(openGit(harness.checkout, ["rev-parse", `${firstTag}^{}`])).toBe(firstTarget);
        } finally {
          harness.dispose();
        }
      }

      // Third same-day landing: both the base and -2 names exist at other
      // targets, so the landing takes -3 and moves neither earlier tag.
      {
        const harness = createMergeProductionHarness({ label: "gh546-tc15-third" });
        try {
          configureArchiveGitIdentity(harness.checkout);
          const provider = tagProviderFor(harness);
          const firstTarget = openGit(harness.checkout, ["rev-parse", "main-tools"]);
          const secondTarget = openGit(harness.checkout, ["rev-parse", "HEAD~1"]);
          const seededFirst = provider.seed(firstTag, firstTarget, "Archive of GH-293 (first)");
          const seededSecond = provider.seed(secondTag, secondTarget, "Archive of GH-293 (second)");
          openGit(harness.checkout, ["tag", "-a", firstTag, "-m", "first", firstTarget]);
          openGit(harness.checkout, ["tag", "-a", secondTag, "-m", "second", secondTarget]);
          const dry = await harness.run(["merge", MERGE_PROD_REF, "--dry-run", "--json"]);
          expect(dry.exitCode, dry.stderr).toBe(0);
          const live = await harness.run(["merge", MERGE_PROD_REF, "--json"]);
          expect(live.exitCode, live.stderr).toBe(0);
          const data = envelopeOf(live).data ?? {};
          expect(data.result).toBe("merged");
          const archive = (data.archive ?? {}) as Record<string, unknown>;
          expect(archive.outcome).toBe("created");
          expect(archive.tagName).toBe(thirdTag);
          expect(archive.targetSha).toBe(harness.headSha);

          expect(provider.tags.get(firstTag)?.tagObjectSha).toBe(seededFirst.tagObjectSha);
          expect(provider.tags.get(firstTag)?.targetSha).toBe(firstTarget);
          expect(provider.tags.get(secondTag)?.tagObjectSha).toBe(seededSecond.tagObjectSha);
          expect(provider.tags.get(secondTag)?.targetSha).toBe(secondTarget);
          expect(provider.tags.get(thirdTag)?.targetSha).toBe(harness.headSha);
          expect(provider.refPosts).toEqual([{ tagName: thirdTag, targetSha: harness.headSha }]);
          expect(openGit(harness.checkout, ["rev-parse", `${firstTag}^{}`])).toBe(firstTarget);
          expect(openGit(harness.checkout, ["rev-parse", `${secondTag}^{}`])).toBe(secondTarget);
        } finally {
          harness.dispose();
        }
      }

      // Distinct change ref on the same UTC date: the existing GH-293 tag
      // never forces a suffix onto ABC2-12.
      {
        const harness = createMergeProductionHarness({ label: "gh546-tc15-distinct-ref" });
        try {
          configureArchiveGitIdentity(harness.checkout);
          const provider = createFakeArchiveTagProvider();
          const branch = "feat/ABC2-12/digit-prefix";
          const otherRef = "ABC2-12";
          const otherHead = openGit(harness.checkout, ["rev-parse", `refs/heads/${branch}`]);
          const firstTarget = openGit(harness.checkout, ["rev-parse", "main-tools"]);
          const seeded = provider.seed(firstTag, firstTarget, "Archive of GH-293 (first)");
          openGit(harness.checkout, ["tag", "-a", firstTag, "-m", "first", firstTarget]);
          let landed = false;
          const mergedUrl = `https://github.com/${MERGE_PROD_OWNER}/engine-first-merge/pull/302`;
          const base = harness.defaultReply;
          const branchReply = (url: string): MergeProviderReply => {
            const pullEntry = (state: "open" | "closed") => ({
              number: 302,
              state,
              merged_at: state === "closed" ? "2026-11-18T09:30:00Z" : null,
              merged: state === "closed",
              title: "Digit prefix",
              html_url: mergedUrl,
              commits: 1,
              changed_files: 1,
              head: { ref: branch, sha: otherHead },
              base: { ref: "main-tools" },
              merge_commit_sha: "b1b2c3d4e5f60718293a4b5c6d7e8f9012345678",
            });
            if (url.endsWith("/merge")) {
              landed = true;
              return { status: 200, body: { merged: true } };
            }
            if (url.includes("/pulls?")) {
              if (url.includes("state=closed")) {
                return { status: 200, body: landed ? [pullEntry("closed")] : [] };
              }
              return { status: 200, body: landed ? [] : [pullEntry("open")] };
            }
            if (url.includes("/pulls/")) {
              const entry = pullEntry(landed ? "closed" : "open");
              return {
                status: 200,
                body: landed ? entry : { ...entry, mergeable: true, mergeable_state: "clean" },
              };
            }
            return base(url);
          };
          harness.setReply((url, request) => provider.handle(url, request) ?? branchReply(url));
          const dry = await harness.run(["merge", otherRef, "--dry-run", "--json"]);
          expect(dry.exitCode, dry.stderr).toBe(0);
          const live = await harness.run(["merge", otherRef, "--json"]);
          expect(live.exitCode, live.stderr).toBe(0);
          const data = envelopeOf(live).data ?? {};
          expect(data.result).toBe("merged");
          const archive = (data.archive ?? {}) as Record<string, unknown>;
          expect(archive.outcome).toBe("created");
          expect(archive.tagName).toBe(otherTag);
          expect(archive.targetSha).toBe(otherHead);
          expect(provider.tags.get(otherTag)?.targetSha).toBe(otherHead);
          expect(provider.tags.get(firstTag)?.tagObjectSha).toBe(seeded.tagObjectSha);
          expect(provider.refPosts).toEqual([{ tagName: otherTag, targetSha: otherHead }]);
          expect(openGit(harness.checkout, ["rev-parse", `${firstTag}^{}`])).toBe(firstTarget);
        } finally {
          harness.dispose();
        }
      }
      expect(guard.calls).toEqual([]);
    } finally {
      guard.restore();
    }
  }, 120_000);
});

/* ------------------------------------------------------------------------- */
/* GH-672 bounded archive discovery over the real GitHub CLI transport       */
/* ------------------------------------------------------------------------- */

const GH672_SINCE = "2026-12-23T00:00:00.000Z";
const GH672_MERGED_AT = "2026-12-23T09:30:00Z";
const GH672_TAG = "archive/2026-12-23/GH-546";
const GH672_PULL_BODY =
  "Realistic landed pull request body content for the GitHub CLI response cap scenario. ".repeat(
    300,
  );

const requestedPerPageOf = (url: string): number => {
  const match = /[?&]per_page=(\d+)(?:&|$)/u.exec(url);
  return match?.[1] === undefined ? 100 : Number(match[1]);
};
const requestedPageOf = (url: string): number => {
  const match = /[?&]page=(\d+)(?:&|$)/u.exec(url);
  return match?.[1] === undefined ? 1 : Number(match[1]);
};

const gh672ClosedPull = (input: {
  readonly number: number;
  readonly branch: string;
  readonly title: string;
  readonly mergedAt: string;
  readonly headSha: string;
  readonly baseSha: string;
}): Record<string, unknown> => ({
  number: input.number,
  state: "closed",
  merged_at: input.mergedAt,
  merged: true,
  title: input.title,
  body: GH672_PULL_BODY,
  html_url: `https://github.com/${MERGE_PROD_OWNER}/engine-first-merge/pull/${String(input.number)}`,
  head: { ref: input.branch, label: `${MERGE_PROD_OWNER}:${input.branch}`, sha: input.headSha },
  base: {
    ref: MERGE_PROD_BASE,
    label: `${MERGE_PROD_OWNER}:${MERGE_PROD_BASE}`,
    sha: input.baseSha,
  },
  merge_commit_sha: "b1b2c3d4e5f60718293a4b5c6d7e8f9012345678",
  commits: 2,
  changed_files: 3,
});

const gh672RetryPage = (
  harness: MergeProductionHarness,
  baseSha: string,
  page: number,
  count: number,
): readonly Record<string, unknown>[] => {
  if (page !== 1) return [];
  const items: Record<string, unknown>[] = [
    gh672ClosedPull({
      number: 546,
      branch: "fix/GH-546/archive-discovery-response-cap",
      title: "fix(GH-546): archive discovery response cap",
      mergedAt: GH672_MERGED_AT,
      headSha: harness.headSha,
      baseSha,
    }),
  ];
  for (let index = items.length; index < count; index += 1) {
    items.push(
      gh672ClosedPull({
        number: 900 + index,
        branch: `release/filler-${String(index)}`,
        title: `chore: filler landing ${String(index)}`,
        mergedAt: "2026-12-23T08:00:00Z",
        headSha: harness.headSha,
        baseSha,
      }),
    );
  }
  return items;
};

const gh672BackfillPage = (
  harness: MergeProductionHarness,
  baseSha: string,
  page: number,
  count: number,
): readonly Record<string, unknown>[] => {
  if (page !== 1) return [];
  const items: Record<string, unknown>[] = [
    gh672ClosedPull({
      number: 793,
      branch: "feat/GH-793/backfill-resolved",
      title: "feat: resolved entry",
      mergedAt: "2026-12-23T12:00:00Z",
      headSha: harness.headSha,
      baseSha,
    }),
    gh672ClosedPull({
      number: 794,
      branch: "feat/GH-794/unresolved-head",
      title: "feat: unresolved head",
      mergedAt: "2026-12-23T13:00:00Z",
      headSha: "e".repeat(40),
      baseSha,
    }),
    gh672ClosedPull({
      number: 704,
      branch: "release/no-ref",
      title: "release without tracker ref",
      mergedAt: "2026-12-23T14:00:00Z",
      headSha: harness.headSha,
      baseSha,
    }),
    gh672ClosedPull({
      number: 799,
      branch: "feat/GH-799/too-old",
      title: "feat: before since",
      mergedAt: "2026-12-22T23:59:59Z",
      headSha: harness.headSha,
      baseSha,
    }),
  ];
  for (let index = items.length; index < count; index += 1) {
    items.push(
      gh672ClosedPull({
        number: 800 + index,
        branch: `release/filler-${String(index)}`,
        title: `chore: filler landing ${String(index)}`,
        mergedAt: "2026-12-23T15:00:00Z",
        headSha: harness.headSha,
        baseSha,
      }),
    );
  }
  return items;
};

const gh672OversizedClosedPulls = (): readonly Record<string, unknown>[] =>
  Array.from({ length: 100 }, (_, index) =>
    gh672ClosedPull({
      number: 1000 + index,
      branch: `release/filler-${String(index)}`,
      title: `chore: filler landing ${String(index)}`,
      mergedAt: "2026-12-23T10:00:00Z",
      headSha: "d".repeat(40),
      baseSha: "f".repeat(40),
    }),
  );

describe("GH-672 bounded archive discovery over the real GitHub CLI transport", () => {
  test("archive retry GH-546 discovers merged requests at per_page=25 and creates the annotated tag on the merged head", async () => {
    const guard = createNoNetworkGuard();
    const harness = createMergeProductionHarness({
      label: "gh672-archive-retry",
      transport: "gh-cli",
    });
    const provider = createFakeArchiveTagProvider();
    try {
      configureArchiveGitIdentity(harness.checkout);
      const baseSha = openGit(harness.checkout, ["rev-parse", MERGE_PROD_BASE]);
      const baseReply = harness.defaultReply;
      harness.setReply((url, request) => {
        if (url.includes("/pulls?") && url.includes("state=closed")) {
          return {
            status: 200,
            body: gh672RetryPage(harness, baseSha, requestedPageOf(url), requestedPerPageOf(url)),
          };
        }
        return provider.handle(url, request) ?? baseReply(url);
      });

      const run = await harness.run(["archive", "retry", "GH-546", "--json"]);
      expect(run.exitCode, `${run.stdout}\n${run.stderr}`).toBe(0);
      const data = envelopeOf(run).data ?? {};
      expect(data.outcome).toBe("created");
      expect(data.tagName).toBe(GH672_TAG);
      expect(data.targetSha).toBe(harness.headSha);
      const archive = (data.archive ?? {}) as Record<string, unknown>;
      expect(archive.outcome).toBe("created");
      expect(archive.tagName).toBe(GH672_TAG);
      expect(archive.targetSha).toBe(harness.headSha);
      expect(JSON.stringify(run.envelope ?? {})).not.toContain("provider.outage");

      const discoveryRequests = harness.transportRequests.filter((request) =>
        request.url.includes("state=closed"),
      );
      expect(discoveryRequests).toHaveLength(2);
      for (const request of discoveryRequests) {
        expect(request.url).toContain("state=closed");
        expect(request.url).toContain("sort=updated");
        expect(request.url).toContain("direction=desc");
        expect(request.url).toMatch(/[?&]per_page=25(?:&|$)/u);
      }
      expect(discoveryRequests.map((request) => requestedPageOf(request.url))).toEqual([1, 2]);
      const page25Bytes = Buffer.byteLength(
        JSON.stringify(gh672RetryPage(harness, baseSha, 1, 25)),
        "utf8",
      );
      expect(page25Bytes).toBeLessThan(GITHUB_CLI_MAX_OUTPUT_BYTES);

      expect(provider.tags.get(GH672_TAG)?.targetSha).toBe(harness.headSha);
      expect(provider.refPosts).toEqual([{ tagName: GH672_TAG, targetSha: harness.headSha }]);
      expect(provider.tagObjectPosts).toHaveLength(1);
      expect(provider.tagObjectPosts[0]).toMatchObject({
        tag: GH672_TAG,
        targetSha: harness.headSha,
        type: "commit",
      });
      expect(provider.tagObjectPosts[0]?.message).toBe(provider.tags.get(GH672_TAG)?.message);
      expect(harness.cliSpawns.length).toBeGreaterThan(0);
      for (const spawn of harness.cliSpawns) {
        expect(spawn.file).toBe("gh");
        expect(spawn.args[0]).toBe("api");
        expect(spawn.args).toContain("--include");
        expect(spawn.maxBuffer).toBe(GITHUB_CLI_MAX_OUTPUT_BYTES);
      }
      const discoverySpawn = harness.cliSpawns.find((spawn) =>
        spawn.args.some((arg) => arg.includes("state=closed")),
      );
      expect(discoverySpawn).toBeDefined();
      const hostIndex = discoverySpawn?.args.indexOf("--hostname") ?? -1;
      expect(hostIndex).toBeGreaterThanOrEqual(0);
      expect(discoverySpawn?.args[hostIndex + 1]).toBe("github.com");
      expect(guard.calls).toEqual([]);
    } finally {
      harness.dispose();
      guard.restore();
    }
  }, 30_000);

  test("archive retry refuses a different-target existing tag as tag-conflict without moving it", async () => {
    const guard = createNoNetworkGuard();
    const harness = createMergeProductionHarness({
      label: "gh672-archive-tag-conflict",
      transport: "gh-cli",
    });
    const provider = createFakeArchiveTagProvider();
    try {
      configureArchiveGitIdentity(harness.checkout);
      const baseSha = openGit(harness.checkout, ["rev-parse", MERGE_PROD_BASE]);
      const existingTarget = "a".repeat(40);
      const seeded = provider.seed(GH672_TAG, existingTarget, "Existing different-target tag");
      const baseReply = harness.defaultReply;
      harness.setReply((url, request) => {
        if (url.includes("/pulls?") && url.includes("state=closed")) {
          return {
            status: 200,
            body: gh672RetryPage(harness, baseSha, requestedPageOf(url), requestedPerPageOf(url)),
          };
        }
        return provider.handle(url, request) ?? baseReply(url);
      });

      const run = await harness.run(["archive", "retry", "GH-546", "--json"]);
      expect(run.exitCode, `${run.stdout}\n${run.stderr}`).toBe(0);
      const data = envelopeOf(run).data ?? {};
      expect(data.outcome).toBe("refused");
      expect(data.reason).toBe("tag-conflict");
      expect(data.tagName).toBe(GH672_TAG);
      expect(provider.tags.get(GH672_TAG)?.tagObjectSha).toBe(seeded.tagObjectSha);
      expect(provider.tags.get(GH672_TAG)?.targetSha).toBe(existingTarget);
      expect(provider.refPosts).toEqual([]);
      expect(provider.tagObjects.size).toBe(1);
      expect(JSON.stringify(run.envelope ?? {})).not.toContain("provider.outage");
      expect(
        harness.transportRequests
          .filter((request) => request.url.includes("state=closed"))
          .every((request) => /[?&]per_page=25(?:&|$)/u.test(request.url)),
      ).toBe(true);
      expect(guard.calls).toEqual([]);
    } finally {
      harness.dispose();
      guard.restore();
    }
  }, 30_000);

  test("archive backfill --since 2026-12-23 plans dry-run and --apply creates only resolved parsed in-range tags", async () => {
    const guard = createNoNetworkGuard();
    const harness = createMergeProductionHarness({
      label: "gh672-archive-backfill",
      transport: "gh-cli",
    });
    const provider = createFakeArchiveTagProvider();
    try {
      configureArchiveGitIdentity(harness.checkout);
      const baseSha = openGit(harness.checkout, ["rev-parse", MERGE_PROD_BASE]);
      const baseReply = harness.defaultReply;
      harness.setReply((url, request) => {
        if (url.includes("/pulls?") && url.includes("state=closed")) {
          return {
            status: 200,
            body: gh672BackfillPage(
              harness,
              baseSha,
              requestedPageOf(url),
              requestedPerPageOf(url),
            ),
          };
        }
        return provider.handle(url, request) ?? baseReply(url);
      });

      const dry = await harness.run(["archive", "backfill", "--since", "2026-12-23", "--json"]);
      expect(dry.exitCode, `${dry.stdout}\n${dry.stderr}`).toBe(0);
      const dryData = envelopeOf(dry).data ?? {};
      expect(dryData.since).toBe(GH672_SINCE);
      expect(dryData.apply).toBe(false);
      expect(dryData.truncated).toBe(false);
      const dryEntries = (Array.isArray(dryData.entries) ? dryData.entries : []) as Record<
        string,
        unknown
      >[];
      expect(dryEntries.find((entry) => entry.changeRef === "GH-793")).toMatchObject({
        outcome: "planned",
        tagName: "archive/2026-12-23/GH-793",
        targetSha: harness.headSha,
      });
      expect(dryEntries.find((entry) => entry.changeRef === "GH-794")).toMatchObject({
        outcome: "skipped",
        reason: "unresolved-head",
      });
      expect(dryEntries.some((entry) => entry.changeRef === "GH-799")).toBe(false);
      expect(dryEntries.some((entry) => entry.reason === "unparseable-ref")).toBe(true);
      expect(JSON.stringify(dry.envelope ?? {})).not.toContain("provider.outage");
      expect(provider.tagObjects.size).toBe(0);
      expect(provider.refPosts).toHaveLength(0);
      const dryDiscovery = harness.transportRequests.filter((request) =>
        request.url.includes("state=closed"),
      );
      expect(dryDiscovery.length).toBeGreaterThanOrEqual(2);
      for (const request of dryDiscovery) {
        expect(request.url).toMatch(/[?&]per_page=25(?:&|$)/u);
      }

      const apply = await harness.run([
        "archive",
        "backfill",
        "--since",
        "2026-12-23",
        "--apply",
        "--json",
      ]);
      expect(apply.exitCode, `${apply.stdout}\n${apply.stderr}`).toBe(0);
      const applyData = envelopeOf(apply).data ?? {};
      expect(applyData.apply).toBe(true);
      const applyEntries = (Array.isArray(applyData.entries) ? applyData.entries : []) as Record<
        string,
        unknown
      >[];
      expect(applyEntries.find((entry) => entry.changeRef === "GH-793")).toMatchObject({
        outcome: "created",
        tagName: "archive/2026-12-23/GH-793",
        targetSha: harness.headSha,
      });
      expect(applyEntries.find((entry) => entry.changeRef === "GH-794")).toMatchObject({
        outcome: "skipped",
        reason: "unresolved-head",
      });
      expect(applyEntries.some((entry) => entry.changeRef === "GH-799")).toBe(false);
      expect(JSON.stringify(apply.envelope ?? {})).not.toContain("provider.outage");
      expect(provider.refPosts).toEqual([
        { tagName: "archive/2026-12-23/GH-793", targetSha: harness.headSha },
      ]);
      expect(provider.tagObjects.size).toBe(1);
      expect(provider.tagObjectPosts).toHaveLength(1);
      expect(provider.tagObjectPosts[0]).toMatchObject({
        tag: "archive/2026-12-23/GH-793",
        targetSha: harness.headSha,
        type: "commit",
      });
      expect(provider.tags.get("archive/2026-12-23/GH-793")?.targetSha).toBe(harness.headSha);
      expect(provider.tags.has("archive/2026-12-23/GH-794")).toBe(false);
      expect(provider.tags.has("archive/2026-12-23/GH-799")).toBe(false);
      for (const request of harness.transportRequests.filter((entry) =>
        entry.url.includes("state=closed"),
      )) {
        expect(request.url).toMatch(/[?&]per_page=25(?:&|$)/u);
      }
      expect(guard.calls).toEqual([]);
    } finally {
      harness.dispose();
      guard.restore();
    }
  }, 60_000);

  test("over-cap transport output and malformed closed-pull payloads fail closed as provider.payload.invalid with zero tag writes", async () => {
    const guard = createNoNetworkGuard();
    const oversized = gh672OversizedClosedPulls();
    expect(Buffer.byteLength(JSON.stringify(oversized), "utf8")).toBeGreaterThan(
      GITHUB_CLI_MAX_OUTPUT_BYTES,
    );
    const arms: readonly {
      readonly label: string;
      readonly argv: readonly string[];
      readonly reply: (url: string) => MergeProviderReply | undefined;
    }[] = [
      {
        label: "gh672-over-cap-retry",
        argv: ["archive", "retry", "GH-546", "--json"],
        reply: (url) =>
          url.includes("/pulls?") && url.includes("state=closed")
            ? { status: 200, body: oversized }
            : undefined,
      },
      {
        label: "gh672-over-cap-backfill",
        argv: ["archive", "backfill", "--since", "2026-12-23", "--json"],
        reply: (url) =>
          url.includes("/pulls?") && url.includes("state=closed")
            ? { status: 200, body: oversized }
            : undefined,
      },
      {
        label: "gh672-malformed-non-array-retry",
        argv: ["archive", "retry", "GH-546", "--json"],
        reply: (url) =>
          url.includes("/pulls?") && url.includes("state=closed")
            ? { status: 200, body: { not: "an array" } }
            : undefined,
      },
      {
        label: "gh672-malformed-non-object-backfill",
        argv: ["archive", "backfill", "--since", "2026-12-23", "--json"],
        reply: (url) =>
          url.includes("/pulls?") && url.includes("state=closed")
            ? { status: 200, body: [42] }
            : undefined,
      },
    ];
    try {
      for (const arm of arms) {
        const harness = createMergeProductionHarness({
          label: arm.label,
          transport: "gh-cli",
        });
        const provider = createFakeArchiveTagProvider();
        try {
          configureArchiveGitIdentity(harness.checkout);
          const baseReply = harness.defaultReply;
          harness.setReply((url, request) => {
            const handled = arm.reply(url);
            if (handled !== undefined) return handled;
            return provider.handle(url, request) ?? baseReply(url);
          });
          const run = await harness.run(arm.argv);
          expect(run.exitCode, `${arm.label}: ${run.stdout}\n${run.stderr}`).toBe(2);
          const error = envelopeOf(run).error ?? {};
          expect(error.code, arm.label).toBe("provider.payload.invalid");
          expect(error.code, arm.label).not.toBe("provider.outage");
          expect(provider.tags.size, arm.label).toBe(0);
          expect(provider.refPosts, arm.label).toEqual([]);
          expect(provider.tagObjects.size, arm.label).toBe(0);
          expect(
            harness.transportRequests.filter((request) => request.url.includes("/git/")),
            arm.label,
          ).toEqual([]);
        } finally {
          harness.dispose();
        }
      }
      expect(ERROR_TABLE.some((entry) => entry.code === "provider.payload.invalid")).toBe(false);
      expect(guard.calls).toEqual([]);
    } finally {
      guard.restore();
    }
  }, 60_000);

  test("auth, credential and declared outage classification stays unchanged with zero tag writes", async () => {
    const guard = createNoNetworkGuard();
    try {
      for (const status of [401, 403] as const) {
        const harness = createMergeProductionHarness({
          label: `gh672-auth-${String(status)}`,
          transport: "gh-cli",
        });
        const provider = createFakeArchiveTagProvider();
        try {
          configureArchiveGitIdentity(harness.checkout);
          const baseReply = harness.defaultReply;
          harness.setReply((url, request) => {
            if (url.includes("/pulls?") && url.includes("state=closed")) {
              return { status, body: { message: "Bad credentials" } };
            }
            return provider.handle(url, request) ?? baseReply(url);
          });
          const argv =
            status === 401
              ? ["archive", "retry", "GH-546", "--json"]
              : ["archive", "backfill", "--since", "2026-12-23", "--json"];
          const run = await harness.run(argv);
          expect(run.exitCode).toBe(exitOf("provider.auth.rejected"));
          expect(envelopeOf(run).error?.code).toBe("provider.auth.rejected");
          expect(provider.tags.size).toBe(0);
          expect(provider.refPosts).toEqual([]);
          expect(provider.tagObjects.size).toBe(0);
        } finally {
          harness.dispose();
        }
      }

      const missingHarness = createMergeProductionHarness({
        label: "gh672-credential-missing",
        transport: "gh-cli",
        credential: "missing",
      });
      try {
        for (const argv of [
          ["archive", "retry", "GH-546", "--json"],
          ["archive", "backfill", "--since", "2026-12-23", "--json"],
        ]) {
          const run = await missingHarness.run(argv);
          expect(run.exitCode).toBe(exitOf("config.credential.missing"));
          expect(envelopeOf(run).error?.code).toBe("config.credential.missing");
        }
      } finally {
        missingHarness.dispose();
      }

      const outageHarness = createMergeProductionHarness({
        label: "gh672-outage",
        transport: "gh-cli",
      });
      const outageProvider = createFakeArchiveTagProvider();
      try {
        configureArchiveGitIdentity(outageHarness.checkout);
        const baseReply = outageHarness.defaultReply;
        outageHarness.setReply((url, request) => {
          if (url.includes("/pulls?") && url.includes("state=closed")) {
            return { status: 503, body: { message: "Service Unavailable" } };
          }
          return outageProvider.handle(url, request) ?? baseReply(url);
        });
        for (const argv of [
          ["archive", "retry", "GH-546", "--json"],
          ["archive", "backfill", "--since", "2026-12-23", "--json"],
        ]) {
          const run = await outageHarness.run(argv);
          expect(run.exitCode).toBe(exitOf("provider.outage"));
          expect(envelopeOf(run).error?.code).toBe("provider.outage");
        }
        expect(outageProvider.tags.size).toBe(0);
        expect(outageProvider.refPosts).toEqual([]);
        expect(outageProvider.tagObjects.size).toBe(0);
      } finally {
        outageHarness.dispose();
      }
      expect(guard.calls).toEqual([]);
    } finally {
      guard.restore();
    }
  }, 60_000);

  test("archive retry repeat reports already-present with no second tag object or ref write", async () => {
    const guard = createNoNetworkGuard();
    const harness = createMergeProductionHarness({
      label: "gh677-archive-repeat",
      transport: "gh-cli",
    });
    const provider = createFakeArchiveTagProvider();
    try {
      configureArchiveGitIdentity(harness.checkout);
      const baseSha = openGit(harness.checkout, ["rev-parse", MERGE_PROD_BASE]);
      const baseReply = harness.defaultReply;
      harness.setReply((url, request) => {
        if (url.includes("/pulls?") && url.includes("state=closed")) {
          return {
            status: 200,
            body: gh672RetryPage(harness, baseSha, requestedPageOf(url), requestedPerPageOf(url)),
          };
        }
        return provider.handle(url, request) ?? baseReply(url);
      });

      const first = await harness.run(["archive", "retry", "GH-546", "--json"]);
      expect(first.exitCode, `${first.stdout}\n${first.stderr}`).toBe(0);
      expect(envelopeOf(first).data?.outcome).toBe("created");
      expect(provider.refPosts).toHaveLength(1);
      expect(provider.tagObjectPosts).toHaveLength(1);

      const second = await harness.run(["archive", "retry", "GH-546", "--json"]);
      expect(second.exitCode, `${second.stdout}\n${second.stderr}`).toBe(0);
      const secondData = envelopeOf(second).data ?? {};
      expect(secondData.outcome).toBe("already-present");
      expect(secondData.tagName).toBe(GH672_TAG);
      expect(secondData.targetSha).toBe(harness.headSha);
      expect(provider.refPosts).toHaveLength(1);
      expect(provider.tagObjectPosts).toHaveLength(1);
      expect(provider.tagObjects.size).toBe(1);
      expect(guard.calls).toEqual([]);
    } finally {
      harness.dispose();
      guard.restore();
    }
  }, 30_000);

  test("archive retry fails closed on tag-create 422/4xx, auth rejection, failed read-back and mismatched read-back message with no success claim", async () => {
    const guard = createNoNetworkGuard();
    try {
      const arms: readonly {
        readonly label: string;
        readonly configure: (provider: FakeArchiveTagProvider) => void;
        readonly expectedCode: string;
        readonly writesTag: boolean;
      }[] = [
        {
          label: "create-400",
          configure: (provider) => {
            provider.tagCreateStatus = 400;
          },
          expectedCode: "provider.outage",
          writesTag: false,
        },
        {
          label: "create-404",
          configure: (provider) => {
            provider.tagCreateStatus = 404;
          },
          expectedCode: "provider.outage",
          writesTag: false,
        },
        {
          label: "create-422",
          configure: (provider) => {
            provider.tagCreateStatus = 422;
          },
          expectedCode: "provider.outage",
          writesTag: false,
        },
        {
          label: "create-401",
          configure: (provider) => {
            provider.tagCreateStatus = 401;
          },
          expectedCode: "provider.auth.rejected",
          writesTag: false,
        },
        {
          label: "create-403",
          configure: (provider) => {
            provider.tagCreateStatus = 403;
          },
          expectedCode: "provider.auth.rejected",
          writesTag: false,
        },
        {
          label: "read-back-failure",
          configure: (provider) => {
            provider.failReadBack = true;
          },
          expectedCode: "provider.outage",
          writesTag: false,
        },
        {
          label: "message-mismatch",
          configure: (provider) => {
            provider.readBackMessageOverride = "A different archive message";
          },
          expectedCode: "provider.payload.invalid",
          writesTag: true,
        },
      ];
      for (const arm of arms) {
        const harness = createMergeProductionHarness({
          label: `gh677-${arm.label}`,
          transport: "gh-cli",
        });
        const provider = createFakeArchiveTagProvider();
        try {
          configureArchiveGitIdentity(harness.checkout);
          const baseSha = openGit(harness.checkout, ["rev-parse", MERGE_PROD_BASE]);
          arm.configure(provider);
          const baseReply = harness.defaultReply;
          harness.setReply((url, request) => {
            if (url.includes("/pulls?") && url.includes("state=closed")) {
              return {
                status: 200,
                body: gh672RetryPage(
                  harness,
                  baseSha,
                  requestedPageOf(url),
                  requestedPerPageOf(url),
                ),
              };
            }
            return provider.handle(url, request) ?? baseReply(url);
          });
          const run = await harness.run(["archive", "retry", "GH-546", "--json"]);
          const expectedExit =
            arm.expectedCode === "provider.payload.invalid" ? 2 : exitOf(arm.expectedCode);
          expect(run.exitCode, `${arm.label}: ${run.stdout}\n${run.stderr}`).toBe(expectedExit);
          expect(envelopeOf(run).error?.code, arm.label).toBe(arm.expectedCode);
          expect(envelopeOf(run).data?.outcome, arm.label).not.toBe("created");
          if (!arm.writesTag) {
            expect(provider.refPosts, arm.label).toEqual([]);
            expect(provider.tagObjects.size, arm.label).toBe(0);
            expect(provider.tagObjectPosts, arm.label).toHaveLength(0);
          } else {
            expect(provider.tagObjectPosts, arm.label).toHaveLength(1);
            expect(provider.tagObjects.size, arm.label).toBe(1);
          }
        } finally {
          harness.dispose();
        }
      }
      expect(guard.calls).toEqual([]);
    } finally {
      guard.restore();
    }
  }, 90_000);

  test("archive backfill --apply reports a refused entry with no ref write when tag-create fails", async () => {
    const guard = createNoNetworkGuard();
    try {
      const arms: readonly {
        readonly status: number;
        readonly expectedReason: string;
      }[] = [
        { status: 422, expectedReason: "tag-failed:provider.outage" },
        { status: 401, expectedReason: "tag-failed:provider.auth.rejected" },
      ];
      for (const arm of arms) {
        const harness = createMergeProductionHarness({
          label: `gh677-backfill-create-${String(arm.status)}`,
          transport: "gh-cli",
        });
        const provider = createFakeArchiveTagProvider();
        provider.tagCreateStatus = arm.status;
        try {
          configureArchiveGitIdentity(harness.checkout);
          const baseSha = openGit(harness.checkout, ["rev-parse", MERGE_PROD_BASE]);
          const baseReply = harness.defaultReply;
          harness.setReply((url, request) => {
            if (url.includes("/pulls?") && url.includes("state=closed")) {
              return {
                status: 200,
                body: gh672BackfillPage(
                  harness,
                  baseSha,
                  requestedPageOf(url),
                  requestedPerPageOf(url),
                ),
              };
            }
            return provider.handle(url, request) ?? baseReply(url);
          });
          const apply = await harness.run([
            "archive",
            "backfill",
            "--since",
            "2026-12-23",
            "--apply",
            "--json",
          ]);
          expect(apply.exitCode, `${apply.stdout}\n${apply.stderr}`).toBe(0);
          const applyData = envelopeOf(apply).data ?? {};
          const entries = (Array.isArray(applyData.entries) ? applyData.entries : []) as Record<
            string,
            unknown
          >[];
          expect(entries.find((entry) => entry.changeRef === "GH-793")).toMatchObject({
            outcome: "refused",
            reason: arm.expectedReason,
          });
          expect(provider.refPosts).toEqual([]);
          expect(provider.tagObjects.size).toBe(0);
          expect(provider.tagObjectPosts).toHaveLength(0);
          expect(entries.some((entry) => entry.outcome === "created")).toBe(false);
        } finally {
          harness.dispose();
        }
      }
      expect(guard.calls).toEqual([]);
    } finally {
      guard.restore();
    }
  }, 60_000);
});

/* ------------------------------------------------------------------------- */
/* GH-659 — recorded-timestamp merge timing projection (PROOF-08).           */
/* ------------------------------------------------------------------------- */

const MERGE_TIMING_FOLDER = "doc/changes/2026-11/2026-11-18--GH-293--engine-first-operations";

const seedMergeCapsulePr = (harness: MergeProductionHarness, occurredAt: string): void => {
  const folder = join(harness.checkout, MERGE_TIMING_FOLDER);
  mkdirSync(folder, { recursive: true });
  const lines = [
    {
      schemaId: "delivery.capsule.event.v5",
      sequence: 1,
      eventKey: "gh659-merge-timing-1",
      workItemRef: MERGE_PROD_REF,
      runId: "gh659-merge-timing",
      kind: "capsule.opened",
      writer: "contract",
      occurredAt: "2026-11-18T07:00:00.000Z",
      payload: { contractVersion: "delivery.capsule.v1", workItemRef: MERGE_PROD_REF },
    },
    {
      schemaId: "delivery.capsule.event.v5",
      sequence: 2,
      eventKey: "gh659-merge-timing-2",
      workItemRef: MERGE_PROD_REF,
      runId: "gh659-merge-timing",
      kind: "phase.transition",
      writer: "phase",
      occurredAt,
      payload: { phaseId: "pr", operation: "complete", outcome: "landed" },
    },
  ];
  writeFileSync(
    join(folder, "events.jsonl"),
    `${lines.map((line) => JSON.stringify(line)).join("\n")}\n`,
    "utf8",
  );
};

const seedMergeLanePush = (harness: MergeProductionHarness, recordedAt: string): void => {
  const appended = appendDispatchLanePush(harness.store, `gh659-merge-push-${recordedAt}`, {
    schema: DISPATCH_LANE_PUSH_PAYLOAD_SCHEMA,
    ref: MERGE_PROD_REF,
    repository: MERGE_PROD_REPOSITORY,
    branch: MERGE_PROD_BRANCH,
    head: harness.headSha,
    verdict: "pushed",
    recordedAt,
  });
  if (!appended.ok) throw new Error(`merge timing push seed refused: ${appended.error.code}`);
};

describe("GH-659 recorded-timestamp merge timing", () => {
  test("a merged report carries three separate measured durations anchored at the newest pre-PR lane-push", async () => {
    const guard = createNoNetworkGuard();
    const harness = createMergeProductionHarness({
      label: "gh659-merge-timing",
      clockIso: () => "2026-11-18T10:00:00.000Z",
    });
    try {
      seedMergeCapsulePr(harness, "2026-11-18T09:00:00.000Z");
      seedMergeLanePush(harness, "2026-11-18T08:00:00.000Z");
      seedMergeLanePush(harness, "2026-11-18T09:30:00.000Z");
      const dry = await harness.run(["merge", MERGE_PROD_REF, "--dry-run", "--json"]);
      expect(dry.exitCode, dry.stderr).toBe(0);
      harness.setClock(() => "2026-11-18T10:10:00.000Z");
      const live = await harness.run(["merge", MERGE_PROD_REF, "--json"]);
      expect(live.exitCode, live.stderr).toBe(0);
      const data = envelopeOf(live).data;
      expect(data?.result).toBe("merged");
      const timing = data?.timing as Record<string, unknown>;
      expect(timing.recorded).toEqual({
        publicationRecordedAt: "2026-11-18T08:00:00.000Z",
        prCreationRecordedAt: "2026-11-18T09:00:00.000Z",
        ciTerminalRecordedAt: "2026-11-18T10:00:00.000Z",
        mergeRecordedAt: "2026-11-18T10:10:00.000Z",
      });
      expect(timing.publicationToPrCreation).toEqual({
        status: "measured",
        fromRecordedAt: "2026-11-18T08:00:00.000Z",
        toRecordedAt: "2026-11-18T09:00:00.000Z",
        durationMs: 3_600_000,
      });
      expect(timing.ciExecution).toEqual({
        status: "measured",
        fromRecordedAt: "2026-11-18T09:00:00.000Z",
        toRecordedAt: "2026-11-18T10:00:00.000Z",
        durationMs: 3_600_000,
      });
      expect(timing.terminalCiToMerge).toEqual({
        status: "measured",
        fromRecordedAt: "2026-11-18T10:00:00.000Z",
        toRecordedAt: "2026-11-18T10:10:00.000Z",
        durationMs: 600_000,
      });
      // The merged report still carries the delivered merge facts.
      expect(
        harness.transportRequests.filter((request) => request.url.endsWith("/merge")),
      ).toHaveLength(1);
      expect(guard.calls).toEqual([]);
    } finally {
      harness.dispose();
      guard.restore();
    }
  }, 30_000);

  test("an absent pre-PR publication or missing PR recording yields an absent duration, never zero", async () => {
    const guard = createNoNetworkGuard();
    const absentPublication = createMergeProductionHarness({
      label: "gh659-merge-timing-absent-pub",
      clockIso: () => "2026-11-18T10:00:00.000Z",
    });
    const missingPr = createMergeProductionHarness({
      label: "gh659-merge-timing-missing-pr",
      clockIso: () => "2026-11-18T10:00:00.000Z",
    });
    try {
      seedMergeCapsulePr(absentPublication, "2026-11-18T09:00:00.000Z");
      // Only a newer post-PR push exists: publication is absent missing-event.
      seedMergeLanePush(absentPublication, "2026-11-18T09:30:00.000Z");
      const dryAbsent = await absentPublication.run([
        "merge",
        MERGE_PROD_REF,
        "--dry-run",
        "--json",
      ]);
      expect(dryAbsent.exitCode, dryAbsent.stderr).toBe(0);
      absentPublication.setClock(() => "2026-11-18T10:10:00.000Z");
      const liveAbsent = await absentPublication.run(["merge", MERGE_PROD_REF, "--json"]);
      expect(liveAbsent.exitCode, liveAbsent.stderr).toBe(0);
      const absentTiming = envelopeOf(liveAbsent).data?.timing as Record<string, unknown>;
      expect(absentTiming.publicationToPrCreation).toEqual({
        status: "absent",
        reason: "missing-event",
      });
      expect(
        "durationMs" in (absentTiming.publicationToPrCreation as Record<string, unknown>),
      ).toBe(false);
      expect(absentTiming.ciExecution).toMatchObject({ status: "measured", durationMs: 3_600_000 });
      expect(absentTiming.terminalCiToMerge).toMatchObject({
        status: "measured",
        durationMs: 600_000,
      });

      // No capsule PR-complete recording: both publication and CI execution are absent.
      seedMergeLanePush(missingPr, "2026-11-18T08:00:00.000Z");
      const dryMissing = await missingPr.run(["merge", MERGE_PROD_REF, "--dry-run", "--json"]);
      expect(dryMissing.exitCode, dryMissing.stderr).toBe(0);
      missingPr.setClock(() => "2026-11-18T10:10:00.000Z");
      const liveMissing = await missingPr.run(["merge", MERGE_PROD_REF, "--json"]);
      expect(liveMissing.exitCode, liveMissing.stderr).toBe(0);
      const missingTiming = envelopeOf(liveMissing).data?.timing as Record<string, unknown>;
      expect(missingTiming.publicationToPrCreation).toEqual({
        status: "absent",
        reason: "missing-event",
      });
      expect(missingTiming.ciExecution).toEqual({ status: "absent", reason: "missing-event" });
      expect("durationMs" in (missingTiming.ciExecution as Record<string, unknown>)).toBe(false);
      expect(guard.calls).toEqual([]);
    } finally {
      absentPublication.dispose();
      missingPr.dispose();
      guard.restore();
    }
  }, 30_000);
});

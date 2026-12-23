/**
 * The binding in-process merge harness (test plan §4.1, §4.2).
 *
 * Every provider reader records invocation count and order; the git seam
 * records every operation; the state store is a real temp `delivery.state.v1`
 * ledger; the clock, run id, brand, configuration, and owner principal are
 * injected. No suite reaches the network or the live state directory.
 */
import { rmSync } from "node:fs";
import {
  createMergeCommandDefinition,
  type MergeCommandRuntime,
  type MergeConfigRead,
} from "../../../packages/cli/src/commands/merge";
import { type CliDependencies, runCli } from "../../../packages/cli/src/index";
import type { MergeDeliveryRequestInput } from "../../../packages/core/src/contracts/index";
import {
  type ArchiveOutcomeKind,
  type ArchiveTagInput,
  type ArchiveTagResult,
  type CommitSafetyFinding,
  type DeliveryRequest,
  MERGE_GATE_VERIFICATION_SCHEMA,
  MERGE_TRANSACTION_SCHEMA,
  MERGE_WAIVER_SCHEMA,
  type MergeGateEntry,
  type MergeGateVerificationRecord,
  type MergeTransactionRecord,
  type MergeWaiverRecord,
  OWNER_GATE_SLA_POLICY,
  type OwnerGateSlaPolicy,
  type PipelineRun,
  type WorkItem,
} from "../../../packages/core/src/contracts/index";
import type { MergeContractMetadataRead } from "../../../packages/core/src/domain/merge-contract-metadata";
import type { MergeEffectiveGateSet } from "../../../packages/core/src/domain/merge-gate-set";
import { resolveMergeGateSet } from "../../../packages/core/src/domain/merge-gate-set";
import type {
  ArchiveLandingFacts,
  ArchiveTagTagger,
} from "../../../packages/core/src/domain/archive";
import type {
  MergeArchiveConfig,
  MergeLandResult,
  MergeTransactionPorts,
} from "../../../packages/core/src/domain/merge-transaction";
import {
  appendMergeGateVerification,
  appendMergeTransaction,
  appendMergeWaiver,
  createSingleStateStore,
  readMergeGateVerifications,
  readMergeTransactions,
  readMergeWaivers,
} from "../../../packages/core/src/state/index";
import { bufferSink, SYNTHETIC_BRAND } from "../../golden/helpers";
import { createTestEdge, makeIdentity, makeTempRoot, type TestEdge } from "../state/harness";

export const MERGE_REF = "GH-301";
export const MERGE_RUN_ID = "run-merge-fixture";
export const MERGE_CLOCK_ISO = "2026-11-06T12:00:00Z";
export const MERGE_CLOCK_MS = Date.parse(MERGE_CLOCK_ISO);
export const MERGE_HEAD = "9f21c0e1a2b3c4d5e6f708192a3b4c5d6e7f8091";
export const MERGE_BASE = "main-tools";
/** The provider's merge commit in the default fixture landing. */
export const MERGE_LANDING_SHA = "b1b2c3d4e5f60718293a4b5c6d7e8f9012345678";

export type ProviderRead<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly code: string };

export type CheckRunPage = {
  readonly items: readonly PipelineRun[];
  readonly pageItemCount: number;
  readonly sha?: string;
};

export type MergeGitFacts = {
  head: () => Promise<string | undefined>;
  isContained: (sha: string, ref: string) => Promise<boolean | "failed">;
  refresh: (input: {
    branch: string;
    baseRef: string;
  }) => Promise<
    | { readonly outcome: "conflicted"; readonly paths: readonly string[] }
    | { readonly outcome: "succeeded"; readonly oldSha: string; readonly newSha: string }
    | { readonly outcome: "failed"; readonly code: string }
  >;
  land: (input: { branch: string; baseRef: string; message: string }) => Promise<
    | {
        readonly ok: true;
        readonly squashSha: string;
        readonly requestState: string;
        readonly containedOnBase: boolean | "failed";
      }
    | { readonly ok: false; readonly code: string }
  >;
  deleteBranch: (input: { branch: string }) => Promise<"ok" | "failed">;
  /** Return the local checkout to the base ref (recorded so tests can assert it). */
  restoreCheckout: (baseRef: string) => Promise<"ok" | "failed">;
};

export type FakeGitOptions = {
  readonly head?: string;
  readonly contained?: boolean | "failed" | (() => boolean | "failed");
  readonly refresh?: Awaited<ReturnType<MergeGitFacts["refresh"]>>;
  readonly land?: Awaited<ReturnType<MergeGitFacts["land"]>>;
  readonly delete?: "ok" | "failed";
};

/** One recording fake git seam. */
export const createFakeGit = (
  options: FakeGitOptions = {},
): MergeGitFacts & {
  readonly operations: string[];
} => {
  const operations: string[] = [];
  return {
    operations,
    head: async () => {
      operations.push("read-head");
      return options.head ?? MERGE_HEAD;
    },
    isContained: async () => {
      operations.push("read-base-containment");
      return typeof options.contained === "function"
        ? options.contained()
        : (options.contained ?? true);
    },
    refresh: async (input) => {
      operations.push(`rebase-refresh:${input.branch}`);
      return (
        options.refresh ?? {
          outcome: "succeeded",
          oldSha: MERGE_HEAD,
          newSha: "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678",
        }
      );
    },
    land: async (input) => {
      operations.push(`squash-land:${input.branch}`);
      return (
        options.land ?? {
          ok: true,
          squashSha: "b1b2c3d4e5f60718293a4b5c6d7e8f9012345678",
          requestState: "merged",
          containedOnBase: true,
        }
      );
    },
    deleteBranch: async (input) => {
      operations.push(`delete-branch:${input.branch}`);
      return options.delete ?? "ok";
    },
    restoreCheckout: async (baseRef) => {
      operations.push(`checkout-base:${baseRef}`);
      return "ok";
    },
  };
};

/** The injectable harness configuration. */
export type MergeHarnessOptions = {
  readonly ref?: string;
  readonly gateSet?: unknown;
  readonly gateSetOverride?: MergeEffectiveGateSet;
  readonly freshnessSeconds?: number;
  readonly policy?: OwnerGateSlaPolicy;
  readonly ownerPrincipal?: string | undefined;
  readonly branch?: string;
  readonly baseRef?: string;
  readonly workItem?: WorkItem | { readonly fault: string };
  readonly checkRuns?: CheckRunPage | { readonly fault: string };
  readonly request?: DeliveryRequest | { readonly fault: string };
  /**
   * The bounded open-request list page the change-branch resolution reads
   * first (GH-366 F-1). Default: one open page carrying the request fixture,
   * unsaturated.
   */
  readonly openRequests?:
    | { readonly items: readonly DeliveryRequest[]; readonly saturated?: boolean }
    | { readonly fault: string };
  /**
   * The delivered merged-request read outcome for the convergence attempt,
   * with its additive matched-identities member. Default: the empty
   * matched-identity set (the page was read and matched nothing).
   */
  readonly mergedRequest?:
    | {
        readonly observation: "observed";
        readonly request: DeliveryRequest;
        readonly matchedIdentities?: readonly string[];
      }
    | { readonly observation: "unavailable"; readonly matchedIdentities?: readonly string[] }
    | { readonly observation: "invalid"; readonly detail: string };
  /**
   * The delivered CI-workflow read the battery's `ci-green` gate uses (F-2).
   * Default: a healthy read declaring the check-run page's own pipelines, so
   * the derived required set is green on the default page.
   */
  readonly ciWorkflow?:
    | { readonly outcome: "read"; readonly names: readonly string[] }
    | { readonly outcome: "failed" | "absent"; readonly names?: undefined };
  /**
   * The change record the bounded local read observes at a candidate head,
   * keyed by the head SHA (the default answers for any head). `declaration` is
   * the parsed `branch` value; `missing` plants a record-missing head.
   */
  readonly recordsAtHead?: Record<
    string,
    { readonly declaration?: string; readonly path?: string } | { readonly missing: true }
  >;
  /**
   * The change-contract read at the verified head (GH-496). Absent is the
   * compatibility path: no record at the head, today's subject and message.
   */
  readonly contractAtHead?:
    | MergeContractMetadataRead
    | ((headSha: string) => MergeContractMetadataRead | Promise<MergeContractMetadataRead>);
  readonly git?: MergeGitFacts;
  /** The adapter's declared landing gap (`undefined` = supported). */
  readonly landingGap?: "adapter-not-implemented" | "provider-unsupported" | "plan-restriction";
  /**
   * The provider-side landing outcome: one fixed outcome, or a factory called
   * once per landing attempt with the canonical landing input. Default: the
   * provider performed the squash landing and asserted the request merged.
   */
  readonly landing?:
    | MergeLandResult
    | ((input: MergeDeliveryRequestInput) => MergeLandResult | Promise<MergeLandResult>);
  readonly nowIso?: () => string;
  readonly nowMs?: () => number;
  readonly configFailure?: { readonly code: string; readonly detail?: string };
  readonly appendVerificationFault?: string;
  readonly appendWaiverFault?: string;
  readonly appendTransactionFault?: string;
  readonly auditIdentity?: { readonly kind: "claimed"; readonly value: string };
  /** The recorded ci-green failure hook (GH-568 API-07); absent leaves it unwired. */
  readonly afterRecordedCiGreenFailure?: MergeTransactionPorts["afterRecordedCiGreenFailure"];
  /** GH-568 AC-05: the explicit ci-green waiver classifier read. */
  readonly readCiFailureEvidence?: MergeTransactionPorts["readCiFailureEvidence"];
  /** GH-568 AC-06: the fix-ticket listing capability gap, when unsupported. */
  readonly readFixTicketListingGap?: MergeTransactionPorts["readFixTicketListingGap"];
  /** GH-568 AC-06: the one bounded fix-ticket listing comment writer. */
  readonly writeFixTicketListing?: MergeTransactionPorts["writeFixTicketListing"];
  /** GH-546: the resolved archive configuration; default enabled, unsigned. */
  readonly archive?: MergeArchiveConfig;
  /** GH-546: branch-commit secret findings the scanner returns; default none. */
  readonly archiveFindings?: readonly CommitSafetyFinding[];
  /** GH-546: overrides for the archive ports (defaults model a created tag). */
  readonly scanBranchCommits?: MergeTransactionPorts["scanBranchCommits"];
  readonly archiveTag?: MergeTransactionPorts["archiveTag"];
  readonly readArchiveTagNames?: MergeTransactionPorts["readArchiveTagNames"];
  readonly readArchiveTagger?: MergeTransactionPorts["readArchiveTagger"];
  readonly signArchiveTag?: MergeTransactionPorts["signArchiveTag"];
  readonly appendArchiveEvent?: MergeTransactionPorts["appendArchiveEvent"];
  readonly publishOwnerBlocker?: MergeTransactionPorts["publishOwnerBlocker"];
};

/** One harness handle. */
export type MergeHarness = {
  readonly ref: string;
  readonly store: ReturnType<typeof createSingleStateStore>;
  readonly identity: ReturnType<typeof makeIdentity>;
  readonly edge: TestEdge;
  readonly runtime: MergeCommandRuntime;
  readonly counts: {
    workItem: number;
    checkRuns: number;
    requestDetail: number;
    verification: number;
    landing: number;
    nowIso: number;
    nowMs: number;
    /** The bounded open-list read the resolution performs first. */
    openRequests: number;
    /** The delivered merged-request read on a convergence attempt. */
    mergedRequest: number;
    /** The bounded local record reads at candidate heads. */
    recordReads: number;
    /** The fixed-argv git invocations the record reads issue (≤ 2 per read). */
    recordGitInvocations: number;
    order: string[];
  };
  readonly events: string[];
  /** Every composed landing call, in canonical-argument order. */
  readonly landings: MergeDeliveryRequestInput[];
  /** GH-546: recorded archive seam calls. */
  readonly archiveScans: Array<{
    readonly changeRef: string;
    readonly branch: string;
    readonly baseRef: string;
    readonly headSha: string;
  }>;
  readonly archiveTags: ArchiveTagInput[];
  readonly archiveEvents: Array<{
    readonly changeRef: string;
    readonly outcome: ArchiveOutcomeKind;
    readonly tagName?: string;
    readonly targetSha?: string;
    readonly layer?: string;
    readonly findingClass?: string;
    readonly path?: string;
    readonly reason?: string;
    readonly commitCount?: number;
  }>;
  readonly ownerBlockers: Array<{
    readonly changeRef: string;
    readonly text: string;
    readonly findingClass?: string;
    readonly path?: string;
  }>;
  readonly auditRecords: Array<Record<string, unknown>>;
  setWorkItem(value: WorkItem | { readonly fault: string }): void;
  setCheckRuns(value: CheckRunPage | { readonly fault: string }): void;
  setRequest(
    value:
      | DeliveryRequest
      | { readonly fault: string }
      | (() => DeliveryRequest | { readonly fault: string }),
  ): void;
  /** Replace the open-list page (the resolution's primary read). */
  setOpenRequests(
    value:
      | { readonly items: readonly DeliveryRequest[]; readonly saturated?: boolean }
      | { readonly fault: string },
  ): void;
  /** Replace the merged-request read outcome (the convergence attempt). */
  setMergedRequest(value: {
    readonly observation: "observed";
    readonly request: DeliveryRequest;
    readonly matchedIdentities?: readonly string[];
  }): void;
  /** Plant (or clear) a record fixture at one head. */
  setRecordAtHead(
    headSha: string,
    value: { readonly declaration?: string; readonly path?: string } | { readonly missing: true },
  ): void;
  setAppendWaiverFault(code: string | undefined): void;
  setAppendTransactionFault(code: string | undefined): void;
  seedVerification(record: MergeGateVerificationRecord): void;
  seedWaiver(record: MergeWaiverRecord): void;
  seedTransaction(record: MergeTransactionRecord): void;
  verifications(): readonly MergeGateVerificationRecord[];
  waivers(): readonly MergeWaiverRecord[];
  transactions(): readonly MergeTransactionRecord[];
  run(
    args?: readonly string[],
    options?: { readonly json?: boolean; readonly mode?: "interactive" | "scripted" },
  ): Promise<MergeRun>;
  cleanup(): void;
};

export type MergeRun = {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly envelope?: Record<string, unknown>;
};

const dataOf = <T>(value: unknown): T => value as T;

/** Build a harness over a fresh temp state root and recording fakes. */
export const createMergeHarness = (options: MergeHarnessOptions = {}): MergeHarness => {
  const ref = options.ref ?? MERGE_REF;
  const root = makeTempRoot("merge");
  const identity = makeIdentity(root);
  const edge = createTestEdge();
  const store = createSingleStateStore(identity, { driver: "jsonl", edge });
  const git = options.git ?? createFakeGit();
  const branch = options.branch ?? "feat/GH-301/merge";
  const policy = options.policy ?? OWNER_GATE_SLA_POLICY;
  const nowIso = options.nowIso ?? (() => MERGE_CLOCK_ISO);
  const nowMs = options.nowMs ?? (() => MERGE_CLOCK_MS);
  const counts = {
    workItem: 0,
    checkRuns: 0,
    requestDetail: 0,
    verification: 0,
    landing: 0,
    nowIso: 0,
    nowMs: 0,
    openRequests: 0,
    mergedRequest: 0,
    recordReads: 0,
    recordGitInvocations: 0,
    order: [] as string[],
  };
  const events: string[] = [];
  const landings: MergeDeliveryRequestInput[] = [];
  const archiveScans: MergeHarness["archiveScans"] = [];
  const archiveTags: ArchiveTagInput[] = [];
  const archiveEvents: MergeHarness["archiveEvents"] = [];
  const ownerBlockers: MergeHarness["ownerBlockers"] = [];
  const auditRecords: Array<Record<string, unknown>> = [];
  const defaultArchiveLandingFacts = (): ArchiveLandingFacts => ({
    changeRef: ref,
    title: "Fixture work item",
    branch,
    mergedHeadSha: MERGE_HEAD,
    baseSha: "0".repeat(40),
    squashSha: MERGE_LANDING_SHA,
    requestUrl: "https://github.com/owner/example/pull/99",
    requestNumber: 99,
    mergedAt: MERGE_CLOCK_ISO,
    changeFolder: `doc/changes/2026-11/2026-11-06--${ref}--fixture`,
    steps: [
      { stepId: "PH-01-S01", sha: "a".repeat(40) },
      { stepId: "PH-01-S02", sha: "b".repeat(40) },
      { stepId: "PH-01-S03", sha: "c".repeat(40) },
    ],
    commitCount: 3,
  });
  const recordingGit: MergeGitFacts = {
    head: () => {
      events.push("git-read-head");
      return git.head();
    },
    isContained: (sha, ref) => {
      events.push("git-read-base-containment");
      return git.isContained(sha, ref);
    },
    refresh: (input) => {
      events.push("git-rebase-refresh");
      return git.refresh(input);
    },
    land: (input) => {
      events.push("git-squash-land");
      return git.land(input);
    },
    deleteBranch: (input) => {
      events.push("git-delete-branch");
      return git.deleteBranch(input);
    },
    restoreCheckout: (baseRef) => {
      events.push("git-checkout-base");
      return git.restoreCheckout(baseRef);
    },
  };
  let workItemFact: WorkItem | { readonly fault: string } = options.workItem ?? baseWorkItem();
  let checkRunsFact: CheckRunPage | { readonly fault: string } =
    options.checkRuns ?? baseCheckRuns();
  let requestFact:
    | DeliveryRequest
    | { readonly fault: string }
    | (() => DeliveryRequest | { readonly fault: string }) = options.request ?? baseRequest();
  let appendWaiverFault = options.appendWaiverFault;
  let appendTransactionFault = options.appendTransactionFault;
  // The resolution facts (GH-366 F-1). The defaults keep the delivered suite
  // semantics: the request fixture is the single open page entry (a merged
  // request fact moves to the merged read instead — an open page never carries
  // one), the record read answers for any head with the declared branch, and
  // the merged read observes the empty set unless a merged request is served.
  const branchDeclaration = options.branch ?? "feat/GH-301/merge";
  type OpenPage = { readonly items: readonly DeliveryRequest[]; readonly saturated: boolean };
  type MergedFact =
    | {
        readonly observation: "observed";
        readonly request: DeliveryRequest;
        readonly matchedIdentities: readonly string[];
      }
    | { readonly observation: "unavailable"; readonly matchedIdentities?: readonly string[] }
    | { readonly observation: "invalid"; readonly detail: string };
  const emptyMerged = (): MergedFact => ({ observation: "unavailable", matchedIdentities: [] });
  let openPageOverride: OpenPage | { readonly fault: string } | undefined;
  let mergedFact: MergedFact | undefined = options.mergedRequest;
  let recordsFact: Record<
    string,
    { readonly declaration?: string; readonly path?: string } | { readonly missing: true }
  > = options.recordsAtHead ?? {};
  let lastOpenPage: readonly DeliveryRequest[] = [];
  const currentRequest = (): DeliveryRequest | { readonly fault: string } =>
    typeof requestFact === "function" ? requestFact() : requestFact;
  const openRequestsOf = (): OpenPage | { readonly fault: string } => {
    if (openPageOverride !== undefined) return openPageOverride;
    if (options.openRequests !== undefined) return options.openRequests;
    const fact = currentRequest();
    if ("fault" in fact) return { fault: fact.fault };
    return {
      items: fact.reviewState === "merged" ? [] : [fact],
      saturated: false,
    };
  };
  const mergedOf = (): MergedFact => {
    if (mergedFact !== undefined) return mergedFact;
    const fact = currentRequest();
    if (!("fault" in fact) && fact.reviewState === "merged") {
      return {
        observation: "observed",
        request: fact,
        matchedIdentities: [fact.identity.entityId],
      };
    }
    return emptyMerged();
  };

  const resolvedSet =
    options.gateSetOverride ??
    (() => {
      const resolved = resolveMergeGateSet(options.gateSet);
      if (!resolved.ok) throw new Error(`fixture gate set invalid: ${resolved.failure.detail}`);
      return resolved.value;
    })();

  const readConfig = (): MergeConfigRead => {
    if (options.configFailure !== undefined) {
      return { ok: false, ...options.configFailure };
    }
    return {
      ok: true,
      config: {
        gateSet: resolvedSet,
        freshnessBoundSeconds: options.freshnessSeconds ?? 1800,
        comparator: policy.comparator,
        policy,
        ...(options.ownerPrincipal === undefined ? {} : { ownerPrincipal: options.ownerPrincipal }),
        baseRef: options.baseRef ?? MERGE_BASE,
        branch,
        archive: options.archive ?? { enabled: true, sign: false },
      },
    };
  };

  const createPorts = (changeRef: string): MergeTransactionPorts => ({
    nowIso: () => {
      counts.nowIso += 1;
      return nowIso();
    },
    nowMs: () => {
      counts.nowMs += 1;
      return nowMs();
    },
    readVerification: () => {
      counts.verification += 1;
      counts.order.push("verification");
      return readMergeGateVerifications(store, changeRef);
    },
    readTransactions: () => readMergeTransactions(store, changeRef),
    readWaivers: () => readMergeWaivers(store, changeRef),
    appendVerification: (record) => {
      if (options.appendVerificationFault !== undefined) {
        return { ok: false as const, code: options.appendVerificationFault };
      }
      events.push("append-verification");
      const appended = appendMergeGateVerification(store, {
        record,
        fenceToken: "fixture-merge-verification",
      });
      return appended.ok ? { ok: true } : { ok: false, code: appended.error.code };
    },
    appendWaiver: (record) => {
      if (appendWaiverFault !== undefined) {
        return { ok: false as const, code: appendWaiverFault };
      }
      events.push("append-waiver");
      const appended = appendMergeWaiver(store, {
        record,
        fenceToken: "fixture-merge-waiver",
      });
      return appended.ok ? { ok: true } : { ok: false, code: appended.error.code };
    },
    appendTransaction: (record) => {
      if (appendTransactionFault !== undefined) {
        return { ok: false as const, code: appendTransactionFault };
      }
      events.push("append-transaction");
      const appended = appendMergeTransaction(store, {
        record,
        fenceToken: "fixture-merge-transaction",
      });
      return appended.ok ? { ok: true } : { ok: false, code: appended.error.code };
    },
    readWorkItem: async () => {
      counts.workItem += 1;
      counts.order.push("work-item");
      if ("fault" in workItemFact) {
        return { ok: false as const, code: workItemFact.fault };
      }
      return { ok: true as const, item: workItemFact };
    },
    readCheckRuns: async (sha) => {
      counts.checkRuns += 1;
      counts.order.push("check-runs");
      if ("fault" in checkRunsFact) {
        return { ok: false as const, code: checkRunsFact.fault };
      }
      return {
        ok: true as const,
        value: {
          items: checkRunsFact.items,
          pageItemCount: checkRunsFact.pageItemCount,
          sha: checkRunsFact.sha ?? sha,
        },
      };
    },
    readRequestDetail: async () => {
      counts.requestDetail += 1;
      counts.order.push("request-detail");
      const fact = typeof requestFact === "function" ? requestFact() : requestFact;
      if ("fault" in fact) {
        return { ok: false as const, code: fact.fault };
      }
      return { ok: true as const, request: fact };
    },
    readOpenRequests: async () => {
      counts.openRequests += 1;
      counts.order.push("open-requests");
      const page = openRequestsOf();
      if ("fault" in page) {
        return { ok: false as const, code: page.fault };
      }
      // The record read derives a candidate's default declaration from THIS
      // page snapshot: the request factory is never re-consumed by a later
      // read.
      lastOpenPage = page.items;
      return { ok: true as const, value: page };
    },
    readMergedRequest: async () => {
      counts.mergedRequest += 1;
      counts.order.push("merged-request");
      return mergedOf();
    },
    readCiWorkflow: async () =>
      options.ciWorkflow ?? {
        outcome: "read" as const,
        names: baseCheckRuns().items.map((run) => run.pipelineName),
      },
    ...(options.afterRecordedCiGreenFailure === undefined
      ? {}
      : { afterRecordedCiGreenFailure: options.afterRecordedCiGreenFailure }),
    ...(options.readCiFailureEvidence === undefined
      ? {}
      : { readCiFailureEvidence: options.readCiFailureEvidence }),
    ...(options.readFixTicketListingGap === undefined
      ? {}
      : { readFixTicketListingGap: options.readFixTicketListingGap }),
    ...(options.writeFixTicketListing === undefined
      ? {}
      : {
          writeFixTicketListing: async (input: {
            readonly fixTicket: string;
            readonly body: string;
          }) => {
            events.push("fix-ticket-listing");
            return options.writeFixTicketListing!(input);
          },
        }),
    readChangeRecordAtHead: async (headSha: string) => {
      counts.recordReads += 1;
      // The bounded local read issues at most two fixed-argv git invocations
      // (the ls-tree locate, then one blob read).
      counts.recordGitInvocations += 2;
      counts.order.push("record-at-head");
      events.push(`git-read-change-record:${headSha.slice(0, 7)}`);
      const record = recordsFact[headSha];
      if (record !== undefined && "missing" in record) {
        return { ok: false as const, reason: "record-missing" };
      }
      const path =
        record?.path ?? `doc/changes/2026-11/2026-11-06--GH-301--fixture/chg-GH-301-pm-notes.yaml`;
      // The delivered default: the record at a candidate head declares that
      // candidate's own source ref (the accept-all delivered fixture), so a
      // page whose entry carries a different slug still resolves to that
      // entry. The page snapshot comes from the resolution read (never a
      // second read of the request factory); a planted record fixture wins;
      // the static declaration is the last fallback.
      const declaration =
        record?.declaration ??
        lastOpenPage.find((item) => "headSha" in item && item.headSha === headSha)?.sourceRef ??
        branchDeclaration;
      return declaration === undefined
        ? { ok: true as const, path }
        : { ok: true as const, path, declaration };
    },
    readContractAtHead: async (headSha: string) => {
      const fact = options.contractAtHead;
      if (fact === undefined) return { kind: "absent" as const };
      return typeof fact === "function" ? fact(headSha) : fact;
    },
    readHead: () => recordingGit.head(),
    readBaseContainment: (sha) => recordingGit.isContained(sha, options.baseRef ?? MERGE_BASE),
    readLandingGap: () => options.landingGap,
    land: async (input) => {
      counts.landing += 1;
      landings.push(input);
      events.push("provider-land");
      const outcome = options.landing;
      const resolved =
        typeof outcome === "function"
          ? await outcome(input)
          : (outcome ?? {
              ok: true,
              requestState: "merged",
              mergeCommitSha: MERGE_LANDING_SHA,
            });
      if (resolved.ok && resolved.landing === undefined) {
        return { ...resolved, landing: defaultArchiveLandingFacts() };
      }
      return resolved;
    },
    deleteBranch: (input) =>
      input.branch === undefined
        ? Promise.resolve("failed")
        : recordingGit.deleteBranch({ branch: input.branch }),
    restoreCheckout: (baseRef) => recordingGit.restoreCheckout(baseRef),
    appendArchiveEvent: (input) => {
      if (options.appendArchiveEvent !== undefined) {
        return options.appendArchiveEvent(input);
      }
      archiveEvents.push(input);
      events.push(`archive-event:${input.outcome}`);
      return { ok: true };
    },
    publishOwnerBlocker: (input) => {
      if (options.publishOwnerBlocker !== undefined) {
        return options.publishOwnerBlocker(input);
      }
      ownerBlockers.push(input);
      events.push("archive-owner-blocker");
      return { ok: true };
    },
    scanBranchCommits: (input) => {
      if (options.scanBranchCommits !== undefined) {
        return options.scanBranchCommits(input);
      }
      archiveScans.push(input);
      events.push("archive-scan");
      return Promise.resolve({ ok: true as const, findings: options.archiveFindings ?? [] });
    },
    archiveTag: (input) => {
      if (options.archiveTag !== undefined) {
        return options.archiveTag(input);
      }
      archiveTags.push(input);
      events.push(`archive-tag:${input.tagName}`);
      const result: ArchiveTagResult = {
        outcome: "created",
        tagName: input.tagName,
        targetSha: input.targetSha,
        tagObjectSha: "7".repeat(40),
        message: input.message,
      };
      return Promise.resolve({ ok: true as const, value: result });
    },
    ...(options.readArchiveTagNames === undefined
      ? {}
      : { readArchiveTagNames: options.readArchiveTagNames }),
    readArchiveTagger: (input) => {
      if (options.readArchiveTagger !== undefined) {
        return options.readArchiveTagger(input);
      }
      const tagger: ArchiveTagTagger = {
        name: "Fixture Tagger",
        email: "fixture@example.invalid",
        date: input.mergedAt,
      };
      return tagger;
    },
    ...(options.signArchiveTag === undefined ? {} : { signArchiveTag: options.signArchiveTag }),
  });

  let invocationQueue: Promise<void> = Promise.resolve();
  const runSerialized = async <T>(_changeRef: string, action: () => Promise<T>): Promise<T> => {
    const previous = invocationQueue;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    invocationQueue = previous.then(() => gate);
    await previous;
    try {
      return await action();
    } finally {
      release();
    }
  };
  const runtime: MergeCommandRuntime = { readConfig, createPorts, runSerialized };

  const run = async (
    args: readonly string[] = [],
    runOptions: {
      readonly json?: boolean;
      readonly mode?: "interactive" | "scripted";
      readonly runId?: string;
      readonly secrets?: readonly string[];
    } = {},
  ): Promise<MergeRun> => {
    const definition = createMergeCommandDefinition(runtime);
    const stdout = bufferSink();
    const stderr = bufferSink();
    const json = runOptions.json ?? true;
    let tick = 0;
    const deps: CliDependencies = {
      brand: SYNTHETIC_BRAND,
      clock: {
        now: () => {
          const value = tick === 0 ? 1000 : 1007;
          tick += 1;
          return value;
        },
      },
      newRunId: () => runOptions.runId ?? MERGE_RUN_ID,
      secrets: runOptions.secrets ?? [],
      program: { commands: { merge: definition } },
      mode: runOptions.mode ?? "interactive",
      audit: {
        scope: "workspace-a",
        ...(options.auditIdentity === undefined ? {} : { identity: options.auditIdentity }),
        record: (facts) => {
          auditRecords.push(facts as unknown as Record<string, unknown>);
          return { ok: true };
        },
      },
    };
    const argv = [json ? "--json" : "", "merge", ...(args.length === 0 ? [ref] : args)].filter(
      (token) => token.length > 0,
    );
    const exitCode = await runCli(argv, { stdout, stderr }, deps);
    const text = stdout.value.trim();
    return {
      exitCode,
      stdout: stdout.value,
      stderr: stderr.value,
      ...(json && text.length > 0 ? { envelope: JSON.parse(text) as Record<string, unknown> } : {}),
    };
  };

  const seedVerification = (record: MergeGateVerificationRecord): void => {
    const appended = appendMergeGateVerification(store, {
      record,
      fenceToken: "fixture-seed-verification",
    });
    if (!appended.ok) throw new Error(`verification seed failed: ${appended.error.code}`);
  };
  const seedWaiver = (record: MergeWaiverRecord): void => {
    const appended = appendMergeWaiver(store, { record, fenceToken: "fixture-seed-waiver" });
    if (!appended.ok) throw new Error(`waiver seed failed: ${appended.error.code}`);
  };
  const seedTransaction = (record: MergeTransactionRecord): void => {
    const appended = appendMergeTransaction(store, {
      record,
      fenceToken: "fixture-seed-transaction",
    });
    if (!appended.ok) throw new Error(`transaction seed failed: ${appended.error.code}`);
  };

  return {
    ref,
    store,
    identity,
    edge,
    counts,
    runtime,
    events,
    landings,
    archiveScans,
    archiveTags,
    archiveEvents,
    ownerBlockers,
    auditRecords,
    setWorkItem: (value) => {
      workItemFact = value;
    },
    setCheckRuns: (value) => {
      checkRunsFact = value;
    },
    setRequest: (value) => {
      requestFact = value;
    },
    setOpenRequests: (value) => {
      openPageOverride = value;
    },
    setMergedRequest: (value) => {
      mergedFact = value;
    },
    setRecordAtHead: (headSha, value) => {
      recordsFact = { ...recordsFact, [headSha]: value };
    },
    setAppendWaiverFault: (code) => {
      appendWaiverFault = code;
    },
    setAppendTransactionFault: (code) => {
      appendTransactionFault = code;
    },
    seedVerification,
    seedWaiver,
    seedTransaction,
    verifications: () => {
      const read = readMergeGateVerifications(store, ref);
      return read.ok ? read.records : [];
    },
    waivers: () => {
      const read = readMergeWaivers(store, ref);
      return read.ok ? read.records : [];
    },
    transactions: () => {
      const read = readMergeTransactions(store, ref);
      return read.ok ? read.records : [];
    },
    run,
    cleanup: () => {
      rmSync(root, { recursive: true, force: true });
    },
  };
};

/** One deterministic work item. */
export const baseWorkItem = (overrides: Partial<WorkItem> = {}): WorkItem => ({
  identity: { systemName: "github", entityId: "301" },
  title: "Fixture work item",
  status: { nativeStatus: "open", deliveryState: "in-progress" },
  labels: ["change"],
  relations: [],
  updatedAt: "2026-11-06T11:58:00Z",
  ...overrides,
});

/** One deterministic check-run page with all-green jobs. */
export const baseCheckRuns = (): CheckRunPage => ({
  items: ["CI / test (18)", "CI / lint"].map((name, index) => ({
    identity: { systemName: "github", entityId: String(44800 + index) },
    pipelineName: name,
    jobs: [{ jobName: name, jobState: "succeeded" }],
    traceEvidence: [],
  })),
  pageItemCount: 2,
  sha: MERGE_HEAD,
});

/** One deterministic delivery request. */
export const baseRequest = (overrides: Partial<DeliveryRequest> = {}): DeliveryRequest => ({
  identity: { systemName: "github", entityId: "99" },
  sourceRef: "feat/GH-301/merge",
  targetRef: MERGE_BASE,
  reviewState: "open",
  threads: [],
  headSha: MERGE_HEAD,
  sourceHeadSha: MERGE_HEAD,
  mergeableState: "mergeable",
  commitCount: 3,
  changedFileCount: 2,
  ...overrides,
});

/** One deterministic verification record bound to the fixture head and set. */
export const verificationRecord = (
  overrides: Partial<MergeGateVerificationRecord> = {},
): MergeGateVerificationRecord => ({
  schema: MERGE_GATE_VERIFICATION_SCHEMA,
  changeRef: MERGE_REF,
  headSha: MERGE_HEAD,
  verifiedAt: MERGE_CLOCK_ISO,
  gateSet: {
    schemaVersion: "delivery.merge.gates.v1",
    ids: [
      "lifecycle-finalization",
      "ci-green",
      "push-parity",
      "owner-gate",
      "squash-preflight",
      "tracker-freshness",
    ],
  },
  gates: [
    {
      id: "lifecycle-finalization",
      verdict: "pass",
      reason: "lifecycle-complete",
      citation: {
        sources: [],
        identity: { changeRef: MERGE_REF },
        counts: [],
        names: [],
        reasons: ["lifecycle-complete"],
      },
    },
    {
      id: "ci-green",
      verdict: "pass",
      reason: "ci-green",
      citation: {
        sources: [{ name: "github-check-runs", outcome: "read" }],
        identity: { changeRef: MERGE_REF, headSha: MERGE_HEAD },
        counts: [],
        names: [{ kind: "failed-jobs", values: [], omitted: 0 }],
        reasons: ["ci-green"],
      },
    },
    {
      id: "push-parity",
      verdict: "pass",
      reason: "parity-matched",
      citation: {
        sources: [],
        identity: { changeRef: MERGE_REF },
        counts: [],
        names: [],
        reasons: ["parity-matched"],
      },
    },
    {
      id: "owner-gate",
      verdict: "pass",
      reason: "owner-gate-absent",
      citation: {
        sources: [],
        identity: { changeRef: MERGE_REF },
        counts: [],
        names: [],
        reasons: ["owner-gate-absent"],
      },
    },
    {
      id: "squash-preflight",
      verdict: "pass",
      reason: "squash-ready",
      citation: {
        sources: [],
        identity: { changeRef: MERGE_REF },
        counts: [],
        names: [],
        reasons: ["squash-ready"],
      },
    },
  ],
  trackerPosture: { labels: ["change"], ownerLabels: [] },
  ...overrides,
});

/** One deterministic waiver record. */
export const waiverRecord = (overrides: Partial<MergeWaiverRecord> = {}): MergeWaiverRecord => ({
  schema: MERGE_WAIVER_SCHEMA,
  changeRef: MERGE_REF,
  gateId: "owner-gate",
  gateClass: "owner-review",
  authorizer: "owner-principal",
  authorizedAt: MERGE_CLOCK_ISO,
  ...overrides,
});

/** One deterministic merged transaction record. */
export const transactionRecord = (
  overrides: Partial<MergeTransactionRecord> = {},
): MergeTransactionRecord => ({
  schema: MERGE_TRANSACTION_SCHEMA,
  changeRef: MERGE_REF,
  result: "merged",
  squashSha: "b1b2c3d4e5f60718293a4b5c6d7e8f9012345678",
  replayed: false,
  landing: { shaOnBase: true, requestState: "merged" },
  refresh: { attempts: 0, outcome: "not-attempted" },
  waiverRefs: [],
  postLanding: [
    { id: "archive-tag", status: "ok" },
    { id: "branch-deletion", status: "ok" },
    { id: "closeout-ready", status: "ok" },
  ],
  archive: {
    outcome: "created",
    tagName: "archive/2026-11-06/GH-301",
    targetSha: MERGE_HEAD,
    commitCount: 3,
  },
  recordedAt: MERGE_CLOCK_ISO,
  ...overrides,
});

/** A gate set declaration with a repo-declared `both` gate. */
export const declaredGateSetWith = (entries: readonly MergeGateEntry[]) => ({
  schemaVersion: "delivery.merge.gates.v1",
  entries,
});

export { dataOf };

/** One verification record bound to an effective gate-set identity. */
export const verificationFor = (
  set: MergeEffectiveGateSet,
  overrides: Partial<MergeGateVerificationRecord> = {},
): MergeGateVerificationRecord =>
  verificationRecord({
    gateSet: { schemaVersion: set.schemaVersion, ids: set.ids },
    ...overrides,
  });

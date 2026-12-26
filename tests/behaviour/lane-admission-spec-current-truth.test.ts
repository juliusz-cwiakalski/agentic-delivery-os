/**
 * TC-07 / PROOF-07 — the current truth states the delivered lane admission,
 * recoverable fence, per-ref sync budget and failed-dispatch cleanup, and
 * withdraws the old claims (GH-472 AC-07).
 *
 * The assertions read the committed pages: the four specification pages and
 * the state, queue and dispatch command reference pages. Token checks prove
 * presence and absence only; sentence truth is a review attestation.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const STATE_LAYER = "doc/spec/features/feature-state-layer.md";
const DISPATCH_ENGINE = "doc/spec/features/feature-dispatch-engine.md";
const QUEUE_READY = "doc/spec/features/feature-queue-ready.md";
const CONFIG_LAYER = "doc/spec/features/feature-config-layer.md";
const STATE_REF = "doc/planning/oss-tooling/milestones/m6/commands/state.md";
const QUEUE_REF = "doc/planning/oss-tooling/milestones/m1/commands/queue.md";
const DISPATCH_REF = "doc/planning/oss-tooling/milestones/m1/commands/dispatch.md";
const SCHEDULING_ENGINE = "doc/spec/features/feature-scheduling-engine.md";
const RESULT_CONTRACT = "doc/spec/features/feature-result-contract.md";
const RESIDENT_DAEMON = "doc/spec/features/feature-resident-daemon.md";
const NONFUNCTIONAL = "doc/spec/nonfunctional.md";
const OPERATIONS_GUIDE = "doc/guides/engine-first-operations.md";
const M2_QUEUE_REF = "doc/planning/oss-tooling/milestones/m2/commands/queue.md";
const TEST_SPEC = "doc/quality/test-specs/test-spec-dispatch-engine.md";
const TDR_0080 = "doc/decisions/TDR-0080-lane-lease-amends-tdr-0050-tdr-0078.md";

const PAGES: readonly string[] = [
  STATE_LAYER,
  DISPATCH_ENGINE,
  QUEUE_READY,
  CONFIG_LAYER,
  STATE_REF,
  QUEUE_REF,
  DISPATCH_REF,
];

const RESUME_PAGES: readonly string[] = [
  DISPATCH_ENGINE,
  SCHEDULING_ENGINE,
  RESULT_CONTRACT,
  QUEUE_READY,
  RESIDENT_DAEMON,
  NONFUNCTIONAL,
  OPERATIONS_GUIDE,
  DISPATCH_REF,
  QUEUE_REF,
  M2_QUEUE_REF,
  TEST_SPEC,
  TDR_0080,
];

const read = (relative: string): string => {
  const path = join(ROOT, relative);
  if (!existsSync(path)) throw new Error(`expected page is missing: ${relative}`);
  return readFileSync(path, "utf8");
};

/** Collapse whitespace so a prose token never fails on a line wrap. */
const flat = (text: string): string => text.replace(/\s+/g, " ");

/** Resolve one `- **Label:**` bullet span, failing loudly when missing. */
const bullet = (text: string, label: string): string => {
  const start = text.indexOf(label);
  if (start < 0) throw new Error(`expected marker is missing: ${label}`);
  const rest = text.slice(start);
  const end = rest.indexOf("\n- **");
  return end < 0 ? rest : rest.slice(0, end);
};

/** Normalized containment: the token must appear with any line wrapping. */
const expectTokens = (span: string, tokens: readonly string[]): void => {
  const normalized = flat(span);
  for (const token of tokens) {
    expect(normalized, token).toContain(flat(token));
  }
};

/** Over-claims this change rules out: a consumed sync is never another ref's. */
const SYNC_OVERCLAIMS: readonly RegExp[] = [
  /consumed sync (?:iteration )?refuses another/i,
  /any live (?:lane|ref)(?:'s)? consumed sync/i,
  /another (?:live )?ref's consumed sync/i,
  /a live lane's consumed sync refuses/i,
];

/** Unconditional every-claim refusals GH-549 replaces with the recorded-lane resume predicate. */
const UNCONDITIONAL_REFUSAL_CLAIMS: readonly RegExp[] = [
  /a live lane (?:already )?consumed its (?:one )?sync iteration/i,
  /a live lane that consumed its sync iteration refuses/i,
  /the live lane that consumed its iteration/i,
  /the sync iteration condition refuses a second lane when any record in a live lane/i,
  /any record in a live lane's(?: `dispatch\.lane-sync`)? family carries/i,
  /the requesting ref that already consumed its own iteration is refused a second lane/i,
];

/** Over-claims this change rules out: the numeric cap alone never serializes. */
const CAP_OVERCLAIMS: readonly RegExp[] = [
  /(?:numeric |lane )?cap alone serializes/i,
  /(?:numeric |lane )?cap (?:is the only|only) serializ/i,
  /only the (?:numeric |lane )?cap (?:serializes|admits)/i,
  /\bcap\b[^.]{0,20}(?<!never )serializes (?:the )?disjoint lanes/i,
];

describe("TC-07 the current truth states the delivered lane behavior", () => {
  test("the state-layer page states the acquire-time guarded stale recovery and the fence verbs", () => {
    const text = read(STATE_LAYER);
    const recovery = bullet(text, "**Staleness and recovery:**");
    expectTokens(recovery, [
      "acquire-time recovery",
      "re-reads the lock state immediately before removal",
      "still held and still stale",
      "exactly once",
      "staleness must be recorded",
      "empty or half-written fence is not removed",
      "staleFenceMs",
      "30 s by default",
      "younger than that window is never removed",
      "one recovery and one acquire attempt",
      "--no-wait",
      "fence-recovery.<workspace>.lock",
    ]);
    const operator = bullet(text, "**Operator fence surface:**");
    expectTokens(operator, [
      "state fence status",
      "state fence recover",
      "state.lock.busy",
      "byte-identical",
      "fenceStatus",
      "recoverFence",
    ]);
  });

  test("the dispatch-engine page states declared-path overlap admission and the fail-closed rule", () => {
    const text = read(DISPATCH_ENGINE);
    expectTokens(text, [
      "declared-path overlap",
      "before the fence",
      "live lane's declared scope",
      "disjoint",
      "independent of the numeric",
      "lane.max-concurrent-lanes",
      "queue.lease-conflict",
      "shared paths",
      "cannot be read",
      "fails closed",
      "prep lane",
      "repo-exclusive",
      "refuses every lane",
      "requesting ref's own",
      "queue.sync-budget-exhausted",
    ]);
  });

  test("the dispatch-engine page states the failed-dispatch worktree cleanup", () => {
    const text = read(DISPATCH_ENGINE);
    const cleanup = bullet(text, "**A failed run reclaims only what it created.**");
    expectTokens(cleanup, [
      "created",
      "error.provisioning { path, created }",
      "dirty-worktree-refusing",
      "reused",
      "retained and disclosed",
      "left untouched",
    ]);
  });

  test("the queue-ready page states the overlap admission, per-ref sync budget and fail-closed scope", () => {
    const text = read(QUEUE_READY);
    expectTokens(text, [
      "declared-path overlap",
      "pre-fence live-scope read",
      "fail-closed",
      "unreadable-scope",
      "numeric cap",
      "per-requesting-ref sync budget",
      "requesting ref's own consumed sync iteration",
      "never another live ref's",
      "queue.lease-conflict",
      "shared paths",
    ]);
  });

  test("the config-layer page treats lane.max-concurrent-lanes as a resource bound", () => {
    const text = read(CONFIG_LAYER);
    expectTokens(text, [
      "lane.max-concurrent-lanes",
      "resource bound for overlapping admission",
      "disjoint lane independent of this cap",
      "never serializes disjoint lanes",
      "repo-exclusive",
    ]);
  });

  test("the state reference page lists the two fence verbs", () => {
    const text = read(STATE_REF);
    expectTokens(text, [
      "state fence status",
      "state fence recover",
      "held",
      "stale",
      "state.lock.busy",
      "byte-identical",
      "empty or half-written",
      "30 s staleness window",
      "one recovery and one acquire",
    ]);
  });

  test("the queue reference page lists queue reconcile --leases", () => {
    const text = read(QUEUE_REF);
    expectTokens(text, [
      "queue reconcile --leases",
      "Orphan leases",
      "no queue entry",
      "queue.lease-conflict",
      "shared paths",
      "the requesting ref consumed its own sync iteration",
      "declared paths overlap",
    ]);
  });

  test("the dispatch reference page states the failed-dispatch worktree cleanup", () => {
    const text = read(DISPATCH_REF);
    expectTokens(text, [
      "error.provisioning { path, created }",
      "dirty-worktree-refusing git seam",
      "reused worktree is never removed",
      "retained and disclosed",
      "created",
    ]);
  });
});

describe("TC-07 the withdrawn claims are absent", () => {
  test("no page states that a live lane's consumed sync refuses another ref", () => {
    for (const page of PAGES) {
      const text = read(page);
      for (const pattern of SYNC_OVERCLAIMS) {
        expect(text, page).not.toMatch(pattern);
      }
    }
  });

  test("no page states that the numeric lane cap alone serializes disjoint lanes", () => {
    for (const page of PAGES) {
      const text = read(page);
      for (const pattern of CAP_OVERCLAIMS) {
        expect(text, page).not.toMatch(pattern);
      }
    }
  });
});

describe("GH-549 the current truth states recorded-lane resume admission and fresh-dispatch-only refusal", () => {
  test("the dispatch and scheduling pages keep single-flight, per-ref budget and fail-closed admission with the resume predicate", () => {
    expectTokens(read(DISPATCH_ENGINE), [
      "queue.single-flight",
      "Recorded-lane resume predicate",
      "`--resume-prompt` plus a resolved recorded lane carrying a session identity skips only the consumed-iteration refusal",
      "a fresh dispatch keeps `queue.sync-budget-exhausted` with `lane:<ref>; iteration:<n>` projected into `error.summary`",
      "unreadable-family fail-closed refusal",
      "per-ref scope",
      "unchanged error identity and table",
      "no CLI help or grammar change",
    ]);
    expectTokens(read(SCHEDULING_ENGINE), [
      "the sync-iteration condition refuses a fresh dispatch when any record in the requesting ref's own",
      "A recorded-lane resume skips only that consumed-iteration refusal",
      "a fresh dispatch keeps `queue.sync-budget-exhausted` with `lane:<ref>; iteration:<n>` projected into `error.summary`",
      "unreadable-family fail-closed refusal",
      "per-ref scope",
    ]);
  });

  test("the queue-ready and reference pages pin the resume admission and fresh-dispatch-only refusal", () => {
    expectTokens(read(QUEUE_READY), [
      "per-requesting-ref sync budget skipped only for a recorded-lane resume while a fresh dispatch keeps the refusal",
      "requesting ref's own consumed sync iteration refuses `queue.sync-budget-exhausted` on a fresh dispatch, never another live ref's (a recorded-lane resume skips only that refusal)",
      "Recorded-lane resume predicate",
      "unreadable-family fail-closed refusal",
      "per-ref scope",
    ]);
    expectTokens(read(QUEUE_REF), [
      "on a fresh dispatch the requesting ref consumed its own sync iteration (a recorded-lane resume skips only that refusal)",
      "fresh dispatch detail `lane:<ref>; iteration:<n>`",
      "A recorded-lane resume predicate",
      "unreadable family fails closed with the delivered `state.*` identity",
      "another live ref's consumption never refuses this claim",
      "no CLI help or grammar change",
      "queue.single-flight",
      "queue.sync-budget-exhausted",
    ]);
    expectTokens(read(DISPATCH_REF), [
      "Recorded-lane resume predicate",
      "a fresh dispatch keeps `queue.sync-budget-exhausted` with `lane:<ref>; iteration:<n>` projected into `error.summary`",
      "unreadable-family fail-closed refusal",
      "per-ref scope",
      "no CLI help or grammar change",
      "queue.single-flight",
    ]);
  });

  test("the remaining declared pages reconcile the resume predicate and fresh-dispatch-only refusal", () => {
    expectTokens(read(RESULT_CONTRACT), [
      "| queue.sync-budget-exhausted | queue | user | false | not_landed | Wait for the named live lane's delivery to finish and its sync iteration to stop standing, or correct why it needed a second one, then retry; nothing was appended. | user-validation | A live lane already consumed its one sync iteration. |",
      "`queue.sync-budget-exhausted` names the requesting ref with `lane:<ref>; iteration:<n>` projected into `error.summary` on a fresh dispatch whose requesting ref consumed its one sync iteration.",
      "Recorded-lane resume predicate",
      "no CLI help or grammar change",
    ]);
    expectTokens(read(RESIDENT_DAEMON), [
      "daemon and coordinator claims omit the resume fact and stay fresh",
      "Recorded-lane resume predicate",
    ]);
    expectTokens(read(NONFUNCTIONAL), [
      "requesting ref's own sync iteration inside the claim",
      "Recorded-lane resume predicate",
    ]);
    expectTokens(read(OPERATIONS_GUIDE), [
      "A recorded-lane resume (`--resume-prompt` with a resolved recorded lane carrying a session identity) is admitted past the consumed sync iteration; a fresh dispatch keeps `queue.sync-budget-exhausted` with `lane:<ref>; iteration:<n>` in `error.summary`.",
      "The admission order, the unreadable-family fail-closed refusal, per-ref scope, and the error identity and table are unchanged, with no CLI help or grammar change.",
    ]);
    expectTokens(read(M2_QUEUE_REF), [
      "fresh dispatch's spent sync iteration refuse `queue.budget-unmet` and `queue.sync-budget-exhausted` (a recorded-lane resume skips only the consumed-iteration refusal",
      "A fresh `dispatch <ref>` admission refused because the requesting ref already consumed its one sync iteration (a recorded-lane resume skips only this refusal)",
    ]);
    expectTokens(read(TEST_SPEC), [
      "`queue.sync-budget-exhausted` on a fresh dispatch when any record in the requesting ref's own family carries `iteration`",
      "the recorded-lane resume predicate (`--resume-prompt` plus a resolved recorded lane carrying a session identity) skipping only that refusal",
    ]);
    expectTokens(read(TDR_0080), [
      "Amended by GH-549: the sync-iteration refusal applies only to a fresh dispatch",
      "One completed merge per lane for its lifetime, and that bound is unchanged by GH-549",
      "GH-549 did not call this trigger",
      "GH-549 leaves the one-completed-merge bound unchanged and does not call this trigger: there is no operator evidence",
    ]);
  });
});

describe("GH-549 no page states an unconditional every-claim sync-iteration refusal", () => {
  test("the withdrawn unconditional refusal claims are absent from every reconciled page", () => {
    for (const page of RESUME_PAGES) {
      const text = read(page)
        .split("\n")
        .filter((line) => !line.startsWith("| queue.sync-budget-exhausted |"))
        .join("\n");
      for (const pattern of UNCONDITIONAL_REFUSAL_CLAIMS) {
        expect(text, `${page}: ${pattern}`).not.toMatch(pattern);
      }
    }
  });
});

describe("GH-686 the current truth states the provisioning-lane admission arm and qualified GH-585 clauses", () => {
  const GH686_PAGES: readonly string[] = [
    DISPATCH_ENGINE,
    SCHEDULING_ENGINE,
    QUEUE_READY,
    RESULT_CONTRACT,
    RESIDENT_DAEMON,
    STATE_LAYER,
    NONFUNCTIONAL,
    OPERATIONS_GUIDE,
    TEST_SPEC,
    DISPATCH_REF,
    QUEUE_REF,
    M2_QUEUE_REF,
    "doc/planning/oss-tooling/delivery-master-plan.md",
  ];

  const GH686_ADMISSION_TOKENS: readonly string[] = [
    "no durable `dispatch.lane` record and no durable `dispatch.lane-worktree` record yet",
    "`acquiredAt` is later than the newest durable record's `recordedAt` and whose recorded worktree path is absent on disk",
    "a `worktreePath` reads that worktree and a pathless record reads the invoking checkout regardless of any `dispatch.lane-worktree` record",
    "newest pre-session `dispatch.lane-worktree` record's `worktreePath`",
    "provisioning pending",
    "re-resolved outside the fence",
    "claim-fence",
    "existing 1 000 ms step",
    "queue.lease-ttl",
    "; scope:unresolved; ref:<ref>; cause:retry-exhausted",
    "genuinely unreadable existing lane",
    "scope:unreadable; ref:<ref>",
  ];

  const GH686_STALE_CLAIMS: readonly RegExp[] = [
    /a live lease with no (?:durable )?lane record yet fails (?:immediately )?(?:closed|unreadable)/i,
    /a live lane with no record yet reads `?unreadable`? and fails admission closed/i,
  ];

  test("the declared pages state the provisioning predicate, live-scope precedence, bounded wait, pinned bound token and preserved unreadable fail-closed refusal", () => {
    for (const page of GH686_PAGES) {
      const text = flat(read(page));
      expectTokens(text, GH686_ADMISSION_TOKENS);
      for (const pattern of GH686_STALE_CLAIMS) {
        expect(text, `${page}: ${pattern}`).not.toMatch(pattern);
      }
    }
  });

  test("all twelve GH-585 pages qualify the fresh-dispatch clause to the recorded-lane resume scope naming the GH-686 provisioning arm", () => {
    for (const page of RESUME_PAGES.filter((candidate) => candidate !== TDR_0080)) {
      const normalized = flat(read(page)).toLowerCase();
      for (const token of [
        "outside the GH-686 provisioning arm",
        "GH-686 provisioning arm",
        "recorded-lane resume",
      ]) {
        expect(normalized, `${page}: ${token}`).toContain(flat(token).toLowerCase());
      }
    }
  });

  test("TDR-0080 B-5 and TDR-0078 are qualified once the GH-686 decision act lands", () => {
    for (const page of [TDR_0080, "doc/decisions/TDR-0078-lease-heartbeat-amends-tdr-0050.md"]) {
      const text = flat(read(page));
      if (!text.includes("GH-686")) continue;
      expectTokens(text, [
        "GH-686 provisioning arm",
        "provisioning pending",
        "; scope:unresolved; ref:<ref>; cause:retry-exhausted",
        "scope:unreadable; ref:<ref>",
      ]);
    }
  });
});

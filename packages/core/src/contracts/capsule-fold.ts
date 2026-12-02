/**
 * The capsule fold input set (GH-434 F-10; AC-F10-2, appendix E; DEC-12).
 *
 * Ten inputs declared once: nine capsule inputs and the measurement-log cost
 * record. Seven capsule inputs are delivered events (two of them read through a
 * declared read-side name mapping), and the two T3-produced inputs are declared
 * absent-but-verified-empty until T3 arrives. The mapping is a read-side
 * declaration: it adds no wire alias and renames no delivered kind.
 */

/** One declared fold input. */
export type CapsuleFoldInput = {
  readonly input: string;
  readonly store: "capsule" | "measurement-log";
  /** The event kind this input reads, when it reads a capsule event. */
  readonly kind?: string;
  /** The declared producers, one or more. */
  readonly producers: readonly string[];
  /** A T3-only input: absent until T3 arrives, never damage. */
  readonly t3Only?: true;
};

/** The closed ten-input set, in its declared order (appendix E). */
export const CAPSULE_FOLD_INPUTS = [
  {
    input: "capsule.opened",
    store: "capsule",
    kind: "capsule.opened",
    producers: ["the tool, as the first event"],
  },
  {
    input: "commit.landed",
    store: "capsule",
    kind: "commit.landed",
    producers: ["the commit primitive"],
  },
  {
    input: "change.classified",
    store: "capsule",
    kind: "change.classified",
    producers: [
      "the T1 write transaction's owner-signature path",
      "the T2 contract classification command",
    ],
  },
  {
    input: "contract.written",
    store: "capsule",
    kind: "contract.written",
    producers: ["the contract write commands", "state apply"],
  },
  {
    input: "phase.transition",
    store: "capsule",
    kind: "phase.transition",
    producers: ["the tool when a guard passes", "workflow reopen"],
  },
  {
    input: "step.done",
    store: "capsule",
    kind: "step.done",
    producers: ["step done (T3)"],
    t3Only: true,
  },
  {
    input: "review.finding",
    store: "capsule",
    kind: "review.finding",
    producers: ["review finding verbs and the lint/preflight (T3)"],
    t3Only: true,
  },
  {
    input: "gate-run",
    store: "capsule",
    kind: "gate.outcome",
    producers: ["verify gates", "the obligation commands"],
  },
  {
    input: "round-decision",
    store: "capsule",
    kind: "review.verdict",
    producers: ["review verdict (T3)"],
  },
  {
    input: "cost.record",
    store: "measurement-log",
    producers: ["closeout"],
  },
] as const satisfies readonly CapsuleFoldInput[];

/** The ten input names in their declared order. */
export const CAPSULE_FOLD_INPUT_NAMES = [
  "capsule.opened",
  "commit.landed",
  "change.classified",
  "contract.written",
  "phase.transition",
  "step.done",
  "review.finding",
  "gate-run",
  "round-decision",
  "cost.record",
] as const;

/** The two delivered kinds read through a fold-side name (no wire alias). */
export const CAPSULE_FOLD_NAME_MAPPINGS = {
  "gate.outcome": "gate-run",
  "review.verdict": "round-decision",
} as const;

/** The two producers of `change.classified`, declared once (DEC-12). */
export const CAPSULE_CHANGE_CLASSIFIED_PRODUCERS = [
  "the T1 write transaction's owner-signature path",
  "the T2 contract classification command",
] as const;

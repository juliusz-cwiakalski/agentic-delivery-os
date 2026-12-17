/**
 * The capsule fold input reader (GH-434 F-10; AC-F10-2; DEC-12).
 *
 * Reads a parsed capsule against the declared ten-input set: each input is
 * present with its event count or verified-empty; the two T3-only inputs are
 * absent-not-damage; the cost record is read from the measurement log, never the
 * capsule. Pure: it never parses bytes and never writes.
 */
import {
  type CapsuleEvent,
  type CapsuleFoldInput,
  CAPSULE_FOLD_INPUTS,
  CAPSULE_FOLD_INPUT_NAMES,
  CAPSULE_FOLD_NAME_MAPPINGS,
} from "#contracts";

/** One fold input's observed state. */
export type CapsuleFoldInputState = {
  readonly input: string;
  readonly store: "capsule" | "measurement-log";
  readonly kind?: string;
  readonly present: boolean;
  readonly count: number;
  /** True for a T3-only input or the measurement-log input when the capsule cannot carry it. */
  readonly verifiedEmpty: boolean;
  readonly t3Only: boolean;
};

/** The fold read result. */
export type CapsuleFoldRead = {
  readonly inputs: readonly CapsuleFoldInputState[];
  readonly presentKinds: readonly string[];
  readonly absentKinds: readonly string[];
};

/** The fold input a delivered kind reads as (identity for unmapped kinds). */
export const foldInputOfKind = (kind: string): string =>
  (CAPSULE_FOLD_NAME_MAPPINGS as Readonly<Record<string, string>>)[kind] ?? kind;

/** The event kind a fold input reads, when it reads one. */
export const foldKindOf = (input: string): string | undefined =>
  (CAPSULE_FOLD_INPUTS as readonly CapsuleFoldInput[]).find((entry) => entry.input === input)?.kind;

/**
 * Read the fold inputs over a parsed capsule.
 *
 * A capsule event whose kind is outside the fold set is not an input; a T3-only
 * input is `verifiedEmpty` whether or not a stray event exists, because its
 * producer is not composed yet.
 */
export const readCapsuleFoldInputs = (
  events: readonly CapsuleEvent[],
  costRecordPresent = false,
): CapsuleFoldRead => {
  const declaredInputs = CAPSULE_FOLD_INPUTS as readonly CapsuleFoldInput[];
  const inputs = declaredInputs.map((declared): CapsuleFoldInputState => {
    if (declared.store === "measurement-log") {
      return {
        input: declared.input,
        store: declared.store,
        present: costRecordPresent,
        count: costRecordPresent ? 1 : 0,
        verifiedEmpty: !costRecordPresent,
        t3Only: false,
      };
    }
    const t3Only = declared.t3Only === true;
    const count =
      t3Only || declared.kind === undefined
        ? 0
        : events.filter((event) => foldInputOfKind(event.kind) === declared.input).length;
    return {
      input: declared.input,
      store: declared.store,
      ...(declared.kind === undefined ? {} : { kind: declared.kind }),
      present: count > 0,
      count,
      verifiedEmpty: count === 0,
      t3Only,
    };
  });
  return {
    inputs,
    presentKinds: inputs.filter((entry) => entry.present).map((entry) => entry.input),
    absentKinds: inputs.filter((entry) => entry.verifiedEmpty).map((entry) => entry.input),
  };
};

/** Every declared input name, in order (a convenience for the assertion). */
export const capsuleFoldInputNames = (): readonly string[] => [...CAPSULE_FOLD_INPUT_NAMES];

/**
 * A deterministic builder for the bounded-render case: 1 000 (or any count) of
 * neutral rows with integer millisecond durations. It is a fixture, never a
 * suite, and it embeds no clock, random value, or machine-dependent order.
 */
export type BuiltTiming = {
  readonly version: number;
  readonly files: Readonly<Record<string, number>>;
};

const pad = (value: number): string => String(value).padStart(5, "0");

/** Build `count` rows; row `index` gets a unique descending millisecond value. */
export const buildLargeTiming = (count: number): BuiltTiming => {
  const files: Record<string, number> = {};
  for (let index = 0; index < count; index += 1) {
    files[`tests/behaviour/example-${pad(index)}.test.ts`] = 1_000_000 - index;
  }
  return { version: 1, files };
};

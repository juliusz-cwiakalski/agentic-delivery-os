/**
 * Documented-field evidence for the live watch mappings (GH-419 F-5, DM-3,
 * NFR-5).
 *
 * The two allowlists are the documented response paths of Appendix A: one home
 * per mapping, so a contract test and the mapping cannot disagree. The one
 * bounded helper reports only documented path names that a parsed object met —
 * sorted, de-duplicated, names only, and capped. It reads no value, no clock,
 * no environment, and no I/O.
 */

/** The documented DeepSeek balance paths (read and pinned). */
export const DEEPSEEK_DOCUMENTED_FIELDS = [
  "is_available",
  "balance_infos",
  "balance_infos[].currency",
  "balance_infos[].total_balance",
  "balance_infos[].granted_balance",
  "balance_infos[].topped_up_balance",
] as const;

/** The documented Z.AI coding-plan paths (read and pinned). */
export const CODING_PLAN_DOCUMENTED_FIELDS = [
  "code",
  "msg",
  "success",
  "data",
  "data.limits",
  "data.limits[].type",
  "data.limits[].unit",
  "data.limits[].number",
  "data.limits[].percentage",
  "data.limits[].nextResetTime",
] as const;

/** Defensive maxima: the production allowlists cannot bind them. */
const MAX_OBSERVED_FIELDS = 16;
const MAX_OBSERVED_FIELD_CHARS = 64;
const MAX_OBSERVED_FIELDS_BYTES = 256;

type Segment = {
  readonly name: string;
  readonly array: boolean;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const hasOwn = (value: Record<string, unknown>, key: string): boolean =>
  Object.prototype.hasOwnProperty.call(value, key);

const parsePath = (path: string): readonly Segment[] =>
  path.split(".").map((part) =>
    part.endsWith("[]")
      ? { name: part.slice(0, -2), array: true }
      : { name: part, array: false },
  );

/**
 * True when the documented path is present. An array-element path counts once
 * when any element carries it; an intermediate path such as `data` counts when
 * the object is present, whatever its type.
 */
const pathPresent = (value: unknown, segments: readonly Segment[], index: number): boolean => {
  if (index >= segments.length) return true;
  const segment = segments[index];
  if (segment === undefined) return true;
  if (!isRecord(value) || !hasOwn(value, segment.name)) return false;
  const child = value[segment.name];
  if (segment.array) {
    if (!Array.isArray(child)) return false;
    return child.some((element) => pathPresent(element, segments, index + 1));
  }
  return pathPresent(child, segments, index + 1);
};

const utf8Bytes = (text: string): number => {
  let bytes = 0;
  for (const character of text) {
    const codePoint = character.codePointAt(0) ?? 0;
    bytes += codePoint <= 0x7f ? 1 : codePoint <= 0x7ff ? 2 : codePoint <= 0xffff ? 3 : 4;
  }
  return bytes;
};

/**
 * The documented paths that a parsed object met, sorted, de-duplicated,
 * allowlist-only, and bounded to 16 entries, 64 characters per entry, and 256
 * bytes of serialized total. A non-object body yields an empty list; callers
 * omit the member entirely in that case.
 */
export const boundObservedFields = (
  body: unknown,
  allowlist: readonly string[],
): readonly string[] => {
  if (!isRecord(body)) return [];
  const met = new Set<string>();
  for (const path of allowlist) {
    if (path.length <= MAX_OBSERVED_FIELD_CHARS && pathPresent(body, parsePath(path), 0)) {
      met.add(path);
    }
  }
  const bounded = [...met].sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));
  while (bounded.length > MAX_OBSERVED_FIELDS) bounded.pop();
  while (bounded.length > 0 && utf8Bytes(JSON.stringify(bounded)) > MAX_OBSERVED_FIELDS_BYTES) {
    bounded.pop();
  }
  return bounded;
};

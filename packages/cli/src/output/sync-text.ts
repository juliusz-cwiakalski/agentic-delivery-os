/**
 * The `sync` answer renderer (GH-412 DM-12, §8.1).
 *
 * One bounded key=value block in the declared order. `behind` is one additive
 * line when present; `consumed` is always rendered because it is the surface
 * the lane reads to decide whether the evidence sequence runs. At most 16 lines
 * and 2 KiB.
 */

const MAX_VALUE_CHARS = 240;
const MAX_LINES = 16;
const MAX_BYTES = 2048;

const singleLine = (value: string): string => {
  const single = value.replace(/[\r\n]+/gu, " ").trim();
  return single.length <= MAX_VALUE_CHARS ? single : `${single.slice(0, MAX_VALUE_CHARS - 1)}…`;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Render the sync answer's bounded block, or `undefined` when malformed. */
export const renderSyncText = (data: unknown): string | undefined => {
  if (!isRecord(data) || !isRecord(data.laneSync)) return undefined;
  const laneSync = data.laneSync as Record<string, unknown>;
  if (
    typeof data.ref !== "string" ||
    typeof data.repository !== "string" ||
    typeof laneSync.outcome !== "string" ||
    typeof laneSync.branch !== "string" ||
    typeof laneSync.consumed !== "boolean" ||
    typeof laneSync.recorded !== "boolean"
  ) {
    return undefined;
  }
  const lines = [
    `ref=${singleLine(data.ref)}`,
    `repository=${singleLine(data.repository)}`,
    `outcome=${singleLine(laneSync.outcome)}`,
    ...(typeof laneSync.behind === "boolean" ? [`behind=${String(laneSync.behind)}`] : []),
    `branch=${singleLine(laneSync.branch)}`,
    ...(typeof laneSync.baseRef === "string" ? [`baseRef=${singleLine(laneSync.baseRef)}`] : []),
    ...(typeof laneSync.baseHead === "string" ? [`baseHead=${singleLine(laneSync.baseHead)}`] : []),
    ...(typeof laneSync.headBefore === "string"
      ? [`headBefore=${singleLine(laneSync.headBefore)}`]
      : []),
    ...(typeof laneSync.headAfter === "string"
      ? [`headAfter=${singleLine(laneSync.headAfter)}`]
      : []),
    ...(Array.isArray(laneSync.paths)
      ? [`paths=${singleLine(laneSync.paths.map(String).join(","))}`]
      : []),
    ...(typeof laneSync.pathsTotal === "number"
      ? [`pathsTotal=${String(laneSync.pathsTotal)}`]
      : []),
    ...(Array.isArray(laneSync.resolved) && laneSync.resolved.length > 0
      ? [
          `resolved=${singleLine(
            laneSync.resolved
              .map((entry) => {
                if (!isRecord(entry)) return "";
                const path = typeof entry.path === "string" ? entry.path : "";
                const lines = Array.isArray(entry.lines) ? entry.lines.map(String) : [];
                return `${path}:${lines.join("+")}`;
              })
              .join(";"),
          )}`,
        ]
      : []),
    ...(typeof laneSync.resolvedTotal === "number"
      ? [`resolvedTotal=${String(laneSync.resolvedTotal)}`]
      : []),
    ...(typeof laneSync.cause === "string" ? [`cause=${singleLine(laneSync.cause)}`] : []),
    ...(typeof laneSync.iteration === "number" ? [`iteration=${String(laneSync.iteration)}`] : []),
    `consumed=${String(laneSync.consumed)}`,
    `recorded=${String(laneSync.recorded)}`,
    ...(typeof laneSync.recordedAt === "string"
      ? [`recordedAt=${singleLine(laneSync.recordedAt)}`]
      : []),
  ];
  const text = `${lines.slice(0, MAX_LINES).join("\n")}\n`;
  return Buffer.byteLength(text, "utf8") <= MAX_BYTES ? text : undefined;
};

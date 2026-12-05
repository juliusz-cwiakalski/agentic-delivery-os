/**
 * GH-375 — exact byte/line pad generators and the four count fixtures
 * (TC-MIG-027). The count arms use different fixtures on purpose: a clean run
 * needs a mapped name, a total refusal needs nothing mappable.
 */

export const BOUND_MARKER = "MARKER-PADDING-NEVER-EMITTED";

/** A file of exactly `bytes` bytes whose last line is a mappable assignment. */
export const paddedBytes = (
  bytes: number,
  assignment = "ADOS_ZAI_MAX_SLEEP_LOOPS=12",
  marker = BOUND_MARKER,
): string => {
  const tail = `${assignment}\n`;
  const prefix = `# ${marker} `;
  const padding = bytes - Buffer.byteLength(tail, "utf8") - Buffer.byteLength(prefix, "utf8") - 1;
  if (padding < 0) throw new Error(`cannot pad to ${bytes} bytes`);
  return `${prefix}${"a".repeat(padding)}\n${tail}`;
};

/** A file of exactly `lines` lines whose last line is a mappable assignment. */
export const paddedLines = (lines: number, assignment = "ADOS_ZAI_MAX_SLEEP_LOOPS=12"): string => {
  const body = Array.from({ length: lines - 1 }, (_, index) => `# filler ${index + 1}`);
  body.push(assignment);
  return `${body.join("\n")}\n`;
};

/** Count fixture A: 64 sources that map; the run is clean. */
export const countFixtureA = (): Record<string, string> => {
  const files: Record<string, string> = {
    "p000.sh": "ADOS_ZAI_PEAK_START_UTC=21600\n",
  };
  for (let index = 1; index < 64; index += 1) {
    files[`p${String(index).padStart(3, "0")}.sh`] = "ADOS_ZAI_MAX_SLEEP_LOOPS=12\n";
  }
  return files;
};

/** Count fixture B: 65 sources that map nothing; the run is a total refusal. */
export const countFixtureB = (): Record<string, string> => {
  const files: Record<string, string> = {};
  for (let index = 0; index < 65; index += 1) {
    files[`p${String(index).padStart(3, "0")}.sh`] = "ADOS_HOOK_AGENT=pm\n";
  }
  return files;
};

export const staticHook = (): string => "ADOS_ZAI_BUFFER_SECONDS=7200\n";

/** Count fixture C: A plus a static hook (the hook is the 65th selected source). */
export const countFixtureC = (): Record<string, string> => countFixtureA();

/** Count fixture D: B plus a static hook (the hook is the 66th selected source). */
export const countFixtureD = (): Record<string, string> => countFixtureB();

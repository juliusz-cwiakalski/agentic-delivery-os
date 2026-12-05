/**
 * GH-375 — a deterministic fixture of the shipped hook's measured shape:
 * exactly 75,217 bytes, 1,672 lines and its first offending construct at line
 * 133 (TC-MIG-026, TC-MIG-041). The shape is asserted at module load so a
 * drift cannot make the size claim vacuous.
 */

export const HOOK_BYTES = 75217;
export const HOOK_LINES = 1672;
export const HOOK_FIRST_OFFENDING_LINE = 133;
export const HOOK_MARKER = "MARKER-HOOK-LINE-133";

const buildLines = (): string[] => {
  const lines: string[] = [];
  for (let line = 1; line < HOOK_FIRST_OFFENDING_LINE; line += 1) {
    lines.push(line % 3 === 0 ? `# filler ${line}` : "");
  }
  lines.push(`source ./shared.sh # ${HOOK_MARKER}`);
  while (lines.length < HOOK_LINES) lines.push(`# filler ${lines.length + 1}`);
  return lines;
};

const base = buildLines();
const baseText = `${base.join("\n")}\n`;
const deficit = HOOK_BYTES - Buffer.byteLength(baseText, "utf8");
if (deficit < 0) throw new Error("the hook-shape base already exceeds the measured size");
base[base.length - 1] = `${base[base.length - 1] as string}${"a".repeat(deficit)}`;

export const hookShape = (): string => `${base.join("\n")}\n`;

/** The same surrounding shape with line 133 replaced by a valid assignment. */
export const hookDeclarativeTwin = (): string => {
  const lines = [...base];
  lines[HOOK_FIRST_OFFENDING_LINE - 1] = "ADOS_ZAI_PEAK_START_UTC=21600";
  return `${lines.join("\n")}\n`;
};

/** A large purely static fixture under the byte cap that maps a name. */
export const largeStaticFixture = (): string => {
  const tail = "ADOS_ZAI_PEAK_START_UTC=21600\n";
  const padding = 200000 - Buffer.byteLength(tail, "utf8") - 3;
  return `# ${"a".repeat(padding)}\n${tail}`;
};

if (Buffer.byteLength(hookShape(), "utf8") !== HOOK_BYTES) {
  throw new Error("the hook-shape fixture is not exactly 75,217 bytes");
}
if (hookShape().split("\n").length - 1 !== HOOK_LINES) {
  throw new Error("the hook-shape fixture is not exactly 1,672 lines");
}

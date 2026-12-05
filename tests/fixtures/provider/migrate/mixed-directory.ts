/**
 * GH-375 — the one-dynamic/three-static mixed set and its first/middle/last
 * rename variants (TC-MIG-016, TC-MIG-017). Static names are disjoint from the
 * dynamic file's names by construction.
 */
import { dynamicAt, STATIC_BUFFER, STATIC_LOOPS, STATIC_PEAK } from "./cases.js";

export const MIXED_MARKER = "MARKER-MIXED-LINE-12";

export const STATIC_FILES: Readonly<Record<string, string>> = {
  "a.sh": STATIC_PEAK,
  "n.sh": STATIC_BUFFER,
  "zz-static.sh": STATIC_LOOPS,
};

export const dynamicFile = (basename: string): Readonly<Record<string, string>> => ({
  [basename]: dynamicAt(11, MIXED_MARKER),
});

/** The three variants differ only in the dynamic file's basename. */
export const mixedVariants = ["a-dynamic.sh", "m-dynamic.sh", "zzz-dynamic.sh"] as const;

export const mixedDirectory = (dynamicBasename: string): Readonly<Record<string, string>> => ({
  ...STATIC_FILES,
  ...dynamicFile(dynamicBasename),
});

/** The same tree without the dynamic file: the AC-F1-2 control. */
export const mixedControl = (): Readonly<Record<string, string>> => ({ ...STATIC_FILES });

export const reasonVariant = (reason: "dynamic-value" | "shell-construct"): string =>
  reason === "dynamic-value"
    ? dynamicAt(11, MIXED_MARKER)
    : ((): string => {
        const lines = Array.from({ length: 10 }, (_, index) => `# filler ${index + 1}`);
        lines.push(`source ./shared.sh # ${MIXED_MARKER}`);
        return `${lines.join("\n")}\n`;
      })();

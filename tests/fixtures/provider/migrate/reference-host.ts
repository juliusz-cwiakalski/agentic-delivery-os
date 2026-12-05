/**
 * GH-375 — a synthetic replica of the reference host's measured shape
 * (TC-MIG-041, DOD-8): eight dynamic profile files with the recorded first
 * offending lines and the measured hook shape. No `$HOME` or operator path is
 * read; every path is relative to a scratch root.
 */
import { dynamicAt } from "./cases.js";
import { hookShape } from "./hook-shape.js";

export const REFERENCE_HOST_LINES = [11, 13, 13, 22, 27, 31, 40, 45] as const;

export const referenceProfiles = (): Readonly<Record<string, string>> =>
  Object.fromEntries(
    REFERENCE_HOST_LINES.map((line, index) => [
      `profile-${index + 1}.sh`,
      dynamicAt(line, `MARKER-REFERENCE-${index + 1}`),
    ]),
  );

export const referenceHook = (): string => hookShape();

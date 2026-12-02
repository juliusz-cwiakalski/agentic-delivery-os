/**
 * A scripted red child: it writes the given timing document into the scratch
 * file and exits 1. It is a fixture, never a suite.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { ChildRunner } from "../../../../scripts/gate/battery-durations";

export const childRed =
  (documentText: string): ChildRunner =>
  (input) => {
    const absolute = resolve(input.root, input.timingPath);
    mkdirSync(dirname(absolute), { recursive: true });
    writeFileSync(absolute, documentText, "utf8");
    return { code: 1 };
  };

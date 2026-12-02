/**
 * A scripted green child: it writes the given timing document into the scratch
 * file and exits 0. It is a fixture, never a suite, and is only ever driven
 * through the injected child-runner seam.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { ChildRunner } from "../../../../scripts/gate/battery-durations";

export const childGreen =
  (documentText: string): ChildRunner =>
  (input) => {
    const absolute = resolve(input.root, input.timingPath);
    mkdirSync(dirname(absolute), { recursive: true });
    writeFileSync(absolute, documentText, "utf8");
    return { code: 0 };
  };

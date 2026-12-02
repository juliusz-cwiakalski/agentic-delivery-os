/**
 * A scripted red child that writes the three-row timing fixture and exits 1, so
 * a failing selective suite is still attributable from its timing document.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { ChildRunner } from "../../../../scripts/gate/battery-durations";

const THREE_FILES = new URL("../timings/three-files.json", import.meta.url);

export const childWritesFixture: ChildRunner = (input) => {
  const absolute = resolve(input.root, input.timingPath);
  mkdirSync(dirname(absolute), { recursive: true });
  writeFileSync(absolute, readFileSync(THREE_FILES, "utf8"), "utf8");
  return { code: 1 };
};

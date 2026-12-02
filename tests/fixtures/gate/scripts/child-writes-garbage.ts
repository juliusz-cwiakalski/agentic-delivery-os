/**
 * A scripted green child that writes an unparseable body into the scratch file,
 * so the wrapper's loud diagnostic path is exercised without a test run.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { ChildRunner } from "../../../../scripts/gate/battery-durations";

export const childWritesGarbage: ChildRunner = (input) => {
  const absolute = resolve(input.root, input.timingPath);
  mkdirSync(dirname(absolute), { recursive: true });
  writeFileSync(absolute, "not json at all", "utf8");
  return { code: 0 };
};

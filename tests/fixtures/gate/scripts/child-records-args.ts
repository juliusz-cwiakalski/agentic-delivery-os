/**
 * A scripted child that records each invocation's argument vector into a
 * case-scoped file under the injected root, so invocation counts and argument
 * ownership are observable without a process.
 */
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { ChildRunner } from "../../../../scripts/gate/battery-durations";

export const childRecordsArgs =
  (recorderRelative: string, code = 0): ChildRunner =>
  (input) => {
    const absolute = resolve(input.root, recorderRelative);
    mkdirSync(dirname(absolute), { recursive: true });
    appendFileSync(absolute, `${input.arguments.join(" ")}\n`, "utf8");
    return { code };
  };

/** Truncate a recorder file before a case so a stale line cannot survive. */
export const resetRecorder = (root: string, recorderRelative: string): void => {
  const absolute = resolve(root, recorderRelative);
  mkdirSync(dirname(absolute), { recursive: true });
  writeFileSync(absolute, "", "utf8");
};

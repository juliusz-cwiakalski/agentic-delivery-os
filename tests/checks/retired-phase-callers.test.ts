/**
 * TC-33 (GH-436, AC-33) - no live composed surface or documented shell fallback
 * names the retired phase family.
 */
import { describe, expect, test } from "bun:test";
import {
  RETIRED_INVOCATION,
  runRetiredPhaseCallers,
} from "../../scripts/checks/retired-phase-callers";

describe("TC-33 no live caller outside frozen history names phase", () => {
  test("the composed surface and the four fallbacks are clean", () => {
    expect(runRetiredPhaseCallers()).toEqual([]);
  });

  test("a planted retired invocation is detected", () => {
    expect(RETIRED_INVOCATION.test("jaiship phase complete GH-436 delivery")).toBe(true);
    expect(RETIRED_INVOCATION.test("phase list GH-436")).toBe(true);
    expect(RETIRED_INVOCATION.test("jaiship workflow status GH-436")).toBe(false);
    expect(RETIRED_INVOCATION.test("the phase family is documented")).toBe(false);
  });
});

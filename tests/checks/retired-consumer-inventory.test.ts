/**
 * TC-37 (GH-436, AC-37; PROOF-38) — the four shell fallbacks and the envelope
 * consumers survive the retirement and the v3 bump.
 *
 * The inventory reads the real tree and reports every drift: a fallback that is
 * missing, is not a runnable script, or invokes the retired `phase` family; an
 * envelope writer that no longer declares v3; a reader that no longer accepts
 * v1/v2; and a contract whose accepted set lost a legacy identifier. Every
 * negative case is injected, so a control cannot pass vacuously.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  ENVELOPE_LEGACY,
  ENVELOPE_READER,
  ENVELOPE_VERSION,
  ENVELOPE_WRITER,
  RETIRED_INVOCATION,
  SHELL_FALLBACKS,
  runRetiredConsumerInventory,
} from "../../scripts/checks/retired-consumer-inventory";

const ROOT = process.cwd();

const realRead = (relative: string): string | undefined => {
  try {
    return readFileSync(join(ROOT, relative), "utf8");
  } catch {
    return undefined;
  }
};

const withOverrides = (
  overrides: Readonly<Record<string, string | undefined>>,
): ((relative: string) => string | undefined) => {
  return (relative) =>
    Object.hasOwn(overrides, relative) ? overrides[relative] : realRead(relative);
};

describe("TC-37 the retired-consumer inventory", () => {
  test("the real tree is clean: four fallbacks exist and both envelope consumers agree", () => {
    expect(runRetiredConsumerInventory()).toEqual([]);
  });

  test("a planted retired invocation in a fallback is detected", () => {
    const failures = runRetiredConsumerInventory(ROOT, {
      read: withOverrides({
        "scripts/deliver-ticket.sh":
          "#!/usr/bin/env bash\njaiship phase complete GH-436 delivery\n",
      }),
    });
    expect(failures).toContainEqual({
      id: "scripts/deliver-ticket.sh",
      detail: "the fallback invokes the retired phase family",
    });
  });

  test("a missing fallback is detected by name", () => {
    const failures = runRetiredConsumerInventory(ROOT, {
      read: withOverrides({ "scripts/ceo-loop.sh": undefined }),
    });
    expect(failures).toContainEqual({
      id: "scripts/ceo-loop.sh",
      detail: "the documented fallback is missing",
    });
  });

  test("a fallback without a shebang is not a runnable script", () => {
    const failures = runRetiredConsumerInventory(ROOT, {
      read: withOverrides({ "scripts/pm-liveness.sh": "echo no shebang\n" }),
    });
    expect(failures).toContainEqual({
      id: "scripts/pm-liveness.sh",
      detail: "the documented fallback is not a runnable script",
    });
  });

  test("a writer that drops the v3 declaration is detected", () => {
    const failures = runRetiredConsumerInventory(ROOT, {
      read: withOverrides({ [ENVELOPE_WRITER]: "export const writer = {};\n" }),
    });
    expect(failures).toContainEqual({
      id: ENVELOPE_WRITER,
      detail: "the envelope writer no longer declares the v3 schema id",
    });
  });

  test("a reader that drops the accepted set is detected", () => {
    const failures = runRetiredConsumerInventory(ROOT, {
      read: withOverrides({ [ENVELOPE_READER]: "export const reader = {};\n" }),
    });
    expect(failures).toContainEqual({
      id: ENVELOPE_READER,
      detail: "the envelope reader no longer accepts the legacy schema ids",
    });
  });

  test("an accepted set that loses a legacy identifier is detected", () => {
    const failures = runRetiredConsumerInventory(ROOT, {
      accepted: [ENVELOPE_VERSION, ENVELOPE_LEGACY[0] as string],
    });
    expect(failures).toContainEqual({
      id: "envelope",
      detail: `the accepted set no longer includes the legacy envelope ${ENVELOPE_LEGACY[1]}`,
    });
  });

  test("an accepted set that loses the declared version is detected", () => {
    const failures = runRetiredConsumerInventory(ROOT, {
      accepted: [...ENVELOPE_LEGACY],
    });
    expect(failures).toContainEqual({
      id: "envelope",
      detail: "the accepted set does not include the declared v3 envelope",
    });
  });

  test("the four fallbacks are the documented set", () => {
    expect([...SHELL_FALLBACKS]).toEqual([
      "scripts/deliver-ticket.sh",
      "scripts/batch-deliver.sh",
      "scripts/pm-liveness.sh",
      "scripts/ceo-loop.sh",
    ]);
  });

  test("the retired verb pattern matches an invocation but not prose", () => {
    expect(RETIRED_INVOCATION.test("jaiship phase complete GH-436 delivery")).toBe(true);
    expect(RETIRED_INVOCATION.test("phase restart GH-436")).toBe(false);
    expect(RETIRED_INVOCATION.test("the phase family is retired")).toBe(false);
  });
});

/**
 * GH-422 F-5, DEC-16, A-7, NFR-5 (TC-SEATB-BOUND-001).
 *
 * The projection is identity-only: the session row selects `id`, `parent_id`,
 * `agent`, `model`; message rows select `type` and `data`, and only the identity
 * fields of `data` are read. No cost, token, body or content column is selected;
 * the delivered capture is untouched and there is no second reader. The
 * comparison module is pure (contracts only).
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  SEAT_PROJECTION_SESSION_COLUMNS,
} from "../../packages/adapters/src/harness/telemetry-opencode";

const ROOT = process.cwd();
const ADAPTER = "packages/adapters/src/harness/telemetry-opencode.ts";
const COMPARISON = "packages/core/src/app/dispatch-seat-binding.ts";

const text = (relative: string): string => readFileSync(join(ROOT, relative), "utf8");

describe("TC-SEATB-BOUND-001 the declared identity-only projection", () => {
  test("the session projection is exactly the four identity columns", () => {
    expect(SEAT_PROJECTION_SESSION_COLUMNS).toBe("id, parent_id, agent, model");
    const source = text(ADAPTER);
    const projection = source.slice(
      source.indexOf("const seatSessionSql"),
      source.indexOf("const seatGroupsOf"),
    );
    const selects = [...projection.matchAll(/SELECT ([^`]+)/gu)]
      .map((match) => match[1] ?? "")
      .join("\n");
    expect(selects).toContain("${SEAT_PROJECTION_SESSION_COLUMNS}");
    expect(SEAT_PROJECTION_SESSION_COLUMNS).toBe("id, parent_id, agent, model");
    expect(selects).toContain("type, data");
    for (const forbidden of ["cost", "tokens_", "content", "parts"]) {
      expect(selects, forbidden).not.toContain(forbidden);
    }
  });

  test("the delivered capture still selects spend columns and is untouched beside it", () => {
    const source = text(ADAPTER);
    expect(source).toContain('"id, parent_id, version, agent, model, cost, tokens_input');
    expect(source).toContain("const projectMessages =");
    expect(source).toContain("const groupsOf =");
  });

  test("no second store reader is added", () => {
    const source = text(ADAPTER);
    const opens = source.match(/openHarnessStoreReadOnly\(/gu) ?? [];
    // The delivered extractor and the one added projection.
    expect(opens).toHaveLength(2);
  });

  test("the comparison module is pure: contracts only, no runtime access", () => {
    const source = text(COMPARISON);
    expect(source).toContain('from "#contracts"');
    for (const forbidden of [
      "@delivery-os/cli",
      "@delivery-os/adapters",
      "node:fs",
      "process.env",
      "fetch(",
      "child_process",
      "Date.now",
      "Math.random",
    ]) {
      expect(source, forbidden).not.toContain(forbidden);
    }
  });

  test("the projection is the only reader beyond the delivered capture", () => {
    const source = text(ADAPTER);
    expect(source).not.toContain("createOpencodeTelemetryExtractorReuse");
    expect(source).not.toContain("projectMessagesForSeat");
  });
});

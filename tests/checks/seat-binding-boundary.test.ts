/**
 * GH-422 F-5, DEC-16, A-7, NFR-5 (TC-SEATB-BOUND-001).
 *
 * The projection is identity-only, asserted on the rows it actually receives
 * rather than on its SQL text: every returned row carries exactly the declared
 * field set — the session row's `id`, `parent_id`, `agent`, `model`; a message
 * row's `type`, `agent`, `model` — and no row carries the `data` payload, a
 * cost, a token column or any content. The canary-bearing store makes a whole
 * `data` read fail the assertion. The delivered capture is untouched and there
 * is no second reader; the comparison module is pure (contracts only).
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  createBunSqliteStoreOpener,
  type HarnessSqliteRow,
  type HarnessStoreOpener,
} from "../../packages/adapters/src/harness/index";
import {
  createOpencodeSeatProjection,
  SEAT_PROJECTION_SESSION_COLUMNS,
} from "../../packages/adapters/src/harness/telemetry-opencode";
import { PRIVACY_CANARY } from "../fixtures/harness/opencode-store/build";
import { buildStoreA } from "../fixtures/seat-binding/store";

const ROOT = process.cwd();
const ADAPTER = "packages/adapters/src/harness/telemetry-opencode.ts";
const COMPARISON = "packages/core/src/app/dispatch-seat-binding.ts";

const text = (relative: string): string => readFileSync(join(ROOT, relative), "utf8");

/** The exact field set the projection may receive, per row shape. */
const SESSION_FIELDS = ["agent", "id", "model", "parent_id"];
const MESSAGE_FIELDS = ["agent", "model", "type"];
/** The schema probe's row and the one identity a child lookup returns. */
const SCHEMA_FIELDS = ["name"];
const CHILD_FIELDS = ["id"];

describe("TC-SEATB-BOUND-001 the declared identity-only projection", () => {
  test("every row the projection receives carries exactly the declared fields", () => {
    const store = buildStoreA();
    const received: HarnessSqliteRow[] = [];
    const inner = createBunSqliteStoreOpener();
    const observing: HarnessStoreOpener = (path) => {
      const opened = inner(path);
      if (!opened.ok) return opened;
      return {
        ok: true,
        handle: {
          ...opened.handle,
          query: (sql, parameters = []) => {
            const rows = opened.handle.query(sql, parameters);
            received.push(...rows);
            return rows;
          },
        },
      };
    };
    const projection = createOpencodeSeatProjection({
      opener: observing,
      storePath: store.path,
      now: () => "2026-12-01T00:00:00.000Z",
    });
    const sessions = projection({ sessionIds: store.heldSessionIds }).sessions;
    expect(sessions).toHaveLength(3);
    expect(received.length).toBeGreaterThan(0);

    const fieldSets = new Set(received.map((row) => Object.keys(row).sort().join(",")));
    // Equality over the rows the projection receives: a whole `data` read (or
    // any added cost/token/content column) fails this set.
    expect([...fieldSets].sort()).toEqual(
      [SESSION_FIELDS, MESSAGE_FIELDS, SCHEMA_FIELDS, CHILD_FIELDS]
        .map((fields) => fields.join(","))
        .sort(),
    );
    for (const row of received) {
      for (const forbidden of ["data", "cost", "tokens_input", "content"]) {
        expect(Object.keys(row), forbidden).not.toContain(forbidden);
      }
      for (const value of Object.values(row)) {
        expect(typeof value === "string" ? value.includes(PRIVACY_CANARY) : false).toBe(false);
      }
    }
  });

  test("the declared session column list is exactly the four identity columns", () => {
    expect(SEAT_PROJECTION_SESSION_COLUMNS).toBe("id, parent_id, agent, model");
    const source = text(ADAPTER);
    const projection = source.slice(
      source.indexOf("const seatSessionSql"),
      source.indexOf("const seatGroupsOf"),
    );
    expect(projection).toContain("${SEAT_PROJECTION_SESSION_COLUMNS}");
    for (const forbidden of ["cost", "tokens_", "content", "parts"]) {
      expect(projection, forbidden).not.toContain(forbidden);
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
    // The delivered extractor, the one added projection and the additive
    // context-trace extractor.
    expect(opens).toHaveLength(3);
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

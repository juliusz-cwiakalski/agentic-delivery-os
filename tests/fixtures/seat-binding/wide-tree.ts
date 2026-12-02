/**
 * GH-422 F-1 (review iteration 2) — a wide lane tree fixture.
 *
 * One root with a fan of children, every child a whole session whose single
 * usage row states one `(agent, model)` pair. Two child groups are named so the
 * arms can order them: the `runner` children first (the instrument) and the
 * `decision-advisor` children last in byte order, so a bound that cuts the tail
 * would drop the divergent seat's whole subtree — the defect review-iter-2 F-1
 * proved on the reference lane.
 *
 * Identity-only: the fixture is read through the pivot's declared projection,
 * which selects no `cost`, no `tokens_*` and no content path. The message rows
 * still carry spend-shaped fields because the real store does, so the privacy
 * canary stays meaningful.
 */
import { Database } from "bun:sqlite";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  CURRENT_MESSAGE_DDL,
  CURRENT_PART_DDL,
  CURRENT_SESSION_DDL,
} from "../harness/opencode-store/current-generation";

/** The privacy canary every message row's content carries (never projected). */
export const WIDE_TREE_CANARY = "PRIVACY-CANARY-wide-tree-body-9f2";

export const WIDE_TREE_ROOT = "ses_wide_root";
export const WIDE_TREE_RUNNER_AGENT = "runner";
export const WIDE_TREE_ADVISOR_AGENT = "decision-advisor";
export const WIDE_TREE_RUNNER_MODEL = "deepseek/deepseek-flash";
/** A model neither profile binds for `decision-advisor` (its seat is glm-5.4). */
export const WIDE_TREE_ADVISOR_MODEL = "deepseek/deepseek-flash";

export type WideTreeStore = {
  readonly directory: string;
  readonly path: string;
  readonly rootId: string;
  readonly runnerIds: readonly string[];
  readonly advisorIds: readonly string[];
  /** The root plus every child, in seeding order. */
  readonly sessionIds: readonly string[];
};

export const buildWideTreeStore = (
  options: { readonly runnerChildren?: number; readonly advisorChildren?: number } = {},
): WideTreeStore => {
  const runnerChildren = options.runnerChildren ?? 100;
  const advisorChildren = options.advisorChildren ?? 5;
  const directory = mkdtempSync(join(tmpdir(), "gh422-wide-tree-"));
  const path = join(directory, "opencode.db");
  const database = new Database(path);
  try {
    database.exec(CURRENT_SESSION_DDL);
    database.exec(CURRENT_MESSAGE_DDL);
    database.exec(CURRENT_PART_DDL);
    const insertSession = database.prepare(
      "INSERT INTO session_v2 (id, parent_id, version, agent, model, cost, tokens_input, tokens_output, tokens_reasoning, tokens_cache_read, tokens_cache_write, time_created, time_updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    );
    const insertMessage = database.prepare(
      "INSERT INTO session_message (id, session_id, type, seq, time_created, time_updated, data) VALUES (?, ?, ?, ?, ?, ?, ?)",
    );
    const seed = (id: string, parent: string | null, agent: string, model: string): void => {
      insertSession.run(
        id,
        parent,
        "2.2.5",
        agent,
        JSON.stringify(modelOf(model)),
        0,
        1,
        1,
        0,
        1,
        0,
        1_700_000_000_000,
        1_700_000_001_000,
      );
      insertMessage.run(
        `msg_${id}`,
        id,
        "assistant",
        1,
        1_700_000_000_500,
        1_700_000_000_900,
        JSON.stringify({
          agent,
          model: modelOf(model),
          cost: 0,
          tokens: { input: 1, output: 1, reasoning: 0, cache: { read: 0, write: 0 } },
          time: { created: 1_700_000_000_500, completed: 1_700_000_000_900 },
          content: [{ type: "text", text: WIDE_TREE_CANARY }],
        }),
      );
    };
    seed(WIDE_TREE_ROOT, null, "pm", "zai-coding-plan/glm-5.3-flash");
    const runnerIds = Array.from({ length: runnerChildren }, (_value, index) => {
      const id = `ses_wide_runner_${String(index).padStart(4, "0")}`;
      seed(id, WIDE_TREE_ROOT, WIDE_TREE_RUNNER_AGENT, WIDE_TREE_RUNNER_MODEL);
      return id;
    });
    const advisorIds = Array.from({ length: advisorChildren }, (_value, index) => {
      const id = `ses_wide_advisor_${String(index).padStart(4, "0")}`;
      seed(id, WIDE_TREE_ROOT, WIDE_TREE_ADVISOR_AGENT, WIDE_TREE_ADVISOR_MODEL);
      return id;
    });
    return {
      directory,
      path,
      rootId: WIDE_TREE_ROOT,
      runnerIds,
      advisorIds,
      sessionIds: [WIDE_TREE_ROOT, ...runnerIds, ...advisorIds],
    };
  } finally {
    database.close();
  }
};

const modelOf = (model: string): { readonly providerID: string; readonly id: string } => {
  const slash = model.indexOf("/");
  return { providerID: model.slice(0, slash), id: model.slice(slash + 1) };
};

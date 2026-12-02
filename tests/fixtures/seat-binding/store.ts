/**
 * GH-422 fixture: TC-SEATB-PIVOT-001's store A (the case's own store), built on
 * the delivered observed-store contract and DDL, in a temp directory.
 *
 * Three sessions in ONE tree under the held root: `ses_a` (the root) switches
 * agent and model mid-way, so it contributes two groups; `ses_b` (a child)
 * carries the session-row baseline and then switches agent, so it contributes
 * two more; `ses_c` (a child) is message-less and carries an identity but no
 * model, so the delivered capture attributes it one group from the session row.
 *
 * The store is built the way the delivered fixture builds its stores: observed
 * DDL, a privacy canary in place of message content, nothing committed.
 */
import { Database } from "bun:sqlite";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { PRIVACY_CANARY } from "../harness/opencode-store/build";
import {
  CURRENT_MESSAGE_DDL,
  CURRENT_PART_DDL,
  CURRENT_SESSION_DDL,
} from "../harness/opencode-store/current-generation";

export const STORE_A_ROOT = "ses_a";
export const STORE_A_CHILD_B = "ses_b";
export const STORE_A_CHILD_C = "ses_c";

export const STORE_A_HELD_SESSION_IDS = [STORE_A_ROOT] as const;

type MessageRow = {
  readonly id: string;
  readonly sessionId: string;
  readonly seq: number;
  readonly type: "assistant" | "agent-switched" | "model-switched";
  readonly data: Record<string, unknown>;
};

const assistant = (
  id: string,
  sessionId: string,
  seq: number,
  agent: string | null,
  model: Record<string, unknown> | null,
): MessageRow => ({
  id,
  sessionId,
  seq,
  type: "assistant",
  data: {
    ...(agent === null ? {} : { agent }),
    ...(model === null ? {} : { model }),
    cost: 0.1,
    tokens: { input: 1, output: 1, reasoning: 0, cache: { read: 0, write: 0 } },
    content: [{ type: "text", text: PRIVACY_CANARY }],
  },
});

const switched = (
  id: string,
  sessionId: string,
  seq: number,
  type: "agent-switched" | "model-switched",
  payload: Record<string, unknown>,
): MessageRow => ({
  id,
  sessionId,
  seq,
  type,
  data: { ...payload, content: [{ type: "text", text: PRIVACY_CANARY }] },
});

const ROOT_MODEL = { providerID: "deepseek", id: "deepseek-flash" };
const RUNNER_MODEL = { providerID: "zai-coding-plan", id: "glm-5.4" };

const MESSAGES: readonly MessageRow[] = [
  // ses_a — the session-row baseline `pm`, then a switch to `runner` on
  // `zai-coding-plan/glm-5.4`; both states are backed by usage rows.
  assistant("msg_a_1", STORE_A_ROOT, 1, "pm", ROOT_MODEL),
  assistant("msg_a_2", STORE_A_ROOT, 2, null, null),
  switched("msg_a_3", STORE_A_ROOT, 3, "agent-switched", { agent: "runner" }),
  switched("msg_a_4", STORE_A_ROOT, 4, "model-switched", { model: RUNNER_MODEL }),
  assistant("msg_a_5", STORE_A_ROOT, 5, null, null),
  assistant("msg_a_6", STORE_A_ROOT, 6, null, null),
  // ses_b — the session-row baseline `editor`, then a switch to `general` with
  // the model unchanged.
  assistant("msg_b_1", STORE_A_CHILD_B, 1, null, null),
  switched("msg_b_2", STORE_A_CHILD_B, 2, "agent-switched", { agent: "general" }),
  assistant("msg_b_3", STORE_A_CHILD_B, 3, null, null),
];

const SESSIONS: readonly {
  readonly id: string;
  readonly parentId: string | null;
  readonly agent: string | null;
  readonly model: Record<string, unknown> | null;
  readonly cost: number;
}[] = [
  { id: STORE_A_ROOT, parentId: null, agent: "pm", model: ROOT_MODEL, cost: 0.5 },
  { id: STORE_A_CHILD_B, parentId: STORE_A_ROOT, agent: "editor", model: RUNNER_MODEL, cost: 0.3 },
  // The message-less session: an identity, no model, and a usage figure.
  { id: STORE_A_CHILD_C, parentId: STORE_A_ROOT, agent: "spec-writer", model: null, cost: 0.2 },
];

export type BuiltStoreA = {
  readonly directory: string;
  readonly path: string;
  readonly heldSessionIds: readonly string[];
  readonly sessionIds: readonly string[];
};

/** Build store A in a temp directory. */
export const buildStoreA = (): BuiltStoreA => {
  const directory = mkdtempSync(join(tmpdir(), "gh422-seat-binding-store-a-"));
  const path = join(directory, "opencode.db");
  const database = new Database(path);
  try {
    database.exec(CURRENT_SESSION_DDL);
    database.exec(CURRENT_MESSAGE_DDL);
    database.exec(CURRENT_PART_DDL);
    const insertSession = database.prepare(
      "INSERT INTO session_v2 (id, parent_id, version, agent, model, cost, tokens_input, tokens_output, tokens_reasoning, tokens_cache_read, tokens_cache_write, time_created, time_updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    );
    for (const session of SESSIONS) {
      insertSession.run(
        session.id,
        session.parentId,
        "2.2.5",
        session.agent,
        session.model === null ? null : JSON.stringify(session.model),
        session.cost,
        1,
        1,
        0,
        0,
        0,
        1_700_000_000_000,
        1_700_000_010_000,
      );
    }
    const insertMessage = database.prepare(
      "INSERT INTO session_message (id, session_id, type, seq, time_created, time_updated, data) VALUES (?, ?, ?, ?, ?, ?, ?)",
    );
    for (const message of MESSAGES) {
      insertMessage.run(
        message.id,
        message.sessionId,
        message.type,
        message.seq,
        1_700_000_000_000 + message.seq * 1_000,
        1_700_000_000_000 + message.seq * 1_000 + 100,
        JSON.stringify(message.data),
      );
    }
    return {
      directory,
      path,
      heldSessionIds: STORE_A_HELD_SESSION_IDS,
      sessionIds: SESSIONS.map((session) => session.id),
    };
  } finally {
    database.close();
  }
};

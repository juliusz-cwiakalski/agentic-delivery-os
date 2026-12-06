/**
 * The run-lifecycle store generation (GH-426 DM-6; spec section 12, Appendix A).
 *
 * The recorded 13-column generation modules (`current-generation.ts`,
 * `legacy-generation.ts`) are the CLOSED-ABSENCE arm: their rows carry no
 * run-lifecycle columns, so the reader answers `run: null`. This module declares
 * the same two table shapes with exactly the three OBSERVED run-lifecycle
 * columns added — `time_busy` (the run start), `time_idle` (the run end) and
 * `idle_outcome` (the closed outcome) — and claims nothing about the live
 * 32-column shape: it proves the reader against the columns this change reads.
 *
 * The three columns are observed, not invented: section 12 and Appendix A record
 * them from the installed harness's embedded source and the host store.
 */
import { CURRENT_MESSAGE_DDL, CURRENT_PART_DDL } from "./current-generation";
import { LEGACY_MESSAGE_DDL, LEGACY_PART_DDL } from "./legacy-generation";

/** The current-generation session table with the three run-lifecycle columns. */
export const RUN_LIFECYCLE_SESSION_DDL = `CREATE TABLE session_v2 (
  id TEXT PRIMARY KEY,
  parent_id TEXT,
  version TEXT,
  agent TEXT,
  model TEXT,
  cost REAL DEFAULT 0 NOT NULL,
  tokens_input INTEGER DEFAULT 0 NOT NULL,
  tokens_output INTEGER DEFAULT 0 NOT NULL,
  tokens_reasoning INTEGER DEFAULT 0 NOT NULL,
  tokens_cache_read INTEGER DEFAULT 0 NOT NULL,
  tokens_cache_write INTEGER DEFAULT 0 NOT NULL,
  time_created INTEGER,
  time_updated INTEGER,
  time_busy INTEGER,
  time_idle INTEGER,
  idle_outcome TEXT
);
CREATE INDEX current_session_parent ON session_v2(parent_id);`;

/** The legacy `session` table with the same three run-lifecycle columns. */
export const RUN_LIFECYCLE_LEGACY_SESSION_DDL = `CREATE TABLE session (
  id TEXT PRIMARY KEY,
  parent_id TEXT,
  version TEXT,
  agent TEXT,
  model TEXT,
  cost REAL DEFAULT 0 NOT NULL,
  tokens_input INTEGER DEFAULT 0 NOT NULL,
  tokens_output INTEGER DEFAULT 0 NOT NULL,
  tokens_reasoning INTEGER DEFAULT 0 NOT NULL,
  tokens_cache_read INTEGER DEFAULT 0 NOT NULL,
  tokens_cache_write INTEGER DEFAULT 0 NOT NULL,
  time_created INTEGER,
  time_updated INTEGER,
  time_busy INTEGER,
  time_idle INTEGER,
  idle_outcome TEXT
);
CREATE INDEX legacy_session_parent ON session(parent_id);`;

export const RUN_LIFECYCLE_MESSAGE_DDL = CURRENT_MESSAGE_DDL;
export const RUN_LIFECYCLE_LEGACY_MESSAGE_DDL = LEGACY_MESSAGE_DDL;
export const RUN_LIFECYCLE_PART_DDL = CURRENT_PART_DDL;
export const RUN_LIFECYCLE_LEGACY_PART_DDL = LEGACY_PART_DDL;

/** The three columns this generation adds to the recorded thirteen. */
export const RUN_LIFECYCLE_COLUMNS = ["time_busy", "time_idle", "idle_outcome"] as const;

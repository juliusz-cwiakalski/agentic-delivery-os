/**
 * `@delivery-os/adapters/harness` — the harness delivery adapter subpath
 * (GH-233 OQ-T6).
 *
 * Re-exports both delivery adapters behind the shared port surface. The
 * production child-process implementation lives in `@delivery-os/adapters/host`;
 * composition injects it, together with the core-owned spawn-environment
 * builder, classifier, and liveness assembler.
 */
export {
  CLAUDE_CAPABILITIES,
  type ClaudeHarnessOptions,
  createClaudeInstance,
  createClaudeSession,
} from "./claude.js";
export {
  type CompactionUsageObserverOptions,
  createCompactionUsageObserver,
} from "./compaction-usage-observer.js";
export {
  type CoordinatorTurnFacts,
  mapCoordinatorNewTurn,
} from "./liveness.js";
export {
  createOpencodeInstance,
  createOpencodeSession,
  OPENCODE_CAPABILITIES,
  type OpencodeBindingSeams,
  type OpencodeExpressibility,
  type OpencodeHarnessOptions,
  type OpencodeIdentityViolation,
} from "./opencode.js";
export {
  createOpencodeTranscriptReader,
  type OpencodeTranscriptAbsence,
  type OpencodeTranscriptOptions,
  type OpencodeTranscriptReader,
  type OpencodeTranscriptResult,
  TRANSCRIPT_STATEMENT_LIMIT,
} from "./opencode-transcript.js";
export {
  HARNESS_REVIEW_DEFERRALS,
  type HarnessReviewDeferral,
} from "./review-deferrals.js";
export {
  attemptWrite,
  createBunSqliteStoreOpener,
  type HarnessOpenedStore,
  type HarnessSqliteHandle,
  type HarnessSqliteRow,
  type HarnessStoreOpener,
  openHarnessStoreReadOnly,
} from "./sqlite-loader.js";
export {
  CLAUDE_CONTEXT_TRACE_GRAMMAR,
  type ClaudeContextTraceExtractor,
  type ClaudeContextTraceInput,
  type ClaudeTelemetryExtractor,
  type ClaudeTelemetryOptions,
  createClaudeContextTraceExtractor,
  createClaudeTelemetryExtractor,
  createNodeFileReader,
  type HarnessFileRead,
  type HarnessFileReader,
} from "./telemetry-claude.js";
export {
  createOpencodeContextTraceExtractor,
  createOpencodeSeatProjection,
  createOpencodeTelemetryExtractor,
  OPENCODE_CONTEXT_TRACE_GRAMMAR,
  type OpencodeContextTraceExtractor,
  type OpencodeContextTraceInput,
  type OpencodeTelemetryExtractor,
  type OpencodeTelemetryOptions,
} from "./telemetry-opencode.js";
export {
  createOpencodeSessionTotalsReader,
  type OpencodeSessionTotalsOptions,
  type TelemetrySessionTotals,
  type TelemetrySessionTotalsReader,
} from "./telemetry-session-totals.js";

/**
 * The state shard composition surface (GH-487).
 *
 * Re-exports the pure router, the directory layout and segment naming, the
 * document-family resolution, the seal and closed tests, the store
 * verification, the restore, the split migration and the shard-aware store
 * composition. The single-ledger store stays the `@delivery-os/core/state`
 * factory for a shard directory.
 */
export * from "./routing.js";
export * from "./layout.js";
export * from "./documents.js";
export * from "./retention.js";
export * from "./verify.js";
export * from "./restore.js";
export * from "./split.js";
export * from "./dual-run.js";
export * from "./composition.js";

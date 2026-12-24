/**
 * GH-604 store conformance implementation registry (API-01, DEC-05).
 *
 * One registry the conformance suite, CI wiring test and future store engines
 * share: every entry has a stable unique name and a factory opening a
 * `StateStorePort` over the composed file store. The delivered entry is
 * `file-store` with the `jsonl` driver; `jsonl` and `sqlite` stay read
 * strategies of that same ledger implementation, not separate entries.
 * Importing this module opens no store and has no side effects.
 */
import type { StateStoreIdentity, StateStorePort } from "@delivery-os/core/contracts";
import {
  createNodeStateEdge,
  createStateStore,
  type StateRuntimeEdge,
} from "@delivery-os/core/state";

export type StoreImplementation = {
  readonly name: string;
  readonly create: (
    identity: StateStoreIdentity,
    options?: { readonly edge?: StateRuntimeEdge },
  ) => StateStorePort;
};

export const STORE_IMPLEMENTATIONS: readonly StoreImplementation[] = [
  {
    name: "file-store",
    create: (identity, options = {}) =>
      createStateStore(identity, {
        driver: "jsonl",
        edge: options.edge ?? createNodeStateEdge(),
      }),
  },
];

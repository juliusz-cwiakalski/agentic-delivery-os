/**
 * The live `clones list` command (GH-408 F-2, ODR-0007 DC-2).
 *
 * The live flat record set under its own name: `clones list [--json]` returns
 * the `clones.v1` payload (`data.clones[]` with `cloneKey`, `root`,
 * `stateLocation`, `daemonReachable`, `handoverState`, `reversible`,
 * `handoverGate`, plus `hostIndexRevision`). `repos list` stays a permanent
 * byte-compatible alias over the same model. The handler owns no stream writes
 * and chooses no exit code; a classified failure carries the identity its table
 * row projects. The family has exactly one verb.
 */
import { CLONES_LIST_VERB, type ClonesListData } from "@delivery-os/core/contracts";
import type { CommandDefinition } from "../index.js";

/** One bounded flat list read: the payload or a classified failure identity. */
export type ClonesRuntimeRead =
  | {
      readonly ok: true;
      readonly data: ClonesListData;
      readonly warnings?: readonly string[];
    }
  | { readonly ok: false; readonly code: string; readonly summary?: string };

/** Everything the handler reads, injected at the edge. */
export type ClonesCommandRuntime = {
  readonly readClones: () => ClonesRuntimeRead | Promise<ClonesRuntimeRead>;
};

const refusal = (verb: string | undefined): { readonly error: Record<string, string> } => ({
  error: {
    kind: "fallback",
    code: "fallback.invocation",
    summary:
      verb === undefined
        ? "result=refused; reason=missing-verb; expected `clones list`"
        : `result=refused; reason=unknown-verb; "${verb}" is not a clones verb`,
  },
});

/** Build the `clones` command definition over the injected host read. */
export const createClonesCommandDefinition = (
  runtime: ClonesCommandRuntime,
): CommandDefinition => ({
  positionals: { max: 2 },
  handler: async (invocation) => {
    const [verb, ...extra] = invocation.positionals;
    if (verb !== CLONES_LIST_VERB || extra.length > 0) return refusal(verb);
    const read = await runtime.readClones();
    if (!read.ok) {
      return {
        error: {
          kind: "repos",
          code: read.code,
          ...(read.summary === undefined ? {} : { summary: read.summary }),
        },
      };
    }
    return {
      data: read.data,
      ...(read.warnings === undefined || read.warnings.length === 0
        ? {}
        : { warnings: read.warnings }),
    };
  },
});

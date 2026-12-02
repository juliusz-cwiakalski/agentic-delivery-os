/**
 * GH-422 F-2 (review iteration 2) — a restart double that issues a DISTINCT
 * session identity.
 *
 * The delivered stall double models a restart as a RESUME of the same session
 * (`ses-loop-1`), so it can never produce two root ids and cannot exercise the
 * every-held-session-id rule. This wrapper keeps every delivered behaviour of
 * the wrapped port and answers `resume` with a FRESH handle: a new session id
 * and a new process tree registered on the same model, which is the restart
 * shape a harness that spawns anew on restart produces. The engine's acquisition
 * path then holds two distinct ids, exactly the fact the pass must request.
 */
import type {
  HarnessResumeInput,
  HarnessSessionHandle,
  HarnessSessionPort,
} from "../../../packages/core/src/contracts/index";
import type { ProcessTreeModel } from "../dispatch/parity/terminate";

export const withFreshSessionOnResume = (input: {
  readonly port: HarnessSessionPort;
  readonly model: ProcessTreeModel;
  /** The id the nth restart issues; defaults to `ses-restart-<n>`. */
  readonly sessionIdFor?: (ordinal: number) => string;
}): HarnessSessionPort => {
  const resume = input.port.resume;
  let issued = 0;
  return {
    ...input.port,
    resume: async (request: HarnessResumeInput) => {
      const resumed = await resume(request);
      if (!resumed.ok) return resumed;
      issued += 1;
      const sessionId = (input.sessionIdFor ?? ((ordinal) => `ses-restart-${String(ordinal)}`))(
        issued,
      );
      // A fresh session leads its own tree; register it so a later terminate
      // acts on the process model's own records, never on a stale root.
      const treeRoot = `${String(Number(resumed.value.treeRoot) + 1000 * issued)}`;
      const root = Number(treeRoot);
      for (const pid of [root, root + 100, root + 200]) {
        input.model.addProcess({ pid, treeOf: root, sessionId });
      }
      const handle: HarnessSessionHandle = { ...resumed.value, sessionId, treeRoot };
      return { ok: true, value: handle };
    },
  };
};

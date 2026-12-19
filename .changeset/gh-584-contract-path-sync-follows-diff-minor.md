---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Reconcile a contract's declared paths from the diff after a path-only lint failure and name the command in the `step done` refusal:

- Add the mutually exclusive `jaiship contract path-sync <ref> --from-diff --role contract-author|coder` mode: it triggers only when the latest recorded `change.lint.v1` outcome for the current HEAD has step `paths` as its only non-passing gate (a verdict outside `pass` and `skipped`, so `skipped` counts as passing) with reason `change.paths.unmodified` or `change.paths.out-of-scope` and no live map or impact finding; it removes each unmodified declared write path from every phase and exact step path that declares it regardless of phase completion, adds each out-of-scope diff path outside the change folder to the phase attributed by a bounded 20-commit newest-first per-path walk that skips commits carrying a `Contract-Revision` trailer and trailerless commits (last declared phase fallback), blocks whole on a modified `change.map.protected` path, leaves criteria, facts, decisions, proofs, phases, commands, flags, notes and identifiers unchanged, and records one revision and one `contract.written` event with reason naming every moved path and target phase, `generatedBy: contract path-sync@0.1.0`, one commit and head-derived same-head replay.
- Extend `step done` recorded admission so that when preflight admits and the latest recorded `change.lint.v1` outcome is path-only red at the current HEAD, it refuses `change.ref.unresolved` with a deterministic mechanical finding naming `jaiship contract path-sync <ref> --from-diff --role coder`, and names `jaiship lint change <ref>` when the recorded `headSha` differs from the current HEAD or a `contract.written` event follows the lint outcome, while preflight red, absent or malformed and lint green, non-path-only or non-path-reason decisions stay unchanged and no cited command executes inline.
- Extend the git branch seam with a bounded newest-first per-path commit-message read and reconcile the current-truth specs, M6 reference pages, command registry and change-lifecycle guide.

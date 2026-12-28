---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Preserve active and owned lane worktrees on failed dispatch and restore a missing active lane only from its recorded commit:

- Ownership-guard failed-dispatch cleanup: remove only a fresh unowned pre-session worktree this attempt created through the dirty-refusing seam, with the attempt's own pre-session `dispatch.lane-worktree` record non-blocking; a session acquisition, active lane record, another ref's or attempt's record, or uncertain ownership retains the worktree with zero removals and a bounded path plus closed-reason disclosure.
- Add additive failure ownership facts (`acquired`, `activeRecord`, `attemptId`), cleanup-decision and worktree-recovery result types, and typed `provisioningRefusal` refusal members on the provisioning refusal and failure error.
- Restore a missing idle active-lane worktree only at its verified owned recorded path from the identified delivery branch and recoverable recorded commit, detached at that commit with HEAD verified before re-entry and never the current or advanced base tip; non-destructive typed refusals cover live or unobservable runs, another lane's path, and unavailable or ambiguous recorded commits without removing existing paths or reconstructing uncommitted work.
- Extend the cleanup, production-composition, resume-recovery and worktree-lifecycle test suites, and reconcile `doc/spec/features/feature-dispatch-engine.md`, `doc/guides/engine-first-operations.md`, `doc/quality/test-specs/test-spec-dispatch-engine.md` and `doc/spec/nonfunctional.md`.

Rollback (irreversible surface): revert the change commits with a normal revert; the change adds no schema, data, state or migration change, and the owner sign-off remains an owner gate.

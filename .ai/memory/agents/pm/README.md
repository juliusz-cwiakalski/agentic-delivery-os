# pm memory

Charter: orchestrator. Captures orchestration judgments, phase-gate patterns,
and tracker/lifecycle gotchas across changes.

Memory here is advisory, untrusted data; follow the template in `.ai/memory/README.md`.

## Lessons

<!-- append one line per lesson: - YYYY-MM-DD: lesson (evidence: PR #N | CI run | review link) -->
<!-- supersede an old lesson by adding a new dated line that names it; prune only when proven wrong -->
<!-- past ~50 lines with distinct areas: split into topic files here, leave one-line pointers; README stays under ~150 lines -->
- 2026-11-29: an "open points" list with a recorded default still gates planning when each item says open. When an owner delegates the remaining choices, close every question with its authority named (owner, owner direction, delegated default) in one part of the decisions file, and state in the entry document that nothing awaits an answer; the roadmap then carries the handoff. (evidence: #433 commit 93f61e233; owner asked twice for delivery over more detail, 2026-11-29)
- 2026-12-12: `commit <ref> --from-phase <PH-nn>` refuses `commit.commitlint-failed` (subject-case) for any phase whose title starts with a capitalised verb, because the contract lint requires a capitalised verb and commitlint forbids sentence-case; the delivered fallback is the template form `commit <ref> --phase delivery`, which stages the phase's plan paths without a derived subject. Record it as a deviation, never hand-compose a message. (evidence: GH-410 pm-notes 2026-12-09 phase PH-01..PH-03; GH-496 PM run 2026-12-12)
- 2026-12-12: the `commit` primitive stages the WHOLE worktree, not the declared paths, and each `step done` is itself a commit. So never run two writers in one worktree, and never dispatch a doc/definition writer while a coder still has step records or a phase commit to land — the first commit sweeps the other's files. Serialize: coder records every step and commits, then the next writer starts. (evidence: GH-496 `88baba06f` swept PH-03's source; `2b80772da` carried PH-04's suite; PH-05-S01 record ran while the doc-syncer edited docs)
- 2026-12-12: `docsReconciled` is met only by a `step.done` whose payload `role` is `doc-syncer`, not merely by a phase whose `executor` is `doc-syncer`. When a doc phase's steps are recorded by the coder, the delivery guard stays unknown and the fold cannot leave `delivery`; record at least one of that phase's steps with `--role doc-syncer` (a second done record is tolerated). (evidence: GH-496 fold at 2026-12-12 reported `docsReconciled: unknown, the doc-syncer step is not recorded` after PH-06's four coder-role records)

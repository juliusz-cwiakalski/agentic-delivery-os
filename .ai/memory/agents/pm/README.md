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

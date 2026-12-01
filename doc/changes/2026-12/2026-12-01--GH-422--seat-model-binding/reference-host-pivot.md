# GH-422 reference-host pivot (AC-F5-4, clause (a))

The in-change, gated half of the ticket's acceptance: the delivered pivot reads
the recorded store groups of ONE pre-change lane on this host and classifies
them against the nominated profile. The ticket's "matches seat for seat" is the
POST-MERGE OBLIGATION of clause (b) below and is **not** claimed here.

## 1. What was read

| Fact | Value |
|---|---|
| Lane | `GH-412` (a delivery lane of this repository that ran before this change) |
| Read surface | the `dispatch status <ref>` verification read: the comparison computed at read time over the one declared identity-only projection, appended nowhere |
| Path read | the **live projection** (the lane carries no `dispatch.seat-binding` record, so no recorded pass exists to read) |
| Lane record's `seats[]` | **absent** — the pre-change record shape |
| Disclosed basis | `resolved-at-read` (the set is resolved from the current configuration for the recorded nomination `delivery`, marked non-authoritative, never written back) |
| Sessions read | 2 recorded session identities of the lane |
| Nomination | `delivery` |
| Read instant | `2026-12-01T21:30:16.103Z` |

The read selected no `cost` column, no `tokens_*` column and no body, text,
parts or tool-output path: it reads no account figure and no content.

## 2. One line per recorded group

Group grain `(session, agent, recorded model, verdict)`, in the record's own
order (the roster order of the recorded agent, then session identity, then
recorded model — all ascending byte order):

| Session | Agent | Recorded model | Verdict | Binding model |
|---|---|---|---|---|
| `ses_de0e81466ffekIZj7ZEaaN0gKk` | `pm` | `deepseek/deepseek-flash` | `diverged` | `zai-coding-plan/glm-5.3-flash` |
| `ses_de11fb9b2ffeZgQp8qspeCqtkt` | `pm` | `deepseek/deepseek-flash` | `diverged` | `zai-coding-plan/glm-5.3-flash` |

Per-verdict counts: `matched 0`, `diverged 2`, `unobserved 0`, `unbound 0` — over 2 recorded group(s) and 2 `(attempt, session, agent)` divergence identities.

## 3. Per-seat rollup

One row per seat that the lane's groups name, with its group count, its
**distinct recorded models** and its verdict set. Every seat carrying more than
one group is named: `pm`.

| Seat | Groups | Distinct recorded models | Verdicts |
|---|---|---|---|
| `pm` | 2 | `deepseek/deepseek-flash` | `diverged` |

The group counts sum to the entry count (2 = 2), and the seat set is the entries' seat set.

## 4. The nominated profile's binding, beside it

`bootstrapper` → `bootstrapper` (`zai-coding-plan/glm-5.4`)
`ceo` → `ceo` (`zai-coding-plan/glm-5.4`)
`ceo-assistant` → `ceo-assistant` (`deepseek/deepseek-flash`)
`coder` → `coder` (`deepseek/deepseek-flash`)
`committer` → `committer` (`deepseek/deepseek-flash`)
`decision-advisor` → `decision-advisor` (`zai-coding-plan/glm-5.4`)
`decision-critic` → `decision-critic` (`zai-coding-plan/glm-5.4`)
`designer` → `designer` (`zai-coding-plan/glm-5.4`)
`doc-syncer` → `doc-syncer` (`deepseek/deepseek-flash`)
`editor` → `editor` (`zai-coding-plan/glm-5.3-flash`)
`external-researcher` → `external-researcher` (`deepseek/deepseek-flash`)
`fixer` → `fixer` (`deepseek/deepseek-flash`)
`image-generator` → `image-generator` (`deepseek/deepseek-flash`)
`image-reviewer` → `image-reviewer` (`zai-coding-plan/glm-5.4`)
`meeting-organizer` → `meeting-organizer` (`deepseek/deepseek-flash`)
`plan-writer` → `plan-writer` (`zai-coding-plan/glm-5.4`)
`pm` → `pm` (`zai-coding-plan/glm-5.3-flash`)
`pr-manager` → `pr-manager` (`deepseek/deepseek-flash`)
`readiness-reviewer` → `readiness-reviewer` (`zai-coding-plan/glm-5.4`)
`review-feedback-applier` → `review-feedback-applier` (`deepseek/deepseek-flash`)
`reviewer` → `reviewer` (`zai-coding-plan/glm-5.4`)
`runner` → `runner` (`deepseek/deepseek-flash`)
`spec-writer` → `spec-writer` (`deepseek/deepseek-flash`)
`test-plan-writer` → `test-plan-writer` (`deepseek/deepseek-flash`)
`toolsmith` → `toolsmith` (`zai-coding-plan/glm-5.4`)

## 5. Classification correctness and its stated limit

The same declared projection was enumerated a second time and compared
one-for-one against the entries: every recorded group appears exactly once, each
carries the verdict its recorded model and binding imply under the closed rule
(`matched` when the identities are equal, `diverged` when both are present and
unequal, `unobserved` with the closed reason when the group states no model
identity, `unbound` when the recorded agent has no binding entry), and
`basis` is `resolved-at-read` because the lane's record carries no recorded
set. Any of the four verdicts is a correct outcome and is reported as observed:
this lane ran before the binding existed, so `diverged` is the correct
classification rather than a defect of the read.

**The limit**: the second enumeration runs through the same declared projection,
so it validates the classification over what the projection yields and **not**
the projection's completeness. That half is `TC-SEATB-PIVOT-001`'s
group-for-group comparison against the delivered grouping, and no completeness
claim is made here.

A reading of this evidence that smooths a `diverged` group into a match, drops a
group, collapses a multi-group seat into one line, or presents the
`resolved-at-read` set as the lane's recorded set fails the case.

## 6. Clause (b): the post-merge obligation, never claimed satisfied

The ticket's "the recorded seats match the nominated profile, seat for seat" is
**not claimed at this commit** and is not claimed by any artifact of this change.
It is discharged by the **first lane dispatched after this change merges**, read
back on the ticket with the same per-group lines and the same per-seat rollup —
compared row by row, with every seat carrying more than one recorded group
reported explicitly rather than assumed to run one model, so a seat that ran
more than one model is a non-match — and the per-verdict counts, with no account
figure. `dod_check` records it as outstanding.

## 7. What this lane does not show

This pre-change lane's store records one grouped identity per session — the
session's own `pm` pair — so the evidence classifies the groups the store
holds and makes no claim about the wider 25-seat roster, which is clause (b)'s
subject. No account figure of any kind appears in this document, and no lane was
dispatched, parked, stopped, resumed or synthesised to produce it.

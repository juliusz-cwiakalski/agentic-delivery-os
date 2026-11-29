---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/doc/planning/concepts/structured-change-artifacts/examples/small-GH-389/README.md
---
# Worked example: GH-389, a small configuration change

Status: illustrative. The change, its diff and its figures are real and public. The artifacts
beside this file are what Jaiship would have produced; their sessions, timestamps and durations
are invented. The rules are in `../../14-review-decisions.md` and
`../../15-classification-and-rounds.md`.

## The change

GH-389 moved ten of the 24 seat lines of the delivery profile in `.jaiship/config.yaml` to
`zai-coding-plan/glm-5.4`: the eight judgment seats and the two visual seats. The owner gave the
mapping as a live instruction. Three test files followed: the two reference suites, which assert
the committed configuration literally, and `TC-LAYER-001`, which compared the file with two
committed digests and failed on the edit. Five files, +86 and -54, squash commit `f5dc7a348`,
25 CI checks green, no review, one hour and ten minutes.

## Classification

| Fact | Finding |
|---|---|
| Surface | One configuration file: which model runs each of the 24 delivery agents, the coder and the reviewer included. If it is wrong, every later delivery changes. No credential value changes. |
| Decisions | Two. DEC-01 is the mapping of the owner. DEC-02, what `TC-LAYER-001` asserts in place of its digests, was taken in delivery; the real change left it in a commit message. |
| Oracle | The two reference suites (91 cases), `TC-LAYER-001` (3 cases) and the CI battery. Kind `infra`, the row "Infra or config" of `../../16-testing-in-a-change.md`. |
| Flags | Proposed and confirmed: `protected-path`. None removed. |
| Shape | Flagged: the light shape, the pre-code reader and a deep review. One phase, one step, three criteria. |

`protected-path`, in two sentences. `.jaiship/config.yaml` decides which model runs each
delivery agent and which CI job is authoritative, and in the design it holds the command
allowlist as well. The tests of the repository pin the text of the file, so no run shows that
the new model answers or reads an image.

The example assumes that the surface map lists `.jaiship/config.yaml` as protected; the pack
lists no map entries. No other flag is earned: nothing here is authentication, persistence, an
interface another client consumes, CI or deploy plumbing, or a new runtime pattern; one revert
undoes the change; and the reference suites catch a seat moved by mistake. Where one is unsure,
the rule is the heavier shape.

## As delivered, and under the design

| Artifact or check | As delivered | Under the design |
|---|---|---|
| Planning | No specification, test plan or plan file; three notes in a 43-line ledger | One contract of 222 lines at revision 5: 3 criteria, 3 obligations, 4 verified facts, 2 decisions, 1 phase |
| Readiness | Not run as a session; waived | A preflight and one pre-code round with no material finding. Nothing to waive |
| Review | Not run; no pull-request review or comment | One reviewer round: every command re-run, one mutation, one useful finding, which the PM accepts at the definition of done |
| Progress | 9 of 11 phases stamped, every `started` null; the pull request stamped before it existed | State is a fold over the event log; a step is done only on a recorded green run |
| Proof | The local gate run left no evidence | Each obligation has a run with counts and an evidence reference |
| `TC-LAYER-001` | Found by a failing suite; settled in a commit message | A failed run (94 run, 2 failed), a typed finding, the card returned, a revision with a criterion and a decision |
| The waiver | Cites a record that resolves to no committed file; the merge primitive refused it | Not needed. A waiver, where one exists, is an event with a reason, an approver and an expiry |
| Commits | `jaiship commit` refused; three commits written by hand | Artifact commits by the tool, each with a session and a role; code commits with the phase title |
| Merge | Through the platform | Through the merge primitive, on the recorded proofs |
| Cost | Not recorded | One row per change in `measurement-baseline.yaml`; every figure reads `unavailable` |

## What is real, and what is not

Real: the diff, the seat mapping, the case titles, the counts 91 and 3 and their sum 94, the
literal search, the merge refusal. Invented: every session, run, digest and timestamp, and the
reviewer's finding, since no review happened. The pre-code reader found nothing: the digests
are a fact that a run shows.

The repository names its cases with two words before the number (`TC-POL-SEAT-005`), and the
grammar admits any number of them, so the card cites `TC-LAYER-001` as its suite names it and
mints `TC-01` for the seat matrix case, which has no identifier and is named by its title.

## The event log

`events.jsonl` is an illustrative record of the facts above: every session, run, commit identifier,
digest, timestamp and duration in it is invented. The excerpt starts at the classification;
revisions 1 and 2 of the contract (the first two facts) are cut from it. A finding's life cycle is
in the log: raised, the fixer's resolved, the verdict's closed, the PM's accepted.

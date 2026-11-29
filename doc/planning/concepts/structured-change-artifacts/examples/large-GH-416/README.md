---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/doc/planning/concepts/structured-change-artifacts/examples/large-GH-416/README.md
---
# Worked example: a large change under the design (GH-416)

Status: Illustrative; governed by `14-review-decisions.md` (decisions 11 to 65) and `15-classification-and-rounds.md`.

## The change

GH-416, "A lane pushes its own last evidence commit before it stops", delivered in this repository: 129
files, about 12.6k inserted lines. The push of a lane's last two evidence commits belonged to the dispatch
wrapper, so a lane whose wrapper died kept them local and its pull request head lagged by one commit. The
change gives the lane a prompt-required command, `push <ref>`, over the delivered push seam; one durable
record folded into the attempt's evidence; a `lanePush` fact on `dispatch status`; a closed refusal
vocabulary; and a decision record. Every fact here is public: it comes from the merged change, its four
artifacts and its six review records.

## Classification

| Fact | Decision | Why |
|---|---|---|
| Surface | The tool's own delivery: a remote write from the lane session, a record kind in the state store, a command and an instruction every lane runs | Wrong, it pushes a wrong head, writes a false evidence fact, or sends every lane down a wrong tail. |
| Decisions | Seven, taken before any code; one needs a record (DEC-07), and the pre-code reader ruled twice on one (DEC-04) | The contract grows with them: one line of choice, one of purpose, the consequences. |
| Oracle | Bun suites under `tests/` and the invariant scripts behind `pnpm check`; a local bare git remote for the one act that spawns git | Proof is a native test or a command with an expected exit. No live run exists. |
| Kind | `feature` | The command, the record and the fact are new behavior. |
| Proposed by the tool | `data`, `contract`, `first-of-a-kind`, `protected-path`, `security` | By path: the state store and the record ledger, the CLI commands, the contracts modules and the agent definitions, the protected list (the agent definitions), the seam that runs under the checkout's credentials. By history: the first session-side remote write, and the first record a session appends. |
| Confirmed | `data`, `contract`, `first-of-a-kind`, `protected-path` | Each names a surface the diff touches, and none rests on wording. |
| Removed by the owner | `security` | VFACT-05 verifies that the surface is not touched: the seam resolves no credential and the act reuses the ambient credential chain; the leak check on git's failure text is an obligation (TC-LCAUSE-002). |
| Added at review round 1 | `thin-coverage` | A coverage run counts lines, and the seam's lines run under injected runners, so intake does not propose it. The reviewer's mutation shows the tests cannot catch a regression in the argv (RFIND-31); the finding adds the flag and its add-on, a characterization test (PROOF-09). |
| Shape | Phased | Three phases, four steps, seven decisions. The note `phase-map` of the contract says which of the real nine phases each one merges, and why. |

The PM removes nothing. It confirms four flags and publishes an owner gate for `security`, which
only the owner removes (`blockers publish`); the owner answers it (`blockers answer`), and the tool
records the removal and its reason. The removal is the owner's answer, not a command of the PM, and
VFACT-05 is recorded before the gate is published. The surface map and the protected list are
proposals for this repository (T4 in `17-roadmap.md`). The example assumes the entries the table
names.

## As it was, and under the design

| | As delivered | Under the design |
|---|---|---|
| Artifacts | Four files of 5,145 lines and 501KB as merged (435KB when measured in flight): specification 101KB in 25 sections, test plan 156KB with 31 cases, plan 135KB (86 percent comments), ledger 37KB; plus 1,221 lines of review records | One contract of 515 lines and 28KB. Typed open items of 48 lines and 2KB. One handover entry per phase, the one shown is 893 bytes. An event log, of which the excerpt holds 56 events in 56 lines. |
| Writers | Three writers, and a PM who wrote the ledger by hand five times; one malformed note failed `lint.notes.malformed` | One contract author. The tool writes every stored file, on typed commands. |
| Before any code | One reopen of the specification (about 2.5 hours); three failed readiness rounds and a narrow confirmation | The preflight: three mechanical findings, closed by the lint. The pre-code reader: three rounds, each earned by a material finding; the ceiling stops a fourth and the PM decides. |
| Scope | Eight files changed outside every declared phase, and were declared after the fact | An undeclared path is recorded as `change.paths.undeclared`, a warning and a learning signal; the lint fails only on a path outside the scope or on a protected one, before the commit. |
| Review | Two rounds: FAIL (1 critical, 1 high, 3 medium, 5 low, 3 info), then PASS; the fixes of round 2 had no re-review | Three rounds by the rules: round 2 carried a material finding in changed code (RFIND-43), and a large change earns a third on that. |
| Proof | 13,136 passing tests certified an act that always failed | A recorded run per obligation on the candidate, and a base leg for the acceptance obligations. The seam is red on the base leg by a failed assertion, once the characterization obligation exists. |
| Reads | 15.1MB read through the read tool, about 35 times the artifact set | A bundle per role and moment; the read telemetry measures what each role fetched. |

## What the design would have changed, and what it would not

It removes three failures by construction. One contract cannot drift against itself: the first readiness
round opened on three artifacts that told three incompatible stories about the seam's two guards, and the
plan author had corrected the test plan against the code and the plan in four places. A ledger the tool
writes cannot be malformed. A diff checked against declared paths cannot carry an undeclared file
unnoticed: the tool records each one, and the reviewer's finding RFIND-35 has the eight declared in
revision 6.

It bounds the rounds, and it keeps the judgment. The three pre-code rounds map onto the three readiness
rounds, each earned by a material finding in the one before; the third was allowed because a decision had
changed. Where the safe-ref predicate may live under the repository's pins is repository knowledge, and it
would cost one failed placement: the design keeps that failure the same finding (RFIND-04) and gives the
author one more fix before the PM steps in.

It would not have caught the invalid argv before review. No flag proposed at intake reaches it, because the
seam's tests execute every line. The reviewer caught it in round 1, as in the real change. The design adds
that the catch earns a flag, an obligation and a recorded red on the merge base.

It does not shrink the decisions. Seven decisions, eleven non-goals and seven criteria are carried whole.
The contract is a fraction of the four files because nothing is restated, not because something is left
out. Its path lists and the steps are shortened, and its identifiers are the contract's: the criteria are
AC-01 to AC-07 in the order of the real table, the decision record is named in words, and an interface
is cited by a name and never by a number, as the identifier catalog requires. `API-PUSH`,
`API-DISPATCH_STATUS` and `API-PUSH_SEAM` are the three surfaces of the contract in upper case.

It does not prove a token saving. The real totals are in `cost.md`; the figures per phase were never
recorded.

## The files

| File | Shows |
|---|---|
| `chg-GH-416-contract.yaml` | The contract at revision 7: 7 criteria, 5 verified facts, 7 decisions, 2 open questions, 9 obligations over 8 test cases, 3 phases, 5 flags, 1 note. It validates against `schemas/contract.schema.json`. |
| `chg-GH-416-open-items.yaml` | The PM's open items after the second pre-code round: two owner questions with defaults, two decisions to take, one blocker. |
| `brief/` | The PM brief after the intake, mid-delivery and before the definition of done. |
| `bundles/` | The coder's bundle for PH-02, the pre-code reader's for round 1, the reviewer's for round 1. |
| `chg-GH-416-handovers.yaml` | The handover of PH-01, drafted by the tool and confirmed by the coder. |
| `preflight.md` | The preflight on revision 7, and the three findings of its first run. |
| `events.jsonl` | An excerpt of the event log: the capsule, the classification and the owner's gate, seven contract writes, three pre-code rounds, the steps, three review rounds, the reopen, the verdict, and the material findings raised, claimed and closed. |
| `findings.yaml` | 54 findings with a category, a materiality and a status at the definition of done (48 closed, 2 withdrawn, 4 accepted), and the six round decisions they produce. |
| `cost.md`, `dod.md` | The cost view; the definition of done with the two legs and the add-ons. |

## The event log

`events.jsonl` is an illustrative record. The structure and the facts are real: the rounds, the
findings, the verdicts and the counts come from the merged change. The session identifiers and the
durations are invented; so are the timestamps and the identifiers of the contract's commits, which
keep the order of the events. The envelope is the capsule's nine keys; version 3 adds the six kinds
`step.done`, `review.finding`, `gate.run`, `round.decision`, `change.classified` and
`contract.written`, and a round's verdict sits in its `round.decision`. Only the material findings
are listed as events, each raised and then closed; `findings.yaml` lists all of them at the
definition of done.

## What is invented

Identifiers, timestamps and durations in the events are placeholders that keep the order. No leg of any
obligation was ever run: `dod.md` states the statuses the design would record. The rules add one review
round to the real two, because the real round 2 carried findings the pack's definition makes material. The
seventh criterion says "a surface of the tool" where the real one says "a product surface", to keep the
vocabulary of the pack.

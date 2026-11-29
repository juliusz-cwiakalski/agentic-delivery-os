---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://www.x.com/juliusz)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/doc/planning/concepts/structured-change-artifacts/04-cli.md
---
# 04. The command surface

Status: **Proposal** (2026-11-28). Governed by `14-review-decisions.md` and by sections 15 to
18; where this file and they disagree, they win.

## Commands

Agents read through bundles and write through typed commands. Two rules hold for every command
(decision 51): no command is interactive, and every write prints the state and the next allowed
command.

| Command | Run by | Writes | What it does |
|---|---|---|---|
| `contract set <ref> [--from-file <file>] [--section <id>]` | author | the contract, or nothing | with a file, the author's first write (the sections the author owns, in one pass) or a whole section; without one, prints the form: the schema as a template with the tool's proposals, carrying no identifier |
| `contract add <ref> --section <id> --from-file <item or list>`, or flags | author | the contract | appends one item, or a list, to a list of the section; at intake, `--section facts` writes the facts section. A creation carries no `--id`: the tool allocates one in the same write and returns it, and a reference between two new items of one batch uses a temporary alias (decision 66). `--id` names an item that already exists and is an update |
| `contract revise <ref> --reason <text> [--finding RFIND-<nn>] --from-file <form>` | author | the contract | a new revision with a recorded reason; identifiers are kept; an item that stops applying is marked superseded |
| `contract classify <ref> [--confirm <flags>] [--remove <flag> --reason <text>]` | the tool proposes, the PM confirms | the contract, section 7: the contract exists from intake | the flags from the paths against the surface map read from the merge base, the kind, the shape and the tripwire. `--remove` is the PM's for four flags only; the other four are removed by the owner's answer to a gate |
| `contract show <ref> [--since-revision <n>]` | any | nothing | renders the contract, and what changed since a revision, for a person and for pull-request mode; the tool-written files are `-diff` and `linguist-generated` in `.gitattributes` (decision 52) |
| `contract ids <ref>` | any | nothing | the identifier index: every identifier with its kind, status, home and the revision that minted it |
| `contract conflicts <ref> <ref>` | the tool; the queue; any | nothing | the conflict verdict on the declared paths of two contracts: at admission to delivery, again before the pull request, and pairwise for every ready change in the queue (decision 53) |
| `state apply <ref> --from-file ops.yaml` | a role the policy admits | what its operations write | an ordered list of existing operations, validated as a whole and applied as one write transaction: one commit, one event per operation |
| `state repair <ref> --file <path>` | a person or an agent | that file | the repair path, from a failing lint |
| `state migrate <ref> [--dry-run]` | PM | the contract, open items | moves a change in flight; never drops content |
| `spend change <ref> [--phase <PH->] [--by role\|phase\|gate]` | any | nothing | the cost per role, phase and gate, live and after the merge |
| `workflow status <ref>` | any | nothing | the resolved change and its folded state |
| `workflow next` | PM | nothing | the state, its guards and the next step; the gated state machine (`12-deterministic-core.md`) |
| `workflow reopen <ref> <state> --reason RFIND-<nn>` | PM | events | reopens a state; a reopened step keeps its identifier |
| `step done <ref> PH-02-S03 [--handover <file>]` | the executor of the phase | handovers; events | records who completed the step, when and with what evidence; progress is an event over a stable identifier |
| `step reopen <ref> PH-02-S03 --reason <text>` | coder, PM | events | reopens a step with a reason; the contract is not edited |
| `step handover <ref> --phase <PH->` | the executor of the phase | nothing | prints the tool's draft of the handover, built from the events of the phase |
| `brief change <ref>` | PM, CEO | nothing | state plus the typed open items and the conflict verdict |
| `blockers publish` | PM | open items | a question with its default, or an owner gate with none; both carry a takeover packet |
| `blockers answer` | owner, CEO, PM | open items | the answer to a question (the PM), a waiver with its reason and its expiry (the CEO), or the signature of an owner gate (the owner, decision 61); on that signature the tool records the removal of an owner-only flag, with its reason |
| `blockers list` | PM, CEO | nothing | the open asks |
| `blockers add` | PM | open items | a blocker, with its owner and the phase it is due |
| `blockers clear` | PM | open items | clears a blocker |
| `decisions add` | PM | open items | a decision to take |
| `decisions close` | PM | open items | closes a decision with the choice |
| `review finding add <ref> [--from-file <item or list>]` | a reader | events | a typed finding from its fields, or one item or a list from a file |
| `review finding resolve <ref> --id RFIND-<nn> [--step <id>]` | the coder, after its fix | events | the fixer's claim; the next verdict, or a recorded run, closes the finding |
| `review finding accept <ref> --id RFIND-<nn> --reason <text> --expires <date>` | PM; the CEO for a material finding | events | lets a finding stand, with a reason and an expiry |
| `review finding withdraw <ref> --id RFIND-<nn>` | whoever raised it | events | withdraws a finding |
| `review finding list <ref>` | a reader; the PM and the CEO | nothing | the findings of the change, by status |
| `review rounds allowed <ref> [--allow --reason <text>]` | reader, PM, CEO | an event with `--allow` | whether a further round is allowed |
| `review verdict <ref> --round <n> --verdict pass\|fail` | reviewer | events | closes a round |
| `obligation run <ref> --leg base\|candidate [--id PROOF-<nn>] [--scope acceptance]` | gates, reviewer | events | the two legs |
| `obligation mutate <ref> --id PROOF-<nn> [--fault-set <name>]` | reviewer | an event | copies the tree, applies a fault set and records the result; the reviewer requests it and reads it, and the source stays read-only |
| `evidence put` | the tool only | the vault | stores a body under its content hash, which is what makes the body trusted (decision 63) |
| `evidence show`, `evidence get`, `evidence list` | any | nothing | the metadata of a body; a body itself, which the independent collector of `../retrospectives.md` reads; the bodies of a change |
| `evidence keep` | PM, CEO | the vault | freezes a reference, past the time to live |
| `context bundle --for <role> [--ref <ref>] [--phase <PH->] [--findings <ids>]` | any | nothing | the bundle of a role (`05-context-bundles.md`); `--ref` serves a reviewer outside a lane |
| `context get --section <id>` | any | nothing | one section on demand |
| `preflight <ref>` | any; the tool again at admission to delivery | events | the checks that run before any reader |
| `lint change <ref>` | any | events | the steps and codes in `03-schemas.md` |
| `retro conflicts <ref> --base <base>` | retrospective | nothing | the declared paths against the diff of a landed change: a learning signal (`07-parallelism.md`) |

Every command is `jaiship <command>`, is a primitive, and is mirrored to MCP as today: there
is no second API. The change is resolved from the worktree registry; `--ref <ref>` serves
CI, the main checkout and a cross-change operation. One lane, one change. Every write carries
`--role`, `--expect-revision` and `--idempotency-key`.

Today's commands: `verify change` runs beside `lint change`, and the `phase` family
(`phase list`, `phase complete`, `phase reopen`) is today's lifecycle family. The design does
not use it: T3 supersedes it with `workflow` (decision 60), and the tool records a transition
when its guard passes, never typed.

## The contract family

- Seven sections, seven values of `--section`: `goal`, `criteria`, `facts`, `decisions`,
  `proofs`, `work`, `flags`.
- The contract exists from intake: `contract classify` writes its `flags` section and
  `contract add --section facts` its `facts` section. The author's sections (goal, criteria,
  proofs, work, decisions) are written in one pass by `contract set --from-file`, and the form
  is for that write.
- An option is for one field and a form is for many. The form is a view generated from the
  schema, prefilled, carrying the revision it is based on. It is filled in
  `.ai/local/<agent>/`, never in the change folder.
- The tool allocates every change-local identifier (`15-classification-and-rounds.md`,
  section 10). A creation carries no durable identifier and returns one mapping after the whole
  write validates atomically; an update names an existing identifier and is never renumbered; an
  unknown or stale identifier fails with the identifiers that exist and the next allowed command;
  a retried command with the same idempotency key returns the same allocation (decision 66). The
  prefix and the catalog row derive the kind. The tool alone allocates `RFIND-`. A change-local
  number has two digits (`AC-01`, `PH-01`, `RFIND-01`). A step is scoped to its phase,
  `PH-01-S02`, cited in full; the parent and the group are fields, and code never parses it.
- `contract ids` is a projection, not a file: the home of a space is the allocator the
  catalog names, a section of the contract, the event log for `RFIND-`, the register for `INVAR-`.
- The proofs section is the author's. From another role the write is refused with
  `change.role.forbidden` and recorded as a finding of the category `contract`.
- `contract classify`: `--confirm` writes section 7; `--remove` records a removed proposal
  with its reason, and the PM types it for `contract`, `environment-bound`,
  `first-of-a-kind` and `thin-coverage` only, each reason citing a `VFACT-` recorded before
  the removal. For `security`, `data`, `irreversible` and `protected-path` the PM opens an
  owner gate (`blockers publish`); when the owner answers, the tool records the removal
  (decision 61). At validation, at review and before merge the tool computes the flags again:
  a new flag is a recorded change the PM confirms, and an unflagged surface escalates.

## Steps, handovers and the workflow

- At the last step of a phase the handover is the argument of `step done`: the coder edits
  the draft of `step handover` in `.ai/local/<agent>/` and passes it with `--handover`. The
  handover and the event land in one transaction.
- The pull request's URL is recorded on the delivery request (the catalogue's
  `DeliveryRequest`), not in an artifact.

## Checks, findings and proofs

- `preflight` runs the checks of `15-classification-and-rounds.md`, section 5, and exits 1 on
  a miss. It runs again at admission to delivery, because the base may have moved while the
  change waited (decision 54): a tool step that writes nothing on a pass.
- `review finding add` takes the finding's fields: `--category`, `--materiality`, `--path`
  (optional: a finding on the contract may have none), `--round` (every reader's finding
  carries one) and `--summary`, plus `--non-material-reason` when the category is design,
  contract, security or data and the finding is not material; or `--from-file` with one item
  or a list. The tool allocates `RFIND-`.
- A finding's life cycle (decision 50): `review finding resolve` is the fixer's claim, with
  `--step` or a note; the next verdict, or a recorded run for a mechanical finding, closes it.
  `review finding withdraw` is for whoever raised it. The definition of done requires every
  finding to be `closed`, `withdrawn` or `accepted`.
- `review rounds allowed` prints the reader, the rounds run and whether each was substantial,
  whether the change is large, the ceiling, and `allowed` with the rule that decided; `--allow`
  records a ceiling raised by the PM or the CEO (`15-classification-and-rounds.md`, part 6).
- `obligation run --leg base --scope acceptance` runs the acceptance obligations once per
  change, on the merge-base tree taken by digest with the change's test files added. Only a
  failed assertion is a red. `--leg candidate` runs the required obligations on the merge
  candidate; a result is `STALE` when the candidate, the obligation, its watchlist or its
  environment changes, which the `environment` fingerprint of a run tells (`03-schemas.md`).
- Every verify command names the CI job it mirrors (`mirrors`), and the lint checks it.

## State, cost and evidence

- `state apply` (decision 51): `ops.yaml` is an ordered list of operations that exist as
  commands; the list is validated as a whole before anything is written. Ten findings and a
  remediation step are one command and one commit.
- `state repair` is accepted only on a file that `lint change` rejects, and only if the
  repaired file passes. It commits with a `Repaired-By` trailer. The metric is the tool-written
  share of artifact changes, 95 percent or more after the pilot.
- `state migrate` reads the files a change in flight carries and writes the contract and the
  open items in one commit. It refuses to drop content (`change.migrate.loss`); `--dry-run`
  prints the mapping (`08-migration.md`).
- `spend change` prints, per role and per phase, the sessions, the tokens and the minutes, and
  per gate the rounds and the findings by category and materiality. Live cost is a join of the
  harness telemetry by `runId` to the phase and the gate; one row per change reaches
  `measurement-baseline.yaml` at closeout (`03-schemas.md`). It answers after the merge.
- The evidence vault (decisions 57, 67 and 68): host-level, under the configured state root and
  beside the telemetry, identified by a stable repository identity, a qualified change identity,
  an attempt identity and the content hash; it outlives the worktree, and the branch is metadata
  rather than identity. Every record names its producer, the commit and tree, and an environment
  fingerprint, and says whether it is claimed, tool-observed or independently verified. `evidence
  put` is the tool's only. A body is kept 90 days after closeout by default, at most 10 MB per
  body and 200 MB per change, and `evidence keep` pins a reference past its time to live; a body
  that is refused or absent is reported, and an obligation without a body is never shown green.

## The write transaction

Every write runs the same steps, in order:

1. Resolve the change, and check one lane, one change.
2. Take the per-change lock. A lock not taken in bounded attempts is `change.lock.busy`.
3. Check the idempotency key. A key already applied to this change returns the recorded result
   and writes nothing.
4. Compare the file with its committed version. A difference is a hand edit: refuse with
   `change.file.diverges`.
5. Check the expected revision. Anything else is `change.revision.stale`.
6. Check the role. The check is the policy layer of `../agent-primitive-surface.md`, enforced
   at the port with a token bound to the agent, the change and the action family. A command
   the role may not run is `change.role.forbidden`.
7. Validate against the schema, the references, the command policy and the secret scan. A
   refusal writes nothing.
8. Emit the canonical bytes. Write them to a temporary file in the same directory and rename
   it over the target.
9. Append the event. When a gating append fails, restore the file and fail the command.
10. Stage the written files only: the artifact file and, when an event was appended, the event
    log. Compare the staged blob with what was written. Commit with the trailer.
11. Release the lock and report the commit, the revision and the lint result.

`--dry-run` prints the diff and the message. Every write commits: the tool commits on the
branch are the audit trail, the integration branch receives one squash commit per change, and
code never shares a commit with an artifact.

## Provenance

The tool derives the subject and the body of an artifact commit without a model call
(`12-deterministic-core.md`). The trailers are:

```text
Jaiship-Tool: contract add@0.1.0
Change-Ref: GH-77
Artifact-Revision: 4
Session: 018G2E7635NQKQA268RYJJDZ43
Role: pm
Harness-Instance: opencode 1.7.0
Idempotency-Key: ef0c971b-be32-4cf8-8900-3801bca0168c
```

A repair carries `Repaired-By` instead of `Role`. The harness instance is the configured
harness, its kind and its observed version.

| The trailer proves | The trailer does not prove |
|---|---|
| Attribution by convention: the blob equals the canonical emission of the parsed file, the commit of the write is in the event log, and the declared session and role can be compared with the lane's session report | Identity. Every lane agent calls the same CLI as the same operating-system user, so the role is a claim and the trailer is a string an agent could write |
| That a hand edit did not ride into a tool commit: a file that differs from its committed version is refused, and only the written files are staged | That the content is right. The lint and the readers judge it |
| That a repair was a repair: it starts from a file the lint rejects | Tamper evidence. A signature is optional; signing the merge commit is the owner's choice (Q16) |

CI fails a commit that touches a stored file, a file carrying `generatedBy`, without the
trailer (`change.provenance.missing`). Memory candidates, which agents write, are out of its
scope. On one host with one operating-system user these rules raise the bar and make a bypass
visible: a commit without an event, a role without a session, a blob that is not the canonical
emission. They do not make it impossible.

## The command policy

The tool runs a command that a contract or a ticket cites only under this policy. The
preflight, `obligation run` and `obligation mutate` run under it.

1. **Allowlist.** The argument vector must match a prefix on the repository's allowlist. The
   allowlist is read from the merge base, like the surface map: a change must not widen its
   own allowlist.
2. **No shell.** The command is an argument vector. The tool never hands it to a shell, so
   there is no pipe, redirection or substitution.
3. **Working directory.** `cwd` is resolved and must lie inside the worktree.
4. **Environment.** A minimal environment without credentials: no tracker token, no git
   credential, no secret from the host.
5. **Egress.** Denied by default, with an allowlist per contract.
6. **No raw API.** A subcommand that takes an arbitrary endpoint and verb is blocked.
7. **Payload cap.** The size of what a command sends and returns is capped.
8. **Ticket hints.** A command whose origin is the tracker must name a known gate or an
   existing test path. It is never a free argument vector.
9. **Origin.** Every command carries it: `tracker`, `author` or `tool`.
10. **Shown to the reviewer.** Every command the tool runs, with its origin and its result, is
    in the reviewer's bundle.

A command that fails the policy is refused with `change.command.not-allowed`, nothing runs, and
the denial is an event that carries the policy decision id (decision 64). An allowlist is
declared per repository, in `.jaiship/config.yaml`; everything else is refused:

```yaml
commandPolicy:
  allow:
    - [pnpm, test]
    - [pnpm, typecheck]
    - [node, bin/export.js]
    - [git, grep]
```

## Open items, sign-offs and waivers

- `blockers publish` and every sign-off carry a takeover packet (decision 64): why the item
  escalated, the current state, the attempts, their results, the remaining options, the risk,
  the safe action and the links (`../software-delivery-autonomy.md`). An owner gate carries no
  default: it blocks until the owner signs, and the signature is recorded as an event.
- A waiver follows the policy object of `../policy-as-code.md`: an exception with a reason, an
  expiry and a provenance. A result it covers is `WAIVED`, never `PASS`
  (`16-testing-in-a-change.md`).

## The error model

- Exit 0: the command completed and returned its declared verdict. Warnings may be present.
- Exit 1: refused, invalid, or a negative verdict. Nothing was written.
- Exit 2: a platform, state or provider failure prevented the operation. The file is unchanged.

The JSON envelope carries `code`, `detail`, `path` and `field`, and what applies of `expected`,
`actual`, `command`, `origin` and `retryable`:

```json
{
  "code": "change.command.not-allowed",
  "detail": "The command is not on the allowlist of this repository.",
  "path": "proofs.obligations[2].command",
  "field": "argv",
  "command": ["curl", "-s", "https://example.invalid/status"],
  "origin": "tracker"
}
```

Step 7 of the transaction raises the lint's codes too; their table is in `03-schemas.md`. The
transaction and the other commands add:

| Code | Meaning |
|---|---|
| `change.revision.stale` | the expected revision is not the file's revision |
| `change.lock.busy` | another write holds the change; retryable |
| `change.file.diverges` | the file differs from its committed version: a hand edit, which goes through `state repair` |
| `change.role.forbidden` | the role may not run this command |
| `change.resolve.ambiguous` | two candidates for the current change; the command never guesses |
| `change.branch.behind` | the branch is behind its base; the PM syncs first. A write never rewrites history |
| `change.file.legacy` | a write to a file a change in flight carries |
| `change.migrate.loss` | the migration would drop content; it names what has no note |

## What agents may and may not do

May: read through `context bundle` and `context get`; write through the typed commands of
their role; run `lint change`, `preflight` and the gates.

May not: edit or write a stored file; run `git add` or `git commit` for one; read a whole
artifact when a bundle exists; run a command outside the policy through the tool; write the
proofs section unless they are the author. A reviewer outside a lane never edits the contract:
it reads with `context bundle --for reviewer --ref <ref>` and runs `obligation run`,
`obligation mutate` and `review finding add` (decision 52). A plain pull-request comment becomes
a finding when the PM records it with `review finding add`, so the definition of done sees it
(decision 76, Q61).

The envelope never contains the change folder or an artifact path. `context get --raw` is for
debugging. Reads are behavior, not a security boundary. The write deny comes after the pilot
shows accidental edits, and it is a per-harness capability: where a harness cannot deny, the
tool reports the degradation visibly.

## Examples

One neutral change: `GH-77`, a `--json` output for an export command. Every write carries
`--expect-revision` and `--idempotency-key`; the examples show them on the first only.

```bash
# A criterion and its obligation, in two writes. The tool allocates each identifier and returns
# it; the second write cites the first's.
jaiship contract add GH-77 --section criteria --role pm --type example \
  --statement "Given a finished export, when --json is passed, stdout is one JSON document that parses." \
  --expect-revision 3 --idempotency-key ef0c971b-be32-4cf8-8900-3801bca0168c
# answer: AC-01
jaiship contract add GH-77 --section proofs --role pm --criterion AC-01 \
  --establishes "The JSON branch produces a document a script can parse." \
  --observable "The stdout of export --json, captured as one string." \
  --predicate "The string parses as one JSON object whose jobs array is not empty." \
  --method test --test TC-EXPORT-001 --not-proven "Not a failed export." \
  --expected-on-base red --required-for-merge
# answer: PROOF-01
```

```bash
# Progress, a finding, and whether another round is earned.
jaiship step done GH-77 PH-01-S01 --role coder
jaiship review finding add GH-77 --role reviewer --round 1 --category coverage \
  --materiality material --path tests/cli/export-json.test.ts --cites PROOF-01 \
  --summary "The test stays green with the JSON branch removed."
jaiship review rounds allowed GH-77
```

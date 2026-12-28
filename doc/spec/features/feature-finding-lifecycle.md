---
ados_distribution: internal
id: SPEC-FINDING-LIFECYCLE
status: Current
created: 2026-12-07
last_updated: 2026-12-26
owners: ["engineering"]
service: delivery-os
summary: "The review finding life cycle: findings as `review.finding` events over a tool-allocated `RFIND-<nn>`, the five statuses and the transitions between them, the ten categories and their route by category, the three materialities and the non-material reason, the escalation a material finding in design, contract, security or data earns (its flag, that flag's add-ons and the `contract classify` command, never a severity word) and the process finding a material code finding on a missed surface is filed as, the earned-round rule with its two readers, ceilings and the reviewer's request for the answer before a further round, the acceptance rule of authority plus reason plus expiry, the `review verdict` that records the round decision and closes resolved findings, the `review finding add-batch` call that raises a whole round as one commit, the definition-of-done rule that no finding stays open, and the optional `review-boundary` compaction seam on `review verdict` that evaluates the typed compaction policy with the reader-role scope and returns a structured directive or invokes an attached compaction port with trigger-only host-local telemetry."
links:
  related_changes: ["GH-436", "GH-437", "GH-521", "GH-532", "GH-553", "GH-566"]
  related_decisions: ["TDR-0101"]
  contracts:
    - "packages/core/src/contracts/review.ts"
    - "packages/core/src/contracts/capsule.ts"
    - "packages/core/src/domain/finding-lifecycle.ts"
    - "packages/core/src/domain/review-rounds.ts"
    - "packages/core/src/domain/change-brief.ts"
    - "packages/core/src/contracts/compaction.ts"
    - "packages/core/src/domain/compaction.ts"
    - "packages/core/src/messages/registry.ts"
    - "packages/cli/src/commands/review.ts"
---

# Feature: Finding Life Cycle

> **Role of this Document:** Source of truth for the review finding record, its statuses, its route, the earned round, the closing verdict and the definition-of-done rule. The workflow state that hosts a review round is [Workflow Family](feature-workflow-family.md); the capsule event envelope that carries each finding record is [Change Capsule](feature-capsule.md); the command family's reference surface is the [`review` page](../../planning/oss-tooling/milestones/m6/commands/review.md).

## 1. Overview

A finding is one `review.finding` event over a tool-allocated identifier `RFIND-<nn>`. Its current state is the fold over the change's events, so every change to a finding is an appended record and no finding is edited in place. The review family raises a finding, claims a fix against a step or a note, settles it by an acceptance, withdraws it, lists it with the definition-of-done view, decides whether a further round is earned, and records the round's verdict.

The finding life cycle has five statuses: `raised`, `resolved`, `closed`, `withdrawn` and `accepted`. A finding opens as `raised`; a fixer moves it to `resolved` with the step that addresses it or a note; the next recorded verdict closes every resolved finding; the raiser withdraws a finding that no longer stands; and the PM or the CEO accepts a finding the change ships with, by a reason and an expiry.

A finding also carries a category, a materiality and the reader's round. The category selects the role that addresses it, the materiality decides whether the finding can earn a further round, and the round is the evidence the earned-round rule reads. The fold also reports what a finding earns: the escalation a material finding in `design`, `contract`, `security` or `data` carries, and the `process` finding a material `code` finding on a surface the contract does not flag is filed as. Both are reported, never written by the read.

## 2. Business Context

### 2.1 Problem Statement

- **Problem:** A review finding kept in prose is hard to route, easy to forget and invisible at the definition of done. A resolved finding that no later verdict confirms leaves the change claiming a fix no one checked, and an accepted risk recorded without an authority, a reason or an expiry is indistinguishable from an oversight.
- **Affected Users:** The pre-code reader, the reviewer, the coder, the contract author, the PM, the CEO, and any operator reading whether a change is done.
- **Business Impact:** Every finding has one identity, one owner by category and one recorded outcome. The definition of done reads the folded records rather than a statement, and an acceptance is an explicit authority with a reason and an expiry rather than a silent waiver.

### 2.2 Goals & Success Metrics

- **Primary Goal:** One append-only finding record per observation, with a closed life cycle, a deterministic route and a definition of done that cannot pass while a finding is open.
- **KPIs:** Findings edited in place: **0**. Illegal transitions that append a record: **0**. Definition-of-done verdicts that pass with an open finding: **0**. Material acceptances by the PM: **0**.

## 3. User Experience & Functionality

### 3.1 Command surface

```text
jaiship review finding add <ref> --category <category> --raised-by <role> --summary <text>
    [--materiality <materiality>] [--round <n>] [--non-material-reason <text>]
    [--path <path>] [--line <n>] [--cites <list>] [--ticket <locator>]
    [--checkable-by <lint|reader>]
jaiship review finding add-batch <ref> --round <n> --reader <reviewer|pre-code-reader> --from-file <findings.yaml>
jaiship review finding resolve <ref> <RFIND-nn> --by <role> (--step <PH-nn-Snn> | --note <text>)
jaiship review finding accept <ref> <RFIND-nn> --by <pm|ceo> --reason <text> --expires <YYYY-MM-DD>
jaiship review finding withdraw <ref> <RFIND-nn> --by <role>
jaiship review finding list <ref>
jaiship review rounds allowed <ref> --reader <pre-code-reader|reviewer> --round <n>
    [--allow --reason <text>] [--goal-changed]
jaiship review verdict <ref> --reader <pre-code-reader|reviewer> --round <n> --verdict <pass|fail>
```

No verb reads stdin and none prompts. Every write is gating: a refused append is the command's refusal, the capsule bytes are restored, and one commit records the event log. Every commit message is rendered from a `delivery.message.context.v1` object — the change, the operation with the reader as actor and `review` as domain, the payload of that operation kind, the references, the evidence and the tool identity — through the one pure renderer and validator ([Commit Primitive](feature-commit-primitive.md)). The `state apply` context carries the stored contract's title and `changeType`, the resulting revision and a real operation timestamp. The change ref lands in `Refs`, the scope is the `review` operation domain, and a raise carries `Findings`, `Review-Round`, `Reviewed-By`, `Areas` and `Generated-by`.

### 3.1.1 A whole round lands in one call

`review finding add-batch <ref> --round <n> --reader <reader> --from-file <findings.yaml>` raises a round of findings in one call: the file carries a non-empty `findings` list, the command builds one `review.findings.raised` context carrying every finding, runs the same `state apply` transaction the generic batch uses, and lands exactly one commit. The batch is the default way a reader raises a round; the single-item `review finding add` stays for one-off use. A failing operation applies none of them and restores the capsule and the contract, so a round is either wholly recorded or not recorded at all, and the commit body lists every allocated `RFIND-` identifier so `git log` answers which gaps a round raised.

### 3.2 The five statuses

| Status | From | Who | Meaning |
|---|---|---|---|
| `raised` | the finding's first event | a reader, the coder, the lint or the preflight | the finding exists |
| `resolved` | `raised` | the fixer, with a step or a note | a claim that the fix addresses it |
| `closed` | `resolved` | the next `review verdict` | the fix is confirmed |
| `withdrawn` | `raised` | the role that raised it | the finding no longer stands |
| `accepted` | `raised` | the PM for a useful or cosmetic finding, the CEO for a material one | the change ships with it, by a reason and an expiry |

A transition outside this life cycle is refused with `change.schema.invalid` and nothing is appended. A withdrawn finding must be withdrawn by the role that raised it; an acceptance names an authority, a reason and an expiry, and only the CEO accepts a material finding. The `RFIND-<nn>` identifier is allocated by the tool from the next free number in the log; a caller never mints one.

### 3.3 The ten categories and their route

The categories are `design`, `contract`, `security`, `data`, `code`, `coverage`, `fact`, `environment`, `format` and `process`. The route follows the category:

| Category | Route |
|---|---|
| `code`, `coverage`, `security`, `data`, `environment` | the coder, in delivery |
| `design`, `contract`, `fact` | the contract author, through the PM |
| `process`, `format` | the PM, as a typed command or an open item |

A role sees a finding when it acts on it. A code finding returns the change to delivery through `workflow reopen ... --reason RFIND-nn`; a contract finding returns it to the contract author; a process or format finding is handled by the PM.

### 3.4 Materiality and the non-material reason

A reader records `material`, `useful` or `cosmetic`. A non-material finding in `design`, `contract`, `security` or `data` carries a `--non-material-reason` naming what would have to be true for it to be material. A material finding carries no such reason. A mechanical finding raised by the lint or the preflight carries no materiality and no round, and it never earns one.

### 3.5 Escalation and the process finding

Escalation is a projection of the finding's category and materiality, and of nothing else. The summary is never read for it: a severity word alone names no escalation.

| A `material` finding in | Names the flag | Declared with |
|---|---|---|
| `design`, `contract` | `contract` | `contract classify <ref> --confirm contract --role pm` |
| `security` | `security` | `contract classify <ref> --confirm security --role owner` |
| `data` | `data` | `contract classify <ref> --confirm data --role owner` |

The answer names the flag, the add-ons that flag owes ([Brief](feature-brief.md) declares the same list) and that classify command, which is the one the contract family prints for a confirmed proposal: the role is the owner's for the four owner-only flags, because an owner-only flag is declared by the owner's answer to a gate. An owner-only flag (`security`, `data`, `irreversible`, `protected-path`) is confirmed only with `--role owner`; a `--role pm` confirm of an owner-only flag is refused `change.role.forbidden` at `flags.active` before any write. A `useful` or `cosmetic` finding names none, and neither does a `material` finding in `code`, `coverage`, `fact`, `environment`, `format` or `process`.

A `material` `code` finding that names a path the surface map assigns to a flag the contract does not carry is a misclassification, not a code defect: the answer reports a `process` finding that names the missed surface, the flag it earns and the classify command that declares it ([Contract](feature-contract.md), [Config Layer](feature-config-layer.md)). The read runs only for a material code finding that names a path, and a read that could not run — a composition that supplies none, or a map that does not resolve — is reported as unreadable rather than as "no surface is missed".

### 3.6 Earned rounds

A round is earned only by a material finding in the round before. The ceiling depends on the reader and the change size:

| Reader | Default ceiling | Large-change ceiling |
|---|---|---|
| `pre-code-reader` | 2 | 3 |
| `reviewer` | 1 | 3 |

A change is large when it declares three or more phases or two or more active flags. A large change's third round also needs the goal or a decision to have changed in between, which `--goal-changed` declares. Round 1 runs for every flagged or phased change. `review rounds allowed --allow --reason <text>` records the PM's or the CEO's ceiling raise for one change as a round decision with the reason.

The answer carries the refusal in its reason and the reviewer's request — `review rounds allowed <ref> --reader <reader> --round <n>` — so a reader asks the tool before a further round instead of assuming one is earned.

### 3.7 The verdict and the closure

`review verdict <ref> --reader <reader> --round <n> --verdict <pass|fail>` appends one `review.verdict` record and closes every resolved finding at the same time. A resolution is a claim; the verdict is the confirmation. The command reports the round's earned verdict, its reason, the request that answers the next round, the closed finding identifiers and the commit. The commit subject renders from the `review.verdict` context — `chore(review): record <verdict> review verdict` — and carries `Review-Round`, `Review-Verdict`, `Reviewed-By`, `Areas` and `Generated-by`. A transition and a ceiling raise render the same way, from their own operation kind.

**Compaction boundary.** A successful `review verdict` is the qualifying `review-boundary` compaction evaluation. The runtime accepts an optional compaction boundary seam ([Harness Adapters](feature-harness-adapters.md)) carrying policy resolution, optional seam `profile`/`model`, a separate observation-only `CompactionUsageObserver`, an invocation-only `CompactionPort` and a telemetry sink. The policy is resolved through `resolveCompactionSettings(values, origins, scope)` over the typed `compaction` branch ([Configuration Layer](feature-config-layer.md)) with scope `{ role: reader, profile?, model? }`, and an invalid policy refusal fails closed with the configuration failure before the verdict event is appended. The scope role is the reader from `REVIEW_READERS` (`pre-code-reader` or `reviewer`); `readiness-reviewer` acts through the `pre-code-reader` reader role, so it resolves the same limit and no `readiness-reviewer` key is declared. Under the repository declaration (GH-566, [TDR-0101](../../decisions/TDR-0101-lifecycle-compaction-policy-declaration.md)) committed `.jaiship/config.yaml` sets base `200000` and `pre-code-reader`/`reviewer` at `220000` while shipped defaults stay `120000`. A disabled policy, `boundaries.review: false`, a scoped opt-out or unobserved/invalid usage triggers nothing and fabricates no token count. When observed `currentTokens` is at or above the resolved soft limit, no attached port returns `data.compaction` `{ recommended: true, reason: "review-boundary", currentTokens, softLimit }`, an attached port is invoked once with `{ changeRef, boundary: "review-boundary", currentTokens, softLimit, scope }` and no directive appears, and either trigger attempts one host-local telemetry record with outcome `directive` or `port-invoked`; append and port failures are non-gating. `review finding` (all verbs, including `add-batch`), `review finding list` and `review rounds` never evaluate compaction, invoke no observer or port and append no telemetry. The shipped production composition attaches the read-only opencode usage observer through `createProductionCompactionSeam` and no compaction port, so a review boundary with observed usage at or above the declared soft limit returns `data.compaction` and writes one telemetry record while unobserved usage fabricates no token count.

### 3.8 The definition of done

`review finding list <ref>` carries `definitionOfDone`, a pure projection over the folded findings. A finding is settled only when it is `closed`, `withdrawn` or `accepted`. Any other status is open, `met` is false, and `openFindings` names every one. The dod state's guard reads the same rule: every finding must be settled before the state completes.

### 3.9 Edge cases and refusals

- A finding identifier that is not recorded, or not an `RFIND-<nn>`, is refused.
- Only a raised finding resolves, is accepted or is withdrawn; a resolved finding moves only through the next verdict, and a closed, withdrawn or accepted finding is terminal.
- An acceptance without a reason or an expiry is refused; a material acceptance by the PM is refused with `change.role.forbidden`.
- A finding outside the ten categories, or a reader finding without a materiality or round, is `change.schema.invalid`.
- A refused append restores the capsule bytes, so a failed write leaves no partial finding.

## 4. Technical Architecture & Codebase Map

### 4.1 High-level design

The life cycle, the escalation, the round rule and the definition-of-done view are pure functions over the folded events. The command handler reads the contract and the events, builds the append, appends through the capsule runtime, commits the event log and returns the folded finding with what it earns. The CLI edge owns rendering, the review request it prints and the exit codes.

### 4.2 Core components

| Path | Responsibility |
|---|---|
| `packages/core/src/contracts/review.ts` | Categories, materialities, statuses, raisers, acceptors, route table and round ceilings. |
| `packages/core/src/domain/finding-lifecycle.ts` | The finding fold, the raise and transition builders, the escalation and process-finding projection, the verdict closures and the identifier allocation. |
| `packages/core/src/domain/review-rounds.ts` | The earned-round rule and the large-change measure. |
| `packages/core/src/domain/change-brief.ts` | The add-on each flag owes and the definition-of-done projection over the folded findings. |
| `packages/cli/src/commands/review.ts` | The finding, rounds and verdict handlers, the batch raise arm, and the unflagged-surface read the process-finding rule consumes. |
| `packages/core/src/messages/**` | The renderer and validator every review commit message renders through ([Commit Primitive](feature-commit-primitive.md)). |
| `packages/core/src/contracts/capsule.ts` | The `review.finding` and `review.verdict` payload shapes. |

### 4.3 Data architecture

Each finding is one or more `review.finding` records in the change capsule's `events.jsonl`. A record carries the identifier, the status, the category, the materiality and round where they apply, the raising role, the summary and the optional path, line, citations and ticket. A resolution adds `addressed`; an acceptance adds `acceptance`; a closure carries the addressing step forward. A round decision is a `review.verdict` record with the iteration, the verdict and an optional artifact.

## 5. Non-Functional Requirements

### 5.1 Security and privacy

A finding summary is one line and carries no credential or secret value. The append runs through the capsule fence and the tool stamps its time. An acceptance's `expires` is the one date a person supplies; no finding field carries an agent-typed time.

### 5.2 Performance and scalability

The fold is linear in the finding records. A status decision reads the folded record and the transition table; the round decision reads the typed findings and the contract's phase and flag counts.

### 5.3 Localization and accessibility

The machine payload is the authority. The human list prints each finding, its status, its category and its route, and names every open finding in the definition-of-done line.

## 6. Quality Assurance Strategy

### 6.1 Testing approach

| Level | Location | Scope |
|---|---|---|
| Behaviour | `tests/behaviour/review-finding-lifecycle.test.ts` | The five statuses and the refused transitions |
| Behaviour | `tests/behaviour/review-escalation.test.ts` | The escalation of a material design, contract, security or data finding, the process finding on a missed surface, and the two cases that name none |
| Behaviour | `tests/behaviour/review-finding-acceptance.test.ts` | Authority, reason and expiry, and the PM refusal on a material finding |
| Behaviour | `tests/behaviour/review-finding-verdict.test.ts` | A verdict closes resolved findings and closes no open one |
| Behaviour | `tests/behaviour/review-rounds-earned.test.ts` | The earned-round rule, both ceilings, the recorded raise and the reviewer's request |
| Behaviour | `tests/behaviour/review-definition-of-done.test.ts` | An open finding fails the definition of done |
| Behaviour | `tests/behaviour/message-batch.test.ts` | A round of findings and an authoring pass of contract writes each land one commit, a failing operation lands none, and the message carries every identifier |
| Behaviour | `tests/behaviour/change-surface-entrypoint.test.ts` | The family through the shipped entrypoint |

## 7. Operational and Support

### 7.1 Configuration

The family adds no configuration key of its own; the review boundary reads the typed `compaction` branch through the injected resolver ([Configuration Layer](feature-config-layer.md)). The reader vocabulary and the ceilings are declared in the review contract. The messages it lands read the `message` branch of the [configuration layer](feature-config-layer.md) — `message.templates` and `message.trackerPrefixes` — through the message service ([Commit Primitive](feature-commit-primitive.md)).

### 7.2 Observability

Every write prints the folded finding and the next command; when a finding earns an escalation or a process finding, that command is the next command, so the flag is declared after it is named. The rounds and verdict answers print the request that answers a further round. A landed record carries its template id, template version and context hash in the `commit.telemetry` record, which `jaiship message explain <sha>` reads.

## 8. Dependencies and Risks

- **Risk: a resolution is mistaken for a closure.** The definition of done reads the status, and a resolved finding stays open until a verdict closes it.
- **Risk: an acceptance is mistaken for a fix.** An acceptance requires an authority, a reason and an expiry, and a material finding requires the CEO.
- **Risk: a mechanical finding earns a round.** The lint and the preflight raise findings without a materiality or a round.
- **Risk: a severity word escalates a change.** Escalation reads the category and the materiality only; the summary is never matched, so a `critical` in a cosmetic finding's wording names no flag.
- **Risk: a missed surface reads as none.** A process-finding read that could not run is reported unreadable; the answer never claims that no surface is missed.

## 9. Glossary and References

| Term | Meaning |
|---|---|
| Finding | One `review.finding` record over an `RFIND-<nn>` identifier. |
| Resolution | The fixer's claim that a step or a note addresses a raised finding. |
| Acceptance | A settlement by the PM or the CEO with a reason and an expiry. |
| Earned round | A further review round justified by a material finding in the round before. |
| Escalation | The flag a material design, contract, security or data finding names, with that flag's add-ons and the classify command that declares them. |
| Process finding | The misclassification a material code finding on a surface the contract does not flag is filed as. |
| Batch raise | One `review finding add-batch` call that lands a whole round of findings as one commit. |
| Definition of done | The rule that every finding is closed, withdrawn or accepted. |

- [Workflow Family](feature-workflow-family.md)
- [Change Capsule](feature-capsule.md)
- [`review` reference page](../../planning/oss-tooling/milestones/m6/commands/review.md)
- [Change Lifecycle Guide](../../guides/change-lifecycle.md)

---
id: chg-GH-422-test-plan
version: "1.4"
status: Updated
created: "2026-12-01T15:00:00Z"
last_updated: "2026-12-01T22:40:00Z"
owners: ["Juliusz Ćwiąkalski"]
service: "delivery-os dispatch lane, harness spawn environment, provider seat binding, and the recorded lane model facts"
labels: [provider, seats, harness, configuration, dispatch, state, m4]
version_impact: minor
summary: "Verification plan for the agent-keyed seat binding: one pure binding set resolved once per lane from the nominated profile and recorded on the lane (25/25 roster agents, the override arm, the roster read as the union of the configuration's declared seats, every `agentOverrides` key and the agent definitions present in the checkout, the last injected as a sorted deterministic input), the committed harness-configuration block that references each agent's own product variable with zero literals and zero legacy seat-family names in either of their two forms (the pre-rename in-grammar `OC_ADOS_AGENT_<TOKEN>_MODEL` family and the bare `ADOS_` prefix), the hostile-environment fixture proving 25/25 seats resolve the nominated model with exact child key-set equality and zero hostile names reaching the child, the record-only declared entry that fails closed with `harness.spawn.variable-missing` and never reads the parent, the `config.value.invalid` refusal of record-only-plus-optional, the byte-identical minimal environment on the probe and every pre-session read, the `provider.profile.invalid` admission refusal with its pinned summary grammar and its proofs of zero lease/worktree/attempt/divergence/handover/lane/queue records, zero events and zero spawn/resume calls, including the checkout-agent arm (an agent definition no profile binds, refused by name) and the no-refusal arm for an agent in no checkout definition (detected as `unbound`, never prevented - RSK-11), the store pivot with four closed verdicts, read through one declared identity-only projection in the harness telemetry adapter (session `id`, `parent_id`, `agent` and `model`; no message-row read; the delivered capture untouched), the `(attempt, session, agent)` divergence identity and append-on-change, the classified unreadable store that is never a match, the qualifying write moments and the live projection with its `recorded`/`resolved-at-read` basis, the additive `seats`/`seatVerification`/`seatBounds` members with byte-identical delivered output when absent, zero account/credential/prompt/transcript content on any surface, and the static invariant that is green on the delivered tree and red by name on each of four planted drifts (the legacy class in both forms), on a second discovered configuration and on a checkout agent definition no profile binds, bound into the aggregate gate and the `ts-invariants` job under the additions-only topology rule. Two evidence steps (the DEC-10 substitution probe, whose FAIL splits into a substitution FAIL that records a second bounded probe of the agent-definition frontmatter surface in the same evidence file before any carrier edit and a precedence FAIL that stops delivery and reports with the carrier unmoved, and the AC-F5-4 clause (a) classification read of a pre-change lane) are manual and declared; AC-F5-4 clause (b), the ticket's seat-for-seat match, is a post-merge obligation that no artifact of this change claims satisfied; the binding seat resolution is the narrowed one of DEC-14 (an `agentOverrides` entry, the seat named exactly after the agent, or a profile's only seat when it declares exactly one, else unbound), so the admission refusal's given is constructed for real from a validated two-or-more-seat configuration that omits a roster agent and gives it no override, while the roster is the checkout-widened one of DEC-17 so an agent definition no profile binds is refused by the same gate (a checkout agent is in neither the seats nor the overrides, so a configuration-only roster would read N−1 of N−1 and admit); the delivered `targetSeatName` keeps its unconditional first-sorted-seat fallback on the delivered selection paths and is pinned as an unedited control (the `DENIED TRAP` agent-less arm of `tests/behaviour/provider-policy-adoption.test.ts`, lines 872-878); the verification cost is asserted per qualifying write moment only (at most one bounded read and one pass per moment, at most one record per pass, append-on-change so a repeat set appends nothing), and no fixed pass count is asserted anywhere: the lane-level total is **derived** from the injected `lane.restart-budget` plus the injected count of resumes after a standing park plus the one terminal classification (`budget + resumes + 1`), with an arm showing that one invocation carrying a restart and a standing-park resume holds more than one qualifying moment and still satisfies the per-moment bound; every ordering is ascending byte order of the agent identity (DM-10), asserted in the refusal's seat list, the EVT-1 entries and the member orderings, and asserted byte-identical across two configurations whose keys are inserted in different orders; the numeric bounds are the stated ones (at most 3 named unbound seats with an exact ` +<n> more`, each profile and seat value single-lined at the delivered `PROFILE_SUMMARY_MAX_CHARS = 64`, `SEATS_MAX_ENTRIES = 32` on `seats` and the `lanes show` per-seat list with `kept = 32` and `omitted = roster - 32`, at most 64 `seatVerification` entries reusing EVT-1, and no array member in `seatBounds`, so no truncation there), with the 3-seat, 32-entry and 64-entry verification-bound constants named as specification-declared values (the 64-entry bound is EVT-1's own declared bound, not a delivered constant) while the 64-character summary bound is the delivered constant read from the tree, so each number is either the oracle or a derived fact and never confused; TDR-0081 is consumed as an authored `Proposed` record beside TDR-0040 and TDR-0054 with the clauses of TDR-0040 that remain in force stated; DM-5's agent-keyed environment-record build is part of the work; and the **seven declared pin updates** are `tests/structure/inventory.json`, `tests/fixtures/events/state-additivity-baseline.json`, `tests/structure/dispatch-contract.test.ts`, `tests/conformance/dispatch/dispatch-parity-lane-resume.test.ts`, `tests/fixtures/dispatch/operator/contract-baseline.ts`, `tests/fixtures/pins/workflow-topology.json` and `tests/fixtures/ports/v1-contract-inventory.json`, each **Updated** by exactly the declared delta (the lane-record field set and the `LANE_KEYS` inventory gain exactly `seats`, the topology pin gains exactly one `checkNames` entry while its job-id sets stay the unchanged control, the two inventories gain exactly the new names); every path this change does not move stays an **unedited control**, and the two labels are never applied to one path. No open question remains."
links:
  change_spec: ./chg-GH-422-spec.md          # v1.3 — authoritative (v1.1 added DEC-14's narrowed binding resolution; v1.2 adds DEC-15's two clauses, DEC-16's identity-only projection, DEC-17's widened roster and DEC-18's two legacy forms; v1.3 restates NFR-4 as the per-moment invariant alone with lane totals derived from the restart budget plus the resume count plus the terminal classification, and splits DEC-10's probe FAIL into a substitution FAIL and a precedence FAIL)
  implementation_plan: ./chg-GH-422-plan.yaml  # phase-4 artifact; read at the revision current at that commit — no plan version is hardcoded here
  testing_strategy: .ai/rules/testing-strategy.md
---

# Test Plan - M4-S51: A lane runs each seat on the model its nominated profile binds (M4)

## 1. Scope and Objectives

This change has one job and five guarantees around it, and the plan is organised the same way. The job is that **a lane's seats run on the model the nominated profile binds**; the guarantees are that the binding is **resolved once and recorded**, that a missing binding is a **refusal by name instead of a silent default**, that **the launching shell cannot decide a model**, that the binding is **visible on the operator read surfaces**, and that it is **verified from the harness's own store**. Every case below is a comparison a suite runs against the real committed documents and the delivered seams, and every guarantee case names the **defect-present control** that must fail: a case that passes with the defect in place would be a failure of this plan, not a success of the implementation.

**One mechanism, one binding set.** The binding set is the change's spine: one entry per roster agent — the roster being the union of the configuration's seats, every `agentOverrides` key and the checkout's agent definitions supplied as an injected sorted list (DM-10, DEC-17) — in ascending byte order of the agent identity, carrying the agent identity, the seat the **narrowed binding seat resolution** of DEC-14 yields (an override, the exactly-named seat, a single-seat profile's only seat, else unbound), that seat's resolved model and the agent's derived variable name; the lane record, the environment record (built agent-keyed, DM-5), the declared environment entries and the verification all read that one resolution, and resolving it twice with identical configuration and clock yields byte-identical output with no ambient environment read, no store read, no network call and no harness invocation (`TC-SEATB-BIND-001`, `TC-SEATB-BIND-003`, `TC-SEATB-BOUND-001`). The delivered `targetSeatName` is consumed unchanged by the delivered selection paths and is pinned there (`TC-SEATB-BIND-004`). The override arm is separate because a redirect that is silently bound to the redirected seat's *own* name is the same defect one level down (`TC-SEATB-BIND-002`).

**The committed block is the carrier, and its correctness is a gate.** The repository's harness configuration binds each roster agent's `model` to exactly `{env:<that agent's derived name>}`: zero literals, zero legacy seat-family names in **either** of their two forms — the pre-rename brand inside the same grammar (`OC_ADOS_AGENT_<TOKEN>_MODEL`) and the bare `ADOS_` prefix — zero cross-agent references, and nothing else in the document changed, asserted by re-serialising the delivered document with the added `model` keys removed and deep-equalling it against the pre-change document (`TC-SEATB-CONF-001`). The name grammar is asserted name by name over all twenty-five agents, including every hyphenated identity, because a wrong token collapse still yields "a variable reference" (`TC-SEATB-CONF-003`). The headline security case is the **hostile-environment fixture** (`TC-SEATB-CONF-002`): a parent environment exporting the product's own binding names, both legacy seat-family forms (including the 25 pre-rename in-grammar names) and generic harness model names, each with a wrong model, must yield twenty-five seats on the nominated profile's model, a child key set exactly equal to the declared set, zero hostile names in the child, and a byte-identical child when the hostile names are removed — with the delivered record-over-parent seam asserted as the control that *would* have inherited the hostile value.

**Fail closed, twice.** A record-only declared entry absent from the record is `harness.spawn.variable-missing` naming the variable, the parent's value for that name is never read (proven by a recording parent record whose access count for that name is zero), and no partial environment is produced (`TC-SEATB-ENV-001`); the declared entries are derived from the binding set, proven by rebuilding with one entry removed and observing the declared list shrink (`TC-SEATB-ENV-001`, control). Record-only plus `optional` is `config.value.invalid` naming the field with no spawn attempted, while each marker alone validates, so the failure is attributable to the combination (`TC-SEATB-ENV-002`), and the marker is variable-only and additive-optional at the contract level (`TC-SEATB-ENV-004`). The probe and every pre-session read keep the delivered minimal declaration with zero binding entries, one probe invocation, and a byte-identical environment (`TC-SEATB-ENV-003`).

**The refusal is a contract, not a message, and its given is real.** The unbound-seat refusal reuses `provider.profile.invalid` at exit `1` with the pinned `error.summary` grammar `profile <profile> does not bind seat <seat> (<bound>/<required> seats bound; unbound: <seat>[, <seat>…])`, the seats in **ascending byte order of the agent identity** (DM-10), at most **3** named and then an exact ` +<n> more` inside the same parenthesis, each profile and seat value bounded and single-lined by the delivered `PROFILE_SUMMARY_MAX_CHARS = 64` rule, and it appends no lease, worktree, attempt, divergence, handover, lane or queue record, publishes no event, and calls neither spawn nor resume (`TC-SEATB-ADMIT-001`). The criterion's *given* is now constructed **for real**: the binding seat resolution is the narrowed one of **DEC-14** (an `agentOverrides` entry, else the seat named exactly after the agent, else the profile's only seat when it declares exactly one, else **no seat**), so a configuration that declares two or more seats, omits one roster agent and gives it no override **validates** and leaves that agent **unbound**; the document is parsed by the delivered parser, that acceptance is asserted rather than assumed, and the parsed profile is driven through admission (`TC-SEATB-ADMIT-001`, `TC-SEATB-ADMIT-002`). The delivered `targetSeatName` keeps its unconditional first-sorted-seat fallback on the delivered selection paths, and that is pinned as an **unedited control** — the `DENIED TRAP` agent-less arm of `tests/behaviour/provider-policy-adoption.test.ts` (872-878) — so the same configuration has two distinguishable outcomes by design: the binding resolution reads `unbound`, the delivered selection path reads the first sorted seat (`TC-SEATB-BIND-004`). Any vision-gate case whose caller names an agent lacking its own seat asserts **delivered** behaviour, never DEC-14. The roster is the union of three sources — the configuration's declared seats, every `agentOverrides` key, and the agent definitions present in the checkout, the last injected as a sorted deterministic input (**DEC-17**, DM-10) — so an agent definition no profile binds is in the roster and is refused by the same gate naming it among the unbound seats (`TC-SEATB-ADMIT-004`), which is the omission a configuration-only roster read could not see; an agent that appears in no checkout definition (a harness built-in, or a global-only install) is not in the roster, is not refused, and is detected as `unbound` by the pivot instead (RSK-11). The vocabulary, envelope and remediation are pinned unchanged (`TC-SEATB-ADMIT-003`).

**Detection, because prevention cannot be universal.** The pivot compares the model the harness recorded for each `(session, agent, model)` group against the binding of the seat the recorded **agent** resolves to, with one exact, case-sensitive normalisation, four closed verdicts (`matched`, `diverged`, `unobserved` with the closed reason `no-model-identity`, `unbound`), one recorded fact per `(attempt, session, agent)` difference, append-on-change only, an unreadable store that appends nothing and is never a match, exactly one store read per pass and zero writes to the harness store (`TC-SEATB-PIVOT-001`..`006`). Its read is **one declared identity-only projection added inside the delivered harness telemetry adapter** — the session table's `id`, `parent_id`, `agent` and `model`, with **no message-row read**, no `cost` column and no `tokens_*` column (DEC-16, `TC-SEATB-PIVOT-006`, `TC-SEATB-BOUND-001`) — and the adapter's delivered capture, which does select spend columns and read message rows, is asserted **untouched**. The recorded pass and the live projection must agree on identical facts, which is the one property that keeps two oracles from existing (`TC-SEATB-PIVOT-007`).

**Visible, additive, and silent about money.** `dispatch status` gains `seats` and `seatVerification` with the disclosed basis (`recorded` or `resolved-at-read`, never written back, never inventing a member when neither exists), `lanes list` gains the bounded `seatBounds` summary and `lanes show` the per-seat list, and every delivered member, line and golden is byte-identical when those members are absent (`TC-SEATB-VIEW-001`..`003`). No surface and no record carries a cost, token, balance or quota value, a credential, a prompt or a transcript, proven by canaries planted in the store rows the pivot must not read plus a live-scanner control that would report them (`TC-SEATB-VIEW-004`).

**And the mechanism cannot drift silently.** The static invariant is green on the delivered tree and red, **naming the agent and the mismatch**, for each of four planted drifts — a model literal, a **legacy seat-family name in each of its two forms**, a missing roster entry and a mistyped name — for a second discovered configuration binding a roster agent's model, and for an agent definition present in the checkout that **no** profile binds; it examines a declared discovered-configuration set (the copilot template stays outside it), reports the roster size it examined so a vacuous scan fails, and joins the aggregate gate and the `ts-invariants` job with the inventory, topology and bindingness meta-tests updated and nothing removed or reordered (`TC-SEATB-INV-001`..`003`), while the new record kind is additive against the pinned constant baseline (`TC-SEATB-INV-004`).

This document is a verification map, not an execution claim: **no test was executed at authoring time** (§10), and phase ownership belongs to `chg-GH-422-plan.yaml` (read at the revision current at the delivered commit). All **18** acceptance criteria are covered by at least one named case, and each of the **33** cases names at least one criterion — no TODO rows, no orphans, one owner per case. Two cases are `manual` by necessity (the DEC-10 substitution probe and the AC-F5-4 **clause (a)** classification read of a pre-change lane; the reasons are in their §5.2 notes and `GAP-T4` in §1.2) and their evidence is a committed artifact scanned by an automated companion case; AC-F5-4 **clause (b)**, the ticket's seat-for-seat match, is a post-merge obligation and is claimed satisfied nowhere. The four questions this plan carried at v1.0 are closed (spec v1.1) and four more are closed by spec v1.2, all recorded in §8.3, with the assertion each one leaves behind stated in §3.5: the reachability of the unbound-seat condition (**DEC-14**'s narrowed binding resolution — `ADMIT-001`/`ADMIT-002` now drive a validated configuration and `BIND-004` pins the delivered rule apart), the roster ordering (**DM-10**, ascending byte order of the agent identity), the numeric bounds (**NFR-5**: at most 3 named seats with an exact ` +<n> more`, `PROFILE_SUMMARY_MAX_CHARS = 64`, `SEATS_MAX_ENTRIES = 32`, at most 64 verification entries reusing EVT-1's declared bound, no `seatBounds` array) and the pass cap (**NFR-4**: at most one read and one pass per qualifying moment and at most one record per pass, with the lane total derived from the injected `lane.restart-budget` plus every resume after a standing park plus one terminal classification rather than asserted as a constant — spec v1.3 keeps exactly this invariant and deletes the per-invocation pass constant, so no case asserts one); and, from v1.2, the **AC-F5-4 split** (`CLASSIFY-TP`: clause (a) is a correctness-of-classification gate, clause (b) a post-merge obligation — **DEC-15**), the pivot's **declared identity-only projection** (**DEC-16**, `PIVOT-006`, `BOUND-001`), the **checkout-widened roster** (**DEC-17**, `BIND-003`, `ADMIT-004`, `INV-001`/`INV-002`) and the **two legacy seat-family forms** (**DEC-18**, `CONF-001`, `CONF-002`, `INV-001`).

**Pinned content that this change moves is `Updated`; everything else is a control.** Two different things are never given one label. A suite or fixture whose **pinned content** moves because of this change — a lane-record field set the additive `seats[]` extends (DM-4), a `LANE_KEYS` inventory that enumerates that field set, a topology pin whose `checkNames` entry follows the check-chain string, a source or contract-name inventory that gains the new names, a record-kind baseline the new record kind extends — is **Updated**: it is edited by exactly the declared delta, in review, as data, and **no assertion is weakened**. A suite is an **unedited control** only when neither its fixture nor its assertion moves: it is re-run as delivered, and its verdict is what catches a regression, so a case that needs one labels it a **control** and never an extension. The two are reported separately below and in §6.3 and §7, and a path that appears in one list never appears in the other.

### 1.1 In Scope

- The binding set as one resolved artifact: `{agent, seat, model, variable}` per roster agent, resolved once under the **narrowed binding seat resolution** of DEC-14 (an `agentOverrides` entry, the exactly-named seat, a single-seat profile's only seat, else unbound), recorded on `dispatch.lane` `seats[]`, and the single input of the environment record, the declared environment entries and the verification (`TC-SEATB-BIND-001`; AC-F1-1; DM-3, DM-4, DM-5, DM-10; NFR-1, NFR-8).
- DM-5's **agent-keyed** environment-record build as part of the work — one `set` entry per roster agent named by DM-2 and valued by that agent's DM-3 model, a declared seat whose name is not a roster agent keeping its delivered seat-keyed entry and its `envName`, one name never twice, and the standalone `provider profile resolve --for-spawn` keeping its delivered seat-keyed output (`TC-SEATB-BIND-001`, `TC-SEATB-BIND-002`, `TC-SEATB-BIND-004`; DM-5; AC-F1-1, AC-F1-2).
- The roster as the union of three sources — the configuration's declared seats, every `agentOverrides` key, and the **agent definitions present in the checkout** (`.opencode/agent/*.md`) supplied to the resolution as an injected, sorted, deterministic input so the resolution performs no filesystem read — ordered by **ascending byte order of the agent identity** and asserted against the agent directory (`TC-SEATB-BIND-003`, `TC-SEATB-ADMIT-004`; DM-10, DEC-17; NFR-8, RSK-11).
- The delivered `targetSeatName` and the delivered selection paths kept **unchanged**, pinned beside the narrowing as an unedited control (`TC-SEATB-BIND-004`; AC-F1-1, NFR-6; DEC-14, TDR-0040 C-1/C-5, TDR-0054).
- The `agentOverrides` redirect arm, including the rule that a per-seat `envName` never names a binding entry (`TC-SEATB-BIND-002`; AC-F1-2; DEC-3).
- The committed `.opencode/opencode.jsonc` binding block: one `model` reference per roster agent, the derived names, and the unchanged remainder of the document (`TC-SEATB-CONF-001`, `TC-SEATB-CONF-003`; AC-F2-1; DM-1, DM-2).
- The hostile-environment fixture and the exact child-environment key-set equality (`TC-SEATB-CONF-002`; AC-F2-2; NFR-3, NFR-8).
- The record-only declared entry: fail-closed absence, parent never read, derivation from the binding set, the `config.value.invalid` marker conflict, the variable-only marker shape, and the untouched probe path (`TC-SEATB-ENV-001`..`004`; AC-F3-1, AC-F3-2, AC-F3-3; DM-6; NFR-3, NFR-6).
- The admission refusal: identity, exit, pinned summary with at most 3 named seats and an exact counted remainder in ascending byte order and values single-lined at 64 characters, determinism across key-insertion orders, zero records/events/spawns/resumes, the configuration-derived given proved acceptable by the delivered parser, the checkout-agent arm (an agent definition no profile binds refused by name, with the same pinned summary), the no-refusal arm for an agent absent from every checkout definition (detected as `unbound`, never prevented — RSK-11), the single-seat fallback arm, the delivered first-sorted-seat behaviour pinned apart, and the unchanged vocabulary and envelope (`TC-SEATB-ADMIT-001`..`004`, `TC-SEATB-BIND-004`; AC-F4-1, AC-F4-2, AC-F5-2; NFR-2, NFR-5, NFR-6).
- The store pivot: four verdicts, normalisation and case sensitivity, the divergence identity, append-on-change, the unreadable store, the qualifying write moments, the evidence bounds, the **declared identity-only projection** (session `id`, `parent_id`, `agent`, `model`; no message-row read; no `cost` or `tokens_*` column) with the adapter's delivered capture asserted untouched, and the two paths' parity (`TC-SEATB-PIVOT-001`..`007`, `TC-SEATB-BOUND-001`; AC-F5-1, AC-F5-2, AC-F5-3; EVT-1, DM-7; NFR-4, NFR-5, NFR-8; DEC-16).
- The three read surfaces and their additivity (`TC-SEATB-VIEW-001`..`004`; AC-F6-1, AC-F6-2, AC-F6-3; DM-8, DM-9; NFR-5, NFR-6).
- The repository invariant check, its four planted drifts and its second-discovered-configuration arm, its gate and CI binding with the meta-tests, and the additive record-kind pin (`TC-SEATB-INV-001`..`004`; AC-F7-1, AC-F7-2; NFR-7).
- The resolution-path boundary: no ambient environment read, no store read, no network call, no harness invocation, no second pre-session child, no harness configuration or store write (`TC-SEATB-BOUND-001`; NFR-1, NFR-4).
- The **seven declared pin updates** the additive members and the new names move — `tests/structure/inventory.json`, `tests/fixtures/events/state-additivity-baseline.json`, `tests/structure/dispatch-contract.test.ts`, `tests/conformance/dispatch/dispatch-parity-lane-resume.test.ts`, `tests/fixtures/dispatch/operator/contract-baseline.ts`, `tests/fixtures/pins/workflow-topology.json` and `tests/fixtures/ports/v1-contract-inventory.json` — each **Updated** by exactly the delta declared in §6.3 and §7, with nothing removed, reordered or regenerated, and each kept distinct from the delivered suites and fixtures that stay **unedited controls** (a control's fixture and assertion do not move; an updated pin's do) (`TC-SEATB-BIND-001`, `TC-SEATB-INV-003`, `TC-SEATB-INV-004`; DM-4, DM-8, DM-9; AC-F7-2, NFR-6).
- Two evidence steps: the DEC-10 substitution probe with its split FAIL oracle — a **substitution** FAIL records a second bounded probe of the agent-definition frontmatter surface in the same evidence file before any carrier edit, and a **precedence** FAIL stops delivery and reports with the carrier unmoved (`TC-SEATB-EVID-001`) — and the AC-F5-4 **clause (a)** pre-change-lane detector read recorded on the pull request as a seat-to-model mapping and per-verdict counts with zero account figures (`TC-SEATB-EVID-002`), whose **clause (b)** seat-for-seat match is a post-merge obligation discharged on the ticket by the first lane dispatched after the merge and claimed satisfied nowhere in this plan.

### 1.2 Out of Scope & Known Gaps

- [OUT] **Any real `dispatch <ref>` of this change.** No case runs a live lane: a live dispatch claims the repository lease and starts a second delivery of GH-422. The lane-level arms are driven through the injected dispatch ports and the production composer over a scratch checkout and state root (`SEAM-TP-1`). AC-F5-4 clause (a) is the one case that needs a lane that has already run, and it is `manual`, reading a **pre-change** lane over the delivered pivot; clause (b)'s post-merge seat-for-seat read lies outside this change and is not a case (`TC-SEATB-EVID-002`).
- [OUT] **Any live harness invocation.** No case spawns `opencode`. The configuration is read as data; the child environment is built from an injected record and an injected parent environment; the store is a fixture store. The one delivery-time harness evidence step in this change is the DEC-10 probe — a substitution FAIL adds exactly one more bounded probe, of the agent-definition frontmatter surface — which is `manual` evidence and never part of the suite battery (`TC-SEATB-EVID-001`).
- [OUT] **The daemon event taxonomy.** No topic or kind is added (NG-9, DEC-6). `TC-SEATB-PIVOT-001` asserts the durable state record and `TC-SEATB-BOUND-001` asserts that no publish path is reached; no case subscribes to a daemon wire.
- [OUT] **Cost, token, spend, balance, quota or price attribution.** No case reads or asserts a figure except to prove its absence (`TC-SEATB-VIEW-004`, `TC-SEATB-PIVOT-006`).
- [OUT] **Seat-table, profile and roster growth.** No seat, role or tier is added (NG-1). `#435`/`#437` add theirs; `TC-SEATB-INV-003` asserts the additions-only discipline that keeps them possible.
- [OUT] **Moving seats, changing a seat's model, retiring a profile** (`#414`, NG-3), quota-driven admission or provider exhaustion (`#420`/`#421`, NG-4), and the adopter `install`/`doctor` generation of the block (NG-12).
- [OUT] **Converting `.opencode/opencode-github-copilot.jsonc`.** `TC-SEATB-INV-002` asserts only that it stays outside the declared discovered-configuration set (NG-11, DEC-13).
- [OUT] **Phase-7 documentation reconciliation.** The pages named in spec §16 are a delivery obligation verified by the reviewer/doc-sync gate, not by an automated case in this plan. `TC-SEATB-CONF-001` asserts the committed configuration, not the prose that describes it.
- [OUT] **Diff-shaped assertions inside permanent suites.** No case asserts "only these files changed" or a diff against a moving base; those are review and pre-PR gates (`.ai/rules/testing-strategy.md` §"Invariant-test authoring").
- [GAP-T1 — phase ownership belongs to the plan] `chg-GH-422-plan.yaml` owns phase boundaries, per-phase test obligations and commit granularity. This plan declares what must be proven; the plan declares in which phase. Two ordering constraints from spec §18 are test-plan-relevant and cross-referenced where they bite: the DEC-10 probe precedes the carrier (`TC-SEATB-EVID-001`), and the **clause (a)** detector read comes last because it needs a pre-change lane whose store groups already exist (`TC-SEATB-EVID-002`); clause (b) is post-merge and has no phase here.
- [GAP-T2 — `tests/contract/` does not exist in this repository] The layers present are `tests/{structure,behaviour,conformance,checks,golden,boundaries,types,fixtures}`. Contract-shaped assertions live in `tests/structure/**` (where `harness-contract.test.ts`, `state-contract.test.ts` and `dispatch-contract.test.ts` already sit) and classification assertions in `tests/conformance/**` (`harness-classification.test.ts`). §4 maps every case to one of the directories that actually exists; no case names a directory this checkout does not have.
- [GAP-T3 — delivery-bound names] Module paths and seam names beyond the delivered entry points named in §2 are delivery-bound. Behaviours, identities, exits, closed vocabularies, orderings, instants and AC traceability are not. A case whose seam cannot be resolved **fails naming the missing seam**; it never skips and never falls back to an ambient read or a subprocess.
- [GAP-T4 — two evidence steps are not automatable from CI] The substitution probe needs a session-bearing harness invocation with a known variable (`TC-SEATB-EVID-001`) and clause (a) needs a pre-change lane that has already run on the reference host (`TC-SEATB-EVID-002`). Both are declared `manual` with exact oracles, both commit their evidence into this change folder, and `TC-SEATB-VIEW-004` scans that evidence for account figures and credential material so the manual step's output is still machine-checked. Clause (b) is not automatable here at all: it is a post-merge obligation recorded on the ticket, outside this change's evidence, and no case asserts it.
- [GAP-T5 — retired by spec v1.1/v1.2] v1.0 called the refusal summary and the added surface members "bounded" without a number; spec NFR-5 states them (at most **3** named unbound seats with an exact ` +<n> more`, each value single-lined at the delivered `PROFILE_SUMMARY_MAX_CHARS = 64`, `SEATS_MAX_ENTRIES = 32` on `seats` and the `lanes show` per-seat list, at most **64** `seatVerification` entries reusing EVT-1's declared bound, and no array member in `seatBounds`). The cases assert those exact numbers. The 3-seat summary bound, the 32-entry list bound and the **64-entry verification bound** are **specification-declared constants** — the last is EVT-1's own declared bound, delivered by this change rather than existing today — so they are the oracle rather than a fact derived from the tree; the only delivered numeric constant in this set is the 64-character summary bound (`production.ts:1660-1673`). `SPECNUM-TP` (§3.5) declares that basis, and a case that cannot find a delivered constant **fails naming it** rather than skipping or widening the bound.

## 2. References

| Reference | Role in this plan |
|---|---|
| [`chg-GH-422-spec.md`](./chg-GH-422-spec.md) **v1.3** | Binding source: **F-1..F-7**, **18 ACs** (`AC-F1-1`..`AC-F7-2`), **DM-1..DM-10**, **EVT-1**, **NFR-1..NFR-8**, **DEC-1..DEC-18**, **A-1..A-8**, **RSK-1..RSK-11**, §6 flows 1–5, §8.2 the record kind, §8.3 the data model, §8.5 backward compatibility, §17.8 the Definition of Done, Appendix C (the hostile-environment fixture design) and Appendix F (the QA strategy table this plan's §4 mirrors). Spec v1.1 closes the four v1.0 questions this plan carried: **DEC-14**'s narrowed binding seat resolution (§5.1 F-1/F-4/F-5/F-6, §7.1, §8.3 DM-3/DM-5/DM-7/DM-8/DM-9/DM-10, §9 NFR-2/NFR-4/NFR-5, §11 RSK-7/RSK-10, §15 DEC-14, §17.1 AC-F1-1, §17.4 AC-F4-1, §17.8, §23), NFR-4's per-moment verification guarantee with its injected budget, NFR-5's stated numeric bounds (3 named seats, 32 entries, 64 entries, no `seatBounds` array) and DM-10's ascending-byte-order roster. Spec v1.2 then closes the gate's iteration-1 findings this plan now asserts: **DEC-15 / AC-F5-4** restated as clause (a), the in-change gated **correctness of classification** of a pre-change lane's recorded groups (any of the four verdicts correct, the read recorded on the pull request as a seat-to-model mapping and per-verdict counts only), and clause (b), the ticket's seat-for-seat match as a **post-merge obligation** (§1, §4.1 metrics, §11 RSK-8, §17.5, §17.8, §18, Appendix D/F) with no two-form hedge anywhere; **DEC-16** the pivot's one **declared identity-only projection** inside `packages/adapters/src/harness/telemetry-opencode.ts` (session `id`, `parent_id`, `agent`, `model`; no message-row read; the delivered capture untouched) in §5.1 F-5, §7.1, §8.4, §9 NFR-5, §10, §12 A-7, §16, §20, §21, §23, Appendix E; **DEC-17** the roster widened to the checkout's agent definitions, injected as a sorted deterministic input, so an agent definition no profile binds is refused at admission (§5.1 F-1/F-4, §7.1, §8.3 DM-2/DM-3/DM-10, §9 NFR-7/NFR-8, §11 RSK-10/RSK-11, §17.4 AC-F4-1, §17.7 AC-F7-1, §18, §22) with the residual for an agent in no checkout definition stated (RSK-11); and **DEC-18** the legacy seat family as **two** forbidden forms — the pre-rename in-grammar `OC_ADOS_AGENT_<TOKEN>_MODEL`/`OC_ADOS_MODEL_PROFILE` family and bare `ADOS_*` (§5.1 F-2/F-7, §8.3 DM-1, §9 NFR-7, §11 RSK-2, §17.2 AC-F2-1/AC-F2-2, §17.7 AC-F7-1, §23, Appendix C). Spec v1.3 makes two corrections this plan follows: **NFR-4 keeps only the per-moment invariant** (at most one bounded read and one pass per qualifying moment, at most one record per pass, append-on-change) and states lane totals as **derived** from the restart budget plus the resume count plus the terminal classification, deleting the per-invocation pass constant — so no case asserts a fixed pass count and `TC-SEATB-PIVOT-005` asserts the per-moment rule only, over an injected budget **and** an injected resume count; and **DEC-10 splits the probe's FAIL** into a **substitution** FAIL (a second bounded probe of the agent-definition frontmatter surface, recorded in the same evidence file, before any carrier edit) and a **precedence** FAIL (delivery stops and reports; the carrier does not move) — so `TC-SEATB-EVID-001` carries both arms with their oracles. |
| [`chg-GH-422-plan.yaml`](./chg-GH-422-plan.yaml) | Phase ownership, per-phase test obligations and commit granularity; owned there and not asserted here (`GAP-T1`). The plan revision this test plan is read against is the one **current at the delivered commit**, never a number hardcoded here. |
| [`.ai/rules/testing-strategy.md`](../../../../.ai/rules/testing-strategy.md) | `bun:test` under `tests/<layer>/**/*.test.ts`; fixtures never named `*.test.ts`; layers `structure`, `behaviour`, `conformance`, `checks`, `golden`, `boundaries`, `types`; repository invariants run as `bun run scripts/checks/*.ts` and are mutation-tested under `tests/checks/**`; permanent suites assert the current tree or HEAD, never a diff against a moving base; `pnpm check` is the aggregate gate; a rule without a failing fixture is a gap. |
| [`.ai/rules/typescript.md`](../../../../.ai/rules/typescript.md) | Strict typing, injected clock/environment/randomness, data-only contracts, pure domain, adapters own I/O, injected fakes over `mock.module`. No case here uses `mock.module`. |
| [`AGENTS.md`](../../../../AGENTS.md) | The aggregate gate (`pnpm check`), the `ts-invariants` CI job, the additions-only topology rule, and the license-header exemption for change artifacts. |
| [`.opencode/opencode.jsonc`](../../../../.opencode/opencode.jsonc) | The committed harness configuration this change edits: `default_agent`, the `mcp` credential reference, the `tools` block and the four agent `tools` blocks must be unchanged; today it declares no `model` for any agent (`TC-SEATB-CONF-001`). |
| [`packages/core/src/domain/harness-spawn-env.ts`](../../../../packages/core/src/domain/harness-spawn-env.ts) | The deny-by-default builder; the record-over-parent precedence at line 77 is the defect `TC-SEATB-CONF-002` and `TC-SEATB-ENV-001` close. |
| [`packages/core/src/contracts/harness.ts`](../../../../packages/core/src/contracts/harness.ts) | `HarnessEnvironmentVariable` (`kind`, `name`, additive `optional`), the closed `HARNESS_FAILURE_CODES`, and the delivered failure-code union that already carries `config.value.invalid` and `provider.profile.invalid` (`TC-SEATB-ENV-002`, `TC-SEATB-ENV-004`, `TC-SEATB-ADMIT-003`). |
| [`packages/core/src/provider/profile-env-record.ts`](../../../../packages/core/src/provider/profile-env-record.ts) | `envRecordNameForSeat` (the `OC_<PREFIX>_AGENT_<TOKEN>_MODEL` derivation and the `envName` override) and `buildProfileEnvRecord` (one entry per seat today) — the seam DM-5 and DM-2 extend (`TC-SEATB-CONF-003`, `TC-SEATB-BIND-002`, `TC-SEATB-ENV-004`). |
| [`packages/core/src/provider/profile.ts`](../../../../packages/core/src/provider/profile.ts) | `targetSeatName` (lines 143–150: the override, then the agent's own seat, then the **unconditional** first sorted seat) and `resolveProfileForSpawn`/`seatModels` (the pacing-applied model) — consumed as delivered by the selection paths and **narrowed only for the binding** (`TC-SEATB-BIND-001`, `TC-SEATB-BIND-004`; DEC-14). |
| [`packages/core/src/provider/validate.ts`](../../../../packages/core/src/provider/validate.ts) | The profile validator whose delivered export is **`parseProfileConfiguration`** (`:1121`) — it refuses an empty `seats` map (`:874-876`) and an `agentOverrides` entry naming an undeclared seat (`:883-885`), refuses a seat or profile name longer than `PROFILE_NAME_MAX_LENGTH = 64`, and imposes **no** seat-per-roster-agent rule — so a profile that declares two or more seats and omits one roster agent validates, which is exactly what makes the refusal reachable and its given constructible (`TC-SEATB-ADMIT-001`, `TC-SEATB-ADMIT-002`). |
| [`packages/core/src/app/dispatch.ts`](../../../../packages/core/src/app/dispatch.ts) | The nomination gate inside `runDispatch` (the binding gate's neighbour), the refusal shape `{kind: "provider", code, summary}`, and the pre-session position that appends nothing (`TC-SEATB-ADMIT-001`). |
| [`packages/core/src/config/defaults.ts`](../../../../packages/core/src/config/defaults.ts) | The four delivered declared names (`PATH`, `HOME`, `TMPDIR` optional, `DELIVERY_WORK_PATH`) and `lane.restart-budget: 3`, which is why a lane can reach more than one later acquisition (`TC-SEATB-ENV-003`, `TC-SEATB-PIVOT-005`). |
| [`packages/cli/src/production.ts`](../../../../packages/cli/src/production.ts) | `createHarnessVersionProbe` (the single bounded probe and its injected environment), the dispatch composition and the `pm`-only per-call binding that this change retains unchanged, and the delivered `PROFILE_SUMMARY_MAX_CHARS = 64` / `boundedSummaryValue` rule at `:1660-1673` that bounds each value in the refusal summary (`TC-SEATB-ENV-003`, `TC-SEATB-CONF-002`, `TC-SEATB-BOUND-001`, `TC-SEATB-ADMIT-001`). |
| [`packages/core/src/contracts/error-table.ts`](../../../../packages/core/src/contracts/error-table.ts) | The delivered `provider.profile.invalid` row (remediation, `projectionClass`, `consequence`) and the `harness.spawn.variable-missing` row this change reuses instead of adding (`TC-SEATB-ADMIT-003`, `TC-SEATB-ENV-001`). |
| [`packages/adapters/src/harness/telemetry-opencode.ts`](../../../../packages/adapters/src/harness/telemetry-opencode.ts) | The **declared surface** of the change's one store read: the pivot's **additive identity-only projection** over the session table's `id`, `parent_id`, `agent` and `model`, with no message-row read (DEC-16). The adapter's delivered capture is not reused, narrowed or altered: its session projection still selects `cost` and every `tokens_*` column (`:255-256`) and it still reads the `session_message`/`message` rows (`:265-268`), and `TC-SEATB-PIVOT-006`/`TC-SEATB-BOUND-001` assert both halves — the new projection's exact column set and the delivered capture's untouched behaviour. |
| [`packages/cli/src/commands/dispatch.ts`](../../../../packages/cli/src/commands/dispatch.ts), [`packages/cli/src/commands/lanes.ts`](../../../../packages/cli/src/commands/lanes.ts), [`packages/core/src/domain/status.ts`](../../../../packages/core/src/domain/status.ts), [`packages/core/src/domain/queue-lanes.ts`](../../../../packages/core/src/domain/queue-lanes.ts) | The three read surfaces, the bounded `lanes` table with its `+more` marking and its line/byte caps (`TC-SEATB-VIEW-001`..`004`). |
| **Delivered suites extended, the pins that move, and the unedited controls they stay beside** | Extended: `tests/structure/harness-environment-marker.test.ts` (TC-HDA-001, the additive variable-only marker), `tests/structure/event-state-additivity.test.ts` (TC-EVT-073, the pinned record-kind baseline), `tests/checks/ci-checks.test.ts`, `tests/checks/ci-wiring.test.ts`, `tests/checks/privacy-ci-wiring.test.ts`, `tests/checks/license-ci-binding.test.ts` and `tests/checks/milestone-gate.test.ts` (the aggregate `check`-chain literal is pinned as an exact string by these five suites, so the one added member is a five-suite re-pin), `tests/checks/error-table-sync.test.ts`, `tests/structure/content-inventory.test.ts`. **Updated pins** (the pinned content moves; §6.3 lists each delta): `tests/structure/dispatch-contract.test.ts`, `tests/conformance/dispatch/dispatch-parity-lane-resume.test.ts`, `tests/fixtures/dispatch/operator/contract-baseline.ts`, `tests/fixtures/pins/workflow-topology.json`, `tests/structure/inventory.json`, `tests/fixtures/ports/v1-contract-inventory.json`, `tests/fixtures/events/state-additivity-baseline.json`. Unedited controls whose verdicts must not move: `tests/behaviour/provider-policy-adoption.test.ts` (its agent-less `DENIED TRAP` arm at 872-878 pins the delivered first-sorted-seat fallback on the selection paths — `TC-SEATB-BIND-004`, DEC-14), `tests/behaviour/harness-spawn-env.test.ts` (TC-HARN-012), `tests/behaviour/harness-profile-per-spawn.test.ts`, `tests/behaviour/harness-profile-propagation.test.ts`, `tests/behaviour/harness-profile-unrepresentable.test.ts`, `tests/behaviour/harness-resume-propagation.test.ts`, `tests/behaviour/harness-version-probe-seam.test.ts`, `tests/structure/harness-probe-construction-site.test.ts`, `tests/structure/harness-contract.test.ts`, `tests/structure/provider-profile-contract.test.ts`, `tests/structure/state-contract.test.ts`, `tests/conformance/harness-classification.test.ts`, `tests/checks/operator-contract-invariance.test.ts` (its comparison is the control that the updated `LANE_KEYS` fixture still equals the delivered field set), `tests/behaviour/dispatch-admission-preflight.test.ts`, `tests/behaviour/dispatch-additive-stability.test.ts`, `tests/behaviour/harness-telemetry-divergence.test.ts`, `tests/golden/lanes-list.test.ts`, `tests/golden/lanes-show.test.ts`, `tests/golden/dispatch-summary.test.ts`, `tests/golden/dispatch-status-worktree.test.ts`. A case that needs one of these labels it a **control**, never an extension, and never an updated pin. |
| **Fixtures and pins consumed** | `tests/fixtures/harness/spawn-env.ts` (the synthetic parent environment and its canaries), `tests/fixtures/harness/opencode-store/build.ts` (the observed store, its corrupt and capped variants and its privacy canary), `tests/fixtures/dispatch/admission.ts` (`createAdmissionHarness`, `runAdmission`), `tests/fixtures/queue/golden/lanes-list.{json,txt}` and `lanes-show.{json,txt}`, `tests/fixtures/dispatch/golden/summary.txt`, `tests/golden/status-{behind,lane-push,worktree,context-less}.txt`, and `tests/fixtures/pins/workflow-topology.json`. **The seven declared pin updates this change owns (all `Updated`)**, each edited as data in review by exactly the declared delta, never regenerated by a blanket rewrite: `tests/structure/inventory.json` (the source inventory the check and the contract suites read — gains exactly the new `packages/**` modules and their executable allowances); `tests/fixtures/events/state-additivity-baseline.json` (the state additivity baseline — gains the three record-kind constants and nothing removed or changed); `tests/structure/dispatch-contract.test.ts` (its `:96-120` lane-record field set and optional predicate — gains exactly `seats`, the GH-404/GH-413 additive-member precedent); `tests/conformance/dispatch/dispatch-parity-lane-resume.test.ts` (its `:32-49` `ACTIVE_KEYS`/`TERMINAL_KEYS` of the records the engine writes — gains exactly `seats`); `tests/fixtures/dispatch/operator/contract-baseline.ts` (its `:48-65` `LANE_KEYS` inventory — gains exactly `seats`, compared at `tests/checks/operator-contract-invariance.test.ts:29`, which stays a control); `tests/fixtures/pins/workflow-topology.json` (its `checkNames` entry gains exactly the one describe the check inventory adds to `tests/checks/ci-checks.test.ts`, because the chain is pinned as an exact string — its **job-id sets stay the unchanged control**); and `tests/fixtures/ports/v1-contract-inventory.json` (the contract-name inventory — gains exactly the exported names the binding types add). The fixtures re-run **unchanged** as controls are listed in §6.3. |
| **Current-truth pages consumed, not asserted** | `doc/spec/features/feature-provider-profiles.md` (§96 states the harness exposes no per-seat model variable family), `feature-harness-adapters.md` (§"Version window…" and lines 458–465 state the seam declares no model variable), `feature-dispatch-engine.md` (the lane record and the two read surfaces), `feature-state-layer.md` (additive record kinds), `feature-config-layer.md`, `feature-scheduling-engine.md`. Phase 7 reconciles them; this plan asserts the code and the committed documents those pages describe. |
| **Decisions consumed** | [`TDR-0040`](../../../decisions/TDR-0040-harness-seat-spawn-cardinality-and-seat-resolution.md) — **in force for this plan**: **C-1** (one seat per spawn; N seats are N spawns — `BIND-004`, `EVID-001`), **C-3** (what ran is stated, never fabricated or overwritten — `PIVOT-001`, `PIVOT-004`, `VIEW-002`), **C-5** (every delivered port, dispatch and command surface stays valid — `BIND-004`, `ENV-003`, `VIEW-003`, `INV-004`) and **C-6** (refusals are pre-session and the closed identity set is not widened; the `provider.profile.invalid` precedent A-2 — `ADMIT-001`, `ADMIT-003`), with A-2's ruled-out first-declared-seat guess now read as exactly the defect DEC-14 removes. [`TDR-0081`](../../../decisions/TDR-0081-seat-model-binding-amends-tdr-0040-c-2.md) — consumed as an **authored** record at status `Proposed`, its owner acceptance recorded at this change's pull-request review: it supersedes, by scoped supersession, exactly the two clauses of TDR-0040 **C-2** this change contradicts (the committed — never per-spawn — harness configuration carrying product variable references only, and the record-only, derived widening of the declared allowlist), and leaves C-1/C-3/C-5/C-6 and TDR-0054 unchanged (`CONF-001`, `ENV-001`, `ENV-003`, `EVID-001`). [`TDR-0054`](../../../decisions/TDR-0054-dispatch-spawn-identity-title-and-prompt.md) — the `pm` identity, spawn title and prompt, and the single-seat per-spawn binding, consumed as unchanged (`BIND-004`, `ENV-003`). TDR-0021 (deny-by-default environment — `ENV-001`, `CONF-002`) and TDR-0028 (the nomination gate — `ADMIT-001`) are consumed as delivered. Spec **DEC-15**..**DEC-18** are the four decisions this revision's cases turn on: **DEC-15** splits AC-F5-4 into the gated clause (a) classification and the post-merge clause (b) obligation (`EVID-002`, `VIEW-004`); **DEC-16** places the pivot's read in one additive identity-only projection inside the telemetry adapter and leaves the delivered capture untouched (`PIVOT-006`, `BOUND-001`); **DEC-17** widens the roster to the checkout's agent definitions and states the residual for an agent in no checkout definition (`BIND-003`, `ADMIT-004`, `INV-002`, RSK-11); **DEC-18** defines the legacy seat family in both forms and forbids both (`CONF-001`, `CONF-002`, `INV-001`). |
| **Ticket** | GitHub issue `juliusz-cwiakalski/jaiship#422`, milestone "M4: Jaiship-native delivery", story M4-S51. Its five required behaviours are traced in §3.1.1. |
| [`chg-GH-441-test-plan.md`](../2026-11/2026-11-30--GH-441--identifier-register-and-lint/chg-GH-441-test-plan.md) and [`chg-GH-374-test-plan.md`](../2026-11/2026-11-20--GH-374--provider-policy-adoption/chg-GH-374-test-plan.md) | Format precedents: the verification-map framing, the case id blocks, the coverage-integrity table, per-case negative controls, and the declared assertion bases (`SEAM-TP-1`, `BYTE-TP`, `READ-TP`, `ORDER-TP`, `NOEMPTY-TP`). |

## 3. Coverage Overview

All **18** acceptance criteria map to at least one named case, and no case is an orphan. The plan carries **33 cases** in nine blocks: **4** binding-set cases (`TC-SEATB-BIND-001..004`), **3** committed-configuration cases (`TC-SEATB-CONF-001..003`), **4** spawn-environment cases (`TC-SEATB-ENV-001..004`), **4** admission cases (`TC-SEATB-ADMIT-001..004`), **7** pivot cases (`TC-SEATB-PIVOT-001..007`), **4** read-surface cases (`TC-SEATB-VIEW-001..004`), **4** invariant cases (`TC-SEATB-INV-001..004`), **1** boundary case (`TC-SEATB-BOUND-001`) and **2** evidence cases (`TC-SEATB-EVID-001..002`). The mapping is uneven in one direction by design: a criterion whose wording spans several independent observables is covered by more than one case (`AC-F2-1` by three, `AC-F5-1` by three, `AC-F6-1` by three, `AC-F1-1` by four, `AC-F3-1`/`AC-F3-2` by two each, `AC-F4-1` by four, `AC-F5-2` by four, `AC-F7-1` by three), while every case names at least one AC.

**Identifier scoping (declared).** Every new case id is prefixed `TC-SEATB-<BLOCK>-<NNN>`. No `TC-SEATB-*` id exists in `tests/`, `scripts/` or `doc/changes/` at authoring time, and no delivered case id is reused. The blocks are behaviour-scoped rather than file-scoped, so a case keeps its id if a suite is split. Every new `describe` title in a shared suite is prefixed `GH-422`, and no delivered label is renamed.

### 3.1 Functional Coverage (F-#, AC-#)

| AC ID | Criterion (condensed) | TC ID(s) | Status |
|---|---|---|---|
| AC-F1-1 | One binding set exists per lane with exactly one entry per roster agent, in ascending byte order of the agent identity, carrying the agent identity, the seat the **narrowed binding seat resolution** yields (DEC-14: override, exactly-named seat, a single-seat profile's only seat, else unbound), that seat's resolved model and the agent's derived variable; the lane record's `seats[]`, the agent-keyed environment record's binding entries, the declared environment entries and the verification's reference all read that one set; resolving twice with identical configuration and clock is byte-identical with 0 ambient environment reads, 0 store reads, 0 network calls and 0 harness invocations; the delivered `targetSeatName` is unchanged on the delivered selection paths | TC-SEATB-BIND-001, TC-SEATB-BIND-003, TC-SEATB-BIND-004, TC-SEATB-BOUND-001 | Covered |
| AC-F1-2 | An `agentOverrides` redirect names the agent, carries the override seat's resolved model and publishes it under the agent's own variable; the redirected seat's own name appears in no entry the agent consumes; no name appears twice in the record | TC-SEATB-BIND-002 | Covered |
| AC-F2-1 | Every roster agent carries a `model` whose value is exactly a reference to that agent's own product variable, with 0 model literals, 0 legacy seat-family variable names in **either** of their two forms (the pre-rename in-grammar `OC_ADOS_AGENT_<TOKEN>_MODEL` family and the bare `ADOS_` prefix) and 0 references to another agent's variable, and no other setting in the document changed | TC-SEATB-CONF-001, TC-SEATB-CONF-003, TC-SEATB-EVID-001 | Covered |
| AC-F2-2 | Spawned from a hostile launching environment exporting the product's own binding names, **both legacy seat-family forms** (the 25 pre-rename in-grammar names and the bare `ADOS_` names) and generic harness model names, each with a wrong model, each of the 25 seats resolves the nominated profile's model, the child environment's key set equals the declared set exactly, and 0 hostile names reach the child | TC-SEATB-CONF-002, TC-SEATB-EVID-001 | Covered |
| AC-F3-1 | A record-only declared binding entry absent from the record fails the spawn closed with `harness.spawn.variable-missing` naming the variable, the parent's value for that name is never used, and no partial environment is produced | TC-SEATB-ENV-001, TC-SEATB-ENV-004 | Covered |
| AC-F3-2 | A binding entry declared as both record-only and optional is refused with `config.value.invalid` naming the field, and no spawn is attempted | TC-SEATB-ENV-002, TC-SEATB-ENV-004 | Covered |
| AC-F3-3 | The bounded version probe and every pre-session read carry the delivered minimal declaration with 0 binding entries, and the single-probe rule and its byte-identical environment hold | TC-SEATB-ENV-003, TC-SEATB-BOUND-001 | Covered |
| AC-F4-1 | **Given** a validated profile that declares two or more seats and neither a seat exactly named after a roster agent nor an `agentOverrides` entry for it — a shape the parser accepts — **when** admission runs, **then** `provider.profile.invalid` at exit `1` with the bounded `error.summary` naming the profile, the bound/required counts and the unbound seats in ascending byte order, at most 3 named with an exact ` +<n> more`, values single-lined at 64 characters, no lease/worktree/attempt/divergence/handover/lane/queue record, no event, no spawn and no resume; **and given** a profile declaring exactly one seat, **then** every roster agent binds to it and no refusal occurs; **and given** an agent definition present in the checkout that **no** profile binds, **then** the roster still contains it (DM-10, DEC-17) and the refusal fires naming it; **and given** an agent in no checkout definition and no profile, **then** it is not in the roster and no refusal is claimed for it (detected `unbound`, RSK-11) | TC-SEATB-ADMIT-001, TC-SEATB-ADMIT-002, TC-SEATB-ADMIT-004, TC-SEATB-BIND-003, TC-SEATB-BIND-004 | Covered |
| AC-F4-2 | The refusal adds no error-table row, no `detail` envelope member, no exit projection and no failure-envelope shape change, and its remediation is the delivered `provider.profile.invalid` text | TC-SEATB-ADMIT-003 | Covered |
| AC-F5-1 | A recorded session group whose model differs from the seat's binding produces exactly one recorded fact naming the seat, the binding model and the recorded model, identified by `(attempt, session, agent)`, and a second pass over the same difference appends nothing | TC-SEATB-PIVOT-001, TC-SEATB-PIVOT-002, TC-SEATB-PIVOT-007 | Covered |
| AC-F5-2 | Matching groups, groups with no model identity and groups naming an agent with no binding entry are recorded `matched`, `unobserved` (closed reason `no-model-identity`) and `unbound`; an unreadable store appends nothing, keeps the classified `state.*` identity and is never projected as a match | TC-SEATB-PIVOT-003, TC-SEATB-PIVOT-004, TC-SEATB-PIVOT-006, TC-SEATB-ADMIT-004 | Covered |
| AC-F5-3 | A lane with no observed group to compare at an acquisition appends no verification record; a lane reaching its terminal classification runs exactly one pass over its recorded groups and at most one record is appended for that pass | TC-SEATB-PIVOT-005 | Covered |
| AC-F5-4 | **Clause (a) — in-change, gated:** over a **pre-change** lane on the reference host the delivered pivot correctly **classifies** every recorded group into one of the four closed verdicts, recorded on the pull request as the seat-to-model mapping and per-verdict counts only, with no account figure; any verdict is a correct outcome and the check is the classification's correctness for the recorded facts (a read that omits a group, relabels a verdict, or reports a resolved-at-read set as a recorded one fails). **Clause (b) — post-merge obligation:** the ticket's seat-for-seat match is discharged by the first lane dispatched after the merge, read back on the ticket with the same mapping-only evidence, and is claimed satisfied nowhere in this plan | TC-SEATB-EVID-002, TC-SEATB-VIEW-004 | Covered (clause (a) gated; clause (b) recorded as an obligation, not a test result) |
| AC-F6-1 | `dispatch status <ref>` lists each seat with its model, agent and variable and carries the verification with its per-verdict counts and entries; a pre-change lane whose nomination is recorded answers the same set with `basis: resolved-at-read`; a lane with neither answers no seat member at all rather than an empty list | TC-SEATB-VIEW-001, TC-SEATB-VIEW-002, TC-SEATB-PIVOT-007 | Covered |
| AC-F6-2 | `lanes list` carries the bounded `seatBounds` summary and `lanes show <ref>` the per-seat list, and every delivered member, line and golden is byte-identical when those members are absent | TC-SEATB-VIEW-003 | Covered |
| AC-F6-3 | All three surfaces and the verification record carry 0 cost, token, balance or quota values and 0 credential, prompt or transcript content | TC-SEATB-VIEW-004 | Covered |
| AC-F7-1 | The invariant exits zero on the delivered tree and exits non-zero naming the agent and the mismatch for each of four planted drifts (a model literal, a **legacy seat-family variable name in each of its two forms**, a missing roster entry, a mistyped variable name), for a second discovered configuration binding a roster agent's model, and for an agent definition present in the checkout that no profile binds | TC-SEATB-INV-001, TC-SEATB-INV-002 | Covered |
| AC-F7-2 | The check is a member of the aggregate quality gate and a step of the `ts-invariants` CI job, the inventory, topology and bindingness meta-tests include it, no existing check is removed or reordered, and it introduces 0 bypass constructs | TC-SEATB-INV-003, TC-SEATB-INV-004 | Covered |

### 3.1.1 Ticket acceptance clauses (five required behaviours: all five fully traced)

| Ticket requirement | Specification ACs | Cases | Reading |
|---|---|---|---|
| "A lane runs each seat on the model its nominated profile binds, either by the spawn expressing the seat or by the repository's harness configuration binding each agent to the product's seat variable with no fallback to an older variable" | `AC-F1-1`, `AC-F2-1`, `AC-F2-2` | `TC-SEATB-BIND-001`, `TC-SEATB-BIND-003`, `TC-SEATB-CONF-001`, `TC-SEATB-CONF-002`, `TC-SEATB-CONF-003`, `TC-SEATB-EVID-001` | Fully traced |
| "A missing binding is a classified refusal at admission; it names the seat and the profile; a seat never falls back to a default model in silence; nothing is spawned" | `AC-F4-1`, `AC-F4-2` | `TC-SEATB-ADMIT-001`, `TC-SEATB-ADMIT-002`, `TC-SEATB-ADMIT-003`, `TC-SEATB-BIND-004` (after the fact: `TC-SEATB-PIVOT-003`) | Fully traced; the refusal's given is a **validated configuration** (DEC-14) and the delivered first-sorted-seat behaviour it removes is pinned unchanged by `TC-SEATB-BIND-004` |
| "The variables of the launching shell never decide a lane's model" | `AC-F2-2`, `AC-F3-1`, `AC-F3-3` | `TC-SEATB-CONF-002`, `TC-SEATB-ENV-001`, `TC-SEATB-ENV-002`, `TC-SEATB-ENV-003`, `TC-SEATB-ENV-004`, `TC-SEATB-BOUND-001` | Fully traced |
| "The binding is recorded and visible: the lane's record lists each seat and its model, and `dispatch status` and `lanes` show them" | `AC-F1-1`, `AC-F6-1`, `AC-F6-2` | `TC-SEATB-BIND-001`, `TC-SEATB-VIEW-001`, `TC-SEATB-VIEW-002`, `TC-SEATB-VIEW-003` | Fully traced |
| "It is verified from the store: after a spawn, the model the harness recorded for the session is compared with the binding, and a difference is an event" | `AC-F5-1`..`AC-F5-4` | `TC-SEATB-PIVOT-001`..`007`, `TC-SEATB-EVID-002` | Fully traced; the "event" reading is DEC-6's durable state record, clause (a) is the declared manual detector evidence (`TC-SEATB-EVID-002`), and clause (b) is the post-merge obligation no case asserts |

### 3.2 Interface Coverage (EVT-1, DM-1..DM-10)

| Element | Description | TC ID(s) | Status |
|---|---|---|---|
| DM-1 | Committed binding block: one `model` per roster agent, value exactly that agent's variable reference; a literal, a **legacy seat-family name in either of its two forms** (the pre-rename in-grammar `OC_ADOS_AGENT_<TOKEN>_MODEL` family and the bare `ADOS_` prefix — DEC-18) or another agent's variable is a violation; the block names no model, so it is profile- and lane-independent | TC-SEATB-CONF-001, TC-SEATB-CONF-003, TC-SEATB-INV-001, TC-SEATB-INV-002 | Covered |
| DM-2 | Derived binding name: `OC_<PREFIX>_AGENT_<TOKEN>_MODEL`, prefix from the branding environment prefix, token the identity uppercased with every run outside `[A-Z0-9]` collapsed to `_` and edges stripped, one name per agent, never from an `envName` override | TC-SEATB-CONF-003, TC-SEATB-BIND-001, TC-SEATB-BIND-002 | Covered |
| DM-3 | Binding-set entry `{agent, seat, model, variable}`, the seat being the one the **narrowed binding seat resolution** yields (override, exactly-named seat, a single-seat profile's only seat, else none — DEC-14), pure and total over the roster only for a complete profile, entries in ascending byte order of the agent identity, the single input of DM-4, DM-5, DM-7 and DM-8 | TC-SEATB-BIND-001, TC-SEATB-BIND-002, TC-SEATB-BIND-003, TC-SEATB-BIND-004 | Covered |
| DM-4 | `dispatch.lane` additive `seats[]` at every `active` acquisition and on the terminal record, in roster order and bounded at 32 entries with a counted truncation; absent on a pre-change record and readable without it | TC-SEATB-BIND-001, TC-SEATB-VIEW-001, TC-SEATB-VIEW-002, TC-SEATB-VIEW-003 | Covered |
| DM-5 | Environment-record additive entries built **agent-keyed** (part of this change's work, not a delivered shape): one `set` entry per roster agent named by DM-2 and valued by that agent's DM-3 model; a declared seat whose name is not a roster agent keeps its delivered seat-keyed entry and its `envName`; one name never appears twice; the standalone `provider profile resolve --for-spawn` keeps its delivered seat-keyed output | TC-SEATB-BIND-001, TC-SEATB-BIND-002, TC-SEATB-BIND-004, TC-SEATB-ENV-004 | Covered |
| DM-6 | Deny-by-default marker `valueFrom: "record"`: record-only value source, parent never consulted, absence is `harness.spawn.variable-missing`, required, mutually exclusive with `optional`, variable-only | TC-SEATB-ENV-001, TC-SEATB-ENV-002, TC-SEATB-ENV-004, TC-SEATB-CONF-002 | Covered |
| DM-7 | Verification record payload: pass instant, nomination, bounded per-group entries with the closed verdict, per-verdict counts, counted truncation; divergence identity `(attempt, session, agent)`; entries ordered by the roster order of their recorded agent (DM-10), then by session identity in ascending byte order | TC-SEATB-PIVOT-001, TC-SEATB-PIVOT-002, TC-SEATB-PIVOT-003, TC-SEATB-PIVOT-006, TC-SEATB-INV-004 | Covered |
| DM-8 | `dispatch status` additive `seats` (the DM-3 list in roster order, `SEATS_MAX_ENTRIES = 32` with `kept = 32` and `omitted = roster - 32`) and `seatVerification` (`{basis, verifiedAt?, counts, entries[], truncation?}`, entries at most 64 reusing EVT-1) with the disclosed `basis` (`recorded` or `resolved-at-read`), disclosed and never written back | TC-SEATB-VIEW-001, TC-SEATB-VIEW-002, TC-SEATB-PIVOT-007 | Covered |
| DM-9 | `lanes` additive `seatBounds` (`{bound, diverged, verifiedAt?}` — two integers plus one optional instant, **no array member and therefore no truncation**) on `lanes list` and `lanes show`; the full DM-3 list (bounded at 32) and the verification entries (at most 64) on `lanes show <ref>` only; absent members render byte-identically | TC-SEATB-VIEW-003 | Covered |
| DM-10 | Roster: the union of the configuration's declared seats, every key of every profile's `agentOverrides`, and **the agent definitions present in the checkout** (the sorted `.opencode/agent/` identities, injected as a deterministic input so the resolution reads no filesystem), never hardcoded, ordered by **ascending byte order of the agent identity** (UTF-8 code-unit order, the delivered `Object.keys(seats).sort()` order) — the canonical order of DM-3, DM-4, DM-7, DM-8, DM-9 and of the refusal's unbound-seat list | TC-SEATB-BIND-003, TC-SEATB-ADMIT-001, TC-SEATB-ADMIT-004, TC-SEATB-PIVOT-001, TC-SEATB-PIVOT-003, TC-SEATB-VIEW-001, TC-SEATB-VIEW-003, TC-SEATB-INV-002 | Covered |
| EVT-1 | Record kind `dispatch.seat-binding`, payload schema `delivery.dispatch.seat-binding.v1`, store-scoped key prefix `dispatch.seat-binding:<ref>`, one record per pass that states something new, the fold yielding the latest verdict per `(attempt, session, agent)`, entries ordered by roster order then session identity in ascending byte order and bounded at 64 with a counted truncation, each string at most 200 bytes, payload at most 16 KiB, fenced append with a post-append verified re-read, and a wrong kind/malformed payload/count mismatch classified `state.store.torn` | TC-SEATB-PIVOT-001, TC-SEATB-PIVOT-002, TC-SEATB-PIVOT-003, TC-SEATB-PIVOT-004, TC-SEATB-PIVOT-005, TC-SEATB-PIVOT-006, TC-SEATB-INV-004 | Covered |

No `API-` element exists: spec §8.1 records N/A (no HTTP surface, no vendor API, no endpoint read).

### 3.3 Non-Functional Coverage (NFR-#)

| NFR ID | Threshold | TC ID(s) | Status |
|---|---|---|---|
| NFR-1 | Determinism and purity: identical configuration, roster, policy and clock produce a byte-identical set, environment record and declared entry list; 0 ambient environment reads, 0 store reads, 0 network calls, 0 harness invocations, 0 writes in the resolution | TC-SEATB-BIND-001, TC-SEATB-BOUND-001, TC-SEATB-PIVOT-007 | Covered |
| NFR-2 | Refusal completeness and pre-session position: 100% of unbound-seat refusals name the profile and at least the first unbound seat in the pinned summary grammar, the seats in ascending byte order, at most **3** named with an exact ` +<n> more` for the rest and each value single-lined at `PROFILE_SUMMARY_MAX_CHARS = 64`; 0 leases, worktrees, attempts, lane records, queue records or events; 0 spawn or resume calls | TC-SEATB-ADMIT-001, TC-SEATB-ADMIT-002 | Covered |
| NFR-3 | Shell independence: 0 of the roster's model variables can take a value from the launching shell; the child key set equals the declared set exactly; 0 undeclared parent names reach the child | TC-SEATB-CONF-002, TC-SEATB-ENV-001, TC-SEATB-ENV-003 | Covered |
| NFR-4 | Verification cost and idempotence, asserted **per moment only**: at most 1 bounded read-only store read and at most 1 recorded pass per qualifying write moment, at most 1 record per pass, append-on-change (a pass repeating the newest entry set appends 0), 0 duplicate facts per `(attempt, session, agent)`; **no fixed pass count is asserted anywhere** — the lane total is **derived** from the **injected** `lane.restart-budget`, the **injected** count of resumes after a standing park, plus 1 terminal classification (`budget + resumes + 1`; 4 with the shipped 3 and no resume), and the per-moment bound holds in an invocation that carries both a restart and a resume; 0 harness-store writes, 0 network calls | TC-SEATB-PIVOT-002, TC-SEATB-PIVOT-005, TC-SEATB-PIVOT-006, TC-SEATB-BOUND-001 | Covered |
| NFR-5 | Evidence bounds and secrecy: verification entries ≤ 64 with counted truncation (EVT-1's own declared bound), each agent/seat/model/variable ≤ 200 bytes, payload ≤ 16 KiB; `dispatch status` `seats` and the `lanes show` per-seat list ≤ `SEATS_MAX_ENTRIES = 32` with `kept = 32` and `omitted = roster - 32` (or the record's own carried truncation, `TC-SEATB-VIEW-003`); `seatBounds` carries no array member; the refusal summary names ≤ 3 seats with an exact counted remainder and bounds each value at 64 single-lined characters; **0 store columns read beyond the declared identity-only projection** (session `id`, `parent_id`, `agent`, `model`): 0 `cost` columns, 0 `tokens_*` columns and 0 message-row reads on the pivot's path; 0 account figures, 0 credential material, 0 prompt or transcript content on the record, on `dispatch status`, on `lanes`, or in the pull-request evidence | TC-SEATB-ADMIT-001, TC-SEATB-PIVOT-006, TC-SEATB-PIVOT-004, TC-SEATB-VIEW-001, TC-SEATB-VIEW-003, TC-SEATB-VIEW-004 | Covered |
| NFR-6 | Additivity: 0 delivered members removed, renamed or retyped; a pre-change record reads unchanged; an absent additive member renders byte-identically; the delivered `targetSeatName`, selection paths, per-spawn binding and `provider profile resolve --for-spawn` output are unchanged; no state schema-version bump and no migration | TC-SEATB-VIEW-003, TC-SEATB-ADMIT-003, TC-SEATB-ENV-004, TC-SEATB-BIND-004, TC-SEATB-INV-004 | Covered |
| NFR-7 | Static bindingness: the check is in the aggregate gate and a step of `ts-invariants`; 0 violations on the delivered tree; 4 of 4 planted drift classes fail it (the legacy class matched in **both** forms) and 1 of 1 planted omitted-agent case (a checkout agent definition no profile binds) fails it | TC-SEATB-INV-001, TC-SEATB-INV-002, TC-SEATB-INV-003, TC-SEATB-ADMIT-004 | Covered |
| NFR-8 | Coverage: 25 of 25 roster agents bound in the committed configuration and in each of the two committed profiles' binding sets; 100% of a lane's recorded session groups receive exactly one verdict on a successful pass | TC-SEATB-BIND-001, TC-SEATB-BIND-003, TC-SEATB-CONF-001, TC-SEATB-CONF-002, TC-SEATB-PIVOT-003 | Covered |

### 3.4 Coverage-Matrix Integrity

| Check | Value | Verdict |
|---|---|---|
| Acceptance criteria in the specification | 18 (`AC-F1-1`..`AC-F7-2`) | — |
| Acceptance criteria with at least one case | **18** | Pass |
| Acceptance criteria uncovered / TODO | 0 | Pass |
| Cases in this plan | **33** (`TC-SEATB-BIND-001..004`, `CONF-001..003`, `ENV-001..004`, `ADMIT-001..004`, `PIVOT-001..007`, `VIEW-001..004`, `INV-001..004`, `BOUND-001`, `EVID-001..002`) | — |
| Cases naming at least one AC (no orphans) | 33 | Pass |
| Cases that are `manual` | 2 (`TC-SEATB-EVID-001`, `TC-SEATB-EVID-002`) — each with an exact oracle, a committed evidence artifact and an automated companion scan (§5.2, §8.1) | Declared |
| Cases whose suite cannot be resolved | 0 (every case names a directory that exists in this checkout; `tests/contract/` does not — `GAP-T2`) | Pass |
| Cases with a `Negative control` (a defect-present control that must fail) | 33 of 33 | Pass |
| Case ids present in the tree with no row in this plan | 0 (no case id is written to the tree by this plan; §7 is the forward map) | Pass |
| Capabilities covered | F-1..F-7 (7/7) | Pass |
| NFRs covered | NFR-1..NFR-8 (8/8) | Pass |
| Data-model elements covered | DM-1..DM-10 (10/10) | Pass |
| Record kinds covered | EVT-1 (1/1) | Pass |
| Decisions covered | DEC-1, DEC-3..DEC-18 (17 of 18 named by a case; DEC-2 is asserted through AC-F1-1's per-spawn retention and the delivery gate, and DEC-15 is a split whose clause (b) is an obligation no case may assert) | Declared |
| Risks covered | RSK-1 (`CONF-001`, `INV-001`), RSK-2 (`EVID-001`), RSK-3 (`ENV-001`, `PIVOT-003`), RSK-4 (`INV-001`, `ADMIT-002`), RSK-5 (`PIVOT-004`), RSK-6 (`INV-002`), RSK-7 (`CONF-001`, `ENV-001`, `ADMIT-003`, delivery gate), RSK-8 (`EVID-002`, both clauses), RSK-9 (`PIVOT-007`), RSK-10 (`ADMIT-001`, `ADMIT-002`, `ADMIT-004`, `BIND-004`), RSK-11 (`ADMIT-004`, `PIVOT-003`) — 11/11 | Pass |
| Ticket required behaviours traced | 5 fully traced (§3.1.1) | Pass |
| AC → TC direction present | §3.1 | Pass |
| TC → AC direction present | §5.1 index (one `AC` column per row) and every §5.2 case's `Related IDs` | Pass |
| Cases appearing in the Automation Plan (§7) | 33 of 33 | Pass |
| Roster parity asserted both directions | 25 roster agents ↔ 25 `.opencode/agent/*.md` definitions, on both committed profiles, with the checkout set an **input** to the roster rather than a comparison against it (`TC-SEATB-BIND-003`, `TC-SEATB-CONF-001` for the block, `TC-SEATB-ADMIT-004` for the omitted agent) | Pass |
| Owning suites | 15 new suites, 1 new invariant check (`scripts/checks/harness-seat-binding.ts`), 8 extended suites (`harness-environment-marker`, `event-state-additivity`, `ci-checks`, `ci-wiring`, `privacy-ci-wiring`, `license-ci-binding`, `milestone-gate`, `content-inventory`) and the **seven declared pin updates** (`tests/structure/inventory.json`, `tests/fixtures/events/state-additivity-baseline.json`, `tests/structure/dispatch-contract.test.ts`, `tests/conformance/dispatch/dispatch-parity-lane-resume.test.ts`, `tests/fixtures/dispatch/operator/contract-baseline.ts`, `tests/fixtures/pins/workflow-topology.json`, `tests/fixtures/ports/v1-contract-inventory.json` — all **Updated**, §6.3); every other delivered suite and fixture this plan drives is an **unedited control**, and no path is labelled both; none names a non-existent directory | Pass |
| Blocking findings | 0 coverage gaps; **0 open questions** (the four v1.0 questions are closed by spec v1.1 and the four v1.2 questions by DEC-15..DEC-18 — §8.3 records each resolution); the specification-declared constants (3 named seats, 32 entries, the 64-entry verification bound declared with EVT-1) are declared as oracle bases in `SPECNUM-TP`, the AC-F5-4 clause split in `CLASSIFY-TP` and the two legacy forms in `LEGACY-TP` (§3.5) | Declared |

### 3.5 Declared assertion bases, deliberate non-proofs and gaps

| ID | What is asserted, and how | Cases | AC / NFR |
|---|---|---|---|
| **SEAM-TP-1 — in-process seams, never the installed binary or a real harness** | Every case drives the delivered in-process composition (`runDispatch` with injected ports, `createProductionComposer`/`runCli` over a scratch checkout and state root, the pure builder, the resolver, the read surfaces) with injected facts. Tests run under `bun test` in CI where no `jaiship` binary and no `opencode` session exist, so a case that spawned either would fail for the wrong reason. **Assertion:** a case whose seam cannot be resolved **fails naming the missing seam**; it never skips and never falls back to an ambient read or a subprocess. The unbound-seat refusal's *given* is therefore a **configuration document parsed by the delivered parser** and handed through the nomination port (`ADMIT-001`, `ADMIT-002`), never a hand-built fixture that bypasses validation. Precedents: `tests/fixtures/dispatch/admission.ts`, `tests/behaviour/harness-spawn-env.test.ts`, `tests/behaviour/dispatch-admission-preflight.test.ts`. | All behaviour cases | all |
| **BYTE-TP — byte equality is the oracle where bytes are the contract** | Five properties are byte-shaped: the child environment, the probe's environment, the binding set across two resolutions, the refusal summary and the EVT-1 entry list across two configurations whose keys are inserted in different orders, and the delivered read surfaces when the additive members are absent. **Assertion:** compare serialised text/`canonicalHarnessJson` output, compare key sets as sorted sets with exact equality in both directions, and compare the committed goldens byte-for-byte. A key-order-preserving implementation fails the byte comparison; an implementation that adds a member unconditionally fails the golden. | `CONF-002`, `ENV-003`, `BIND-001`, `ADMIT-001`, `PIVOT-001`, `VIEW-001`, `VIEW-003` | AC-F2-2, AC-F3-3, AC-F1-1, AC-F4-1, AC-F5-1, AC-F6-2, NFR-1, NFR-6 |
| **READ-TP — zero-read claims are proven by a recording stub plus a planted control** | "The resolution reads no ambient environment / no store / no network / no harness" and "the parent value for a record-only name is never read" are absences over open spaces. **Assertion:** a recording accessor (a `Proxy` over the parent-environment record, a recording file-access stub, an armed throwing store/transport/spawn seam) records every probe and read; the case asserts a **zero** count **and** a positive control in which a planted read is recorded by the same accessor, so an accessor that never records fails rather than passing. | `BIND-001`, `ENV-001`, `BOUND-001`, `VIEW-002` | AC-F1-1, AC-F3-1, AC-F3-3, NFR-1, NFR-3 |
| **ORDER-TP — every ordering is the ascending byte order of the agent identity** | DM-10 fixes one order — **ascending byte order of the agent identity** (UTF-8 code-unit order, the delivered `Object.keys(seats).sort()` order) — and five surfaces carry it: the refusal's unbound-seat list, the binding set, `dispatch.lane` `seats[]`, the EVT-1 entries (roster order of the recorded agent, then session identity in ascending byte order) and the member/line order of the read surfaces. **Assertion:** each is compared as an exact sequence deep-equal to an array built from the roster, never as set membership; the refusal summary and the EVT-1 entry list are additionally asserted **byte-identical across two configurations whose profile keys are inserted in different orders**, so the order is a property of the identities and not of insertion order. | `ADMIT-001`, `BIND-001`, `BIND-003`, `PIVOT-001`, `PIVOT-003`, `PIVOT-006`, `VIEW-001`, `VIEW-003` | AC-F1-1, AC-F4-1, AC-F5-1, AC-F6-1, NFR-1, NFR-2 |
| **NOEMPTY-TP — an absence over a surface that could be empty is guarded structurally** | "Zero hostile names reach the child", "zero account figures", "zero findings on the delivered tree" and "zero drift on the delivered tree" are absences over surfaces that could silently be empty. **Assertion:** every such case asserts the examined population first (the child's key count and its declared-key set; the store group count and the canary rows; the roster size the check reports; the number of discovered configurations examined), **fails when the population is zero**, and reports one planted positive per class that must be detected by the same scanner/predicate. | `CONF-002`, `VIEW-004`, `INV-001`, `INV-002`, `PIVOT-006` | AC-F2-2, AC-F6-3, AC-F7-1, NFR-5, NFR-7 |
| **Non-proof: no real lane, no real harness session** | A live `dispatch GH-422` claims the repository lease and starts a second delivery. **Assertion instead:** the lane-level arms are driven through the injected dispatch ports and the composed program over a scratch checkout and state root; the harness is a fixture store and an injected spawn seam. No case claims a live session, a live lane or a live harness observation except `TC-SEATB-EVID-002`, which is `manual`. | `ADMIT-001`, `PIVOT-005`, `VIEW-001` | AC-F4-1, AC-F5-3, AC-F6-1 |
| **Non-proof: the substitution contract is assumed, not proven, inside the suites** | A-1 (the harness substitutes `{env:VAR}` inside a per-agent `model` value) cannot be proven by a permanent suite: it needs the installed harness. **Assertion instead:** the suites assert the **contract** — agent → product variable, no literal, no legacy name — which is carrier-independent; `TC-SEATB-EVID-001` is the one probe that settles it, and it is `manual`, with its declared fallback (the agent definition's `model` field, pinned by the same invariant). A **substitution** FAIL moves only `TC-SEATB-CONF-001`'s *file* (after a second bounded probe of that surface is recorded in the same evidence file) and its oracle does not; a **precedence** FAIL moves nothing — delivery stops and reports, the carrier does not move. | `CONF-001`, `CONF-003`, `INV-002`, `EVID-001` | AC-F2-1, AC-F2-2 |
| **Non-proof: a machine-wide harness configuration cannot be prevented** | The repository's configuration outranks a user-global one in the normal case, and a managed/system configuration still outranks both (RSK-1). **Assertion instead:** prevention is asserted on the committed document, and detection is asserted universally by the pivot (`PIVOT-001`..`003`) and the read surfaces (`VIEW-001`..`002`). No case claims a system-wide configuration is outranked. | `CONF-001`, `PIVOT-001`, `VIEW-001` | AC-F2-1, AC-F5-1, AC-F6-1 |
| **DEC14-TP — the narrow binding resolution and the delivered rule are asserted apart** | DEC-14 narrows the **binding** (`agentOverrides` entry → exactly-named seat → a single-seat profile's only seat → none) and leaves the delivered `targetSeatName` (`profile.ts:143-150`, the unconditional first sorted seat) untouched on the delivered selection paths. **Assertion:** the same validated configuration is read twice — the binding resolver answers `unbound` for the omitted agent, while `targetSeatName` answers the first sorted seat and its model — and the delivered behaviour is additionally pinned by an **unedited** control (`tests/behaviour/provider-policy-adoption.test.ts`, lines 872-878, the `DENIED TRAP` agent-less arm). A case that makes the delivered path return `undefined`, or makes the vision gate use DEC-14, fails. | `ADMIT-002`, `BIND-004` | AC-F1-1, AC-F4-1, NFR-6 |
| **SPECNUM-TP — three specification-declared bounds are the oracle, one delivered constant is read from the tree** | NFR-5 states at most **3** named unbound seats with an exact ` +<n> more`, `SEATS_MAX_ENTRIES = 32` on `seats` and the `lanes show` per-seat list, and at most **64** verification entries; the 64-entry bound is **EVT-1's own declared bound, delivered by this change**, not a constant that exists in the tree today, and the 3 and the 32 likewise have no delivered counterpart. **Assertion:** the cases assert those three exact numbers as the specification's values (naming the spec clause on failure), while the one bound that **does** have a delivered counterpart — `PROFILE_SUMMARY_MAX_CHARS = 64` (`production.ts:1660-1673`) — is read from the delivered constant rather than transcribed. A case that cannot find the delivered constant fails naming it; a case that transcribes it fails the same arm. | `ADMIT-001`, `VIEW-001`, `VIEW-003`, `PIVOT-006` | AC-F4-1, AC-F5-2, AC-F6-1, AC-F6-2, NFR-2, NFR-5 |
| **CLASSIFY-TP — the AC-F5-4 oracle is the correctness of the classification, never its verdict** | Clause (a) reads a **pre-change** lane whose seats the older profile system resolved, so its correct classification is frequently `diverged` or `unbound`; an oracle that required `matched` would make the gate unfalsifiable the other way (it could only pass by a shell-produced match). **Assertion:** `TC-SEATB-EVID-002` compares the recorded groups against the facts the store actually holds — every recorded group appears exactly once, its verdict is the one its recorded model and the binding imply, its `basis` is `recorded` or `resolved-at-read` as the lane's record requires, and a resolved-at-read set is never reported as a recorded one — and accepts **any** of the four verdicts as a correct outcome. A read that omits a recorded group, relabels a verdict, or presents a resolved-at-read set as recorded fails, as does an evidence file that claims clause (b) satisfied. | `EVID-002`, `VIEW-004` | AC-F5-4, AC-F6-3, NFR-5, DEC-15 |
| **LEGACY-TP — the legacy seat family is two forms and both are planted, both are refused** | The delivered older per-seat family is the **pre-rename brand inside the same grammar** (`OC_ADOS_AGENT_<TOKEN>_MODEL`, `OC_ADOS_MODEL_PROFILE`), and the compatibility surface also maps bare `ADOS_*`; a check that looked for the bare prefix alone would pass a block naming `{env:OC_ADOS_AGENT_CODER_MODEL}`. **Assertion:** `TC-SEATB-INV-001`'s mutant m2 is the in-grammar form `{env:OC_ADOS_AGENT_CODER_MODEL}` and a second, distinct mutant supplies the bare form; both must fail the same `legacy-variable-name` class by name, and the hostile fixture plants both families in the parent environment (`TC-SEATB-CONF-002`). A case that only plants the bare form fails its own non-vacuity arm. | `CONF-001`, `CONF-002`, `INV-001` | AC-F2-1, AC-F2-2, AC-F7-1, NFR-7, DEC-18 |
| **GAP-T1..GAP-T4 (GAP-T5 retired)** | Declared in §1.2: phase ownership, the absent `tests/contract/` layer, delivery-bound names, and the two manual evidence steps; the unstated-bounds gap is retired and replaced by `SPECNUM-TP` above. No row is counted as a behavioural pass. | — | — |

**Cited specification open questions.** **OQ-1** (does the supported harness substitute the variable inside a per-agent `model` value, and does a project configuration outrank a user-global one) is settled by `TC-SEATB-EVID-001`, which records the answer as evidence: a **substitution** FAIL selects the carrier through a second bounded probe of the agent-definition frontmatter surface recorded in the same file before any carrier edit, a **precedence** FAIL stops delivery and reports with the carrier unmoved, and no acceptance criterion changes if either answer is negative (DEC-10). **OQ-2** (a subset profile) is resolved as DEC-5/RSK-10 and is now exercised on a real document: `TC-SEATB-ADMIT-001`/`ADMIT-002` build the subset profile from configuration under DEC-14. **OQ-3** (the copilot literal template) is **closed as deferred by NG-11**: `TC-SEATB-INV-002` asserts only that the template stays outside the declared discovered-configuration set, and no case converts it. **OQ-4** (how the ticket's seat-for-seat match is evidenced when no lane can run pre-merge) is **closed by DEC-15**: clause (a) is `TC-SEATB-EVID-002`'s gated classification read, and clause (b) is a post-merge obligation recorded here and asserted by no case.

## 4. Test Types and Layers

- **Structure — tree invariants over the committed documents (`bun:test` under `tests/structure/`).** New: `harness-seat-binding-config.test.ts` (the committed block, the derived names, the unchanged remainder of the document, read through the same committed-document load path the repository's other reference tests use) and `harness-seat-binding-roster.test.ts` (the roster read from `.jaiship/config.yaml` through the delivered profile parser, ordered by the ascending byte order of the agent identity and compared in both directions with `.opencode/agent/*.md`). Extended: `harness-environment-marker.test.ts` (the delivered marker precedent for `valueFrom: "record"`), `event-state-additivity.test.ts` (the pinned record-kind/schema/key-prefix baseline), `content-inventory.test.ts` + `tests/structure/inventory.json` (the source inventory gains exactly the new modules and their executable allowances). `tests/structure/dispatch-contract.test.ts` is an **Updated pin**, not a control: its `:96-120` lane-record field set and optional predicate are asserted as an exact set, so the additive `seats[]` member (DM-4) necessarily moves them and the pin gains exactly `seats` (the GH-404 and GH-413 additive-member precedent). `tests/structure/harness-contract.test.ts`, `provider-profile-contract.test.ts` and `state-contract.test.ts` stay **unedited controls**: neither their fixtures nor their assertions move, so their verdicts are what catches a regression. Precedent: `tests/structure/verify-gates-suite-map-reference.test.ts` for a committed-document reference test with drift mutants.
- **Behaviour — pure policy and composition over injected facts (`bun:test` under `tests/behaviour/`).** New: `seat-binding-set.test.ts` (the binding set under the narrowed DEC-14 resolution, determinism, the override arm, the delivered `targetSeatName`/selection control, DM-5's agent-keyed build), `seat-binding-spawn-env.test.ts` (record-only absence, the parent-never-read proof, the marker conflict, the derived declared set, the probe environment), `seat-binding-hostile-env.test.ts` (the hostile fixture), `seat-binding-admission.test.ts` (the refusal contract from a parsed configuration, its discriminated outcomes, its single-seat arm, its checkout-agent arm and its zero effects), `seat-binding-pivot.test.ts` (the four verdicts, the identity, entry order, append-on-change, the per-moment write discipline, the unreadable store, the two paths' parity, all over the adapter's declared identity-only projection), `seat-binding-status-basis.test.ts` (the disclosed basis and the absent-member case). Fixtures: `tests/fixtures/dispatch/admission.ts` (extended with the binding gate's ports), `tests/fixtures/harness/spawn-env.ts` (extended with the hostile names) and a new `tests/fixtures/seat-binding/` root.
- **Conformance — records the engine actually writes (`bun:test` under `tests/conformance/`).** `tests/conformance/dispatch/dispatch-parity-lane-resume.test.ts` is an **Updated pin**, not a control: its `:32-49` `ACTIVE_KEYS` and `TERMINAL_KEYS` assert the exact field set of the lane records the engine writes at acquisition and at the terminal classification, so the additive `seats[]` (DM-4) moves them and they gain exactly `seats`, with no key removed and no assertion weakened. Its companion contract fixture `tests/fixtures/dispatch/operator/contract-baseline.ts` (`:48-65`, the `LANE_KEYS` inventory) is an **Updated pin for the same member**, while the comparison that reads it — `tests/checks/operator-contract-invariance.test.ts:29` — stays an **unedited control**, because it asserts that the inventory equals the delivered field set and both move together. `tests/conformance/harness-classification.test.ts` stays an unedited control unless the change's own classification arm needs it.
- **Contract-shaped assertions (declared, because `tests/contract/` does not exist — `GAP-T2`).** The marker's additive shape, its mutual exclusivity and its variable-only restriction live in `tests/structure/harness-environment-marker.test.ts`; the record kind, payload schema and key prefix live in `tests/structure/event-state-additivity.test.ts` and `tests/structure/state-contract.test.ts`; classification assertions (which identity a failure carries) live in `tests/conformance/harness-classification.test.ts`, an unedited control (see the conformance layer above). No case claims a `tests/contract/` owner.
- **Checks — static scans and mutation suites (`bun:test` under `tests/checks/`, plus the invariant under `scripts/checks/`).** The invariant is `scripts/checks/harness-seat-binding.ts` (new) run by `bun run scripts/checks/harness-seat-binding.ts` and mutation-tested in `tests/checks/harness-seat-binding-invariant.test.ts`; `tests/checks/ci-checks.test.ts`, `ci-wiring.test.ts`, `privacy-ci-wiring.test.ts`, `license-ci-binding.test.ts` and `milestone-gate.test.ts` are extended (the aggregate `check`-chain literal is pinned as an exact string by all five, so the single added member is a five-suite re-pin), and `tests/checks/error-table-sync.test.ts` is extended; new `seat-binding-boundary.test.ts`, `seat-binding-privacy.test.ts`, `seat-binding-vocabulary.test.ts` and `seat-binding-evidence-bounds.test.ts` cover the boundary, the privacy canaries, the unchanged error vocabulary and the record's bounds.
- **Golden output (`bun:test` under `tests/golden/`).** New: `dispatch-status-seats.test.ts` (the `dispatch status` seat block and the verification block, machine and human, with the `SEATS_MAX_ENTRIES = 32` and 64-entry bounds) and `lanes-seat-bounds.test.ts` (the `seatBounds` summary with no array member and the `lanes show` per-seat list bounded at 32). The delivered goldens `tests/fixtures/queue/golden/lanes-list.{json,txt}`, `lanes-show.{json,txt}`, `tests/fixtures/dispatch/golden/summary.txt` and `tests/golden/status-*.txt` are re-run **unchanged** as the byte-identity controls.
- **Boundaries.** No new package edge and no runtime-API location change is expected; `pnpm check:boundaries` must stay green unedited. If the change introduces a new module inside an existing package the dependency graph is unchanged, and `tests/structure/inventory.json` carries the new files (§7).
- **Manual / evidence.** Two cases: the DEC-10 substitution probe (`TC-SEATB-EVID-001`) and the AC-F5-4 **clause (a)** classification read of a pre-change lane (`TC-SEATB-EVID-002`). Both write their evidence into this change folder (`substitution-probe.md`, `reference-host-pivot.md`), and `TC-SEATB-VIEW-004` scans both files for account figures, credential material, prompt text and transcript content so a manual step's output is still machine-checked. Clause (b) is not a case: it is a post-merge obligation recorded on the ticket and asserted nowhere (`EVID-002` step 7).
- **Not used:** `mock.module` substitution of the module under test; the installed `jaiship` binary or any subprocess; a real `opencode` session; live network; a live credential read; real sleeps; the operator's real `$HOME`, real harness configuration or real harness store as a fixture; wall-clock assertions; performance or soak measurement; a diff against a moving base inside a permanent suite.

### 4.1 Hermeticity and determinism

Every case obeys seven rules, and a case that cannot is a gap, not a warning:

1. **Scratch checkout and scratch state root.** Every composed case materialises a checkout, a home and a state root under `$PWD/tmp/tmpdir` (`makeTempRoot` from the delivered state harness, or the suite's own `mkdtempSync`), copies the real documents byte-for-byte where a fixture needs them, and never writes the repository or the operator's home.
2. **Zero read of the operator's real roots.** `~/.jaiship`, `~/.jaiship-state`, the operator's real harness configuration directory and the operator's real harness store are never written **and never read**. A zero-read claim is proven by a recording accessor (`READ-TP`), whose own non-vacuity arm records a planted read.
3. **No real harness run.** The child environment is built from an injected record and an injected parent environment; the "seat resolves its model" arm is asserted at the descriptor level (each `{env:NAME}` reference has a value in the child environment and that value equals the binding's model), not by starting a session. The store is a fixture store built by `buildOpencodeStore` and its variants.
4. **Injected clock.** Time enters only through an injected `clock`; the fixed instants a case needs are declared in its fixture. No case asserts a wall-clock duration.
5. **No live network, no live credential.** The tracker transport is a scripted fake; credential outcomes are the closed enum; the planted canaries exist only inside a case's injected values and never resemble a real secret.
6. **`TMPDIR=$PWD/tmp/tmpdir` on every recorded gate command** (§6.4) and as the base for every in-test scratch root; every temporary root is removed at case end.
7. **No repository write at all.** Unlike a build-no-op case, this plan needs none: neither the invariant nor any case writes a committed file. `TC-SEATB-INV-003` asserts that the committed pins carry **exactly the declared deltas and nothing else** (§6.3) — the added member and the added names, with nothing removed and nothing reordered — not that a generator ran and not that the pins are unchanged.

Determinism: no case asserts directory-iteration order, a wall clock, or a diff against a moving base. Where the population is open-ended the assertion is an exact declared count (`25` roster agents, `29` child keys with all four delivered names present) or a relation (`one store read and one pass per qualifying moment`, `at most one record per new entry set`), never a growing floor. The roster is computed from configuration plus the injected checkout identity list at assertion time, never transcribed into a suite as a literal list of names, and every derived sequence is asserted in **ascending byte order of the agent identity** (DM-10) and byte-identical across two configurations whose keys are inserted in different orders.

### 4.2 Zero-effect proofs

| Claim | Mechanism |
|---|---|
| The unbound-seat refusal appended nothing | The profile is parsed from a **configuration document** by the delivered parser and handed through the nomination port; then a store snapshot (sorted `relative-path|size|mtimeNs|mode|sha256` lines) of the scratch state root before and after, plus explicit reads of `readDispatchAttempts`, `readDispatchDivergences`, `readDispatchHandover`, the lane records and the queue entries asserting empty, plus a **throwing** store-write seam that fails the case if written; `TC-SEATB-ADMIT-001`. |
| The refusal published no event | An armed recording publish seam at zero calls plus a throwing publisher in the second arm; `TC-SEATB-ADMIT-001`; `TC-SEATB-BOUND-001` asserts no publish path is even reached. |
| The refusal spawned nothing and resumed nothing | A throwing spawn seam and a throwing resume seam, each with a zero invocation count, plus an assertion that neither exists on the path the refusal returns from; `TC-SEATB-ADMIT-001`. |
| No lease and no worktree were claimed | The lease port and the worktree port are throwing fakes, and the case asserts zero calls; the delivered admission-preflight shape is the precedent (`tests/behaviour/dispatch-admission-preflight.test.ts`). |
| A resolution read no ambient environment | A recording parent-environment `Proxy` and a recording `process.env` guard at zero `get`/`has` traps for the binding names, with a planted-read positive control; `TC-SEATB-BIND-001`, `TC-SEATB-BOUND-001`. |
| A resolution read no store, made no network call and invoked no harness | An armed throwing store reader, transport and spawn seam at zero calls, with one planted call per seam in the control arm; `TC-SEATB-BOUND-001`. |
| The pivot wrote nothing to the harness store | The fixture store is read-only by construction (digest snapshot before/after) and a recording write seam is at zero calls; one store read per pass is counted; `TC-SEATB-PIVOT-005`, `TC-SEATB-PIVOT-006`. |
| `dispatch status` wrote nothing while disclosing `resolved-at-read` | State-root snapshot equality plus a throwing store-write seam; `TC-SEATB-VIEW-002`. |
| The record holds no account figure | Canary values planted in the store's cost/token columns are asserted absent from the payload text, and the payload's key set is the closed DM-7 set; `TC-SEATB-PIVOT-006`, `TC-SEATB-VIEW-004`. |

A snapshot is a sorted array of `relative-path|size|mtimeNs|mode|sha256` lines, so a content-preserving rewrite that changes mtime or mode still fails. `mtimeNs` is read with `statSync(path, { bigint: true }).mtimeNs`; a platform that cannot supply nanosecond precision is a declared gap in §10, never a silent downgrade to seconds.

### 4.3 Negative controls (a guard without a failing control is a gap)

| Guard | Control (must fail when the guarantee is vacuous) |
|---|---|
| The binding set is total and pure (BIND-001) | Mutate one seat's declared model in a temp configuration → **every** one of the four consumers' `pm`-row changes together; if any consumer re-derived from another source the deep-equal fails. Advance the resolution counter by resolving a second time in the oracle → the "exactly one resolution" assertion fails. Re-run with the roster hardcoded to 25 names while adding a 26th agent file in a temp checkout → the roster arm fails by name. |
| The override arm (BIND-002) | Derive the variable from the **seat** token (`..._CODER_PREMIUM_MODEL`) or honour the seat's `envName` → the exact-name assertion fails. Leave the redirected seat's own name in the record → the "appears in no entry the agent consumes" assertion fails. Duplicate one name in the environment record → the delivered duplicate-name refusal must fire; a case that passes with a duplicate fails. |
| The committed block (CONF-001, CONF-003) | Paste a literal model → the literal arm fails; `{env:OC_ADOS_AGENT_PM_MODEL}` (the pre-rename in-grammar form) or `{env:ADOS_AGENT_PM_MODEL}` (the bare form) → the legacy arm fails on **both** forms (a check that only knows the bare prefix fails the first); `coder` referencing `..._RUNNER_MODEL` → the cross-agent arm fails; drop one roster entry → the completeness arm fails; the **pre-change** document (no `model` keys) must fail the completeness arm, proving the arm is not vacuous. Change `default_agent` or an `mcp`/`tools` value in a temp copy → the "nothing else changed" deep-equal fails. |
| The hostile-environment fixture (CONF-002) | Build the same child through the delivered record-over-parent seam (`record?.[name] ?? parent[name]`) with the record's binding entries removed → the child carries the hostile value and the case fails by name. Remove the 25 pre-rename in-grammar names (`OC_ADOS_AGENT_<TOKEN>_MODEL`) from the hostile parent and leave only the bare `ADOS_*` names → the fixture's own non-vacuity check fails, because both legacy forms are required (DEC-18). Add one undeclared parent name to the record → the key-set equality fails. Omit the record's entry for one agent → the `harness.spawn.variable-missing` arm fires instead of inheriting. |
| Record-only absence (ENV-001) | Fill the absent record-only name from the parent → the case fails; the recording parent accessor records a read → the zero-read assertion fails. Keep the declared list as an authored constant while removing one entry from the binding set → the declared-count assertion fails (29 vs 28). |
| The marker conflict (ENV-002) | Declare `valueFrom: "record"` **and** `optional: true` → `config.value.invalid` must name the field; if it validates, the case fails. Declare each marker alone → both must validate, so a refusal on either alone fails the case. Put `valueFrom` on a credential entry → refused (variable-only). |
| The probe path (ENV-003) | Declare one binding entry on the probe path → the byte-identical minimal-environment assertion fails. Invoke the probe twice → the single-invocation count fails. |
| The admission refusal (ADMIT-001) | Remove the gate and admit the same profile → the lease/spawn counters become non-zero and the case fails, proving the zero-effect assertions are about the refusal. Omit the profile name, a seat, the counts or the `unbound:` list from the summary → the exact-string equality fails. Build the summary from configuration key order instead of the roster order, with two fixtures inserted in different orders → the sequence equality fails. Name a fourth seat instead of ` +<n> more`, emit an uncounted marker, or emit a remainder that is not `required - named` → the ≤3 / arithmetic arms fail; emit a value longer than `PROFILE_SUMMARY_MAX_CHARS` (the 64-character arm is driven **directly on the builder**, since the parser refuses a 65-character name at load), or one containing a newline or tab → the single-line bound fails; make the parser accept a 65-character seat name → the parser-refusal arm fails (its acceptance is not a refusal's given). |
| The narrowed-resolution discrimination (ADMIT-002) | `seats: {}` → the validator must refuse at load; an override naming an undeclared seat → likewise, so the acceptance of the two-or-more-seat partial profile is a discrimination, not a blanket pass. Make the binding resolver fall back to the first sorted seat → the omitted agent is no longer `unbound` and the discrimination arm fails. Make `targetSeatName` return `undefined`, or route the vision gate through the binding resolution → the first-sorted-seat expectation fails and the unedited `provider-policy-adoption.test.ts` control fails with it. A gate that also refuses the complete profile → the non-vacuity arm fails; a gate that refuses a profile declaring exactly one seat → the DEC-14 single-seat arm fails. |
| The checkout-widened roster (BIND-003, ADMIT-004) | Compute the roster from the configuration alone → an agent definition added to a temp checkout with no seat anywhere vanishes from the roster, the gate reads N−1 of N−1 and admits, and the case fails by name (the hole DEC-17 closes). Treat the checkout set as an intersection instead of a union → a seat declared by a profile but whose definition was removed disappears and step 4's union arm fails. Read `.opencode/agent/` inside the resolution instead of taking the injected sorted list → the file-access stub records a read and the zero-read arm fails. Refuse a non-roster agent at admission (for example the global-only `general`) → the no-refusal arm fails, because that agent is detected `unbound` by the pivot and never prevented (RSK-11). Report a non-roster group as `matched` or `diverged` → the `unbound` verdict arm fails. |
| The delivered resolution stays delivered (BIND-004) | Run the unedited `tests/behaviour/provider-policy-adoption.test.ts` (lines 872-878) and the delivered vision-gate fixtures → any change to `targetSeatName`'s unconditional first-sorted fallback, to the agent-less outcome or to the `provider profile resolve --for-spawn` seat-keyed output fails by name. Substitute the narrow binding rule for the delivered rule in a temp copy → the agent-less arm stops resolving `bootstrapper` and the case fails. |
| The unchanged vocabulary (ADMIT-003) | Add an error-table row in a temp copy → the error-table sync check fails by name. Add a `detail` member to the refusal envelope in a temp copy → the envelope-shape assertion fails. Change the `provider.profile.invalid` remediation → the delivered-text assertion fails. |
| The pivot (PIVOT-001..004) | Compare the store's **seat** rather than resolving the recorded **agent** → the verdict flips in a fixture where the store's agent differs from the binding's seat. Compare case-insensitively → the case-sensitivity arm fails. Read a group with no model identity as `matched` → the `unobserved`/`no-model-identity` arm fails. Treat an empty group list as "all matched" → the all-zero-counts arm fails. Treat a throwing store as `matched` → the classified `state.*` arm fails. Append on every pass → the record count fails at the second pass. |
| The write moments (PIVOT-005) | Append at the first acquisition (no groups) → the zero-record arm fails. Append two records for one pass, or run two passes at one moment → the per-moment count fails, including inside the one invocation that carries a restart and a resume. Read the store twice in one pass → the read count fails. Append on an unchanged entry set → the append-on-change arm fails. Assert a fixed pass count — per lane or per invocation — while the fixture injects a different `lane.restart-budget` or resume count → the `budget + resumes + 1` tuple assertion fails, so a hardcoded constant would be caught. |
| The record's bounds (PIVOT-006) | Emit 65 entries without truncation → the bound arm fails; emit 65 with `+1 more` → passes and proves the marker is live. Emit a 201-byte agent string → the string bound fails. Emit a payload over 16 KiB → the payload bound fails. Select a `cost` or `tokens_*` column, or read a `message`/`session_message` row, on the pivot's path → the projection's column-set assertion, the no-message-read assertion and the canary assertion all fail. Change one byte of the adapter's **delivered** capture (drop `cost` from its session projection, or stop reading its message rows) → the delivered-capture-untouched assertion fails. Corrupt one entry's kind → `state.store.torn` must be raised instead of a zeroed verification. |
| The two paths' parity (PIVOT-007) | Change one comparison arm on the live projection only (a second normalisation, a different verdict for `unbound`) → the parity deep-equal fails. |
| `dispatch status` (VIEW-001, VIEW-002) | Return `seats: []` for a lane with neither nomination nor binding → the "member absent, not empty" assertion fails. Label a `resolved-at-read` set as `recorded` → the basis assertion fails. Write the resolved set back into the record → the state snapshot fails. Emit 33 seats without a counted truncation, or `kept = 31` with `omitted = roster - 32` → the `SEATS_MAX_ENTRIES` arithmetic fails; emit 65 verification entries → the EVT-1 bound fails. |
| `lanes` (VIEW-003) | Emit `seatBounds` unconditionally for a member-less lane → the committed golden byte comparison fails. Add an array member (or a `truncation` member) to `seatBounds` → the no-array-member assertion fails. Emit 33 per-seat rows on `lanes show` without a counted truncation → the 32-entry bound fails. Emit one line per seat in `lanes list` → the bounded-table cap and `+more` assertion fail. Move `lanes show`'s per-seat list into `lanes list` → both arms fail. |
| Privacy (VIEW-004) | Pass a cost row through the projection → the canary appears and the case fails. A scanner that never fires on the planted payload fails the non-vacuity arm. |
| The invariant (INV-001, INV-002) | Each of the four drifts must fail **by name** (agent + mismatch class), including the legacy class in **both** forms (m2 is now the in-grammar `{env:OC_ADOS_AGENT_CODER_MODEL}`, with the bare form as a second mutant), and the unmodified delivered tree must pass. A check that passes on a drift is a gap. A second discovered configuration with a roster agent's model must fail; the copilot template must **not** be reported (it is outside the declared set). An agent definition the checkout adds and no profile binds must be reported missing until bound. An empty discovered-configuration set must **fail**, never pass silently. |
| The gate and CI binding (INV-003) | Remove the step from a temp workflow → the topology/parity assertion fails. Add `continue-on-error` or `|| true` → the bindingness scan fails by name. Reorder an existing command in `package.json`'s `check` chain → the sequence assertion fails. Drop a command → the additions-only set difference fails. |
| The additive record kind (INV-004) | Add a fourth constant or change an existing one in a temp copy → the additions-only set difference (added = exactly the three declared, removed = ∅, changed = ∅) fails. Bump `STATE_SCHEMA_VERSION` or add a migration module → fails. |

## 5. Test Scenarios

Case identifiers are grouped per capability: `TC-SEATB-BIND` (F-1), `TC-SEATB-CONF` (F-2), `TC-SEATB-ENV` (F-3), `TC-SEATB-ADMIT` (F-4), `TC-SEATB-PIVOT` (F-5), `TC-SEATB-VIEW` (F-6), `TC-SEATB-INV` (F-7), plus `TC-SEATB-BOUND` (the change's runtime boundary) and `TC-SEATB-EVID` (the two evidence steps). Within each block a new sequence appends at the end, and an identifier is never reused for a different scenario. Every identifier appears exactly once in §5.1, once in §5.2 and once in §7 — 33 in each.

Traceability note: §5.1 carries the reverse direction (`TC → AC`), §3.1 carries the forward direction (`AC → TC`), §3.1.1 carries the ticket's five behaviours, and §3.2/§3.3 carry the data-model and NFR directions. A case present in only one direction is an integrity failure of this document, not of the implementation.

### 5.1 Scenario Index

| TC ID | Title | Type | Level | Priority | AC Coverage |
|---|---|---|---|---|---|
| TC-SEATB-BIND-001 | One pure, total binding set resolved once and read by all four consumers | Happy Path | behaviour | Critical | AC-F1-1, DM-3, DM-4, DM-5, NFR-1, NFR-8 |
| TC-SEATB-BIND-002 | An `agentOverrides` redirect publishes the override seat's model under the agent's own variable, and `envName` never names a binding entry | Edge Case | behaviour | Critical | AC-F1-2, DM-2, DM-3, DM-5 |
| TC-SEATB-BIND-003 | The roster is the union of the configuration's seats, every override key and the checkout's agent definitions (injected), ordered by ascending byte order of the agent identity | Happy Path | structure | Critical | AC-F1-1, AC-F4-1, DM-10, NFR-8, RSK-11, DEC-17 |
| TC-SEATB-BIND-004 | The delivered `targetSeatName` and the delivered selection paths are unchanged; the narrowing applies to the binding only | Regression | behaviour | Critical | AC-F1-1, AC-F4-1, NFR-6 |
| TC-SEATB-CONF-001 | Every roster agent's `model` is exactly its own variable reference, and nothing else in the document changed | Contract | structure | Critical | AC-F2-1, DM-1, DM-2 |
| TC-SEATB-CONF-002 | The hostile-environment fixture: 25/25 seats on the nominated model, exact child key-set equality, zero hostile names | Negative | behaviour | Critical | AC-F2-2, NFR-3, NFR-8 |
| TC-SEATB-CONF-003 | The derived name grammar over all 25 identities, from the branding prefix and the agent token | Contract | structure | Critical | AC-F2-1, DM-2 |
| TC-SEATB-ENV-001 | A record-only entry absent from the record fails closed, never reads the parent, and the declared set derives from the binding set | Negative | behaviour | Critical | AC-F3-1, DM-6, NFR-3 |
| TC-SEATB-ENV-002 | Record-only plus optional is `config.value.invalid` naming the field, with no spawn attempted | Negative | behaviour | Critical | AC-F3-2, DM-6 |
| TC-SEATB-ENV-003 | The probe and every pre-session read keep the delivered minimal environment byte-identically, with one invocation | Regression | behaviour | Critical | AC-F3-3, NFR-3, NFR-6 |
| TC-SEATB-ENV-004 | The marker is additive-optional and variable-only, and the declared binding entries are derived rather than authored | Contract | contract | High | AC-F3-1, AC-F3-2, DM-6, NFR-6 |
| TC-SEATB-ADMIT-001 | The refusal from a validated configuration: identity, exit, pinned summary (≤3 named, exact remainder, 64-character values, byte order), and zero records, events, spawns or resumes | Negative | behaviour | Critical | AC-F4-1, NFR-2, NFR-5 |
| TC-SEATB-ADMIT-002 | The given is reachable: a two-or-more-seat profile that omits a roster agent validates, leaves that agent without a seat on the binding resolution while the delivered rule returns the first sorted seat, and a single-seat profile binds every agent | Corner Case | behaviour | Critical | AC-F4-1, NFR-2 |
| TC-SEATB-ADMIT-003 | The vocabulary, envelope and remediation are unchanged | Regression | checks | Critical | AC-F4-2, NFR-6 |
| TC-SEATB-ADMIT-004 | The checkout's agent definitions are the roster's third source: an agent no profile binds is refused by name, and an agent in no checkout definition is detected `unbound` and never prevented | Corner Case | behaviour | Critical | AC-F4-1, AC-F5-2, DM-10, NFR-7, NFR-8, RSK-11, DEC-17 |
| TC-SEATB-PIVOT-001 | One recorded fact per differing `(attempt, session, agent)`, naming the seat, the binding model and the recorded model | Happy Path | behaviour | Critical | AC-F5-1, EVT-1, DM-7 |
| TC-SEATB-PIVOT-002 | Append-on-change only: a repeated pass appends nothing and a changed model for one identity appends one superseding record | Corner Case | behaviour | Critical | AC-F5-1, EVT-1, NFR-4 |
| TC-SEATB-PIVOT-003 | The four closed verdicts with the exact normalisation, case sensitivity and variant rule | Contract | behaviour | Critical | AC-F5-2, DM-7, NFR-8 |
| TC-SEATB-PIVOT-004 | An unreadable store appends nothing, keeps the classified `state.*` identity and is never a match | Negative | behaviour | Critical | AC-F5-2, NFR-5 |
| TC-SEATB-PIVOT-005 | The per-moment bound only — at most one bounded read and one pass per qualifying write moment, at most one record per pass — with the lane total derived from an injected restart budget, an injected resume count and the terminal classification, and an invocation holding a restart and a resume together | Edge Case | behaviour | Critical | AC-F5-3, NFR-4 |
| TC-SEATB-PIVOT-006 | The record's bounds, the declared identity-only projection (four columns, no message-row read, delivered capture untouched) and the torn-payload classification | Contract | checks | Critical | AC-F5-2, EVT-1, DM-7, NFR-5, DEC-16 |
| TC-SEATB-PIVOT-007 | The recorded pass and the live projection agree on one comparison for identical facts | Contract | behaviour | High | AC-F5-1, AC-F6-1, NFR-1 |
| TC-SEATB-VIEW-001 | `dispatch status` on a recorded lane lists each seat (`SEATS_MAX_ENTRIES = 32`, `kept`/`omitted`) and its verification (at most 64 entries), machine and human | Happy Path | golden | Critical | AC-F6-1, DM-8, NFR-5 |
| TC-SEATB-VIEW-002 | The `resolved-at-read` basis is disclosed and never written back; a lane with neither answers no seat member at all | Edge Case | behaviour | Critical | AC-F6-1, DM-4, DM-8 |
| TC-SEATB-VIEW-003 | `lanes list` carries the `seatBounds` summary (no array member) and `lanes show` the per-seat list bounded at 32, and every delivered golden is byte-identical when they are absent | Contract | golden | Critical | AC-F6-2, DM-9, NFR-5, NFR-6 |
| TC-SEATB-VIEW-004 | Zero account, credential, prompt or transcript content on the three surfaces, the record and the pull-request evidence | Negative | checks | Critical | AC-F6-3, AC-F5-4, NFR-5 |
| TC-SEATB-INV-001 | The invariant is green on the delivered tree and red by name on each of four planted drifts | Negative | checks | Critical | AC-F7-1, NFR-7 |
| TC-SEATB-INV-002 | A second discovered configuration fails, the copilot template stays outside the declared set, and the roster is computed | Negative | checks | Critical | AC-F7-1, DM-1, DM-10, NFR-7 |
| TC-SEATB-INV-003 | Aggregate gate and `ts-invariants` membership with the inventory, topology and bindingness meta-tests, additions-only | Contract | checks | Critical | AC-F7-2, NFR-7 |
| TC-SEATB-INV-004 | The record kind is additive against the pinned constant baseline, with no schema bump and no migration | Contract | contract | High | AC-F5-1, AC-F7-2, EVT-1, DM-7, NFR-6 |
| TC-SEATB-BOUND-001 | No ambient environment read, store read, network call, harness invocation or write on the resolution path | Negative | checks | Critical | AC-F1-1, AC-F3-3, NFR-1, NFR-4 |
| TC-SEATB-EVID-001 | The DEC-10 substitution probe, with its split substitution/precedence FAIL oracle and its declared fallback carrier | Happy Path | manual | Critical | AC-F2-1, AC-F2-2 |
| TC-SEATB-EVID-002 | The AC-F5-4 clause (a) pre-change-lane classification recorded on the pull request as a seat-to-model mapping and per-verdict counts, with clause (b) recorded as a post-merge obligation | Happy Path | manual | Critical | AC-F5-4, AC-F6-3, NFR-5, DEC-15 |

### 5.2 Scenario Details

Each case states the **fixture** it drives, an **exact oracle** (the comparison a suite makes), and the **negative control** that must fail. A case whose seam cannot be resolved fails by name (`SEAM-TP-1`) rather than skipping.

#### TC-SEATB-BIND-001 - One pure, total binding set resolved once and read by all four consumers

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-1, AC-F1-1, DM-3, DM-4, DM-5, DM-7, DM-10, NFR-1, NFR-8, DEC-2, DEC-3, DEC-14
**Test Type(s)**: Integration
**Level**: `behaviour`
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/seat-binding-set.test.ts` (new)
**Tags**: @backend, @seats, @provider, @determinism

**Fixture**: The real `.jaiship/config.yaml` read through the delivered profile parser (tier `delivery`, profiles `delivery` and `paid`, 25 seats each), a fixed injected clock, and a recording seam that counts resolutions. The expected 25-row map is **computed** from the configuration inside the test (the narrowed binding seat resolution of DEC-14 → `agentOverrides[agent] ?? (seats[agent] ? agent : single-seat profile's seat)`; model → `seatModels[seat] ?? seats[seat].model`; name → `OC_JAISHIP_AGENT_<TOKEN>_MODEL` with the delivered token rule), never transcribed as a literal table.

**Preconditions**:

- The profile parser accepts the committed document (the delivered control `tests/structure/provider-profile-contract.test.ts` is green).
- Both committed profiles declare all 25 roster agents, so on the committed configuration the narrowed resolution and the delivered `targetSeatName` agree seat for seat (asserted first in this case; a missing seat fails here by name).

**Steps**:

1. Resolve the binding set for profile `delivery` at the fixed clock; assert the entry count is exactly 25, the agent set equals the roster from `TC-SEATB-BIND-003`, and the entry order is **ascending byte order of the agent identity** (DM-10) — compared as a sequence against the sorted roster, never as a set.
2. For every entry assert `{agent, seat, model, variable}`: `seat` equals the **binding seat resolution** of DEC-14 (on this complete configuration it equals `targetSeatName(profile, agent)`; the two rules are separated by `TC-SEATB-BIND-004` and `TC-SEATB-ADMIT-002`); `model === seatModels[seat] ?? seats[seat].model`; `variable === envRecordNameForSeat`-equivalent derivation over the **agent** token.
3. Assert the delivered `pm` entry carries `zai-coding-plan/glm-5.3-flash` (the committed seat table's value) and each of the other 24 carries its own seat's model.
4. Resolve a second time with identical configuration and clock; compare the two sets as `canonicalHarnessJson` text — byte-identical.
5. Resolve a third time with the parent environment poisoned by every hostile name of `TC-SEATB-CONF-002`; assert byte-identical output to step 4 and that the recording parent accessor recorded zero reads for any binding name.
6. Build the four consumers from the one set: the `dispatch.lane` `seats[]` payload (DM-4), the **agent-keyed** `data-v1` environment record's `set` entries (DM-5 — one entry per roster agent, built from the binding set rather than from the delivered one-entry-per-seat iteration, with a non-roster seat keeping its delivered seat-keyed entry), the declared environment entries (DM-6), and the verification's reference. Assert each consumer's 25 rows are the same 25 rows (same agent, seat, model and variable, same order) and that the resolution counter equals exactly 1.
7. Assert 25/25 for profile `paid` as well, with the `delivery`-profile name set unchanged (the names are profile-independent).
8. Resolve a fourth time over a temp configuration whose profile keys are inserted in the reverse order; assert the serialised set is **byte-identical** to step 4's output (the order is DM-10's, not insertion order's).

**Oracle**:

- Exactly 25 entries; the agent set equals the roster; the entry sequence is the ascending byte order of the agent identity; every `seat` is what the narrowed binding seat resolution yields; every `model` equals the pacing-applied value; every `variable` is the derived agent-keyed name.
- Two resolutions with identical configuration and clock are byte-identical, a third under a hostile parent environment is byte-identical to them, and a fourth under reversed key insertion order is byte-identical as well.
- All four consumers carry identical rows — including the agent-keyed environment record — and the resolution ran exactly once (counter `=== 1`).
- 25/25 bound on both committed profiles.

**Negative control**:

- Change `pm`'s declared model in a temp configuration copy → **all four** consumers' `pm` row changes together; a consumer that re-derived from another source disagrees and the case fails.
- Resolve a second time inside the oracle → the counter assertion fails.
- Hardcode the roster as a 25-name literal while adding a 26th agent file and seat in a temp checkout → the agent-set assertion fails by name.
- Read one binding name from the ambient environment in the resolution → the recording accessor records a read and the zero-read assertion fails.
- Emit the entries in `Object.keys(seats)` order for a configuration whose keys are inserted in a different order → the byte comparison against step 4 fails (`ORDER-TP`).
- Keep the delivered one-entry-per-seat environment-record build (ignore the binding set's agent keying) → on a fixture where an agent's name differs from its seat the consumer row for that agent is missing and step 6 fails.

**Notes / Clarifications**:

- The single-resolution property is what prevents the record, the environment and the verification from disagreeing (spec F-1 rationale). The counter is the observable: a consumer that re-resolves is a defect even when the values agree today.
- On the committed configuration the narrowed binding resolution and the delivered `targetSeatName` coincide for all 25 agents (agent and seat names are equal and no override exists), which is why this case can assert both the seat values and the entry order without ambiguity; the cases where they must differ are `TC-SEATB-BIND-004` (delivered rule pinned) and `TC-SEATB-ADMIT-002` (the discriminated outcomes).

#### TC-SEATB-BIND-002 - An `agentOverrides` redirect publishes the override seat's model under the agent's own variable, and `envName` never names a binding entry

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-1, AC-F1-2, DM-2, DM-3, DM-5, DEC-3
**Test Type(s)**: Integration
**Level**: `behaviour`
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/seat-binding-set.test.ts` (new)
**Tags**: @backend, @seats, @provider

**Fixture**: A temp configuration copy in which profile `delivery` declares an extra seat `coder-premium` (a distinct model, `pacingClass: judgment`, `capability: vision-capable`) and `agentOverrides: { coder: coder-premium }`, plus a second variant where `coder-premium` carries `envName: SEAT_SPECIFIC_MODEL`. A third variant adds an `agentOverrides` key for an agent that the seat table does not name (for example `editor-2: editor`), so the roster grows through the override map alone.

**Preconditions**:

- The temp configuration passes the delivered profile validator (an override target must be a declared seat — asserted as a precondition, because a temp copy that fails validation cannot exercise the arm).

**Steps**:

1. Resolve the binding set for the redirected profile.
2. Assert the `coder` entry carries `seat === "coder-premium"` and `model` = that seat's resolved model.
3. Assert the `coder` entry's `variable` is the **agent**-derived name, and that the seat-derived name (`…_AGENT_CODER_PREMIUM_MODEL`) appears nowhere in the binding set, the `seats[]` payload or the environment record's names.
4. Assert the redirected seat's `envName` (variant two) is **not** used for the agent's entry; assert it **is** used for the seat-keyed entry when that seat is not a roster agent (DM-5's delivered-entry arm), in the fixture variant where `coder-premium` is declared and not referenced by an override.
5. Assert no name appears twice across the environment record's entries, and that the delivered duplicate-name refusal fires if a temp variant forces a collision (a seat whose `envName` equals another seat's derived name).
6. Variant three: assert `editor-2` appears in the binding set exactly once, named by its own agent token, valued by seat `editor`'s model — the roster grew through configuration alone.

**Oracle**:

- The redirected agent's entry names the agent, carries the override seat's model, and publishes it under the agent's own variable.
- The redirected seat's own variable name appears in no entry the agent consumes.
- No name appears twice in the record or the environment record.
- An `envName` override changes a seat-keyed delivered entry and never a binding entry.
- An override-only agent is a roster member with one binding entry.

**Negative control**:

- Derive the variable from the seat token → the exact-name assertion fails.
- Honour the seat's `envName` for the binding entry → the assertion fails.
- Keep a seat-keyed entry for the redirected seat alongside the agent-keyed entry → the "appears in no entry the agent consumes" arm fails.
- Omit the override-only agent from the roster → its binding entry is missing and the count fails.

**Notes / Clarifications**:

- DEC-3's reason is the static document: a committed block cannot follow a per-profile override map, so the name must be agent-keyed. This case is the proof that the name really is agent-keyed rather than seat-keyed-by-luck.

#### TC-SEATB-BIND-003 - The roster is the union of the configuration's seats, every override key and the checkout's agent definitions (injected)

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-1, F-4, AC-F1-1, AC-F4-1, DM-10, DM-3, NFR-8, RSK-11, DEC-17, A-5
**Test Type(s)**: Integration
**Level**: `structure`
**Automation Level**: Automated
**Target Layer / Location**: `tests/structure/harness-seat-binding-roster.test.ts` (new)
**Tags**: @backend, @seats, @content

**Fixture**: The real `.jaiship/config.yaml` through the delivered profile parser, the file set `.opencode/agent/*.md` read at assertion time (never transcribed), and a recording file-access stub. The checkout identities are handed to the resolution as **one injected, sorted list** — the composition edge reads the directory once; the resolution itself takes the list as an input.

**Preconditions**:

- Both the committed configuration and the agent directory are present and readable offline.
- The resolution's signature accepts the checkout identities as a declared input, so the case can inject a different list without touching the filesystem (`DM-10`).

**Steps**:

1. Compute the roster as the union of **three** sources — every profile's declared seat names, every profile's `agentOverrides` keys, and the injected checkout identity list — and order it by **ascending byte order of the agent identity** (DM-10).
2. Compute the agent file set as the basename-without-extension set of `.opencode/agent/*.md`, and assert the injected list equals it in both directions, so the input the case hands over is the real directory's content.
3. Assert every checkout identity is present in the roster (`agents \ roster === ∅`, reported by name on failure), and that `roster \ agents` is empty on the committed tree — an identity from configuration alone is allowed and must be reported by name when the fixture adds one.
4. Assert the roster count is 25 today **by equality with the file set**, not by a literal 25, and assert the derived order equals the expected byte order (a hand-written 25-name list in a different case or accent convention fails).
5. Add one agent definition in a temp checkout and **no** seat anywhere; hand the widened injected list to the resolution and assert the identity lands in its byte-order position, is present in the roster, and has **no binding entry** (unbound) — the roster grew through the checkout source alone, and the omission it catches is exactly the one a configuration-only roster cannot see (`TC-SEATB-ADMIT-004` asserts the refusal).
6. Add one agent definition **and** its seat in a temp checkout and assert the roster grows once (not twice), at its byte-order position, and the binding set carries it — the sources are a union, not a concatenation.
7. Two-profile variation: remove one seat from **one** profile (leaving the agent file and the other profile's declaration) and assert the roster is unchanged and still contains the agent; then remove the agent's seat from **every** profile and assert the roster still contains it — from the checkout source — while the nominated profile's binding has no entry for it, which is the partial state `TC-SEATB-ADMIT-001` refuses.
8. Inject the same checkout identity list in two different insertion orders and assert the derived roster sequence (and therefore the binding set's entry order) is byte-identical — the injected input is sorted deterministically at the composition edge.
9. Assert the resolution read no files: the recording file-access stub records zero reads during every resolution, while the planted control arm (a deliberate `readFile` probe) records one.

**Oracle**:

- The roster is the union of the three sources, ordered by the ascending byte order of the agent identity, identical for two injection orders.
- Every checkout identity is in the roster; a configuration-only identity is reported by name rather than silently dropped (or silently added).
- An agent definition with **no** seat anywhere is in the roster and therefore has no binding entry — unbound, refused at admission rather than defaulted (DEC-17).
- Removing one profile's seat does not remove the identity from the roster, and the nominated profile's partial binding is the state F-4 refuses.
- The resolution performed zero filesystem reads; the injected input is its only checkout source.

**Negative control**:

- Compute the roster from the configuration alone (seats plus override keys) → step 5's identity vanishes, the gate would read N−1 of N−1, and the case fails by name: this is the hole DEC-17 closes.
- Delete an agent's seat from **every** profile while the agent file remains → with the widened roster the identity is still named and unbound (the case fails if it is dropped); with a configuration-only roster the reverse-direction difference is silently empty and the same arm fails.
- Treat the checkout set as an intersection instead of a union → a seat declared by a profile whose definition was removed disappears and step 7 fails.
- Replace the computation with a literal 25-name list → steps 5, 6 and 7 fail.
- Compute the roster from a single profile's `seats` map instead of the union → step 7 fails.
- Read `.opencode/agent/` inside the resolution instead of taking the injected list → step 9's zero-read assertion fails.
- Order the roster by `Object.keys(seats)` (insertion) or by locale collation (`localeCompare`) instead of byte order → step 8's byte comparison fails on the reversed-injection fixture, and step 4 fails on identities whose locale order differs from their byte order.

#### TC-SEATB-BIND-004 - The delivered `targetSeatName` and the delivered selection paths are unchanged; the narrowing applies to the binding only

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-1, AC-F1-1, AC-F4-1, DM-3, DM-5, NFR-6, DEC-14, TDR-0040 (C-1, C-5), TDR-0054
**Test Type(s)**: Integration
**Level**: `behaviour`
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/seat-binding-set.test.ts` (new); the unedited control is `tests/behaviour/provider-policy-adoption.test.ts` (its agent-less `DENIED TRAP` arm, lines 872-878, is neither edited nor re-labelled)
**Tags**: @backend, @seats, @regression, @delivered

**Fixture**: Three configurations through the delivered profile parser: (a) the committed `.jaiship/config.yaml` (both profiles complete); (b) a temp copy of profile `delivery` that declares two or more seats and **omits one roster agent** (`editor`) with no `agentOverrides` entry for it — the same shape `TC-SEATB-ADMIT-001`/`-002` drive; (c) a temp copy declaring exactly one seat. Plus the delivered pins: the `provider profile resolve --for-spawn` output for the committed profile, and the per-spawn `pm` binding the production composition emits.

**Preconditions**:

- The delivered control suite `tests/behaviour/provider-policy-adoption.test.ts` is green before and after the change, run **as delivered** — this case adds no assertion to it and changes no expectation in it (`DEC14-TP`).
- Temp configurations (b) and (c) pass the delivered validator; their acceptance is asserted here (a refused document could not prove anything about the delivered rule).

**Steps**:

1. **The unedited control**: run the delivered `provider-policy-adoption.test.ts` and assert its `DENIED TRAP` arm still holds — an agent-less `selectProfile({ requireVision: true, … })` resolves the **alphabetically first seat** (`bootstrapper`, a text-only seat) and returns `provider.profile.capability-denied`. The case asserts the suite's own outcome, not a reimplementation.
2. On configuration (b), call the delivered `targetSeatName(profile, "editor")` and assert it returns the **first sorted seat name** (not `undefined`), with that seat's model — the delivered lending behaviour, stated explicitly.
3. On configuration (b), drive the delivered vision-gate path with a **caller-named** agent lacking its own seat (`editor`) and assert the **delivered** outcome: the gate evaluates `targetSeatName`'s first sorted seat and returns the delivered verdict for that seat's capability (`provider.profile.capability-denied` when that seat is not vision-capable, the delivered code either way). The assertion is the delivered code, never DEC-14's `unbound` state; any vision-gate case with a caller-named agent lacking its own seat asserts **delivered** behaviour.
4. **The binding resolution is the narrow one, beside it**: on the same configuration (b), assert the binding resolver yields **`unbound`** for `editor` (no override, no own-name seat, more than one declared seat). Steps 2-4 are the two distinguishable outcomes the same configuration produces by design.
5. **Delivered command output unchanged**: assert `provider profile resolve --for-spawn` for the committed profile is byte-identical (via `canonicalHarnessJson`) to the delivered pin — one seat-keyed entry per seat in ascending seat-name order, each `envName` override honoured — and that on configuration (b) it produces **no** agent-keyed entry for the omitted agent (DM-5's delivered half; the agent-keyed build belongs to the lane path, not to this command).
6. **Delivered per-spawn binding unchanged**: assert the production composition still emits the single `--agent pm` / `--model <resolved pm model>` pair derived from the same seat resolution, byte-identical to the delivered pin (TDR-0054's `pm` identity, DEC-2's belt).
7. On configuration (c) (a single-seat profile) assert **both** rules return that one seat for every roster agent, so the single-seat fallback of DEC-14 and the delivered rule agree there and the narrowing changes nothing for such a profile.

**Oracle**:

- The delivered `targetSeatName`, the agent-less and caller-named selection outcomes, the `provider profile resolve --for-spawn` output and the per-spawn `pm` pair are **unchanged**, proven against the delivered pins and the unedited control suite.
- The same validated configuration yields `unbound` on the binding resolution and the first sorted seat on the delivered rule — the two outcomes are distinguishable by observation.
- A single-seat profile behaves identically under both rules (every roster agent binds to the only seat, no refusal).

**Negative control**:

- Replace `targetSeatName`'s unconditional fallback with the narrow binding rule in a temp copy → step 1's control arm stops resolving `bootstrapper`, step 2 returns `undefined` and step 3's delivered verdict moves; the case fails by name.
- Make the binding resolver fall back to the first sorted seat → step 4's `unbound` fails (the agent is silently lent another seat's model — the defect this change removes).
- Emit an agent-keyed entry from `provider profile resolve --for-spawn` for an agent the profile does not bind → step 5 fails.
- Change the per-spawn pair (drop `--agent`, or send a second seat) → step 6 fails (TDR-0040 C-1's one-seat-per-spawn cardinality).
- Treat a single-seat profile as unbound ("no exactly-named seat, no override") → step 7 fails.

**Notes / Clarifications**:

- DEC-14's rationale is that the narrowing is what makes the refusal real: an agent the profile does not name must be refused, not silently lent the alphabetically first seat's model. Keeping `targetSeatName` as delivered confines the change to the binding, so the delivered selection behaviour and its pinned agent-less arm are untouched and the regression surface is admission only (RSK-10).
- This case exists because the narrowing and the delivered rule must not be allowed to converge silently: if a later implementation enforces DEC-14 inside `targetSeatName`, the delivered control fails here rather than in production.

#### TC-SEATB-CONF-001 - Every roster agent's `model` is exactly its own variable reference, and nothing else in the document changed

**Scenario Type**: Contract
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-2, AC-F2-1, DM-1, DM-2, DEC-1, DEC-3, DEC-9
**Test Type(s)**: Integration
**Level**: `structure`
**Automation Level**: Automated
**Target Layer / Location**: `tests/structure/harness-seat-binding-config.test.ts` (new)
**Tags**: @backend, @config, @contract

**Fixture**: The committed `.opencode/opencode.jsonc`, parsed with the repository's committed configuration-document load path (the same JSONC handling the harness-configuration suite uses), and a committed pre-change copy `tests/fixtures/seat-binding/opencode-prechange.jsonc` taken from the delivered document before the block was added.

**Preconditions**:

- The roster is available from `TC-SEATB-BIND-003`'s computation (read from `.jaiship/config.yaml`, not hardcoded).
- The pre-change fixture is byte-identical to the delivered document except that it carries no `model` key under any agent.

**Steps**:

1. Parse the delivered document; take the `agent` map.
2. Assert the agent key set equals the roster exactly (no missing roster agent, no extra key that is not a roster agent).
3. For every roster agent, assert `agent[<a>].model === "{env:" + derivedName(a) + "}"` — exact string equality, and `derivedName` is the **production** derivation function, not a copy of it.
4. Assert the whole document carries **zero** model literals: no `model` value anywhere matches `provider/model[#variant]`, and no `model` value matches `/^[a-z0-9-]+\//i`.
5. Assert zero legacy seat-family references **in either form** (DEC-18): no `model` value contains the bare `{env:ADOS_` prefix, and none matches the pre-rename in-grammar family `/^\{env:OC_ADOS_AGENT_[A-Z0-9_]+_MODEL\}$/` (nor `{env:OC_ADOS_MODEL_PROFILE}`). A check that only looks for the bare prefix fails on the first form, which is the delivered older per-seat family.
6. Assert zero cross-agent references: every `{env:…}` in a `model` position equals the enclosing agent's own derived name.
7. Assert nothing else changed: deep-equal the delivered document's parsed tree, with the added `model` keys removed, against the pre-change fixture's parsed tree — `default_agent`, the `mcp` block including its `{env:GITHUB_API_TOKEN}` credential **reference**, the `tools` block and every `agent.<name>.tools` sub-block must be identical.
8. Invoke the invariant of `TC-SEATB-INV-001` over the delivered tree and assert exit `0` with zero findings, so this case fails together with the gate rather than beside it.

**Oracle**:

- The agent key set equals the roster, and every `model` value is exactly `{env:<that agent's own derived name>}`.
- Zero model literals, zero `ADOS_`-prefixed references, zero cross-agent references.
- The document with the added `model` keys removed deep-equals the pre-change fixture.
- The invariant is green on the delivered tree.

**Negative control**:

- Paste `zai-coding-plan/glm-5.3-flash` into `pm.model` → step 4 fails by name.
- Set `coder.model` to `{env:ADOS_AGENT_CODER_MODEL}` → step 5 fails.
- Point `coder.model` at `{env:OC_JAISHIP_AGENT_RUNNER_MODEL}` → step 6 fails.
- Delete one agent's `model` → step 2/3 fails naming that agent.
- Feed the **pre-change** fixture as the subject → step 3 fails for all 25 agents, proving the completeness arm is not vacuous.
- Change `default_agent`, or add a `tools` key in a temp copy → step 7 fails on the deep-equal.

**Notes / Clarifications**:

- If the DEC-10 probe selects the agent-definition `model` field instead (OQ-1 answered negatively), the *file* this case reads changes and the oracle does not: the same derivation, the same three zero-claims, and the same "nothing else changed" comparison against the agent definitions. `TC-SEATB-EVID-001` records which carrier shipped.
- The committed document this case reads is permitted by **TDR-0081** (status `Proposed`, owner acceptance at the pull-request review), which supersedes, by scoped supersession, exactly **two** clauses of TDR-0040 **C-2** — "no harness configuration document is authored or read for model selection" and "the declared environment allowlist is neither widened nor mutated" — and edits nothing else. **C-1** (one seat per spawn), **C-3** (state what ran, never fabricate or overwrite), **C-5** (delivered surfaces stay valid — asserted here as "nothing else changed") and **C-6** (pre-session refusals in the closed identity set) remain in force and are not touched by this case. A **substitution** FAIL of the DEC-10 probe moves the *file* this case reads to the agent definition's `model` field without changing this oracle; a **precedence** FAIL moves nothing, because delivery stops and reports (`TC-SEATB-EVID-001`).

#### TC-SEATB-CONF-002 - The hostile-environment fixture: 25/25 seats on the nominated model, exact child key-set equality, zero hostile names

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-2, F-3, AC-F2-2, DM-1, DM-6, NFR-3, NFR-8, RSK-1, RSK-3, A-1, DEC-18
**Test Type(s)**: Integration
**Level**: `behaviour`
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/seat-binding-hostile-env.test.ts` (new); fixture `tests/fixtures/seat-binding/hostile-env.ts` (new)
**Tags**: @backend, @seats, @security, @determinism

**Fixture** (spec Appendix C, made concrete). The launching environment is a superset of the delivered four (`PATH`, `HOME`, `TMPDIR`, `DELIVERY_WORK_PATH`, all four present so the expected child key set is deterministic) plus:

- **Product family** — every one of the 25 binding names (`OC_JAISHIP_AGENT_<TOKEN>_MODEL`), each set to `hostile/not-the-profile-model-<n>`, a value that is a well-formed `provider/model` and is not any seat's model.
- **Legacy family, both forms (DEC-18)** — (i) the **pre-rename in-grammar** names: `OC_ADOS_AGENT_<TOKEN>_MODEL` for **all 25** roster tokens plus `OC_ADOS_MODEL_PROFILE`; and (ii) the **bare** `ADOS_` family: `ADOS_AGENT_CODER_MODEL`, `ADOS_AGENT_RUNNER_MODEL` and `ADOS_MODEL` — each set to a distinct hostile model, declared as constants of the fixture beside a comment naming the `OC_ADOS_AGENT_…_MODEL` pattern and `OC_ADOS_MODEL_PROFILE` in `packages/adapters/src/legacy/provider-migrate-table.ts:60-61` and the `ADOS_ → JAISHIP_` mapping in `packages/adapters/src/legacy/index.ts:73,90-97,108`.
- **Generic harness names** — the delivered fixture's own generics `HARNESS_MODEL` and `HARNESS_SMALL_MODEL`, the older-family generics `OC_ADOS_MAIN_MODEL` and `OC_ADOS_SMALL_MODEL`, and one provider-specific name declared as a fixture constant (`PROVIDER_SPECIFIC_MODEL_VARIABLE`), each with a distinct hostile value.

The **record** is the `data-v1` record built from the binding set of profile `delivery` (25 `set` entries). The **declared descriptor** is the delivered four plus one record-only entry per binding entry. The hostile set is therefore the 25 product names, the 25 in-grammar pre-rename names, the bare `ADOS_*` names, the generics and one provider-specific name — and step 4's absence assertions cover every one of them.

**Preconditions**:

- The builder is the production deny-by-default builder; the parent environment is the hostile record above, wrapped in a recording `Proxy`.

**Steps**:

1. Build the child environment on the session-bearing path from the descriptor, the record and the hostile parent.
2. Assert the child's key set **equals** `{PATH, HOME, TMPDIR, DELIVERY_WORK_PATH}` ∪ `{the 25 binding names}` as sorted sets, in both directions (`child \ declared === ∅` and `declared \ child === ∅`), and that the child key count is exactly 29.
3. For each of the 25 binding names assert `child[name] === bindingEntry.model` **and** `child[name] !== hostileParent[name]` — both comparisons, so an implementation that inherited the hostile value fails even if it happened to produce a well-formed value.
4. For each hostile name that is **not** a declared binding name (both legacy seat-family forms — the 25 pre-rename in-grammar names and the bare `ADOS_*` names — the generics and the provider-specific name) assert `Object.hasOwn(child, name) === false`. For the 25 product-family names, which *are* declared, the assertion is step 3's value equality — the plan must not demand absence for a legitimately declared name.
5. **Descriptor-level resolution, 25/25**: for every agent, resolve `{env:<derived name>}` against the child environment and assert the result is the profile's model — i.e. every referenced name is present, so the harness cannot substitute the empty string that produces the silent default. Assert the resolved set equals the binding set's model column, seat for seat.
6. **Hostile names are not inputs**: rebuild with every hostile name removed from the parent — all 25 product names, all 25 pre-rename in-grammar names, the bare `ADOS_*` names, the generics and the provider-specific name (the four delivered names unchanged) — and assert the child environment is byte-identical to step 2's, and that the recording parent accessor recorded zero reads for every hostile name in both runs.
7. **Composed arm**: run the same build through the composed dispatch path (scratch checkout and state root, injected spawn seam capturing the child environment) and assert the captured environment equals the one built directly in step 2 — no second construction site varies from the first.

**Oracle**:

- 29 child keys, equal to the declared set in both directions.
- Each of the 25 seats resolves the nominated profile's model, and each differs from the hostile value.
- Zero undeclared hostile names in the child; zero reads of any hostile name.
- A byte-identical child when the hostile names are removed.

**Negative control**:

- **The defect-present control** (required by the spec's own discipline and Appendix C): build the same child through the delivered record-over-parent resolution (`record?.[name] ?? parent[name]`) with the record's binding entries removed → the child carries the hostile model and this case's step 3 fails by name. If that control passes, the fixture cannot detect the defect and the case is a gap.
- Add one undeclared parent name to the record → step 2 fails on the set difference.
- Drop the 25 pre-rename in-grammar names from the hostile parent, leaving only the bare `ADOS_*` family → step 6's non-vacuity arm fails, because the fixture must plant both legacy forms (DEC-18, `LEGACY-TP`).
- Omit one binding entry from **both** the record and the descriptor → the declared set shrinks and the 29-key assertion fails; omit it from the record only → step 5's resolution fails (and, on the production path, `TC-SEATB-ENV-001`'s refusal fires instead of inheriting).
- Read one binding name from the parent during the build → the accessor records a read and step 6 fails.

**Notes / Clarifications**:

- The reason a value check alone is insufficient: the harness substitutes an empty string for an unset variable and falls back to a default model, so "the child has the key" is not the guarantee — "the child's value came from the record and the name resolves" is. Steps 3 and 5 are the two halves.
- The seat-resolution arm is a descriptor-level resolution, not a harness session: running the harness is out of scope for the suites (`SEAM-TP-1`), and A-1's substitution contract is settled once, manually, by `TC-SEATB-EVID-001`.

#### TC-SEATB-CONF-003 - The derived name grammar over all 25 identities, from the branding prefix and the agent token

**Scenario Type**: Contract
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-2, AC-F2-1, DM-2, DEC-3, A-6
**Test Type(s)**: Integration
**Level**: `structure`
**Automation Level**: Automated
**Target Layer / Location**: `tests/structure/harness-seat-binding-config.test.ts` (new)
**Tags**: @backend, @config, @branding

**Fixture**: `resolveBrandIdentity` for this repository's working name (the delivered branding resolution that yields `JAISHIP_` as the environment prefix) and the roster from `TC-SEATB-BIND-003`.

**Preconditions**:

- The branding prefix is resolvable at the composition edge (`A-6`); a hardcoded `JAISHIP` in the derivation fails this case.

**Steps**:

1. Compute the prefix through the delivered branding function and assert it is `JAISHIP_` for this checkout, and that the derived names use the prefix with trailing underscores collapsed (`OC_JAISHIP_AGENT_…`), never `OC_JAISHIP__AGENT_…`.
2. For each of the 25 agents assert the exact derived name, including every hyphenated identity: `BOOTSTRAPPER`, `CEO`, `CEO_ASSISTANT`, `CODER`, `COMMITTER`, `DECISION_ADVISOR`, `DECISION_CRITIC`, `DESIGNER`, `DOC_SYNCER`, `EDITOR`, `EXTERNAL_RESEARCHER`, `FIXER`, `IMAGE_GENERATOR`, `IMAGE_REVIEWER`, `MEETING_ORGANIZER`, `PLAN_WRITER`, `PM`, `PR_MANAGER`, `READINESS_REVIEWER`, `REVIEW_FEEDBACK_APPLIER`, `REVIEWER`, `RUNNER`, `SPEC_WRITER`, `TEST_PLAN_WRITER`, `TOOLSMITH`.
3. Assert every derived name matches the delivered allowlist/grammar the `data-v1` record already enforces (no name is rejected by `validateEnvRecord`).
4. Assert the 25 names are pairwise distinct.
5. Assert the same names are produced for profile `paid` and for a profile with an override (the names are agent-keyed, so they do not move).

**Oracle**:

- The prefix comes from the branding resolution, not a literal.
- The 25 exact names, with every non-`[A-Z0-9]` run collapsed to one `_` and edges stripped.
- Every name passes the delivered record grammar; the set is a 25-element set.

**Negative control**:

- Derive `spec-writer` as `SPEC-WRITER`, `SPECWRITER` or `SPEC__WRITER` → the exact-name assertion fails.
- Hardcode `JAISHIP` and resolve the brand with a different working name → the prefix assertion fails.
- Emit a name that the delivered record validator rejects (for example a leading `_`) → step 3 fails.

#### TC-SEATB-ENV-001 - A record-only entry absent from the record fails closed, never reads the parent, and the declared set derives from the binding set

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-3, AC-F3-1, AC-F3-2, DM-6, NFR-3, DEC-4, RSK-3
**Test Type(s)**: Integration
**Level**: `behaviour`
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/seat-binding-spawn-env.test.ts` (new)
**Tags**: @backend, @seats, @security

**Fixture**: The delivered four declared names plus 25 record-only entries derived from the binding set; a record carrying all 25 binding values; a parent environment carrying **every** binding name with a hostile value (so an inheritance implementation is visible); a recording `Proxy` over the parent that counts `get`/`has`/`ownKeys` per name.

**Preconditions**:

- The production deny-by-default builder and the production descriptor construction are used; no test-local builder copy.
- The declared allowlist widening this case exercises is the one **TDR-0081** authorises: record-only, derived from the binding set, never authored as a second list. TDR-0040 **C-2**'s "the declared environment allowlist is neither widened nor mutated" clause is **one of the two** clauses superseded in scope — the other is "no harness configuration document is authored or read for model selection" (`TC-SEATB-CONF-001`) — and nothing else of C-2 is touched; **C-1**, **C-3**, **C-5** and **C-6** remain in force, and this case asserts C-5's delivered four entries unchanged (step 7).

**Steps**:

1. Build with the complete record and assert `29` child keys and every binding value from the record.
2. Remove one binding name from the record only (leaving it in the parent with a hostile value) and build again.
3. Assert `ok === false`, `code === "harness.spawn.variable-missing"`, `field === <that name>`, and that the summary names the variable.
4. Assert **no environment object is returned** — the result carries no partial environment (the `ok: false` branch exposes no `environment` key).
5. Assert the recording parent accessor's read count for that name is exactly `0`, and that the builder read no binding value from the parent for any name.
6. **Derived, not authored**: rebuild the descriptor from a binding set with one entry removed and assert the declared binding entry count is `24` (not 25) while the delivered four are unchanged; then rebuild from the full set and assert `25`.
7. Assert the delivered four keep their delivered semantics: `TMPDIR` remains optional (absent when the parent omits it, present when it carries it, with 28 or 29 keys respectively), and `PATH`, `HOME` and `DELIVERY_WORK_PATH` remain required and parent-sourced.

**Oracle**:

- The absent record-only name is `harness.spawn.variable-missing` naming the variable, with no partial environment.
- The parent's value for that name is never read (count `0`).
- The declared binding entry count equals the binding set's entry count (`24` vs `25`).
- The delivered four names keep their delivered parent-sourced semantics, and `TMPDIR` remains the only optional one.

**Negative control**:

- Fill the absent record-only name from the parent → the case fails at step 3 and again at step 5.
- Keep the declared list as an authored constant of 25 while the binding set has 24 → step 6 fails.
- Make a record-only entry optional → the delivered `TMPDIR` optionality assertion (step 7) and the requiredness assertion fail.
- Have the builder read the parent for a binding name as a "fallback check" (a `has` probe) → step 5 fails, because "never consulted for precedence" means never read.

**Notes / Clarifications**:

- Step 5 is the whole of requirement 3 from the builder side: a `has` probe is itself a consultation, and the case cannot distinguish it from a read if the accessor only counts `get`. The fixture's accessor therefore counts `has` and `get` separately, and both must be zero.

#### TC-SEATB-ENV-002 - Record-only plus optional is `config.value.invalid` naming the field, with no spawn attempted

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-3, AC-F3-2, DM-6, DEC-4, NFR-6
**Test Type(s)**: Integration
**Level**: `behaviour`
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/seat-binding-spawn-env.test.ts` (new)
**Tags**: @backend, @seats, @config

**Fixture**: Three descriptors over the same 25-entry binding set: (a) one binding entry declared `{valueFrom: "record", optional: true}`; (b) one declared `{valueFrom: "record"}` alone; (c) one declared `{optional: true}` alone as the delivered shape; plus (d) a credential entry declared `{valueFrom: "record"}`.

**Preconditions**:

- The descriptor validation path the harness admission uses (the same one whose failures carry `config.value.invalid`, per the delivered harness failure union) is the subject.

**Steps**:

1. Validate descriptor (a); assert `ok === false`, `code === "config.value.invalid"`, and that `field` names the offending entry (the variable name, matching the delivered convention for a field-addressed refusal).
2. Assert the summary names both markers, so a reader learns what to remove.
3. Assert that no spawn is attempted: the composed path with a throwing spawn seam and a throwing credential seam returns the refusal before either is touched (zero calls).
4. Validate descriptors (b) and (c); both must be `ok === true`, so the refusal is attributable to the combination rather than to either marker.
5. Validate descriptor (d); assert it is refused as `config.value.invalid` (the marker is variable-only), naming the field.
6. Assert the refusal carries no `detail` member and no new code beyond the delivered `config.value.invalid`.

**Oracle**:

- (a) is `config.value.invalid` naming the field with both markers in the summary, and no spawn or credential call is made.
- (b) and (c) validate; (d) is refused.
- The refusal's member set is the delivered one.

**Negative control**:

- Accept (a) → step 1 fails.
- Refuse (b) or (c) alone → step 4 fails, proving the case is not asserting a blanket refusal.
- Accept (d) → step 5 fails.
- Reach the spawn seam before validating → step 3's zero-call assertion fails.

#### TC-SEATB-ENV-003 - The probe and every pre-session read keep the delivered minimal environment byte-identically, with one invocation

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-3, AC-F3-3, NFR-3, NFR-6, DEC-4
**Test Type(s)**: Integration
**Level**: `behaviour`
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/seat-binding-spawn-env.test.ts` (new); controls `tests/structure/harness-probe-construction-site.test.ts` and `tests/behaviour/harness-version-probe-seam.test.ts` stay unedited
**Tags**: @backend, @harness, @regression

**Fixture**: The composed harness resolution over a scratch checkout with an injected spawn runner that captures `(file, args, {cwd, env, timeout})` for every invocation, and a committed pin of the delivered minimal probe environment (`tests/fixtures/seat-binding/probe-env-prechange.json`, taken from the delivered composition before the change).

**Preconditions**:

- The single-probe construction and invocation counts are asserted by the delivered control; this case asserts the environment and the count from the composed path.

**Steps**:

1. Resolve the harness through the composed path; capture every runner invocation.
2. Assert exactly one invocation carries `["--version"]`, and that its `env` deep-equals the committed pre-change pin (the four delivered names with their parent values) — byte-identical via `canonicalHarnessJson`.
3. Assert that probe environment contains **zero** binding names (`Object.keys(env).filter(k => k.startsWith("OC_"))` is empty; more precisely, no key equals any of the 25 derived names).
4. Run the same capture for every other pre-session read the change touches (the harness resolution, the mode/version admission) and assert each carries the same minimal declaration and no binding entries.
5. Run the session-bearing spawn in the same composition and assert its environment **does** carry the 25 binding names — the confinement is proven from both sides in one composition.

**Oracle**:

- One probe invocation; its environment equals the pre-change pin byte-for-byte and carries zero binding names.
- Every pre-session read carries the same minimal declaration.
- The session-bearing spawn carries the 29 keys, so the confinement is real and not achieved by never declaring them.

**Negative control**:

- Declare one binding entry on the probe path → step 2/3 fails.
- Invoke the probe twice → step 2's count fails.
- Declare no binding entries on the session path either → step 5 fails, so "zero binding entries on the probe" cannot be satisfied by a mechanism that never declares them.

#### TC-SEATB-ENV-004 - The marker is additive-optional and variable-only, and the declared binding entries are derived rather than authored

**Scenario Type**: Contract
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-3, AC-F3-1, AC-F3-2, DM-6, NFR-6, DEC-4
**Test Type(s)**: Integration
**Level**: `contract`
**Automation Level**: Automated
**Target Layer / Location**: `tests/structure/harness-environment-marker.test.ts` (existing — update); the derivation half is `tests/behaviour/seat-binding-spawn-env.test.ts`
**Tags**: @backend, @contract, @harness

**Fixture**: The delivered `HarnessEnvironmentVariable` type and the committed contract source, plus the delivered TC-HDA-001 suite this case extends in the same shape it already uses (a type-level construction table plus a source assertion over the contract file).

**Preconditions**:

- `tests/structure/harness-environment-marker.test.ts` is green before the change (the delivered `optional` marker precedent).

**Steps**:

1. Assert `valueFrom` is a declared member of the variable entry's type, is optional, and admits exactly the single literal `"record"`.
2. Assert it is absent from `HarnessEnvironmentCredential`: a credential entry carrying `valueFrom` is not assignable (a compile-time `@ts-expect-error` arm in the suite's existing style) and is refused at runtime (`TC-SEATB-ENV-002` step 5).
3. Assert `optional` remains unchanged and optional, and that the two markers are independent members of the same type (their mutual exclusion is a validation rule, not a type-level union that would forbid either alone).
4. Assert the delivered four declared entries in `PRODUCTION_DEFAULTS.harness.environment` are unchanged (names, order, and `TMPDIR`'s `optional: true`), so the marker addition does not move the shipped declaration.
5. Assert the declared binding entries are produced by one function over the binding set: importing that function and calling it with two sets of different sizes yields two declared lists of those sizes, and searching the committed sources finds no second list of `OC_…_MODEL` names outside the derivation and the fixtures.
6. Assert no configuration key exists that can opt a binding entry out of record-only (the whole of DEC-4's "there is no opt-out"): the descriptor's declared key set for a binding entry is exactly `{kind, name, valueFrom}`.

**Oracle**:

- `valueFrom: "record"` is additive-optional on the variable entry, admits only that literal, and is absent from the credential entry — asserted at both the type and the runtime level.
- The shipped four-entry declaration is unchanged in name, order and optionality.
- The declared binding entries come from one derivation over the binding set, with no second authored list and no opt-out key.

**Negative control**:

- Widen `valueFrom` to accept an arbitrary string, or move it onto the shared entry type → the type-level arm fails.
- Add a fifth entry to the shipped declaration → step 4 fails.
- Add an authored `OC_…_MODEL` list in a temp copy → step 5's "one derivation, no second list" scan fails.
- Add an `optOut`/`optional` field to the binding entry's declared shape → step 6 fails.

#### TC-SEATB-ADMIT-001 - The refusal from a validated configuration: identity, exit, pinned summary (at most 3 named seats, an exact remainder, 64-character values, byte order), and zero records, events, spawns or resumes

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-4, AC-F4-1, DEC-5, DEC-14, DM-10, NFR-2, NFR-5, RSK-10, A-8
**Test Type(s)**: Integration
**Level**: `behaviour`
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/seat-binding-admission.test.ts` (new); fixture `tests/fixtures/dispatch/admission.ts` (extended with the gate's ports); fixture document `tests/fixtures/seat-binding/config/partial-two-seat.yaml`
**Tags**: @backend, @dispatch, @admission, @contract

**Fixture**: A **configuration document** (temp copy of `.jaiship/config.yaml` in which the **nominated** profile `delivery` declares two or more seats and omits roster agents, while the other committed profile still declares all 25 seats and no `agentOverrides` entry names an omitted agent), parsed by the **delivered profile parser**, and the parsed profile handed to `runDispatch` through the `nominate` port as `{ok: true, profile}`. The roster is therefore unchanged at 25 (it is the union across the configuration, DM-10) while the nominated profile's binding is incomplete — which is exactly the shape DEC-14 makes refusable. Every downstream port is a **throwing** fake with a call counter: lease claim, worktree provision, harness spawn, resume, event publish, store append, tracker. A store snapshot of the scratch state root is taken before and after. Three variants of the document supply the grammar arms: one unbound seat (`editor` omitted → `24/25`), one with exactly two unbound seats (`editor` and `runner` omitted → `23/25`), and one where the nominated profile declares only two roster seats (`23` unbound → `2/25`, three named and the exact remainder).

**Preconditions**:

- The document **validates**: the case asserts the delivered export `parseProfileConfiguration` (`packages/core/src/provider/validate.ts:1121`) returns `ok: true` before it runs admission, so the refusal is reached from an accepted configuration and not from a hand-built fixture at the seam (DEC-14; `TC-SEATB-ADMIT-002` states the acceptance as its own case).
- The binding set is resolved by the **narrowed binding seat resolution** of DEC-14 inside the dispatch path: `editor` has no override, no exactly-named seat and the profile declares more than one seat, so it resolves **no seat**.

**Steps**:

1. Parse the document (or the selected variant) with the delivered `parseProfileConfiguration`; assert `ok === true` and that the parsed profile declares the omitted agent nowhere. Then run the dispatch; assert `ok === false`, `error.kind === "provider"`, `error.code === "provider.profile.invalid"`, and the exit projection `1` (the delivered `provider.profile.invalid` projection, asserted through the envelope builder, not by re-deriving it).
2. **Pinned grammar**: assert `error.summary` is exactly `profile <profile> does not bind seat <first-unbound> (<bound>/<required> seats bound; unbound: <seat>[, <seat>…])`, built in the case from the roster in **ascending byte order of the agent identity** (DM-10) with `required` = the roster size (25) — the one-unbound variant reads `(24/25 seats bound; unbound: editor)`, the two-unbound variant lists both in byte order, and the 23-unbound variant names the first three and then the exact remainder (step 4).
3. **Deterministic order, insertion-independent**: build two configurations whose profile keys are inserted in different orders (identical seat sets, identical roster) and assert the two summaries are **byte-identical**; assert the list equals the roster order computed from the identities, and that reversing the insertion order cannot change it.
4. **Bounded summary, exactly 3 then an exact remainder**: on the 23-unbound variant assert the summary names **exactly 3** seats — the first three of the byte order — then a single ` +<n> more` inside the same parenthesis with `n = unbound - 3` (20 here), and that no name is shown twice and no 4th name appears. Assert each profile value and each seat value is single-lined and at most **`PROFILE_SUMMARY_MAX_CHARS = 64`** characters. The **64-character** arm is driven **directly on the summary builder** — a 64-character seat identity (and a 64-character profile name) is handed to it, and its output is compared against the delivered `boundedSummaryValue` result, the constant read from `packages/cli/src/production.ts:1660-1673` rather than transcribed; a name containing a newline or tab is driven through a temp document because that shape **is** reachable. A **65-character** name is **not** an admission arm: the delivered parser refuses names over `PROFILE_NAME_MAX_LENGTH = 64` at load, so the case asserts that refusal as a **discrimination** (`provider.profile.invalid` naming the field, no admission reached) instead of constructing a summary the parser would never accept. The 3-seat bound is the specification's own stated number (`SPECNUM-TP`, §3.5) and is asserted as such, naming the spec clause on failure.
5. **Zero effects**: assert every throwing fake has a call count of `0`; the store snapshot before and after is identical; `readDispatchAttempts`, `readDispatchDivergences`, `readDispatchHandover`, the lane records and the queue entries all read empty; the scratch state root contains no new file.
6. **No event**: assert the publish counter is `0` and the publisher was never constructed with a payload.
7. **Position**: assert the refusal precedes the credential preflight, the owner-hold gate and the lease claim by asserting those seams were not called (and that a credential seam configured to fail *would* have failed had it run), so the refusal is pre-session (TDR-0040 C-6, A-8's `provider.profile.invalid` precedent).

**Oracle**:

- `provider.profile.invalid` at exit `1`, no `detail` member (also asserted in `TC-SEATB-ADMIT-003`), reached from a **validated** configuration whose parser acceptance the case asserted first.
- The summary is exactly the pinned grammar with the seats in ascending byte order, **at most 3** named and then an exact ` +<n> more`, each value single-lined and bounded at 64 characters; it is byte-identical across two key-insertion orders.
- Zero lease, worktree, attempt, divergence, handover, lane and queue records; zero events; zero spawn and zero resume calls; zero store writes; an unchanged state root.

**Negative control**:

- Remove the gate and admit the same parsed profile → the lease/spawn counters become non-zero and the case fails, proving the zero-effect arm is about the refusal and not about a dead path.
- Drop the profile name, a seat, the counts or the `unbound:` list from the summary → the exact-string equality fails.
- Order the summary by `Object.keys(profile.seats)` → the two-insertion-order fixtures differ and step 3 fails.
- Name a fourth seat, emit `+more` uncounted, or emit a remainder other than `required - named` → step 4's arithmetic fails.
- Make the summary builder emit a 65-character (or longer) seat value, or one containing a newline, tab or control character → step 4's 64-character single-line assertion fails. Make the parser accept a 65-character seat or profile name → step 4's parser-refusal discrimination fails, because the arm must be refused at load rather than driven into admission.
- Make the binding resolver fall back to the first sorted seat → `editor` resolves a seat, the gate admits, and the case fails (the defect DEC-14 removes).
- Publish a `dispatch.attempt` event on refusal → the counter fails.
- Append an attempt record "for diagnosis" → the snapshot and the record reads fail.

**Notes / Clarifications**:

- The refusal's *given* is now a real document instead of a hand-built port fixture: the parser accepts a profile that declares two or more seats and omits a roster agent, and the narrowed binding resolution is what leaves that agent unbound (DEC-14, spec §17.4 AC-F4-1). The delivered `targetSeatName` would have lent the same agent the first sorted seat; that delivered behaviour is pinned apart by `TC-SEATB-BIND-004`.
- The summary's ordering and boundary are the specification's: ascending byte order of the agent identity (DM-10) and at most 3 named seats with the exact remainder (NFR-2, NFR-5, `DEC-5`). The three constants without a delivered counterpart (3 named seats, 32 entries, 64 verification entries) are asserted from the specification (`SPECNUM-TP`), while the 64-character value bound is the delivered constant — and the 65-character shape is a **parser** refusal, not an admission one (M-7).
- The roster this summary counts over is the checkout-widened one of DEC-17, so the same gate also refuses an agent definition present in the checkout that no profile binds; that arm is its own case (`TC-SEATB-ADMIT-004`) so this case stays about the grammar, the position and the zero effects.

#### TC-SEATB-ADMIT-002 - The given is reachable: a two-or-more-seat profile that omits a roster agent validates, leaves that agent without a seat on the binding resolution while the delivered rule returns the first sorted seat, and a single-seat profile binds every agent

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-4, AC-F4-1, DEC-5, DEC-14, DM-10, NFR-2, RSK-4, RSK-10
**Test Type(s)**: Integration
**Level**: `behaviour`
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/seat-binding-admission.test.ts` (new)
**Tags**: @backend, @dispatch, @config

**Fixture**: The delivered parser (`parseProfileConfiguration`) over temp documents, and `runDispatch` over the same injected ports as `TC-SEATB-ADMIT-001` with (i) a **partial** nominated profile declaring two or more seats and omitting one roster agent (`editor`) with no override — the other committed profile still declaring all 25, so the roster stays 25 — (ii) a **complete** profile binding all 25 agents, (iii) a profile declaring **exactly one** seat, (iv) an empty `seats` map, and (v) an `agentOverrides` entry naming an undeclared seat.

**Preconditions**:

- This case is the **separate acceptance proof** ADMIT-001 relies on: it asserts that the delivered parser accepts the partial configuration, so the refusal is reachable rather than assumed, and it asserts the two outcomes the same configuration produces under the two rules.

**Steps**:

1. **The parser refuses only what it should**: validate (iv) `seats: {}` → `provider.profile.invalid` naming `seats`; validate (v) an override to an undeclared seat → `provider.profile.invalid` naming the override; validate a seat named with 65 characters → `provider.profile.invalid` naming the name bound, since `PROFILE_NAME_MAX_LENGTH = 64` refuses it at load (`TC-SEATB-ADMIT-001` step 4 asserts the summary side of the same bound as a discrimination). These arms make the acceptance in step 2 a discrimination, not a blanket pass.
2. **The parser accepts the refusal's given**: validate (i) through `parseProfileConfiguration`; assert `ok === true`, that the nominated profile declares 24 of the 25 roster agents' seats, and that no `agentOverrides` entry names `editor`. Assert the committed fixture document (`tests/fixtures/seat-binding/config/partial-two-seat.yaml`) is byte-identical to this accepted document, so the case runs on the artefact that ships.
3. **Binding resolution → no seat**: resolve the binding set for (i); assert `editor`'s entry carries **no seat and no resolved model** (the unbound state F-4 refuses — its derived variable name may still exist, because the name is a function of the identity), and that the other 24 entries carry their own seat and model. Assert the set is therefore **partial** over the roster, exactly as F-1 describes.
4. **Delivered selection path → the first sorted seat**: on the same parsed profile, call the delivered `targetSeatName(profile, "editor")` and assert it returns the **first sorted seat name** with that seat's model — the silent lending the narrowing removes — and that this delivered outcome is unchanged from the pre-change rule (pinned with its unedited control by `TC-SEATB-BIND-004`).
5. **Reachability**: hand the parsed profile from step 2 to `runDispatch` through the same nomination port and assert the refusal of `TC-SEATB-ADMIT-001` is reached from **this document** — `provider.profile.invalid`, exit `1`, summary naming `editor`, zero effects — so the gate is reachable from an accepted configuration and not only from an injected fixture.
6. **Single-seat fallback**: resolve the binding set for (iii) and assert **every** roster agent binds to the only seat, with its model and its derived agent-keyed variable; admit it through the same seam and assert no refusal occurs (the single-seat arm of AC-F4-1/DEC-14).
7. **Non-vacuity**: admit (ii) through the same seam and assert it proceeds to the delivered preflight (the credential seam is called), so the gate is not refusing everything.

**Oracle**:

- `seats: {}` and an unknown override target are refused at load; the two-or-more-seat partial profile is **accepted** and is the document that reaches the refusal.
- The same accepted configuration leaves `editor` without a seat under the binding seat resolution while the delivered `targetSeatName` returns the first sorted seat and its model — two outcomes, both asserted, neither inferred.
- A single-seat profile binds every roster agent to its only seat and is admitted with no refusal.
- A complete profile is admitted and reaches the credential preflight.

**Negative control**:

- Make the binding resolver fall back to the first sorted seat → step 3's no-seat assertion fails (and the refusal becomes unreachable again, which is the v1.0 defect this revision removed).
- Make `targetSeatName` return `undefined` for an unnamed agent → step 4 fails, and the unedited `provider-policy-adoption.test.ts` control fails with it (`BIND-004`).
- A validator that accepts `seats: {}` or an undeclared override target → step 1 fails, so the acceptance in step 2 is meaningful.
- A gate that also refuses the complete profile → step 7 fails; a gate (or a resolver) that treats a single-seat profile as unbound → step 6 fails.
- Assert the refusal from an injected fixture without asserting the document's acceptance → the case is a gap by construction: step 2 must pass before step 5 runs.

**Notes / Clarifications**:

- Spec v1.1 changed this case's premise. At v1.0 the plan recorded that AC-F4-1's *given* was unreachable; **DEC-14** resolved it by narrowing the **binding** resolution while leaving `targetSeatName` delivered, and this case is the proof of both halves: the document is acceptable, the binding reads `unbound`, and the delivered rule still reads the first sorted seat. RSK-10's regression surface is therefore admission only. The **checkout-agent** arm of AC-F4-1 is the other way the roster catches an omission and is a separate case (`TC-SEATB-ADMIT-004`), because its given is a roster source rather than a partial profile; the two-or-more-seat partial profile proved here remains a required reachability arm (spec F-4, DEC-14).

#### TC-SEATB-ADMIT-003 - The vocabulary, envelope and remediation are unchanged

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-4, AC-F4-2, DEC-5, NFR-6, A-8
**Test Type(s)**: Integration
**Level**: `checks`
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/seat-binding-vocabulary.test.ts` (new); controls `tests/checks/error-table-sync.test.ts` and `scripts/checks/error-table-sync.ts` (unedited)
**Tags**: @backend, @contract, @errors

**Fixture**: The delivered `ERROR_TABLE`, the committed error-table baseline the sync check already pins, the `HARNESS_FAILURE_CODES` list, the delivered exit projection, and a captured refusal envelope from `TC-SEATB-ADMIT-001`'s path.

**Preconditions**:

- `tests/checks/error-table-sync.test.ts` is green before the change.

**Steps**:

1. Assert the `ERROR_TABLE` code set is exactly the pre-change set plus the change's own declared additions — which must be **none**: `added === ∅`, `removed === ∅`, `changed === ∅` for this change.
2. Assert the `provider.profile.invalid` row's `summary`, `remediationHint`, `projectionClass` and `consequence` equal the delivered values verbatim (a diff here is a vocabulary change the criterion forbids).
3. Assert the refusal envelope's member set for this refusal is exactly the delivered set (code, kind/message, remediation as delivered) and contains **no** `detail` member, at both the machine and human renderings.
4. Assert the exit projection maps this refusal to `1` through the delivered projection table, with no new projection row.
5. Assert the failure-envelope **shape** (the TS type and the JSON key set) is unchanged: the same keys, the same optionality, no new union member.
6. Run `bun run scripts/checks/error-table-sync.ts` and assert exit `0`.

**Oracle**:

- No error-table row added, removed or changed; the remediation and summary verbatim as delivered.
- No `detail` member and no envelope-shape change; exit `1` via the delivered projection.
- The delivered sync check is green.

**Negative control**:

- Add a `dispatch.seat-binding.unbound` row in a temp copy → the sync check fails by name and step 1's set difference fails.
- Add a `detail` member carrying the unbound list → step 3 fails at both renderings (the list belongs in the bounded summary).
- Reword the remediation to mention "seats are missing" → step 2 fails.
- Add a projection row mapping the refusal to a different exit → step 4 fails.

#### TC-SEATB-ADMIT-004 - The checkout's agent definitions are the roster's third source: an agent no profile binds is refused by name, and an agent in no checkout definition is detected `unbound` and never prevented

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-1, F-4, F-5, AC-F4-1, AC-F5-2, DM-3, DM-7, DM-10, NFR-7, NFR-8, RSK-10, RSK-11, DEC-17
**Test Type(s)**: Integration
**Level**: `behaviour`
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/seat-binding-admission.test.ts` (new, beside `TC-SEATB-ADMIT-001`/`-002`); fixture `tests/fixtures/seat-binding/store.ts` for the detection arm
**Tags**: @backend, @dispatch, @admission, @roster, @telemetry

**Fixture**: Three scenarios over the injected roster input (`TC-SEATB-BIND-003`), the delivered parser and the same injected admission ports and counters as `TC-SEATB-ADMIT-001`:

- **(a) an agent definition present in the checkout that no profile binds** — the real `.opencode/agent/` set plus one added definition (`architect.md`), with **no** seat of that name and **no** `agentOverrides` entry in either committed profile; the injected identity list therefore carries an identity the configuration never mentions.
- **(b) a configuration identity with no definition** — a temp checkout with `editor.md` removed while both profiles still declare `editor`'s seat.
- **(c) an agent in no checkout definition and no profile** — the host's global-only `general` (RSK-11 names `architect`, `general` and `explore` as such), represented by a recorded store group whose agent is `general`.

**Preconditions**:

- The roster comes from the three sources of DM-10 with the checkout identities **injected** as a sorted list; the resolution performs no filesystem read (`TC-SEATB-BIND-003` step 9).
- The nominated profile is complete with respect to the *configuration* — it declares a seat for every seat name and no override — so any refusal in scenario (a) is caused by the checkout source alone, not by a partial profile (`TC-SEATB-ADMIT-002` covers that shape).

**Steps**:

1. **Roster widening**: with (a)'s injected list, compute the roster and assert `architect` appears exactly once, at its ascending-byte-order position, and that the resolution recorded **zero** filesystem reads (`READ-TP`, planted-read control armed).
2. **Refusal naming the seat and the profile**: hand the parsed committed profiles plus the widened roster to `runDispatch` through the nomination port; assert `provider.profile.invalid`, exit `1`, `error.kind === "provider"`, and the pinned summary grammar naming the profile and `architect` among the unbound seats — `profile delivery does not bind seat architect (25/26 seats bound; unbound: architect)` — with the counts computed from the roster, not transcribed.
3. **The N−1 of N−1 hole is closed**: assert the omission is **total** across every profile (no seat, no override, in either committed profile), so a roster read from the configuration alone would count 25 of 25 and admit; assert the widened roster counts 25 of 26 and refuses. The two counts are asserted on the same document, so the arm discriminates the roster source and not the profile.
4. **Zero effects**: every throwing fake (lease, worktree, spawn, resume, publish, store append, tracker) is at call count `0`; the state-root snapshot is unchanged; the attempt, divergence, handover, lane and queue reads are empty — the same discipline as `TC-SEATB-ADMIT-001`, asserted for this arm.
5. **Union, not intersection** (b): assert `editor` is still in the roster (from its declared seat) and binds its own seat and model with no refusal, so removing a definition never removes a configuration identity from the roster.
6. **No refusal is claimed for a non-roster agent** (c): assert `general` is in no roster source (no seat name, no override key, no checkout definition), then run admission on the complete profile and assert **no** refusal names it and the delivery proceeds to the delivered preflight — prevention does not reach an agent the repository cannot review.
7. **Detection instead**: run the pivot over the store group `general` → `zai-coding-plan/glm-5.4`; assert the entry's `verdict === "unbound"`, that it names the agent and the recorded model with `seat === null` and `bindingModel === null`, that `counts.unbound === 1` in the record and in `seatVerification`, and that `dispatch status <ref>` shows the entry — the operator's only evidence for this class (RSK-11).
8. **Residual stated**: assert the case records, in its own failure message, that the `unbound` verdict is the detection path for an agent outside the roster and that no admission refusal is asserted for it — so a reader never reads prevention into the fixture.

**Oracle**:

- An agent definition present in the checkout that **no** profile binds is in the roster, is refused at admission, and is named among the unbound seats by the pinned summary, with zero effects.
- The same document reads 25 of 25 under a configuration-only roster and 25 of 26 under the widened one — the discrimination that proves the checkout source is what refuses.
- A configuration identity whose definition was removed stays in the roster and binds (union, not intersection).
- An agent in no checkout definition is not in the roster, is **not** refused, and is recorded `unbound` by the pivot with the agent and the recorded model, visible on `dispatch.status`.

**Negative control**:

- Compute the roster from the configuration's seats and overrides only → scenario (a) reads 25 of 25, admits, and step 3 fails by name; this is the hole DEC-17 closes.
- Drop the checkout source from the roster entirely → steps 1, 2 and 3 fail.
- Treat the checkout set as an intersection → step 5 fails, because `editor` disappears when its definition is removed.
- Refuse a non-roster agent (for example `general`) at admission → step 6 fails, because that agent is detected and never prevented (RSK-11).
- Report the non-roster group as `matched` or `diverged`, or leave it out of the record → step 7 fails.
- Read `.opencode/agent/` inside the resolution instead of taking the injected list → step 1's zero-read assertion fails.

**Notes / Clarifications**:

- The two arms are deliberately in one case because they are the two halves of one statement: **prevention over everything the repository can review** (the checkout's definitions, refused by name) and **detection over everything it cannot** (an agent that exists only in a machine-global installation, recorded `unbound`). Splitting them would let a reader infer prevention from the first half alone.
- The summary count in step 2 is `25/26`, not `25/25`: the required count is the roster size, and the checkout source is what makes it 26. `TC-SEATB-ADMIT-001` keeps the `24/25`, `23/25` and `2/25` variants that the profile source produces; this case produces the checkout-source variant.
- RSK-11 is the residual this case names rather than hides: the pivot can say an agent ran with nothing binding it, and no committed configuration can bind an agent that is not in the checkout.

#### TC-SEATB-PIVOT-001 - One recorded fact per differing `(attempt, session, agent)`, naming the seat, the binding model and the recorded model

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-5, AC-F5-1, EVT-1, DM-7, DEC-6, DEC-8, NFR-4
**Test Type(s)**: Integration
**Level**: `behaviour`
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/seat-binding-pivot.test.ts` (new); fixture `tests/fixtures/seat-binding/store.ts` (new, built on the delivered `buildOpencodeStore` shapes)
**Tags**: @backend, @state, @telemetry

**Fixture**: A lane `GH-422` with an attempt record, two sessions (`ses_a`, `ses_b`) and five `(session, agent, model)` groups: `pm` matching its binding; `coder` diverged on `ses_a` (recorded `zai-coding-plan/glm-5.4`, binding `deepseek/deepseek-flash`); `runner` diverged on `ses_b`; `spec-writer` with no model identity; `editor` recorded with an agent the binding does not carry. A binding set of 25 entries. The store is the fixture store; the state root is a scratch root.

**Preconditions**:

- The pivot's store reader is injected (the delivered observed-store contract), and the state store is the delivered one over the scratch root.

**Steps**:

1. Run one recorded pass at a later acquisition write moment.
2. Read the appended `dispatch.seat-binding` record and assert `kind`, `schema === "delivery.dispatch.seat-binding.v1"`, and `key === "dispatch.seat-binding:GH-422"`.
3. Assert the payload's `ref`, `repository`, `attemptId`, `providerProfile`, `verifiedAt` (the injected instant), `basis === "recorded"`, `entryCount`, `entries[]` and `counts`.
4. For each diverged identity assert the entry carries `sessionId`, `agent`, `seat`, `bindingModel`, `recordedModel` and `verdict === "diverged"`, with both models present and unequal, and `seat` equal to the binding's seat for the recorded **agent** (not the seat the store might otherwise suggest).
5. Assert the `counts` equals the tally of `entries[]` per verdict, and that the fold over the family for the ref yields exactly one verdict per `(attempt, session, agent)` identity.
6. **Entry order**: assert `entries[]` is ordered by the **roster order of the recorded agent** (ascending byte order of the agent identity, DM-10) and then by `sessionId` in ascending byte order — compared as an exact sequence, so `pm` precedes `runner` precedes `spec-writer` regardless of the fixture's insertion order; and assert the serialised payload is byte-identical when the same facts arrive in a differently ordered fixture.
7. Assert `verifiedAt` comes from the injected clock (freeze the clock, assert exact equality; advance it, assert the new value), so no wall clock is read.

**Oracle**:

- Exactly one record appended for the pass, with the declared kind, schema and key.
- One entry per recorded group; each diverged entry names the seat, the binding model and the recorded model, unequal.
- `counts` equals the entry tally; the fold gives one verdict per identity.
- The entries are in roster order, then session identity in ascending byte order, and that order is independent of the fixture's insertion order.
- The instant is the injected one.

**Negative control**:

- Resolve the seat from the store's own agent name only, without the binding lookup → in the fixture where the store's agent differs from the binding's seat the `seat` value is wrong and step 4 fails.
- Omit `bindingModel` or `recordedModel` on a diverged entry → step 4 fails.
- Emit one record **per group** instead of one per pass → the record count for the pass fails.
- Emit the entries in store/`Map` iteration order → step 6's sequence comparison fails on the reordered fixture.
- Read the wall clock for `verifiedAt` → step 7 fails.

#### TC-SEATB-PIVOT-002 - Append-on-change only: a repeated pass appends nothing and a changed model for one identity appends one superseding record

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-5, AC-F5-1, EVT-1, DM-7, NFR-4, DEC-6
**Test Type(s)**: Integration
**Level**: `behaviour`
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/seat-binding-pivot.test.ts` (new)
**Tags**: @backend, @state, @idempotence

**Fixture**: The `TC-SEATB-PIVOT-001` fixture, then three successive passes: (a) the same store unchanged; (b) the store with `coder`'s recorded model changed to a third value for the same `(attempt, session, agent)`; (c) the store unchanged from (b).

**Preconditions**:

- The record family's fold semantics are the delivered append-only ledger's.

**Steps**:

1. Run pass 1; assert one record.
2. Run pass 2 over the identical store; assert the record count for the ref is **unchanged** (still 1) and that no new record identity was written.
3. Run pass 3 with `coder`'s recorded model changed; assert exactly one new record is appended and that the fold's `coder` identity now carries the newer `recordedModel`.
4. Run pass 4 with the store unchanged from pass 3; assert no further append.
5. Assert the number of `diverged` identities in the fold equals the number of differences (2), i.e. no duplicate fact exists for a single difference.
6. Assert the second record's entry set is the changed set, not a full re-emission of all 25 (the "states something new" rule), and that the fold therefore supersedes rather than duplicates.
7. **Order stability**: run the first pass twice over two fixtures carrying identical facts but inserted in different orders (a different store-row order and a different configuration key order) and assert the two serialised payloads are **byte-identical** — the append-on-change comparison and the EVT-1 byte sequence both depend on the roster order, not on iteration order.

**Oracle**:

- A pass with nothing new appends nothing; a pass with one changed identity appends exactly one record; the fold yields one verdict per identity and the count of differences equals the count of diverged identities.
- Two passes over identical facts serialise to the same byte sequence regardless of the fixture's insertion order.
- Zero duplicate divergence facts per difference.

**Negative control**:

- Append on every pass regardless of change → step 2 fails (record count 2).
- Emit a second record for the *same* identity with the same model → step 4 fails.
- Write the whole 25-entry set on the second pass → step 6 fails.
- Let the fold keep both records' `coder` rows as two differences → step 5 fails (3 differences for 2 actual).
- Order entries by insertion → step 7's byte comparison fails (and the append-on-change comparison would see a spurious difference).

#### TC-SEATB-PIVOT-003 - The four closed verdicts with the exact normalisation, case sensitivity and variant rule

**Scenario Type**: Contract
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-5, AC-F5-2, DM-7, NFR-8, RSK-3, RSK-5
**Test Type(s)**: Integration
**Level**: `behaviour`
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/seat-binding-pivot.test.ts` (new)
**Tags**: @backend, @state, @contract

**Fixture**: A table-driven fixture over the delivered store shape with one group per row:

| Row | Binding for the seat | Recorded `{providerID, id, variant}` | Expected |
|---|---|---|---|
| 1 | `deepseek/deepseek-flash` | `{deepseek, deepseek-flash}` | `matched` |
| 2 | `deepseek/deepseek-flash` | `{deepseek, deepseek-flash, high}` | `matched` — the binding declares no variant, so the store's variant is not compared |
| 3 | `zai-coding-plan/glm-5.3#judgment` | `{zai-coding-plan, glm-5.3, standard}` | `diverged` — a variant is compared when the binding declares one |
| 4 | `zai-coding-plan/glm-5.3#judgment` | `{zai-coding-plan, glm-5.3, judgment}` | `matched` |
| 5 | `deepseek/deepseek-flash` | `{DeepSeek, deepseek-flash}` | `diverged` — case-sensitive |
| 6 | `deepseek/deepseek-flash` | no model identity | `unobserved`, `reason: "no-model-identity"` |
| 7 | (no binding entry for the recorded agent) | `{deepseek, deepseek-flash}` | `unbound` |

**Preconditions**:

- The normalisation is the pivot's single comparison function, asserted through its public seam.

**Steps**:

1. Run one pass over the fixture.
2. Assert each row's verdict and, for `unobserved`, the closed `reason`; assert `reason` appears only on `unobserved` entries.
3. Assert the verdict vocabulary is exactly the four values: no entry carries a fifth value, and a code-injected unknown verdict is impossible (the type is a closed union asserted at the contract level in `TC-SEATB-PIVOT-006`).
4. Assert every recorded group receives **exactly one** verdict — `entries.length === groups considered`, and 100% coverage of the lane's groups on a successful pass.
5. Assert the variant rule explicitly in both directions (rows 2 and 3), and case sensitivity in row 5, so the normalisation cannot be "close enough".
6. Assert the `counts` per verdict equal the row tallies **computed from the fixture table** (never hardcoded in the assertion) and that an `unbound` group's `bindingModel` is `null` with `seat` `null`; assert the entry sequence is the roster order of the recorded agent (DM-10) and then session identity in ascending byte order, so the verdict table and the ordering are asserted in one pass.

**Oracle**:

- Every row's verdict is as declared; `unobserved` carries only `no-model-identity`; `unbound` carries no seat and no binding model.
- Everything else is `matched` or `diverged` by the exact, case-sensitive comparison, with the variant compared only when the binding declares one.
- 100% of groups receive exactly one verdict.

**Negative control**:

- Compare case-insensitively → row 5 becomes `matched` and fails.
- Compare the variant always, or never → rows 2 and 3 cannot both pass.
- Return `unbound` for a group whose agent has a binding but whose seat is absent → row 7's construction is the only `unbound`, and a case that also marks row 1 `unbound` fails.
- Skip a group with no model identity (silently) → step 4's count fails.

#### TC-SEATB-PIVOT-004 - An unreadable store appends nothing, keeps the classified `state.*` identity and is never a match

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-5, AC-F5-2, NFR-5, RSK-5, DEC-8
**Test Type(s)**: Integration
**Level**: `behaviour`
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/seat-binding-pivot.test.ts` (new)
**Tags**: @backend, @state, @errors

**Fixture**: Four store variants: (a) a readable store (control); (b) `buildCorruptStore()` (the delivered corrupt variant); (c) a reader that throws a classified state error (a torn read, `state.store.torn`); (d) a reader that returns **zero groups** for a lane whose attempt exists.

**Preconditions**:

- The reader is injected; the state store is the delivered one over a scratch root with a snapshot taken before each run.

**Steps**:

1. Variant (c): run a pass; assert `ok === false` (or the pass reports failure) with the store's own `state.*` code preserved — never translated to a harness or provider identity — and that no `dispatch.seat-binding` record was appended (record count unchanged) and the state root is unchanged.
2. Variant (b): run a pass; assert the same classified behaviour and no record.
3. Variant (d): run a pass; assert **no record** is appended, all counts are zero, and — critically — the surface does **not** report `matched` for the lane: `dispatch status` answers no `seatVerification` (or an explicit absence), never a zero-divergence "all matched" summary.
4. Variant (a) control: run pass 1 then pass 2 over a corrupt store, asserting the corrupt pass never converted the existing `diverged` verdict into `matched`.
5. Assert the failure is not swallowed: the run's classification carries the `state.*` identity to the envelope, so an operator sees a failure rather than a clean read.

**Oracle**:

- An unreadable or corrupt store appends nothing and keeps the store's classified `state.*` identity.
- Zero groups produce no record, all-zero counts, and an absence on the read surface — never a match.
- A prior divergence is not overwritten by a failed pass.

**Negative control**:

- Translate the failure to a harness identity, or to a plain "unavailable" with no code → step 1 fails.
- Append a "zero everything" record for an unreadable store → step 1/2 fails.
- Project an unreadable store as `matched` (or as `diverged: 0` meaning "clean") → step 3 fails.
- Treat zero groups as "all matched" → step 3 fails; this is the vacuity trap the case exists for.

#### TC-SEATB-PIVOT-005 - The per-moment bound only: at most one bounded read and one pass per qualifying write moment, at most one record per pass, with the lane total derived from an injected restart budget, an injected resume count and the terminal classification

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-5, AC-F5-3, DEC-8, NFR-4, DM-10, A-3
**Test Type(s)**: Integration
**Level**: `behaviour`
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/seat-binding-pivot.test.ts` (new); the acquisition sequence is driven through the delivered dispatch fixture
**Tags**: @backend, @dispatch, @state

**Fixture**: **Six** lane scenarios over injected ports and a counting store reader, each with an **injected** `lane.restart-budget` and an **injected** standing-park resume count: (i) a lane with a first acquisition only and no groups; (ii) a lane with a first acquisition, one restart (a second acquisition, store holding groups) and a terminal classification, budget `3`, resume count `0`; (iii) a lane that exhausts a budget of `3` — three later acquisitions plus the terminal classification — with each later pass finding a new entry set; (iv) the same lane shape with an **injected budget of `5`**, so the lane-level total must move with the configuration rather than with a constant; (v) a lane resumed **after a standing park** with no further restart, so the resume is a qualifying moment that is not a restart (NFR-4, F-5); and (vi) a **single invocation that carries both a restart and a standing-park resume**, so that invocation holds **more than one** qualifying moment — the arm that shows the per-moment bound alone accounts for it.

**Preconditions**:

- The store reader is injected with a call counter and the pass is counted; the state store counts appends.
- `lane.restart-budget` **and** the standing-park resume count are injected per scenario from the fixture, never read from the committed default inside an assertion (`packages/core/src/config/defaults.ts:79` only supplies the shipped value), and no expected lane total is written into the case as a literal: every total is computed from the fixture's injected tuple at assertion time.

**Steps**:

1. Scenario (i): assert the pass count is `0` at the first acquisition (no groups to compare) and no record is appended anywhere in the run.
2. **Per moment, scenario (ii)**: assert exactly **one** pass at the second acquisition and exactly **one** at the terminal classification; each pass performed exactly **one** bounded store read; and **at most one record per pass**. The lane total is then bounded by the fixture's injected tuple — `injected budget + injected resumes + 1`, computed at assertion time and never written as a literal of the plan's own — while the lane itself took one restart out of the injected budget and therefore runs fewer passes than the bound.
3. **Append-on-change, scenario (ii)**: rerun with the second acquisition finding no new entry beyond what the first record already stated — assert the pass still runs (one store read) and appends **nothing**. A repeat set appends zero records; "at most one record per pass" is not "one record per write moment".
4. **Budget exhaustion, scenario (iii)**: assert one pass per later acquisition plus one terminal pass, that each later pass reads the store exactly once, that the lane therefore **realises** the derived bound — injected budget plus the injected resume count (here `0`) plus `1` — and that no identity receives two records for the same verdict.
5. **The bound is the configuration's, scenario (iv)**: with the injected budget `5`, assert the realised total equals `5 + 0 + 1` and that the run does not stop at the total the shipped budget would produce — a lane-level constant would fail here. Record the observed totals of every scenario in the case's output beside the injected tuples that produced them.
6. **Standing-park resume, scenario (v)**: assert the resume after the park runs exactly **one** pass with one bounded read, even though no restart budget was consumed, and that the lane's total is the restarts it actually took (`0`) plus the **injected** resume count (`1`) plus the terminal classification (`1`) — with the bound it is checked against derived from the same tuple (`budget + 1 resume + 1`), so neither figure is a constant and the resume is counted as a qualifying moment that is not a restart.
7. **One invocation, more than one qualifying moment, scenario (vi)**: assert that the invocation carrying both a restart and a standing-park resume holds **more than one** qualifying moment (two here), that each received exactly **one** pass and exactly **one** bounded store read, and that **at most one record per pass** still holds — so the per-moment bound is what accounts for the invocation and no per-invocation pass count is needed or asserted. Assert also that neither moment's pass was merged into the other and none was skipped.
8. Assert zero writes to the harness store across all six scenarios (the fixture store's digest is unchanged), zero network calls, and that no pass ran on the resume path of a recorded lane before the nomination (the nomination is consulted once per admission).

**Oracle**:

- First acquisition: zero passes.
- Each later acquisition and the terminal classification: exactly one pass, exactly one bounded store read, at most one record.
- Append-on-change: a repeated entry set appends zero records; a changed set appends exactly one.
- An invocation carrying both a restart and a standing-park resume holds **more than one** qualifying moment (two here), each with exactly one pass and one bounded read, and the per-moment bound holds for both — no per-invocation pass count is asserted, computed or needed.
- The lane total is never a literal: it is the restarts the lane actually took plus the fixture's **injected** standing-park resume count plus the terminal classification, bounded by the fixture's **injected** `lane.restart-budget` plus the injected resume count plus `1`, and every one of those figures is computed from the injected tuple at assertion time (`3+0+1`, `5+0+1` and `3+1+1` in the three tuples this case drives). A lane that exhausts its budget realises the bound; a lane that takes fewer restarts stays below it.
- Zero harness-store writes and zero network calls.

**Negative control**:

- Run a pass at the first acquisition → step 1 fails.
- Run two passes at one write moment, or two store reads in one pass → steps 2/4/7 fail.
- Append a record when nothing new is stated → step 3 fails.
- Hardcode any fixed pass count — a per-lane total or a per-invocation cap — instead of the per-moment rule → the derived assertion fails: the same rule must bound the lane at `budget + resumes + 1` for `(3, 0)`, `(5, 0)` and `(3, 1)` and realise that bound when the budget is exhausted, and no constant reproduces all three (step 5 fails on the injected `5`, step 6 on the resume, step 7 on the two-moment invocation); silently dropping a later acquisition's pass to stay under a constant → step 4 fails; omit the standing-park resume's pass → step 6 fails, because a resume is a qualifying moment that consumes no restart budget.
- Write to the harness store to "remember" the last verification → step 8 fails.

**Notes / Clarifications**:

- NFR-4 (spec v1.3) states the **per-moment invariant only**: at most one bounded read and one pass per qualifying write moment, at most one record per pass, append-on-change. Lane totals are **derived** facts — the restart budget plus the resume count plus the terminal classification — so this case asserts the per-moment rule and derives each total from the fixture's injected tuple; it carries no constant and no per-invocation cap (spec v1.1 M1 as restated, corrected at v1.3).
- Qualifying moments are a later session acquisition (restart or resume) and the terminal classification; the first acquisition is not one. One invocation may hold several of them at once, which is exactly what scenario (vi) asserts.

#### TC-SEATB-PIVOT-006 - The record's bounds, the declared identity-only projection and the torn-payload classification

**Scenario Type**: Contract
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-5, AC-F5-2, EVT-1, DM-7, NFR-5, DEC-6, DEC-16, A-7
**Test Type(s)**: Integration
**Level**: `checks`
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/seat-binding-evidence-bounds.test.ts` (new)
**Tags**: @backend, @state, @bounds, @privacy

**Fixture**: A store with 70 groups (above the 64-entry bound), a group whose agent name is 201 bytes, a group whose model identity is 201 bytes, and a group carrying the delivered privacy canary in a transcript/cost column. Plus a payload-mutation harness that appends a malformed record to the family.

**Preconditions**:

- The delivered string and payload bounds (200 bytes per agent/seat/model/variable string, 16 KiB payload) are read from the contract constants, not transcribed; the **64-entry** bound is EVT-1's own declared bound, delivered by this change rather than read from a pre-existing tree constant, so it is asserted from the specification (`SPECNUM-TP`).

**Steps**:

1. Run a pass over the 70-group store; assert `entryCount ≤ 64`, `entries.length ≤ 64`, the payload carries a `truncation` with the counted remainder (`omitted === 70 - 64`), and the entries are the first 64 in the pass's deterministic order — the roster order of the recorded agent (DM-10), then session identity in ascending byte order — asserted as a sequence, not just as a count. The 64-entry bound is EVT-1's declared bound (`SPECNUM-TP`), not a pre-existing delivered constant.
2. Assert the payload's serialised byte length is ≤ 16 KiB.
3. Run a pass over the 201-byte agent and model strings; assert each is truncated to its bound and that the truncation is marked (no silent cut), and that the truncated value still identifies its group by session.
4. **The pivot's read is the declared identity-only projection** (DEC-16, A-7): assert the adapter's projection selects **exactly** the session table's `id`, `parent_id`, `agent` and `model` — a column-set equality over the projection's declared column list, plus a source assertion that no statement on that path names `cost` or any `tokens_*` column — and that the pivot issues **no message-row read at all**: a recording SQL seam records the statements executed by one pass and must show **at most one** statement against the session table (the identity projection, naming only the four columns) and **zero** statements against `session_message` or `message` — so "one bounded read per pass" is measured at the seam that would issue a second one. The fixture store's cost/token columns and its transcript canary carry canary values, and the record's serialised text contains none of them. Then assert the adapter's **delivered capture is untouched**: its own session projection still selects `cost` and every `tokens_*` column, it still reads its `session_message`/`message` rows, and a delivered telemetry record over the same store is byte-identical to its pre-change value — the projection is an addition **beside** that capture, never a narrowing or a reuse of it.
5. Append a record with a wrong `kind`, then one with a malformed payload, then one whose `counts` disagrees with `entries`; assert each is classified `state.store.torn` and that the verification read is **not** a zeroed success.
6. Assert the append path uses the delivered single-writer fence with a post-append verified re-read (the fold returns the record that was written, and a simulated failed re-read is a classified failure).

**Oracle**:

- 64 entries with a counted truncation, 200-byte string bounds, ≤ 16 KiB payload.
- The pivot's projection is exactly the four session identity columns, issues no message-row read and selects no `cost` or `tokens_*` column, with canary values absent; the adapter's delivered capture still selects and reads exactly what it did before.
- Wrong kind / malformed payload / count mismatch → `state.store.torn`, never a zeroed verification.
- The append is fenced and verified by re-read.

**Negative control**:

- Emit 70 entries with no truncation (or with `+more` uncounted) → step 1 fails.
- Read a `cost` column into an entry field and drop it before serialising → step 4 still fails, because the projection names the column; select a `tokens_*` column for the same purpose → the column-set equality fails.
- Read the `session_message`/`message` rows to build the groups and keep only the identity fields → the zero-message-read assertion (step 4) fails, because the statement was issued.
- Reuse the delivered extractor as the pivot's reader → step 4 fails on both halves: its projection names `cost` and every `tokens_*` column, and its reads hit the message tables.
- Narrow the adapter's delivered capture instead of adding beside it (drop `cost` from its session projection, or stop reading its message rows) → the delivered-capture-untouched assertion fails.
- Classify a malformed payload as an empty verification → step 5 fails.
- Skip the post-append re-read → step 6 fails.

#### TC-SEATB-PIVOT-007 - The recorded pass and the live projection agree on one comparison for identical facts

**Scenario Type**: Contract
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, F-6, AC-F5-1, AC-F6-1, NFR-1, DEC-8, RSK-9
**Test Type(s)**: Integration
**Level**: `behaviour`
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/seat-binding-pivot.test.ts` (new) and `tests/behaviour/seat-binding-status-basis.test.ts` (new) as one case with one owner (the pivot suite)
**Tags**: @backend, @state, @dispatch

**Fixture**: The `TC-SEATB-PIVOT-003` table fixture, driven twice: once through the recorded pass (appending a record) and once through the live projection (`dispatch status` over the same lane and store, with the record present and with it absent).

**Preconditions**:

- Both paths consume the same comparison function; the case asserts that by comparing outputs, not by reading the source.

**Steps**:

1. Run the recorded pass; capture the record's per-identity verdicts.
2. Read `dispatch status` with the live projection over the same facts; capture `seatVerification`'s per-identity verdicts and counts.
3. Assert the two verdict maps are deep-equal (identity → verdict, seat, bindingModel, recordedModel), and the counts are equal.
4. Assert the live projection appended **nothing** (record count unchanged, state snapshot unchanged).
5. Assert the live projection discloses its `basis`, and that a lane whose record carries the binding set reads `recorded`, while a pre-change lane (nomination only) reads `resolved-at-read` — the same comparison with a different, disclosed source.
6. Assert a mid-lane divergence is visible from the live projection without waiting for a write moment: change one group's model in the fixture store, read `dispatch status`, and assert the verdict flips while the record count stays unchanged (RSK-9's mitigation).

**Oracle**:

- The two paths produce identical per-identity verdicts and counts for identical facts.
- The live projection appends nothing and writes nothing.
- The basis is disclosed and distinguishes the two sources; the resolved-at-read set is never presented as the lane's record.

**Negative control**:

- Change one comparison arm on the live path only (a second normalisation, `unbound` rendered as `diverged`) → step 3 fails.
- Write the live result back → step 4 fails.
- Label a resolved-at-read set `recorded` → step 5 fails.
- Have the live projection read only the newest record instead of the store → step 6 fails.

#### TC-SEATB-VIEW-001 - `dispatch status` on a recorded lane lists each seat and its verification, machine and human

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-6, AC-F6-1, DM-8, DM-4, DM-10, DEC-7, NFR-5, NFR-6
**Test Type(s)**: Golden
**Level**: `golden`
**Automation Level**: Automated
**Target Layer / Location**: `tests/golden/dispatch-status-seats.test.ts` (new); golden fixtures under `tests/fixtures/seat-binding/golden/`
**Tags**: @backend, @cli, @golden

**Fixture**: A lane record carrying `seats[]` (25 entries) and a lane record carrying a verification record; the delivered `dispatch status` command over an injected store read, at a frozen clock. The delivered worktree/behind/lane-push goldens are re-run unchanged as controls.

**Preconditions**:

- The delivered `dispatch status` surface (`packages/cli/src/commands/dispatch.ts` + `packages/core/src/domain/status.ts`) is unedited apart from the additive members.

**Steps**:

1. Run `dispatch status <ref> --json`; assert `seats` is an array of 25 entries, each carrying `agent`, `seat`, `model` and `variable`, in the roster order — the ascending byte order of the agent identity (DM-10), compared as a sequence.
2. Assert `seatVerification` carries `basis === "recorded"`, `verifiedAt` equal to the record's instant, `counts` per verdict and `entries[]` at most **64** (the EVT-1 bound), and that the entries' order is the record's order (roster order, then session identity ascending).
3. Assert the machine payload's new key set is exactly the declared DM-8 members (`basis`, `verifiedAt`, `counts`, `entries`, optional `truncation` for the verification; `agent`, `seat`, `model`, `variable`, optional `truncation` for the seats) and nothing else.
4. Run the human rendering; assert the seat lines are byte-identical to the new committed golden, one line per seat with seat, agent, model and variable, and that the verification block renders its counts and entries bounded.
5. **The stated bounds**: assert the roster (25) fits inside `SEATS_MAX_ENTRIES = 32`, so "lists each seat" is not in tension with "bounded"; then run a synthetic roster of **40** agents and assert `kept === 32`, `omitted === 40 - 32 = 8`, the counted `truncation` marker, and that the kept rows are the first 32 in the roster order (no 33rd row, no partial row). Assert these two numbers (32, and the exact `8`) as the specification's own stated values (`SPECNUM-TP`, §3.5), since no delivered constant carries them.
6. Assert the serialised machine output is byte-identical when the same lane record is produced from a differently key-inserted configuration (the member order is DM-10's, not insertion order's).

**Oracle**:

- 25 seat rows with agent, seat, model and variable, in the ascending byte order of the agent identity; the verification with its basis, instant, counts and at most 64 entries.
- The machine key set is the declared DM-8 set; the human lines are the committed golden byte-for-byte.
- The delivered (25) roster is fully listed inside the 32-entry bound; at 40 agents, `kept = 32`, `omitted = 8`, counted and arithmetically exact.

**Negative control**:

- Omit `variable` from a row → the key-set assertion fails.
- Label the basis `recorded` on a pre-change lane → `TC-SEATB-VIEW-002` fails (and this case's foundation arm, which reads the record's own basis, fails because the record has none).
- Add a convenience member (`seatCount`) not in DM-8 → step 3 fails.
- Truncate at 20 seats without a marker for the delivered roster → step 5 fails; emit 33 rows (kept beyond 32), or `kept = 32` with `omitted = 7` → step 5's arithmetic fails.
- Emit the rows in configuration key order → step 6's byte comparison fails.

#### TC-SEATB-VIEW-002 - The `resolved-at-read` basis is disclosed and never written back; a lane with neither answers no seat member at all

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-6, AC-F6-1, DM-4, DM-8, DEC-8, NFR-1
**Test Type(s)**: Integration
**Level**: `behaviour`
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/seat-binding-status-basis.test.ts` (new)
**Tags**: @backend, @dispatch, @state

**Fixture**: Three lane records: (a) a current lane whose record carries `seats[]` and a verification; (b) a pre-change lane whose record carries only `providerProfile` (the nomination) and no `seats[]`; (c) a pre-change lane with no nomination and no `seats[]`. The current configuration resolves profile `delivery`'s 25-entry set. A throwing store-write seam and a state-root snapshot.

**Preconditions**:

- The read surfaces are the delivered ones plus the additive members.

**Steps**:

1. Lane (b): read `dispatch status <ref>`; assert `seats` is the 25-entry set resolved **from the current configuration at read time**, with `seatVerification.basis === "resolved-at-read"` (or the `seats` block's basis member, per the delivered shape), and that a disclosure marks it as non-authoritative (the declared member/line, asserted exactly).
2. Lane (b): assert the read wrote nothing — the record is unchanged (deep-equal before/after), the state root snapshot is identical, and the store-write seam recorded zero calls.
3. Lane (a): assert `basis === "recorded"` and that the values are the **record's**, proving the read prefers the record over the current configuration. Change the current configuration's `pm` model in a temp checkout and assert lane (a) still reports the record's value while lane (b) reports the new configuration's value — the two bases are distinguishable by observation.
4. Lane (c): assert the `seats` member is **absent** (`!("seats" in data)`) and that `seatVerification` is absent or explicitly absent — never `seats: []` and never a zero-count "all matched".
5. Assert neither the human nor the machine rendering presents the resolved-at-read set as the lane's record (the disclosure text/marker is present in both).

**Oracle**:

- `recorded` when the record carries the set; `resolved-at-read` when it does not and a nomination exists, with the disclosure; absent (not empty) when neither exists.
- Zero writes on the read path; the record is never back-filled.
- The two bases are observationally distinguishable.

**Negative control**:

- Return `seats: []` for lane (c) → step 4 fails.
- Return `basis: "recorded"` for lane (b) → step 1/5 fails.
- Write the resolved set into the record → step 2 fails.
- Read the record even when it carries a set (i.e. always resolve at read) → step 3's configuration-change arm fails, because lane (a) would move with the configuration.

#### TC-SEATB-VIEW-003 - `lanes list` carries the `seatBounds` summary with no array member, `lanes show` the per-seat list bounded at 32, and every delivered golden is byte-identical when they are absent

**Scenario Type**: Contract
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-6, AC-F6-2, DM-9, DM-4, DM-10, DEC-7, NFR-5, NFR-6
**Test Type(s)**: Golden
**Level**: `golden`
**Automation Level**: Automated
**Target Layer / Location**: `tests/golden/lanes-seat-bounds.test.ts` (new); controls `tests/golden/lanes-list.test.ts`, `tests/golden/lanes-show.test.ts` and the committed fixtures `tests/fixtures/queue/golden/lanes-{list,show}.{json,txt}`
**Tags**: @backend, @cli, @golden

**Fixture**: Three lane populations: (a) lanes whose records carry `seats[]` and a verification; (b) lanes whose records carry neither (the delivered, pre-change shape); (c) one lane whose record carries **32 entries** — the DM-4 record bound, `SEATS_MAX_ENTRIES = 32` — together with the record's own counted `truncation {kept: 32, omitted: 8}` (a synthetic roster of 40 whose record was truncated at write time). Plus a 30-lane population to exercise the bounded table.

**Preconditions**:

- The delivered `lanes list`/`lanes show` goldens are green before the change.

**Steps**:

1. Population (a): `lanes list --json`; assert every lane carries `seatBounds {bound, diverged, verifiedAt?}` with `bound` = the entry count and `diverged` = the diverged identity count in the fold; assert `verifiedAt` is the newest record's instant and is absent when no verification exists; and assert `seatBounds` carries **no array member** and **no `truncation` member** — the summary is two integers plus one optional instant, so it can never truncate.
2. Population (a): `lanes show <ref> --json`; assert the per-seat list (25 entries, agent/seat/model/variable, in the roster order of ascending byte order, DM-10) and the verification entries (at most **64**) are present **on the show form only**.
3. Population (c): `lanes show <ref> --json`; assert the per-seat list is the record's **32 kept entries** in roster order, and that the counted truncation it renders is the record's own — `kept === 32`, `omitted === 8` — read from the record rather than re-derived from a live roster of 40, so the surface neither re-truncates nor renumbers and cannot disagree with what was written. Assert that no 33rd row appears and that the `+more` marking is carried from the record. The 32 and the exact `8` are the record's values (DM-4, `SEATS_MAX_ENTRIES`), asserted as the specification's stated bound (`SPECNUM-TP`), since no delivered constant carries it.
4. Population (a), human: assert the `lanes list` table remains within the delivered line and byte caps (read from the domain's declared constants) with the `+more` marking when it truncates, and that no per-seat line appears in the list table.
5. Population (b): `lanes list --json` and `lanes show <ref> --json`; compare the committed goldens **byte-for-byte** — the delivered outputs are unchanged when the members are absent.
6. Population (b), human: compare the committed `.txt` goldens byte-for-byte, including the delivered `dispatch status` goldens (`tests/fixtures/dispatch/golden/summary.txt`, `tests/golden/status-*.txt`) re-run as controls.
7. The 30-lane population: assert the bounded table truncates with a counted marker and stays inside the caps, and that `seatBounds` is present for each visible lane and absent for a truncated one only if the truncation removes the lane entirely (never a partial row).

**Oracle**:

- `seatBounds` on both forms with exactly `{bound, diverged}` plus an optional `verifiedAt` — no array member, no truncation; the per-seat list (32-entry bound, counted) and the verification entries (64) on `lanes show` only; the list table bounded with `+more`.
- Every delivered fixture — `lanes-list.{json,txt}`, `lanes-show.{json,txt}` and the status goldens — is byte-identical for a member-less lane.
- A lane whose record carries 32 entries and `truncation {kept: 32, omitted: 8}` renders exactly those 32 rows and that counted remainder, carried from the record; a 30-lane table stays inside its caps with a counted truncation.

**Negative control**:

- Emit `seatBounds: {bound: 0}` for a member-less lane → the golden byte comparison fails.
- Add an array member (for example `entries`) or a `truncation` member to `seatBounds` → the no-array-member assertion fails.
- Emit 33 per-seat rows, or `kept = 32` with `omitted = 7`, on the 32-entry-plus-truncation lane → step 3's record-carried arithmetic fails; re-derive `omitted` from a live 40-seat roster instead of reading the record's truncation → the same arm fails, because the surface would then disagree with what was written.
- Emit one line per seat in `lanes list` → step 4's cap assertion fails.
- Move the per-seat list into `lanes list` → step 4 fails and step 2's show-form assertion loses its exclusivity.
- Truncate a lane mid-row → step 7 fails.

#### TC-SEATB-VIEW-004 - Zero account, credential, prompt or transcript content on the three surfaces, the record and the pull-request evidence

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-5, F-6, AC-F6-3, AC-F5-4, NFR-5, DEC-12, NG-10
**Test Type(s)**: Integration
**Level**: `checks`
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/seat-binding-privacy.test.ts` (new)
**Tags**: @backend, @privacy, @checks

**Fixture**: A fixture store whose session rows carry the delivered privacy canary (`PRIVACY-CANARY-transcript-body-…`) plus cost, token and balance fields with canary values, and a lane whose pivot runs over it. Plus the two committed evidence files this change adds (`substitution-probe.md`, `reference-host-pivot.md`).

**Preconditions**:

- The delivered privacy canary and the store shape come from `tests/fixtures/harness/opencode-store/build.ts`.

**Steps**:

1. Run the pivot and read the record; serialise the payload and assert none of the canaries appears, and that the payload's key set is exactly the closed DM-7 set (no key matching `/cost|token|balance|quota|price|usage|transcript|prompt/i`).
2. Read `dispatch status` machine and human; assert none of the canaries appears and that no line matches an account-figure shape (`/cost|tokens|balance|quota|%/` adjacent to a number).
3. Read `lanes list` and `lanes show` machine and human; assert the same.
4. Read the two evidence files in this change folder; assert none of the canaries appears, no credential-shaped value appears (the delivered privacy/forbidden-literal scanners' shape, invoked directly), and no account-figure shape appears in the seat-to-model mapping.
5. **Non-vacuity**: run the same scanner over a deliberately planted payload containing one canary per class (transcript, cost, token, credential-shaped, prompt text) and assert it reports all five; a scanner that misses a class fails that class's arm.

**Oracle**:

- Zero canaries on the record, on all three surfaces (machine and human) and in the two evidence files.
- The record's key set is the closed DM-7 set; no account-figure shape on any surface.
- The scanner reports all five planted classes, so "zero" is a measurement and not a blind pass.

**Negative control**:

- Pass a `SELECT *` row through the projection → the transcript canary appears and step 1 fails.
- Add a `costUsd` member to the status payload → step 2's shape assertion fails.
- Copy a token figure into the evidence file's mapping column → step 4 fails.
- A scanner with a single pattern → loses planted classes and step 5 fails.

#### TC-SEATB-INV-001 - The invariant is green on the delivered tree and red by name on each of four planted drifts

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-7, AC-F7-1, DM-1, DM-2, DEC-9, NFR-7, RSK-4
**Test Type(s)**: Integration
**Level**: `checks`
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/harness-seat-binding-invariant.test.ts` (new); the check is `scripts/checks/harness-seat-binding.ts`
**Tags**: @backend, @invariants, @gate

**Fixture**: The real tree; five document mutants in temp workspaces (four drift classes, with the legacy class planted in **both** its forms) (`mkdtempSync` under `$PWD/tmp/tmpdir`): (m1) `pm.model: "zai-coding-plan/glm-5.3-flash"` (a literal); (m2) `coder.model: "{env:OC_ADOS_AGENT_CODER_MODEL}"` — the **pre-rename in-grammar** legacy name, which is the delivered older per-seat family — and (m2b) `pm.model: "{env:ADOS_AGENT_PM_MODEL}"` — the **bare** `ADOS_` form, a second, distinct mutant so the class is proven on **both** forms (DEC-18); (m3) the `runner` entry deleted (a missing roster entry); (m4) `spec-writer.model: "{env:OC_JAISHIP_AGENT_SPEC_WRITTER_MODEL}"` (a mistyped name, one letter).

**Preconditions**:

- The check computes the roster, the derived names and the required values from configuration; it reads the committed documents only and executes nothing.

**Steps**:

1. Run `bun run scripts/checks/harness-seat-binding.ts` on the delivered tree; assert exit `0` and a "0 findings over N roster agents, M discovered configurations" report with `N = 25` (the roster read, not a literal) and `M ≥ 1`.
2. For each mutant, run the check in its temp workspace; assert exit `!== 0` and a finding whose **agent** field equals the mutated agent and whose **mismatch class** is the specific one (`model-literal`, `legacy-variable-name`, `missing-binding-entry`, `mistyped-variable-name`) — not merely a non-zero exit; m2 and m2b must both report `legacy-variable-name`, so a check that only recognises the bare prefix fails m2.
3. Assert the finding names the file and location, so a reader can fix it without a search.
4. Assert the check is **static and offline**: no network module imported, no subprocess spawned (a counting runner at zero calls), and no harness invocation. No elapsed-time or wall-clock assertion is made (v1.3, m-9: the plan forbids wall-clock assertions; the battery's budget is not this case's oracle).
5. Assert a **vacuous** configuration fails: a temp tree with the harness configuration absent (or with zero discovered configurations) must exit non-zero with a "nothing examined" finding, never pass.

**Oracle**:

- Green with zero findings on the delivered tree, reporting 25 roster agents and at least one discovered configuration.
- Each of the four drifts fails by name and by class, with the agent and the location.
- A zero-configuration tree fails.

**Negative control**:

- A check that passes on m1 (`mismatch class` unasserted) is a gap: the case asserts the class, so a bare non-zero exit fails it.
- A check that reports the wrong agent for m2, or reports m2b as anything other than `legacy-variable-name` → the agent/class assertion fails; a check whose legacy class only matches the bare prefix fails m2 by name.
- A check that inspects a literal 25-name list instead of the roster → adding a 26th agent and seat in a temp tree leaves the report at 25 and step 1 fails (`NOEMPTY-TP`).
- A check that passes on an empty tree → step 5 fails.

#### TC-SEATB-INV-002 - A second discovered configuration fails, the copilot template stays outside the declared set, and the roster is computed

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-4, F-7, AC-F4-1, AC-F7-1, DM-1, DM-10, NFR-7, DEC-9, DEC-13, DEC-17, NG-11, RSK-6, RSK-10
**Test Type(s)**: Integration
**Level**: `checks`
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/harness-seat-binding-invariant.test.ts` (new)
**Tags**: @backend, @invariants, @config

**Fixture**: The real tree; a temp tree in which the check is given (a) a second discovered configuration document carrying `{"agent": {"coder": {"model": "zai-coding-plan/glm-5.3"}}}`; (b) the committed `.opencode/opencode-github-copilot.jsonc` unchanged; (c) a temp tree with a 26th agent file **and** a 26th seat, so the only finding is the missing binding entry; and (d) a temp tree with a 26th agent file and **no** seat for it in any profile — the omitted-agent case the checkout-widened roster exists to catch.

**Preconditions**:

- The check **declares** the discovered-configuration set it examines (a declared list of the harness's own configuration file names), rather than globbing: NG-11 requires the copilot template to remain outside it.

**Steps**:

1. Assert the declared discovered set includes the primary document and at least one alternate harness configuration name, and **excludes** `opencode-github-copilot.jsonc`; assert the set is declared in one place and that the run reports it.
2. (a) Add the second document to the declared set in the temp tree; run the check; assert exit `!== 0` with a finding naming the agent (`coder`), the mismatch class (a model literal in a discovered configuration) and the offending **file**.
3. (b) Run the check on the real tree with the copilot template present and unchanged; assert zero findings — the template is not reported.
4. (c) Add the 26th agent file and its seat; run the check; assert exactly one finding: the missing binding entry for the new agent, named. Then add the derived entry for it and assert green — the roster grew and the check followed.
5. (d) Add the 26th agent file and **no** seat anywhere; run the check; assert exactly one finding of the omitted-agent class naming that agent and the configuration file — the checkout source makes it a roster member with no binding, which is the state admission refuses (`TC-SEATB-ADMIT-004`). Then remove the file and assert green.
6. Assert the roster used by the check equals `TC-SEATB-BIND-003`'s roster (same three-source computation, the checkout identities injected), so the invariant and the binding set cannot disagree about who is covered.

**Oracle**:

- A second discovered configuration binding a roster agent's model fails, naming the agent, the class and the file.
- The copilot template produces no finding, and the declared set is data in one place.
- A new roster agent is reported missing until bound, then green; an agent definition no profile binds is reported by the check as well as refused at admission.
- The check's roster equals the binding set's roster, and both include the checkout source.

**Negative control**:

- Glob `**/opencode*.jsonc` as the discovered set → the copilot template is reported and step 3 fails (the case pins the set, not a pattern).
- Only inspect the primary document → step 2 fails.
- Snapshot the 25 names instead of computing the roster → steps 4 and 5 fail.
- Compute the check's roster from the configuration only → step 5's omitted-agent case reads no finding (the N−1 of N−1 hole) and step 6's roster equality fails.
- Let the invariant's roster diverge from the binding set's → step 6 fails.

#### TC-SEATB-INV-003 - Aggregate gate and `ts-invariants` membership with the inventory, topology and bindingness meta-tests, additions-only

**Scenario Type**: Contract
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-7, AC-F7-2, NFR-7, NFR-6, DEC-9
**Test Type(s)**: Integration
**Level**: `checks`
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/ci-checks.test.ts` (existing — update), `tests/checks/ci-wiring.test.ts` (existing — update), `tests/checks/privacy-ci-wiring.test.ts` (existing — update: its `AGGREGATE` literal), `tests/checks/license-ci-binding.test.ts` (existing — update: its `PINNED_CHECK` literal), `tests/checks/milestone-gate.test.ts` (existing — update: the positional pins and the `parts.length` arithmetic, which moves by exactly one), `tests/fixtures/pins/workflow-topology.json` (existing — update: its `checkNames` entry gains exactly the new describe; **its job-id sets stay the unchanged control**), `tests/structure/content-inventory.test.ts` + `tests/structure/inventory.json` (existing — update), `tests/structure/port-contract-inventory.test.ts` + `tests/fixtures/ports/v1-contract-inventory.json` (existing — update); unedited controls `scripts/checks/ci-topology.ts`, `scripts/checks/ci-bindingness.ts` and `scripts/checks/script-surface.ts` (the job-id set is unchanged and no `check:*` script is added)
**Tags**: @backend, @gate, @ci

**Fixture**: `package.json`'s `check` chain, `.github/workflows/ci.yml`, the committed `tests/fixtures/pins/workflow-topology.json`, the delivered scanners `ci-topology.ts` and `ci-bindingness.ts`, `tests/structure/inventory.json`, and the source file set.

**Preconditions**:

- The delivered chain and workflow are green before the change; the pre-change chain text is captured by the test into a literal sequence, not read from git history.

**Steps**:

1. **Aggregate gate**: assert the new command (`bun run scripts/checks/harness-seat-binding.ts`) appears in the `check` script **exactly once**, and that the relative order of the previously-declared commands is unchanged: split the chain into its sequence, remove the new element, and deep-equal against the committed pre-change sequence literal. The chain is pinned as an exact string by all five suites named above, so the re-pin is asserted in each of them with the same delta.
2. **CI job**: assert the new command appears as a step of the `ts-invariants` job in `.github/workflows/ci.yml`, that no **job** was added or removed (the committed topology pin's **job-id sets** are unchanged — that half of the pin asserts equality and is the control), that its **`checkNames` entry** gains exactly the one describe the check inventory adds to `tests/checks/ci-checks.test.ts` and nothing else, and that the step runs in the same job as the delivered invariants.
3. **Meta-tests**: assert `tests/checks/ci-checks.test.ts` mutation-tests the new check (a temp-tree mutation produces the check's diagnostic), `tests/checks/ci-wiring.test.ts` asserts its wiring, `scripts/checks/ci-topology.ts`'s `TS_JOBS` is unchanged, and `scripts/checks/ci-bindingness.ts` reports zero findings over the live workflow text — and reports a **named failure** over a temp copy carrying `continue-on-error`, `|| true` or `exit 0`.
4. **Source inventory**: assert `tests/structure/inventory.json` gains exactly the new source modules and their executable allowances — added = the declared new files, removed = ∅, changed = ∅ — and that the inventory-equals-file-set assertion is green.
5. **Additions only**: assert no existing check is removed or reordered anywhere in the battery (gate sequence, `TS_JOBS`, workflow jobs), and that no bypass construct exists (the bindingness scan's own rule set, run over the new step).
6. **Aggregate-gate membership is asserted statically, never by running the gate.** This step asserts the chain and workflow membership of steps 1–5 and does **not** shell out to `pnpm check`: the aggregate gate is the lifecycle's **`quality_gates`** execution, run once for the change by `@runner` and recorded in §6.4 (`V8`), not a step inside an automated `checks` case (v1.3, m-9 — a nested `pnpm check` inside a `bun test` would recursively run this case, and the plan forbids asserting it here). A case that invokes `pnpm check` from inside the suite fails by design.

**Oracle**:

- The new check is a member of the `check` chain (once, in the declared position) and a step of `ts-invariants`, with the job set unchanged; membership is proven statically and the aggregate gate itself is the lifecycle `quality_gates` execution, not an assertion in this case.
- The inventory, topology and bindingness meta-tests include it; nothing is removed or reordered; zero bypass constructs; the topology pin's **job-id sets are unchanged** while its `checkNames` entry moves by exactly one, which is the declared delta.
- The source inventory gains exactly the declared files, and the contract-name inventory gains exactly the declared exported names.

**Negative control**:

- Remove the step from a temp workflow copy → the wiring assertion fails by name.
- Add `continue-on-error: true` to the step → the bindingness scan fails by name.
- Reorder two existing commands in `check` → step 1's sequence equality fails.
- Delete an existing check from the chain → the additions-only set difference fails.
- Add a source module without an inventory entry → step 4 fails.

#### TC-SEATB-INV-004 - The record kind is additive against the pinned constant baseline, with no schema bump and no migration

**Scenario Type**: Contract
**Impact Level**: Critical
**Priority**: High
**Related IDs**: EVT-1, DM-7, AC-F5-1, AC-F7-2, NFR-6, DEC-6
**Test Type(s)**: Integration
**Level**: `contract`
**Automation Level**: Automated
**Target Layer / Location**: `tests/structure/event-state-additivity.test.ts` (existing — update) with `tests/fixtures/events/state-additivity-baseline.json`; control `tests/structure/state-contract.test.ts`
**Tags**: @backend, @state, @contract

**Fixture**: The committed baseline fixture (the delivered record-kind/schema/key-prefix constant set) and the delivered constant scan the suite already performs.

**Preconditions**:

- The delivered suite is green before the change and its first three assertions (schema version, constant set equality, no migration module) stay as they are.

**Steps**:

1. Update the baseline **deliberately**: assert `added` equals exactly the three new constants (`DISPATCH_SEAT_BINDING_RECORD_KIND = "dispatch.seat-binding"`, `DISPATCH_SEAT_BINDING_PAYLOAD_SCHEMA = "delivery.dispatch.seat-binding.v1"`, `DISPATCH_SEAT_BINDING_KEY_PREFIX = "dispatch.seat-binding:"`), `removed === ∅`, `changed === ∅`.
2. Assert `STATE_SCHEMA_VERSION` is unchanged.
3. Assert no migration, backfill or seed module appears in the state tier.
4. Assert the new kind is a state-layer record kind and **not** an event-taxonomy code: the taxonomy constants are unchanged and `kinds.some(k => k.startsWith("events.") || k.startsWith("taxonomy."))` is still `false`.
5. Assert the payload's key set and the key-prefix shape (`dispatch.seat-binding:<ref>`) are the declared DM-7/EVT-1 shape, and that a pre-change store (a fixture store without the kind) still reads unchanged — no migration is required to read an old store.

**Oracle**:

- Exactly three constants added; none removed or changed; the schema version unchanged; no migration.
- The new kind does not enter the event taxonomy.
- A pre-change store reads unchanged.

**Negative control**:

- Add a fourth constant (a second kind) in a temp copy → `added` is 4 and step 1 fails.
- Change the attempt kind's string → `changed` is non-empty and step 1 fails.
- Bump the schema version → step 2 fails.
- Add a `migrate-*.ts` module under `packages/core/src/state` → step 3 fails.
- Add a taxonomy topic → step 4 fails.

#### TC-SEATB-BOUND-001 - No ambient environment read, store read, network call, harness invocation or write on the resolution path

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F1-1, AC-F3-3, NFR-1, NFR-4, NFR-5, NG-7, DEC-1, DEC-4, DEC-16, A-7
**Test Type(s)**: Integration
**Level**: `checks`
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/seat-binding-boundary.test.ts` (new)
**Tags**: @backend, @boundaries, @security

**Fixture**: The resolution and the pivot driven through their public seams with **armed** fakes: a recording `Proxy` over the parent-environment record, a recording `process.env` access guard, a throwing file-access stub, a throwing network module (asserted unimportable by a source scan), a throwing store reader, a throwing spawn runner and a throwing resume seam. A planted-call control arm calls each fake once.

**Preconditions**:

- The case runs in the same Bun process as the other suites, so a real network module import would be observable by the source scan even though the network is not blocked by the runtime.

**Steps**:

1. Resolve the binding set; assert zero `get`/`has` traps on the parent accessor, zero reads on the file-access stub, zero store reads, zero network calls, zero spawn invocations, zero writes.
2. Run the pivot; assert exactly one store read per pass, zero **writes** to the harness store, zero network calls and zero spawn invocations.
3. Scan the change's new modules for forbidden imports and calls: no `node:http`/`node:https`/`net`/`tls`, no `child_process`, no `process.env` read, no `Date.now()`/`new Date()` without an injected clock, no second pre-session child (`createHarnessVersionProbe` construction count unchanged from the delivered single site), and no write to the harness configuration or store.
4. **One reader beyond the delivered capture, and it is the declared projection** (DEC-16, A-7): assert the pivot's store access goes through the single identity-only projection added inside `packages/adapters/src/harness/telemetry-opencode.ts` — the projection's column set is exactly `id`, `parent_id`, `agent`, `model`, it issues no `message`/`session_message` read and selects no `cost` or `tokens_*` column — and that **no second reader, SQL projection or adapter method is added**: a static scan enumerates the adapter's exported read surface and finds the delivered capture plus exactly this one projection, and a recording SQL seam over one pass shows at most one statement against the session table (naming only the four columns) and none against a message table (`TC-SEATB-PIVOT-006` asserts the projection's content; this case asserts that nothing else exists and that the delivered capture still selects and reads what it did).
5. Control arm: call each fake once directly and assert the same assertions **fail** (the counters are 1), proving the fakes record.

**Oracle**:

- Zero ambient reads, zero store reads on the resolution, zero network calls, zero harness invocations, zero writes, and exactly one store read per pivot pass.
- The forbidden-import/call scan reports zero findings over the new modules, and the probe construction site count is unchanged.
- The pivot has exactly one reader beyond the adapter's delivered capture — the four-column identity projection, with no message-row read and no `cost` or `tokens_*` column — and that capture still selects and reads exactly what it did.
- The control arm's counters are non-zero.

**Negative control**:

- Read one binding name from `process.env` in the resolution → step 1 fails at the access guard.
- Add a second `createHarnessVersionProbe` construction → step 3's count fails.
- Add a second store reader (a second SQL projection, or a helper that queries `session` directly) → step 4's "exactly one addition" assertion fails; add a `message`/`session_message` read to the pivot's path → the same step fails on the no-message-read arm.
- Reuse the delivered extractor's session projection (which selects `cost` and every `tokens_*` column) for the pivot → step 4 fails on the column set, and the delivered capture cannot be reused without altering it.
- A fake that never records → the control arm (step 5) fails, so the zero counts are meaningful.

#### TC-SEATB-EVID-001 - The DEC-10 substitution probe, with its split substitution/precedence FAIL oracle and its declared fallback carrier

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-2, AC-F2-1, AC-F2-2, DEC-10, DEC-11, A-1, A-2, OQ-1, RSK-2
**Test Type(s)**: Manual
**Level**: `manual`
**Automation Level**: Manual (evidence recorded as a committed artifact; its content is scanned by `TC-SEATB-VIEW-004`)
**Target Layer / Location**: evidence file `substitution-probe.md` in this change folder; recorded on the pull request
**Tags**: @manual, @evidence, @harness

**Fixture**: The installed opencode harness under the pinned supported window on the reference host, a scratch project directory carrying the repository's harness configuration with **one** controlled binding variable set to a known, unmistakable model value, and a user-global configuration declaring a conflicting model for the same agent. The evidence file has a fixed two-section shape: **§1**, the configuration-`model`-field probe, always recorded; **§2**, the agent-definition frontmatter probe, recorded **only** on a substitution FAIL and **before any carrier edit**.

**Preconditions**:

- The successor decision record of DEC-11 — **TDR-0081** — is authored and standing at status `Proposed` (owner acceptance at this change's pull-request review); the probe is the change's first delivery evidence (spec §18 ordering). TDR-0081 supersedes the **two** TDR-0040 C-2 clauses this change contradicts — "no harness configuration document is authored or read for model selection" and "the declared environment allowlist is neither widened nor mutated" — and leaves C-1/C-3/C-5/C-6 and TDR-0054 in force; the probe changes no clause.
- No account figure is read or recorded; the probe observes a model identity only.
- The committed carrier is **not edited** until the probe's verdict is recorded: neither the configuration document nor an agent definition changes between the probe runs and the evidence commit.

**Steps**:

1. Start one session-bearing invocation whose environment carries the known binding variable (a value of the form `known-probe-provider/known-probe-model`), with the project configuration referencing `{env:<that variable>}` in an agent's `model` field.
2. Read the model the harness recorded for that session (through the declared identity-only projection, or from the session's declared model) and record it verbatim as evidence §1.
3. Repeat with a conflicting value in the user-global configuration and record which value won.
4. **Substitution arm**: if the recorded model is **not** the probe variable's value, the FAIL is a **substitution** FAIL — run a **second bounded probe** of the **agent-definition frontmatter** surface (the agent definition's `model` field, the second surface DEC-10 declares), one invocation, same known variable, and record it as evidence **§2 in the same file, before any carrier edit**. Either surface's verdict is recorded verbatim; the file does not grow a third surface or a third probe.
5. **Precedence arm**: if substitution holds but the conflicting user-global value **won**, the FAIL is a **precedence** FAIL — record it as such and stop. The case's outcome is *delivery stops and reports*: the carrier does **not** move, no configuration or agent-definition edit is made on the strength of a precedence failure, and no fallback carrier is recorded.
6. Record: the harness version, the configuration files in play, the variable name and value, the recorded model, the precedence outcome, the **verdict** (PASS / substitution FAIL / precedence FAIL) and — on a substitution FAIL only — the carrier the second probe's result selects, with the §2 observation that selected it.
7. Commit the record to `substitution-probe.md` in this change folder and link it from the pull request.

**Oracle (exact)**:

- **PASS** requires **both** comparisons: the recorded model equals the probe variable's value exactly (the `model` field is substituted), **and** the project configuration's value wins over a conflicting user-global value.
- **Substitution FAIL** (the recorded model is not the variable's value): the evidence file carries **§2**, one bounded probe of the agent-definition frontmatter surface, recorded **in the same file** and **before any carrier edit**, and the verdict names substitution as the failed condition. If §2 substitutes, the same binding block ships on the agent-definition `model` field, which `TC-SEATB-CONF-001` and `TC-SEATB-INV-001` pin identically, and no acceptance criterion changes; if §2 does not substitute, the record states that outcome verbatim and asserts nothing about a third surface, because DEC-10 declares two.
- **Precedence FAIL** (substitution holds, the user-global value wins): the recorded outcome is exactly *delivery stops and reports*; the carrier does **not** move — no `model` edit and no agent-definition edit appear in the delivered tree as a result of this probe, and the evidence records no fallback carrier.
- The evidence records the verdict explicitly with the failed condition named (a reader cannot infer it, and cannot mistake a precedence FAIL for a substitution FAIL), carries no account figure, and states which carrier shipped on a PASS or a substitution FAIL — a precedence FAIL records that nothing shipped from the probe.
- A substitution FAIL with no §2, or a §2 written after a carrier edit, or a precedence FAIL that records a carrier move, is not a valid record.

**Negative control**:

- A record that shows only "it worked" without the recorded model identity and the precedence outcome is not a pass: the case fails because the two comparisons are absent.
- A record whose recorded model differs from the variable's value but which is labelled PASS fails.
- A substitution FAIL recorded **without** the second section, or with the second section written after the carrier was edited, fails: the file must carry §2 before any carrier edit.
- A precedence FAIL whose record moves the carrier, keeps delivering, or names a fallback carrier fails: the outcome is *delivery stops and reports*, and the carrier does not move.
- A probe run that silently changed the committed configuration to make itself pass is invalid: the case asserts the committed document under test is the one that ships (the delivery gate checks the diff).

**Notes / Clarifications**:

- This is one of the two `manual` cases. Its reason is structural: proving that the *installed harness* substitutes a variable inside a `model` value cannot be done from `bun test` in CI where no harness session exists (`SEAM-TP-1`, `GAP-T4`). Everything the suites can assert — the contract, the block, the derivation, the invariant — is asserted without it.
- The FAIL split is DEC-10's (spec v1.3): a **substitution** FAIL is a carrier question and is answered by a second bounded probe of the agent-definition frontmatter surface, recorded in the same evidence file before any carrier edit; a **precedence** FAIL is not a carrier question at all, so delivery stops and reports and the carrier stays where it is.

#### TC-SEATB-EVID-002 - The AC-F5-4 clause (a) pre-change-lane classification recorded on the pull request, with clause (b) recorded as a post-merge obligation

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-5, F-6, AC-F5-4, AC-F6-3, NFR-5, DEC-12, DEC-15, RSK-8, OQ-4
**Test Type(s)**: Manual
**Level**: `manual`
**Automation Level**: Manual (evidence recorded as a committed artifact; scanned by `TC-SEATB-VIEW-004` and judged on classification correctness by `CLASSIFY-TP`)
**Target Layer / Location**: evidence file `reference-host-pivot.md` in this change folder; the clause (a) record on the pull request; the clause (b) obligation on the ticket
**Tags**: @manual, @evidence, @dispatch

**Fixture**: Exactly one lane on the reference host that was **dispatched before this change merges** and whose observed-store groups already exist — so its seats were resolved by the older profile system, not by this change's binding. The lane's nominated profile is recorded on its lane record; its lane record carries no `seats[]` (it is a pre-change record, DM-4). The pivot is the delivered one and is run over that lane's store groups.

**Preconditions**:

- The change, including the pivot, is delivered on the branch under test; the lane under read predates it.
- No lane runs under this change pre-merge: the installed binary is the integration branch's and a second delivery of this ref would contend for the same lease. The case therefore reads a lane that **already ran**, and it never dispatches one. Clause (b)'s lane does not exist yet and cannot be produced here.
- No account figure is read, selected, named or recorded; the pivot reads through the declared identity-only projection and the evidence carries a mapping and counts only.

**Steps**:

1. Identify the lane and its recorded nomination; assert its lane record carries **no** `seats[]`, so the read is a pre-change read and its basis is `resolved-at-read` when the set is resolved from the current configuration. Record the lane ref, the nomination, the instant and the basis the pivot reports.
2. Run the pivot over the lane's store groups and state **which path** was used (the live projection on `dispatch status`, or a recorded pass). Capture every entry and its verdict.
3. **Independently enumerate the recorded facts** through the same identity-only projection: every `(session, agent, model)` group the delivered observed-store contract attributes to the lane's sessions, with its normalised model. Compare one-for-one against the pivot's entries — no group omitted, no group invented.
4. **Correctness of the classification**: for each recorded group, compute what the closed rule implies for the recorded model against the binding of the seat the recorded **agent** resolves to, and assert the pivot's verdict is that one — `matched` when the identities are equal, `diverged` when both are present and unequal, `unobserved` (closed reason `no-model-identity`) when the group carries no model identity, `unbound` when the recorded agent has no binding entry. Any of the four is a **correct outcome**; the assertion is the correctness of the classification, never that its verdict is `matched`.
5. Record the **seat-to-model mapping only**, one line per seat in the roster order of ascending byte order of the agent identity (DM-10), each with its verdict, then the per-verdict counts and the basis. Assert no account figure of any kind (cost, token, balance, quota percentage, price) appears in the mapping, the counts or the pull-request text.
6. Commit `reference-host-pivot.md` with the mapping, the counts, the basis and the method, and link it from the pull request as the clause (a) detector evidence.
7. **Record clause (b) explicitly as an obligation, not a result**: state in the evidence file and on the pull request that the ticket's "the recorded seats match the nominated profile, seat for seat" is **not claimed at the delivered commit**, and name its evidence form — the first lane dispatched after this change merges, read back on the ticket, with the same seat-to-model mapping and per-verdict counts and no account figure. This case asserts nothing about that lane.

**Oracle (exact)**:

- **Clause (a), in-change and gated:** every recorded group of the pre-change lane is classified **exactly once**, and each of the pivot's verdicts is the one the recorded facts imply under the closed rule. **Any** of `matched`, `diverged`, `unobserved` or `unbound` is a correct outcome and is reported as observed; the evidence is judged on the classification's correctness, not on its verdict. The read **fails** when a recorded group is omitted, when a verdict is relabelled (a `diverged` or `unobserved` group reported as `matched`, an `unbound` group reported as `diverged`), or when a resolved-at-read set is reported as the lane's **recorded** set.
- The mapping's seat set and the counts equal the pivot's own entries and tally, in roster order; the basis and instant are stated; **zero** account figures appear anywhere in the evidence or the pull-request text (`TC-SEATB-VIEW-004` scans the committed file).
- **Clause (b), post-merge obligation:** the evidence file and the pull request state that the ticket's seat-for-seat match is **not claimed at the delivered commit** and name its evidence form. An artifact of this change that reports the match satisfied fails the clause.

**Negative control**:

- An oracle that requires the verdict to be `matched` → fails, because the correct classification of a pre-change lane on this host is frequently `diverged` (the defect's own observed state) or `unbound`; this is exactly the two-form hedge DEC-15 removed, and a gate that accepts it makes the criterion unfalsifiable.
- A mapping that lists only the matched seats, or drops a group whose model is unreadable → the group-for-group comparison fails and hides exactly the facts the criterion exists for.
- Relabel one verdict (a `diverged` group reported as `matched`, an `unobserved` group as `matched`) → step 4 fails by identity.
- Report `basis: recorded` for a set resolved from the current configuration → step 1/4 fails, and the read presents a rebuilt set as the lane's record, which TDR-0040 forbids.
- Assert or record clause (b) as satisfied at the delivered commit → step 7 fails; the obligation is not the case's result.
- Add a token or cost column to the mapping → `TC-SEATB-VIEW-004`'s scan of this file fails.

**Notes / Clarifications**:

- This is the second `manual` case. Its reason is structural: the criterion is about **a lane that already ran on the reference host**, which no suite may produce (`GAP-T4`), and no lane can run under this change before it merges (RSK-8).
- **Why the criterion is split.** The ticket's manual criterion is "one lane's store pivot matches the nominated profile, seat for seat". A pre-change lane ran without this binding, so its pivot is expected to read `diverged` (the ticket's own Observed section) or, under the interim shell mapping, a match the shell produced — neither demonstrates that *this change* binds a lane. Splitting it makes the in-change gate falsifiable (the classification must be right for the recorded facts, including when it says `diverged`) and moves the ticket's own word to the first moment it can be observed (DEC-15, spec §17.5, §17.8, §18, Appendix F). PM ruling R6 took this under a non-interactive run; OQ-4 records it as answered rather than waiting. No alternative evidence form is offered anywhere in this plan.
- Nothing in this case, its evidence file or the pull request claims the ticket's match. The delivered commit's evidence is the detector read alone.

## 6. Environments and Test Data

### 6.1 Environment

- **Runner:** Bun and Node only; `bun test` for the suites and `bun run scripts/checks/harness-seat-binding.ts` for the invariant. No database, no container, no external service.
- **CI:** the `ts-test` job runs the suites and the `ts-invariants` job runs the invariant (and the delivered battery); `pnpm check` is the local aggregate. The change adds a **step**, not a job, so `tests/fixtures/pins/workflow-topology.json`'s **job-id sets stay unchanged** — that half of the pin is the unchanged control — while its `checkNames` entry gains exactly the one describe the check inventory adds to `tests/checks/ci-checks.test.ts`, because the chain is pinned as an exact string by five suites. The file is therefore an **Updated** pin, not a control, and is declared as such in §6.3 (`TC-SEATB-INV-003`).
- **No harness, no network, no credential:** the suites read committed documents and injected values; the store is a fixture store; no case reads the operator's real harness configuration or state.
- **Gate commands** are recorded with `TMPDIR=$PWD/tmp/tmpdir` (the repository's declared gate-environment precedent).

### 6.2 Isolation

Every mutation case creates a temporary workspace with `mkdtempSync` under `$PWD/tmp/tmpdir` and copies only the documents it needs (the harness configuration, the profile configuration, the agent directory, and the check source); it removes the workspace in a `finally` block. The live repository is never mutated by a test. The composed dispatch cases use the delivered scratch-checkout/scratch-state-root fixture shape (`tests/fixtures/dispatch/admission.ts`), with the operator's real `$HOME` never read or written.

### 6.3 Fixtures and test data

- **New fixture root `tests/fixtures/seat-binding/`** (data only, never `*.test.ts`, so nothing here is discovered as a suite):
  - `hostile-env.ts` — the hostile parent environment of `TC-SEATB-CONF-002`: the delivered four, the 25 product-family names with hostile values, **both legacy seat-family forms** (the 25 pre-rename in-grammar `OC_ADOS_AGENT_<TOKEN>_MODEL` names plus `OC_ADOS_MODEL_PROFILE`, and the bare `ADOS_*` names — DEC-18), the generic and provider-specific names, and the declared expected child key set. Every value is fabricated and unmistakable (`hostile/not-the-profile-model-<n>`).
  - `binding-set.ts` — the 25-entry expectation **computed** from `.jaiship/config.yaml` through the **narrowed binding seat resolution** of DEC-14 (seat → pacing-applied model; agent → derived name) over the **three-source roster** (the configuration's seats, every `agentOverrides` key and the injected sorted `.opencode/agent/` identity list, DEC-17), in ascending byte order of the agent identity, with the profile name and the fixed clock. No literal 25-name table.
  - `store.ts` — the observed-store fixtures for the four verdicts, the 70-group and 201-byte and canary variants, and the **non-roster agent group** (`general`) of `TC-SEATB-ADMIT-004`, built on the delivered `buildOpencodeStore` shapes; the privacy canary is reused from `build.ts`.
  - `config/` — the temp-configuration seeds: `partial-two-seat.yaml` (the refusal's given: two or more seats, one roster agent omitted, no override — `TC-SEATB-ADMIT-001`/`-002`), the override redirection (`coder → coder-premium`), the `envName` variant, the override-only agent, the single-seat profile, the empty `seats` map, the undeclared override target, the record carrying 32 entries plus `truncation {kept: 32, omitted: 8}` (`SEATS_MAX_ENTRIES` arm), the 26th-agent roster **with** its seat, and the **checkout-source seeds** of `TC-SEATB-ADMIT-004` (a 26th agent definition that no profile binds; a checkout with `editor.md` removed while both profiles declare its seat; the injected identity list in two insertion orders), and the two key-insertion-order variants used for the byte-identity assertions.
  - `mutants/` — the four drift documents of `TC-SEATB-INV-001` and the second discovered configuration of `TC-SEATB-INV-002`.
  - `golden/` — the new `dispatch status` seat block and the `lanes show` per-seat list goldens (machine and human).
  - `probe-env-prechange.json` — the committed pin of the delivered minimal probe environment (`TC-SEATB-ENV-003`).
  - `opencode-prechange.jsonc` — the pre-change harness configuration (`TC-SEATB-CONF-001`'s "nothing else changed" baseline).
- **Extended fixtures:** `tests/fixtures/harness/spawn-env.ts` (the hostile names and the recording accessor, beside the existing canaries) and `tests/fixtures/dispatch/admission.ts` (the binding-gate ports and their throwing counters).
- **Declared pin updates (seven, all `Updated`).** A path is listed here when the **content it pins moves because of this change**: the pin is edited as data in review, by exactly the delta named below, with nothing removed and nothing reordered, and no assertion weakened (`.ai/rules/testing-strategy.md`). A path whose pinned content does not move is an **unchanged control** (§4 above, and the list of fixtures re-run unchanged is below), and no path appears in both lists.
  - `tests/structure/inventory.json` — the source inventory the check and the contract suites read; gains exactly the new `packages/**` modules and their executable allowances (`TC-SEATB-INV-003`, step 4).
  - `tests/fixtures/events/state-additivity-baseline.json` — the state additivity baseline the new record kind extends; gains the three record-kind constants with nothing removed or changed (`TC-SEATB-INV-004`).
  - `tests/structure/dispatch-contract.test.ts` — **updated because it pins a field set the change extends**: its `:96-120` lane-record field set and optional predicate are asserted as an exact set, so the additive `seats[]` member (DM-4) moves them, and the pin gains exactly `seats` (GH-404/GH-413 precedent). It is not a control: an unchanged run of this suite after the change would mean the member was never written (`TC-SEATB-BIND-001` asserts the member's content; the pin's own verdict is the delivered suite's).
  - `tests/conformance/dispatch/dispatch-parity-lane-resume.test.ts` — **updated for the same reason**: its `:32-49` `ACTIVE_KEYS` and `TERMINAL_KEYS` pin the exact key set of the records the engine writes at acquisition and at the terminal classification; both gain exactly `seats`.
  - `tests/fixtures/dispatch/operator/contract-baseline.ts` — **updated for the same reason**: its `:48-65` `LANE_KEYS` inventory ("the delivered field set plus the GH-404 additive worktree context") gains exactly `seats`; the comparison that reads it, `tests/checks/operator-contract-invariance.test.ts:29`, stays an **unedited control** because it asserts the inventory equals the delivered field set.
  - `tests/fixtures/pins/workflow-topology.json` — **updated because the check chain is pinned by exact string**: its `checkNames` entry gains exactly the one describe the check inventory adds to `tests/checks/ci-checks.test.ts`, while its **job-id sets stay unchanged and remain the control** for "no job was added or removed" (`TC-SEATB-INV-003`, step 2).
  - `tests/fixtures/ports/v1-contract-inventory.json` — the contract-name inventory read by `tests/structure/port-contract-inventory.test.ts`; gains exactly the exported names the binding types add to `packages/core/src/contracts/dispatch.ts`, with the 56-module constant-and-type equality otherwise unmoved.
- **Delivered fixtures re-run unchanged as controls:** `tests/fixtures/queue/golden/lanes-{list,show}.{json,txt}` (their lanes carry no `providerProfile` and no nomination, which is what makes them the byte-identity controls), `tests/fixtures/dispatch/golden/summary.txt`, `tests/golden/status-*.txt`. None of them is edited, regenerated or re-pinned by this change.
- **Determinism:** every fixture is static data; the clock is injected; no case depends on directory-iteration order (the roster is ordered by ascending byte order of the agent identity before use, and the order is asserted, not assumed); no case reads the ambient environment.

### 6.4 Recorded verification commands

| Id | Command | Purpose |
|---|---|---|
| `V0` | `pnpm install --frozen-lockfile` | workspace precondition |
| `V1` | `bun test tests/structure/harness-seat-binding-config.test.ts tests/structure/harness-seat-binding-roster.test.ts` | the committed block, the names, the roster |
| `V2` | `bun test tests/behaviour/seat-binding-set.test.ts tests/behaviour/seat-binding-hostile-env.test.ts tests/behaviour/seat-binding-spawn-env.test.ts` plus the unedited control `bun test tests/behaviour/provider-policy-adoption.test.ts` | the binding set, the delivered-resolution control, the hostile fixture, the record-only seam |
| `V3` | `bun test tests/behaviour/seat-binding-admission.test.ts` | the refusal from a validated configuration, its discriminated outcomes and the single-seat arm |
| `V4` | `bun test tests/behaviour/seat-binding-pivot.test.ts tests/behaviour/seat-binding-status-basis.test.ts` | the pivot, the write moments, the basis |
| `V5` | `bun test tests/golden/dispatch-status-seats.test.ts tests/golden/lanes-seat-bounds.test.ts tests/golden/lanes-list.test.ts tests/golden/lanes-show.test.ts` | the surfaces and the byte-identical controls |
| `V6` | `bun test tests/checks` | the invariant mutations, the boundary, the privacy, the vocabulary, the evidence bounds, the inventory/topology/bindingness meta-tests |
| `V7` | `bun run scripts/checks/harness-seat-binding.ts` | the invariant on the delivered tree |
| `V8` | `pnpm check` | the aggregate gate — executed once by the lifecycle's `quality_gates` step (not from inside an automated case) |
| `V9` | `node -e` / `wc`-style inspection of the two evidence files | the manual records' presence and content (`TC-SEATB-VIEW-004` scans them programmatically) |
| `V10` | `bun test tests/structure/dispatch-contract.test.ts tests/conformance/dispatch/dispatch-parity-lane-resume.test.ts tests/checks/operator-contract-invariance.test.ts tests/structure/port-contract-inventory.test.ts` | the declared pin updates: the two lane field-set pins, the `LANE_KEYS` invariance control and the contract-name inventory |

Run the narrow suites while iterating (`V1`..`V7`, `V10`), then `V8` for final verification, per `.ai/rules/testing-strategy.md`.

## 7. Automation Plan and Implementation Mapping

| TC ID | Test file to create/update | Execution command | Mocking / notes | Status |
|---|---|---|---|---|
| TC-SEATB-BIND-001 | `tests/behaviour/seat-binding-set.test.ts` | `bun test tests/behaviour/seat-binding-set.test.ts` | Real configuration through the delivered parser; recording resolution counter; hostile parent `Proxy`; 25-row map computed, not transcribed; DM-5's agent-keyed build as a consumer; reversed-insertion-order byte comparison | To Implement |
| TC-SEATB-BIND-002 | `tests/behaviour/seat-binding-set.test.ts` | same | Temp profile with `agentOverrides` and `envName`; exact agent-keyed names; duplicate-name refusal | To Implement |
| TC-SEATB-BIND-003 | `tests/structure/harness-seat-binding-roster.test.ts` | `bun test tests/structure/harness-seat-binding-roster.test.ts` | Real configuration + `.opencode/agent/*.md` **injected as a sorted list**; three-source union (seats, override keys, checkout identities); zero filesystem reads in the resolution; ascending byte order asserted against two injection orders | To Implement |
| TC-SEATB-BIND-004 | `tests/behaviour/seat-binding-set.test.ts` + the **unedited** control `tests/behaviour/provider-policy-adoption.test.ts` | `bun test tests/behaviour/seat-binding-set.test.ts tests/behaviour/provider-policy-adoption.test.ts` | Delivered `targetSeatName`/selection paths pinned; `unbound` vs first-sorted-seat on one validated configuration; delivered `provider profile resolve --for-spawn` pin; per-spawn `pm` pin | To Implement |
| TC-SEATB-CONF-001 | `tests/structure/harness-seat-binding-config.test.ts` | `bun test tests/structure/harness-seat-binding-config.test.ts` | JSONC parse; pre-change fixture; "nothing else changed" deep-equal; invokes the invariant | To Implement |
| TC-SEATB-CONF-002 | `tests/behaviour/seat-binding-hostile-env.test.ts` + `tests/fixtures/seat-binding/hostile-env.ts` | `bun test tests/behaviour/seat-binding-hostile-env.test.ts` | Production builder; 29-key set equality; per-seat value + inequality; defect-present control | To Implement |
| TC-SEATB-CONF-003 | `tests/structure/harness-seat-binding-config.test.ts` | same as CONF-001 | Branding prefix through `resolveBrandIdentity`; 25 exact names; record-grammar acceptance | To Implement |
| TC-SEATB-ENV-001 | `tests/behaviour/seat-binding-spawn-env.test.ts` | `bun test tests/behaviour/seat-binding-spawn-env.test.ts` | Recording parent `Proxy` (`get`/`has` counted separately); no partial environment; derived declared set | To Implement |
| TC-SEATB-ENV-002 | `tests/behaviour/seat-binding-spawn-env.test.ts` | same | Four descriptors; `config.value.invalid` naming the field; throwing spawn/credential seams | To Implement |
| TC-SEATB-ENV-003 | `tests/behaviour/seat-binding-spawn-env.test.ts` | same | Capturing runner; pre-change probe-env pin; session-path non-vacuity control | To Implement |
| TC-SEATB-ENV-004 | `tests/structure/harness-environment-marker.test.ts` (update) + the derivation arm in `tests/behaviour/seat-binding-spawn-env.test.ts` | `bun test tests/structure/harness-environment-marker.test.ts tests/behaviour/seat-binding-spawn-env.test.ts` | Type-level construction table (delivered style) + one-derivation scan | Existing – Update |
| TC-SEATB-ADMIT-001 | `tests/behaviour/seat-binding-admission.test.ts` + `tests/fixtures/dispatch/admission.ts` (extend) + `tests/fixtures/seat-binding/config/partial-two-seat.yaml` | `bun test tests/behaviour/seat-binding-admission.test.ts` | Document parsed first, then the parsed profile through `nominate`; throwing lease/worktree/spawn/resume/publish/store seams with counters; state-root snapshot; ≤3 named seats + exact remainder; 64-char single-line values | To Implement |
| TC-SEATB-ADMIT-002 | `tests/behaviour/seat-binding-admission.test.ts` | same | Delivered profile validator over temp documents (acceptance asserted); `unbound` vs `targetSeatName` on one configuration; single-seat arm; complete-profile control | To Implement |
| TC-SEATB-ADMIT-003 | `tests/checks/seat-binding-vocabulary.test.ts` (new) + `tests/checks/error-table-sync.test.ts` (control) | `bun test tests/checks/seat-binding-vocabulary.test.ts` and `bun run scripts/checks/error-table-sync.ts` | Error-table set difference; remediation verbatim; envelope key set; exit projection | To Implement |
| TC-SEATB-ADMIT-004 | `tests/behaviour/seat-binding-admission.test.ts` + `tests/fixtures/seat-binding/config/` (checkout seeds) and `tests/fixtures/seat-binding/store.ts` (`general` group) | `bun test tests/behaviour/seat-binding-admission.test.ts` | Injected roster list; a checkout agent no profile binds refused by name (`25/26`); a definition removed but the seat kept (union); a non-roster agent not refused and recorded `unbound` by the pivot; zero-read arm on the injected list | To Implement |
| TC-SEATB-PIVOT-001 | `tests/behaviour/seat-binding-pivot.test.ts` + `tests/fixtures/seat-binding/store.ts` | `bun test tests/behaviour/seat-binding-pivot.test.ts` | Injected observed-store reader; delivered state store over a scratch root; frozen clock | To Implement |
| TC-SEATB-PIVOT-002 | `tests/behaviour/seat-binding-pivot.test.ts` | same | Three successive passes; record-count and fold assertions | To Implement |
| TC-SEATB-PIVOT-003 | `tests/behaviour/seat-binding-pivot.test.ts` | same | Table-driven verdict fixture (7 rows); variant and case-sensitivity arms | To Implement |
| TC-SEATB-PIVOT-004 | `tests/behaviour/seat-binding-pivot.test.ts` | same | `buildCorruptStore`; throwing reader; zero-group variant; "no match on failure" | To Implement |
| TC-SEATB-PIVOT-005 | `tests/behaviour/seat-binding-pivot.test.ts` | same | Counting reader and append counter; six lane scenarios including one standing-park resume and one invocation carrying a restart and a resume; **injected** `lane.restart-budget` (3 and 5) and **injected** resume count, so the lane total is `budget + resumes + 1` computed from the tuple, never a constant | To Implement |
| TC-SEATB-PIVOT-006 | `tests/checks/seat-binding-evidence-bounds.test.ts` | `bun test tests/checks/seat-binding-evidence-bounds.test.ts` | Contract constants read, not transcribed; 70-group / 201-byte / canary fixtures; recording SQL seam proving one statement against `session`, none against a message table, and the adapter's delivered capture unchanged; malformed-record classification | To Implement |
| TC-SEATB-PIVOT-007 | `tests/behaviour/seat-binding-pivot.test.ts` | same | Recorded pass vs live projection over one fixture; state snapshot; mid-lane flip | To Implement |
| TC-SEATB-VIEW-001 | `tests/golden/dispatch-status-seats.test.ts` + `tests/fixtures/seat-binding/golden/` | `bun test tests/golden/dispatch-status-seats.test.ts` | Injected store read; new golden pair; `kept = 32` / `omitted = 8` on a 40-agent roster; delivered status goldens re-run unchanged | To Implement |
| TC-SEATB-VIEW-002 | `tests/behaviour/seat-binding-status-basis.test.ts` | `bun test tests/behaviour/seat-binding-status-basis.test.ts` | Three lane records; throwing store-write seam; state snapshot | To Implement |
| TC-SEATB-VIEW-003 | `tests/golden/lanes-seat-bounds.test.ts` | `bun test tests/golden/lanes-seat-bounds.test.ts` | Committed lanes goldens byte-compared; `seatBounds` has no array member; `kept = 32` / `omitted = 8` carried from the record's own `truncation`; 30-lane bounded population; delivered `lanes-*` suites as controls | To Implement |
| TC-SEATB-VIEW-004 | `tests/checks/seat-binding-privacy.test.ts` | `bun test tests/checks/seat-binding-privacy.test.ts` | Canaries in store rows; closed payload key set; evidence-file scan; five-class non-vacuity control | To Implement |
| TC-SEATB-INV-001 | `tests/checks/harness-seat-binding-invariant.test.ts` + `scripts/checks/harness-seat-binding.ts` | `bun test tests/checks/harness-seat-binding-invariant.test.ts` and `bun run scripts/checks/harness-seat-binding.ts` | Temp-tree mutants, with m2 the in-grammar `OC_ADOS_AGENT_CODER_MODEL` and m2b the bare form; named agent + mismatch class; vacuous-tree failure; offline assertion, no wall-clock assertion | To Implement |
| TC-SEATB-INV-002 | `tests/checks/harness-seat-binding-invariant.test.ts` | same | Declared discovered-configuration set; second document; copilot template exclusion; roster growth; the omitted-agent case (a 26th definition with no seat) reported by name | To Implement |
| TC-SEATB-INV-003 | `tests/checks/ci-checks.test.ts`, `tests/checks/ci-wiring.test.ts`, `tests/checks/privacy-ci-wiring.test.ts`, `tests/checks/license-ci-binding.test.ts`, `tests/checks/milestone-gate.test.ts` (update — the five exact-string chain pins), `tests/fixtures/pins/workflow-topology.json` (`checkNames` only — update), `tests/structure/content-inventory.test.ts` + `tests/structure/inventory.json` (update), `tests/structure/port-contract-inventory.test.ts` + `tests/fixtures/ports/v1-contract-inventory.json` (update) | `bun test tests/checks tests/structure/content-inventory.test.ts tests/structure/port-contract-inventory.test.ts` and `pnpm check` | Sequence equality after removing the new element; **job-set** equality via the pin (its `checkNames` entry moves by exactly one; the job ids do not); bindingness mutant; inventory and contract-name set differences | Existing – Update |
| TC-SEATB-INV-004 | `tests/structure/event-state-additivity.test.ts` + `tests/fixtures/events/state-additivity-baseline.json` (update) | `bun test tests/structure/event-state-additivity.test.ts` | Three-constant additions-only set difference; schema version pin; no-migration assertion | Existing – Update |
| TC-SEATB-BOUND-001 | `tests/checks/seat-binding-boundary.test.ts` | `bun test tests/checks/seat-binding-boundary.test.ts` | Armed recording/throwing seams; forbidden-import and call-site scan; exactly one reader added beyond the delivered capture and it is the four-column projection; planted-call control arm | To Implement |
| TC-SEATB-EVID-001 | `substitution-probe.md` in this change folder | manual; the file is scanned by `bun test tests/checks/seat-binding-privacy.test.ts` | Installed harness on the reference host; no account figure; §1 verdict and, on a substitution FAIL, §2 recorded before any carrier edit; a precedence FAIL stops delivery and moves nothing | Manual Only |
| TC-SEATB-EVID-002 | `reference-host-pivot.md` in this change folder | manual; the file is scanned by `bun test tests/checks/seat-binding-privacy.test.ts` | One **pre-change** lane read through the delivered pivot; every group classified once and correctly (any of the four verdicts); seat-to-model mapping only; basis and counts; clause (b) recorded as a post-merge obligation, not a result | Manual Only |

**Declared pin updates — `Updated`, one row per path, and no path here is also a control (§6.3 states each delta).** These are edits to delivered pins, not new coverage: each gains exactly the named delta, removes nothing and reorders nothing, and the suite that reads it either moves with it or stays an unedited control as stated.

| Path | What moves | Why it is not a control | Case that depends on it / where its verdict is asserted | Status |
|---|---|---|---|---|
| `tests/structure/dispatch-contract.test.ts` | The `:96-120` lane-record field set and optional predicate gain exactly `seats` (DM-4) | It pins a field set the change extends, so an unchanged run would mean the member was never written | `TC-SEATB-BIND-001` (the `seats[]` payload is consumer 1 of the one binding set); the pin's own verdict is the delivered suite's | Existing – Update |
| `tests/conformance/dispatch/dispatch-parity-lane-resume.test.ts` | `:32-49` `ACTIVE_KEYS` and `TERMINAL_KEYS` gain exactly `seats` | Same reason: the keys of the records the engine writes are pinned exactly | `TC-SEATB-BIND-001`, `TC-SEATB-PIVOT-001` (the lane record the pivot reads carries the member) | Existing – Update |
| `tests/fixtures/dispatch/operator/contract-baseline.ts` | `:48-65` `LANE_KEYS` gains exactly `seats` | Same reason: the inventory enumerates the delivered field set | `tests/checks/operator-contract-invariance.test.ts:29` compares it and stays an **unedited control**; `TC-SEATB-BIND-001` | Existing – Update |
| `tests/fixtures/pins/workflow-topology.json` | The `checkNames` entry gains exactly the one new describe; **job-id sets unchanged** | The check chain is pinned as an exact string by five suites, so the pin's own content moves with the inventory | `TC-SEATB-INV-003` step 2: the `checkNames` delta is asserted and the job-id sets stay the control | Existing – Update |
| `tests/structure/inventory.json` | Gains exactly the new `packages/**` modules and their executable allowances | The source inventory is read by the check and the contract suites | `TC-SEATB-INV-003` step 4 | Existing – Update |
| `tests/fixtures/ports/v1-contract-inventory.json` | Gains exactly the exported contract names the binding types add | The 56-module constant-and-type equality it feeds is exact | `TC-SEATB-INV-003` step 4 (contract-name set difference) | Existing – Update |
| `tests/fixtures/events/state-additivity-baseline.json` | Gains exactly the three record-kind constants; nothing removed or changed | The baseline is the pinned constant set the new record kind extends | `TC-SEATB-INV-004` | Existing – Update |

**Production artifacts this plan assumes (per spec §16):** `scripts/checks/harness-seat-binding.ts`; the additive `valueFrom: "record"` marker in `packages/core/src/contracts/harness.ts`; the **agent-keyed** environment-record build in `packages/core/src/provider/profile-env-record.ts` (DM-5 — one `set` entry per roster agent from the binding set, the delivered seat-keyed entry kept for a non-roster seat, and the standalone command's delivered output unchanged) and the derived declared entries in the spawn-environment descriptor; the binding-set resolver, its **narrowed** seat resolution (DEC-14), its **roster union** over the configuration's seats, every `agentOverrides` key and the **injected sorted checkout identity list** (DEC-17), and its admission port in `packages/core/src/app/dispatch.ts`, with `targetSeatName` left as delivered; the **additive identity-only projection** in `packages/adapters/src/harness/telemetry-opencode.ts` (session `id`, `parent_id`, `agent`, `model`; no message-row read; the delivered capture untouched, DEC-16); the three record-kind constants in `packages/core/src/contracts/dispatch.ts`; the additive `seats` (32 entries) / `seatVerification` (64 entries) / `seatBounds` (no array member) members in `packages/cli/src/commands/{dispatch,lanes}.ts` and `packages/core/src/domain/{status,queue-lanes}.ts`; the binding block in `.opencode/opencode.jsonc`; the gate entry in `package.json` and the step in `.github/workflows/ci.yml`; **the seven declared pin updates** (`tests/structure/inventory.json`, `tests/fixtures/events/state-additivity-baseline.json`, `tests/structure/dispatch-contract.test.ts`, `tests/conformance/dispatch/dispatch-parity-lane-resume.test.ts`, `tests/fixtures/dispatch/operator/contract-baseline.ts`, `tests/fixtures/pins/workflow-topology.json`, `tests/fixtures/ports/v1-contract-inventory.json`); and every new source module added to the inventory.

## 8. Risks, Assumptions, and Open Questions

### 8.1 Risks

- **The narrowing leaks into the delivered selection paths, changing behaviour nobody asked to change (DEC-14).** The binding resolution and the delivered `targetSeatName` are two rules that must stay apart: the binding reads override → exactly-named seat → a single-seat profile's only seat → none, while `targetSeatName` keeps its unconditional first-sorted fallback for the vision gate and the per-seat substitution re-check. Mitigation: `TC-SEATB-BIND-004` pins the delivered behaviour against the unedited `provider-policy-adoption.test.ts` control (its agent-less `DENIED TRAP` arm) and against the delivered `provider profile resolve --for-spawn` and per-spawn `pm` pins; `TC-SEATB-ADMIT-002` asserts the two outcomes on one validated configuration; `TC-SEATB-BIND-001` states that on the committed configuration the two rules agree. RSK-10's regression surface is admission only.
- **The AC-F5-4 evidence degenerates into a verdict check or into a claim the change cannot keep (RSK-8, DEC-15).** A pre-change lane ran without the binding, so an oracle that demanded `matched` could only pass on a shell-produced match, and an artifact that reports the ticket's match satisfied would let `dod_check` pass on an unmet criterion. Mitigation: `TC-SEATB-EVID-002` asserts the **correctness of the classification** of every recorded group (any of the four verdicts correct, a relabel or an omission failing), and records clause (b) as a **post-merge obligation** that no artifact claims satisfied — the two-form hedge ("matches or diverges", "an existing lane or the first post-merge lane") is removed from the plan, the case and its oracle.
- **The roster reads N−1 of N−1 and the omission it must catch removes itself from view (RSK-10, RSK-11, DEC-17).** A roster from the configuration alone cannot see an agent definition that no profile binds, and the gate then admits. Mitigation: `TC-SEATB-BIND-003` makes the checkout identities an injected third source and asserts the resolution reads no filesystem; `TC-SEATB-ADMIT-004` drives the total-omission arm and states that a configuration-only roster would read 25 of 25 while the widened one reads 25 of 26; the residual for an agent in **no** checkout definition is stated as detection only (`unbound`), never prevention.
- **The legacy class matches only the bare prefix, so a binding naming the in-grammar form passes both the criterion and the check (DEC-18).** Mitigation: `TC-SEATB-INV-001` plants m2 as `{env:OC_ADOS_AGENT_CODER_MODEL}` and m2b as the bare form, both required to report `legacy-variable-name`; `TC-SEATB-CONF-001` step 5 and `TC-SEATB-CONF-002` assert zero references and the hostile parent carries the 25 pre-rename names (`LEGACY-TP`).
- **The pivot reads spend or content by reusing the delivered extractor (DEC-16).** The delivered capture selects `cost` and every `tokens_*` column and reads message rows, so "identity columns only" was not achievable by reuse. Mitigation: `TC-SEATB-PIVOT-006` asserts the projection's four-column set, the absence of any `message`/`session_message` read and the untouched delivered capture; `TC-SEATB-BOUND-001` asserts exactly one reader was added and no second projection exists.
- **The hostile fixture passes for the wrong reason.** A child environment could look right because the descriptor happened to declare the right names while the values came from the parent. Mitigation: `TC-SEATB-CONF-002` asserts value equality **and** inequality against the hostile value, counts parent reads at zero, and includes the defect-present control that builds the same child through the delivered record-over-parent seam and must fail.
- **A zero-read claim is proven by a stub that never records.** Mitigation: every recording seam has a planted-call control arm that must make its own assertions fail (`READ-TP`, `NOEMPTY-TP`); `TC-SEATB-BOUND-001` step 5 and `TC-SEATB-VIEW-004` step 5 are those arms.
- **The invariant is green because it examines nothing.** Mitigation: the check reports the roster size and the discovered-configuration count, and `TC-SEATB-INV-001` step 5 requires a zero-configuration tree to fail; `TC-SEATB-INV-002` requires a second discovered configuration to fail, the copilot template not to be reported, and an agent definition no profile binds to be reported by name, so the examined set is proven by discrimination in both directions.
- **The second discovered configuration is matched by a glob, so the copilot template is reported and the gate is unusable.** Mitigation: `TC-SEATB-INV-002` asserts the declared set, asserts the copilot template produces no finding, and fails a glob.
- **The record duplicates a divergence on every pass.** Mitigation: `TC-SEATB-PIVOT-002` asserts the record count across four passes and the fold's per-identity uniqueness, and `TC-SEATB-PIVOT-005` asserts one record per pass at most.
- **An unreadable store is projected as a clean result.** Mitigation: `TC-SEATB-PIVOT-004` asserts both the zero-record behaviour and the surface's absence, and explicitly fails a `diverged: 0` "all matched" projection.
- **The read surfaces' additive members break a delivered golden.** Mitigation: `TC-SEATB-VIEW-003` compares the committed `lanes` and `status` goldens byte-for-byte for a member-less lane, and `TC-SEATB-VIEW-001` asserts the new key set is exactly DM-8's.
- **An account figure leaks into the record, a surface or the evidence.** Mitigation: `TC-SEATB-PIVOT-006` asserts the declared identity-only projection's four-column set, the absence of any message-row read, the untouched delivered capture and a canary sweep, and `TC-SEATB-VIEW-004` scans all four surfaces plus the two evidence files with a five-class planted control.
- **The additions-only gate discipline is satisfied by reordering.** Mitigation: `TC-SEATB-INV-003` removes the new element and deep-equals the remaining sequence against the committed pre-change literal, and asserts the job sets from the pin.
- **A specification-declared constant is mistaken for a delivered one.** The 3-seat summary bound, the 32-entry list bound and the **64-entry verification bound** have **no delivered counterpart before this change** — the last is EVT-1's own declared bound, delivered by this change rather than read from the tree — so a suite that reads a tree constant for it today would fail or, worse, silently adopt a different number. Mitigation: `SPECNUM-TP` (§3.5) declares all three as oracle values asserted from the specification (naming the clause on failure), while the one bound that **is** delivered — `PROFILE_SUMMARY_MAX_CHARS = 64` — is read from the tree and not transcribed (`TC-SEATB-ADMIT-001`, `TC-SEATB-PIVOT-006`).
- **A permanent suite asserts a diff against a moving base.** Mitigation: no case does; the "only these files changed" and "nothing outside the declared set" statements are review and pre-PR gates (`GAP-T1`, §1.2).
- **Test brittleness from absolute counts.** Mitigation: counts are asserted only where the specification fixes them (25 roster agents, 29 child keys, 64 entries, 3 named seats, 32 surface entries) or against a value carried by the record itself (the `lanes show` truncation) or by equality with a computed set; growth-sensitive populations (lanes, roster) are asserted as relations and set differences, and the lane-level verification total is **derived** from the **injected** restart budget plus the **injected** standing-park resume count plus the terminal classification, never asserted as a constant (`.ai/rules/testing-strategy.md`).

### 8.2 Assumptions

- The spec **v1.3** is the truth; `chg-GH-422-plan.yaml` (phase 4) declares phases and suite ownership and is not restated here. Its revision is read at the revision current at the delivered commit, never a hardcoded number.
- The roster is the **union of three sources** — the configuration's declared seats, every `agentOverrides` key, and the agent definitions present in the checkout, the last injected as a sorted deterministic list so the resolution reads no filesystem (DM-10, DEC-17) — ordered by **ascending byte order of the agent identity**; today all three coincide at the 25 agents in `.opencode/agent/` and the 25 seats each profile declares (A-5), and the parity and order assertions are what keep that true. An agent in no checkout definition is outside the roster and is only detected as `unbound` (RSK-11).
- The **binding seat resolution** is a separate rule from the delivered `targetSeatName` (DEC-14): the binding narrows, the delivered selection paths do not. All suites drive the production functions; no case re-implements either rule.
- **TDR-0081** stands at status `Proposed` as an authored record, its owner acceptance recorded at this change's pull-request review; its scoped supersession of TDR-0040 C-2's two clauses is what permits `TC-SEATB-CONF-001`'s committed document and `TC-SEATB-ENV-001`'s record-only allowlist widening, and C-1/C-3/C-5/C-6 plus TDR-0054 are consumed unchanged.
- The delivered `data-v1` record, the delivered deny-by-default builder, the delivered observed-store contract (read through the change's one additive identity-only projection, DEC-16), the delivered state layer (fenced append with a verified re-read) and the delivered `dispatch status`/`lanes` projections are the seams this plan drives; no case re-implements them.
- The delivered `.opencode/opencode.jsonc` is JSONC with comments, and the repository's committed configuration-document load path parses it; if the delivery adds a JSONC reader, `TC-SEATB-CONF-001` uses the production one, not a test-local stripper.
- The harness's own discovered-configuration names are declared in one place in the invariant (a list, not a glob), and `.opencode/opencode-github-copilot.jsonc` is outside it (NG-11, DEC-13).
- `tests/contract/` does not exist in this repository, and contract-shaped assertions belong to `tests/structure/**` (contract suites) and `tests/conformance/**` (classification) — declared in `GAP-T2`, not silently substituted.
- The two evidence files (`substitution-probe.md`, `reference-host-pivot.md`) are committed in this change folder and scanned by `TC-SEATB-VIEW-004`; the manual cases' outcomes are recorded, never inferred. The first file carries its §2 (agent-definition frontmatter probe) only on a substitution FAIL, written before any carrier edit; a precedence FAIL moves no carrier and ends in *delivery stops and reports*. The second file's clause (a) classification is judged for correctness, and it records clause (b) as a post-merge obligation — its absence is not a failure of this change.
- The delivered commit is the verification point; no case asserts a diff against a moving base.

### 8.3 Open Questions (four closed by spec v1.1, four by spec v1.2, all re-affirmed unchanged at spec v1.3)

| ID | Question carried by the plan | Status in the specification | Where it now lives in this plan |
|---|---|---|---|
| **OQ-TP-1** | Is the unbound-seat condition reachable at all? Under the delivered `targetSeatName` (first sorted seat, unconditionally) every validated non-empty profile binds every roster agent, while RSK-10 and AC-F4-1 presuppose a subset profile is refused. | **Resolved by DEC-14**: the **binding** resolution narrows (override → exactly-named seat → a single-seat profile's only seat → none) and the delivered `targetSeatName` is unchanged on the delivered selection paths. The refusal's given is therefore a validated two-or-more-seat profile that omits a roster agent. | `TC-SEATB-ADMIT-001` (the refusal from a parsed document), `TC-SEATB-ADMIT-002` (the acceptance and the two discriminated outcomes), `TC-SEATB-BIND-004` (the delivered rule pinned against the unedited `provider-policy-adoption.test.ts` control). |
| **OQ-TP-2** | Which order does the pinned summary use for `unbound:` — configuration declaration order or sorted agent identities? | **Resolved by DM-10**: **ascending byte order of the agent identity** (UTF-8 code-unit order, the delivered `Object.keys(seats).sort()`), for DM-3, DM-4, DM-7, DM-8, DM-9 and the refusal's seat list. | `ORDER-TP` (§3.5); asserted in `ADMIT-001`, `BIND-001`, `BIND-003`, `PIVOT-001`, `PIVOT-002`, `PIVOT-003`, `PIVOT-006`, `VIEW-001`, `VIEW-003`. |
| **OQ-TP-3** | What is the numeric bound on `error.summary`, and what are the entry/line bounds on `seats`, `seatVerification` and `seatBounds`? | **Resolved by NFR-5**: at most **3** named unbound seats with an exact ` +<n> more` and values at `PROFILE_SUMMARY_MAX_CHARS = 64`; `SEATS_MAX_ENTRIES = 32` on `seats` and the `lanes show` list (`kept = 32`, `omitted = roster - 32`); at most **64** `seatVerification` entries (EVT-1); `seatBounds` has no array member, so no truncation. | `SPECNUM-TP` (§3.5); asserted in `ADMIT-001`, `VIEW-001`, `VIEW-003`, `PIVOT-006`. |
| **OQ-TP-6** | NFR-4 stated a fixed per-invocation pass cap while F-5 names **every** later acquisition as a write moment, with a shipped `lane.restart-budget` of `3`. | **Resolved by NFR-4 stated as the per-moment guarantee it is, with totals derived**: at most one bounded read and one pass per qualifying write moment, at most one record per pass, append-on-change; every lane total is a **derived** fact — the injected restart budget plus the injected count of resumes after a standing park (a qualifying moment that is not a restart) plus the one terminal classification (`budget + resumes + 1`) — and the per-invocation constant is **deleted** (spec v1.3), so no constant is asserted anywhere. | `TC-SEATB-PIVOT-005` (six scenarios, two injected budgets, an injected resume count and one invocation holding a restart and a resume), `TC-SEATB-PIVOT-002` (append-on-change). |

| **OQ-TP-7** | How is the ticket's "matches the nominated profile, seat for seat" evidenced when no lane can run under this change pre-merge (AC-F5-4, RSK-8)? | **Resolved by DEC-15** (PM ruling R6, non-interactive): clause (a), in change and gated, the delivered pivot must correctly **classify** a pre-change lane's recorded groups and record that read on the pull request as a seat-to-model mapping and per-verdict counts; clause (b), the ticket's match, is a **post-merge obligation** discharged by the first lane dispatched after merge and read back on the ticket. No two-form alternative survives. | `TC-SEATB-EVID-002` (the gated classification, steps 1–6, and the recorded obligation, step 7), `CLASSIFY-TP` (§3.5). |
| **OQ-TP-8** | How can the pivot read the observed store without selecting spend, when the delivered extractor selects `cost` and every `tokens_*` column and reads message rows (B-2, A-7, NFR-5)? | **Resolved by DEC-16**: the change adds one **declared identity-only projection** inside `packages/adapters/src/harness/telemetry-opencode.ts` — session `id`, `parent_id`, `agent`, `model`, no message-row read — and leaves the delivered capture untouched. | `TC-SEATB-PIVOT-006` step 4, `TC-SEATB-BOUND-001` step 4, §1, §4.3, §8.1. |
| **OQ-TP-9** | Can a configuration that omits an agent from **every** profile be refused, or does it read N−1 of N−1 and admit (M-4)? | **Resolved by DEC-17**: the roster's third source is the checkout's agent definitions, injected as a sorted deterministic input, so an agent definition no profile binds is refused by name; an agent in no checkout definition is detected `unbound` and never prevented (RSK-11). | `TC-SEATB-BIND-003`, `TC-SEATB-ADMIT-004`, `TC-SEATB-INV-002` step 5, `TC-SEATB-PIVOT-003`. |
| **OQ-TP-10** | What exactly is the "legacy" seat family a binding must not name (M-5)? | **Resolved by DEC-18**: **two** forms — the pre-rename brand inside the same grammar (`OC_ADOS_AGENT_<TOKEN>_MODEL`, `OC_ADOS_MODEL_PROFILE`) and the bare `ADOS_*` family; the invariant and the hostile fixture plant and match both. | `TC-SEATB-CONF-001` step 5, `TC-SEATB-CONF-002`, `TC-SEATB-INV-001` (m2/m2b), `LEGACY-TP`. |

No question remains open and none blocks a case: every case is writable and runnable today, and each closed question leaves a named assertion that fails loudly if an implementation departs from the resolution recorded above. Nothing in this section asks `@spec-writer`, `@pm` or the owner for an answer.

## 9. Plan Revision Log

| Version | Date | Author | Changes |
|---|---|---|---|
| 1.0 | 2026-12-01 | @test-plan-writer | Initial test plan derived from spec v1.0: **31 cases** covering all **18** ACs, F-1..F-7, DM-1..DM-10, EVT-1 and NFR-1..NFR-8; nine case blocks (`BIND`, `CONF`, `ENV`, `ADMIT`, `PIVOT`, `VIEW`, `INV`, `BOUND`, `EVID`); the hostile-environment fixture of Appendix C made concrete with the defect-present control; the pinned summary grammar with ordering, insertion-order independence and counted truncation; the record-only seam with the parent-never-read proof and the derived-declared-set control; the four verdicts with the exact normalisation table; the byte-identical read surfaces; the invariant's four drifts and the second discovered configuration with a declared (non-glob) set; the additive record-kind pin; the boundary scan; two `manual` evidence cases with exact oracles; and four declared open questions (OQ-TP-1, -2, -3, -6) with the plan's position stated for each. |
| 1.1 | 2026-12-01 | @test-plan-writer | **Revision against spec v1.1** (own review findings applied; no test executed). **B1/DEC-14 — the binding seat resolution is narrowed**: `TC-SEATB-ADMIT-001` was rewritten to build the refusal's *given* **for real** — a configuration document that declares two or more seats and omits one roster agent, parsed by the delivered parser and driven through admission — replacing the hand-built port fixture; `TC-SEATB-ADMIT-002` was rewritten as the separate acceptance case (the parser accepts the partial profile; the same configuration reads `unbound` on the binding resolution and the first sorted seat on the delivered rule; the single-seat fallback arm; the complete-profile control); **`TC-SEATB-BIND-004` was added** (32 cases) to pin the delivered `targetSeatName`, the delivered selection paths, `provider profile resolve --for-spawn` and the per-spawn `pm` binding as unchanged, citing the unedited `provider-policy-adoption.test.ts` `DENIED TRAP` arm (lines 872-878) and stating that a vision-gate case with a caller-named agent lacking its own seat asserts delivered behaviour. **M1/NFR-4 — the per-moment guarantee**: `TC-SEATB-PIVOT-005` now asserts at most one read and one pass per qualifying moment, at most one record per pass and append-on-change, and derives the lane total from an **injected** `lane.restart-budget` plus the terminal classification (`4` with the shipped `3`, `6` with an injected `5`); the fixed "at most 2 per lane" assertion is gone. **M2/DM-10 — roster order**: ascending byte order of the agent identity is asserted in the refusal's seat list, the EVT-1 entries and every member ordering, with byte-identical output across two configurations whose keys are inserted in different orders (`BIND-001`, `BIND-003`, `ADMIT-001`, `PIVOT-001`, `PIVOT-002`, `PIVOT-003`, `PIVOT-006`, `VIEW-001`, `VIEW-003`). **M3 — the stated numeric bounds**: at most 3 named unbound seats with an exact ` +<n> more` and values single-lined at `PROFILE_SUMMARY_MAX_CHARS = 64`; `SEATS_MAX_ENTRIES = 32` on `seats` and the `lanes show` list with `kept = 32` and `omitted = roster - 32`; at most 64 `seatVerification` entries reusing EVT-1; `seatBounds` with no array member and no truncation; `SPECNUM-TP` declares the 3-seat and 32-entry constants as specification-declared with no delivered counterpart. **M4 — TDR-0081**: consumed as an authored `Proposed` record beside TDR-0040 and TDR-0054, with the TDR-0040 clauses still in force (C-1, C-3, C-5, C-6) named in §2 and in the cases that depend on them. **Delivery facts**: DM-5's agent-keyed environment-record build is stated as part of the work in §1.1, §3.2, `BIND-001`/`BIND-002`/`BIND-004` and §7, and `tests/structure/inventory.json` plus `tests/fixtures/events/state-additivity-baseline.json` are declared pin updates in §2, §3.4, §6.3 and §7. The four v1.0 open questions are recorded as closed in §8.3; `GAP-T5` is retired. |
| 1.2 | 2026-12-01 | @test-plan-writer | **Correction of one cross-artifact contradiction with `chg-GH-422-plan.yaml` phase 7 (no test executed; no case id, oracle, negative control or automation level changed; coverage stays 18/18 ACs over 32 cases).** **C1 — pinned content that moves is `Updated`, not a control**: `tests/structure/dispatch-contract.test.ts`, `tests/conformance/dispatch/dispatch-parity-lane-resume.test.ts` and `tests/fixtures/dispatch/operator/contract-baseline.ts` were classified as unchanged controls, but each pins the exact lane-record field set the additive `seats[]` member (DM-4) extends — `:96-120` field set and optional predicate, `:32-49` `ACTIVE_KEYS`/`TERMINAL_KEYS`, `:48-65` `LANE_KEYS` — so all three are reclassified **Updated** with the declared delta stated (exactly `seats`, nothing removed or reordered). `tests/checks/operator-contract-invariance.test.ts:29`, which reads the updated `LANE_KEYS` inventory, is recorded as the **unedited control** whose assertion does not move, so the two labels are never applied to one path. **C2 — the declared pin-update list is completed**: `tests/fixtures/pins/workflow-topology.json` moves from the unchanged-control list to **Updated**, because the check chain is pinned as an exact string by five suites and its `checkNames` entry gains exactly one entry while its **job-id sets stay the unchanged control**; `tests/fixtures/ports/v1-contract-inventory.json` is added as a seventh `Updated` pin (the plan's contract-name delta); the previously declared `tests/structure/inventory.json` and `tests/fixtures/events/state-additivity-baseline.json` stay declared. §1 states the rule, §2, §3.4, §4 (including a new conformance bullet), §4.1 rule 7, §6.1, §6.3 (a per-path list with each delta), §6.4 (`V10`) and §7 (a per-path table with the owning case) now agree with the plan, and the aggregate `check`-chain re-pin is recorded as five suites (`ci-checks`, `ci-wiring`, `privacy-ci-wiring`, `license-ci-binding`, `milestone-gate`) rather than two. |
| 1.3 | 2026-12-01 | @test-plan-writer | **Revision against spec v1.2 and the Definition-of-Ready iteration-1 findings (no test executed; every case id preserved, every negative control kept, coverage stays 18/18 ACs over 33 cases).** **B-1 / DEC-15 closed:** `TC-SEATB-EVID-002` is rewritten as the two clauses the spec states — clause (a), in change and gated, the pivot must correctly **classify** a pre-change lane's recorded groups against the nominated profile and record that read on the pull request as the seat-to-model mapping and per-verdict counts; the oracle asserts **correctness of the classification for the recorded facts**, never `verdict == matched`, and fails on an omitted group, a relabelled verdict or a resolved-at-read set reported as recorded — and clause (b), the ticket's seat-for-seat match, recorded as an explicit **not-claimed-at-the-delivered-commit** post-merge obligation with its evidence form named (step 7). The "matches or diverges"/"an existing lane or the first post-merge lane" hedge is deleted everywhere the plan carried it, and AC-F5-4's row now states the split. A new `CLASSIFY-TP` basis declares the oracle. **B-2 / DEC-16 closed:** `TC-SEATB-PIVOT-006` step 4 and `TC-SEATB-BOUND-001` step 4 are rewritten around the adapter's **additive identity-only projection** — exactly the session table's `id`, `parent_id`, `agent` and `model`, zero `message`/`session_message` reads, zero `cost` and `tokens_*` columns — with the delivered capture asserted **untouched**; every "identity columns only" oracle the delivered reader cannot satisfy is replaced, and §1, §2, §3.2/§3.3, §4, §4.3, §8 and §8.1 follow. **M-4 / DEC-17 closed:** `TC-SEATB-BIND-003` now computes the roster as the union of the configuration's seats, every `agentOverrides` key and the checkout's agent definitions injected as a sorted deterministic input (with a zero-filesystem-read arm), and a **new case `TC-SEATB-ADMIT-004`** is added: an agent definition present in the checkout that no profile binds is **refused at admission** naming the seat/profile (the total-omission `25/26` arm closes the N−1/N−1 hole) and an agent absent from every checkout definition is not in the roster and is **detected as `unbound`** by the pivot, never prevented (RSK-11). `ADMIT-001`/`-002` are extended (the checkout arm is cross-referenced; `ADMIT-002` keeps the two-or-more-seat partial-profile reachability case) and `INV-002` gains the omitted-agent case. **M-5 / DEC-18 closed:** the legacy seat family is both forms everywhere — `TC-SEATB-CONF-001` step 5 asserts zero references to the pre-rename in-grammar family and the bare prefix, `TC-SEATB-CONF-002` plants the 25 old-brand `OC_ADOS_AGENT_<TOKEN>_MODEL` names plus `OC_ADOS_MODEL_PROFILE` beside the bare `ADOS_*` names, `TC-SEATB-INV-001`'s m2 becomes `{env:OC_ADOS_AGENT_CODER_MODEL}` with the bare form as m2b (both must report `legacy-variable-name`), and a `LEGACY-TP` basis is added. **M-7 closed:** the 65-character seat name is no longer an admission arm — the delivery parser refuses names over `PROFILE_NAME_MAX_LENGTH = 64` at load, so the 64-character arm is driven **directly on the summary builder** and the parser's refusal of a 65-character name is asserted as a **discrimination** (`ADMIT-001` step 4, `ADMIT-002` step 1); `SPECNUM-TP` reclassifies the 64-entry verification bound as **spec-declared with EVT-1**, not a delivered constant, leaving the 64-character summary bound as the delivered one. **Minors:** m-9 — `TC-SEATB-INV-003` step 6 now names the aggregate gate as the lifecycle `quality_gates` execution rather than a step inside an automated `checks` case, and `TC-SEATB-INV-001` step 4 drops the elapsed-time assertion (the plan forbids wall-clock assertions); m-11 — `TC-SEATB-VIEW-003`'s lane carries **32 entries plus `truncation {kept: 32, omitted: 8}`** (the DM-4 record bound) instead of a 40-entry record, and the surface renders the record's own truncation; m-16 — the delivered export is named `parseProfileConfiguration`, not `parseProfile`, in `ADMIT-001`/`ADMIT-002` and §2. **Front matter:** version `1.3`, `change_spec` pinned to spec **v1.2**, and `implementation_plan` now refers to *the revision current at the commit* rather than a hardcoded plan version (the plan is v1.2 and may move again). §8.3 gains OQ-TP-7..OQ-TP-10 and §8.1 gains the corresponding risk rows. **Spec-v1.2 NFR-4 alignment:** `TC-SEATB-PIVOT-005` gains a standing-park resume scenario and its lane-level total becomes `budget + resumes + 1` (still never a constant), so the case matches NFR-4's restated qualifying moments rather than an oracle that would be false for a resumed lane. |
| 1.4 | 2026-12-01 | @test-plan-writer | **Revision against spec v1.3 and three targeted corrections (no test executed; every case id preserved, every negative control kept, coverage stays 18/18 ACs over 33 cases; no case added, removed or renamed).** **C1 — the front-matter `summary` is no longer stale:** it said the lane total was asserted "only over the injected `lane.restart-budget` plus one terminal classification"; it now states the per-moment invariant alone (at most one bounded read and one pass per qualifying moment, at most one record per pass, append-on-change) and the **derived** lane total — the injected restart budget plus the **injected** standing-park resume count plus the terminal classification — with the two-section probe FAIL split named, matching §1, §3.3 NFR-4, `OQ-TP-6` and `TC-SEATB-PIVOT-005`, and the fixed-count phrase "the two write moments" is gone in both the summary and §1.1. **C2 — TDR-0081 supersedes two C-2 clauses, not one:** `TC-SEATB-CONF-001`'s note now names both ("no harness configuration document is authored or read for model selection" and "the declared environment allowlist is neither widened nor mutated"), matching TDR-0081, spec DEC-11 and the plan; `TC-SEATB-ENV-001`'s note, which carried the same singular claim, is corrected the same way. **C3 — `TC-SEATB-PIVOT-005` asserts the per-moment rule only:** every expected lane total is computed from the fixture's injected tuple (`budget + resumes + 1`) rather than compared with a literal, the case injects the resume count as well as two budgets, and a **sixth scenario** is added: one invocation carrying both a restart and a standing-park resume holds **more than one** qualifying moment, each with one pass and one bounded read, and the per-moment bound still holds — the negative control now fails on any hardcoded per-invocation or per-lane constant, and the fixture's stale "four scenarios" count is corrected to six. **C4 — `TC-SEATB-EVID-001` carries the split FAIL:** a **substitution** FAIL runs a second bounded probe of the agent-definition frontmatter surface and records it as §2 of the same evidence file **before any carrier edit**; a **precedence** FAIL's outcome is *delivery stops and reports* and the carrier does **not** move — both arms are stated in steps 4–5, the oracle and two new negative controls, replacing the single "on FAIL the block moves" oracle; §1, §1.2, §2, §3.5's non-proof row, §4's manual bullet, §8.1's OQ-1 note, §8.2 and the §7/§10 rows follow. **Front matter:** version `1.4`, `change_spec` pinned to spec **v1.3**, and §2/§8.2 read v1.3 as the truth. |

## 10. Test Execution Log

**No execution has been performed.** This document was authored and revised before any implementation existed: no suite, check, fixture or evidence file named here was created or run at authoring time or at this revision, `pnpm check` was not invoked for this change, and neither evidence step (`TC-SEATB-EVID-001`, `TC-SEATB-EVID-002`) has been attempted. Every `Result` cell below therefore reads `Not yet executed`, and no row may be filled from memory, inference or a related suite's green result.

| TC ID | Run Date | Result | Notes |
|---|---|---|---|
| TC-SEATB-BIND-001 | — | Not yet executed | Populated during delivery (phase ownership: `chg-GH-422-plan.yaml`). |
| TC-SEATB-BIND-002 | — | Not yet executed | — |
| TC-SEATB-BIND-003 | — | Not yet executed | — |
| TC-SEATB-BIND-004 | — | Not yet executed | Runs the unedited `provider-policy-adoption.test.ts` control. |
| TC-SEATB-CONF-001 | — | Not yet executed | — |
| TC-SEATB-CONF-002 | — | Not yet executed | Requires the defect-present control to fail. |
| TC-SEATB-CONF-003 | — | Not yet executed | — |
| TC-SEATB-ENV-001 | — | Not yet executed | Requires the recording accessor's control arm. |
| TC-SEATB-ENV-002 | — | Not yet executed | — |
| TC-SEATB-ENV-003 | — | Not yet executed | — |
| TC-SEATB-ENV-004 | — | Not yet executed | Extends the delivered TC-HDA-001 suite. |
| TC-SEATB-ADMIT-001 | — | Not yet executed | Requires every zero-effect counter at zero. |
| TC-SEATB-ADMIT-002 | — | Not yet executed | Asserts the document's acceptance, then the two discriminated outcomes and the single-seat arm. |
| TC-SEATB-ADMIT-003 | — | Not yet executed | Runs `scripts/checks/error-table-sync.ts`. |
| TC-SEATB-ADMIT-004 | — | Not yet executed | Checkout-source arms: the `25/26` refusal, the union (definition removed, seat kept) and the non-roster `unbound` detection. |
| TC-SEATB-PIVOT-001 | — | Not yet executed | — |
| TC-SEATB-PIVOT-002 | — | Not yet executed | — |
| TC-SEATB-PIVOT-003 | — | Not yet executed | Seven-row verdict table. |
| TC-SEATB-PIVOT-004 | — | Not yet executed | `buildCorruptStore` plus a throwing reader. |
| TC-SEATB-PIVOT-005 | — | Not yet executed | Records each scenario's observed total beside its injected tuple (`budget + resumes + 1`: `3+0+1`, `5+0+1`, `3+1+1`) and the two-moment invocation's per-moment counts; no constant is asserted. |
| TC-SEATB-PIVOT-006 | — | Not yet executed | Bounds read from the contract constants. |
| TC-SEATB-PIVOT-007 | — | Not yet executed | Parity of the two paths. |
| TC-SEATB-VIEW-001 | — | Not yet executed | New golden pair; delivered status goldens as controls. |
| TC-SEATB-VIEW-002 | — | Not yet executed | — |
| TC-SEATB-VIEW-003 | — | Not yet executed | Committed `lanes` goldens byte-compared. |
| TC-SEATB-VIEW-004 | — | Not yet executed | Five-class planted control. |
| TC-SEATB-INV-001 | — | Not yet executed | Four drifts, each failing by class. |
| TC-SEATB-INV-002 | — | Not yet executed | Declared set, not a glob. |
| TC-SEATB-INV-003 | — | Not yet executed | Sequence equality after removing the new element. |
| TC-SEATB-INV-004 | — | Not yet executed | Three-constant additions-only baseline. |
| TC-SEATB-BOUND-001 | — | Not yet executed | — |
| TC-SEATB-EVID-001 | — | Not yet executed (manual) | Blocked on a reference-host harness session; evidence file not yet authored. Its §2 (agent-definition frontmatter probe) is written only on a substitution FAIL, and a precedence FAIL ends in *delivery stops and reports*. |
| TC-SEATB-EVID-002 | — | Not yet executed (manual) | Blocked on a pre-change lane on the reference host; clause (a) evidence file not yet authored, clause (b) is a post-merge obligation not executed here. |

Environment notes for the first execution: record the Bun version, the `TMPDIR` used, and the exact command ids from §6.4. If `statSync(path, { bigint: true }).mtimeNs` cannot supply nanosecond precision on the executing platform, record the degradation here rather than letting a snapshot silently compare at second resolution.

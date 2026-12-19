# Readiness Review Iteration 2

Verdict: READY
Work Item: GH-571
Date: 2026-12-16
Pause Required: no

Reader: pre-code-reader, round 2 (earned by the round-1 material findings; `jaiship review rounds allowed GH-571 --reader pre-code-reader --round 2` → allowed=yes). Bundle read at `shape=phased flags=thin-coverage,irreversible state=pre_code_read revision=42 bundle=sha256:726aef41857bcc65cb5e50e8f66f92f23789d3c1283aa52116848220c4e6ad1d` (`missing: ticket` — tracker read not supplied; the ticket was read in round 1 and is unchanged).

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: PASS
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

No material finding stands after this round. Round-2 findings: 4 raised — 3 useful (RFIND-10, RFIND-11, RFIND-12), 1 cosmetic (RFIND-13). Round-1 findings RFIND-01 … RFIND-08 are withdrawn by the reader as no longer standing at revision 42; RFIND-09 stays accepted by the PM.

## Scope of this re-review
- Delta read: contract revision 3 → 42 (commits 9a5a1a2a7 … 326fccc6d, then `3161b32f7`). Every section was fetched again with `jaiship context get` (goal, facts, criteria, decisions, proofs, work, flags).
- Base source revision is unchanged: `git diff --stat 5457efc00..HEAD` outside the change folder is empty, so the round-1 source evidence (production.ts, dispatch.ts, queue.ts, catalog.ts, resolver.ts, spec pages) is reused at the same revision.
- The delta changes interfaces (API-1 … API-4), scope (`goal.docs`, `scope.in`, NG-03), decisions (DEC-01 … DEC-04, DEC-09, DEC-10) and risks (RSK-01, RSK-03, RSK-05), so every facet was re-evaluated, not only the ones round 1 failed.
- Verified at the read revision: `jaiship plan validate GH-571` → `verdict=valid artifact=yaml:chg-GH-571-contract.yaml tier=full readyForDevelopment=true`; the capsule carries `change.lint.v1` all-pass and `change.preflight.v1` all-pass at head `326fccc6d`, whose contract blob (`e247b32ea9cf`) equals HEAD's.
- Re-checked facts the revision added or depends on: VFACT-11's line references match `packages/core/src/contracts/queue.ts:51,577`, `config/defaults.ts:120`, `app/dispatch.ts:1164,1249,1761,1213,1914,2024,2102,2190,2417,2442,1230,2062,2588`, `app/queue.ts:1287`, `production.ts:7155-7160` and `feature-dispatch-engine.md:462-463`; `queue.lease-ttl` accepts any positive integer (`catalog.ts:1220-1223`, so the fixture's 600000 resolves); the production-composition harness declares configuration through the scratch repository's `.jaiship/config.yaml` (`tests/behaviour/dispatch-production-worktree.test.ts:2139`); no test pins the dispatch-engine test spec's `related_changes` tail (the only pin, `tests/checks/engine-first-doc-reconciliation.test.ts:726`, is on TDR-0089); `requiredForMerge` and the `manual` method are validated and rendered only (`domain/contract-document.ts:956-1009`, `domain/lint-change.ts:308-316`), so PROOF-08 stalls no gate.
- Could not reproduce, as in round 1: the five refusals (lane state view), the loaded build duration, and the operator's effective `queue.lease-ttl`.

## Disposition of round-1 findings
| Finding | Status at revision 42 | Evidence |
|---|---|---|
| RFIND-01 (material, string clause) | withdrawn — addressed | AC-02, API-1, DEC-01, PROOF-02/TC-02, PH-01-S02/S03, RSK-03 split the clause: 0, −1, 1.5 name `lane.provisioning-bound`; a non-number is a keyless schema-layer refusal. No sentence still says a string names the leaf key. |
| RFIND-02 (material, lease coupling) | withdrawn — addressed as raised | VFACT-11 (fact), DEC-09 (decision: no core lease change, documented `queue.lease-ttl` rule), RSK-05 (risk), AC-06 + PROOF-07/TC-06 + PH-04-S01 (criterion, proof, spec row), PR description (guidance). Residuals are raised below as non-material RFIND-10 and RFIND-11. |
| RFIND-03 (material, done boundary) | withdrawn — addressed | AC-07 and PROOF-08 (`method: manual`, names the measurement and its ticket record), PH-05 criteria and PH-05-S02 hand-off, PR description. |
| RFIND-04 (per-step reading) | withdrawn — addressed | DEC-01 states per child step with both worst cases; AC-02 and AC-06 carry it. |
| RFIND-05 (test spec) | withdrawn — addressed | `goal.docs`, PH-04 paths, AC-06, PROOF-07, VFACT-09 name `doc/quality/test-specs/test-spec-dispatch-engine.md`. |
| RFIND-06 (characterization first) | withdrawn — addressed by the stated approach | DEC-10 and PH-01-S01 record a green characterization baseline in existing suites before any source edit, and say why red-on-base cases follow the code. |
| RFIND-07 (retry hint) | withdrawn — addressed | DEC-02, AC-04, PROOF-05, TC-05, PH-02-S01 gate the raise-the-bound advice on `ran.timedOut`. |
| RFIND-08 (clock ages the lease) | withdrawn — addressed | DEC-03, PROOF-01/03/04, PH-01-S01, PH-03: `queue.lease-ttl` 600000 declared, simulated durations under it, release asserted by lease record. |
| RFIND-09 (cosmetic, classify noise) | accepted by the PM | Not re-raised. |

## Findings

1. [useful|minor] RFIND-10 process — `chg-GH-571-contract.yaml`#DEC-09 (line 80), NG-03 (37), RSK-05 (238), AC-06 (45), API-4, PROOF-07, PH-04-S01 (191), PH-05-S01 (208)
   Gap: the engine gap behind RFIND-02 is documented but left untracked. DEC-09 and NG-03 propose the post-provisioning lease renewal "without creating a ticket", and AC-06, API-4, PROOF-07, PH-04-S01 and PH-05-S01 require the current-truth page and doc conformance to pin that transient status ("no ticket created") and a change-scoped clause ("no core dispatch lease change"). `packages/core/src/app/dispatch.ts` renews the lane lease only after the first spawn (claim `:1164`, spawn `:1761`, first `maybeRenewLease` `:2024`); this change's default widens that window to about 240 s while the shipped `queue.lease-ttl` stays 90000.
   Suggested remediation target: contract (ticket by the PM)
   Suggested fix: file the follow-up ticket — a ticket must be filed; none was found in round 1 — or record a typed open item, name it in the contract, and keep the spec to the durable constraint plus the ticket reference.

2. [useful|minor] RFIND-11 design — `chg-GH-571-contract.yaml`#DEC-09 (line 80), RSK-05 (238), AC-06 (45), PROOF-07, PROOF-08
   Gap: the published operator rule, "queue.lease-ttl above that provisioning worst case", is necessary but not sufficient: the lease is also unrenewed during `ports.harness.spawn` (`dispatch.ts:1761`) until the first watch wake (`:2024`, at the earliest one renewal cadence after the claim). An operator who sets `queue.lease-ttl` just above about 240 s still goes stale before the first renewal when the first spawn is slow.
   Suggested remediation target: contract
   Suggested fix: state the rule as `queue.lease-ttl` above the provisioning worst case plus the first spawn's duration (the fixture's 600000 ms is a safe example) in DEC-09, AC-06, PROOF-07 and the spec row.

3. [useful|nit] RFIND-12 contract — `chg-GH-571-contract.yaml`#AC-02 (line 41), API-1, DEC-01 (72), RSK-03, PROOF-02, TC-02, PH-01-S01 (122), PH-01-S03 (134)
   Gap: "(branch-named)" names a failure member that does not exist. A wrong-typed number is refused at the schema layer with `config.value.invalid` and no `key` member at all (`packages/core/src/config/resolver.ts:52-61, 265, 428`); `lane` is only the fixture's matrix label and is never asserted for the string cases (`tests/behaviour/config-lane.test.ts:163-168`).
   Suggested remediation target: contract
   Suggested fix: say "the ConfigFailure carries no key member", and have TC-02 and the PH-01-S01 baseline assert `error.key` is undefined, so no case asserts `key === "lane"`.

4. [cosmetic|nit] RFIND-13 contract — `chg-GH-571-contract.yaml`#AC-07 (line 46), PROOF-08, PH-05-S02 (213)
   Gap: AC-07 omits the `queue.lease-ttl` precondition that PROOF-08's predicate carries, and PH-05-S02's "record the operator hand-off" names no target or role although the coder cannot post to the ticket or write the PR body.
   Suggested remediation target: contract
   Suggested fix: name the pm-notes `notes:` entry `@pm` records at `dod_check` (the PR description already carries the measurement) and align AC-07 with PROOF-08.

## Notes for delivery (not findings)
- PH-04-S01 adds GH-571 to the test spec's `related_changes` but does not mention the three spec pages' front matter (`related_changes`, `last_updated`), a convention every reconciled page follows (`feature-config-layer.md` carries `"GH-528"`); the doc-syncer should apply it.
- The bundle still warns `words-per-criterion` (161 on criteria); AC-02 and AC-06 carry several obligations each, which the proofs split cleanly.

## Decision routing
- RFIND-10: `change` — the PM files the follow-up ticket or a typed open item; no human input is needed to clear this gate. The owner meets the lease guidance in the PR description and at the `irreversible` sign-off.
- RFIND-11 … RFIND-13: `change` — contract wording; the PM may fold them into the contract before delivery, or accept them with a reason and an expiry. None earns a further round.

## Open items for PM and coder
- Settle RFIND-10 … RFIND-13 before `dod_check` (`jaiship review finding accept GH-571 <RFIND-nn> --by pm --reason <text> --expires <date>`, or resolve in delivery).
- `irreversible`: owner sign-off due by PR.
- At the gate: the operator measurement of AC-07 / PROOF-08 with `queue.lease-ttl` set above the provisioning worst case, recorded on ticket GH-571.

## Next commands
- `jaiship workflow next GH-571` — the change leaves `pre_code_read` for delivery.

# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-546
Date: 2026-12-21
Pause Required: no

## Inputs and reproduction

- Bundle: `jaiship context bundle GH-546 --for pre-code-reader` -> shape=phased, flags=thin-coverage, first-of-a-kind, contract, irreversible, data; revision=10; bundle=sha256:f778adb3d37392c8cc646f113d3e5c131eb0496cc77d4e492f2665a62edb7573; missing ticket (sections goal, facts, criteria, decisions, proofs, work, flags fetched with `jaiship context get GH-546 --section <id> --role pre-code-reader`).
- Plan: `jaiship plan validate GH-546` -> valid, artifact yaml:chg-GH-546-contract.yaml, tier full, readyForDevelopment=true. 17 ACs, 16 VFACTs, 10 DECs, 3 OQs, 30 proofs, 29 tests, 5 phases, 135 declared paths.
- Tracker: `gh issue view 546 --repo juliusz-cwiakalski/agentic-delivery-os --json title,body,milestone,labels` -> title read, milestone M6, labels change,priority:medium,planning; ticket ACs 1-8 and backfill/out-of-scope read.
- Reproduced facts (read-only): `git rev-parse origin/main-tools` = bb448195fe4922ef5c6b80121db0a21135371c98; `git ls-tree -r --name-only origin/main-tools doc/changes` = 211 change folders (69 contracts, 70 events.jsonl, 79 in 2026-12); `git tag -l 'archive/*'` empty; `.github/workflows/*.yml` have no `on.push.tags` trigger; `packages/core/src/contracts/adapter-capabilities.ts` ADAPTER_OPERATIONS length 10 ending close-milestone; `packages/testkit/src/conformance/flows.ts` CONFORMANCE_FLOWS = 3 flows / 15 steps; `packages/core/src/contracts/capsule.ts` CAPSULE_SCHEMA_ID delivery.capsule.event.v4, 16 kinds, 7 writers; `packages/cli/src/help/prompt-required-commands.ts` length 43 ending doctor; `packages/core/src/contracts/message.ts` MESSAGE_CHANNELS [commit, pr, squash], MESSAGE_TRAILER_KEYS 21, trailerLineMax 100; `packages/core/src/messages/validate.ts:95-106` enforces trailerLineMax; `packages/adapters/src/gitlab/client.ts:85-119` GitLabClient has 5 methods, no merged-MR enumeration; `packages/adapters/src/github/client.ts:774-782,792` list uses state=open and findMerged requires workItemRef.
- Not reproduced (gap): ticket evidence of 177/248/173 unreachable commits, 217 PR head refs and branch pack sizes (needs host API/snapshot access); ticket says 43 change folders on the integration branch, observed 211 on origin/main-tools. Recorded as RFIND-09; no criterion depends on those counts.

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: FAIL
- plan_code_area_coverage: FAIL
- dod_defined: PASS

## Findings

1. [material|major] cross_artifact_consistency — chg-GH-546-contract.yaml#AC-02, PROOF-15, TC-15 (RFIND-01)
   Gap: AC-02 gives a different change landing on the same date the tag `archive/<UTC-date>/<secondRef>-2` and PROOF-15/TC-15 assert `archive/<date>/<secondRef>-2`; ticket AC-2 and DEC-03 suffix -2/-3 only when the same tag name already exists (a second landing of the same change). A distinct second change must get the unsuffixed `<ref>` name. Evidence: ticket body AC-2 ("A second landing of the same change on the same day produces -2"), DEC-03 ("when that name already exists").
   Suggested remediation target: contract (criteria, proofs, tests)
   Suggested fix: rewrite AC-02, PROOF-15 and TC-15 to key the suffix to an existing identical tag name (same change relanding or same-date ref collision) and never a different change ref.

2. [material|major] cross_artifact_consistency — chg-GH-546-contract.yaml#PROOF-10, TC-10, DEC-04, PH-03-S02 (RFIND-02)
   Gap: PROOF-10, TC-10, DEC-04 and PH-03-S02 state the three conformance flows have "seventeen ordered steps covering all twelve closed operations". ADAPTER_OPERATIONS is 10 (VFACT-06; adapter-capabilities.ts) so appending archive-tag gives eleven (AC-11/API-3/PROOF-07); CONFORMANCE_FLOWS is 3 flows / 15 steps (VFACT-07; flows.ts:14-108) so one appended archive step gives sixteen. PROOF-10/TC-10 cannot pass as written.
   Suggested remediation target: contract (proofs, tests, work, decisions)
   Suggested fix: correct the counts to eleven operations and sixteen steps in PROOF-10, TC-10, DEC-04 and PH-03-S02 (or declare explicitly if a second step is added).

3. [material|major] plan_coverage / plan_code_area_coverage — chg-GH-546-contract.yaml#API-6, PH-03-S01, PH-04-S03 vs packages/adapters/src/gitlab/client.ts:85 and packages/adapters/src/github/client.ts:163,176,774,792 (RFIND-03)
   Gap: `archive backfill --since <date or ref> [--apply]` (AC-13/DEC-07/PROOF-23/TC-23/PH-04-S03) needs host discovery of landed pull requests/MRs merged since the value and resolution of merged heads, but no read port, operation or path exists or is planned: GitLabClient has only 5 methods ending resolveDeliveryThread; GitHub listDeliveryRequests queries state=open and findMergedDeliveryRequest takes workItemRef with no since filter; PH-03-S01 adds only archiveTag. Adding an enumeration operation would break AC-11/API-3's closed eleven-operation set. Backfill stalls or cannot be implemented within declared scope.
   Suggested remediation target: contract (goal interfaces, decisions, work paths/steps, proofs/tests)
   Suggested fix: name the host-merged-listing read seam (where it lives, its filtering/limits, whether it is a non-closed port or a twelfth operation if AC-11 is relaxed), declare its code area and adapter/port changes per provider, and align DEC-04/AC-11/PROOF-23/TC-23.

4. [material|critical] plan_coverage / plan_code_area_coverage — chg-GH-546-contract.yaml#work (declared paths) vs scripts/checks/help-guide-coverage.ts:49-96, tests/checks/reference-page-parity.test.ts:19,108-110, tests/checks/t4-current-truth.test.ts:80-81,133, tests/fixtures/events/state-additivity-baseline.json:22, tests/behaviour/merge-convergence.test.ts:141-143,250-253 (RFIND-04)
   Gap: Declared work paths omit existing pinned consumers/baselines broken by the closed-set and post-landing changes, so AC-08/PROOF-29 fails and out-of-scope edits are refused. (A) 44th family: scripts/checks/help-guide-coverage.ts pageFor has no archive branch and falls back to m1/commands/archive.md, failing the help-guide-coverage gate; unplanned pins include reference-page-parity.test.ts (duplicate pageFor + doctor-last ordinals), t4-current-truth.test.ts (pins "forty-three families" and doctor forty-third-and-last on feature-cli-entrypoint.md which PH-05 rewrites), install-conformance-mutants.test.ts:48-51, install-migration-retirement.test.ts:138, obligation-family-surface.test.ts:40-41, provider-entrypoint-reachability.test.ts:475, metrics/provider/steer/supervision-mounting.test.ts (TC-MOUNT-006), dispatch-attempts-composition.test.ts:98, install-conformance.test.ts:34-51, loop-production-session.test.ts:205-210, install-family-surface.test.ts:157-171, state-service-spec-current-truth.test.ts:713-714; no scripts/ path is planned. (B) 11th operation: unplanned pins error-table-sync.test.ts:2092-2094, provider-surface.test.ts:223-234, registration-participation.test.ts:304-315, closeout-milestone-contract.test.ts:101-102, closeout-contract.test.ts:218-221, reference-behavior.test.ts:117,494. (C) Capsule v5: unplanned state-additivity-baseline.json:22 plus event-state-additivity.test.ts:43,47, supervision-additivity.test.ts:39,48, cross-repository-contract.test.ts:363-364 pin v4 and the exact constant map; adding CAPSULE_V4_SCHEMA_ID changes the scanned map. (D) Merge post-landing: unplanned merge-convergence.test.ts:141-143,250-253 pins exact two-step postLanding arrays and merge-contract.test.ts:355-373 pins MergeTransactionRecord keys.
   Suggested remediation target: contract (work paths and step actions)
   Suggested fix: add every pinned consumer/baseline/fixture above (including scripts/checks/help-guide-coverage.ts pageFor) to the owning phase paths and step actions (PH-03, PH-04, PH-05), and state the required literal/count updates per file.

5. [material|major] plan_doc_update_coverage — goal.docs, AC-14, PH-05-S01 vs doc/spec/features/feature-agents-and-commands.md:160, feature-install-lifecycle.md:72,115,304, feature-doctor.md:54,150, feature-autonomous-delivery.md:164, doc/guides/delivery-modes.md:282 (RFIND-05)
   Gap: goal.docs, AC-14 and PH-05 omit five current-truth docs that still state forty-three prompt-required families or doctor as forty-third and last. After delivery those pages contradict the 44-family set and the no-longer-last doctor, so AC-14's "reconciled current-truth documents" claim is false and the doc update coverage is incomplete.
   Suggested remediation target: contract (goal.docs, AC-14, PH-05 paths/steps)
   Suggested fix: add the five pages (and any doc-conformance assertions needed) to goal.docs, AC-14 and PH-05 paths with the forty-four-family wording update.

6. [material|major] system_spec_consistency — chg-GH-546-contract.yaml#API-1, DEC-01, AC-01, PROOF-02, PROOF-03 vs packages/core/src/contracts/message.ts:141 and packages/core/src/messages/validate.ts:95-106 (RFIND-06)
   Gap: DEC-01/API-1/AC-09 put `Steps` in the closed trailer vocabulary as one trailer line ("Steps: PH-01-S01 <sha>; PH-01-S02 <sha>; ..."), but validate.ts enforces MESSAGE_GLOBAL_LIMITS.trailerLineMax=100 on every trailer line regardless of template limits. Two 40-char SHAs already make the line 109 chars and the ticket example lists three steps; no tag-channel limit, wrapping or body rendering is defined. Multi-step archive tags would fail message.line.too-long, so ticket AC-01's tag message cannot be shown and TC-02/TC-03 would only pass with a one-step fixture.
   Suggested remediation target: contract (API-1, DEC-01, validator/proofs)
   Suggested fix: decide and declare the tag-channel rendering/limit for Steps (e.g. body lines within lineMax, abbreviated SHAs, or a declared tag-channel exception to trailerLineMax) and add a multi-step fixture to PROOF-02/TC-02 and PROOF-03/TC-03.

7. [useful|minor] contract — chg-GH-546-contract.yaml#AC-01, AC-09, DEC-01 (RFIND-07; non-material reason recorded: material if a fixture or doc-conformance assertion pins git cat-file -p output to the ticket example including the "Archive of <ref>" heading, or if the rendered subject is passed verbatim as the annotated tag message)
   Gap: AC-01/AC-09/DEC-01 render the subject as the tag name and body/trailers as the eleven fields only, while the ticket tag example starts the annotation body with "Archive of <ref>" and ticket AC-1 requires every field shown. Clarify whether the rendered subject is only the tag ref name and whether the git tag message is body plus trailers or carries that heading.
   Suggested remediation target: contract (AC-01, AC-09, DEC-01)
   Suggested fix: state the exact rendered message layout for the annotated tag (subject usage vs tag message lines including the heading).

8. [useful|minor] design — packages/core/src/domain/merge-transaction.ts:247 (RFIND-08; non-material reason recorded: material if the production merge composition cannot reach a capsule event writer and the blocker-question store within the declared ports.ts/merge-transaction.ts/production.ts paths without a new undeclared module)
   Gap: API-5/DEC-05/PH-04-S02 say merge records archive.created on change events.jsonl and publishes an owner blocker question on a credential hit, but MergeTransactionPorts has neither a capsule event append port nor a blocker-question publish port and no interface names their shape.
   Suggested remediation target: contract (API-5, DEC-05, work)
   Suggested fix: name the event-append and blocker-publish ports (or reuse named existing seams) and their production wiring in API-5/PH-04-S02.

9. [useful|minor] process — ticket evidence block vs origin/main-tools (RFIND-09)
   Gap: ticket evidence claims 43 change folders on the integration branch, 177/248/173 unreachable commits, 217 PR head refs and branch pack sizes; origin/main-tools bb448195 has 211 change folders (79 in 2026-12, 70 events.jsonl) and no archive/* tags; the commit/PR-ref/pack-size counts need host API or snapshot access and were not reproduced. Verified separately: no workflow tag trigger, ADAPTER_OPERATIONS 10, CAPSULE_SCHEMA_ID v4, PROMPT_REQUIRED_COMMANDS 43, MESSAGE_CHANNELS 3.
   Suggested remediation target: none (ticket evidence; no criterion relies on the counts)
   Suggested fix: refresh the ticket evidence block or note the reproduction gap when the ticket is next read.

## Outcome

State: `delivery` (pre-code reading round 1 recorded through the review family; findings commit 42de8863cc84dd34c5da4065b800de82785d0418; verdict commit 8412f29fa `feat(review): record fail review verdict`; verdict output printed `review verdict GH-546 round=1 verdict fail round_earned=yes next review finding list GH-546`).
Blocking findings: RFIND-01, RFIND-02, RFIND-03, RFIND-04, RFIND-05, RFIND-06. On NOT_READY, `@pm` reopens the `contract` state naming a blocking RFIND (e.g. `jaiship workflow reopen GH-546 contract --reason RFIND-01`); the author revises the contract and a further round is requested with `jaiship review rounds allowed GH-546 --reader pre-code-reader --round 2` (allowed: a material finding exists in round 1; large-change ceiling 3).

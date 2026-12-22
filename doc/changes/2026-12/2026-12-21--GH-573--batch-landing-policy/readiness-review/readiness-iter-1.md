# Readiness Review Iteration 1

Verdict: READY
Work Item: GH-573
Date: 2026-12-21
Pause Required: no

Reader: `@readiness-reviewer` (pre-code-reader), round 1, state `pre_code_read`, shape `phased`, flags none.
Contract: revision 1, bundle `sha256:b927a270ade6a2c49e81d0784ae3401aacd5556d48964573daf111cd61afd8f9`, read at head `69a3f8301` (base `main-tools` `8a1d8244c`).
Ticket: GH-573 "Discovery: how ready pull requests are verified once and landed in one CI period under squash landings and up-to-date branches" (OPEN, labels `change`, `priority:high`, milestone `M6: Efficient change delivery`), loaded with `gh issue view 573`. The bundle reported `missing: ticket — the tracker read was not supplied`; `jaiship context get GH-573 --section ticket` refused ("the ticket section is not served in this bundle"), so tracker context was read directly through `gh`.
Round: 1. Findings: 5 useful, 0 material, 0 cosmetic (`RFIND-01`..`RFIND-05`). No facet carries a material finding; no state reopens; no further round is earned.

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

## Reproduction

Established by read or by read-only command admitted by the repository command policy:

| Ticket fact or contract claim | Command or read | Observed |
|---|---|---|
| Ticket scope/exit/gate (VFACT-01) | `gh issue view 573 -R juliusz-cwiakalski/agentic-delivery-os --json number,title,body,labels,milestone,comments` | Body YAML `kind: discovery`, `size: S`, `gate: owner-gated`, `flags: [merge policy]`; milestone `M6: Efficient change delivery`; Exit and Bound state the four options, three rules and decision-only scope |
| Protection rule (VFACT-02) | `gh api repos/juliusz-cwiakalski/agentic-delivery-os/branches/main-tools/protection` | `required_status_checks.strict=true`, `enforce_admins.enabled=true`, `required_linear_history.enabled=true`; eight contexts: Verify Claude Code plugin is current, Delivery mutation sandbox, Bash test suites, Inception doc-set consistency guard, Result-tuple doc guard, Shellcheck, Doc distribution drift guard, Check PR base branch |
| Merge settings (VFACT-03) | `gh api repos/juliusz-cwiakalski/agentic-delivery-os --jq '{allow_merge_commit,allow_squash_merge,allow_rebase_merge,allow_auto_merge,delete_branch_on_merge,default_branch}'` | squash/merge-commit/rebase true, auto-merge false, delete-branch-on-merge false, default branch `main` |
| 2026-12-21 owner evidence (VFACT-08) | `gh issue view 573` comments | Comment 2026-12-21T15:05:45Z: GH-601 13:20Z squash af2501382; battery 37-40 min, 17,272-17,292 tests / ~1,988 files; concurrency 2; waits 22-35 / 30-67 min; six cancellations 13:32-13:35Z |
| Next free ADR (VFACT-11) | `ls doc/decisions/ADR-*.md` | Highest `ADR-0014-credential-strategies-store-ownership.md`; no `ADR-0015` file or index row |
| Dependencies (VFACT-16) | `gh issue view 541 ... --json state`; `gh issue view 565 ... --json state` | GH-541 CLOSED; GH-565 OPEN |
| Classification proposal (VFACT-15) | `jaiship contract classify GH-573 --paths ... --role pm` | Proposes 8 flags solely from delivered-change history of `doc/decisions/00-index.md`; writes nothing |
| CI workflow (VFACT-06) | read `.github/workflows/ci.yml` | `on.push` [main, main-tools, feat/**, fix/**]; `on.pull_request` [main, main-tools]; one group `github.workflow-head_ref-or-ref_name`; cancel-in-progress false on integration refs; jobs include verify-claude-build, doc-distribution-guard, ts-aggregate (display `TS aggregate check`) |
| Config cap (VFACT-07) | read `doc/spec/features/feature-config-layer.md:359`, `.jaiship/config.yaml` | default `verify.max-concurrent-gate-batteries` = 2; `.jaiship/config.yaml` declares suite-map, tiers, evidence-paths only |
| Landing/queue contract (VFACT-04, VFACT-05) | read `doc/spec/features/feature-adapter-ports.md:143`, `feature-merge-verify-deploy.md:69-90`, `ADR-0012`, `packages/core/src/app/queue.ts:2935-2955`, `error-table.ts:1555` | `merge-delivery-request` squash only; force/bypass/auto-merge/merge queue/rebase/merge-commit not representable; `queue.sync-budget-exhausted` with `lane:<ref>; iteration:<n>` |
| Decision conventions (VFACT-09, VFACT-10, VFACT-12) | read `doc/decisions/README.md`, `doc/guides/decision-records-management.md`, `.ai/agent/decision-instructions.md`, `doc/decisions/00-index.md`, `00-register.md`, template | Naming/lifecycle/Proposed-to-Accepted by human; R2/R3 stay Proposed; index has table rows and prose paragraphs (21 `Decision …` paragraphs); register Update rule adds a topic row only for a new foundational binding and has no merge/landing row |
| Guides and specs (VFACT-13, VFACT-14) | read `doc/guides/delivery-modes.md`, `engine-first-operations.md`, four named `doc/spec/features/*` pages | Both guides `ados_distribution: redistributable`; specs fix provider-side landing, one-green-battery, CI-only head read, one lane sync iteration/open-sync budget; no merge-queue or batch-landing description |
| Plan/lint/preflight | `jaiship plan validate GH-573`; `jaiship lint change GH-573 --json`; `jaiship preflight GH-573` | Plan valid, artifact `yaml:chg-GH-573-contract.yaml`, tier full, `readyForDevelopment=true`; lint pass with warnings (`change.paths.not-started`, 7× `ci-mirror-missing` on `git diff --name-only`, criteria average 59 words); preflight pass 8 checks 0 misses (typed-block skipped: tracker could not be read) |
| Stored register path declaration | `grep -nE 'edit:|modify|access:' ...contract.yaml` | Stored line is `{path: "doc/decisions/00-register.md", access: "read"}`; the compact form omits default `edit: modify`, so effective values are access read / edit modify (not a literal `access: read edit: modify` pair) |
| Register update rule outcome | read `doc/decisions/00-register.md` Update rule and Bindings | No binding row for ADR-0012 or ADR-0013; ADR-0014 has one for its new credential topic; ADR-0015 supersedes no binding record, so DEC-03/OQ-03's default no-row reading is supported |

Not established (gaps, never assumptions):

- The owner's acceptance act of ADR-0015 (the ticket's gate): it occurs after this change at pull-request review (OQ-02/AC-06), so it cannot be observed here.
- A real measured CI time of three ready pull requests or of a batch of three: the ticket explicitly states this needs a moment with three ready pull requests provided by the owner or delivery session; the contract's default is an estimate with its measurement method (OQ-01/AC-05).
- Platform merge-queue constraints as a live external read: the record must state the constraints it relies on (AC-04/PROOF-04); no live platform action was taken (no protection/merge-method change is permitted).
- Whether a register row is required is a rule reading, not a live gate outcome; the update rule text was read and supports no row.

## Findings

1. [useful|minor] contract — `chg-GH-573-contract.yaml#work.phases[1].paths` (line 133), `PH-02-S01` (line 142/145), `AC-07`, `PROOF-09`, `DEC-03`, `OQ-03` — RFIND-01
   Gap: PH-02 and PH-02-S01 declare `doc/decisions/00-register.md` access read (stored `{path, access: "read"}`, effective edit modify) while the step, AC-07 and PROOF-09 say to edit it if the register's update rule requires a row; DEC-03 and default OQ-03 say the register stays unchanged. The path declaration reads as read-only while the step conditionally authorizes an edit.
   What keeps it non-material: the register's own update rule (read at `doc/decisions/00-register.md#Update rule`) adds a topic row only when a new foundational topic needs a binding, DEC-03/OQ-03 choose no row, and `lint-change.ts:891-930` treats every declared path as in scope regardless of `access` (only `access === "write"` entries are subject to `change.paths.unmodified`), so no gate refuses the edit and no delivery stall follows; material only if the update rule were shown to require a row or a gate refused editing a path declared `access: read`.
   Suggested remediation target: contract
   Suggested fix: state the register outcome definitively (unchanged, per DEC-03/OQ-03) and make the path/step/AC-07/PROOF-09 wording consistent (read-only plus a recorded reason), or declare the path as a write path if conditional editing is intended.

2. [useful|minor] contract — `chg-GH-573-contract.yaml#commands.cmd-01` (line 169), `PH-01`/`PH-02` verify lists — RFIND-02
   Gap: `cmd-01` is `git diff --name-only` with `expect: {exit: 0}`, `cwd: "."`, `origin: author`. It always exits 0, compares only working tree against index, and prints nothing once the change is committed (preflight showed only uncommitted `events.jsonl`), so it cannot establish AC-09/PROOF-09's diff-confinement or no-protection-change boundary; lint emits `ci-mirror-missing` on all seven verify references.
   What keeps it non-material: PROOF-09 is a manual read of the diff and live settings, and `lint-change.ts` paths step independently reads the diff against the merge base; material only if AC-09 were machine-gated solely by `cmd-01` or a step's verify were the only evidence for the ticket's no-change/no-implementation bound.
   Suggested remediation target: contract
   Suggested fix: either drop `cmd-01` from the verify lists (the doc-distribution gate and manual PROOF-09 carry the proof) or replace it with a discriminating base-range command (e.g. a base-aware diff/scope check); do not present `git diff --name-only` as a scope assertion.

3. [useful|minor] fact — `chg-GH-573-contract.yaml#AC-10` (line 39), `PROOF-10`, `TC-01`, `AC-01` — RFIND-03
   Gap: AC-10/PROOF-10 say `bash scripts/.tests/test-doc-distribution.sh` exits 0 with the added record carrying a valid `ados_distribution` marker, but the guard's scan set is `doc/guides/*.md`, `doc/templates/**/*.{md,yaml}`, and `STANDALONE_DOCS` (`doc/decisions/README.md`, `doc/decisions/00-index.md`, etc.) — it never scans `doc/decisions/ADR-*.md` (`scripts/.tests/test-doc-distribution.sh:65-80,225-239`). AC-01 also requires `ados_distribution` on ADR-0015 while the template and existing ADR-0012/ADR-0014 omit it.
   What keeps it non-material: PROOF-01 manually checks ADR-0015's front matter, the marker value does not enter the install set (the guard/installer ignore `doc/decisions/ADR-*`), and the required guard still exits 0 over its actual scope; material only if the guard were the sole proof of the record's marker validity or an invalid marker on ADR-0015 could fail a required gate.
   Suggested remediation target: contract
   Suggested fix: correct AC-10/PROOF-10 wording to the guard's real in-scope docs; either specify the `ados_distribution` value and keep it under manual PROOF-01, or drop the non-template key from AC-01.

4. [useful|minor] coverage — `chg-GH-573-contract.yaml#AC-04` (line 38), `PROOF-04`, `PH-01-S01`, `VFACT-02`, `VFACT-08` — RFIND-04
   Gap: AC-04/PROOF-04's required fact set is `strict=true`, `enforce_admins=true`, `required_linear_history=true`, the delivery-window battery figures and option 2 constraints. It omits the eight required status contexts reproduced in VFACT-02 (the ticket's Context map names "its required checks" as the rule that matters before judging every option) and the 2026-12-21 owner-comment slot-wait/cancellation evidence captured in VFACT-08. A record satisfying the literal predicate could omit the required-check topology and the latest wait/cancellation figures.
   What keeps it non-material: the ticket's Checked-by exit is the chosen option, rejected-option reasons and batch-of-three CI time, which AC-02/03/05 cover; VFACT-02/VFACT-08 supply the full facts to the author and the manual proof is the record read; material only if those context-map facts were treated as mandatory exit content rather than supporting evidence.
   Suggested remediation target: contract
   Suggested fix: extend AC-04/PROOF-04 (and PH-01-S01's action) to require the required-status-check set and the 2026-12-21 wait/cancellation evidence, or state explicitly that they are informative context.

5. [useful|minor] coverage — `chg-GH-573-contract.yaml#AC-01` (line 31), `PROOF-01`, `PROOF-04` — RFIND-05
   Gap: AC-01/PROOF-01 check only that `revisit_triggers` exists, not its content. The ticket's validity/revalidation condition ("Valid while the protection rule and the CI duration stand"; comment "Revalidate if: the protection rule changes, or CI drops well under 20 minutes") is not required or proved, although PROOF-04's `notProven` assumes the record carries a revisit trigger revalidating if the protection rule or CI duration changes. An empty list would pass the written predicates.
   What keeps it non-material: the ticket's Checked-by exit does not list revisit triggers and the template marks `revisit_triggers` optional; material only if the ticket's validity condition were read as mandatory record content.
   Suggested remediation target: contract
   Suggested fix: add the ticket's two revalidation triggers to AC-01/PROOF-01 (or PROOF-04's predicate) and to PH-01-S01.

## Decision routing

- `change`: DEC-01 (ADR-0015 as the record), DEC-02 (decision-only scope) and DEC-03 (publication/reconciliation) are recorded in the change contract; OQ-01..OQ-03 carry defaults consistent with the ticket.
- `system / precedent-setting`: the policy decision itself is routed to ADR-0015 under `doc/decisions/`; no additional decision record is proposed by this seat.
- `needs_human_input`: none at DoR. Owner acceptance of ADR-0015 is the ticket's owner-gated exit and occurs at pull-request review (AC-06/OQ-02), not as a DoR pause; the two ticket owner decisions retain their defaults until the record is accepted.

## Close

- Findings recorded in one batch: `jaiship review finding add-batch GH-573 --round 1 --reader pre-code-reader --from-file ...` — commit `54733d7b632a1d597c72efc917536f20675e53cb` (`docs(review): raise review findings`), 5 operations (`RFIND-01`..`RFIND-05`, all useful, all open).
- Round closed: `jaiship review verdict GH-573 --reader pre-code-reader --round 1 --verdict pass` — commit `44dfc92a44a56eaf433e923f88f78617ecceabf0` (`docs(review): record pass review verdict`), appended 1 `review.verdict` event, `closed: []`, `roundEarned: true` (round 1 runs for every flagged or phased change).
- State after the verdict: `pre_code_read`, shape `phased`, guard "no material finding stands" satisfied; next for the PM: `jaiship workflow next GH-573`.
- Remaining useful findings are routed (`RFIND-01`..`RFIND-03` to contract-author, `RFIND-04`/`RFIND-05` to coder per the tool's route) and must be settled before Definition of Done; none blocks delivery start.
- This readiness record is untracked (the review family commits `events.jsonl` only; the PM carries `readiness-review/readiness-iter-1.md` in a later commit). No source, contract, pm-notes or hand-edited capsule write was made by this seat; the earlier lint/preflight gate-outcome events appended to `events.jsonl` landed with the findings commit.
- Full command log: `.ai/local/readiness-reviewer/GH-573-r1.log`.

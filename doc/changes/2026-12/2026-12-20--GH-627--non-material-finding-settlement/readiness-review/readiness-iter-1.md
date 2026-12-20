# Readiness Review Iteration 1

Verdict: READY
Work Item: GH-627
Date: 2026-12-20
Pause Required: no

Reader: pre-code-reader, round 1 (`jaiship review rounds allowed GH-627 --reader pre-code-reader --round 1` → allowed=yes, ceiling=3). Bundle read at `shape=phased flags=protected-path,irreversible state=pre_code_read revision=4 bundle=sha256:5eab3d88511ed75c309432bb1605e384fdc1e3dd4a125a67f5c8bf57a027b8bb`, `missing: none`; sections fetched with `jaiship context get` (ticket, goal, facts, criteria, decisions, proofs, work, flags). Ticket read with `GITHUB_TOKEN=$(gh auth token) gh issue view 627 --json number,title,body,labels,milestone,state`: OPEN, title matches contract, labels `change` + `priority:high`, milestone `M6: Efficient change delivery` (number 7), 15 issue body facts read. No prior readiness record; `jaiship review finding list GH-627` was empty before this round. Branch `fix/GH-627/non-material-finding-settlement`, base `main-tools`; `jaiship plan validate GH-627` → `verdict=valid artifact=yaml:chg-GH-627-contract.yaml tier=full readyForDevelopment=true`; `jaiship lint change GH-627` pass (shape phases 3, activeFlags protected-path/irreversible); `jaiship preflight GH-627` → `verdict=pass checks=8 misses=0` (typed-block skipped: tracker unread, as reported).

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

Round-1 findings: 4 raised in one `review.findings.raised` commit (`acd5acd511a4806c54c143e25c14f1572c15cdf4`) — 0 material, 3 useful, 0 cosmetic (RFIND-01..RFIND-04). No facet carries a material finding.

## Reproduction

Established (command run or line read):

- **Ticket and contract alignment.** Ticket AC-01/02/03/04 map to AC-01..AC-04 and AC-05 (repository changeset/generated-plugin additions) with every criterion carrying a proof obligation (AC-01 PROOF-01, AC-02 PROOF-02, AC-03 PROOF-03, AC-04 PROOF-04, AC-05 PROOF-05/06) and every phase/step declaring paths and verify commands (PH-01 definitions/tests, PH-02 guide via `doc-syncer`, PH-03 doc-conformance/changeset/gates). Out-of-scope: NG-01..NG-05 preserve finding-lifecycle CLI/spec, materiality bar, accepted/expiry, material remediation, no production source/new test file, no tracker/config/CI changes.
- **VFACT-01:** ticket milestone and labels verified above; pm-notes intake records the three documents, text checks under `tests/checks/`, `@toolsmith` authoring before mechanical `.ados-claude` regeneration, five-package minor changeset, out-of-scope finding lifecycle CLI/materiality.
- **VFACT-02 (base defect):** `.opencode/agents/pm.md:416-426` step 5 and `:441-462` step 7 lack a materiality gate; step 5 line 422 `On NOT_READY: ... re-delegate to the matching author and re-run the gate` is unqualified, step 7 line 456 `On Status=FAIL or added remediation:` lands contract writes/reopens delivery unqualified; only line 457 accepts useful/cosmetic and reserves material acceptance for the CEO.
- **VFACT-03 (base defect):** `.opencode/agents/contract-author.md:93-95` `<finding_disposition>` and `:158` process step 8 require a disposition map and one coherent `contract revise` but neither names the material finding a revision answers nor defers a non-material finding with its reason never written.
- **VFACT-04 (base defect):** `doc/guides/change-lifecycle.md:45,391` state useful/cosmetic names no escalation; `:395` bullet `If reviewer returns Status=FAIL or adds remediation tasks:` is unqualified; `:396` adds a remediation phase and contract revise without a materiality gate; no guide statement that a non-material finding is settled without a contract revision or a code change. Frontmatter (VFACT-12) `ados_distribution: redistributable`, `id: GUIDE-CHANGE-LIFECYCLE`, `links.related_changes` ending `GH-584, GH-581, GH-616`.
- **VFACT-05:** `doc/spec/features/feature-finding-lifecycle.md:82,84,90-96,100` defines the five statuses (accepted: PM for useful/cosmetic, CEO for material; reason and expiry; withdrawn by raiser), routes design/contract/fact to the contract author through the PM, and does not require a contract revision for a non-material finding; stays out of scope per NG-01.
- **VFACT-06:** `.jaiship/config.yaml:216-223` commandPolicy allowlists `[bun,test]`, `[bun,run,scripts/checks]`, `[pnpm,typecheck]`, `[pnpm,test]`, `[pnpm,check:boundaries]`, `[git,diff]`; `:230-286` surfaceMap `protected: .opencode/agents/**`, `irreversible: .changeset/**`. `jaiship contract classify GH-627 --paths <6 declared paths> --role pm` wrote nothing and proposed path-matched `protected-path` (`.opencode/agents/pm.md`) and `irreversible` (`.changeset/gh-627-non-material-finding-settlement-minor.md`) plus history-only proposals.
- **VFACT-07:** `.ados-claude/agents/{pm,contract-author}.md` carry `GENERATED FILE — DO NOT EDIT DIRECTLY` headers; `scripts/build-claude-plugin.sh` regenerates; `tests/checks/contract-plugin-current.test.ts` asserts regeneration byte parity/roster; `AGENTS.md` delegates definition edits to `@toolsmith`; `.opencode/agents/pm.md:433-434` dispatches a definitions phase to `@toolsmith` before the coder and keeps coder steps mechanical.
- **VFACT-08:** `.changeset/config.json` fixed group is the five packages; `tests/structure/changeset-additivity.test.ts` validates additions at minor with testkit absent and non-empty body against the immutable baseline; GH-616/GH-617 changesets exist in that shape.
- **VFACT-09:** `bun test tests/checks/agent-role-conformance.test.ts tests/checks/contract-plugin-current.test.ts tests/checks/doc-conformance.test.ts tests/structure/changeset-additivity.test.ts` → **228 pass, 0 fail, 1985 expect() calls in 37.85s** (base worktree).
- **VFACT-10:** `pnpm typecheck` → exit 0 across core, adapters, cli, mcp, opencode, testkit and tests/typecheck configs, no diagnostics.
- **VFACT-11:** `tests/checks/agent-role-conformance.test.ts:225` defines `flat`, reads `.opencode` definitions at module load (`:25`), carries the GH-616 definition block (`:571-595`); `tests/checks/doc-conformance.test.ts:5660,5664` define `flatDocText`/`withoutPhrase`, `:265-277` pins change-lifecycle required tokens, `:9318-9525` carries GH-616 page-row and five-package changeset blocks with planted mutation controls.
- **VFACT-12:** guide frontmatter and doc-conformance pins verified; existing guide tokens preserved by planned edit (only bullet adds "for a material finding", no test pins the unqualified phrase; `grep "adds remediation" tests/` empty).
- **Ticket Risk surfaces claim:** the body says "no ... protected file is touched", contradicted by the surface map; contract correctly flags `protected-path` and `irreversible` and records owner gates pending (pm-notes/DEC-04/RSK-01/RSK-02). Not a contract defect.
- **Gate command basis:** `package.json:23` `check` includes `bun run scripts/checks/changeset-precheck.ts`, `pnpm test`, boundary/prompt/help/exports checks; `.github/workflows/ci.yml:494-518` `ts-aggregate` runs `pnpm check`. `jaiship brief change GH-627` shows PROOF-04 not merge-required (intentional per DEC-03; AC-04 enforced by the gates state's `gatesGreen`/quality-gates outcome).

Not reproduced (gaps, never assumptions):
- Ticket Why window metrics (15 lanes; 327 contract.written/216 revise; 155 citing a finding/74 non-material; 61/124 pre-code citations; 25/42 finding citations; 80 useful/cosmetic acceptances; GH-614 RFIND-28 8/18 revise writes) — source is window retrospective/telemetry outside the repository and the clone state root is opened only through its typed owner. Recorded as RFIND-03; no contract fact/proof rests on them.
- Runtime agent adherence to the new wording and live `review finding accept/withdraw` settlement (the CLI commands and flags were verified via `jaiship review --help`; tests prove text only, as PROOF-01/02/03 declare in `notProven`).
- Full `pnpm check`/`ts-aggregate` battery (only the four-suite base run and `pnpm typecheck` are run here; inline `pnpm check` is outside commandPolicy allowlist and the aggregate gate is checked at quality gates/CI).
- The pre_commit bundle's `ticket` section serves only the title; ticket body was read from GitHub tracker access. Recorded as RFIND-04.

## Findings

1. [useful|minor] contract — RFIND-01, `tests/checks/agent-role-conformance.test.ts`:571 (PROOF-01/TC-01 vs PH-01-S01/RSK-03)
   Gap: PROOF-01/TC-01 pin the new settlement sentence in step 5/7 sections but do not assert that the pre-existing unqualified NOT_READY (`pm.md:422`) and FAIL/remediation (`pm.md:456`) bullets are qualified on a material finding or reject the old unqualified wording; TC-03 has that negative control for the guide, TC-01 does not. RSK-03 mitigation that those bullets are qualified rests on PH-01-S01 prose alone.
   Suggested remediation target: contract
   Suggested fix: include the qualified bullet wording (or absence of unqualified wording) in PROOF-01's predicate and TC-01 in both source and generated files.

2. [useful|minor] process (outside declared scope) — RFIND-02, `.opencode/agents/contract-author.md`:176
   Gap: Outside the ticket's named anchors, residual unqualified instructions still route findings to contract revision/reopen: `contract-author.md` `<notes>`:176 says answer the returned set with one coherent `jaiship contract revise`; `.opencode/commands/review.md:118` and `review-deep.md:111` call a design/contract/fact finding a revision request unqualified; `.opencode/agents/pm.md:411` Reopen-on-gap and `:372` NOT_READY summary are unqualified. A follow-up ticket must be filed; recorded once.
   Suggested remediation target: contract

3. [useful|minor] fact — RFIND-03, ticket GH-627#Why window metrics
   Gap: The ticket's Why window counts could not be reproduced by any read-only command available to this seat (source is window telemetry/retrospective; clone state root opened only through typed owner); no contract fact or proof cites them. Repro of the three-document base defect was direct from files/tests.
   Suggested remediation target: contract

4. [useful|minor] process (tooling, outside scope) — RFIND-04, `jaiship context bundle` / `context get` ticket section
   Gap: `context bundle GH-627 --for pre-code-reader --ref GH-627` printed metadata/index only and `context get --section ticket` served only the title, so the one-call read cost seven section fetches plus `gh issue view 627`; `jaiship brief change GH-627` reports pre-code-reader read rate 400% vs 10% target (2 bundles, 8 fetches). A ticket must be filed; recorded once.
   Suggested remediation target: contract

## Decision routing

No decision needs a new record and none needs human input: OQ-01/02/03 carry defaults; DEC-01..05 are change-scoped and recorded in the contract; the ticket's three-document scope, out-of-scope boundaries and repository surface map (protected-path, irreversible) are honored; owner gates for protected-path/irreversible remain due before dod completion, not a pause at DoR (the owner answered the review-seat question). Residual unqualified prompt sentences outside scope are routed to a follow-up ticket (RFIND-02); tooling context-bundle observations to a follow-up ticket (RFIND-04).

## Gate result

READY — no facet carries a material finding and no pause flag exists (0 material, 3 useful, 0 cosmetic; all facets PASS). Close the round with `jaiship review verdict GH-627 --reader pre-code-reader --round 1 --verdict pass`, then the PM records the verdict and proceeds to `jaiship workflow next GH-627`. The `readiness-review/` files are untracked (the review family stages `events.jsonl` and commits its own append); no source, contract, pm-notes or hand-edited capsule write was made.

Full log: `.ai/local/readiness-reviewer/GH-627-r1.log`.

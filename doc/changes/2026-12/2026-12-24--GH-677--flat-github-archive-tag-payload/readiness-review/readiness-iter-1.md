# Readiness Review Iteration 1

Verdict: READY
Work Item: GH-677
Date: 2026-12-24
Pause Required: no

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

## Reproduction Evidence

Read and reproduced against contract revision 4 (bundle sha256:1e1d567d891ad69f06509be4a35be0abf2b002bae3b865cb79be6a559ed9c5d3), base ad99068401d3e76ad378e659926e9c1ac7106805.

- Ticket loaded with `GITHUB_TOKEN=$(gh auth token) gh issue view 677 --repo juliusz-cwiakalski/agentic-delivery-os --json ...`: OPEN, labels `change`, `priority:high`, body matches the contract's scope, criteria and facts.
- `packages/adapters/src/github/client.ts` lines 802-847 read: `archiveTag` posts `object: { sha: input.targetSha, type: "commit" }` at 809-818; `verifyExistingArchiveTag` reads nested `object.sha` and `message`, compares target SHA only, and the create path overwrites the returned message with `input.message` at 838-846.
- Offline injected-transport repro (`bun -e` calling `createGitHubClient.archiveTag` with a recording transport) observed POST `/git/tags` body `{"tag":"archive/2026-12-23/GH-546","message":"REQUESTED MESSAGE","object":{"sha":"111...","type":"commit"},"tagger":...}` and result `outcome: "created"` carrying the requested message even though the read-back tag object reported `message: "DIFFERENT MESSAGE"` — confirms VFACT-01 and the base-red basis of PROOF-01/PROOF-07.
- Fixtures read: `tests/behaviour/merge-production-composition.test.ts:3617-3634` and `tests/acceptance/gh-546-archive-landed-change-tag.acceptance.test.ts:258-288` parse nested `object`; `grep -rn "git/tags" tests packages` shows no other POST `/git/tags` fixture; `tests/fixtures/providers/github/transport-parity-routes.json:282-322` archive-tag route is the already-present GET-only path and `github-transport-parity.test.ts:112-129` ignores `options.input`.
- `packages/cli/src/production.ts` lines 7860-7903 and 8997-9011 read: 401/403 payload faults map to `provider.auth.rejected`, no-status payload faults stay `provider.payload.invalid`, other-status faults (including 422) map to `provider.outage`, and archive retry summary is `archive retry tag create or read-back failed` — confirms VFACT-04.
- Docs and pins read: `feature-archive.md:6,11,124-132` and `feature-adapter-ports.md:6,11,150` are at `last_updated: 2026-12-23` with no flat payload wording; `doc-conformance.test.ts:15945-16034` hardcodes `2026-12-23` and `GH-672` in `gh672FrontMatterViolations`; `feature-archive.md:11` lists `GH-546` and `GH-672`, `feature-adapter-ports.md:11` lists `GH-672` and not `GH-546`.
- Commands run: `bun test --timeout 60000 tests/behaviour/providers/github-landing.test.ts tests/conformance/github-transport-parity.test.ts` → 26 pass, 0 fail; `bun test --timeout 60000 tests/behaviour/merge-production-composition.test.ts tests/acceptance/gh-546-archive-landed-change-tag.acceptance.test.ts` → 68 pass, 0 fail; `jaiship plan validate GH-677` → valid, tier=full, readyForDevelopment=true; `jaiship lint change GH-677` → pass, 0 findings; `jaiship preflight GH-677` → pass, 8 checks, 0 misses (typed-block skipped with message "the ticket carries no typed block to check" despite the YAML block in the issue body); `jaiship contract classify GH-677 --paths ... --role pm` → path proposals first-of-a-kind, thin-coverage, irreversible and history proposals contract, first-of-a-kind, thin-coverage, data, irreversible, protected-path, security, environment-bound, consistent with active flags `contract, first-of-a-kind, thin-coverage, irreversible`.
- Not reproduced: live `jaiship archive retry GH-546 --no-service`, repeat, `jaiship archive backfill --since 2026-12-23 --apply`, and a direct live POST `/git/tags` probe were not run because they issue provider writes and `jaiship archive` is not in the repository command-policy allowlist (`.jaiship/config.yaml` admits `bun test`, `bun run scripts/checks`, `pnpm typecheck`, `pnpm test`, `pnpm check:boundaries`, `git diff`). The nested request body and lenient fixtures behind the reported provider refusal were reproduced offline; the ticket's live 422 probe remains reported ticket evidence.

## Findings
1. RFIND-01 [useful|minor] contract — `doc/spec/features/feature-adapter-ports.md:11` / PROOF-09 and TC-08
   Gap: PROOF-09's predicate says both documents "carry last_updated 2026-12-24 and related_changes including GH-677 alongside GH-672/GH-546", while `feature-adapter-ports.md:11` has never listed `GH-546` (it lists `GH-672` only; `GH-546` appears only in `feature-archive.md:11`). Read on 2026-12-24; TC-08 says "preserving GH-546/GH-672 pins", which matches per-document existing pins rather than GH-546 on both pages.
   Suggested remediation target: contract
   Suggested fix: reword PROOF-09/TC-08 to require appending GH-677 to `related_changes` while preserving each page's existing entries (GH-672 on both, GH-546 on `feature-archive.md` only).
   Route: contract-author. Non-material reason: would be material only if the written doc-conformance assertion requires GH-546 in `feature-adapter-ports.md` `related_changes` or otherwise makes TC-08 unsatisfiable against the existing page.

2. RFIND-02 [useful|minor] process — `PH-02` (`executor: doc-syncer`) vs `.opencode/agents/doc-syncer.md:69,118`
   Gap: PH-02 names `doc-syncer` as executor while its paths include `tests/checks/doc-conformance.test.ts` and `.changeset/gh-677-flat-github-archive-tag-payload-minor.md`, outside the doc-syncer role's documented doc-only allowed surface (`doc-syncer.md:69` allowed surface; `:118` safety rule). GH-672 delivered PH-02 with the same executor and paths, so this is a recurring convention tension rather than a new stall.
   Suggested remediation target: contract
   Suggested fix: keep the phase on coder or split the doc-spec step under doc-syncer and the test/changeset steps under coder, or accept the GH-672 precedent explicitly.
   Route: pm.

# Readiness Review Iteration 1

Verdict: READY
Work Item: GH-651
Date: 2026-12-23
Pause Required: no

Reader: readiness-reviewer (pre_code_read, round 1)
Contract: revision 2, bundle sha256:710c660eb9acd4c7b282fc0e7e553a5ff8458a32545c5ccfedbf306fb6e4d9c1
Tree read: 426d39d72 (branch fix/GH-651/bump-transitive-es-toolkit, base main-tools f07496658)
Shape: flagged (irreversible from `.changeset/**`). Ticket GH-651 read in full (body and its two comments, including the owner note of 2026-12-22 to remove the time-boxed es-toolkit accepted-advisory entry when bumping and keep picomatch).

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

Notes: Both findings are useful (non-material) precision defects and fail no facet. The plan
source is the contract's `work` projection: `jaiship plan validate GH-651` answers
verdict=valid, artifact=yaml:chg-GH-651-contract.yaml, tier=full,
readyForDevelopment=true. `jaiship lint change GH-651` passes with 0 findings (two measure
warnings: criteria average 43 words against guide 40, notes[0] 129 and notes[1] 165 words
against guide 120), and `jaiship preflight GH-651` passes 8 checks, 0 misses (typed-block
skipped because the ticket carries no typed block; the pm-notes note attributing that skip
to an unset tracker token is imprecise but harmless).

## Findings

1. [useful|minor] contract — contract#facts.VFACT-06 against scripts/checks/changeset/classification.ts:41,125,167 (RFIND-01, `contract`)
   Gap: VFACT-06 says DOCUMENTATION_CLASSES covers only doc prefix, README/AGENTS/CLAUDE,
   .ai/memory, .changeset and packages/testkit, "so pnpm-lock.yaml,
   scripts/checks/vulnerability-accepted.json,
   tests/fixtures/events/additivity-baseline.json and doc/spec/** are release-affecting".
   DOC-1 is `{id:"DOC-1", kind:"prefix", base:"doc"}`, and the boundary table confirms
   `docOnly("doc/spec/features/x.md", "DOC-1")`; the feature spec is documentation-only,
   not release-affecting. The conclusion still holds: pnpm-lock.yaml
   (`requiresChangeset("pnpm-lock.yaml")`), the accepted register and the fixture are
   release-affecting, so the five-package minor changeset is required (DEC-03).
   Suggested remediation target: contract (VFACT-06)
   Suggested fix: drop doc/spec/** from the release-affecting list in VFACT-06.

2. [useful|minor] contract — contract#proofs.PROOF-01, PROOF-06, PROOF-07 and work.PH-01-S05 against .jaiship/config.yaml:216-223, .github/workflows/ci.yml:75-76, scripts/checks/changeset-precheck.ts:103,125 (RFIND-02, `contract`)
   Gap: three proof predicates/observables attribute to their declared gate more than it
   checks, or cite a command the merge-base commandPolicy does not admit:
   - PROOF-07 says doc-distribution-guard exits 0 with related_changes containing GH-651 and
     last_updated reconciled, but the job runs
     `bash scripts/.tests/test-doc-distribution.sh`, which checks ados_distribution markers
     and install-set drift only; frontmatter metadata is not checked there.
   - PROOF-06 attributes the five-package/minor/non-empty-body shape to changeset-precheck;
     `scripts/checks/changeset-precheck.ts` checks only presence of an added `.changeset/*.md`
     ("satisfied on presence alone", lines 103,125). Shape is enforced by
     `tests/structure/changeset-additivity.test.ts` (TC-SYNC-011) inside `pnpm test`.
   - PROOF-01's observable/predicate and PH-01-S05 require a recorded
     `pnpm audit --audit-level high --json` summary, while commandPolicy.allow admits only
     bun test, bun run scripts/checks, pnpm typecheck/test/check:boundaries and git diff;
     the declared ts-vuln gate already spawns that audit via runPnpmAudit in
     scripts/checks/vulnerability-gate.ts.
   Suggested remediation target: contract (PROOF-01, PROOF-06, PROOF-07, PH-01-S05)
   Suggested fix: state what each gate observes (manual attestation for spec metadata,
   changeset-additivity for the changeset shape, ts-vuln gate output for the audit) and
   remove the unadmitted direct pnpm audit requirement.

## Reproduction

Commands run (all admitted by `.jaiship/config.yaml#commandPolicy.allow`, except the
read-only CLI checks lint/plan/preflight/capsule inspection), tree 426d39d72, logs in
`/tmp/opencode/gh651-ready-read-r1.log`:

| Command | Observed |
|---|---|
| `bun run scripts/checks/vulnerability-gate.ts` | `OK vulnerability-gate: 0 high/critical advisories in the committed lockfile`, exit 0 (green on base only through the GH-579 es-toolkit entry) |
| `bun test tests/checks/ci-checks.test.ts` | 64 pass, 0 fail, exit 0 |
| `bun test tests/structure/event-additivity-inventory.test.ts` | 6 pass, 0 fail, exit 0 |
| `bun test tests/structure/changeset-additivity.test.ts` | 12 pass, 0 fail, exit 0 |
| `bun run scripts/checks/changeset-precheck.ts` | `satisfied: documentation-only, 3 changed path(s); no changeset required`, exit 0 |
| `jaiship lint change GH-651` | verdict pass, 0 findings (measure warnings only) |
| `jaiship plan validate GH-651` | verdict=valid, artifact=yaml:chg-GH-651-contract.yaml, tier=full, readyForDevelopment=true |
| `jaiship preflight GH-651` | verdict=pass checks=8 misses=0, typed-block skipped (no typed block) |

Reads: `pnpm-lock.yaml` es-toolkit@1.53.0 at lines 575, 1213, 1241, 1270, 1507 and no
other es-toolkit reference; the three @commitlint dependents
(ensure@21.2.4:38, load@21.2.4:42, resolve-extends@21.2.3:39) declare `"es-toolkit":
"^1.46.0"`; root `package.json` has no es-toolkit dependency or override and
`packageManager pnpm@10.18.3`; `scripts/checks/vulnerability-accepted.json` holds
schemaVersion vulnerability.accepted.v1, picomatch expiresOn 2026-12-31 and the es-toolkit
entry expiresOn 2027-01-21 naming advisory 1254465 / GHSA-mc5p-3gj7-h877 affecting
`<1.53.1`; `tests/fixtures/events/additivity-baseline.json:66` lockfileSha256
a0c85d219bc80b68e1a4ca492bd174a7dd51758c9f0ce658c914d88d4d28d8a5 equals
`sha256sum pnpm-lock.yaml`; TC-EVT-074 asserts manifests equal baseline.dependencies and
the digest pin; `.changeset/config.json` fixed group is the five packages and
`tests/structure/changeset-additivity.test.ts` enforces five-minor, testkit absent,
non-empty body; `.jaiship/config.yaml` surfaceMap matches only `.changeset/**` as
irreversible among declared paths and confirmation is recorded (`change.classified`);
spec `doc/spec/features/feature-monorepo-scaffold-toolchain.md` line 6 last_updated
2026-12-20, line 11 related_changes ends GH-561, GH-336 with no GH-651, line 2
ados_distribution internal, line 220 vulnerability-gate wording stays true; CI declares
doc-distribution-guard (49), ts-test (345), ts-vuln (478), ts-aggregate (494); license
audit does not pin es-toolkit (`doc/legal/dependency-licenses.yaml` has no es-toolkit
entry and lockedUses traverses only runtime closure and shared tooling names); no other
file in tests/scripts/doc/spec pins es-toolkit.

Not established: the raw `pnpm audit --audit-level high --json` report body and the public
registry availability of es-toolkit 1.54.0 (both outside the command-policy allowlist;
network fetch denied), and the lockfile-only `pnpm update` outcome (not run because it
would write the lockfile). The ticket's advisory identity and vulnerable range rest on the
read accepted-register reason; the 1.54.0 availability rests on the ticket text and the
three `^1.46.0` ranges that admit it. `pnpm check` was not run (outside the allowlist);
base green is supported by lint/preflight and the green component suites.

## Decisions routed

- DEC-01 (lockfile-only bump with package.json unchanged and no override): change-level,
  recorded in the contract; no system decision record needed.
- DEC-02 (remove es-toolkit accepted entry keeping picomatch; update baseline digest):
  change-level, follows the owner comment; recorded.
- DEC-03 (five-package minor changeset, spec metadata, gate slots, rollback):
  change-level; recorded.
- OQ-01 (spec wording beyond metadata): default metadata-only accepted; the spec wording
  on line 220 remains true, so no human input or pause is required.

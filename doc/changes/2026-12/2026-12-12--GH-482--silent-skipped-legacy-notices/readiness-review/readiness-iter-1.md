# Readiness Review Iteration 1

Verdict: READY
Work Item: GH-482
Date: 2026-12-12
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

## Reproduction at the branch head (base)

- `TMPDIR=$PWD/tmp/tmpdir jaiship status --json` on this host: exit 0, stdout is a
  parseable `delivery.result.v1` envelope, and stderr carries exactly one
  `prior-identity-fallback: state-skipped` line naming `/home/juliusz/.jaiship-state`
  (current, in effect) and `/home/juliusz/.delivery-os-state` (prior, not used). VFACT-21
  and VFACT-02 reproduced; the reported defect is real on a healthy current environment.
- Scratch checkout holding both `.jaiship/config.yaml` (budget 4) and
  `.delivery-os/config.yaml` (budget 5), scratch home holding both default roots:
  `jaiship status --json` exits 0 with one `state-skipped` and one `config-skipped` line
  on stderr; `delivery-os status --json` exits 0 with empty stderr. VFACT-01, VFACT-02 and
  VFACT-19 reproduced. The alias's `data` differs from the jaiship bin's on that tree
  (prior config read on one side only) — the evidence behind RFIND-02.
- The seven cited verify vectors pass at the base: `bun test` on
  `prior-identity-notice` (15), `prior-identity-config-fallback` (18),
  `prior-identity-state-fallback` (11), `provider-policy-adoption` (37),
  `entrypoint-two-bins` (18), `doc-conformance` (76), `identity-docs` (13), 0 fail each.
  Every one matches the `[bun, test]` policy vector, so preflight admission and base
  greenness agree.
- `jaiship plan validate GH-482`: verdict=valid, artifact=yaml:chg-GH-482-contract.yaml,
  tier=full, readyForDevelopment=true. `jaiship lint change GH-482`: shape 2 phases, four
  active flags, declared paths equal the phase path union.

## Verified by read

VFACT-01/02 (`packages/cli/src/production.ts` 3041-3060, 3095-3114), VFACT-03/04
(`packages/core/src/contracts/config.ts` 117-122, 217-244), VFACT-05
(`tests/fixtures/namespace/golden/notices.ts`), VFACT-06 (`state-scope.ts` selection facts
consumed in `production.ts`), VFACT-07 (`prior-identity-config-fallback.test.ts` 225-252),
VFACT-08 (`prior-identity-state-fallback.test.ts` 161-184), VFACT-10
(`provider-policy-adoption.test.ts` 480-485), VFACT-11 (`doc-conformance.test.ts` 693-719),
VFACT-12 (`identity-docs.test.ts` 166-175), VFACT-14 (`content-inventory.test.ts` 3713-3723
and `tests/fixtures/ports/v1-contract-inventory.json` — both pin exported names only, so
the register narrowing needs no inventory edit), VFACT-16 (`.jaiship/config.yaml` 173-180),
VFACT-17 (`scripts/checks/changeset/classification.ts` 231-243 plus `.changeset/config.json`
five fixed-group packages), VFACT-18 (`ci-topology.ts` jobs; `ci.yml` `ts-aggregate` runs
`pnpm check`, which includes `changeset-precheck.ts`).

Surface sweep for the two retired literals (repo-wide, excluding `.git`, `node_modules`,
`dist`, past change folders and `.ai/local`): the four current-truth pages, two product
sources, one golden fixture and six test files — every one is in a phase path. No other
current-truth page, guide, prompt or fixture carries the token; the inventory fixtures move
not at all.

## What reproduction could not establish

- The probe-versus-read distinction behind AC-02's "prior file never opened" at the
  composition seam was not observed from outside; the delivered suite asserts read-call
  absence, which matches the existing loaded-path guarantee. No action.
- The delivery's new assertions do not exist yet; six obligations declare
  `expectedOnBase: red`, consistent with the base asserting the old truth.

## Findings

1. [useful|minor] fact — chg-GH-482-contract.yaml#facts VFACT-15 / decisions DEC-02
   Gap: the fact and DEC-02's consequence place the re-export on
   `packages/core/src/index.ts`; `grep PRIOR_IDENTITY_NOTICE_REASONS` finds it only in
   `packages/core/src/contracts/index.ts` (35-40) and the root index exports neither name.
   No step edits either index, so delivery is unaffected.
   Suggested remediation target: contract
   Suggested fix: retarget the fact (and the DEC-02 consequence) to the contracts subpath
   index so no coder adds a root-index export.
2. [useful|minor] coverage — chg-GH-482-contract.yaml#proofs PROOF-08 / tests TC-08
   Gap: the observable says "compared with the alias baseline fixture", but
   `tests/fixtures/entrypoint/alias-baseline.json` holds only version, help and
   invalidOverrideStatusJson cells; no cell covers a prior-artifact `status --json` run, and
   the alias payload differs from the jaiship bin's on such a tree (measured above).
   Suggested remediation target: contract
   Suggested fix: declare `tests/fixtures/entrypoint/alias-baseline.json` in PH-01 with its
   `capturedFrom` ancestry rule, or state the same-bin prior-artifact-free comparison.
3. [useful|minor] coverage — chg-GH-482-contract.yaml#criteria AC-02 / tests TC-02..TC-04
   Gap: the ticket's both-present human-mode cell is asserted by no test (all three compose
   in machine mode) and AC-02 names no mode while AC-01 and AC-03 name both. The notice is
   emitted at composition before mode selection (VFACT-20 read), so the requirement is
   established structurally.
   Suggested remediation target: contract
   Suggested fix: add one human-mode both-present assertion to TC-02 or state the mode.

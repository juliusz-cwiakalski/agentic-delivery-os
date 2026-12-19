# Readiness Review Iteration 1

Verdict: READY
Work Item: GH-569
Date: 2026-12-19
Pause Required: no

Reader: pre-code-reader (DoR round 1, state `pre_code_read`). Contract revision 4, bundle
`sha256:a2f1b970b18033275316619ca0363a0a1cbbc5529055ba98d54490a21d3a4e8e`, 8 sections, none
missing. Shape `phased`; active flags `thin-coverage`, `irreversible`.
`jaiship plan validate GH-569` → `verdict=valid artifact=yaml:chg-GH-569-contract.yaml tier=full
readyForDevelopment=true`.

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

No facet carries a `material` finding. Four non-material findings are recorded as
RFIND-01..04 (`review.findings.raised`, commit `3fdf34aa09d526b52ff5428d67a80be973330852`).

## Reproduction record

Ticket: GitHub issue #569 (OPEN, `bug`, `change`, `priority:high`, `planning`, milestone
`M6: Efficient change delivery`, one comment: the CEO surface check of 2026-12-19).

Established (commands run, observed result):

- Renderer-level defect reproduced on base. `bun test ./.ai/local/gh569-repro.test.ts` (scratch
  file under git-ignored `.ai/local/`; 9 pass) — a `workflow.transition` context whose
  `payload.reason` is `flag-confirmed:<64-hex>` (79 chars) renders `ok=false
  code=message.line.too-long summary=a body line is 79 characters; the cap is 72` (the ticket's
  refusal). The same token in a `payload.guards` fact is refused at 81 characters.
- The ticket's end-to-end steps (preflight complete, late 64-hex confirmation, `workflow next`)
  are green on base through GH-574's display token:
  `bun test tests/behaviour/workflow-guard-completion.test.ts -t "64-hex confirmation key"` →
  1 pass (asserts the reopen lands and `reason flag-confirmed:<16 hex>` is at most 72). The
  remaining defect is therefore renderer-level, which is the contract's declared scope.
- The ticket's template-override claim holds: `commitTypedWrite` calls `composeMessage({ context })`
  with no template layers (`packages/cli/src/production.ts:10434`); only
  `packages/cli/src/commands/message.ts` resolves layers.
- Base is green for every cited step command: `bun test tests/behaviour/message-render.test.ts`
  → 5 pass; `bun test tests/checks/doc-conformance.test.ts` → 124 pass; `pnpm typecheck` →
  exit 0.
- Facts read true: VFACT-02 (`workflow.ts:510-511`, `workflow-state.ts:364-369`,
  `workflow-guard-completion.test.ts:1278-1284`), VFACT-03 (`render.ts:175,183-187`,
  `registry.ts:20,27`, `validate.ts:109-112`), VFACT-04 (`builders.ts:199-228`), VFACT-05 (18
  context and 18 rendered fixtures; body lines at most 72, longest word 26 chars; only the 88-char
  `Findings:` trailer exceeds 72, under the 100-char trailer cap), VFACT-06
  (`doc-conformance.test.ts:5645,5649,6714`; GH-242 table row `chg-GH-242-spec.md:504` pins no
  wrap phrase), VFACT-07 (`config.json` fixed group, `classification.ts:241`), VFACT-08
  (`feature-workflow-family.md:113`, `change-lifecycle.md:96`).
- No current-truth doc besides `doc/spec/features/feature-commit-primitive.md:86` states the
  renderer wrap rule, and no test or script pins that bullet's phrases (grep over `doc/`,
  `tests/`, `scripts/`), so PH-02's edit and PH-03's new pin have no conflicting anchor.

Not established:

- CI gate `ts-aggregate` on this branch — `pnpm check` is CI-only under the command policy.
- The `jaiship: fallback.internal` code the ticket shows for the refusal — reproducing it needs a
  failing live `workflow next`; this change removes the trigger and does not touch that mapping.
- The live end-to-end reopen on a real change (state-mutating); covered by the passing behaviour
  test above instead.

Process note: before `.jaiship/config.yaml` `commandPolicy` was read, two read-only orientation
commands outside the allowlist ran (`git log --oneline -15`, `git status --short`); nothing was
written. Everything after stayed inside the allowlist.

## Facet evidence

- spec_completeness — Ticket problem → AC-01 (79-char token renders, every body line at most 72,
  token verbatim); general handling → AC-02 (paragraph and list, i.e. both `workflow.transition`
  producer-text sections: guards list facts and the reason paragraph, `registry.ts:244-253`);
  "regression test where flag-confirmed:<64-hex> renders and validates" → AC-01/TC-01; the
  ticket's Expected (`workflow next` lands the reopen with a valid body) is green on base via
  GH-574 and preserved by NG-01/AC-04. Residual out-of-scope defect: RFIND-01.
- ac_quality — Each criterion is a Given/When/Then with a numeric bound and a named test file;
  AC-01 is the ticket's named instance of AC-02. The bundle's non-gating `words-per-criterion`
  warning (87) reflects long compound statements, not an untestable one. RFIND-03.
- plan_coverage — PH-01 (S01 TC-03 characterization, S02 source, S03 TC-01/TC-02) covers AC-01
  and AC-02; PH-02 covers the AC-03 statement; PH-03 (S01 TC-04, S02 TC-05 plus the `ts-aggregate`
  gate) covers AC-03 and AC-04. Every cited command is on the allowlist.
- test_traceability — PROOF-01..04 join AC-01..04 one to one, TC-01..05 named. RFIND-04.
- cross_artifact_consistency — Ticket → goal → criteria → proofs → work agree on scope, widths
  (72 / 70), unchanged GH-574 display and unchanged validator. RFIND-02 (predicate vs decision
  layout), RFIND-01 (decision rationale vs code).
- decision_capture — DEC-01..04 and the defaulted OQ-01/02 sit in the contract; DEC-04 carries the
  rollback plan the `irreversible` add-on owes (`change-brief.ts:403-406`) and RSK-03 the owner
  sign-off. No decision record under `doc/decisions/**` covers the renderer wrap rule, so the
  spec statement is its right home; nothing precedent-setting surfaced.
- system_spec_consistency — The 72-column cap, `message.line.too-long` and its remediation row
  (`feature-result-contract.md:369`) stay true; `feature-open-items-store.md:123` describes the
  separate blockers-answer wrap and is untouched; the GH-574 statements stay untouched.
- plan_doc_update_coverage — `goal.docs` names `feature-commit-primitive.md`, the only doc that
  states the wrap rule; no quality or system doc needs an update.
- plan_code_area_coverage — Every phase declares its write paths; `wrapMessageText` has one caller
  (`render.ts:175,185`) and the export inventory pin (`content-inventory.test.ts:1587`) is
  unaffected because no export is added.
- dod_defined — Criteria, proofs, the golden byte-equality check and the `ts-aggregate` gate give
  delivery a testable done line.

Decision routing: one `change`-level decision surfaced (evidence section in or out of scope,
RFIND-01); it is the PM's to route and does not need human input at this gate.

## Findings

1. [useful|minor] cross_artifact_consistency — contract#decisions.DEC-01.why, contract#flags.risks.RSK-01;
   `packages/core/src/messages/render.ts#L166-169` (RFIND-01, category process)
   Gap: the `evidence` body section never calls `wrapMessageText` and `phase-commit-message.ts:168`
   feeds it on `commit --from-phase`. Reproduced: `derivePhaseCommitMessage` with a 92-char path
   token in a handover `done` entry refuses `message.line.too-long` (a body line is 108
   characters; the cap is 72). After this change that refusal remains, while DEC-01.why says the
   renderer invariant is restored "for every payload" and RSK-01 enumerates only paragraph and
   list. The ticket's own scenario is unaffected (`workflow.ts` attaches no evidence).
   Suggested remediation target: contract (plus a follow-up ticket the PM proposes to the human)
   Suggested fix: either widen AC-02/PH-01 to wrap evidence lines at `lineMax - 2` under the `- `
   prefix, or add an explicit non-goal for evidence and authored sections and correct the DEC-01.why
   and RSK-01 sentences; file a ticket for the residual defect.

2. [useful|minor] cross_artifact_consistency — contract#proofs.PROOF-01.predicate vs
   contract#decisions.DEC-01 (RFIND-02, category contract)
   Gap: the predicate strips a leading `reason ` from the first body line, but DEC-01 (flush, split
   at capacity, recurse, as `wrapAnswer`) renders the ticket paragraph as `reason` (6), a 72-char
   chunk, a 7-char remainder (scratch DEC-01 copy: `[6,72,7]`; base: `[6,79]`), so a TC-01 written
   to the literal predicate fails against the DEC-01 implementation.
   Suggested remediation target: contract
   Suggested fix: reword the predicate to name the layout (first body line is the bare word
   `reason`; joining the next lines with no separator equals the 79-char token) or make it
   layout-agnostic.

3. [useful|nit] ac_quality — contract#goal.scope.interfaces.API-01, contract#decisions.DEC-01;
   `packages/core/src/messages/transforms.ts#L49` (RFIND-03, category design)
   Gap: "width is guarded to at least 1" is not total. `Math.max(1, NaN)` is `NaN`, and under the
   DEC-01 recursion `word.length <= NaN` is false, so an over-width word recurses until
   `RangeError: Maximum call stack size exceeded`, where base degrades to one word per line
   (`['a','b']`). Unreachable from shipped templates (registry lint, `validate.ts:236-245`).
   Suggested remediation target: contract
   Suggested fix: state that a non-finite or sub-1 width resolves to 1 and add the case to TC-03.

4. [cosmetic|nit] test_traceability — contract#proofs TC-04, PROOF-04, VFACT-07.observed
   (RFIND-04, category contract)
   Gap: TC-04's path is `tests/checks/doc-conformance.test.ts` while its golden clause is proven
   in `tests/behaviour/message-render.test.ts`; PROOF-04 names TC-05 with no test slot; VFACT-07
   credits a "changeset additivity" rule in `classification.ts`, while
   `changeset-precheck.ts:103` is satisfied on presence alone and the shape is convention plus
   per-change pins.
   Suggested remediation target: contract
   Suggested fix: move the golden clause to PROOF-03's test reference, add TC-05 to PROOF-04 or
   its notProven wording, and reword VFACT-07.observed.

## Gate result

READY. No facet fails and no pause flag exists. Non-material findings stay open for the PM to
accept or route (`jaiship review finding accept ...` or contract revision); RFIND-01 also asks
the PM to propose a follow-up ticket for the unwrapped evidence section.

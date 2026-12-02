# Readiness Review Iteration 5 (focused delta check)

Verdict: **NOT_READY**
Work Item: GH-434 — "Typed working state and cost (structured change artifacts, T1)"
Date: 2026-12-01
Pause Required: **no**

**Scope.** Iteration 4 passed `READY` on plan v1.3. This iteration reviews **only** plan v1.4's delta — the four paths it adds to phase 1, the inventory (a) entries it writes for them, the verify line and exit criterion, and its stated decision not to scope `scripts/checks/error-table-sync.ts` — plus the independent question the brief poses: is that enumeration complete? I read the delivered (HEAD) copies of every file involved and used the coder's uncommitted working tree only to corroborate the direction of each movement. Nothing was modified or staged.

**Iteration 4's READY stands on what it reviewed**, and the delta changes no acceptance criterion, test case, phase or phase order. This verdict rests on a defect outside iteration 4's scope: one further carrier of the same identity that no phase owns.

## The five delta claims — all five verified

| # | Claim | Verification |
|---|---|---|
| 1 | Phase 1 gains exactly four paths, in no other phase | **True.** The plan diff adds four scope lines and removes none; each of the four resolves to phase 1 only. `tests/checks/operator-contract-invariance.test.ts` is correctly not scoped (it is the reader and needs no edit) and `scripts/checks/error-table-sync.ts` correctly not scoped. |
| 2a | `tests/behaviour/ceremony-nonregression.test.ts` carries the table total 177 → 185 | **True.** Delivered `:60` is `expect(ERROR_TABLE).toHaveLength(177)`, beside the ceremony-row pin at 2 (unchanged). The coder has already moved it to 185 in the working tree. |
| 2b | `tests/checks/install-error-domain.test.ts` pins `DOMAIN_KINDS.at(-1)` `install` → `change` | **True.** Delivered `:31` is `expect(DOMAIN_KINDS.at(-1)).toBe("install")`; the same test's `EXACT_CODE_DOMAIN_KINDS` and ten-install-row pins are unaffected (a three-segment `change` kind is not an exact-code kind). |
| 2c | `tests/checks/id-prefix-register-binding.test.ts` TC-IDREG-031's literal sorted row set gains `INS` | **True.** Delivered `:180` is a literal 26-entry sorted prefix list with no `INS`; the row set becomes 27. Distinct from the two counts already declared in `tests/checks/id-prefix-register.test.ts`, so this really is a third site for one identity. |
| 2d | The operator contract baseline moves `errorRowCount` 177 → 185 and its `domainKinds` tail `install` → `change` | **True.** Delivered `:103` is `errorRowCount: 177` and the `domainKinds` literal ends `…"supervise","metrics","install"`; `captureLiveContract()` derives `ERROR_TABLE.length` and `[...DOMAIN_KINDS]` and is compared with `toEqual(CONTRACT_BASELINE)`. The remaining baseline fields (`operations`, `lifecycleCapabilities`, `gapReasons`, `harnessKinds`, `tokens`, `laneKeys`, `attemptKeys`, `evidenceRefs`, the two human bounds, `configurationKeyCount`, the `opencode`/`claude` blocks) are unaffected, as the plan states. |
| 3 | A verify line for the four suites plus an exit criterion that the pin set moves as one set | **Present.** The verify line runs the three suites and the baseline's reader; the exit criterion names all four readings (`185` in every site, `DOMAIN_KINDS` ending at `change`, the baseline at `errorRowCount: 185` with a `change` tail, `INS` in the active-row set) and rejects the half-moved case. |
| 4 | `scripts/checks/error-table-sync.ts` deliberately unscoped, because `CHANGE_OPEN_ITEMS_SCHEMA_ID` is composed from name + version | **True, and verified empirically.** `change.ts` builds the id as `` `${CHANGE_OPEN_ITEMS_SCHEMA_NAME}.${CHANGE_OPEN_ITEMS_SCHEMA_VERSION}` ``, so no `change.open-items.v1` literal exists to trip the recognizer; and on the current tree `bun run scripts/checks/error-table-sync.ts` reports `entries=185 documented=185 … OK`, exit 0. The non-scope decision is correct. |
| 5 | No AC, TC, phase order or assertion changes; ledger 48/59 and ten phases | **True.** Parsed the ledger in both revisions: the AC set, the TC set and every per-phase owner are identical (`48` at `1/2/11/14/10/6/1/3/0/0`, `59` at `2/2/12/15/14/8/3/3/0/0`), ten phases, `tier.phases [1…10]` unchanged. The spec and test plan are untouched at these revisions, so no criterion moved. |

**The four sites are exactly the right ones.** Running the four suites on the current tree gives `18 pass / 3 fail`: the three failures are precisely the un-moved pins (`TC-CONTRACT-001` on the baseline, `TC-IDREG-031` on the row set, `TC-INST-105` on the kind tail) and `ceremony-nonregression` passes because the coder already moved it. The identities themselves are confirmed from the working tree: `ERROR_TABLE.length` 185, eight `change` rows, `DOMAIN_KINDS` 32 with tail `change` and last three `metrics,install,change`, distinct kinds 33 — every direction the plan states.

## Findings

### 1. [major] plan_doc_update_coverage / system_spec_consistency — a fifth carrier of the identity total is in no phase, and the discovery grep cannot find it

**Gap.** `doc/quality/test-specs/test-spec-merge-verify-deploy.md:31` states the error-table identity as current truth: "documented and machine-declared together at **177 identities** … and the reserved two-segment allowlist at **76 declared identities**; sync green both ways". After phase 1 that sentence is false (185 identities; the allowlist stays 76). The page is:

- in **no** phase's `scope.files` — phase 9's folder scope is `doc/spec/features`, so the doc-sync does not reach `doc/quality/test-specs/`, and spec §16 does not name it;
- **not** mechanically pinned — `tests/checks/doc-conformance.test.ts` has no row for it, so nothing fails and nothing will fail after the change;
- **invisible to the plan's own discovery step** — inventory (a)'s error-table grep is `grep -rn "177 entries\|176 delivered\|76 allowlisted\|BASELINE_ROWS.length + 143" tests doc/spec scripts`, which omits `doc/quality`. Inventory (d)'s family-count grep *does* include `doc/quality` and phase 4 already carries `doc/quality/test-specs/test-spec-loop-supervision.md` for that identity — so the plan treats the root as a carrier for one identity and omits it for the other.

This is the same under-enumeration class the delta exists to close, one artefact over, and it is silent: no gate, no suite and no discovery command would surface it. It is not a fifth *pin* (nothing asserts the page), which is why it survived the second delivery attempt; it is a fifth *statement* of the identity, and the plan's mandate for this facet explicitly includes quality/system docs.
**Suggested remediation target phase:** delivery_planning
**Suggested fix.** Add `doc/quality/test-specs/test-spec-merge-verify-deploy.md` to phase 1's scope (one line: the two numbers, 177 → 185 with the 76 allowlist unchanged), and widen inventory (a)'s discovery grep to `tests doc/spec doc/quality scripts` so the class cannot recur. That grep change is the durable part of this finding, and it is one word.

### 2. [minor] plan_coverage — inventory (a) under-describes the movement it already declares

**Gap.** The entry for `tests/structure/supervision-error-family.test.ts` says only that "the positional comparison against the captured baseline excludes additive kinds; the `change` kind joins that exclusion list". The file actually moves on four counts: `DOMAIN_KINDS.at(-3)/.at(-2)/.at(-1)` become `at(-4)` supervise, `at(-3)` metrics, `at(-2)` install, `at(-1)` change; the exclusion list gains `change`; and the positional slice widens from `-13` to `-21` with the eight `change` rows. The file is scoped and its suite is in phase 1's verify line, so the phase cannot pass without the movement — and the coder has in fact applied all four shifts — but this is precisely the inventory under-description that produced the two delivery stops, so the entry should name the movement it expects.
**Suggested remediation target phase:** delivery_planning
**Suggested fix.** Extend that inventory (a) entry to the tail shift and the widened slice, in the same style as the four entries the delta adds.

## Complete carrier sweep (no sixth)

Across all of `doc/` outside `doc/changes` and `doc/decisions`, the literals `177 identities|177 entries|177 machine identities|at 177|177/177` occur in exactly five pages: `feature-result-contract.md`, `feature-metrics.md`, `feature-ceremony-runner.md`, `feature-install-lifecycle.md` (all phase 1) and `test-spec-merge-verify-deploy.md` (finding 1). On the code side I swept every `toHaveLength(177|176)`, `toEqual(177)`, `: 177,`, `ERROR_TABLE.length`, `errorRowCount`, `DOMAIN_KINDS.at(…)` and literal register-row-set occurrence: every hit is either declared or provably immobile — `tests/checks/loop-contract-invariance.test.ts` captures `ERROR_TABLE.length` from the live module and compares it with itself (it cannot move, and cannot fail), and `tests/behaviour/providers/github-gate-facts.test.ts`'s `number: 178` is a pull-request number in a payload fixture. No sixth pin exists.

## Plan validity and hygiene

`./node_modules/.bin/jaiship plan validate GH-434` → `verdict=valid`, `readyForDevelopment=true`, exit 0. Note that the plan and the coder's implementation are both uncommitted in the working tree; the validation therefore covers the delta as authored.

Iteration 3's three advisories are unaffected and remain for `review_fix`: the test plan's ODR-0002 v1.2 citation, OQ-6's stale `Open` status, and the unnamed actor for phase 10's single commit.

## Verdict

**NOT_READY** — not because the delta is wrong (it is right, and every one of its six claims is verified against the delivered files and the failing suites) but because it is still one carrier short, and that carrier is unreachable by the plan's own discovery command. One plan edit and one grep root close it.

No acceptance criterion, test case, phase or phase order changed, so **iteration 4's READY stands on what it reviewed**; this verdict rests on a defect that review had no reason to look for. No owner input is required: the fix is a scope line and a grep root in `delivery_planning`.

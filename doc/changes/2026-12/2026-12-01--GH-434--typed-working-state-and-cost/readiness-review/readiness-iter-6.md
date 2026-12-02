# Readiness Review Iteration 6 (focused delta check)

Verdict: **NOT_READY**
Work Item: GH-434 — "Typed working state and cost (structured change artifacts, T1)"
Date: 2026-12-01
Pause Required: **no**

**Scope.** Iteration 5 returned `NOT_READY` on exactly two findings; plan v1.5 fixes them. This iteration reviews **only** that delta — the fifth statement carrier added to phase 1, the inventory (a) discovery restructure, the corrected `supervision-error-family` entry — and answers the four independent questions the brief poses. Delivered values were read from HEAD; the coder's uncommitted tree was used only to corroborate. Nothing was modified or staged.

**Iteration 4's READY stands on everything it reviewed, and no criterion changed here**: the spec and test plan are untouched at these revisions, the ledger parses identically at 48 ACs (`1/2/11/14/10/6/1/3/0/0`) and 59 TCs (`2/2/12/15/14/8/3/3/0/0`) across ten phases, and the delta adds one scope path, one discovery step and one corrected entry.

## Delta claims

| # | Claim | Verification |
|---|---|---|
| 1 | `doc/quality/test-specs/test-spec-merge-verify-deploy.md` joins phase 1 with 177 → 185 and the allowlist unchanged at 76 | **True and correctly scoped.** Delivered `:31` reads "documented and machine-declared together at 177 identities … the reserved two-segment allowlist at 76 declared identities". The path is in phase 1 only, and phase 1's exit criterion names the page among the five that must read 185/184 with the 76-entry allowlist unchanged. |
| 2 | Inventory (a) root widened and split into a documentation-root vanish set and a five-root read | **Present and, as written for (a), satisfiable** — see question 2. `76 allowlisted` is correctly dropped from the literal set: the allowlist stays 76, and `feature-metrics.md:262` states it as delivered truth. |
| 3 | `supervision-error-family.test.ts` entry names all four movements | **True.** The entry now names the positional shift (`at(-3)..at(-1)` → `at(-4)..at(-1)`), the exclusion list, the `-13` → `-21` slice and the expected eight-`change` tail — matching the four edits the coder has already applied in that file. |
| 4 | No AC/TC/phase/order/assertion change; ledger 48/59, ten phases | **True** (parsed both revisions). |

## The four independent questions

**1. Is the quality page the only remaining statement carrier of `177`/`176`/`+143` outside `tests` and the change/decision folders?**
**Yes — and it is now declared.** A sweep of all `doc/**` outside `doc/changes` and `doc/decisions` for `177 (entries|identities|machine|documented|rows)`, `176 delivered`, `BASELINE_ROWS.length + 14[0-9]` and `at 177` returns exactly eight occurrences in five files: `feature-result-contract.md:325`, `feature-metrics.md:262,350`, `feature-install-lifecycle.md:267`, `feature-ceremony-runner.md:341,364,392` (all phase 1) and `doc/quality/test-specs/test-spec-merge-verify-deploy.md:31` (phase 1 as of v1.5). No sixth carrier exists.

**2. Is the must-vanish assertion satisfiable after phase 1?**
**Yes, over the roots it names.** After the move, all eight occurrences above read 185/184/`+151`; the only retained literal, the 76-entry allowlist, is deliberately excluded from the set. `doc/planning` carries no hit for any of the five literals (the `177` that appears in `measurement-baseline.yaml` and `m0/backlog.md` is a different number in a different context, and neither matches the pattern). The vanish set is honest.

**3. Does the widened grep duplicate-check or contradict inventory (d)'s family-count grep?**
**No duplication — the two identities are distinct and the shared roots are consistent. But there is a contradiction, and it is the finding below:** v1.5 establishes that `tests` cannot be in a vanish set, because a suite keeps a retired number *on purpose* in a forbidden-phrase list — and inventory (d)'s grep still puts `tests` in one.

**4. Is the plan still valid?**
**Yes.** `./node_modules/.bin/jaiship plan validate GH-434` → `verdict=valid`, `readyForDevelopment=true`, exit 0.

## Findings

### 1. [major] plan_coverage — inventory (d)'s "print nothing" grep over `tests` is unsatisfiable, and the delta's own new rule says so

**Gap.** Inventory (d)'s discovery step still reads:

```
grep -rn "toHaveLength(32)\|32 families\|at 23 of 32\|the thirty-second" \
  tests doc/spec doc/planning doc/quality --include=*.ts --include=*.md
```

…"run by phase 4 and **required to print nothing**", and phase 4's exit criterion makes it binding ("the discovery greps in inventory (d) print nothing"). After phase 4 the `toHaveLength(32)` pins and the "thirty-second" prose all move to 34/fourth, so those hits disappear — but two hits **must remain**, in `tests/checks/doc-conformance.test.ts`, and they are required by the very house pattern v1.5 cites as its reason for excluding `tests`:

- `:1611` — the `feature-install-lifecycle.md` row's `required: ["exactly 32", "at exactly 32 families", …]`, whose `stale` array already accumulates 26, 27, 28, 29 and 30. Phase 4 moves 32 into `stale` (that is how 26–30 got there), so the literal `32 families` stays in the file.
- `:2403` — the `test-spec-loop-supervision.md` row's `required` "the prompt-required set at 32 families with `sync` last, `push` 31st, `provider` 30th, and `loop` 29th", whose `stale` array already holds the 29- and 30-family variants. Same movement, same retention.

So phase 4's coder faces a choice with no good option: satisfy the grep by deleting retired phrases from the stale arrays (a pin deletion, which escalation trigger 6 and the plan's no-weakening rules forbid — and which is exactly the "half-moved pin" class this change keeps hitting), or leave the pins correct and fail a declared exit criterion. The same is true for the error-table identity under `tests`: `doc-conformance`'s rows for the four moved pages will accumulate "177 entries"/"176 delivered rows"/`+143` as `stale` entries — which is why (a)'s split is right, and why (d) needs the identical split.
**Suggested remediation target phase:** delivery_planning
**Suggested fix.** Restate (d) exactly as (a) is now stated: a must-vanish set over the **documentation** roots (`doc/spec doc/quality doc/planning` — where "32 families", "at 23 of 32" and "the thirty-second" must reach zero), plus a read-and-classify step over the five-root union in which a `tests` hit must be a `stale`/forbidden phrase and never a `required` one; and make phase 4's exit criterion say the same. The parenthetical it carries today ("no stale 23..32 pin and no 'thirty-second' tail sentence survives") is the right intent, but the command it cites is broader than the intent.

### 2. [minor] plan_coverage — the v1.5 header overstates what (d) now scans

**Gap.** The header says "Both now scan the union of their roots (`tests doc/spec doc/quality scripts doc/planning`)". Inventory (a)'s two commands do; inventory (d)'s command still scans four roots and omits `scripts`. The omission is harmless in effect — `scripts/` contains no family-count literal (checked) — but the stated reason for the change ("neither identity is looked for in a place the other is not") is not yet true of the command it describes, so a later reader cannot trust the claim.
**Suggested remediation target phase:** delivery_planning
**Suggested fix.** Add `scripts` to (d)'s command, or drop the union claim to the roots each grep actually uses.

## What this does and does not change

Nothing in this delta touched an acceptance criterion, a test case, a phase or the phase order — so iteration 4's READY remains correct for everything it reviewed, and iterations 1–3's closures stand. This verdict rests on one instruction inside the delta (inventory (d)'s discovery command) that contradicts the rule the same delta introduces; the page, the scope entry and the corrected entry are all right. The fix is two sentences and one command line, and it is cheapest now, before phase 2 runs — the alternative is a third mid-phase stop, either at phase 4's boundary or, worse, on a silently weakened stale-pin array.

**Pause Required: no.** No owner input is involved: the correction is internal to `delivery_planning` and changes no requirement, no criterion and no decision.

**Record:** `doc/changes/2026-12/2026-12-01--GH-434--typed-working-state-and-cost/readiness-review/readiness-iter-6.md`

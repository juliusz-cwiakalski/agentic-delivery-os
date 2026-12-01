# Readiness Review Iteration 7 (focused delta check)

Verdict: **READY**
Work Item: GH-434 — "Typed working state and cost (structured change artifacts, T1)"
Date: 2026-12-01
Pause Required: **no**

**Scope.** Iteration 6 returned `NOT_READY` on one major (inventory (d)'s unsatisfiable grep) and one minor. Plan v1.7 repairs that and adds the live family-count pins the read step surfaced. This iteration reviews **only** that delta and answers the four questions the brief poses. Delivered values were read from HEAD; the coder's uncommitted tree was left untouched.

**Iteration 4's READY stands, and iteration 6's finding is closed.** No criterion changed: the spec and test plan are untouched at these revisions, the ledger parses identically at 48 ACs (`1/2/11/14/10/6/1/3/0/0`) and 59 TCs (`2/2/12/15/14/8/3/3/0/0`) across ten phases, and phase 4 is the only phase whose file set changed.

## Delta claims

| # | Claim | Verification |
|---|---|---|
| 1 | (d) split like (a): a documentation-root vanish set plus a five-root read-and-classify step including `scripts`, with the rule stated once in the header, and phase 4's exit criterion using the split | **True.** The general rule is stated once above the inventories ("a documentation-root hit must MOVE; a `tests`-rooted hit is read and classified, never a vanish set"), (d) now mirrors (a)'s two-step shape with `scripts` in the read roots, and phase 4's exit criterion requires the read step's live-pin set to be *exactly* the declared one, rejecting a live `32` pin outside it as an escalation. **Iteration 6's finding is closed**, and the fix is the right one: it removes the incentive to delete a `stale` phrase to satisfy a grep. |
| 2a | `provider-entrypoint-reachability.test.ts`: full-set control 32→34, mutant minus-one 31→33 | **True.** Delivered `:475` is `expect(module.PROMPT_REQUIRED_COMMANDS).toHaveLength(32)` on the control and `:388` is `.toHaveLength(31)` on the mutant that drops `provider`; the live set becomes 34, so the mutant becomes 33. Both movements are stated, and neither is visible to the `toHaveLength(32)` literal set in the mutant's case — which is why declaring the file, not widening the grep, is the correct fix. |
| 2b | `provider-alias-baseline.test.ts`: seven tail assertions `at(-7)..at(-1)`→`at(-9)..at(-1)`, `afterOther` 31→33, `after.rows` 32→34 | **True.** Delivered `:209-215` are seven `afterOther.at(-7)..at(-1)` assertions over the live `--help` rows (supervise, products, clones, loop, provider, push, sync); inserting `state` and `decisions` before `sync` shifts all seven by two, and `:229-231` pin `afterOther` 31 and `after.rows` 32 → 33 and 34. Phase 4's exit criterion names the expected `34 / 33 / at(-9)..at(-1)` state. |
| 2c | `alias-baseline.json`: the captured help cell compared byte-for-byte with live `--help`, commands 32→34, no literal to grep | **True, and the reasoning is exactly right.** The fixture's `cells.help.stdout` carries 32 command rows (tail `…clones, install, loop, provider, push, sync`) and contains no `toHaveLength(32)` string; the case compares it with `expect({...runAlias(["--help"])}).toEqual({...working.cells.help})` where `working` is that JSON. The byte-for-byte comparison *is* the pin, so the literal read step could not have found it — the plan says so and adds the path. |
| 3 | Sweep: 43 hits / 26 files / 27 carriers, all classified, 0 unowned | **Substantively true — 0 unowned — but the arithmetic does not reproduce** (see advisory 2). |
| 4 | `beforeOther` (25) and `loopOther` (26) are historical captures and do not move | **True, and this is the delta's sharpest judgement.** `:31,33` pin `PRE_CHANGE_BASELINE = "d1fff222…"` and `GH348_BASELINE = "ccc8338…"`; `captured()`/`gh348()` call `materialise(commit)` → `git show <commit>:tests/fixtures/entrypoint/alias-baseline.json`. They read the fixture **at those commits**, so editing the working fixture cannot move them, and `before.rows` (26) is on the same historical side. Only the live side (`afterOther`, `after.rows`) shifts. |
| 5 | No AC/TC/phase/order/assertion change; ledger 48/59; ten phases | **True** (parsed). The plan diff adds exactly three scope paths, all to phase 4. |

## The four independent questions

**1. Do the three files carry the pins claimed, and are the movements correct?**
Yes on all counts, read from the delivered files: `:475` 32 and `:388` 31; the seven `at(-7)..at(-1)` tail assertions plus `afterOther` 31 and `after.rows` 32; and a 32-row help cell compared byte-for-byte with live `--help`. The arithmetic of each movement (34, 33, `at(-9)`, 34 rows) is right.

**2. Are `beforeOther`/`loopOther` really `git show` materialisations that must not change?**
Yes. Both are `withoutInstall(materialise(<pinned commit>).rows)`; the commits are literal `d1fff222…` (pre-change) and `ccc8338…` (GH-348). A materialisation of a past commit is history, not a live count, and the plan's conclusion — the rollup chain shifts by two only on its live side — follows.

**3. Does the (d) read step leave any live pin in a file that is in no phase?**
**No — 0 unowned live pins**, checked two ways:
- **The command itself.** Running inventory (d)'s literal grep verbatim over `tests doc/spec doc/quality scripts doc/planning` returns 44 hits in 27 files: 7 hits in the 5 documentation files (`feature-cli-entrypoint` ×3, `feature-agents-and-commands`, `feature-provider-engine`, `feature-install-lifecycle`, `test-spec-loop-supervision`) and 37 in 22 `tests` files. Every one resolves to a phase: 21 of the tests files are phase 4's, `doc-conformance` is `[1,4,8,10]`, `feature-install-lifecycle` is `[1,4]`, and the single extra file — `tests/structure/event-additivity-inventory.test.ts` — is **phase 1's**, because its `toHaveLength(32)` is the distinct-domain-kind count (the error-table identity), not the family count.
- **The superset the floor cannot see.** Every file in the five roots that mentions `PROMPT_REQUIRED_COMMANDS` was enumerated; ten are outside every phase, and each is *derived*, never pinned: `daemon-mount-help`, `daemon-state-scope`, `install-migrate`, `projects-help`, `dispatch-reserved-word`, `event-mount-guards`, `provider-coverage-mount`, `steer-mutants`, `coordinator-production-composition`, `dispatch-help-inventory` — all iterate, `map`, `toContain`, filter, or compare a coverage inventory against the live set, so they move automatically. No `at(-N)` tail, count, or rollup pin exists in an unowned file. The plan's floor warning is honest and its `entrypoint-two-bins` example is correctly already phase 4's.

**4. Is the plan still valid?**
Yes — `./node_modules/.bin/jaiship plan validate GH-434` → `verdict=valid`, `readyForDevelopment=true`, exit 0.

## Advisories (non-gating, no action required before delivery)

1. **[minor] The two newly scoped suites are in phase 4's scope but in no phase-4 verify line.** Phase 4's exit criterion opens "THE COUNT AND TAIL, PROVEN BY EXECUTION AND NOT ONLY BY TEXT" and names the twenty suites that prove it; `provider-entrypoint-reachability` and `provider-alias-baseline` are not among them. That is the one class of pin a text scan cannot see — a mis-re-based `at(-9)` tail or an unshifted `31` mutant — and it is the same shape iteration 2 raised for the 17 pin families, which iteration 3 closed by adding a verify line. It does not gate: both files are declared, their movements are stated precisely, and a wrong re-base still fails loudly in the lifecycle battery. One extra verify line (`bun test tests/checks/provider-entrypoint-reachability.test.ts tests/checks/provider-alias-baseline.test.ts`) would make the "proven by execution" claim true of them too — worth adding, and acceptable to defer since both spawn heavy machinery (a mutant copy, a `git show` materialisation).
2. **[minor] The sweep's arithmetic does not reproduce, though its conclusion does.** The stated figure is "43 hits in 26 files … 36 in 21 `tests` files", with the alias fixture called "the 27th carrier". The command as written returns 44 hits in 27 files (37 in 22 `tests` files). The difference is exactly one file — `tests/structure/event-additivity-inventory.test.ts`, which is phase 1's and belongs to the other identity — so the numbers describe the set *after* that reclassification without saying so, and the fixture is then the 28th carrier, not the 27th. The substantive claim ("ZERO unowned") is unaffected and I confirmed it independently; only the reported counts need the caveat.
3. **[nit] One movement inside a declared file is described but not enumerated.** `provider-alias-baseline.test.ts:220` asserts `expect(withoutNew).toHaveLength(beforeOther.length + 4)`; after the change `withoutNew` is 31 and `beforeOther + 4` is 29, so the rollup must become `+ 6`. The plan says "the `withoutNew` equality gains those two rows", which covers the `toEqual` array but not this arithmetic. It is self-revealing (the suite names the length), and it is the only unenumerated movement I found in the three added files.

## What this does and does not change

Nothing here touched an acceptance criterion, a test case, a phase or the phase order, so **iteration 4's READY remains correct for everything it reviewed** and iterations 1–6's closures stand. The delta does what it claims: it makes inventory (d) satisfiable by separating a vanish assertion from a read step, and it closes the last two unowned live pins of the family identity with the exact movements. The three advisories are precision and verification-coverage items inside files the phase already owns; none of them changes a requirement or leaves a pin unowned.

**Pause Required: no.** No owner input is involved: every remaining item is internal to `delivery_planning`, and the one decision-shaped question in the artifacts (OQ-1, the `runId` identity) still carries its recorded default under decision 62.

**Record:** `doc/changes/2026-12/2026-12-01--GH-434--typed-working-state-and-cost/readiness-review/readiness-iter-7.md`

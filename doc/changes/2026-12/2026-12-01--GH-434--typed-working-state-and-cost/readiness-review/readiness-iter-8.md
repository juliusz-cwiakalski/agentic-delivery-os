# Readiness Review Iteration 8 (focused delta check)

Verdict: **READY**
Work Item: GH-434 — "Typed working state and cost (structured change artifacts, T1)"
Date: 2026-12-01
Pause Required: **no**

**Scope.** Iteration 7 passed `READY` on plan v1.7. Plan v1.8 adds the static runtime help surface that phase 4 needs and declares a phase-3 addendum for the async seam. This iteration reviews **only** that delta. Deliverable files were read from the working tree where the delta lives and from HEAD where it does not; nothing was modified or staged, and the only commands run were read-only test invocations.

**Iteration 7's READY stands, and no criterion changed**: the ledger parses identically at 48 ACs (`1/2/11/14/10/6/1/3/0/0`) and 59 TCs across ten phases, phase 3's scope still holds 39 files, and phase 4's file set moved by exactly one path.

## Delta claims

| # | Claim | Verification |
|---|---|---|
| 1 | `packages/cli/src/help.ts` joins **phase 4** with two `COMMAND_HELP` entries, an `m6PageEntry` helper, the 32→34 rendering and the declared tail | **True.** The delivered file carries `COMMAND_HELP` (`:140`), `ALL_HELP = [ROOT_HELP, ...COMMAND_HELP]` (`:1414`), `helpEntryFor`/`allHelpEntries` (`:1419`, `:1435`), the `m2PageEntry`/`m4PageEntry` helpers (`:85`, `:106`) and `renderRootHelp`, which *derives* its family list from `COMMAND_HELP.filter(path.length === 1)` — so there is no hardcoded 32 to edit and adding the two entries yields 34. No `state`/`decisions` entry and no `m6PageEntry`/`M6_REFERENCE_ROOT` exists yet, exactly as the delta says. `help.ts` resolves to `[4]` only. |
| 2 | Inventory (d) names the static runtime half and why `pnpm check:help` is necessary but not sufficient | **True, and the reason is verified.** `scripts/checks/help-guide-coverage.ts` imports only `PROMPT_REQUIRED_COMMANDS` and reads `tests/fixtures/help-guide/coverage.json`; it never imports `packages/cli/src/help`, so the gate cannot see a missing `COMMAND_HELP` entry. The inventory entry states the movements and the tail positions (`push` at(-4), `state` at(-3), `decisions` at(-2), `sync` at(-1)), which is consistent with the 34-family order. |
| 3 | Phase 4's exit criterion requires the runtime renderer to show 34 families and the four suites to exit 0 | **Present and executable.** The criterion names `renderRootHelp` at 34 with the two families immediately before `sync`, the identity-only `--version` answer for every known family, and the four suites (`entrypoint-help` TC-ENTRY-003, `entrypoint-composition` TC-ENTRY-009/TC-BIN-003, `entrypoint-bin` TC-BIN-067, `metrics-mounting`). I checked that **all four are also in phase 4's verify lines**, so "exit 0" is backed by execution rather than assertion. |
| 4 | Phase-3 addendum: async seam, additive `draft` admission, no new paths | **True — see question 2 and 3.** |
| 5 | No AC/TC/phase/order/assertion change; ledger 48/59; ten phases; phase 3's scope count unchanged | **True** (parsed; phase 3 = 39 files, ten phases, 48/59). |

## The four independent questions

**1. Does `help.ts` carry the static surface, and do those four suites fail without the two entries?**
Yes and yes. I ran the behaviour suites read-only against the current tree (phase-4 wiring present, `COMMAND_HELP` untouched) and reproduced the plan's stated failures exactly:
- `entrypoint-help.test.ts` → `TC-ENTRY-003 every known family answers --version without composing` fails with `error: state` (5 pass / 1 fail) — a missing static entry, not a version-handling bug;
- `entrypoint-composition.test.ts` → `TC-ENTRY-009 composition honesty` fails with a 32-vs-34 set comparison;
- `metrics-mounting.test.ts` → `TC-METRICS-080` fails `Expected length: 34 / Received length: 32` on the rendered root help, and `TC-METRICS-083` fails on `error: state`. `entrypoint-bin` TC-BIN-067 is the same shape and is in the verify line.

So the file is genuinely the missing half of the surface, and the gate that stayed green did so for the reason given.

**2. Is `commit-act.ts`'s `draft` admission additive — one path, consistent with the spec?**
**Yes.** The change adds one *optional* field to `CommitActRequest` (`readonly draft?: CommitMessageDraft`) and, inside the existing `resolveMessage`, one early branch that sanitises the caller's draft, runs the same `commitlint` port, runs the same `validateCommitMessage`, and returns through the same act with `transport: "none"` and `zeroSpend()`. No new act, no new staging path, no shell-out: the caller hands a rendered subject + body, so the `Repaired-By`/`Repaired-File` lines ride the delivered primitive exactly as spec v1.4 F-4/F-5 requires. The plan's claim that it "widens the ONE primitive's input, it does not add a route" is accurate.
*Pointer for `@reviewer` (not a readiness finding):* the draft branch passes `requiresBody: false`, so the delivered "a body is required when the work spans more than one area" rule does not apply to a caller-rendered draft even though `distinctAreas(staging)` is computed beside it. A typed write stages one file, so it is harmless in this change's use, but it is a policy difference the reviewer should see.

**3. Is the async conversion confined to the declared files, and does phase 3's scope already cover them?**
**Confined in substance; the declared count is loose.** The signature change is in two source files (`contracts/ports.ts`: `ChangeRepositoryPort.commit` now returns a `Promise`; `domain/change-write-transaction.ts`: the awaiting transaction) plus the third (`domain/commit-act.ts`) for the draft admission — all three in phase 3's scope. The files that had to *follow* the signature are phase 3's test files and one fixture: `change-write-{transaction,lock,revision,generation,idempotency,prevalidation}`, `capsule-classification-generation`, `open-items-write-validation`, `checks/change-write-{latency,determinism}` and `tests/fixtures/change-txn/harness.ts` (covered by phase 3's declared `tests/fixtures/change-txn` folder). Every dirty path in the tree resolves to a declared scope entry — the fixture through its folder, everything else by file. No consumer outside phase 3 awaits the port: `packages/adapters/src/file/change-open-items.ts` does not implement `ChangeRepositoryPort`, and no `packages/cli` file imports the transaction yet. So "the async signature change is confined to the four declared files" undercounts the touched set (3 source + 11 test/fixture), but the constraint it states — no undeclared path — holds.

**4. Is the plan still valid?**
Yes — `./node_modules/.bin/jaiship plan validate GH-434` → `verdict=valid`, `readyForDevelopment=true`, exit 0. I also ran phase 3's change-write verify lines against the current tree: **49 pass / 0 fail across 10 files**, so the addendum's own acceptance ("phase 3's suites re-run green") is corroborated.

## Advisories (non-gating, no action required before delivery)

1. **[minor] The declared file count understates the addendum's footprint.** Three source files changed shape and eleven test/fixture files followed; all are inside phase 3's declared scope (the fixture via its declared folder), so nothing is undeclared. Worth correcting the sentence rather than the scope, because "confined to the four declared files" reads as a testable constraint and a reviewer will count fourteen.
2. **[minor] The example-parsing half of the entry contract is not in phase 4's verify lines.** `tests/behaviour/entrypoint-help-coverage.test.ts` derives over `allHelpEntries()`: it runs every entry's `examples` through the parser (a `fallback.invocation` is a failure) and asserts each `seeAlso` target is in the coverage inventory. It needs **no edit** (it adapts), and its see-also/inventory half is covered at the boundary by `reference-page-parity` (in phase 4's verify), but a malformed example in one of the two new entries would surface only in the lifecycle battery. Adding that one suite to the runtime-help verify line is the cheapest way to make the criterion's claim complete.
3. **[nit] Several other undeclared suites derive over the new entries** (`naming-boundary`, `vocabulary-conformance`, `steer-mutants`, `namespace-doc-battery`, `provider-coverage-mount`, `projects-help`, `daemon-mount-help`, `queue-help-lifecycle`, `supervision-help`, `dispatch-help-inventory`, `event-mount-guards`). I checked each: none carries a count or tail pin of the family set — they filter, iterate, or scan for vocabulary — so none needs a scope entry or an edit. Recorded because the brief asked for any live pin outside a phase; on the help surface the answer is again none.

## What this does and does not change

Nothing in the delta touched an acceptance criterion, a test case, a phase or the phase order, so **iteration 7's READY remains correct for everything it reviewed** and iterations 1–7's closures stand. The two additions are the right shape: the runtime help surface is the half of the command surface no gate could see, and the phase-3 addendum correctly fixes an ordering problem (a half-async transaction at a phase boundary) by declaring a follow-up commit inside the phase that owns it, with no new path and no second commit route.

**Pause Required: no.** No owner input is involved: every remaining item is internal to `delivery_planning`/delivery, and the one decision-shaped question in the artifacts (OQ-1, the `runId` identity) still carries its recorded default under decision 62.

**Record:** `doc/changes/2026-12/2026-12-01--GH-434--typed-working-state-and-cost/readiness-review/readiness-iter-8.md`

# Readiness Review Iteration 4 (focused delta check)

Verdict: **READY**
Work Item: GH-434 — "Typed working state and cost (structured change artifacts, T1)"
Date: 2026-12-01
Pause Required: **no**

**Scope of this iteration.** Iteration 3 returned `READY` with all ten facets passing and zero blocking findings; that verdict stands. Delivery then stopped at plan phase 1 on one confirmed scope omission, and plan **v1.3** was written to fix it. This iteration reviews **only the delta** — the four documents it touches in `chg-GH-434-plan.yaml` (phase 1 scope, inventory (b), phase 1 exit criteria, phase 7's prose/exit criterion), the second assertion it newly declares, and the header note — and confirms that the delta changes no criterion. The spec (v1.4) and the test plan (v1.4) are **not** in the diff since the last gate and are therefore not re-reviewed.

**Iteration 3's READY stands.** The delta changes no acceptance criterion, no test case, no phase, no phase order, no assertion and no requirement.

## The delivery blocker, and whether the delta closes it

`tests/structure/event-additivity-inventory.test.ts:67` asserts `expect([...CAPSULE_EVENT_KINDS]).toEqual([...baseline.capsuleEventKinds])` against `tests/fixtures/events/additivity-baseline.json`, which held the eleven delivered kinds. Phase 1 moves the constant to thirteen and runs that suite, so its own verify line was red by construction while the fixture sat in no phase — exactly the blocker the PM recorded. The delta adds the fixture to phase 1.

## Delta findings

| # | Check | Result |
|---|---|---|
| 1 | `tests/fixtures/events/additivity-baseline.json` added to **phase 1**'s `scope.files`, to no other phase | **Verified.** Parsed the scope of all ten phases: the path appears in phase 1 alone, beside `state-additivity-baseline.json` and `event-additivity-inventory.test.ts`. The only scope line the plan diff adds since iteration 3 is this one (`git diff 0f4def834..HEAD` shows a single `+` scope entry and no `-` entry). |
| 2 | Inventory (b) corrected: each pin names the file that carries it; the other five blocks declared untouched | **Verified, and the attributions are true.** `state-additivity-baseline.json` is a `constants` map whose capsule entry is `capsule.ts:CAPSULE_SCHEMA_ID` only — it carries no kind list. `additivity-baseline.json` carries `capsuleEventKinds` (11 entries today) and nothing else about the vocabulary. |
| 3 | Phase 1's exit criterion requires the thirteen-kind equality **proven by the suite**, with the other five blocks byte-unchanged | **Verified.** The criterion now says the equality is proven by `event-additivity-inventory.test.ts`'s assertion "not by reading the fixture's text", with the two new kinds appended in their declared order and `dependencies`, `lockfileSha256`, `effectKinds`, `stateFiles`, `writableRoots` byte-unchanged. |
| 4 | Phase 7 runs the same suite against the already-moved fixture without owning the file | **Verified.** Phase 7's second verify line has always included the suite; its prose now states the fixture carries the thirteen kinds from phase 1 onward, that the phase edits no fixture, and why the path is deliberately not in its scope ("a second writer of one pin is how a half-moved fixture happens"), and its exit criterion repeats it. |
| 5 | The newly declared second assertion `expect(kinds).toHaveLength(32)` → 33 | **Verified by counting.** The delivered `ERROR_TABLE` has **32** distinct `domainKind` values (`blockers` … `watchdog`; `change` absent) and 177 rows. Adding the eight `change` rows yields **33** distinct kinds, so the claim is exact and the moved value is right. The file is already in phase 1's scope, so no path was added for it. |
| 6 | Header revision note; ownership ledger and phase count unchanged | **Verified.** Parsed the ledger in both revisions: the AC set, the TC set and every per-phase owner are identical (`48` ACs at `1/2/11/14/10/6/1/3/0/0`, `59` TCs at `2/2/12/15/14/8/3/3/0/0`, phase 10 owning neither); ten phases, `tier.phases [1…10]` unchanged. |

### Other blocks in the fixture: does this change move any of them?

I checked each of the five, against what the suite actually compares (`event-additivity-inventory.test.ts:55-106`), not against the plan's assertion:

- **`dependencies`** — compared against every package manifest's `dependencies`, `devDependencies`, `peerDependencies` and `optionalDependencies` (the suite reads only those four fields). The plan edits no `package.json`, adds no package and no dependency (`yaml` is already pinned; the register loader stays in `scripts/` and core receives a value), so the block is unchanged. **Confirmed untouched.**
- **`lockfileSha256`** — the sha256 of `pnpm-lock.yaml`; with no dependency change the digest does not move. **Confirmed untouched.**
- **`effectKinds`** — `tracker-transition`, `tracker-comment`, `commit`. The change adds no effect kind (the transaction's write uses the delivered `commit` effect), and the same test's `contracts/` telemetry/metric/trace file-set filter stays exactly three: the new contract modules are `change.ts`, `ports.ts` and `capsule-fold.ts`, none of which matches the filter, and `metrics.ts` is already counted. **Confirmed untouched.**
- **`stateFiles`** — the 22 `packages/core/src/state/*.ts` names. The plan declares **no** path under `packages/core/src/state/` (zero matches across all ten phases), so the tier's file set does not move. **Confirmed untouched.**
- **`writableRoots`** — a literal assertion over the fixture's own two placeholder strings. **Confirmed untouched.**

**No other fixture or suite carries the eleven-kind list.** I cross-referenced every file that references `CAPSULE_EVENT_KINDS`, `CAPSULE_SCHEMA_ID` or `CAPSULE_WRITERS` against the plan's scope: all are declared in a phase (`capsule-reader`, `conformance/capsule-events`, `state-additivity-baseline.json`, `v1-contract-inventory.json`, `capsule-contract`, `conformance-coverage`, `content-inventory`, `event-additivity-inventory`). The one undeclared reference, `tests/structure/memory-lint-wiring.test.ts`, needs no edit — its assertion is that no capsule kind matches `/memory/i`, and the two new kinds do not, so it passes unchanged. `tests/fixtures/capsule/harness.ts` carries an exhaustive kind switch that the two new kinds break, and it is already in phase 1's scope. **The delta is complete: the fixture was the only genuinely missing path.**

## Does the delta change any criterion?

**No.** Verified three ways: the spec and the test plan are absent from the `0f4def834..HEAD` diff (so no AC, TC, NFR, DM, EVT or risk text moved); the ownership ledger parses identically before and after; and the plan's only added scope entry is the fixture. Phase order, `tier`, `schemaVersion`, the fourteen escalation triggers and the ten-phase set are unchanged.

## Plan validity

`./node_modules/.bin/jaiship plan validate GH-434` (read-only) → `verdict=valid`, `artifact=yaml:chg-GH-434-plan.yaml`, `tier=full`, `readyForDevelopment=true`, exit 0.

## Advisory (non-gating, no action required before delivery)

One precision point, recorded because it was checked rather than because it blocks: phase 1's exit criterion says `state-additivity-baseline.json` "carries only the moved `capsule.ts:CAPSULE_SCHEMA_ID` string", while the file is a 100-plus-constant map. Inventory (b), which the criterion sits beside and which `@coder` reads first, disambiguates it exactly ("pins the `capsule.ts:CAPSULE_SCHEMA_ID` constant … and nothing else about the kind vocabulary; it has no kind list"), so the intent is unambiguous in context. A parenthetical — "(of the capsule contract)" — would remove any residual chance of a coder rewriting the whole fixture; the plan is correct as it stands and this need not delay delivery.

## Verdict

**READY.** The one delivery blocker is closed at its root (the fixture is scoped and its companion file's role is corrected), the second assertion the delta discovered is verified against my own count of the delivered `ERROR_TABLE`, no other block in the fixture moves, and no criterion, case, phase or assertion changed. Iteration 3's `READY` stands; **delivery is unblocked and phase 1 may be re-invoked** against plan v1.3. No owner input is required.

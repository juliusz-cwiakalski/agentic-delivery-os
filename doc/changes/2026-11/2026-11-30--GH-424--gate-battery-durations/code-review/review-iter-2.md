# Code Review — GH-424 (iteration 2)

- **Change**: GH-424 — M4-S53 gate battery durations (spec v1.4, test plan v1.4.2, plan v1.3)
- **Branch**: `feat/GH-424/gate-battery-durations` (base `origin/main-tools`)
- **Mode**: local (ADOS pipeline, review_fix phase, re-review)
- **Scope of this iteration**: optional pre-gate pass on iteration-1 findings F-2, F-3, F-4, F-5, F-7 (commit `e71b9fce`)
- **Status**: **PASS**
- **Blocking findings**: 0 (critical 0 / high 0)
- **New non-blocking findings**: 1 low (F-10, documentation)
- **Iteration**: 2

> Findings F-2, F-3, F-4, F-5 and F-7 are **resolved** and carried as suppressed in
> `review-iter-2.yaml` so they are not re-published. F-1 stays a recorded
> maintainability follow-up (non-blocking); F-6, F-8, F-9 stay accepted info.

---

## 1. What the fix commit changed

`git show e71b9fce --stat` (9 files, +124/−27):

| File | Role |
|---|---|
| `scripts/gate/battery-durations.ts` | F-2 flag-like suite refusal; F-3 leading-dash `--base` guards (3 sites); F-4 `--changed` owned; F-7 dead branch removed |
| `package.json` | F-5 `pretest:affected:run: "pnpm build"` (+1 line only) |
| `tests/fixtures/gate/maps/malformed-variants.ts` | F-7 `equalLengthAmbiguous` → reachable `flagSuite` |
| `tests/gate/affected-declaration.test.ts` | F-3 case (exit 2, zero git reads) + `parseBaseArguments` case |
| `tests/gate/affected-select.test.ts` | F-3 case (exit 2, zero children) |
| `tests/gate/affected-map-consistency.test.ts` | F-2 case (`flagSuite` → "flag-like suite") |
| `tests/gate/battery-durations-run.test.ts` | F-4 case (`--changed=…` refused) |
| `tests/gate/gate-wiring-invariants.test.ts` | F-5 case (pretest hook + aggregate untouched) |
| `chg-GH-424-pm-notes.yaml` | Review-1 note + "pre-gate pass taken" decision |

`spec.md`, `plan.yaml`, `test-plan.md` are **not** touched by the fix (confirmed).

---

## 2. Fix-by-fix verification

### F-2 — flag-like `suites` entry refused by name, cannot reach child argv — ✅ RESOLVED
`loadMap` (`scripts/gate/battery-durations.ts:842-851`) filters string suites and refuses any that starts with `-`:

```
the declared map … entry "<prefix>" carries the flag-like suite "-rf"; a suite filter may not start with "-"
```

Because the whole map fails to load (`map.shape`), `resolveAffected`/`runAffected` never see the entry, so a bypass flag cannot reach the `bun test` argv. The case `affected-map-consistency.test.ts` step 7 adds `["flagSuite", "flag-like suite"]` and asserts `kind`/`code === "map.shape"` and the detail marker, against the new `flagSuite` fixture (`suites: ["-rf", "tests/checks"]`). Live check: the delivered `affected-tests.yaml` (15 entries) contains no leading-dash suite and still loads.

### F-3 — leading-dash `--base` refused with exit 2 before any git read/child — ✅ RESOLVED
Guarded in three places: `parseBaseArguments` (`:1288-1290`, the CLI path), `declareAffected` (`:1044-1049`, before `evaluateDeclaration`), and `runAffected` (`:1142-1147`, before `evaluateDeclaration` and any spawn). Each returns exit `PRE_SPAWN_FAILURE_EXIT_CODE` (2) with `the --base value "<v>" is not a usable base reference`.
- Declaration case: `declareAffected({ base: "--not-a-ref", … })` → exit 2, `calls.length === 0` (zero git reads), no table, diagnostic contains `--not-a-ref` and the phrase.
- Select case: `runAffected({ base: "--not-a-ref", … })` → exit 2, `calls.length === 0` (zero children).
- `parseBaseArguments` case: `--base -x` not ok; `--base refs/heads/example-base` ok.
- Live: `affected --base -x` and `run-affected --base -x` both exit 2 with the named diagnostic.

### F-4 — `run` refuses `--changed` (and narrowing flags), zero children, exit 2 — ✅ RESOLVED
`ownedFlagOf` (`:465-477`, formerly `ownedTimingFlagOf`) now also matches `token === "--changed"` and `token.startsWith("--changed=")`. `runBattery` checks it before any spawn (`:548-553`): exit 2, zero children, diagnostic `"--changed=…" is owned by the wrapper and cannot be supplied by a caller`. The existing forbidden set (`--passWithNoTests`/`--filter`/`--bail`) is unchanged. The refusal case loop adds `--changed=refs/heads/example-base` and asserts zero calls, non-zero exit, and the flag token in the diagnostic.
- Positional forwarding intact: TC-RUN-002 forward test still passes (a path filter lands after the wrapper flags).
- Gate unaffected: `scripts.test` is `bun run … run` with no extra args, so the bare `pnpm test` forwards nothing.
- Live: `run --changed=HEAD` exits 2 with the owned-flag diagnostic (no battery spawn).
- No dangling references to the old name (`grep ownedTimingFlagOf` → none).

### F-5 — `test:affected:run` builds first; pins unchanged — ✅ RESOLVED
`package.json:17` adds `pretest:affected:run: "pnpm build"` (the only package.json line the fix commit adds). `test`, `pretest` and the aggregate `check` are byte-unchanged by the fix. New case in `gate-wiring-invariants.test.ts` asserts:
`pretest:affected:run === "pnpm build"`, `test:affected:run === AFFECTED_RUN`, `pretest === "pnpm build"`, `test === TOOL_INVOCATION`, `check` does not reference `pretest:affected:run`, and `validateScriptSurface(ROOT) === []`.

Empirical: the four `scripts.test` re-pin suites, `build-artifact-entry`, and the aggregate suites (`ci-checks`, `license-ci-binding`, `capsule-ci-parity`) ran green — **81 pass / 0 fail (7 files)**. `script-surface` → OK. The fresh-worktree end-to-end selective run stays a delivery-evidence item (INC-6), not a review gap; the hook mirrors the known-good `pretest`.

### F-7 — dead equal-length-ambiguous branch + fixture gone, reachable replacement — ✅ RESOLVED
The unreachable branch is removed (`:854-863` now only the duplicate-prefix check). `equalLengthAmbiguous` is replaced by `flagSuite`, which is exercised by the F-2 case — a reachable refusal. **No coverage lost**: the old fixture was referenced by no case (it was "misnamed and unused" per iteration 1). The retirement is consistent with test-plan v1.4.2 §F7 and plan v1.3 §F7 (the arm is unconstructible; duplicate prefixes are the refusal).

---

## 3. No regression

- **AC evidence intact**: the fix commit changes code/tests/fixtures/`package.json`/pm-notes only — not the spec, plan or test plan — so the 15 ACs keep their delivered evidence; the new cases only add coverage (gate suite 108 → **111 pass**).
- **Plan-phase scopes match**: every file the fix touched maps to a declared scope —
  `package.json`, `tests/gate/battery-durations-run.test.ts`, `tests/fixtures/gate/maps` (phase 2);
  `scripts/gate/battery-durations.ts`, `tests/gate/affected-declaration.test.ts`, `tests/gate/affected-select.test.ts` (phases 1–3);
  `tests/gate/affected-map-consistency.test.ts`, `tests/gate/gate-wiring-invariants.test.ts` (phase 4);
  `chg-GH-424-pm-notes.yaml` (lifecycle change-folder artifact).
- **No undeclared delivery file** changed: `git diff --name-status origin/main-tools...HEAD` shows only the declared delivery surface plus the change artifacts and the TDR/index (lifecycle, untouched by delivery commits).
- **Escalation triggers not hit**: the aggregate `check` string did not move; no pin was deleted or loosened; no product surface touched.
- **Static invariants green**: `script-surface` OK; `new-code-naming` 0 violations; `forbidden-literals` exit 0; `privacy-literals` exit 0.
- **Commit-range lint**: `lint-commit-range.sh --base origin/main-tools` → **PASS** (28 commits, 0 offending).
- `git status --porcelain` shows only the untracked `code-review/` directory; no tracked change from this review.

---

## 4. New findings (non-blocking)

### F-10 — low — `loadMap` doc comment names a removed refusal and omits the new one
**Location**: `scripts/gate/battery-durations.ts:749-756`
**Why it matters**: The doc comment still lists "an equal-length ambiguous pair" among the "distinct named refusals", but the F-7 cleanup deleted that branch; it also omits the newly added flag-like-suite refusal. A comment describing a refusal the code no longer has (and missing one it now has) misleads the next reader. No behavioural effect; spec DM-3 likewise still names the equal-length refusal, which is harmless because that situation is unreachable and its only constructible form (duplicate prefix) is still refused.
**Remediation**: Drop "or an equal-length ambiguous pair" and add "or a flag-like suite value" to the shape-violation list; a later doc-sync can align spec DM-3.

---

## 5. Additional observations (not findings)

- The refused-flag set in `run` covers `--changed`, the timing flags, and `--passWithNoTests`/`--filter`/`--bail`. Short forms such as `-t` are not enumerated — a pre-existing design scope, unchanged by this fix and out of the F-4 remediation; noting only for completeness.
- The fix commit's subject ends in a literal ellipsis, an artifact of the `commit` primitive's auto-generated message; the authoritative range lint passes, so this is not a merge concern.

---

## 6. Verdict

**PASS.** Every targeted iteration-1 finding (F-2, F-3, F-4, F-5, F-7) is resolved with both case-level and live evidence, no target was re-decided, and no regression was introduced: the aggregate `check` and `pretest` are byte-unchanged, the four re-pins and aggregate pins stay green, the gate/selective test suites are green (111 pass), the static invariants and the commit-range lint pass, all touched files are within declared scopes, and no undeclared delivery file changed. The single new finding (F-10) is a low, non-blocking documentation nit. F-1 remains a recorded maintainability follow-up.

**Next step**: `PROCEED` (optionally update the `loadMap` doc comment; keep F-1 as the maintainability follow-up).

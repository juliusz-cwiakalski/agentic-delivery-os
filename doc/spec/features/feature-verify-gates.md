---
ados_distribution: internal
id: SPEC-VERIFY-GATES
status: Current
created: 2026-10-31
last_updated: 2026-12-26
owners: ["engineering"]
service: delivery-os
summary: "The verify gates surface: the config-declared merge battery (default five built-ins in shipped order), cited pass/fail/unknown verdicts, structured VerifyLedgerEvaluation consumption, deterministic open-PR resolution, read-specific 404 absence, shared status vocabulary, bounded deterministic output, the shipped run's fenced, post-append-verified persistence of the EVT-1 gate-verification record with byte-identical verdicts and the full-declared-sequence gate-set identity that binds its consumption, the delivered-shape projection of that record's member gates (`member` dropped, order and count preserved) so the ledger reads back non-`torn`, the non-gating capsule `gate.outcome` append with a bounded disclosure, the per-lane in-flight gate-battery guard over `<roots.projectRoot>/gate-batteries/<changeRef>.json` (exclusive acquire `wx` mode `0600`, `4,200,000` ms staleness above the `3,600,000` ms aggregate timeout, fail-closed I/O and corrupt refusal, `overStale` liveness-confirmed operator-removal recovery, refusal summary plus wait/removal `remediationHint`, zero persisted record and telemetry) guarding the battery-starting `verify gates` modes while `--head`, `verify gate-run`, `/check` and `/check-fix` stay exempt or unguarded, the additive non-head `--quality-gates` lifecycle recorder that resolves the `verify.quality-gates-bound-ms` or adaptive host-duration bound and runs the ordered declared `package.json` `scripts.check` steps under it with a single-spawn fallback, prints the bound and elapsed time, records `elapsedMs` and finished `{step, verdict}` entries in data, failure detail and the additive `gate.outcome` payload, reads parsed test-execution counts and recorded obligation statuses for the execution-evidence gate when composed, and appends one `delivery.quality-gates.v1` outcome with one entry per declared local suite while writing no merge record and reading no ledger or CI, its green post-record exit `0` with a bounded deterministic `--quality-gates` human summary and the `post-success-render-failed` warning identity on a post-record presentation failure, the two-leg obligation runner and its closed statuses and red kinds, audited obligation waivers, the obligation watchlist and its owner gates, the reviewer's fault-set and removal mutation check, and the host-level evidence vault with eight verbs (`put`, `show`, `get`, `list`, `keep`, `archive`, `unpack`, `export`), the deterministic `delivery.evidence.package.v1` JSON+base64 package, the closed kinds including `video`, `get --out` raw-byte retrieval, destination refusals, byte-for-byte unpack restore, provenance, trust levels, retention, caps and availability, the declared fast and full gate tiers with their gate-set identities, the product tree, merge-base and toolchain identities with their exclusion rule, the identity-scoped reuse of a green full-tier outcome, and the `verify gate-run` verb, the three verify gates rows (`verify.gates.failed`, `verify.gates.unavailable`, and the narrowed-scope refusal with its `detail.suiteBreadth` evidence member), the additive `data.suiteBreadth`/`data.mirrorsJob` suite-breadth fields on both report types, the suite-map declaration's fail-closed document posture, its four-outcome breadth resolution, and its two map-side refusals with their one bounded `cause:` line, and the additive cross-repository report type: one shared definition of done over the declared member set with per-(member, gate) records, per-member CI corroboration and member verdicts, landing-ordered evidence, an untruncated blocking-member list, one review flow with a stable run identity, and the data-bearing negative report at exit 1 while the delivered member-less report keeps its literal overall and exits, and the opt-in non-gating resource span recording for gate commands, the tier runner and battery entries (one gate span plus a child per declared step with identity/ref/head/tier/step id/start/end and no raw argv)."
links:
  related_changes: ["GH-178", "GH-225", "GH-240", "GH-310", "GH-300", "GH-338", "GH-388", "GH-386", "GH-404", "GH-412", "GH-438", "GH-467", "GH-493", "GH-517", "GH-520", "GH-568", "GH-597", "GH-614", "GH-617", "GH-582", "GH-596", "GH-565", "GH-639", "GH-593", "GH-661", "GH-656", "GH-665", "GH-657", "GH-669", "GH-658", "GH-659", "GH-664", "GH-587", "GH-667", "GH-705", "GH-421", "GH-443"]
  related_decisions: ["ADR-0003", "ADR-0006", "TDR-0005", "TDR-0032", "TDR-0094", "TDR-0097", "TDR-0103"]
  contracts:
    - "packages/core/src/contracts/verify-gates.ts"
    - "packages/core/src/contracts/gate-tier.ts"
    - "packages/core/src/contracts/product-tree.ts"
    - "packages/core/src/domain/gate-tier.ts"
    - "packages/core/src/domain/gate-reuse.ts"
    - "packages/core/src/domain/product-tree.ts"
    - "packages/core/src/app/gate-run.ts"
    - "packages/core/src/domain/verify-gates-members.ts"
    - "packages/core/src/domain/verify-gates-suite-map.ts"
    - "packages/core/src/domain/review-flow.ts"
    - "packages/core/src/contracts/obligation.ts"
    - "packages/core/src/domain/obligation-run.ts"
    - "packages/core/src/domain/obligation-status.ts"
    - "packages/core/src/domain/obligation-watchlist.ts"
    - "packages/core/src/domain/obligation-mutate.ts"
    - "packages/core/src/contracts/evidence.ts"
    - "packages/core/src/domain/evidence-vault.ts"
    - "packages/adapters/src/host/evidence-vault.ts"
    - "packages/cli/src/commands/obligation.ts"
    - "packages/cli/src/commands/evidence.ts"
---

# Feature: Verify Gates

## Overview

`verify gates <changeRef>` is the M0 merge battery. It evaluates the effective
declared battery — by default the five built-in gates in shipped order:
`lifecycle-finalization`, `ci-green`, `push-parity`, `owner-gate`, and
`squash-preflight` — and returns one cited verdict (`pass`, `fail`, or
`unknown`) per gate. A declared `battery` or `both` entry is evaluated and
cited exactly like a built-in, and a `merge`-only entry never appears on the
battery. The overall result is `pass` only when every evaluated gate passes;
any `fail` is definitive; `unknown` is never a pass. The battery is evaluated
without short-circuit, so every report is complete. Its local reads are the
invoking working tree's — the change's pm-notes and that checkout's HEAD — so
under a worktree lane the battery is run from the lane's worktree, not from the
main checkout ([Dispatch Engine](feature-dispatch-engine.md#lane-worktrees)).

The command performs no merge, auto-merge, or provider mutation. It performs bounded local reads (ledger, repository HEAD/branch, CI workflow,
and the repository-committed configuration document) and at most one bounded page
or item per provider source: one open-PR page, one matched detail read, one
check-run page, and one work-item read. Those provider reads travel through the injected transport, which the production composition may supply as the GitHub CLI transport, so the command itself spawns no process of its own. One bounded configuration-document
resolution attempt is the only added access: at most one stat-class existence
probe and at most one bounded content read, with no content read when the
document is absent, performed with or without a declaration and adding no read of
any other configuration layer. It appends exactly one fenced gate-verification
record per full battery evaluation that is not refused for narrowed suite
breadth; a refused run appends neither the record nor the capsule event. The
shipped production composition supplies the delivered fenced,
post-append-verified merge-ledger append as the runtime's append seam, so a
shipped `verify gates` run persists exactly one gate-verification record per
full battery evaluation that is not refused for narrowed suite breadth. The
append is silent — no human line, no machine field, and no exit-code change —
and adds no provider or configuration read. The
report schema is `delivery.verify-gates.v1`; the envelope schema remains
`delivery.result.v1`. Both emitted report types carry two additive
optional root fields, present together or absent together: `suiteBreadth` (the
mirrored CI job's declared `suites`, in declared order) and `mirrorsJob` (that
job's declared name). They are absent when no `verify.suite-map` is declared and
on every non-report outcome; `suiteBreadth` is the CI job breadth, never the
local declaration and never a union.

When the composing surface supplies the member runtime, a change whose plan
declares `members[]` reports one shared definition of done over the declared
member set: a distinct additive report type
(`CrossRepositoryVerifyGatesReport`) carrying the same required report fields
plus `overall: pass|fail`, `definitionOfDone`, `blockingMembers[]`, and
`reviewFlow`. It reports one gate record per declared (member, gate) pair, a
per-member CI reading taken on that member's own pushed head, and a mechanical
member verdict over both; the report is data-bearing on every status and a
negative verdict is exit `1`. The delivered `VerifyGatesReport` — its literal
`overall: "pass"`, its member-less record shape, its failure envelope, and its
exits — is unchanged, and a change whose plan declares no members produces that
report byte-identically.

The durable ledger keeps its delivered record shape independently of that report:
the one appended gate-verification record carries every member gate projected to
the delivered `{id, verdict, reason, citation}` set with the `member`
discriminator dropped, while `member` stays on every report record.

## Command surface

| Invocation | Outcome |
|---|---|
| `verify gates GH-178` | Evaluate the declared battery (default five gates); a success prints the deterministic six-line human report; a failure prints the bounded gate summary. |
| `verify gates GH-178 --json` | Exactly one machine envelope on stdout; on success `data` is the full `delivery.verify-gates.v1` report, on failure there is no `data` — except a negative cross-repository report, which is data-bearing at exit `1`. |
| `verify gates GH-178 --head <sha>` | The CI-only head read: evaluate the named pushed head's required checks with no open pull request, skipping the lifecycle and pull-request gates, and append no verification record and no capsule event. See below. |
| `verify gates GH-178 --quality-gates` | The non-head lifecycle recorder: run the ordered declared `scripts.check` steps under the resolved bound, print the bound and elapsed time, and append one `delivery.quality-gates.v1` outcome with one gate per declared local suite plus additive `elapsedMs` and finished `steps` on `gate.outcome`; write no merge record and read no ledger and no CI. See below. |
| `verify gates` / `verify gates GH-178 extra` / unknown flag | Rejected before any read: a missing or empty ref is `input.value.rejected`; a third positional or unknown flag is `fallback.invocation`. |
| `verify gate-run GH-178` / `--tier fast\|full` / `--head <sha>` | Evaluate the declared tier, or reuse a matching green full-tier outcome, then record one `gate.outcome` under the tier's gate-set identity. See [Gate tiers and outcome reuse](#gate-tiers-and-outcome-reuse). |

`verify` is one top-level command with four subcommands, `change`, `gates`,
`gate-run` and `deploy`, each followed by exactly one change ref. `--head <sha>`
is a `gates` and `gate-run` value flag; `--tier <fast|full>` is a `gate-run`
value flag; `--quality-gates` is a boolean `gates`-only flag that cannot be
combined with `--head`; `change` and `deploy` take no command-specific flag.
`verify change` stays ledger-only and network-free; `verify gates`
evaluates the declared battery; `verify gate-run` runs or reuses a declared
tier; `verify deploy` reads the deploy job trace as
specified in [Merge and Verify Deploy](feature-merge-verify-deploy.md).

### The CI-only head read (`--head <sha>`)

`verify gates <ref> --head <sha>` is the mode the `pr_creation` sync tail uses to
confirm CI on a freshly pushed synced head. It resolves no delivery request and
needs no open pull request: it reads the required checks for the named head
directly and skips the lifecycle-finalization and pull-request gates. It answers
the delivered verdict (`pass`, `fail`, or `unknown`) with the delivered CI outcome
and reason tokens (`ci-green`, `ci-failed`, `ci-pending`, and the delivered
unresolved causes) for that head. `green`, `red`, `pending`, and `unknown` are the
tail's derived decision labels, not contract tokens (`green` from `pass`; `red`
from `fail` with `ci-failed`; `pending` from `ci-pending` at the bound; `unknown`
from `unknown` or an unconfirmed read at the bound). The mode adds no verdict,
reason, or failure class.

It appends **no** `merge.gate-verification` record and emits **no** capsule event.
That is deliberate: a CI-only evaluation must not feed `merge`'s freshness
envelope, so it can never be consumed as merge evidence. `merge` and
`verify deploy` reject `--head`, and the delivery tail's CI window is
`lane.ci-wait` (default 1 800 000 ms).

### The lifecycle quality-gates recorder (`--quality-gates`)

`verify gates <ref> --quality-gates` is the recorder the lifecycle
`quality_gates` step runs. It is not the merge battery and never writes merge
evidence. It resolves the repository's declared aggregate quality command — the
root `package.json` `scripts.check` entry the `verify.suite-map` local suite set
pins — and splits its flat `&&` chain into the unchanged ordered declared
steps. It runs each declared step once in declared order under one shared bound
through the delivered bounded spawn, giving each step the remaining bound time
and stopping at the first non-zero or timed-out step; a single-spawn fallback
runs the declared command unchanged (`bun run check`) when no flat `&&` chain
can be derived or when any `&&`-split segment carries shell syntax the direct
shell-less spawner cannot reproduce (operators, pipes, redirections, globs,
`$` or backtick expansions, backslashes, an environment assignment or a shell
builtin first token). The run captures at most `QUALITY_GATES_PAYLOAD_CAP_BYTES`
1 048 576 bytes of payload. It reads the declared local suite set from
`verify.suite-map`; an absent declaration or an empty local set is
`config.value.invalid` with no gate recorded.

When the declared chain is spawned as separate steps, the recorder (`runAggregate`
in `packages/cli/src/production.ts`) mints one recorder-owned invocation marker
owned by the recorder process under the target-repo scratch base before the
first spawn and passes its token in `JAISHIP_BUILD_INVOCATION_TOKEN` in every
parsed step child environment, releasing the marker in a `finally` on success,
failure, timeout or thrown error; step order, argv, timeout budget,
first-failure stop and the single-spawn fallback are unchanged. The recorder
resolves the scratch base without `node:child_process` through the non-spawning
`@delivery-os/adapters/repo` checkout identity and bounded root `.gitignore`
evaluation. For the root `pnpm check` path, root `postcheck` calls helper
`close` and root `precheck` is absent because pnpm suppresses a precheck whose
name appears in the committed `check` body containing `changeset-precheck.ts`;
instead the first package build hook under the nearest ancestor pnpm `check`
process lazily opens one root marker through the helper's open-root logic
(`bun run scripts/gate/build-once.ts open-root`), owned by that invoking pnpm
process (pid plus start identity). Under one such validated invocation the
workspace package build hooks route through `scripts/gate/build-once.ts run`
and build each package at most once when inputs and outputs validate unchanged
(digests are computed only inside a validated invocation), while any input
change, missing or corrupt output or failed build invalidates reuse; the
marker scratch base is
`<targetRepoRoot>/tmp/tmpdir/build-once-invocations/` when git-ignored and
`<resolved git-dir>/jaiship-build-once-invocations/` in an adopter repository
whose `tmp/` is not git-ignored, never a subdirectory cwd or the host state
root. Standalone `pnpm build`, `pnpm typecheck`, `pnpm test` and
`pnpm test:affected:run` invocations with no validated parent marker always
build without digest work, a stale or foreign marker or token never authorizes
reuse, and no persistent cross-invocation cache, daemon or network exists.
Marker and owner discovery reads Linux `/proc` (per-pid stat, cmdline and
`/proc/stat` boot time); where `/proc` is unavailable no marker opens, one
bounded fallback log line states marker discovery is unavailable, and every
package build runs directly with no silent behavior. The keep outcome is backed
by paired measurement on the real committed non-stubbed twenty-one-step
`pnpm check` entry point (lazy root marker open from the first package build
hook and postcheck close) and the production `runAggregate` split-step recorder
entry point with production-minted markers against the diff-pinned direct-build
candidate, disclosed with its driver and recorded outcome `keep` in the change's
committed measurement.md.

The unchanged `scripts.check` chain contains `pnpm test` at its declared
position, which runs the battery wrapper
`bun run scripts/gate/battery-durations.ts run` with no caller flags, so both
`pnpm check` and this recorder reach the wrapper defaults. The wrapper runs its
main `bun test` child with the default `--parallel=2`
(`DEFAULT_TEST_PARALLEL_WORKERS = 2`); a caller-supplied `--parallel` or
`--parallel=<n>` replaces the default once and is forwarded once. The
contention-sensitive live-tree reader suites in `PARALLEL_ISOLATED_SUITES`
(`tests/checks/forbidden-literals.test.ts`,
`tests/checks/privacy-release.test.ts` and
`tests/checks/namespace-gate-binding.test.ts`) are excluded from the main child
through repeated `--path-ignore-patterns` occurrences, verified through the
injectable existence check, and run in a dedicated serial
`bun test --max-concurrency=1` child with the timing flags and no `--parallel`
after the main child and before the final wall-clock child, never removed or
skipped; an explicit-target invocation runs only the requested targets and only
declared isolated suites among them, injecting no unrelated isolated suites.
The final serial wall-clock child stays exactly `bun test --max-concurrency=1`
over the `WALL_CLOCK_BUDGET_SUITES` (`tests/conformance/dispatch/dispatch-parity-battery.test.ts`)
with the timing flags and no `--parallel`, while the two transferred latency
suites in `DEDICATED_CI_ONLY_SUITES` are excluded from every local child through
repeated `--path-ignore-patterns` occurrences, filtered out of `run-affected`,
and run only in the dedicated non-advisory `ubuntu-latest` CI job
`ts-wall-clock-budgets` (display name `TS wall-clock latency budgets`), their
sole CI execution, so `ts-test`/`pnpm test` runs neither suite. TDR-0098's role
is unchanged (GH-661): its text stays as recorded, its timeout policy and
two-phase serial-section mechanics remain authoritative for the kept local
dispatch-parity suite and the per-test timeout policy, and the transferred
membership of the two latency suites belongs to the dedicated
`ts-wall-clock-budgets` CI job; amending or superseding TDR-0098 is a separate
owner-accepted decision act outside this change. Release and rollback (GH-661):
released on the next `main-tools` build with no feature flag, migration, schema,
state or published-content change; rolling back reverts the change commits (the
`ci.yml` dedicated job, topology and pin edits,
`WALL_CLOCK_BUDGET_SUITES`/`DEDICATED_CI_ONLY_SUITES` wiring and pins, docs and
the changeset) restoring prior wiring while keeping local coverage. GH-661 preserved coverage: every numeric latency budget, sample rule and harness timeout is unchanged (TC-DAEMON-121 cancellation 250 ms and stop 1 000 ms over five samples under a 60 000 ms timeout; TC-PROJ-037 p95 500 ms text/json, 4 000 ms 200-entry and 10 ms maintenance over ten samples under a 120 000 ms timeout), and dispatch parity (TC-PARITY-001..005 with their two 60 000 ms timeouts and 30 000 ms guards), TC-WATCHDOG-060 (30 000 ms guards) and deterministic daemon cancellation and durable release semantics remain in the local battery. The wrapper refuses `--changed`, `--shard` (with `--shard=<n>`),
`--filter`, `--passWithNoTests`, `--bail` and the wrapper-owned timing flags
before spawning any child, keeps full suite breadth, the timing report,
`--update-timings`, truncation once before the first child, the budget target
and affected selection unchanged, and both `run-affected` arms add the default
parallel token to their non-final children. Duplicate test registration under
parallel workers is removed by moving shared helpers from `*.test` modules into
non-test `*-support.ts` modules without dropping any test or assertion, never
with `--no-isolate` or runtime filtering. No new typed verify configuration key
is added: `.jaiship/config.yaml`, `bunfig.toml` and
`doc/spec/features/feature-config-layer.md` (six verify keys) stay unchanged.
The change's committed `benchmark.md` records the PH-03 measured default
`--parallel=2` batteries finishing in at most 1,440 s each against the
same-head serial reference with equal executed test count, suite set and
verdicts.

The aggregate bound resolves from the declared configuration key
`verify.quality-gates-bound-ms` (a positive integer number of milliseconds, at
most the 2 147 483 647 ms timer ceiling) when present: a configured positive
integer wins as-is up to the 2 147 483 647 ms timer ceiling with origin
`configured`. An absent key resolves `max(3 600 000, ceil(2.5 * median(last
five green verdict-pass non-timed-out durations)))` with origin `adaptive`,
clamped to the 2 147 483 647 ms timer ceiling, and when no green verdict-pass
run is recorded the bound is the 3 600 000 ms floor with origin `default`.
`QUALITY_GATES_TIMEOUT_MS` is the 3 600 000 ms floor and default of that bound.
A declared value that is not a positive integer number, or is greater than the
2 147 483 647 ms timer maximum (2^31 - 1), is refused `config.value.invalid`
naming `verify.quality-gates-bound-ms` before any aggregate step runs. Each
quality-gates run appends one compact single-line JSONL record under schema
`delivery.quality-gates.run.v1` with `changeRef`, `elapsedMs`, `timedOut` and
the additive computed `verdict` (`pass` or `fail`; a timed-out or non-green run
carries `fail`) to the repository-shared host-local
`<projectStateRoot>/quality-gates-runs.jsonl` store in one atomic append write
with no read-modify-write; the file is created with mode `0600` beside command
telemetry and the append is non-gating, and the reader parses line by line and
skips malformed or torn trailing lines. Legacy records without `verdict` remain
readable but are skipped by the adaptive reader. The adaptive sample reads the
latest five green verdict-pass non-timed-out records with positive finite
`elapsedMs`, so failed, timed-out and legacy verdict-less runs are recorded for
observability but never enter the sample or change the bound. A host whose
batteries never finish under the 3 600 000 ms floor therefore stays on that
floor, and declaring `verify.quality-gates-bound-ms` is the operator escape.

The command prints the effective bound, its origin and the elapsed run time in
human output (`boundMs=<n> origin=<configured|adaptive|default>`,
`elapsedMs=<n>`), one line per finished step, and one line per declared local
suite entry with its verdict and reason without requiring citation fields. A
non-green or timed-out human render uses the same header form (binary, change
ref, `fail`, passed/total), the bound, origin and elapsed lines, a
`timedOut=true` marker line when the run timed out, the finished step lines and
the suite verdict and reason lines. Green
machine data carries `boundMs`, `boundOrigin`, `elapsedMs` and the finished
`{ step, verdict }` entries. A non-green or timed-out result carries no `data`
and reports `verify.gates.failed` at exit `1`; its error detail carries
`boundMs`, `boundOrigin`, `elapsedMs` and the bounded finished `{ step, verdict }`
entries.

When the composition supplies execution-evidence reads (`readExecutionEvidence`), the
recorded verdict additionally goes through the #93 test-execution evidence gate
(`evaluateQualityGateEvidence`): green requires the aggregate command to exit
zero without timing out, parsable counts showing at least one executed test,
selected not greater than executed, and zero failed, and every
`requiredForMerge` obligation to be a fresh `PASS` on the current merge
candidate with an available vault evidence body. Any failure names the
offending obligation id and evidence reference; the data carries an `evidence`
object with `verdict`, `reason`, `references` and per-obligation `obligations`
outcomes. The reason is `aggregate-check-passed`/`failed`/`timed-out` without
the gate; with it, a non-green gate still answers `verify.gates.failed` and the
merge gate does not accept a non-green outcome.

The run appends one `gate.outcome` capsule event under the `verify` writer with
the gate-set identity `delivery.quality-gates.v1:<local suite ids>`, one
`{ gateId, verdict, reason }` entry per declared local suite, each carrying the
one aggregate exit verdict and the reason `aggregate-check-passed`,
`aggregate-check-failed`, or `aggregate-check-timed-out`, plus the additive
`elapsedMs` and `steps` entries (each step label bounded to 120 characters). The
4096-byte capsule payload cap shrinks per-suite reasons first (a shared marker,
then a truncated first reason, then empty reasons), and when even the empty
reasons plus the steps breach the cap it drops trailing `steps` entries to the
longest prefix that fits while keeping `gateSet`, `headSha`, `gates` and
`elapsedMs`. The event key stays `gateSet:verdict` at the head SHA, so a
repeated same-verdict run at an unchanged head appends no second `gate.outcome`
event (duplicate), while a later different verdict at that head supersedes the
earlier one and appends its own event; a repeated timed-out run still reports
elapsed time and finished steps in the error detail and appends its host-local
run record. A non-zero or timed-out run reports `verify.gates.failed` at exit
`1` after the same append. It writes no `merge.gate-verification` record, reads
no pm-notes ledger, no gate-set declaration and no CI, and adds no error-table
row.

After the `gate.outcome` record is written, a green `--quality-gates` run exits
`0`. The quality-gates human output is a bounded deterministic summary rendered
by the verify definition's own `humanText` dispatch without citation dereference
or captured aggregate output: a header
`${brand.binaryName} verify gates <changeRef>  quality-gates  <verdict>  <passed>/<gates>`,
the bound/origin line (`boundMs=<n> origin=<configured|adaptive|default>`), the
`elapsedMs=<n>` line, one line per finished step, one
`<id>  <verdict>  reason=<reason>` line per gate, and one bounded
`capsule: not appended (<code>)` line when the optional capsule disclosure
reports `appended: false` (the disclosure code, or `unknown` when absent). A
post-record presentation failure — a failing `exitProjection`, `humanText` or
stream creation after the handler succeeded and the record landed — never
reclassifies the recorded success: the successful data and its computed
projected exit code remain intact (`0` only for a success projection; a
non-success projection such as `user-validation` or `attention` at exit `1`, or
`platform-provider` at exit `2`, keeps its projected exit code), only the
failed human text and stream are reset, and stderr carries the redacted warning
line `${brand.binaryName}: warning: post-success-render-failed` in every mode
rather than `fallback.internal` at exit `2`. The JSON payload and `gate.outcome`
record shape stay unchanged. A `runCli`-derived `fallback.internal` failure
envelope carries its bounded identifier-only `detail.underlying` identity under
[Result Contract](feature-result-contract.md).

**Bounded quality-gates failure diagnostics (GH-656).** A failed quality-gates
run additionally reports bounded diagnostics that name the failing declared
step and the observed Bun failing test cases with repository-relative files.
The full aggregate output is ANSI-stripped and scanned before tailing, so an
early Bun `(fail) <describe> > <case> [ms]` line is found even in a long
stream and paired with the nearest preceding safe repository-relative
`<path>:` header. Entries are capped at 20 per list, fields at 120 characters
and each redacted output tail at 2048 UTF-8 bytes, with disclosed omissions
and truncations (`omittedSteps`, `omittedCases`, `omittedEvidence`,
`truncatedFields`). Registered-credential redaction and host-root scrubbing run
before any write or emission, and unsafe paths are omitted rather than
rewritten (absolute, home `~`, parent-relative, URL, redacted marker or
non-extension). An evidence-only failure lists the proof IDs and statuses up
to 20 entries with disclosed omissions and emits no fictional failing case or
file. Unparseable or malformed runner output never throws: it reports the
known step, sets `parsing=unparseable` and a bounded parsing-limitation message
without inventing a test or file; recognized output with at least one failing
case reports `parsing=parsed`, an evidence-only failure reports
`parsing=evidence-only`, and no runner input reports `parsing=none`. The
diagnostics document is an atomic checkpoint at
`<projectStateRoot>/quality-gates-diagnostics.json` under schema
`delivery.quality-gates.diagnostics.v1`, written to a temporary file in the
same state directory with mode 0600 and renamed into place after each
completed declared step and on timeout or stop, with state `incomplete` until
the handler records `passed`, `failed` or `timed-out`. A partial, timed-out or
interrupted result never counts as green, no pass `gate.outcome` is appended
for an unavailable or interrupted run, and a checkpoint write or redaction
failure is swallowed non-gatingly and never changes the verdict, exit code or
report. The JSON failure `error.detail.report.diagnostics` carries the
structured diagnostics without `stdoutTail` or `stderrTail`, so every emitted
diagnostics string is at most 120 characters and survives the 512-character
`detail.report` projection unchanged, while the full redacted
<=2048-UTF-8-byte tails live in the checkpoint and in the success
`data.stderrTail` produced by the same redacted UTF-8-byte tail helper. The
human failure output appends deterministic lines naming the failing step,
failing case/file pairs, omissions, parsing state, limitation and evidence
statuses without printing raw tails, while green human output is unchanged.
Existing verdicts, reason tokens and `gate.outcome` payload keys stay
unchanged, no raw log enters capsule events, `events.jsonl` or state records,
and the `quality-gates-runs.jsonl` format is unchanged.

**Pre-slot admission precheck and revalidation (GH-657).** Before the per-lane
marker or a gate-battery slot is acquired and before any aggregate spawn, the
lifecycle quality-gates recorder evaluates a pure admission precheck over
prerequisite head, path and proof facts (`evaluateQualityGatesAdmission` in
`packages/core/src/domain/verify-gates.ts`, typed by the additive
`VerifyGatesAdmission*` contracts in `packages/core/src/contracts/verify-gates.ts`).
A required proof obligation (`requiredForMerge`) that is missing, stale,
non-PASS or lacks an available evidence body refuses `verify.gates.failed` at
exit `1`, naming the proof ID, its actual status and an applicable remediation
(`jaiship obligation run <ref> --leg candidate --id <PROOF-id>`). A failed
required read — the contract, capsule events, evidence vault read failure, head,
paths or surface map — refuses `verify.gates.unavailable` at exit `2` and
reports the fact as unavailable, never as missing; an absent or unusable
evidence body (a vault `change.ref.unresolved` refusal or availability
`missing`, `expired` or `integrity-failure`) stays a proof finding under
`verify.gates.failed` with the proof ID, status and remediation. An
unresolvable head or a blocking lint finding (`change.paths.out-of-scope`,
`change.map.protected`, `change.map.narrowed` and other blocking lint findings)
refuses before any slot acquisition, while a `change.paths.undeclared` warning
for a path inside a declared covered directory remains a warning only and the
change stays admissible. The precheck never requires test counts, aggregate exit
status or any result the invocation itself produces: fresh-PASS required proofs
(or no required obligation) admit, and the admissible fixture runs the aggregate
exactly once with its measured exit status, parsed counts and post-run evidence
deciding the verdict. Production composes admission facts locally with zero
provider transport calls and zero credential reads: head and tree digests from
the existing local git reads; path facts from a local-only lint runtime that
reuses the existing lint change and surface-map classification rules over local
merge-base changed paths, contract store and pm-notes milestone with no tracker
observation and no second classifier; and proof facts from the existing
obligation proof facts and evidence vault reads. An absent admission seam keeps
the delivered handler behavior. The shared `obligationProofFactsOf` reader lets
a thrown vault read propagate rather than swallowing it into missing evidence,
so post-run `readExecutionEvidence` and dod/brief preserve unavailable
`verify.gates.unavailable` classification and are never reported as missing
evidence or `verify.gates.failed`, while the production admission seam reports
the evidence fact unavailable. A throwing `readAdmission` failure is classified
by its failing fact kind — `head`, `paths` or `evidence`, with a contract read
mapped to `paths` and an untagged failure falling back to `evidence` — and
refuses `verify.gates.unavailable` with status unavailable and zero slot
acquisitions, waits, aggregate spawns or green records. The security acceptance
carrier at `tests/acceptance/gh-657-quality-gates-admission.acceptance.test.ts`
exercises these local-only composition, privacy, thrown-vault and fact-kind
statements.

After the slot wait and before the aggregate spawn, and again after the aggregate
run and before any run record, diagnostics checkpoint, capsule event or green
`gate.outcome` is recorded, the recorder re-reads and revalidates head, tree and
required-proof freshness against the admission baseline. Drift — a changed head,
a changed tree digest or a changed required-proof status or freshness — releases
any held slot, names the changed fact (old and new values), and returns
`verify.gates.failed` with no green `gate.outcome` or run record for either
unverified head; an unchanged admissible fixture records green normally. The
slot lease is held until the final settle and released in a `finally` on every
path. Every known blocking defect or unresolvable read refuses before any slot
acquisition, wait, aggregate spawn, diagnostics checkpoint, run record or green
record (zero acquisitions, zero waits, zero spawns, zero green records). A
seeded missing-prerequisite refusal returns in under 60 000 ms (one minute) of
real elapsed time measured with a real clock, not a fake-clock assertion.

Refusal reuses the existing `verify.gates.failed` and `verify.gates.unavailable`
error-table rows (no new error-table row) and names the applicable next command
in `error.summary`; every unavailable detail, bounded thrown error text and
refusal `error.summary`, `detail.report.admission.reason`, finding detail and
remediation pass through the diagnostics redactor (registered secrets, checkout
and cwd, host root and home) so a refusal carries no absolute host root,
registered secret value or raw error path; when no redactor is supplied, raw
thrown error text is omitted in favour of a bounded fact-kind phrase; it adds
the bounded `detail.report.admission` (`code`,
`reason`, `findings`, `omittedFindings`) with at most 20 findings and every
string at 120 characters, disclosing omissions, and carrying only paths, proof
IDs and refs (never file contents, raw output, secrets or absolute host paths).
Existing report, diagnostics, verdict and reason fields, `gate.outcome` keys,
`quality-gates-runs.jsonl` and the diagnostics checkpoint format stay unchanged,
and an admission refusal appends no `gate.outcome`, diagnostics checkpoint or
run record.

Every quality-gates refusal summary — admission and post-run/execution-evidence,
local-suite, slot store or wait, run and head-read — is scrubbed through the
runtime diagnostics redactor (registered secrets, checkout and cwd, host root
and home) and bounded before emission, so neither JSON nor human output carries
an absolute host root, registered secret value or raw error path; when no
redactor is supplied, raw thrown error text is omitted in favour of a bounded
fact-kind phrase such as `the aggregate quality-gates execution evidence read
failed: unavailable`. The existing `verify.gates.unavailable` code, verdicts,
bounds and zero-counter behavior stay unchanged, and the AC-11 post-run fixture
seeds a host path in its thrown vault error and asserts that path never appears
in `error.summary` in JSON or human output.

**Systemic integration-base failure classification (GH-667).** Before the
per-lane marker or a gate-battery slot is acquired, the lifecycle quality-gates
recorder consults one bounded host-local project-state artifact at
`<projectStateRoot>/systemic-base-failures.json` under schema
`delivery.systemic-base-failure.v1`, mode `0600`. The entry identity is the
repository identity, the exact full integration SHA and the sorted unique check
names (trimmed, deduplicated and sorted ascending; at most 20 check names, each
at most 120 characters). Check names come from the actual failing finished
steps when the aggregate reports them, mapped to the declared local suites by
bounded token matching on each suite identifier (with singular/plural
variants), an unmapped failing step string staying verbatim; when no failing
finished step is mapped, the literal declared aggregate command maps to the
declared local suites, falling back to the declared local suite set. CI job
names are canonicalized into the same stored identity only through the exact
local suite id, the declared suite-map jobs mapping and a strict job-name
vocabulary and rule that accepts only matched suite tokens plus the fixed noise
tokens `ts`, `ci`, `check`, `checks`, `suite`, `suites`, `job`, `enforcement`,
`aggregate` and `workflow` with exactly one matched suite, while arbitrary
names stay verbatim and any unmapped name also stays verbatim; when several
failures map,
the stored checks are the intersection of their local suites when nonempty and
otherwise the normalized names. The same canonical identity applies to positive
base-evidence recording, candidate confirmation and refusal matching, so a real
CI job name such as `TS tests` maps to the declared local suite `tests`. Each
entry carries positive base evidence of kind
`integration-base-observation` with `baseSha` equal to that exact integration
SHA and `observedAt`, an optional bounded `fixRef` of at most 120 characters,
`classifiedAt` and `expiresAt`; evidence is accepted only from a complete,
available, non-timed-out, untruncated, within-budget observation at that exact
base with matching normalized observed checks, and evidence from another pull
request, another repository, a same job name only, a wrong SHA, or an
incomplete, unavailable, timed-out, truncated or over-budget read never
classifies. The document keeps the newest 100 entries and evidence expires 24
hours (`86_400_000` ms) after `classifiedAt`; an expired entry never matches. A
read is bounded to 524_288 bytes and treats a missing file as absent and an
unreadable file, external content over the cap, a wrong mode, malformed JSON or
a wrong schema as unavailable. A write serializes through the exclusive lock
`systemic-base-failures.lock` mode `0600` (up to 40 attempts 50 ms apart with
stale takeover after 10 000 ms): it performs a locked merge under the lock
keeping the newest entry per key and the newest 100 entries, serializes compact
JSON and trims the oldest entries until the write-side 524_288-byte serialized
document budget is satisfied so every written record stays readable regardless
of JSON escaping cost for quote, backslash or control characters, and always
keeps the newest entry; a single newest entry that alone exceeds the cap refuses
the write non-gatingly and leaves the previous document intact. The write lands
through a mode-`0600` temporary file and atomic rename. The artifact is a
host-local artifact beside `quality-gates-runs.jsonl`, not a state record kind,
not a derived document, capsule artifact or salvage/repair input, and adds no
schema-version bump or routed-kind change and requires no migration or new
state record kind. Every read, lock or write
failure is non-gating and falls back to normal full verification.

The recorder evaluates the lookup after the delivered GH-657 admission precheck
and before the per-lane marker or any gate-battery slot is acquired, calling a
bounded candidate-specific confirmation only for a fresh matching entry and
without needing the battery result. A non-match adds one bounded local read and no
process — zero provider transport calls, zero credential reads and zero
confirmation spawns. Production confirmation uses trustworthy same-candidate
check-run evidence at the candidate head SHA from one bounded page, or one
bounded candidate-specific probe with a 30_000 ms cap when a declared probe
exists (unavailable otherwise); a confirmed match must name the same normalized
check set and be observed within the same 24-hour window. A confirmed fresh
match refuses `verify.gates.failed` at exit `1` with zero slots acquired (zero
marker acquisitions, zero waits, zero aggregate spawns, zero run records, zero
diagnostics checkpoints and zero `gate.outcome` events); the refusal counts as a
failure, never a pass. Its bounded `error.summary` and additive
`detail.report.systemicBaseFailure` (`integrationSha`, `checks`, `evidence`,
optional `fixRef`, `confirmationSource`, `reason`) name the check names, exact
integration SHA, evidence and fix reference when known plus the next command,
with every check list capped at 20 entries and every string at 120 characters;
both pass through the runtime diagnostics redactor (registered secrets, checkout
and cwd, host root and home) before bounding, carry no raw output, log or
absolute host path, and omit raw thrown error text when no redactor is supplied.
A cleared candidate, a fix-lane invocation, a changed integration base, an
expired entry, a new cause, ambiguous or unavailable candidate evidence, storage
absence, corruption or any storage failure fall back to normal full
verification without recording a pass or a refusal from unavailable evidence.
Refusal reuses the existing `verify.gates.failed` row and adds no new
error-table row, reason token, `gate.outcome` key or existing report field. An
absent systemic-base-classification seam keeps the delivered handler behavior.
The unchanged `classifyCiFailure` precedence (infrastructure > systemic >
flaky > own), own/unavailable-own non-waivable, waiver rules and the GH-568
held-landing path stay unchanged; the new path never calls `classifyCiFailure`
and a pre-slot systemic decision records no `merge.gate-verification`,
held-landing, waiver or pass `gate.outcome` record. The data acceptance carrier
`tests/acceptance/gh-667-systemic-base-failure-classification.acceptance.test.ts`
exercises these statements.

The workflow fold's `gatesGreen` fact accepts the lifecycle identity beside
`delivery.merge.gates.v1`, so `workflow next` completes `gates` over this
outcome. The two identities stay distinct: the merge transaction still requires
its own fresh full `delivery.merge.gates.v1` battery, and a green
`delivery.quality-gates.v1` outcome never satisfies the merge's freshness
envelope ([Merge and Verify Deploy](feature-merge-verify-deploy.md)).

**Recorder concurrency limit and slot admission.** The recorder caps concurrent
lifecycle quality-gates batteries on one host root under
`verify.max-concurrent-gate-batteries` (integer >= 1, shipped default 2; an
absent or partial `verify` declaration resolves to 2, a non-integer or value
below 1 is refused `config.value.invalid` at that key before any slot
acquisition or aggregate start, and a non-number is refused at the configuration
schema layer as `config.value.invalid`). The limit governs only the lifecycle
recorder `verify gates <ref> --quality-gates`. A slot is one numbered slot file,
`slot-01` to `slot-<limit>`, under `<hostRoot>/gate-battery-slots/` under the
resolved host root, shared by lifecycle recorder invocations on that host using
that host root. A per-directory exclusive `.lock` file serializes stale
reaping, claiming and release across recorder processes: the lock records the
owner pid and a token, its acquisition waits up to 30 s, and a lock whose owner
pid is dead or an unparseable lock older than 5 s is stolen through a verified
atomic-rename swap that compares the observed lock content and restores a
fresher lock. Acquisition claims a numbered slot with an exclusive create
(`wx`, mode 0600) that is itself the admission, so there is no count-then-claim
race; an `EEXIST` moves to the next numbered slot. Its holder `{ changeRef, pid,
acquiredAt }` is published through a temporary file and atomic rename, so a
written holder is complete and visible in the `heldBy` holder list and the
waiting line. Each acquisition first reaps stale dead-pid holder records whose
recorded pid is not alive through the injected process-liveness check, while a
live holder pid is never reaped, and reaps a corrupt or empty holder file only
after a 30 s grace (30 000 ms); release removes the claimed holder file in a
`finally` around the aggregate on pass, fail, timeout and throw. A lock failure
or slot-store read or write failure refuses `verify.gates.unavailable` before
the aggregate runs and appends no `gate.outcome`.

When no numbered slot can be claimed because the configured limit of live
holders is reached, the recorder emits exactly one waiting line before its
first sleep, within 1 s (`GATE_BATTERY_WAIT_LINE_BOUND_MS` 1000 ms) of first
being blocked, in the format `waiting for a gate battery slot (limit <limit>;
held by <sorted holder lane change refs joined by ", ">)`, naming the limit and
the holder lane change refs (the resolved configured value); production writes
one redacted line to the invocation's stderr stream keeping stdout JSON valid. The line is not repeated when holders change and no maximum wait timeout
is added. The recorder uses `GATE_BATTERY_POLL_INTERVAL_MS` 5000 ms and polls no
faster than 5000 ms between acquisition attempts. Waiting duration is
measured with the injected clock from before the first acquisition attempt to
acquisition, and the lifecycle `gate.outcome` payload records `waitSeconds` as
`Math.round(waitedMs / 1000)`, a non-negative integer, 0 for an immediate call
that emits no waiting line; `waitSeconds` is the optional sixth wait-record key
while the five provenance keys `tier`, `productTreeHash`, `baseTreeHash`,
`toolchainHash` and `reusedFromSha` stay unchanged.

The merge battery `verify gates <ref>`, the `--head` read, `verify gate-run`
including `--tier full`, a direct `pnpm check` and green-outcome reuse take no
slot, emit no waiting line and are uncoordinated and unchanged. Different host
roots (for example an isolated `JAISHIP_STATE_DIR`) do not coordinate with each
other, so the rule is a recorder limit and not a host-wide guarantee for every
battery starter.

### Durable run identity and host-local run ledger (GH-658)

The lifecycle recorder records a host-local run ledger at
`<projectStateRoot>/gate-battery-runs.jsonl` under schema
`delivery.gate-battery.run.v1`, separate from `quality-gates-runs.jsonl` and
outside the state record set, derived-document set, salvage path and repair
path, adding no state-ledger record kind and no migration. The ledger holds one
canonical bounded row per run keyed by its durable `runId` (latest state wins),
written under the exclusive slot-directory lock with a temporary file mode 0600
and atomic replace, created mode 0600, with a 4096-byte row cap and bounded
metadata only — identifiers, run state, slot, timings and process/tree
identities only, never output, credentials, secrets or absolute host paths. The
closed states are allocated, waiting, acquired, running and terminal, and the
closed terminal outcomes are pass, fail, timeout and abandoned; one durable run
ID is allocated before the first slot wait and joined across waiting, slot
acquisition, child execution and terminal result, a normal pass, failure or
timeout records exactly one terminal state, and once-only terminal resolution
never rewrites a terminal row so competing reconcilers converge to one slot
release and one terminal resolution.

Holders extend additively with `runId`, a process identity (`pid` plus
`startIdentity`) and the owned execution-tree identity (tracked child, bounded
descendants and optional `processGroupId`), while legacy
`{ changeRef, pid, acquiredAt }` holders read, reap and release as today with
no migration; ownership is proven only by matching live process identity and
owned execution tree, never by PID alone, so PID reuse is not ownership, a
surviving descendant keeps the run's capacity and slot reserved, and unknown
liveness or elapsed TTL alone never authorizes release. Liveness and termination
go only through injected process-tree and liveness ports with bounded reads;
termination targets the whole owned execution tree, execution remains foreground
with no detach, daemon or timer, and no PID or stop file is read or written
outside the typed holder and ledger stores.

The recorder writes the initial run ownership row and holder before any spawn,
so a failed initial ownership write prevents spawn with zero spawns;
reconciliation runs under the exclusive slot lock on the next recorder
admission/acquisition and the next explicit invocation: a waiting or acquiring
caller loss records exactly one non-green terminal abandoned row with no child
started and no slot owned while every other holder remains intact and one
subsequent explicit invocation spawns once, a running caller loss resolves only
after its whole owned execution tree is proven terminated then releases only
that run's slot and resolves its terminal status once, and loss or unreadable
terminal evidence and an unreadable ledger fail closed non-green and never
produce a green `gate.outcome` or terminal pass. Retention keeps the newest 200
runs per project pruning only older terminal rows on append under the lock and
never pruning nonterminal runs, and no configuration key is added for the
bound.

The quality-gates diagnostics document/checkpoint
`<projectStateRoot>/quality-gates-diagnostics.json` under schema
`delivery.quality-gates.diagnostics.v1` carries the additive `runId` of the same
run ledger row, and legacy diagnostics documents without `runId` still parse.
Delivered behavior stays unchanged: the host slot limit key
`verify.max-concurrent-gate-batteries` (default 2), the per-lane in-flight
gate-battery guard, the duration-sampling format under
`delivery.quality-gates.run.v1` (latest five green verdict-pass non-timed-out
samples, multiplier 2.5, floor 3,600,000 ms), the `gate.outcome` authority and
payload, the 5000 ms poll interval, the 1000 ms waiting-line bound, the
4,200,000 ms per-lane marker staleness above the 3,600,000 ms aggregate
timeout, and the exclusive wx slot files and `.lock`, with no new configuration
key, no state migration, no new state-ledger record kind and no replacement of
`quality-gates-runs.jsonl`.

### Environmental gate-stop classification input (GH-596, TDR-0097)

The lifecycle `gate.outcome` the recorder appends is also the classification input of an environmental gate stop. Production selects through the existing `RecordedGateOutcome` shape and `recordedGateOutcomeOf` reader the latest recorded `gate.outcome` whose gate set is `QUALITY_GATES_GATE_SET` (`delivery.quality-gates.v1`) or colon-prefixed, whose head equals the lane head, and whose `occurredAt` is after that iteration's gate-stop reference instant captured from the injected clock before every harness call, spawn or resume; interleaved lint, preflight and merge gate sets, wrong-head outcomes and outcomes at or before the reference instant are ignored, and a composition supplying no instant selects no outcome. Only a failed selected outcome surfaces the additive `gateStop` fact on `DispatchTruthReads`, with its `RecordedGateOutcome`, `recordedAt` and gates workflow state; pass or absent yields none. Classification is environmental only when the failed reason carries the `aggregate-check-timed-out` prefix or case-insensitive word-bounded `timeout`, `timed-out` or `load` tokens; `aggregate-check-failed`, `payload` and `download` are non-environmental. The measured reach is stated rather than hidden: on 2026-12-17 recorded quality-gates outcomes were 15 timed-out versus 7 failed, and on 2026-12-18 they were 0 timed-out versus 8 failed, so a load-induced `aggregate-check-failed` waits for a prompt and is an accepted risk. The recorder, its `gateSet`/`headSha`/`gates` payload keys, its verdicts and `packages/cli/src/commands/verify-gates.ts` are unchanged.

The dispatch consumer uses that classification input without changing the recorder, its payload or its verdicts: a clean session exit stays terminal except a recorded environmental gate stop, which records one active stop record carrying `stopCause` and `parkReason` `environmental` or `non-environmental` (no `parked:` prefix, separate from `QueueParkedReason`, `STATUS_LANE_PARK_REASONS` and queue `parked:<cause>` grammar), `eligibleAt: { hostLoadBelow, coolDownUntil }` from `lane.environmental-load-threshold` (default 4, finite number greater than `0`) and `lane.environmental-cool-down` (default 300000 ms, integer greater than `0`), and lane-scoped `readmissionCount`. The eligible-at condition is host load strictly below the threshold or the cool-down elapsed; while it does not hold the invocation waits with the delivered lease renewal at `min(lane.liveness-interval, floor(queue.lease-ttl / 2))` and starts no gate battery. The two-re-admission bound re-admits the recorded session with the lifecycle prompt at most twice; a third environmental stop publishes one typed blocker question and no third resume, a non-environmental stop stays terminal with no eligibleAt, and a re-admission is not a restart (no `economics.restart`, no restart ordinal, not bound by `lane.restart-budget`; `ECONOMICS_RESTART_REASONS` stays closed and `lane.restart-budget` default stays 3). The production host-load reader reads `node:os.loadavg()[0]`, the absolute 1-minute load average (not per-core), injected through `DispatchPorts`; `dispatch status` exposes the additive `gateStop` fact from the newest lane record.

### Per-lane in-flight gate-battery guard

A lane has at most one gate battery in flight at a time. Every battery-starting
`verify gates` call acquires a per-lane marker before the first battery read or
spawn: the default merge battery (single-target and member-set) and the
`--quality-gates` lifecycle recorder. The marker is a host-local file at
`<roots.projectRoot>/gate-batteries/<changeRef>.json` (schema
`delivery.gate-battery.v1`, carrying `lane`, `mode` and `startedAtMs`), keyed
strictly on `roots.projectRoot` — the clone-keyed project state root
`<hostRoot>/projects/<cloneKey>` for a project scope, or `<hostRoot>/unbound`
for an unbound scope (never `projects/unbound`). It lives outside the change
folder and is never a state-ledger record kind. Acquisition creates the marker
directory and the marker file exclusively (`wx`, mode `0600`); a concurrent
call for the same lane fails closed.

When the marker already exists, the guard reads it and computes
`ageMs = nowMs - startedAtMs` and `overStale = ageMs > VERIFY_GATES_BATTERY_STALE_MS`.
The staleness window `VERIFY_GATES_BATTERY_STALE_MS` is `4,200,000` ms, ten
minutes above the `QUALITY_GATES_TIMEOUT_MS` `3,600,000` ms aggregate timeout,
so a live aggregate run is never reported stale. The call
is refused before any battery read, aggregate spawn, verification record, gate
outcome, capsule event or telemetry append, with `verify.gates.unavailable` at
exit `2`. The returned refusal envelope is the lane's record: its bounded
`error.summary` names the lane, the unrecorded battery's `mode`, `startedAtMs`,
`ageMs`, `overStale` and marker path, and its explicit `remediationHint` names
wait-then-re-run for a live marker or, when `overStale` is true, confirms no
gate battery is still running for the lane and then removes the named stale
marker file before re-running. A marker is never stolen automatically. A marker
I/O failure or a corrupt or unreadable marker refuses fail-closed with the same
identity and exit, naming the marker condition; a corrupt marker's hint names
the corrupt marker file. A refused call writes zero persisted record, zero
capsule event and zero host-local telemetry, creates no new marker and leaves
the existing held or stale marker untouched.

The marker is released on every terminal path of a started battery: after the
verification record or `gate.outcome` is appended on a green or red outcome,
and on an errored terminal path that records nothing. A release failure leaves
the marker for the next call to report stale. A different lane is unaffected
and starts normally while a lane holds its marker. Automatic liveness or TTL
takeover remains a follow-up; operator recovery is the liveness-confirmed
removal of the named marker file above only after confirming no gate battery
is still running for the lane.

The guard covers the battery-starting `verify gates` modes only. The CI-only
`verify gates <ref> --head <sha>` read starts no battery and is exempt;
`verify gate-run` (including the dispatch engine's open-lane sync leg), direct
`/check` and `/check-fix` aggregate runs are out of scope and run unguarded.

### Held-landing evaluation

After every full battery evaluation that appended its gate-verification record —
on every outcome, pass or fail — the shipped production composition invokes the
pure held-landing evaluator pass once as a non-gating hook; a hook failure never
changes the verify-gates verdict, output, or exit. The pass requires folded
workflow state `pr` and an open delivery request whose full-hex `sourceHeadSha`
is the evaluated head; the battery record's `headSha` is bound to the resolved
request head or the local checkout head. Its own bounded CI evidence read must
observe red: a normalized failing check-run or a workflow run conclusion
`startup_failure`, recorded as the failing check `workflow-start:<workflowName>`
with class `infrastructure`. An earlier-state battery with no open request
records no held state and no wake.

The episode is the change-shard record kind `merge.held-landing` with payload
schema `delivery.merge.held-landing.v1` under the key prefix
`merge.held-landing:`; it carries `heldSince`, `observedAt`, `ageMs`,
`budgetSeconds` (resolved from `merge.held-landing-budget`, default 1800
seconds), bounded `failingChecks`, `failureClass`, `classificationBasis`,
`status`, and the optional `wakeQuestionId`. Inside `HELD_EVIDENCE_REFRESH_MS`
(300000 ms) of the same-head record's `observedAt` no evidence read is issued.
At the declared budget (`ageMs >= budgetSeconds * 1000`) the pass appends once
the deterministic owner-audience question whose id is
`q-held-<changeRef>-<headSha12>`, type `decision-needed`, audience `owner`, text
bounded to 120 characters and options to 60 characters, with the three exact
options `resume lane with CI result`, `waive with fix ticket as reference`, and
`wait for named fix`. The full bounded failing-checks list stays on the
`merge.held-landing` record; a duplicate id is idempotent and appends nothing.
The question surfaces on `jaiship status` typed-questions, the board `ASKS`
section, the lane brief and `blockers list`. The evaluator runs from delivered
write-capable command paths with no supervisor, coordinator tick or loop cycle,
and it never writes from a read-only command.

### Engine-owned landing after the battery

The engine-owned landing classification runs at the delivered write-capable
command paths — `workflow next` on `pr` completion, the PR-tail `push <ref>`
single bounded observation, the `verify gates` battery path and `merge` — plus the resident-daemon
landing duty at `daemon.heartbeat-cycle`, never from a read-only command. It
appends one `merge.landing-decision` record per change and head and applies
`landing.engine-owned` (default false): false records shadow only and performs
no landing or wake, while true lands a `ready` class, never lands a gate change,
and hands a `held` class to the GH-568 evaluator. A gate wake is the single
owner-audience `decision-needed` question `q-landing-<changeRef>-<headSha12>`
with the options `sign the owner gate`, `waive with recorded reason`, and
`bounce with resume prompt`; its bounded brief and verification output (400
characters each) are stored on the landing record. A repeat pass or existing
question id appends nothing.


The `verify gates` battery path is one of the delivered write-capable command
paths that invoke the pure engine-owned landing pass once as a non-gating hook
after a full battery evaluation appends its gate-verification record; a hook
failure never changes the verdict, output, or exit. The pass runs when the
folded state is `pr` and appends one closed `merge.landing-decision` record for
the change and evaluated head. With `landing.engine-owned` false (default
false) the record is shadow-only and no landing or wake occurs.

With `landing.engine-owned` true a `ready` class lands through the delivered
merge transaction; a `gate` class never lands a gate change and wakes once
through the delivered owner-audience `decision-needed` question with
deterministic id `q-landing-<changeRef>-<headSha12>`, bounded question text and
options within the blocker caps, and the three ordered options `sign the owner
gate`, `waive with recorded reason`, and `bounce with resume prompt`; a `held`
class appends no landing wake and hands off to the delivered GH-568 held-landing
evaluator and its `merge.held-landing-budget` wake
`q-held-<changeRef>-<headSha12>`. The gate question surfaces on `jaiship status`
typed-questions, the board ASKS section, the lane brief and `blockers list`, and
is observed by Mode A `@ceo` on its next status typed-questions iteration. The
pass follows the unchanged verify-gates gates and exit projection.

At the PR-tail, after a `pushed` verdict the push answer returns a typed additive `prOutcome` from one bounded open-request listing for the resolved repository and target: confirmed absence returns a `create-or-link` action carrying repository, target, delivery branch and head with zero waits and zero check-run polls, and racing-create reuse links that existing request identity when a concurrent matching PR appears instead of suggesting a second PR; a branch-matching request whose `sourceHeadSha` is absent or differs is `stale` with its request identity and head; a read-failed, page-saturated, ambiguous or unresolved-context listing is `unknown` with its reason — neither `stale` nor `unknown` suggests a second PR and push never creates a PR. A matching head yields one bounded `observed` snapshot (`pending`, `red`, `green` or `unknown`) from a single check-run page read (read failure or page saturation is `unknown`); push performs no bounded CI wait, no budget wait and no polling loop within `lane.ci-wait` or `merge.held-landing-budget`. On an observed matching head the head-specific held-landing evaluator runs once at the evaluated head, preserving the elapsed budget, the deduplicated wake (`q-held-<changeRef>-<headSha12>` appended once), the engine-owned ready path, and merge-time checks including red and pending refusals, with no supervisor or external timer. The additive `timing` projection measures `publicationToPrCreation` from the newest `dispatch.lane-push.recordedAt` at or before `prCreationRecordedAt` (the newest capsule `phase.transition` pr complete `occurredAt`; otherwise absent `missing-event`) to PR creation, `ciExecution` from PR creation to terminal CI, the newest `merge.gate-verification.verifiedAt` at the evaluated head, and `terminalCiToMerge` from terminal CI to the newest `merge.transaction.recordedAt`; a missing future event is absent with a reason and never zero, recorded timestamps only are used, existing records and wait defaults unchanged, and the additive fields carry refs, SHAs, check names and numbers only — no tokens or raw logs.

## Gate rules

| Gate | Passing condition |
|---|---|
| `lifecycle-finalization` | The structured `VerifyLedgerEvaluation` is `finished` for the declared full or LITE variant. |
| `ci-green` | The pushed head is resolved, the expected job set is valid, the check-run page is below the limit, at least one expected job succeeded, no run failed/canceled/is pending, and every expected job is present. |
| `push-parity` | Attached branch, exactly one matching open delivery request, full 40/64-hex SHAs, and equal local/remote SHAs. GH-386: this equality is the shared parity definition with two consumers — verify gates computes it here as a gate, and the dispatch engine's derivation arm evaluates the same comparison (local branch head against the open delivery request's head) as its `pr-open` parity precondition with a bounded fast-forward ensure-push act; two consumers, one seam, documented on both pages so future changes keep them aligned. |
| `owner-gate` | A readable work item without `hand-back` or `human-input-needed` (case-insensitive). |
| `squash-preflight` | Open, non-draft, targeting `main-tools`, `mergeable`, with positive commit and changed-file counts. |

**Substituted-seat citation (GH-421).** `VerifyGatesFacts` carries an additive optional `substitutedSeats`; `VERIFY_GATES_NAME_KINDS` and `GATE_NAME_KINDS["squash-preflight"]` gain the `substituted-seats` name kind, so the `squash-preflight` citation carries an additive bounded `substituted-seats` name list naming each seat, provider/model moved from and to and duration within `VERIFY_GATES_MAX_CITATION_NAMES = 8` and `VERIFY_GATES_MAX_NAME_CHARS = 120` when substitutions exist. No substitutions yields byte-identical pre-change output, and no new reason or second-review policy gate is added ([TDR-0103](../../decisions/TDR-0103-lane-survives-provider-exhaustion-park-or-move.md)).

`lifecycle-finalization` is `pass` on `finished`, `fail`
`lifecycle-incomplete` on `partial` or a terminal document failure, and
`unknown` `lifecycle-unverifiable` when the registry evidence is untrustworthy;
missing phases are cited in required-set order. Each gate's reason comes from
its closed reason set; no free-form reason enters a citation.

A red pipeline, a missing expected job, a zero-run or all-skipped page, a
stale local head, an owner-attention label, a wrong base, a draft/closed PR,
unknown mergeability, or an empty change surface never passes. Mergeability is
never assumed: only `mergeableState: "mergeable"` passes; `conflicting`,
`not-mergeable`, and `unknown` fail with their distinct reasons.

The expected job set is read from `.github/workflows/ci.yml` at the edge,
using each job's display `name` and falling back to the job id; an absent,
unreadable, empty, duplicate, or over-cap set is `ci-expected-jobs-invalid`,
never green. The repository declares twenty-six jobs across the bash and
TypeScript pipelines — nineteen TypeScript jobs including `ts-retired-checks`
with display name `TS retired-surface invariants` and `ts-wall-clock-budgets`
with display name `TS wall-clock latency budgets`, and seven bash jobs. The
dedicated non-advisory `ubuntu-latest` job `ts-wall-clock-budgets` runs the real
TC-DAEMON-121 and TC-PROJ-037 latency suites directly as their sole CI
execution while every numeric budget, sample rule and harness timeout is
preserved; the two transferred suites are excluded from every local battery
child through `DEDICATED_CI_ONLY_SUITES` in `scripts/gate/battery-durations.ts`
and the final serial child spawns only `WALL_CLOCK_BUDGET_SUITES`. The same single workflow read also corroborates the declared mirror
job's presence for the suite-breadth citation: a resolved mirror that the read
job-name set does not contain, by exact string match, is a `config.value.invalid`
refusal. The declared suite map adds no expected job and no CI-gate condition,
so the CI gate's expected set, reasons, counts, names, and verdict are unchanged
by the map.

**Required CI fan-in posture (GH-665, branch decision (b)).** The baseline twenty-six-job CI set (nineteen TypeScript jobs and seven bash jobs) is retained: no `ts-fan-in` job exists in `.github/workflows/ci.yml`, `TS aggregate check` remains the authoritative aggregate, the verify suite-map mirror stays `TS aggregate check`, and the `ci-bindingness` allowance is reverted so every `if: always()` on `ts-*` jobs is refused while the fan-in negative workflow fixtures remain test-only fixtures refused by `ci-bindingness`. The committed `CI_OPERATION_COVERAGE` matrix in `scripts/checks/ci-topology.ts` now maps seventy-three operations — all twenty-one local aggregate steps, every unique operation of the baseline CI jobs, and the seven mapped setup operations (`pnpm-install`, `git-fetch-main-tools`, `git-fetch-corpus-baseline`, `fresh-clone-checkout`, `plugin-chmod`, `install-jq` and `node-version-record`) with their declared duplicate occurrences — to exactly one authoritative execution with declared retained-baseline-duplicate occurrences; `coverageViolations` enumerates every live workflow run step so an operation absent from the matrix, including a duplicated setup operation, fails by name with a planted unmapped live-operation fixture, and the committed `BRANCH_A_REPLACEMENTS` declaration enumerates the exact branch (a) duplicate-line replacements without applying them. The shadow-versus-authoritative comparison is recorded from real public Actions runs at the evaluated SHA `a5a6f3dd8d2a3a0f7c2af4762aa99075a5dc35aa` (push 51647807170 and pull_request 51652380804) and the post-change retained-baseline run 51656419585 at `44693f2aeb07689a359023bccbbb29cd02b713d9` in `doc/changes/2026-12/2026-12-24--GH-665--required-ci-fan-in/ci-fan-in-evidence.md`: 24 of 26 jobs succeeded, `TS tests` and `TS aggregate check` failed only on the missing-changeset precondition, the aggregate aborted at `changeset-precheck` leaving the remaining local steps unreached, so per-operation equivalence was not demonstrated; the gap is the missing release changeset (added by this change) and the reason is that branch (a) is permitted only on demonstrated equivalent coverage. Timings are reported as two separate metrics: runner-minutes (sum of job durations, with queue and run minutes where available) and elapsed critical path (workflow start to finish including queue time), comparing the shadow 27-job revision as baseline with the post-change retained-baseline 26-job run and disclosing that the pair is not a like-for-like job-count baseline. The change makes no branch-protection edit, adds no advisory or skipped job, no new checker script under `scripts/checks/` and no second gate cache, and keeps the twenty-one-step local `pnpm check` chain byte-unchanged with every baseline job identity and unique check preserved. Rollback reverts the change commits restoring the workflow, topology pins, suite map, docs and changeset with no schema, state or data migration; the irreversible surface is confirmed active (owner commit fda81101e) with owner sign-off retained as an owner gate at blockers sync/DoD.

## Target resolution

Push parity and squash preflight share one deterministic open-PR rule. A
detached HEAD is `branch-unresolved` without a PR read. A raw page at
`VERIFY_GATES_OPEN_PR_LIMIT` (100) is `ambiguous-open-pr` even when it contains
a match. Exactly one `sourceRef === branch` match resolves the target; multiple
matches are ambiguous; zero open requests is `no-open-pr`; zero matches among
open requests is `branch-mismatch`.

## Read-specific absence

HTTP 404 surfaces as the adapter-local `provider.not-found` read result. An
absent open-PR list is `no-open-pr` for push parity and squash preflight; for
CI, which still needs the resolved detail, it is `head-unresolved`. A matched
PR detail 404 is `head-unresolved` with source outcome `absent` for CI,
parity, and squash; a work-item 404 is `ticket-unresolved`/`absent`; a
check-run 404 is source `absent` with gate `unknown` `read-failed`, never
`failed` and never `ci-no-runs`.

## Citations, output, and exits

Every gate carries ordered sources/outcomes, identity, contract-declared
counts, bounded name lists, and closed reasons. The failure summary is one
header plus exactly one line per gate; each line always carries `counts=` and
`names=` (rendering `-` when empty). Human success is six deterministic lines:
a header plus one line per gate.

A success exits `0`; any definitive gate failure reuses `verify.gates.failed`
(exit `1`); an unclassified unknown uses `verify.gates.unavailable` (exit `2`).
A classified unknown reuses the first unknown gate's error-table identity and
its projection, for example `config.credential.missing` (exit `1`) or
`state.store.torn` (exit `2`). A negative cross-repository report is the third
shape: it is data-bearing at exit `1` through the `user-validation` projection
class, so the report names the blocking member and the delivered
`verify.gates.failed` classification is carried by `overall: "fail"` rather than
by an error envelope. No error-table row is added for it. A narrowed declared
breadth refuses at exit `1` with `verify.narrowed-scope` before the verdict
projection, keeps every evaluated gate's verdict and reason in the summary (one
header line only on the member-declaring path), names the local breadth in
`detail.suiteBreadth`, and appends nothing.

## Error rows

| Code | Domain kind | Category | Retryable | Consequence | Projection class | Exit | Emitted when |
|---|---|---|---|---|---|---|---|
| `verify.gates.failed` | `verify` | user | `false` | `not_landed` | `user-validation` | `1` | The overall result is `fail`. |
| `verify.gates.unavailable` | `verify` | platform | `false` | `not_landed` | `platform-provider` | `2` | The overall result is `unknown` and no first-unknown gate carries a resolvable error-table identity, or a battery-starting `verify gates` call is refused by a held, stale, corrupt or unreadable per-lane gate-battery marker. |
| `verify.narrowed-scope` | `verify` | user | `false` | `not_landed` | `user-validation` | `1` | The declared local suite set is a strict subset of the mirrored CI job's declared suite set, so the run cannot report full green. |

The `verify.narrowed-scope` row is the additive member; the two delivered
`verify.gates.*` rows keep their category, retryability, consequence, and
projection class.

The three `verify gates` rows are additive members of the existing `verify` kind;
`verify.ledger.incomplete` remains the `verify change` row and is unchanged. The
cross-repository report adds no row and no domain kind: its negative verdict is
data-bearing at exit `1` and is classified by `overall: "fail"`, and its
per-member and per-gate outcomes are report data rather than error identities.

The narrowed refusal keeps the delivered summary shape (a header plus one line
per evaluated gate): the header keeps `result=`/`gates=` byte-identical and
appends `; scope=narrowed mirror=<job> breadth=<id[,id]*>[ omitted=<n>]`,
naming the mirror job's declared breadth (at most eight identifiers, then the
count of unprinted identifiers). On the member-declaring path no gate is
evaluated, so the summary is the one header line. The complete narrowed local
breadth is carried as `detail.suiteBreadth` (identifiers only, never truncated),
and the run appends neither the verification record nor the capsule event.

## Bounds and read budget

| Constant | Value | Role |
|---|---|---|
| `VERIFY_GATES_OPEN_PR_LIMIT` | 100 | One bounded open-PR page; a page at the limit is ambiguous. |
| `VERIFY_GATES_CI_RUN_LIMIT` | 100 | One bounded check-run page; a page at the limit is truncated. |
| `VERIFY_GATES_MAX_EXPECTED_JOBS` | 200 | Maximum declared expected job names. |
| `VERIFY_GATES_MAX_EXPECTED_JOB_NAME_CHARS` | 120 | Maximum expected job-name length. |
| `VERIFY_GATES_WORKFLOW_MAX_BYTES` | 262144 | Maximum CI-workflow file size. |
| `VERIFY_GATES_MAX_CITATION_NAMES` | 8 | Maximum values per cited name list. |
| `VERIFY_GATES_MAX_NAME_CHARS` | 120 | Maximum cited name length. |
| `VERIFY_GATES_MAX_REF_CHARS` | 120 | Maximum cited ref length. |
| `VERIFY_GATES_MAX_SUMMARY_LINES` | 6 | Maximum failure-summary lines. |
| `VERIFY_GATES_MAX_SUMMARY_BYTES` | 4096 | Maximum failure-summary bytes. |
| `VERIFY_GATES_MAX_MACHINE_BYTES` | 65536 | Maximum serialized machine report bytes. |
| `VERIFY_GATES_MAX_MEMBERS` | 8 | Maximum declared members evaluated in one cross-repository report; `blockingMembers[]` is never truncated. |
| `QUALITY_GATES_GATE_SET` | `delivery.quality-gates.v1` | The lifecycle quality-gates identity the non-head recorder writes and `gatesGreen` accepts beside the merge identity. |
| `QUALITY_GATES_SCRIPT_NAME` | `check` | The root `package.json` script the recorder resolves and splits into its ordered declared steps. |
| `QUALITY_GATES_TIMEOUT_MS` | 3 600 000 | The 3 600 000 ms floor and default of the aggregate bound. |
| `QUALITY_GATES_BOUND_CONFIG_KEY` | `verify.quality-gates-bound-ms` | The declared configuration key that overrides the aggregate bound. |
| `QUALITY_GATES_BOUND_MULTIPLIER` | `2.5` | The adaptive multiplier applied to the median of the recorded green verdict-pass non-timed-out durations. |
| `QUALITY_GATES_BOUND_SAMPLE_SIZE` | `5` | The number of latest green verdict-pass non-timed-out recorded durations sampled for the adaptive bound. |
| `QUALITY_GATES_RUNS_FILE_NAME` | `quality-gates-runs.jsonl` | The host-local run-duration store file name under the project state root, created with mode `0600`. |
| `QUALITY_GATES_RUNS_SCHEMA_ID` | `delivery.quality-gates.run.v1` | The run record schema identifier, carrying the additive computed `verdict`. |
| `QUALITY_GATES_PAYLOAD_CAP_BYTES` | 1 048 576 | The declared stdout/stderr cap for the aggregate run. |
| `QUALITY_GATES_DIAGNOSTIC_ENTRY_LIMIT` | 20 | Maximum entries per diagnostics list (`steps`, `failingCases`, `evidence`) with disclosed omissions. |
| `QUALITY_GATES_DIAGNOSTIC_FIELD_MAX_CHARS` | 120 | Maximum characters per diagnostics field with disclosed truncations. |
| `QUALITY_GATES_DIAGNOSTIC_TAIL_MAX_BYTES` | 2048 | Maximum UTF-8 bytes per redacted output tail (`stdoutTail`, `stderrTail`). |
| `QUALITY_GATES_DIAGNOSTICS_FILE_NAME` | `quality-gates-diagnostics.json` | The host-local diagnostics checkpoint file name under the project state root, written atomically with mode `0600`. |
| `QUALITY_GATES_DIAGNOSTICS_SCHEMA_ID` | `delivery.quality-gates.diagnostics.v1` | The diagnostics checkpoint schema identifier. |
| `VERIFY_GATES_BATTERY_GUARD_SCHEMA` | `delivery.gate-battery.v1` | The per-lane in-flight gate-battery marker schema. |
| `VERIFY_GATES_BATTERY_STALE_MS` | 4 200 000 | The marker staleness window, ten minutes above the 3 600 000 ms aggregate timeout. |
| `VERIFY_GATES_BATTERY_DIRECTORY` | `gate-batteries` | The marker directory under `roots.projectRoot`. |
| `SYSTEMIC_BASE_FAILURE_FILE_NAME` | `systemic-base-failures.json` | The host-local systemic base-failure classification record file name under the project state root, mode `0600`. |
| `SYSTEMIC_BASE_FAILURE_LOCK_FILE_NAME` | `systemic-base-failures.lock` | The exclusive lock file serializing systemic record writes, mode `0600`. |
| `SYSTEMIC_BASE_FAILURE_SCHEMA_ID` | `delivery.systemic-base-failure.v1` | The classification record schema identifier. |
| `SYSTEMIC_BASE_FAILURE_RETENTION_LIMIT` | 100 | The newest-entry retention ceiling. |
| `SYSTEMIC_BASE_FAILURE_EVIDENCE_TTL_MS` | 86 400 000 | The 24-hour classification evidence lifetime. |
| `SYSTEMIC_BASE_FAILURE_CONFIRM_TIMEOUT_MS` | 30 000 | The bounded candidate-specific confirmation probe timeout. |
| `SYSTEMIC_BASE_FAILURE_MAX_CHECKS` | 20 | The maximum normalized check names in one identity. |
| `SYSTEMIC_BASE_FAILURE_FIELD_MAX_CHARS` | 120 | The maximum character length of each bounded classification field. |
| `SYSTEMIC_BASE_FAILURE_FILE_MAX_BYTES` | 524 288 | The read cap and write-side serialized document budget in bytes. |
| `SYSTEMIC_BASE_FAILURE_LOCK_MAX_ATTEMPTS` | 40 | The maximum exclusive lock acquisition attempts. |
| `SYSTEMIC_BASE_FAILURE_LOCK_RETRY_MS` | 50 | The delay between two lock acquisition attempts in milliseconds. |
| `SYSTEMIC_BASE_FAILURE_LOCK_STALE_MS` | 10 000 | The age after which an existing lock is taken over in milliseconds. |
| `VERIFY_SUITE_MAP_SCHEMA_VERSION` | `delivery.verify.suite-map.v1` | The declared suite-to-job map schema. |
| `VERIFY_SUITE_MAP_CONFIG_KEY` | `verify.suite-map` | The declaration key. |
| `VERIFY_SUITE_MAP_MAX_JOBS` | 64 | Maximum declared `jobs[]` entries. |
| `VERIFY_SUITE_MAP_MAX_SUITES_PER_JOB` | 32 | Maximum suites in one `suites` list. |
| `VERIFY_SUITE_MAX_BREADTH` | 32 | Maximum `local` identifiers and detail entries. |
| `VERIFY_SUITE_MAX_ID_CHARS` | 64 | Maximum characters in one suite identifier. |

A suite identifier matches the single declared pattern `^[a-z][a-z0-9-]*$` at
1..64 characters and is unique within one list; each `job` value is unique. The
declared `job` is a
single-line printable name of 1..120 characters — no C0 control, no DEL or C1
control, no U+2028 or U+2029 line or paragraph separator, and no Unicode `Cf`
format control — with no leading or trailing whitespace, compared by exact
string match; the job-name bound reuses
`VERIFY_GATES_MAX_EXPECTED_JOB_NAME_CHARS`, and the narrowed header reuses the
citation-name, summary-line, and summary-byte bounds. A declared job therefore
can never break the one-physical-line narrowed header or the one-line `cause:`
diagnostic. The map adds exactly one bounded configuration-document resolution
attempt per invocation — at most one stat-class existence probe plus at most one
bounded content read, and no content read when no document exists — and no
retry; the per-source budget below is unchanged.

The read budget is bounded per source: one local ledger read (pm-notes plus
the verified registry), one local repository HEAD/branch read, one local
CI-workflow read, at most one bounded open-PR page, one resolved detail read,
one check-run page, and one work-item read per invocation. There are no
retries and no pagination. The only write is one appended gate-verification
record per full battery evaluation that is not refused for narrowed suite
breadth; a refused run writes nothing, and the append itself adds zero
provider and zero configuration reads on every path. The map's one bounded resolution attempt
is the added access; on the single-target path a declaration that reaches the
battery reads the same seven enumerable sources as an undeclared run, a
structural declaration refuses before any gates source read, an unmirrored or
uncorroborated declaration refuses before the provider reads, and a narrowed
member-declaring declaration refuses before every member read, so those refusals
read less.

## Suite-to-job map and suite breadth

The suite-to-job map is the one declaration that states which CI job runs which
suite set and which suite set the local gate evaluates. It is the optional
`verify.suite-map` configuration branch (schema
`delivery.verify.suite-map.v1`) whose shape, default, and refusal semantics are
specified in [Configuration Layer](feature-config-layer.md); its one home is the
document occupying the repository-committed configuration layer slot. One bounded
resolution attempt reads only that document. An absent document — no
`${environmentPrefix}CONFIG` selection in play and no committed document — and a
document without the node are undeclared, and the run keeps its report, human
text, exits, and appended record unchanged. A selection naming a missing or
unreadable path, an unreadable or unparseable document, and a defective node are
`config.value.invalid` at exit `1` with no `data`, raised before any gates source
read; a schema or semantic defect elsewhere in the document is not interpreted,
so it neither refuses the run nor removes a valid declaration.

Breadth resolution compares the declared `local` set with the declared `jobs[]`
sets as sets (order-insensitive) and cites them in declared order. Exactly one
outcome resolves, and only equality is reportable:

| Outcome | Condition | Result |
|---|---|---|
| Equality | The first job in declared order whose `suites` set equals `local`, and that job's declared name is in the read CI-workflow job-name set. | A report carrying `suiteBreadth` (that job's `suites` in declared order) and `mirrorsJob` (its declared name), present together on both report types. |
| Narrowing | No job's set equals `local`, and the first job whose set is a strict superset of `local` is corroborated. | The `verify.narrowed-scope` refusal at exit `1`; no report and no append. |
| Unmirrored | No single declared job's set covers `local`. | `config.value.invalid` at exit `1` with no `data`. |
| Uncorroborated | The resolved mirror is absent, by exact string match, from a validly read job-name set. | `config.value.invalid` at exit `1` with no `data`. |

When the CI-workflow read is absent, unreadable, empty, duplicate, or over-cap,
no breadth outcome exists and the delivered `ci-expected-jobs-invalid` failure
stands, citing no breadth. No breadth fact is inferred from observed check-run
names, and the map never executes a suite, a workflow step, or a child process.

Both report paths resolve the same map against the same single workflow read, so
a narrowed declaration refuses identically on each; on a member-declaring change
the decision precedes every member read and the data-bearing cross-repository
report.

### Map-side refusal diagnosis

An unmirrored or uncorroborated declaration keeps the `config.value.invalid`
row's own category, retryability, consequence, summary, remediation hint, exit
`1`, and absent `data`; `detail` stays absent. The CLI names the cause on
exactly one bounded identifier-only line after the delivered
`<binary>: config.value.invalid` line on the error stream:

| Cause | Line | Meaning |
|---|---|---|
| Uncorroborated | `cause: mirror=<job>` | The declared mirror job is not in the read CI job-name set. |
| Unmirrored | `cause: breadth=<id[,id]*>[ omitted=<n>]` | The local declaration is covered by no single job; the ids are `local` in declared order, at most eight are printed, and `omitted` counts the unprinted ones and is absent when all are printed. |

The mirror form is bounded to the job-name bound plus the fixed `cause: mirror=`
token (134 characters in total), and the breadth form to eight identifiers of
`VERIFY_SUITE_MAX_ID_CHARS` plus its delimiters and `omitted` marker (545
characters in total). No other failure writes a `cause:` line, and neither line
enters the failure envelope or an MCP tool result.

## Cross-repository report

A change whose plan declares `members[]` is evaluated over that declared member
set when the composition supplies the member reads. The command emits the union
of two report types, discriminated by the presence of `definitionOfDone`: a
report without it is the delivered `VerifyGatesReport`, and a report with it is
the additive `CrossRepositoryVerifyGatesReport`. The delivered type is never
widened — its `overall` stays the literal `"pass"` and its `gates[]` stays
`VerifyGateRecord[]` with no `member` field.

### Report fields

The cross-repository report carries `schemaVersion`
(`delivery.verify-gates.v1`), `changeRef`, `target: "gates"`,
`overall: "pass" | "fail"`, `summary`, `gates[]`, `definitionOfDone`,
`blockingMembers[]`, and `reviewFlow`. When a declared suite map resolves to
equality, the report also carries the two additive optional root fields
`suiteBreadth` and `mirrorsJob`, present together; they describe the invoking
repository's declaration and are member-independent. There is no separate
classification field and no error envelope: `overall: "fail"` is itself the
carrier of the delivered `verify.gates.failed` classification.

### Per-(member, gate) records

`gates[]` carries exactly one record per declared (member, gate) evaluation:
members in declared order, then each member's declared gate order. Each record is
a `CrossRepositoryVerifyGateRecord` — the delivered `id`, `verdict`, `reason`,
and `citation` fields plus a **required** `member` holding the member `repoKey` —
so every record is attributable to exactly one member and no record exists
without a member. `summary` counts those records: `gates` is the record count and
`passed`, `failed`, and `unknown` count records by verdict, so a fully resolved
gate set yields `summary.gates` equal to the total number of declared (member,
gate) pairs.

A declared gate identifier the effective gate set does not resolve contributes
exactly one synthetic `unknown` record and never a `pass`, shaped as `id` = the
declared identifier, `member` = the declaring `repoKey`, `verdict: "unknown"`,
`reason: "read-failed"`, and a citation of `identity: { changeRef }` only with
`sources: []`, `counts: []`, `names: []`, and `reasons: ["read-failed"]`. No
provider source, count, name list, branch, or SHA is invented or attributed to a
real read.

### Durable ledger projection

The durable gate-verification ledger keeps its delivered closed record shape, so a
cross-repository evaluation appends exactly one `MergeGateVerificationRecord`
for an evaluation that is not refused for narrowed suite breadth; a narrowed
member path appends none, so the newest record stays the previous one. Its
`gates[]` is each member gate record projected to the delivered
`{id, verdict, reason, citation}` set: the `member` discriminator is dropped and
the four delivered fields are preserved in record order and count, so the appended
gate count equals the report record count (members × declared gates) and every
projected `verdict`, `reason`, and `citation` matches the corresponding report
record. Member attribution is report data only: the report's
`CrossRepositoryVerifyGateRecord` entries keep `member`, no ledger gate record
carries one, and the delivered closed-key validation, post-append equality check,
and read tolerance are untouched — the history reads back non-`torn`. An append
offered an unprojected member record is refused by that validation
(`state.store.torn`, consequence `not_landed`), so the projection is the only
accepted shape. The appended record's remaining fields keep their delivered
derivation, including a `trackerPosture.ownerLabels` read from the change's own
work item rather than from a member's `owner-gate` record.

### Member verdicts, CI corroboration, and status

`definitionOfDone.members[]` carries exactly one entry per declared member in
declared order: `repoKey`, `gates.ci`, and `verdict`.

- `gates.ci` is the closed four-value reading on that member's own pushed head:
  `pass`, `fail`, `unavailable`, or `absent`. `unavailable` is a classified
  reading failure; `absent` means the CI truth could not be established for any
  reason — no declared pull request, no pushed head, or no run for the head.
  Neither is ever green, and one member's reading is never reused for another.
  A reading is `pass` only when the member's pushed head has at least one succeeded
  job and no failed, canceled, pending, or missing job; a zero-run page, an
  unresolvable detail read, or a non-hex head is never `pass`.
- `verdict` is the closed three-value member verdict `pass`, `fail`, or
  `unknown`, computed mechanically from both the member's own records and its CI
  reading: `pass` iff every declared gate record for that member is `pass` and
  `gates.ci` is `pass`; `fail` iff any record is `fail` or `gates.ci` is `fail`;
  `unknown` otherwise. A member whose records all pass but whose CI is
  unavailable or absent is therefore never `pass`.
- `status` aggregates the members. `blocked` iff any member is `fail`, any
  member's `gates.ci` is `unavailable`, or any member carries a synthetic
  unresolvable-identifier record. `incomplete` iff none of those hold and at
  least one member is `unknown`. `green` iff every member is `pass`. `blocked`
  wins over `incomplete`, and both non-green statuses are never green.
- `blockingMembers[]` names every member whose verdict is not `pass`, in
  declared order. It is never truncated, including under the report's byte bound.

`evidence[]` enumerates the declared member pull requests in landing order, with
entries carrying exactly `repoKey`, `pullRequest`, `landed`, and — only when
`landed` is true — the 1-based `landingPosition` that justifies the order.
Landed members come first in ascending `landingPosition` (ties broken by declared
order), then unlanded members in declared order. A member with no declared pull
request is omitted from `evidence[]` while remaining present in `members[]`.

`landed`, `landingPosition`, and per-member merge truth arrive as injected
`MemberLandingObservation` entries — one per declared member `{ repoKey, merged,
headSha?, landingPosition? }`, with `landingPosition` present only when `merged`
is true — supplied through the verification composition. They are never obtained
by an additional provider read, so the bounded read budget is unchanged.

### Review flow

`reviewFlow` is one run over the declared member pull-request set:
`{ runId, complete, verdicts[] }`.

| Field | Contract |
|---|---|
| `runId` | A stable digest over the change ref and the sorted declared member set, where each element is the member `repoKey` plus its `pullRequest` or an explicit empty marker when the member declares none. An unchanged set is the same run and adds no verdict entry; adding, removing, or re-pointing any declared member — including a member with no pull request — changes the identity. |
| `verdicts[]` | Exactly one entry per declared member in declared order with `repoKey`, `pullRequest` (absent for a member that declares none), and `verdict` from the closed set `pass`, `fail`, `unreviewed`. |
| `complete` | `true` only when every declared member has exactly one recorded review observation. |

Each member's verdict derives from its own observation only. One observation maps
to the member verdict — `pass` when every observation verdict is `pass`, `fail`
otherwise — an empty verdict list is `unreviewed`, zero matching observations is
`unreviewed`, and two or more matching observations make the member `fail` with
`complete: false`. The flow is pure over injected `ReviewObservation` values
`{ repoKey, pullRequest, verdicts[] }` supplied through the existing verification
composition that composes this surface: no store, no command, no live model call,
and no live network in default runs. A member is only matched against an
observation naming both its `repoKey` and its declared `pullRequest`.

### Exits, human output, and read budget

| Status | `overall` | Exit | Data |
|---|---|---|---|
| `green` | `pass` | `0` | The full report. |
| `blocked` | `fail` | `1` | The full report, including `gates[]` and `summary`. |
| `incomplete` | `fail` | `1` | The full report, including `gates[]` and `summary`. |

`overall: "unknown"` is never emitted by this report type, so no cross-repository
report follows the delivered classified-unknown or `verify.gates.unavailable`
exit-`2` path. Command-level failures that prevent a report at all — an invalid
plan, an unreadable gate set, a registry append failure — keep their delivered
identities and exits. The human report is bounded and deterministic: a header
naming the change ref, `overall`, the passed/gate count, and the status; one line
per declared member with its `repoKey`, `verdict`, and `ci=` reading; and one
`blocking=` line naming every blocking member or `-` when none.

The read budget extends the delivered per-source budget per member: one bounded
open-PR page, one resolved detail read, and one check-run page per member, with
no retries and no pagination, plus the one bounded local plan read that supplies
the member set, the delivered single ledger read, repository HEAD/branch read,
CI-workflow read, work-item read, and the one configuration-document resolution
attempt (at most one stat-class existence probe and at most one bounded content
read, with no content read when the document is absent). Per-member reads are injected at the
composition edge, and the evaluation never short-circuits: every member is
evaluated and reported. The append posture is unchanged — exactly one
gate-verification record per full battery evaluation that is not refused for
narrowed suite breadth, carrying the member gates projected to the delivered
ledger shape, plus the non-gating capsule append on that same non-refused path;
a narrowed refusal appends neither.

The cross-repository evaluation is selected by the composed member runtime: when
the composition supplies the member reads, declarations, landing observations,
and review observations, a member-declaring plan takes this path; a plan that
declares no members, or a composition that supplies no member runtime, keeps the
delivered single-target path and the delivered report type.

## Quality evidence

Default tests make no live calls. Behaviour and golden suites are
fixture-driven (`tests/behaviour/verify-gates-*.test.ts`,
`tests/golden/verify-gates.test.ts`), structure tests
(`tests/structure/verify-gates-*.test.ts`) pin the contract and exports,
fixtures live under `tests/fixtures/verify-gates/{cases,corpus,golden,suite-map,workflows}`,
and `tests/checks/verify-gates-no-live-calls.test.ts` guards the default
network-free path. The `suite-map` fixture family is the declaration/refusal
corpus: the declaration builders and defect nodes, the golden cases, the
pre-change parity baseline, and the parity scope manifest; the workflow
job-name fixtures live in `workflows/`. Each committed-document case creates its
own temporary root inside the suite that uses it, so no suite depends on another
suite's fixture directory or on the process working directory. Provider
gate-fact traps live under `tests/fixtures/providers/traps/` and
`tests/fixtures/providers/github/`. The
opt-in live smoke (`tests/behaviour/verify-gates-live.test.ts`) asserts
structural invariants only and runs only under `VERIFY_GATES_LIVE=1`.

Obligation runs, waivers, watchlist, mutation, the #93 execution-evidence gate and the evidence vault are proven by `tests/behaviour/obligation-run-legs.test.ts`, `obligation-statuses-red-kinds.test.ts`, `obligation-waiver.test.ts`, `obligation-watchlist.test.ts`, `obligation-mutate.test.ts`, `obligation-mutate-removal.test.ts`, `obligation-command-policy.test.ts`, `quality-gates-execution-evidence.test.ts`, `definition-of-done-obligations.test.ts`, `evidence-vault-identity.test.ts`, `evidence-vault-provenance.test.ts`, `evidence-vault-retention.test.ts` and `verification-evidence-concurrency-rehearsal.test.ts`.

The cross-repository surface is proven by `tests/behaviour/verify-gates-members.test.ts`
(shared verdict, per-member records and summary, blockers, statuses),
`verify-gates-members-evidence.test.ts` (landing order, injected observations,
evidence element shape), `verify-gates-members-bounds.test.ts` (eight-member
bound, byte bound, untruncated blockers), `verify-gates-review-flow.test.ts`
(run identity, one verdict per member, duplicate observation), and
`verify-gates-read-budget.test.ts` (per-member read counts, no retry, no
pagination). The shipped production composition's record persistence is proven
by `tests/behaviour/verify-gates-persistence.test.ts`: the shipped `verify
gates` run over injected transports and a real state store appends exactly one
fenced, post-append-verified record per full battery evaluation on the
single-target and member-projected paths, a narrowed-scope or configuration
refusal appends neither record nor capsule event, an append fault fails the run
as a classified state failure, and the golden, read-budget, and privacy
extensions in `tests/golden/verify-gates.test.ts`,
`tests/behaviour/verify-gates-read-budget.test.ts`, and
`tests/behaviour/merge-privacy.test.ts` hold the surface byte-identical,
budget-identical, and secret-free with the append wired. Contract and export
facts are pinned by
`tests/structure/cross-repository-contract.test.ts` and the report union by
`tests/types/cross-repository-report.type-test.ts`; the two-member report
goldens live under `tests/fixtures/cross-repository/goldens/`, and parity,
determinism, read-only posture, and hermeticity are covered by
`tests/behaviour/cross-repository-{parity,determinism,readonly}.test.ts` and
`tests/checks/cross-repository-hermetic.test.ts`.

## Obligation runs, waivers, watchlist, mutation and the evidence vault

### Obligation run (`obligation run`)

`obligation run <ref> --leg base|candidate [--id PROOF-<nn>] [--scope acceptance|all] [--attempts <1..10>|--retry <0..9>]` runs the named obligation or selected set under the delivered command policy and records one `gate.run` capsule event per obligation under the `verify` writer. `--id` selects one obligation; `--scope acceptance` selects the acceptance obligations; a candidate leg without a scope selects every `requiredForMerge` obligation; a base leg without a scope selects the acceptance obligations. `--attempts` defaults to `1`, and `--retry` adds one to its count; a retry keeps every earlier attempt in the record, so a failed attempt followed by a passing retry classifies `FLAKY` rather than a silent `PASS`.

The base leg resolves the merge base against the base ref (default `main-tools`), materializes the merge-base tree by digest, and copies the change's test files into it once per change for acceptance obligations; the candidate leg runs on the merge candidate. `obligation run` and `obligation mutate` resolve the stored obligation's command through the same shared resolver: an explicit inline command spec or cited `work.commands` entry resolves directly, and a command-less method `test` proof resolves its declared `proofs.tests` path or id to `[bun, test, <testFile>]` with `cwd` `.` and origin `tool`. A proof obligation that genuinely has no runnable command under the policy — a `manual` method without a command, a `test` method whose test reference is absent or names no declared `proofs.tests` path or id, or a `command` method citing an undefined work command — is refused `change.ref.unresolved` with a detail naming the accepted proof shapes: a method test obligation citing a declared `proofs.tests` path or id, or a method command obligation citing an inline command spec or named work command; a repository `gate` command slot stays refused `change.ref.unresolved` naming the gate as not a policy vector. Every vector is decided under the merge-base allowlist and executed through the confined runner with the leg root as worktree root; a resolved command spec's optional `timeoutMs` positive integer in 1..600000 ms is passed through `ObligationPolicyInvocation` and the delivered obligation policy runner into the command-policy runner for that obligation only, an absent declaration keeps the 120000 ms default, and the bound applies per cited command without changing policy decisions, the allowlist, `cwd`, environment or egress; an off-allowlist vector is refused `change.command.not-allowed` with nothing run, and a `gate` command slot is refused `change.ref.unresolved`. Each run records status, selected/executed/passed/failed/skipped counts, candidate, merge base, tree, command, origin, bounded result, policy decision id, duration, tree and environment fingerprint, obligation and watchlist digests, and an evidence reference into the host vault. A failed attempt records bounded failure diagnostics naming the failing test (`failingTest`) and a redacted output excerpt of at most 1200 characters; the evidence body carries `failureDiagnostics` from the last failed attempt. Both the base leg and the candidate leg sanitize the persisted error result once before appending `gate.run` events and vault evidence: the bounded 200-character result preserves the failing line and tail, keeps secret, bearer and token redaction, and replaces absolute host, worktree and temp paths with the bounded `<path>` placeholder token, so the `gate.run` payload `result`, each run record `result` and the vault evidence body `result` carry no secret value or absolute host path. Already-recorded events and vault evidence are never rewritten, migrated or backfilled, and statuses, counts, red kinds, tree digests and event keys stay unchanged.

The closed status vocabulary is `PASS`, `FAIL`, `ERROR`, `FLAKY`, `SKIPPED`, `NOT_APPLICABLE`, `STALE` and `WAIVED`. The closed red kinds are `assertion-failure`, `missing-symbol`, `unresolved-import`, `harness-error` and `environment`; only `assertion-failure` is red. The deterministic classifier maps a run as follows: selected and executed both zero is `SKIPPED` with the zero-execution reason; selected greater than executed is `ERROR` with redKind `harness-error` and the unexecuted count disclosed; an error attempt carries its red kind (default `harness-error`); a failed assertion is `FAIL` with redKind `assertion-failure`; all selected executed and passing is `PASS`; any other outcome is `ERROR` with redKind `harness-error`. Output detection records `missing-symbol` for module export failures, `unresolved-import` for module resolution failures, `environment` for missing/permission/command-not-found or timeout failures, and `harness-error` for setup-hook or harness failures; these kinds are recorded and are never red.

Staleness is per leg: a base run is `STALE` when the merge base moves, and a candidate run is `STALE` when the candidate commit, tree, obligation digest, watchlist digest or environment fingerprint changes; an environment change stales both. The environment fingerprint is a SHA-256 digest over platform, architecture and resolved Bun, pnpm and Node toolchain versions. A `STALE` run must be run again and never counts as green.

### Audited obligation waivers

`blockers answer <ref> <item-ref> --waiver --reason <text> --expires <date> --role <owner|pm|ceo>` records an authorized waiver as a `gate.run` event with leg `waiver`, subject `PROOF-<nn>` or a numeric obligation id, status `WAIVED`, zero counts, duration `0`, command `[]`, tree, candidate and environment `waiver`, a `waiver:<ref>:<id>:<expires>` evidence reference, and the `waiverReason`, `waiverExpiresAt` and `waiverApprovedBy` fields. Only `owner`, `pm` and `ceo` may approve; a missing reason, expiry or approver, an unauthorized role or a malformed obligation id or expiry is refused with zero events. A `WAIVED` obligation is never rendered `PASS`; the definition of done and brief show it as an open exception with reason, expiry and approver until the end of the expiry date, and an expired waiver leaves the obligation unproven.

### Obligation watchlist

The obligation watchlist is computed from the test file, its transitive relative imports, the conventional test configuration paths (`package.json`, `bunfig.toml`, `tsconfig.json`, `biome.json`), the CI workflow (`.github/workflows/ci.yml`) and command path tokens. Its closed categories are `test`, `import`, `test-config`, `ci-workflow` and `command`. A diff touching a watchlist path is reported with each affected obligation id and the touched path; a touch of a CI workflow or test configuration file opens an owner gate with no default through the blockers channel (`key` `watchlist:<category>:<path>`, owner `owner`) until the owner signs and the signature is recorded as an event. `review finding list` carries the `watchlist` report when composed.

### Mutation and removal check (`obligation mutate`)

`obligation mutate <ref> --id PROOF-<nn> [--fault-set <name>] [--removal] --role reviewer` is reviewer-only and runs inside a copy under the delivered command policy. It resolves the stored obligation's command exactly as `obligation run` does, including a command-less method `test` proof resolved from its declared `proofs.tests` path or id to `[bun, test, <testFile>]` with `cwd` `.` and origin `tool`, and runs that resolved vector under the delivered command policy; a genuinely missing runnable command refuses `change.ref.unresolved` naming the accepted proof shapes (a method test obligation citing a declared `proofs.tests` path or id, or a method command obligation citing an inline command spec or named work command), while a `gate` citation stays refused naming the gate as not a policy vector. Without `--removal`, it reads the declared fault set from `.jaiship/mutation/<name>.{yaml,yml,json}` (default `default`), applies it in the copy and runs the obligation's vector; with `--removal`, it reverts the change's changed source files and declared phase-level paths in the copy to the merge base while excluding the proof's own cited test file(s) — the declared test reference, test-file arguments of its cited command, and matching declared test entries — only when that own-test set is non-empty; a proof with no own test path applies no exclusion and reverts the changed source and doc paths normally, so the obligation runs against the reverted implementation and docs and a failing test catches the removal. The resolved obligation command's optional `timeoutMs` positive integer in 1..600000 ms is honored for that mutation only through the shared obligation policy invocation and runner, with absent keeping the 120000 ms default and the bound applying per cited command without policy widening. The two modes are exclusive. The tool records leg `mutant`, command, result, policy decision id, an evidence reference and a `gate.run` event, stores the host-local JSONL result under `<state root>/obligation-mutations/<REF>/mutation-results.jsonl`, and leaves the source tree, contract and capsule unchanged apart from the audit event. A survived mutation is reported as a material coverage finding (`review.finding` category `coverage`); a killed mutation records its evidence and no finding. Statuses are `killed`, `survived`, `error` and `refused`.

### Host-level evidence vault (`evidence put|show|get|list|keep|archive|unpack|export`)

The evidence vault lives under `<project state root>/evidence/`, beside telemetry and never inside a worktree, at `<vault>/<repositoryId>/<changeRef>/bodies/<contentHash>` and `records/<contentHash>.json` (schema `delivery.evidence.record.v1`), serialized by a `.lock` file with bounded retry. Its identity is the stable repository id, qualified change id (`<repositoryId>:<changeRef>`), attempt/run id and SHA-256 content hash; branch and ref are metadata only, so a record survives branch renames, rebases and deleted worktrees. A record carries its producer (role, command, tool version), commit, tree, environment fingerprint and a closed trust level of `claimed`, `tool-observed` or `independently-verified` (default `claimed`, never upgraded by having a body). Content hash proves integrity, never truth; a tampered body reports `integrity-failure`.

`evidence put <ref> --file <path> --kind <kind> [--role tool] [--trust <level>] [--summary <text>]` stores a body and is tool-only (`--role` absent defaults to tool; any other role is `change.command.not-allowed`). The closed kind vocabulary is `evidence`, `test-execution` and `video` with default `evidence`; an unknown kind on put is refused `change.schema.invalid` naming the kind and the accepted kinds, while a previously stored legacy non-empty single-line kind stays readable, listable, archivable and un-packable. `video` is stored as raw bytes under the existing caps with no transcoding or mime validation. `evidence show <ref> [<evidence-ref>]` and `evidence list <ref>` read metadata and availability; `evidence get <ref> <evidence-ref>` reads the verified body, and `evidence get <ref> <evidence-ref> --out <path>` writes the verified raw bytes exclusively (`0600`) outside the vault root and returns `outPath`, refusing an existing destination `state.write.failed` without overwriting and a destination resolving inside the configured vault root `change.schema.invalid` with zero writes. `evidence keep <ref> <evidence-ref> --role pm|ceo` pins a reference and is limited to PM or CEO. Body availability states are `available`, `missing`, `expired` and `integrity-failure`; any state other than `available` is reported absent and never green. A body is retained 90 days after closeout by default; `keep` pins it with no expiry, release or unpin surface. Caps are 10,485,760 bytes per body and 209,715,200 bytes per change; an over-cap put is refused naming the size and cap with existing bodies intact. The vault adds no state record kind, schema version or migration; audit facts stay in the capsule `gate.run` events. Concurrent writers are serialized behind the vault lock and capsule fence, and a busy lock answers `state.lock.busy` with retry.

`evidence archive <ref> --out <path>`, `evidence export <ref> --to <path-or-dir>` and `evidence unpack <ref> --from <path>` complete the eight-verb family; archive and export are available to any invoking role (only `put` and `keep` keep their closed role restrictions). Archive and export write the same deterministic self-contained `delivery.evidence.package.v1` package: one UTF-8 JSON file carrying `schemaVersion`, `repositoryId`, `changeRef` and `entries` sorted ascending by content-hash `ref`, each entry holding the full record metadata plus `bodyBase64` (standard padded base64 of the raw body bytes), `bodyBytes` and `bodySha256` matching the record identity, with no absolute host path or destination persisted and a package file bound of 283,814,572 bytes. `archive` requires a file path `--out`; `export` accepts a file path or an existing directory resolving `<directory>/<changeRef>.evidence-package.json` (suffix `.evidence-package.json`) and leaves the source vault unchanged. Both create missing parent directories `0700` and the package exclusively `0600`, refuse an existing destination `state.write.failed` without overwriting, and refuse a destination resolving inside the configured vault root `change.schema.invalid` with zero writes; a missing, expired or integrity-failed body or corrupt record metadata refuses the whole operation naming the reference with no partial package, and an empty change writes a valid zero-entry package.

`evidence unpack <ref> --from <path>` validates the package completely before any write — file presence (`change.ref.unresolved`), size bound, schema, repository and change identity matching the target context (`change.schema.invalid`), record metadata, duplicate refs, base64 length and body checksum/ref (`state.store.torn` on a hash mismatch), and target per-body and per-change caps across existing plus new bodies — then under the vault lock restores every record metadata field and every raw body byte-for-byte into the same-identity target vault so `evidence get` and `get --out` return identical content hashes, lengths and bytes, is idempotent on repeat, and writes zero bytes on refusal.

## Limitations

The owner gate's declared signal is labels; comment-based owner asks are not
read (ADR-0006). The CI gate detects job display-name presence only; matrix expansion and
job-level `if` conditions remain deferred. Suite-to-job mapping is not a CI-gate
feature: suite breadth is declared in `verify.suite-map`, cited on a report as
`data.suiteBreadth`/`data.mirrorsJob`, and refused as `verify.narrowed-scope`
when the local declaration is narrower than the mirrored CI job, while the CI
gate itself stays job-presence only.
Review approval, unresolved threads, branch protection, and worktree
cleanliness remain outside this surface. The verify-gates surface resolves the
shipped default gate set: a repository-declared custom `merge.gates` set is a
`merge`-side resolution, so a record produced by `verify gates` carries the
shipped-default identity and the merge freshness envelope fail-closes
`merge.gates-stale` with the set delta under a custom declared set.
Merge execution is the merge
transaction's surface, specified in
[Merge and Verify Deploy](feature-merge-verify-deploy.md).

The shipped composition does not yet supply a member read runtime (`readMembers`
and the per-member read bundle), so a member-declaring plan takes the delivered
single-target path in the shipped CLI. The cross-repository report is produced
when the composition supplies the member reads, declarations, landing
observations, and review observations, and the contracts, report types, and
seams are complete and exercised through that composition.

## Gate tiers and outcome reuse

The battery is declared in two tiers. One closed step table in core maps each
step identifier to one argv vector, its tier membership and the paths its
verdict reads, and one pure projection turns the repository's `verify.tiers`
declaration into the ordered plan that `pnpm check:fast` and `verify gate-run`
both consume, so the script and the command cannot drift. Each tier records
under its own gate-set identity.

| Tier | Steps | Gate-set identity | Bounds |
|---|---|---|---|
| `full` | The delivered twenty-one-step `pnpm check` chain, in its declared order | `delivery.merge.gates.v1` | None beyond the chain |
| `fast` | `lint`, `format:check`, `typecheck`, `test-structure`, `check:boundaries`, `prompt-conformance`, `help-guide-coverage`, `contract-schema-examples`, `exports-parity`, `check:namespace-tree` | `delivery.gate.fast.v1` | Whole tier below 300 s, every step below 120 s on the reference host |

The full tier is the only merge evidence: `gatesGreen` reads the
`delivery.merge.gates.v1` gate set, and a fast-tier outcome records outside it,
so a fast run can never stand in for a full one. `test-structure` runs the
delivered test runner over `tests/structure` (the structure and unit-contract
suites) and is a declared refinement of the chain's `test` step; every other
fast identifier names the same chain step it shares with the full tier. The fast
tier adds no member to the aggregate chain, which keeps its twenty-one steps and
the changeset pre-check's position.

**The identity.** A recorded outcome is decided on three identities. The product
tree identity is one digest over the committed tree entries, each contributing
its path, mode, type and blob SHA. It excludes `.changeset/` and the change's
evidence artifacts under `doc/changes/` — its `chg-<ref>-pm-notes.yaml`,
`chg-<ref>-open-items.yaml`, `chg-<ref>-handovers.yaml`, `events.jsonl`,
`measurements.md`, `candidates/**` and `readiness-review/**` — and keeps the
change's `chg-<ref>-contract.yaml`, because a full-tier step reads the contract
and a blanket exclusion would let a contract edit reuse a stale verdict. The
base tree identity is the same digest at the merge base of the declared
integration base, and the toolchain identity is a digest over the declared pins:
the Bun version pin, the `packageManager` field and the lockfile digest. All
three are lower-case hex at the declared digest width.

`verify.evidence-paths` may exclude further prefixes, and only under the
exclusion rule: a prefix is admissible when no declared fast- or full-tier step
reads a file under it in a way that can change that step's verdict. An empty,
absolute, single-segment, unterminated, whole-tree or non-existent prefix and a
prefix a declared step reads are each refused `config.value.invalid` before any
reuse is computed. The grammar and its refusals are in
[Configuration Layer](feature-config-layer.md#the-verify-configuration-branch).

**The reuse rule.** A recorded outcome is reusable only when all of these hold:
it is a green full-tier outcome; its gate-set identity is
`delivery.merge.gates.v1`; its `productTreeHash`, `baseTreeHash` and
`toolchainHash` all equal the current ones; and no dirty path lies inside the
product identity: a modification confined to the change's excluded evidence
artifacts (the change folder's recorded events, pm-notes, open items, handovers,
measurements, candidates and review records) is not dirty for reuse, while any
product, test, script, agent, configuration, workflow or lockfile path is. A
reuse appends one `gate.outcome` at the current head under the recorded full-tier gate set,
carrying the recorded gate entries plus the three hashes, `tier: full` and
`reusedFromSha` naming the recorded head. The event key is the gate set, the head
and the three hashes, so a re-run at the same head with the same identities
appends nothing, while a run at the same head with a different base or toolchain
identity appends its own record instead of colliding with the reused one. A
fast-tier outcome is never accepted for a full-tier question, and a failed or
mismatched decision answers `run` with one closed reason from
`fast-tier-not-reusable`, `dirty-tree`, `no-recorded-outcome`,
`fast-tier-outcome-never-full`, `product-tree-mismatch`, `base-tree-mismatch`,
`toolchain-mismatch` and `no-green-full-tier-outcome`.

**`verify gate-run`.** `verify gate-run <ref> [--tier fast|full] [--head <sha>]`
evaluates the three identities, applies the reuse rule, and either appends the
reuse or runs the declared tier step by step from the projected plan, spawning
one fixed argv per step with no caller-supplied token. It then records one
`gate.outcome` carrying the tier's gate-set identity, the head, the tier, the
three identities and one `{gate, verdict}` entry per step. `--tier` defaults to
`full`; a value outside `fast` and `full` is `input.value.rejected`. The report
is `delivery.gate-run.v1` and carries `mode` (`reuse` or `run`), `appended`,
`overall`, the three hashes, `reusedFromSha` when reused, and the spawned steps
with their exit codes. A non-green tier reports `verify.gates.failed`; an
unreadable tree, merge base or pin set reports `verify.gates.unavailable`.

**Opt-in resource span recording (GH-593).** When `resources.enabled` is true,
`verify gates`, `verify gate-run`, the `--quality-gates` recorder, the tier
runner and battery entries record a non-gating resource span pair through the
declared `delivery.resource.span.v1` records: one gate span carrying
`gateId`, `changeRef`, `headSha`, optional `tier`, `startedAtMs`, an observed
`endedAtMs` and `status`, plus one child `gate-step` span per declared step
carrying `parentSpanId`, `stepId`, `startedAtMs`, an observed end and `status`.
No span carries a raw argv, pid, environment, prompt, transcript, diff or
credential; outcomes, output, exit codes and recorded gate verdicts are
unchanged, and a clock, sampler or sink failure is swallowed and never alters
a verdict. The production tier runner (`scripts/gate/tier.ts`) and battery
entries (`scripts/gate/battery-durations.ts`) resolve the `resources` branch
before any step or child work, and the three CLI gate commands resolve it
before work and wire the shared store and active-only sampler: enabled wires
the host-local resource store, an epoch `Date.now()` clock and an active-only
sampler on a worker thread that keeps ticking while blocking `spawnSync` steps
run; disabled or unset starts no sampler, appends nothing, creates no sink
file and performs zero sampler or append work, keeping gate and tier output
and exit byte-identical; invalid fields refuse `config.value.invalid` at
`resources.<field>` before any work. The injected host-facts seam reads
host-wide, process-tree-inclusive CPU-time total and memory-used bytes, not
only the calling process; the host-facts reader and sampling loop are one
shared implementation embedded once and run on both the main thread and the
worker thread, and the worker-thread reader is covered by the child-CPU test.
The sampler boundary-clips and flushes its pending interval at every active
span start/end transition including the closing flush at span end, so
sequential sibling step spans receive unique per-step facts and never share;
parent/child gate/step spans attribute each clipped sample interval to the
deepest active descendant and add it to each ancestor, so gate facts aggregate
descendants and self with no double counting; only genuinely concurrent
non-ancestor-descendant overlaps (concurrent siblings, two gate runs, worker
plus gate) mark spans `shared`, overlap detection runs over every matched span
before the 50-row report cap, and an unclosed span is bounded to the observed
horizon without poisoning later spans. Production worker spans record
`unclosed` without a fabricated `endedAtMs` on the exit and signal flush. The
sink uses a short bounded lock wait with early refusal on a fresh foreign lock
and stale-lock reclamation, and at the real default `maxBytes` bound of
16777216 retires a batch of oldest records in one atomic replace so appends
stay amortized and batched rather than rewriting the whole file per append;
persisted rejected, lost, retired and truncated counters surface in the
metrics `resources` omissions. `scripts/gate/tier.ts`
exports an injectable tier-run seam and a real-spawn config-override mode used
by the real fast-tier overhead proof, which runs the declared ten-step fast
tier off and on at a fixed head with configuration only toggling
`resources.enabled`, measures the real delivered store pre-filled to the real
default `maxBytes` bound of 16777216 with headroom below one record (never
overriding the bound) and exercising the amortized batched
retirement/compaction path, and the production sampler with robust repeated
measurement, asserts positive off/on overhead below 1% of the enabled tier
span wall time while sampling starts only with an active span, off performs
zero sampler or append work, and recording failure stays non-gating.

## Capsule gate append

After the gate-verification state append, a full battery evaluation that is not refused for narrowed suite breadth also appends one `gate.outcome` capsule event when a capsule producer port is injected; a `verify.narrowed-scope` refusal appends no capsule event. The `--quality-gates` recorder is the other producer of the same event shape: it appends its one lifecycle `gate.outcome` and no state record at all. The event carries the gate-set identity (`<schemaVersion>:<id,id,...>`), the head SHA, and one bounded `{gateId, verdict, reason}` entry per evaluated gate. The event key is derived from the gate-set identity and head SHA, so a re-run of the same evaluation appends nothing. `verify gate-run` appends one `gate.outcome` the same way for every evaluated tier, under the tier's gate-set identity and the identity-scoped key ([Gate tiers and outcome reuse](#gate-tiers-and-outcome-reuse)). The append is non-gating: a failed or thrown append becomes a bounded `capsule` disclosure on the success data or on the classified failure envelope, the quality-gates human summary adds one bounded `capsule: not appended (<code>)` line when the disclosure reports `appended: false`, and the gate verdicts, the verification record, and the exit projection are unchanged. The capsule contract is in [Change Capsule](feature-capsule.md).

## Related

- [Verify Change and Exit Taxonomy](feature-verify-change-and-exit-taxonomy.md)
- [Quality Gates and PR/MR Workflow](feature-quality-gates-and-pr.md)
- [Workflow Family](feature-workflow-family.md)
- [Brief](feature-brief.md)
- [State Layer](feature-state-layer.md)
- [Change Capsule](feature-capsule.md)
- [Machine-Readable Plan Schema](feature-plan-schema.md)
- [Scheduling Engine](feature-scheduling-engine.md)
- [Closeout Transaction](feature-closeout.md)
- [Delivery Lifecycle](feature-delivery-lifecycle.md)
- [Status Digest](feature-status-digest.md)
- [Provider Client Seeds and Trap Catalogs](feature-provider-client-seeds.md)
- [Adapter Ports, Credential Resolution, and Embedded Metadata](feature-adapter-ports.md)
- [Result Contract and Error Table](feature-result-contract.md)
- [Change Capsule](feature-capsule.md)
- [Merge and Verify Deploy](feature-merge-verify-deploy.md)
- [PM-Notes Lint and Phase Transitions](feature-pm-notes-lint-and-phase-transitions.md)
- [Monorepo Scaffold and Toolchain](feature-monorepo-scaffold-toolchain.md)
- [TDR-0005 — Delivery Result Enum and CLI Exit Taxonomy](../../decisions/TDR-0005-delivery-result-enum-and-cli-exit-taxonomy.md)
- [ADR-0003 — OSS Tooling Monorepo Structure](../../decisions/ADR-0003-oss-monorepo-structure.md)
- [ADR-0006 — Work-Item Custom Fields and Comment-Omission Representation](../../decisions/ADR-0006-workitem-custom-fields-and-comment-omission-representation.md)

**Change record:** `doc/changes/2026-10/2026-10-31--GH-178--verify-gates-v1/`; `doc/changes/2026-11/2026-11-06--GH-225--merge-verify-deploy/`; `doc/changes/2026-11/2026-11-07--GH-240--capsule-closeout/`; `doc/changes/2026-11/2026-11-14--GH-310--cross-repository-changes/`; `doc/changes/2026-11/2026-11-15--GH-300--suite-job-mapping-gates/`; `doc/changes/2026-11/2026-11-23--GH-388--verify-gates-persist-merge-verification/`.

## Config-declared gate set and verification record

The gate set is config-declared versioned data (`merge.gates`) shared with
`merge`. An absent declaration yields the shipped five built-in entries in
shipped order plus the merge-only `tracker-freshness` entry, so the default
report keeps the shipped five-gate output. A repo-declared `battery`/`both`
entry is evaluated and cited exactly like a built-in; `merge`-only entries never
appear on the battery. The five built-in ids stay reserved and mandatory in any
declared set.

The verify-gates surface resolves the shipped default set. A repository that
declares a custom `merge.gates` set is a `merge`-side resolution: a record
produced by `verify gates` carries the shipped-default identity, and under a
custom declared set the merge freshness envelope fail-closes
`merge.gates-stale` with the set delta rather than consuming the record.

Every full battery evaluation that is not refused for narrowed suite breadth
appends exactly one fenced, post-append-verified EVT-1 gate-verification record
(`merge.gate-verification`) carrying the change ref, head SHA, verification
time, declared gate-set identity, per-gate verdicts with citations, and the
tracker posture. On the single-target path the record's `headSha` is the
resolved single-request detail's asserted full-hex source head when that detail
resolves and asserts one, and the local checkout head otherwise; the member path
keeps the local checkout head. `merge` matches that record head to the resolved
request head in its freshness envelope. The gate-set identity is the schema
version plus the full
declared entry-id sequence (the shipped-default sequence when undeclared),
resolved by the one gate-set resolver shared with `merge`; a surface projection
selects which entries a surface evaluates and which verdict records the
payload carries, and never the identity the record binds. Because both record
producers resolve through that one resolver, a verify-gates record and a
`merge --dry-run` record carry identical identities under the shipped default.
Verdicts, citations, ordering, and
human bytes are pinned byte-identically by goldens; the append is the only
output effect for every non-refused evaluation, and a narrowed refusal appends
none. An append failure is a classified state failure, never a verdict
change, and never consumable evidence; the append adds zero provider and
zero configuration reads. `merge` consumes the newest record through its
freshness envelope under total equality of that identity. See
[Merge and Verify Deploy](feature-merge-verify-deploy.md).

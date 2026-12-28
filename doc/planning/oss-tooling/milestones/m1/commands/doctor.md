# doctor(1)

Status: Delivered M1-S3 (GH-224); mounted in production by GH-542. Implemented contract.
The doctor command is mounted as the forty-third prompt-required
family at the production entrypoint. `--help` renders this family's static
help entry and `--version` prints the build identity without composing a
runtime.

## NAME

`doctor` - diagnose wiring problems with fix hints.

## SYNOPSIS

```
<binary> doctor [--json]
<binary> doctor --help
<binary> doctor --version
```

## DESCRIPTION

Checks repo, tracker, provider, state, and CI wiring; every failing
check names a fix hint. Stable exit codes; diagnoses and prescribes,
never repairs. The state check reports the per-root resident state service
and the group shard condition from one bounded read-only full-depth verdict
read — one leading-extent byte digest and record count plus at most one backup
byte count and digest, not two verified chain loads, writing nothing and never
starting or migrating a service. The reported depth is two constant-time byte
digests over bytes as read through one core FNV-1a digest, never a `readText` of
the extent, and a reported read over an 8 MiB migrated store completes within
1,000 ms (TDR-0095 D-2.2); it names `state service start` (or starting the
daemon) when the service is not running and `state service migrate` when the
shard is not migrated, and preserving the delivered state detail and verdict
when those facts are absent. The service fact is per project root: under a live
holder serving another project root the state check reports
`state.service-not-running` with its existing fix hint and no shape or
next-hint change.

## OUTPUT

Text: check lines ok/FAIL with hints. Envelope `data`: `checks[]`
(area, verdict, detail, fixHint).

## EXIT STATUS

0 all ok; 1 at least one failing check with hint; 2 doctor itself
unable to run (classified).

## EXAMPLES

```
$ <binary> doctor --json
{
  "schemaVersion": 1,
  "runId": "r_01J8ZW5K7L",
  "exitCode": 1,
  "timing": { "started": "2026-11-18T10:20:00Z", "durationMs": 3400 },
  "data": {
    "checks": [
      { "area": "repo", "verdict": "ok", "detail": "base main-tools, clean" },
      { "area": "provider", "verdict": "fail",
        "detail": "provider-c token expired (env PROVIDER_C_TOKEN)",
        "fixHint": "refresh the token, then provider quota --provider provider-c" }
    ]
  }
}
```

## ERRORS

`doctor.check.<area>.unreachable` (fail with hint, never crash).

## SEE ALSO

[provider.md](provider.md), [state.md](state.md)

## Owner hold

While an owner hold is active and the provider check would otherwise be `ok`, the
check stays `ok`, adds the single non-failing annotation reason `owner-hold`, and
appends `<existing detail>; owner hold active (<source>)[: <reason>]` to the
existing bounded detail. It carries no evidence source, adds no fix hint,
verdict, summary count, condition-catalog entry, evidence source, area, or exit
change, and may co-occur with `ok`. When the combined value would exceed
`DOCTOR_MAX_DETAIL_CHARS`, the existing detail yields and the whole hold segment
is kept; it is never cut mid-word or dropped. A real provider defect keeps its
own `fail` or `unreachable` verdict and reason and does not gain `owner-hold`.
With no active hold, every machine and human byte is unchanged.

This hold detail is produced by the doctor command runtime whenever a
`DoctorComposition` is supplied; it is a command-runtime/test-harness capability.
The production composer supplies the complete `DoctorComposition`, including
the owner-hold reader and the shared state-service verdict reader, so the
production binary registers `doctor` and annotates the provider check with the
active hold. In production, `status` carries the hold in its digest, and the
queue read surfaces (`queue list`, `queue plan`, `lanes`, and `queue watch`)
report it on their own surfaces.

The hold is resolved from `<PREFIX>_OWNER_HOLD` and the host-wide marker
`<host root>/owner-hold`, where the host root is an absolute `<PREFIX>_STATE_DIR`
when set and otherwise `<home>/<stateDirectoryName>`; there is no marker-path
override, and the hold never narrows to one product. The hold does not relocate
the store and adds no flag or exit code.

## Compaction policy annotation

When the resolved configuration has no compaction policy — no `compaction` or
`compaction.*` origin with a layer other than `defaults` (the production
non-defaults declaration predicate reads the existing resolved configuration
origins; a defaults-only `PRODUCTION_DEFAULTS.compaction` reports absent, a
compaction branch declared in `.jaiship/config.yaml` reports declared) — and the
provider check would otherwise be `ok`, the check stays `ok` and adds the
non-failing annotation reason `compaction-policy-absent` immediately after
`owner-hold` in the closed 24-reason set, and appends the whole detail segment
`; compaction policy not declared (compaction)` to the existing bounded detail.

Otherwise-`ok` provider four-reason precedence when `compaction-policy-absent`
is emitted is `observed`, `park-active`, `compaction-policy-absent`,
`owner-hold`, `announcement-recorded`; the four-reason cap keeps the first four,
so `announcement-recorded` yields only when all five co-occur and both
annotations stay visible. When `compactionPolicy` is `declared: true` or absent,
the base otherwise-`ok` reason order `observed`, `park-active`,
`announcement-recorded`, `owner-hold` and every machine and human byte stay
identical to base. Detail composition
appends the owner-hold segment then the compaction segment; the detail clamp
order under `DOCTOR_MAX_DETAIL_CHARS` 200 is: base detail yields first (to zero
when needed), the compaction segment stays whole, the owner-hold prefix stays
whole, and only the owner-hold reason is clamped by code points to keep both
segments within 200. The annotation carries no evidence source (sources stay
11), no fix hint, no condition-catalog entry, no verdict, summary count or exit
change. With a declared policy or no compaction policy fact, every machine and
human byte is unchanged; a real provider defect keeps its own verdict and omits
the annotation.

The declared repository policy numbers, read-only production observer and retro
source are recorded in
[TDR-0101](../../../../../decisions/TDR-0101-lifecycle-compaction-policy-declaration.md).

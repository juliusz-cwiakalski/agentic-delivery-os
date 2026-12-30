# provider(1)

Status: shipped (M0-S13 engine; M1-S21 profiles and watching; GH-350 simulation,
migration, watch freshness, and the mount; GH-419 live response shapes; GH-420
quota headroom, observation ledger, projection and read-only explain; GH-421
lane seat substitution seam). Shipped
behavior summarized.

## NAME

`provider` - AI model provider policy: resolve, quota, parks, profiles, watches,
simulation, and legacy migration.

## SYNOPSIS

```
<binary> provider resolve [--chain <name>] [--profile <name>]
<binary> provider quota [--provider <name>]
<binary> provider parks list [--all] [--provider <name>]
<binary> provider profile resolve [--agent <name>] [--for-spawn]
<binary> provider watch status [--provider <name>]
<binary> provider explain [--profile <name>] [--provider <name>]
<binary> provider simulate --fixture <path>
<binary> provider migrate legacy [--profiles-dir <dir>] [--hook <path>] [--file <name>]... [--write]
```

## DESCRIPTION

Subscription-first chain resolution with zone-aware peak windows, quota
awareness, and budget gates; named self-expiring parks; fail-loud
announcements. Model hosts only (tracker, VCS, and CI providers are adapters,
not this family). Credentials resolve through the credential port, never direct
environment reads.

The provider family is the thirtieth prompt-required command family; the prompt-required inventory is exactly 34 - `supervise` 25th, `products` 26th, `clones` 27th, `install` 28th, `loop` 29th, `push` 31st, `state` 32nd, `decisions` 33rd, and `sync` 34th and last. It
answers `--help` from the static help inventory and `--version` as the
identity-only read, and every member below is reachable through the installed
product binary. The provider family exposes the eighth subcommand `provider
explain` and ninth help surface (GH-420).

Profile selection (M1-S21) is tier-driven configuration: tiers are
responsibility structure, profiles assign the model per tier with per-agent
overrides; selection heuristics are declarative policy (consequence times
reasoning depth divided by volume; capability gates are hard rules - a
text-only seat never receives a vision task; family-diversity and amplification
rules declared). A profile is eligible iff every provider it uses is available
(lazy, memoized probes); on exhaustion the chain switches automatically and
reverts on recovery; expensive windows park with cause and expiry; subscription
pacing rungs (declared goal priorities) move only the declared non-judgment
seats. `provider profile resolve` is the selection decision every spawn runs
(CLI or daemon); `--for-spawn` emits the model environment as validated data
records for the spawn wrapper.

Provider watching (GH-350, F-7; live response shapes GH-419) reads the Z.AI
coding-plan quota endpoint (`data.limits[]`: every limit is evidence, a crossed
`TOKENS_LIMIT` exhausts at the threshold, a `TIME_LIMIT` never parks), the
DeepSeek balance endpoint (`is_available` plus `balance_infos[]`, compared to
the configured floor against the declared `currency` or the currency sum), and
the subscription usage windows. Each declared watch target carries
`maxAgeSeconds`; a reading whose age reaches the bound is reported with the
watch-only `watch-stale` condition, is never probed, never coerced to clear,
and never reported as an outage. GH-420 adds the watch-target projection fields
`headroomPercent` (`1..99`, default `80`), `expirePercent` (`0..99`, at most
`headroomPercent`, default `50`) and `burnWindowSeconds` (positive, default
`3600`), the `quota-headroom` condition/park cause/skip reason, and the
`provider.observation` ledger record (schema `delivery.provider.observation.v1`,
key prefix `provider.observations:`, durable `sync-committed-before-ack` per
TDR-0102). The shared observation refresh seam visits only preference-chain
profile providers and reuses only observations valid under the validity-aware
rule (reusable while `ageSeconds < maxAgeSeconds` AND condition valid: clear and
floor failures to `maxAgeSeconds`, `provider-outage` below the 300s failure park
TTL, credential failures below the 900s credential park TTL, a parked quota
token-limit only before its governing reset, with `reset_missing` stale), so a
failure past its park TTL or a parked observation at or after its governing
reset is re-probed even while younger. It skips reusable observations with zero
fetch, fetches and persists exactly once when stale, derives history-derived
projection samples from persisted `provider.observation` history with the
profile's effective projection rules and no production injection, and is invoked
on demand at dispatch admission and on the resident daemon heartbeat cadence
with no new cadence key beyond `maxAgeSeconds`; the read-only
`provider watch status` and `provider explain` surfaces perform zero state writes
and zero live fetches, with `provider explain` deriving the same history-derived
samples. The same admission seat-substitution function is injected as a seam into
the shared switch-or-park lane watch (dispatch-owned and resident daemon, GH-421,
TDR-0103): before parking a lane it asks whether a later eligible profile supplies
a valid available seat, and the profile context is resolved per spawn or seat
switch, carrying the substituted seat model. Production binds the shared watch's
`conditionsFor` over the recorded provider ledger (`provider.park` and
`provider.observation`: `quota-exhausted` reset expiry, `balance-below-floor` no
expiry), extends its standing-park and availability closures to all three
causes, and mounts the resident daemon's `peakPause` port through
`daemon-compose` in supervise-only mode carrying the watch half only.
`provider profile resolve` keeps answering the selection decision every
spawn runs; no new subcommand, flag, or surface is added.

`provider simulate` replays one resolution from a bounded fixture with zero
state, credential, network, spend, or local-context effect, so a decision can
be verified offline. The committed configuration declares three profiles: `delivery` (mixed base),
`paid` (paid fallback), and `subscription` (subscription-only on
`zai-coding-plan`, 24 roster seats, disabled `peakPolicy` retaining a
projection-only override schedule UTC weekday 01:00–04:00 multiplier 2 buffers
1800/300 and 06:00–10:00 multiplier 3 buffers 300/600), with preference chain
base `delivery` and fallbacks `[subscription, paid]`; both watch targets declare
`maxAgeSeconds: 900`, `headroomPercent: 80`, `expirePercent: 50` and
`burnWindowSeconds: 3600`.

`provider migrate legacy` reads legacy provider profiles
and the pre-iteration hook as compatibility input under an assignment-only
grammar, prints a reviewable proposal with a per-source report, and writes only
under `--write`; a skipped source is reported by path with a closed reason and
never aborts the others, a partial run exits 1 with the proposal and report as
data, a run whose selected sources map no name refuses `no-mappable-source`, and
it never imports or executes the hook.

## MEMBERS

### `provider resolve [--chain <name>] [--profile <name>]`

Resolve one chain decision; the only mutating member, persisting parks and
announcements.

| Option | Meaning |
|---|---|
| `--chain <name>` | Resolve one declared chain instead of the default chain |
| `--profile <name>` | Scope the resolution to one named profile's providers |

Examples: `<binary> provider resolve`, `<binary> provider resolve --profile mixed --json`.

Exit status: `0` a provider was selected or a park was recorded; `1` a
classified configuration, credential, or budget refusal; `2` every provider was
skipped (announced, with skip reasons).

### `provider quota [--provider <name>]`

Evaluate quota conditions without writing state.

| Option | Meaning |
|---|---|
| `--provider <name>` | Evaluate one declared provider instead of the default chain |

Examples: `<binary> provider quota`, `<binary> provider quota --provider coding-plan --json`.

Exit status: `0` conditions were evaluated; `1` a classified configuration or
credential refusal; `2` an evaluation returned its declared negative verdict.

### `provider parks list [--all] [--provider <name>]`

Read the active park projection (the closed park causes include `quota-headroom`).

| Option | Meaning |
|---|---|
| `--all` | Include cleared and expired parks |
| `--provider <name>` | Narrow the projection to one provider |

Examples: `<binary> provider parks list`, `<binary> provider parks list --all --json`.

Exit status: `0` the projection was read; `2` a platform or state failure
prevented the read.

### `provider profile resolve [--agent <name>] [--for-spawn]`

Resolve the profile selection decision for a spawn.

| Option | Meaning |
|---|---|
| `--agent <name>` | Select the seat for one agent instead of the preference chain |
| `--for-spawn` | Emit the validated model environment record for the spawn wrapper |

Examples: `<binary> provider profile resolve`,
`<binary> provider profile resolve --agent reviewer --for-spawn --json`.

Exit status: `0` a profile was selected; `1` a classified profile or capability
refusal; `2` the selection was refused by provider availability.

### `provider watch status [--provider <name>]`

Read the declared watch conditions, each reading's observation freshness, and
its per-limit evidence.

| Option | Meaning |
|---|---|
| `--provider <name>` | Read one declared watch target instead of every target |

Each reading reports `name`, `condition`, `source`, `checkedAt`, `observedAt`,
`ageSeconds`, and `maxAgeSeconds`, plus the additive `limits` member (`type`,
`percentage`, optional `resetEpochMs`) for a clear or parked reading and the
additive `observedFields` member (documented field-path names only) for a
malformed object body. A malformed read names its class in `source` as
`malformed: <class>` while `condition` stays `provider-outage`; human output
prints one line per limit and appends the observed field names.

Examples: `<binary> provider watch status`, `<binary> provider watch status --json`.

Exit status: `0` every declared target was read; `1` a classified value
refusal; `2` a platform failure prevented the read.

### `provider explain [--profile <name>] [--provider <name>]`

Read-only explanation of observations, projection verdicts, and the resulting
nomination (GH-420).

| Option | Meaning |
|---|---|
| `--profile <name>` | Explain one named profile |
| `--provider <name>` | Explain one named provider |

For each profile and provider it prints the latest observation and its
age/maxAgeSeconds/freshness, each limit with percentage and reset, burn rate,
projected percentage at reset using the effective projection schedule (including
a disabled policy's retained override schedule) and history-derived samples from
persisted `provider.observation` history excluding the evaluated latest
observation, verdict `will-exhaust`/`will-expire`/`clear` with reason, and the
resulting nomination. The command is read-only with zero state writes, zero live
fetch, zero credential reads and zero park writes, and rejects unknown filters as
classified invalid input.

Examples: `<binary> provider explain`, `<binary> provider explain --profile subscription --json`.

Exit status: `0` the explanation was produced; `1` a classified invalid-input
refusal; `2` a platform failure prevented the read.

### `provider simulate --fixture <path>`

Replay a resolution from one bounded fixture without side effects.

| Option | Meaning |
|---|---|
| `--fixture <path>` | The bounded simulation fixture to replay |

Examples: `<binary> provider simulate --fixture tmp/simulate.json`,
`<binary> provider simulate --fixture tmp/simulate.json --json`.

Exit status: `0` the replay completed; `1` a classified fixture or input
refusal; `2` a platform failure prevented the replay.

### `provider migrate legacy [--profiles-dir <dir>] [--hook <path>] [--file <name>]... [--write]`

Read legacy sources as compatibility input and emit a proposal.

| Option | Meaning |
|---|---|
| `--profiles-dir <dir>` | Read legacy profiles from one declared directory |
| `--hook <path>` | Read the pre-iteration hook from one declared path |
| `--file <name>` | Select one legacy profile file by bare `.sh` basename; repeatable |
| `--write` | Write the proposal to the repository-committed configuration document |

Examples: `<binary> provider migrate legacy`,
`<binary> provider migrate legacy --profiles-dir ~/.delivery-os/config/profiles --json`,
`<binary> provider migrate legacy --profiles-dir ./legacy/profiles --file a.sh --file b.sh --write`.

Exit status: `0` a clean run produced a proposal; `1` a partial run returned the
proposal and report as data, or a classified migration refusal
(`provider.migrate.refused`) or an input refusal; `2` a platform failure
prevented the read.

## BUDGET REF

A declared budget is evaluated only where a resolution is evaluated. The
work-item ref resolves from an explicit fact, then from the local delivery
context (`.ai/local/pm-context.yaml`) through the same seam an omitted
`spend --ref` uses, and otherwise refuses. An enabled budget with no resolvable
ref refuses one `input.value.rejected` before any resolution, probe, credential
read, transport call, or write. `provider simulate` takes its ref from the
fixture; `quota`, `parks list`, `profile resolve`, `watch status`, and
`migrate legacy` never read the local delivery context and never fail because
one is absent.

## OUTPUT

Text: chain decision, quota conditions, park lines, profile selection, watch
lines. Envelope `data`: (`resolve`) `summary`, `chain`, `decision`, `skipped`,
`parks`, `announcements`; (`quota`) `providers[]`, `announcements[]`;
(`parks list`) `parks[]` (id, provider, cause, expiresAt, recheck);
(`profile resolve`) `outcome`, `profile`, `tier`, `rung`, `eligibility[]`,
`agentOverrides`, `envRecord`; (`watch status`) `providers[]` (name, condition,
source, checkedAt, observedAt, ageSeconds, maxAgeSeconds, the additive `limits`
of `{type, percentage, resetEpochMs?}` projected from a clear or parked reading,
and `observedFields` for a malformed object body, whose class stays in `source`
as `malformed: <class>` under the `provider-outage` condition); (`simulate`) the
replay payload with `simulation.stateWrites` at `0`; (`migrate legacy`) the
`proposal` document and its `report`.

## OPTIONS

Every member accepts the global `--json`, `--verbose`, and `--pretty` flags.
`--help` renders this family or a member page from the static inventory;
`--version` answers the binary identity and the build token only.

## EXIT STATUS

0 resolved or read; 1 misconfiguration, refusal, or invalid input (classified);
2 all providers skipped (announced, with skip reasons) or a platform failure
prevented the operation.

## EXAMPLES

```
$ <binary> provider resolve --json
{"data":{"summary":"selected provider-b (subscription)","decision":{"kind":"selected","providerName":"provider-b","costClass":"subscription"},"skipped":[{"providerName":"provider-a","reason":"peak-window"}]}}
```

A parked chain, with the honest resume instant and the skipped reasons (trimmed output):

```
$ <binary> provider resolve --json
{"data":{"summary":"parked chain:default (chain-exhausted) until 2026-11-20T10:30:00.000Z","decision":{"kind":"parked","park":{"name":"chain:default","cause":"chain-exhausted","expiresAt":"2026-11-20T10:30:00.000Z"}},"skipped":[{"providerName":"provider-a","reason":"peak-window"},{"providerName":"provider-b","reason":"peak-window"}]}}
```

Profile selection for a spawn (scripted mode, trimmed output):

```
$ <binary> provider profile resolve --agent reviewer --for-spawn --json | cat
{"data":{"profile":"mixed","rung":"cruise","eligibility":[{"profile":"mixed","verdict":"eligible","blockers":[]},{"profile":"deepseek","verdict":"eligible","blockers":[]}],"agentOverrides":{"reviewer":"tier1-judgment"},"envRecord":{"OC_MODEL_COORDINATOR":"tier2","OC_MODEL_REVIEWER":"tier1","recordFormat":"data-v1"}}}
```

Watch status (with the observation instant, the effective bound, and the
per-limit evidence; a malformed read adds `observedFields` and a
`malformed: <class>` source):

```
$ <binary> provider watch status --json
{
  "schemaVersion": "delivery.result.v1",
  "runId": "r_01J9A2C8K1P",
  "exitCode": 0,
  "timing": { "totalMs": 640 },
  "data": {
    "providers": [
      { "name": "coding-plan subscription", "condition": "clear",
        "source": "3 limits: 2 token, 1 count", "checkedAt": "2026-11-20T06:54:59Z",
        "observedAt": "2026-11-20T06:54:59Z", "ageSeconds": 0, "maxAgeSeconds": 900,
        "limits": [
          { "type": "TIME_LIMIT", "percentage": 12, "resetEpochMs": 1795158000000 },
          { "type": "TOKENS_LIMIT", "percentage": 61, "resetEpochMs": 1795158000000 },
          { "type": "TOKENS_LIMIT", "percentage": 12, "resetEpochMs": 1795154400000 }
        ] },
      { "name": "deepseek", "condition": "clear",
        "source": "balance 12.50 (sum of 1 currency) vs floor 5.00", "checkedAt": "2026-11-20T06:54:58Z",
        "observedAt": "2026-11-20T06:54:58Z", "ageSeconds": 1, "maxAgeSeconds": 900,
        "limits": [] },
      { "name": "openai", "condition": "watch-stale",
        "source": "observed at 2026-11-20T06:30:00Z; max age 900s", "checkedAt": "2026-11-20T06:54:58Z",
        "observedAt": "2026-11-20T06:30:00Z", "ageSeconds": 1498, "maxAgeSeconds": 900 }
    ]
  }
}
```

Simulation (zero writes), and the migration proposal:

```
$ <binary> provider simulate --fixture tmp/simulate.json --json | cat
$ <binary> provider migrate legacy --json | cat
```

## ERRORS

`provider.chain.empty`, `provider.chain.invalid`, `provider.quota.exceeded`,
`provider.outage`, `provider.auth.rejected`; profile selection adds
`provider.profile.absent`, `provider.profile.invalid`,
`provider.profile.capability-denied`, `provider.profile.unavailable`; the
env-record contract adds `provider.env-record.unauthorized`,
`provider.env-record.duplicate`, `provider.env-record.malformed`, and
`provider.env-record.oversized`. The GH-350 surface adds
`provider.peak.zone-unknown` (an undeclared or unknown IANA zone, refused before
evaluation), `provider.budget.exceeded` (a declared budget ceiling at or above
its bound), and `provider.migrate.refused` with one of its nine closed reasons —
`no-source`, `unreadable-source`, `oversized-source`, `shell-construct`,
`dynamic-value`, `target-exists`, `proposal-invalid`, `no-checkout`, and
`no-mappable-source` — for a whole-run refusal; a skipped source on a partial run
is data, not this identity. Budget evaluation with no resolvable work-item ref is
`input.value.rejected`, not a provider identity.

## SEE ALSO

[doctor.md](doctor.md), [queue.md](queue.md),
[feature-provider-engine.md](../../../../../spec/features/feature-provider-engine.md),
[feature-provider-profiles.md](../../../../../spec/features/feature-provider-profiles.md),
[provider-conditions-and-parks.md](../../../../../guides/provider-conditions-and-parks.md),
[zai-peak-hours-hook.md](../../../../../guides/zai-peak-hours-hook.md)

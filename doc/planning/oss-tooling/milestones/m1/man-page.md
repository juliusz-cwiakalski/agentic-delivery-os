# M1 outcome man page: the command surface after M1 (planned)

The command surface available after M1 exits, in man-page form. Planned
state; every entry carries its delivery story. The invocation prefix is
written `<binary>` per the pack conventions
([../README.md](../README.md)); the locked naming surface, including the
working name and the naming audit, lives in
[../../cli-command-registry.md](../../cli-command-registry.md). After M1
the bash stack remains installed as fallback with deprecation pointers
(removal is M4-S5). `deliver-ticket.sh` and `ceo-loop.sh` remain retained
primary entry points.

## NAME

`<binary>` - the delivery command-line tool.

## SYNOPSIS

```
<binary> <command> [options] [args]
<binary> <command> --help
<binary> --version
```

## DESCRIPTION

One command-line surface over a shared typed core. The executable is a
non-installed Bun bin with a `main`/composition entry; it is not added to the
installer. Root `--help` and `--version` are self-description only: zero state,
network, git, or configuration reads and zero writes. The entrypoint composes
exactly the prompt-required commands; an uncomposed invocation fails closed
through `fallback.internal` (platform, exit 2). See
[commands/entrypoint.md](commands/entrypoint.md). Turns tickets into
reviewed, tested, merged deliveries and manages the surrounding delivery
factory: attention digests, truth engines, machine-readable plans, the
queue and lanes, the resident dispatch daemon, provider routing, merge
transactions, closeout, and spend.

Every command returns a machine envelope (schemaVersion, runId, exitCode,
timing, data or error) with `--json`; errors come from one internal error
table; exit codes are the standalone projection (0 success, 1 user or
validation, 2 platform or provider). Where a bash predecessor emitted a
stable key=value summary, the replacement emits the same shape.

Every message the tool lands — a commit subject and body, a pull request title
and body, a squash landing message — is rendered from one typed
`delivery.message.context.v1` object through one declarative template registry,
one pure renderer and one validator. The `message` family is the read-only window
on that service: it renders a context, prints the effective template and its
layer, lints the registry, traces a landed commit to its template, and prints the
pull request and landing text.

## COMMAND FAMILIES

### Deliver

| Command (first delivered) | Usage |
|---|---|
| `dispatch` (M1-S9) | `<binary> dispatch <ref> [--harness <name>] [--resume-prompt <text>]` |
| `plan validate` (M1-S13) | `<binary> plan validate <ref>` |
| `plan diff` (M1-S13) | `<binary> plan diff <ref> [--against <base>]` |
| `plan overlap` (M1-S13) | `<binary> plan overlap <refA> <refB>` |
| `commit` (M1-S14) | `<binary> commit <ref> [--phase <phase>] [--dry-run]` |
| `verify change` (M0-S8) | `<binary> verify change <ref>` |
| `verify gates` (M0-S9) | `<binary> verify gates <ref>` |
| `verify deploy` (M1-S4) | `<binary> verify deploy <ref>` |
| `merge` (M1-S4) | `<binary> merge <ref> [--dry-run]` — the lifecycle merge path |
| `closeout` (M0-S14, M1-S12) | `<binary> closeout <ref> [--apply]` |

`phase complete <ref> <phase>` (M0-S10, M1-S14) performs the
record-plus-commit atomically for the completed phase's pending work by
default (`--no-commit` records the transition alone; config disables
per product). The completion runs inside a delivery session. Its staging set
is the mapped plan-phase scope union the change folder; a plan-absent
standalone commit may stage the change folder; unrelated strays are never
staged. The pm-notes transition is written before the commit act and the
pre-write bytes are restored if the act fails. The commit domain is five rows.
`plan validate` accepts and echoes an optional non-empty `phases[].summary`;
omission stays valid. When a change carries a contract and no plan artifact,
the plan source is the contract projection and the artifact `plan validate`
echoes is `chg-<ref>-contract.yaml`.

### See

| Command (first delivered) | Usage |
|---|---|
| `status` (M0-S6, M1-S10) | `<binary> status [--repo <path>]... [--json]` |
| `queue ready` (M0-S7) | `<binary> queue ready <ref>... (1..8 refs)` |
| `queue` (M1-S17; `--watch` GH-238) | `<binary> queue [list\|plan\|add\|prioritize\|dep\|claim\|release] [--watch]` |
| `lanes` (M1-S17; `--watch` GH-238) | `<binary> lanes list\|show <ref> [--watch]` |
| `blockers list` (M1-S16) | `<binary> blockers list [--open]` |
| `blockers answer` (M1-S16) | `<binary> blockers answer <id> [--choice <n>] [--text <s>]` |
| `board` (M1-S5) | `<binary> board [--watch]` |
| `brief` (M1-S6) | `<binary> brief` |

`--watch` is accepted on `lanes` and `queue` (GH-238): it streams bounded daemon
frames when the resident daemon is reachable and declares degraded bounded state
polling at exit 0 when it is not; it never fails and never emits a silent empty
stream.

### Operate

| Command (first delivered) | Usage |
|---|---|
| `provider resolve` (M0-S13) | `<binary> provider resolve [--profile <name>]` |
| `provider profile resolve` (M1-S21) | `<binary> provider profile resolve [--agent <name>] [--for-spawn]` |
| `provider watch status` (M1-S21) | `<binary> provider watch status [--provider <name>]` |
| `provider quota` (M0-S13) | `<binary> provider quota [--provider <name>]` |
| `provider parks list` (M0-S13) | `<binary> provider parks list [--all]` |
| `config` (M0-S4) | `<binary> config [--debug]` |
| `state` (M1-S2) | `<binary> state [check\|describe] [--store <name>]` |
| `lint` (M0-S10) | `<binary> lint <ref>` |
| `phase` (M0-S10) | `<binary> phase list\|complete\|reopen <ref> [<phase>] [--reason <s>]` |
| `db` (M0-S11) | `<binary> db size\|list\|prune\|reboot [--dry-run]` |
| `watchdog` (M1-S1) | `<binary> watchdog preflight\|teardown\|liveness <lane>` |
| `doctor` (M1-S3) | `<binary> doctor [--json]` |
| `daemon start` (M1-S18) | `<binary> daemon start [--foreground]\|stop\|status [--live]\|install\|uninstall` |
| `coordinator` (M1-S23) | `<binary> coordinator start --foreground [--fresh-budget]\|stop\|status [--live]\|tick` |
| `repos` | not delivered until M3-S6; bash utilities remain |

### Learn

| Command (first delivered) | Usage |
|---|---|
| `retro` (M1-S8) | `<binary> retro collect\|report [--level <name>]` |
| `spend` (M1-S19) | `<binary> spend [--ref <ref>] [--phase <phase>] [--amplification] [--json]` |

### Surfaces

| Command (first delivered) | Usage |
|---|---|
| `mcp` (M1-S7) | `<binary> mcp serve` (tools: status, verify-artifact, gate-report) |
| `message` (M6) | `<binary> message <render\|show\|lint\|explain\|pr\|landing> ...` |

`message` is the read-only window on the one message service the delivery
composes every commit, pull request and squash text through. It writes nothing:
every write stays in the command that owns it. The row carries its milestone
because the family completes the surface this page describes for M1.

| Verb | Usage |
|---|---|
| `message render` | `<binary> message render <operation> --context <file\|-> [--channel commit\|pr\|squash] [--json]` — render a message from a `delivery.message.context.v1` context |
| `message show` | `<binary> message show <operation> [--effective] [--layers] [--json]` — print the effective template and the layer that won; `--layers` prints every declaring layer, the templates it contributes and each template's contributed override diff |
| `message lint` | `<binary> message lint [--json]` — validate the registry and the repository override against the context schema |
| `message explain` | `<binary> message explain <sha> [--json]` — print the operation, template id and version, context hash and trailers recorded for a landed commit |
| `message pr` | `<binary> message pr <ref> [--json]` — print the pull request title and body |
| `message landing` | `<binary> message landing <ref> [--json]` — print the squash title and body |

## GLOBAL OPTIONS

- `--json` - machine envelope output. Interactive terminals print the
  full pretty envelope; scripted or piped invocations print one minified
  line with only `{"data":...}` or `{"error":...}` (schemaVersion,
  runId, and timing live in the audit ledger, not the agent's context);
  `--verbose` forces the full envelope anywhere.
- `--pretty[=auto|always|never]` - indentation when `--json` is set:
  `auto` (default) indents on an interactive terminal and minifies when
  piped; `always`/`never` enforce. Stream outputs (`--watch`) stay
  line-delimited (one JSON object per line) in every mode: multi-line
  objects would break stream framing.
- `--verbose` - full envelope in any mode.
- `--config <path>` - explicit config file.
- `--no-color` - plain output.
- `--help` - command help with examples.
- `--version` - version and build info.

Per-command reference pages with invocation examples and JSON outputs
are in [commands/](commands/).

## EXIT STATUS

0 success; 1 user or validation error; 2 platform or provider error.
State-unverified outcomes exit 2 and say why (never exit-0 silence).

## ENVIRONMENT

Typed overrides use the env prefix from the branding seam; secrets are
environment-only and never in files.

## FILES

repository committed and local config under the config dir from the branding
seam, including the `message.templates` and `message.trackerPrefixes` branches
that override the shipped message templates and declare the tracker prefixes the
single-change-ref rule reads; state lives in the local state dir (JSONL event log
plus SQLite indexes).

## SEE ALSO

Command contracts with inputs, outputs, and examples:
[contracts.md](contracts.md). Architecture at M1 end:
[architecture.md](architecture.md). Journeys: [journeys.md](journeys.md).

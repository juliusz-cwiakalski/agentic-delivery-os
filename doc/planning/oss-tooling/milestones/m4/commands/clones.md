# `clones` — the flat record set

Status: **delivered in GH-408** (M4-S40). Owner of the artifact class: the tool
binary. The live name is `clones`; `repos` is a permanent byte-compatible alias.

## Identity

`clones` is the live flat record set: one row per delivery-managed checkout on
the host. `clones list` serves `clones.v1`: `data.clones[]` with `cloneKey`,
`root`, `stateLocation`, `daemonReachable`, `handoverState`, `reversible`, and
the read-time `handoverGate`, plus `hostIndexRevision`. The human table keeps the
`CLONE` header.

The family has one verb, `list`.

## Entry points

| Invocation | What it does |
|---|---|
| `clones list` | Enumerates every registered clone, sorted by clone key, with the read-time handover gate. |
| `clones list --json` | The same facts under `clones.v1`. |
| `clones --help`, `clones --version` | Static help and the running version; both are read-free. |

## Aliases and errors

`repos list` is the permanent alias: it returns the delivered `repos.v1` payload
with `data.repos[]` and `repoKey` byte-identically, on success and on failure.
`projects list --flat` stays the only home of `--flat` and returns the delivered
`projects.v1` payload. Both surfaces render from one read under two naming modes.

`clones list` classifies under the delivered flat identities
`repos.identity-unreadable`, `repos.registry-corrupt`, and
`repos.state-unavailable`, with the delivered codes, summaries, remediation
hints, categories, retryability, consequences, and projections. No `clones.*`
identity is minted.

## Persisted names

Every persisted field, file, and array name is unchanged: the identity marker is
`project-identity.json` with `projectKey`, `projectIdentifier`, and `basename`;
the host index is `host-index.json` with `projects[]` and each entry's
`projectKey`; the plan, closeout, queue, and verify-gate documents keep
`repoKey`. A newly minted marker and a maintenance rewrite of the index carry the
`delivery.products.*` schema ids; an existing create-once marker keeps
`delivery.projects.identity.v1` forever, and an existing index keeps loading.
There is no data migration.

## Brand boundary

Command names, examples, and paths in this page are neutral. Every name-derived
value a binary prints resolves through the resolved brand identity.

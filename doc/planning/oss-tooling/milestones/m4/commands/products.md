# `products` — the product surface

Status: **delivered in GH-408** (M4-S40). Owner of the artifact class: the tool
binary. The live name is `products`; `projects` is a permanent byte-compatible
alias.

## Identity

`products` is the live product surface. A product is one or more repositories
planned and delivered as one, with its own product key. `products list` serves
`products.v1`: `data.products[]` with `productKey`, `name`, an optional
`workspaceRoot`, and `members[]`; each member carries `cloneKey` (or `root`), its
`trackerKind`, `state`, `health`, and `daemonReachable`. `partial` and
`degradedMembers[]` appear only when a member degraded. The human table prints
the `PRODUCT` and `REPOSITORY` columns.

The family has one verb, `list`. It offers no `--flat`: the flat record set of
clones lives at `clones list`.

## Entry points

| Invocation | What it does |
|---|---|
| `products list` | Enumerates every declared product in declared order and its members. |
| `products list --product <productKey>` | Scopes the read to one declared product. An undeclared key is `projects.unknown-group` at exit `1`. |
| `products list --json` | The same facts under `products.v1`. |
| `products --help`, `products --version` | Static help and the running version; both are read-free. |

## Aliases and errors

`projects list` is the permanent alias for the product enumeration: it returns
the delivered `project-groups.v1` payload with `data.groups[]`, `groupKey`, and
member `repoKey`, byte-identically. `projects list --project <productKey>`
scopes it; `projects list --flat` returns the delivered `projects.v1` payload
with `data.projects[]` and `projectKey`.

`--project` is accepted on this family's alias only, with its delivered meaning.
Supplying both `--product` and `--project` is refused through
`input.value.rejected`; no silent precedence exists. `products list` classifies
under the delivered product-surface identities: `projects.identity-unreadable`,
`projects.registry-corrupt`, `projects.state-unavailable`,
`projects.config-invalid`, `projects.unknown-group`, and
`projects.scope-unavailable`. No `products.*` identity is minted.

## The local declaration

The reader tries `products.local.yaml` (`delivery.products.local.v1`) first and
`projects.yaml` (`delivery.projects.groups.v1`) second. Either declared schema id
is accepted at either path. The product-level `productKey` and the legacy
`groupKey` map to one internal product key; the member-level `cloneKey` and the
legacy `repoKey` map to one internal clone key. A document that declares both
spellings on one product or one member is refused as
`projects.config-invalid`. When both files exist the preferred file wins and the
ignored legacy path is named on stderr at exit `0`; it never enters a payload.

## Brand boundary

Command names, examples, and paths in this page are neutral. Every name-derived
value a binary prints resolves through the resolved brand identity.

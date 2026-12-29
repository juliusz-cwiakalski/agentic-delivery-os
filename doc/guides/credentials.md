---
ados_distribution: redistributable
---
# Credentials

How credential declarations, product bindings and integration coordinates are
layered, selected and resolved, and how secret material stays out of repository
checkouts. The delivery vocabulary — product, repository, clone identity,
product key — is defined once in the
[delivery vocabulary](../overview/ubiquitous-language.md#the-delivery-vocabulary).

## 1. Credential layers and precedence

A credential declaration is a reference, never a secret value. Each declaration
belongs to exactly one layer, and a declaration in the wrong layer is refused by
its dotted field name with a message naming the host layer
`credentials/config.yaml`; it is never silently ignored.

| Layer | Location | Credential declarations it may carry |
|---|---|---|
| Defaults | Shipped in the binary | Shipped default references only (`provider.credentials.zai`, `github.credential`, `jira.credential`); no `credentials`, `bindings` or `integrations` defaults |
| Repository-committed | `<repo>/.jaiship/config.yaml` or the selected file | `integrations.<kind>.host`, `integrations.<kind>.credential`, and the legacy `provider.credentials`, `github.credential` and `jira.credential` references; refuses `credentials` and `bindings` |
| Host | `<hostStateRoot>/credentials/config.yaml` | `credentials.<integration>.profiles.<role>` and `bindings.<productKey>.<integration>`; refuses `integrations` and the legacy credential branches |
| System | Platform system configuration | No credential declarations accepted |
| User-global | Operator configuration directory | No credential declarations accepted |
| Repository-local | `<repo>/.jaiship/config.local.yaml` | No credential declarations accepted |
| Environment and CLI | Resolver layers | No credential declarations accepted |

The host file accepts only `credentials` and `bindings`; the repository-committed
manifest accepts `integrations` and the legacy credential references and refuses
`credentials` and `bindings`. System, user-global, repository-local, environment
and CLI layers refuse every supported or legacy credential branch with
`config.value.invalid`, naming the dotted field in `key` and carrying a message
that points at `<hostStateRoot>/credentials/config.yaml`. Under `CI=true` the
repository-local layer is skipped with reason `ci-disabled` and is never read.
Shipped defaults stay in the binary and add no `credentials`, `bindings` or
`integrations` default entries.

There is `no project-local credential layer`: a checkout's local override file
cannot declare profiles, bindings or credential references. The checked-in
manifest keeps only integration coordinates and credential role requests, so a
product repository stays reviewable without carrying credential material.

> **Principle:** Layers select the declaration; the declaration selects the
> style; the style resolves once.

For one `(product, integration)` pair, selection checks the declarations in this
order:

1. Host binding: `bindings.<productKey>.<integration>`.
2. Product request: `integrations.<kind>.credential`.
3. The `default` profile role.

Every candidate is audience-checked. The result reports its provenance as
`binding=host`, `binding=request` or `binding=default`. A host binding is the
audience for that profile and product pair, wins over the request, admits only
that product and never widens the profile for other products; a product
request remains audience-checked. An unset `default` profile or a binding naming
an absent role refuses `profile-missing`, naming the role or `default`, and never
falls back. Duplicate `(productKey, integration)` bindings are refused ambiguous
by key. A clone with no declared product resolves no binding and may use only the
default profile.

Each profile declares `sourceKey` plus an optional `audience` and an optional
`targets` list:

- `sourceKey` uses the closed four-style vocabulary (`literal`,
  `environment-prefixed`, `command`, `harness-store`) and the shared source-key
  validator; a field the declared style does not admit is refused.
- `audience` is `"*"` or a non-empty list of declared product keys. Only the
  `default` role may omit it, which means an implicit `"*"`; every non-default
  role requires an explicit audience.
- `targets` is an optional non-empty host list. An absent value defaults to
  `github.com` for `github`, `gitlab.com` for `gitlab` and none for Jira. A Jira
  environment-family profile with no target host is refused. Environment-family
  resolution checks the integration coordinate host on every use and refuses a
  changed host.
- A command profile may not declare `--hostname` or `--hostname=...`; its host
  slot is binding-supplied from `integrations.<kind>.host`.

Declared product keys used as binding or audience keys are validated at first
use with `DECLARED_PRODUCT_KEY_PATTERN` and `isDeclaredProductKey`. Two products
sharing a key are refused naming the key and both products, the clone identity is
never a credential key, and new identifiers use product, productKey and
cloneKey vocabulary.

Origins report `layer=host file=<path> line=<n>`,
`layer=repository-committed file=<path> line=<n>`, or `layer=defaults` with no
file or line.

## 2. Credential styles, cost, and when to choose

| Style | What it names | Cost | When to choose |
|---|---|---|---|
| `literal` | An environment variable verbatim | The value lives in the process environment, readable by same-user processes and `/proc`; no child process | CI secrets and explicit shell exports |
| `environment-prefixed` | A suffix on the environment prefix derived from the branding seam | Same environment exposure as `literal`, namespaced by the prefix | Several tools share a host and you want prefixed variable names |
| `command` | An allowlisted absolute program plus its pinned subcommand argv | One bounded child execution per reference per process (memoized), closed stdin, reduced child environment, captured stdout bound, optional `timeoutMs` up to 30 000 ms | A CLI already holds the login, such as `gh auth token` |
| `harness-store` | A harness identity plus an `integrationId` | Reads the active harness store export; requires exactly one active entry, refuses OAuth entries, never writes the store | The harness owns the credential store |

No style has a fallback or admits a chain: an unresolvable declaration refuses
by name and never consults a second source, and material comes only from the
declared style's own source.

## 3. Per-integration setup

### GitHub — three ways

Declare the integration coordinate once in the repository-committed manifest:

```yaml
integrations:
  github:
    host: github.com
    credential: default
```

Then choose one of three host-layer profile styles in
`<hostStateRoot>/credentials/config.yaml`.

Literal environment variable:

```yaml
credentials:
  github:
    profiles:
      default:
        sourceKey:
          style: literal
          name: GITHUB_TOKEN
```

```sh
export GITHUB_TOKEN="$(gh auth token)"
```

Environment-prefixed variable, named by the suffix on the branding seam's
environment prefix:

```yaml
credentials:
  github:
    profiles:
      default:
        sourceKey:
          style: environment-prefixed
          suffix: GITHUB_TOKEN
```

Command source reading the authenticated CLI:

```yaml
credentials:
  github:
    profiles:
      default:
        sourceKey:
          style: command
          program: /usr/bin/gh
          args: [auth, token]
```

The `gh` command source receives its `--hostname` slot from
`integrations.github.host` at resolution; never declare `--hostname` in the
profile. A product binding in the host file selects a role for one product:

```yaml
bindings:
  acme:
    github: team
```

### Jira

Declare the integration coordinate in the repository-committed manifest, then
declare a host-layer profile. Environment-family Jira profiles require an
explicit `targets` host:

```yaml
# repository-committed manifest
integrations:
  jira:
    host: acme.atlassian.net
    credential: default
```

```yaml
# host layer
credentials:
  jira:
    profiles:
      default:
        sourceKey:
          style: literal
          name: JIRA_TOKEN
        targets: [acme.atlassian.net]
```

The workflow mapping under `jira.workflows` stays in the repository-committed
manifest and is unchanged by the credential layers.

### GitLab

Declare `integrations.gitlab.host` as `gitlab.com` or a self-hosted host; the
profile target defaults to `gitlab.com` when `targets` is omitted. Use a
`literal` or `environment-prefixed` profile with `GITLAB_TOKEN`. The shipped
command allowlist contains the tracker CLI token read and the harness credential
export; a GitLab CLI command is not an allowlisted command source.

### AI providers

Provider credentials keep the `provider.credentials.<name>.sourceKey` branch in
the repository-committed manifest, with the shipped default
`provider.credentials.zai` referencing `ZAI_API_KEY`. Declare a provider's
source key with the same closed four-style vocabulary and shared validator. The
host file accepts only `credentials` and `bindings` and refuses
`provider.credentials`; system, user-global and repository-local layers refuse it
too.

## 4. Security model

**What is stored where.** Only declarations are stored: host-layer profiles
carry a source key reference, optional audience and optional targets; host
bindings carry a role name; the committed manifest carries integration hosts,
credential role requests and legacy credential references; shipped defaults live
in the binary. Secret material is never persisted by the tool; it is resolved at
use time from the declared style's own source and returned once to the caller.

**Permissions.** The host credentials file lives outside every checkout under
the host state root. Restrict the directory and file to the owning operating
account so no other account can read the declarations. Environment-backed
values are readable by same-user processes and through `/proc`.

**What is never written.** Secret material is never written into configuration
files, the repository, the host file, logs, error payloads, diagnostics,
metadata or state. There is no discovery, no fallback chain and no migration;
misplaced declarations fail closed, the clone identity is never a credential
key, and under `CI=true` the repository-local layer is skipped with zero reads.

**Redaction.** Resolved material registers for serialization redaction at the
moment it is materialized, so no log line, throw payload or rendered diagnostic
can echo it. Diagnostics and refusals name the source identity, reference name,
one closed reason token and the fixed remedy — never the value. Malformed child
output throws without rendering raw output, and configuration inspection redacts
registered values in every mode.

## 5. Reading `jaiship auth list` and `jaiship doctor` output

The credential-layer model defines the facts these surfaces render; the output
contract is the same for both and never includes secret material:

| Field | Meaning |
|---|---|
| Integration and role | The integration coordinate and selected profile role |
| Provenance | `binding=host`, `binding=request` or `binding=default` |
| Origin | `layer=host file=<path> line=<n>`, `layer=repository-committed file=<path> line=<n>`, or `layer=defaults` with no file or line |
| Audience | `declared` for an explicit `"*"` or product-key list, `implicit default` for an omitted `default`-role audience |
| Resolvable state | Resolved or unresolvable, with `profile-missing` naming the missing role or `default` |
| Target-assumed state | Whether the target host is declared or assumed from the kind default |

`jaiship auth list` reports the declared profiles, bindings and integration
coordinates per product with provenance and origin. `jaiship doctor` reports
resolvability and target-assumed state for the same declarations. Neither renders
material; a refusal names the source identity, the closed reason and the fixed
remedy only.

## 6. Troubleshooting

### Stale layer override

A declaration left in a refused layer fails with `config.value.invalid` naming
the dotted field. Inspect where a value wins with `config get <key>
--show-origin` or `config debug`, then remove the declaration from that layer.
Profiles and bindings belong in `<hostStateRoot>/credentials/config.yaml`;
integration coordinates belong in the repository-committed manifest. A changed
target host refuses `host-target-mismatch` at resolution — update the profile's
`targets` or the integration host so they agree.

### Missing `gh`

A command profile naming `gh` refuses `program-unavailable` when the binary is
absent or not at the declared absolute path, and `non-zero-exit` when `gh` is not
authenticated for that host. Install `gh` at the declared path, run
`gh auth login --hostname <host>`, or choose a `literal` or
`environment-prefixed` profile. No other style is tried automatically.

### Locked keyring

A `harness-store` profile reads the active harness store export. When the
keyring backing the store is locked or unavailable, resolution refuses with a
closed reason such as `program-unavailable` or `shape-drift`. The tool never
calls a keyring API, never unlocks a keyring and never caches material. Unlock
the keyring in the session, or declare another style; there is no fallback.

### opencode without a background service

A `harness-store` profile with `harness: opencode` and the opencode credential
export need the opencode store to be reachable. Without the running background
service or when the export holds zero or several active entries, resolution
refuses (`program-unavailable`, `empty-output` or `ambiguous-account`) and never
falls back. Start the service or harness session, or choose a `literal`,
`environment-prefixed` or `command` profile.

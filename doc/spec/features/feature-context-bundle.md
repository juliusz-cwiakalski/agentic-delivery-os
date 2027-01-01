---
ados_distribution: internal
id: SPEC-CONTEXT-BUNDLE
status: Current
created: 2026-12-07
last_updated: 2026-12-27
owners: ["engineering"]
service: delivery-os
summary: "The just-in-time role bundle and on-demand section read: ten bundle roles with tool-held mandatory section sets, the `notes` section in the pm mandatory set, role-addressed notes filtered by `readBy` with archived notes never served, the declared section order, a deterministic sha256 bundle hash, a missing list with one reason per absent section, the phase contextFor add-on that may widen and never narrow a role's set, three measures with a single warning that never truncates, the host-local read-telemetry JSONL store and its bundle/fetch records, the fetch-rate and served-read amplification report the change brief carries, and the `context scopes <ref>` verb exposing the three resolved local-state scopes (workstation, repository-shared and per-change) in machine and human output."
links:
  related_changes: ["GH-436", "GH-437", "GH-528", "GH-567", "GH-469"]
  related_decisions: ["ODR-0008"]
  contracts:
    - "packages/core/src/contracts/context-bundle.ts"
    - "packages/core/src/contracts/read-telemetry.ts"
    - "packages/core/src/domain/context-bundle.ts"
    - "packages/core/src/domain/bundle-measures.ts"
    - "packages/core/src/domain/change-brief.ts"
    - "packages/core/src/app/state-scope.ts"
    - "packages/adapters/src/host/read-telemetry-store.ts"
    - "packages/cli/src/commands/context.ts"
    - "packages/cli/src/output/context-text.ts"
---

# Feature: Context Bundle

> **Role of this Document:** Source of truth for the role bundle and the on-demand section read. It describes the delivered command surface, the section vocabulary, the mandatory sets, the deterministic identity, the measures, and the host-local read telemetry. The change contract it reads is specified in [Change Contract](feature-contract.md); the state and next-step projection that names each bundle command is [Workflow Family](feature-workflow-family.md); the PM's change brief that reports the read measures is [Brief](feature-brief.md).

## 1. Overview

A context bundle is a deterministic projection of one change contract for one role at one moment. It answers the role's question without a whole-file read: it serves the role's mandatory sections in the declared order, names every mandatory section the contract cannot produce, stamps the contract revision and a sha256 bundle hash, and reports the measures that show whether the projection spends more attention than the role needs. The bundle is not a second artifact. It is derived from the contract, the role, the state, the phase, the active flags, the optional ticket read and the optional confirmed handover.

The command family is `context`. `context bundle` builds the whole set; `context get` serves one section identifier on demand, which is also the identifier the bundle prints; `context scopes <ref>` exposes the three resolved local-state scopes for a change. All three are read-only. A served bundle appends one host-local read record; a fetch appends one fetch record; `context scopes` appends no read record. None writes a capsule event, a commit, an artifact byte or a worktree change.

The tool holds the mandatory set per role. A change contract may widen a role's set on one phase through `contextFor`, and an exclusion that names a mandatory section is ignored and disclosed, so a phase never removes a section the role must read. The bundle is served whole even when it exceeds its shape's warning line; the warning names the measure and the sections that carry the excess and truncates nothing.

## 2. Business Context

### 2.1 Problem Statement

- **Problem:** A role that reads the whole contract for every phase pays for sections it does not use and reconstructs its own reading list. When two roles read different files, or the same file at different moments, its answer is no longer reproducible from the same inputs.
- **Affected Users:** Every delivery role with a bundle (`pm`, `contract-author`, `acceptance-author`, `coder`, `pre-code-reader`, `reviewer`, `doc-syncer`, `runner`, `pr-manager`, `retrospective`), the PM reading the measured fetch rate, and a reviewer reading a change from outside a lane.
- **Business Impact:** One role-specific projection replaces whole-file reading. The bundle hash makes a stale read visible, the missing list prevents silent absence, the host-local records make the read rate measurable without committing history, and the warning line exposes a bundle that has outgrown its role without hiding any content.

### 2.2 Goals & Success Metrics

- **Primary Goal:** Serve every role exactly the sections it must read, deterministically, with every absence named and every read measurable.
- **KPIs:** Mandatory sections omitted from a served bundle: **0**. Two builds from the same five inputs that differ in bytes or hash: **0**. Reads that write a committed byte: **0**. Bundle fetch rate against its reported 10 percent target: reported per role and phase, never a merge gate.

## 3. User Experience & Functionality

### 3.1 Command surface

```text
jaiship context bundle <ref> --for <role> [--phase <PH-nn>] [--ref <ref>]
jaiship context get <ref> --section <id> --role <role> [--phase <PH-nn>] [--reason <text>] [--ref <ref>]
jaiship context scopes <ref> [--ref <ref>]
```

`--for` and `--role` select the same role. `--ref` reads the named change from outside a lane, which is how a reviewer receives a bundle in a plain checkout. `--section` accepts a section name or a section name with one item identifier (`criteria.AC-02`, `work.PH-03`, `handover.PH-05`). The global `--json`, `--verbose` and `--pretty` flags are accepted. No verb reads stdin and none prompts. A missing role, a missing reference or an unknown section is an invocation or `change.*` refusal before any read record is written.

`context scopes <ref>` returns the context data payload `data.arm: "context"`, `data.ref` and `data.scopes` with the three resolved paths (GH-528 DEC-02, API-4):

| Key | Meaning |
|---|---|
| `workstation` | `<hostRoot>` — the workstation state scope (`~/.jaiship-state/**` by default) |
| `repositoryShared` | `<projectStateRoot>/local` — the clone's repository-shared local scope (`~/.jaiship-state/projects/<cloneKey>/local`), shared by linked worktrees and surviving worktree removal |
| `changeLocal` | `<changeFolder>/.local` — the per-change local scratch scope |

The human render prints the same three resolved paths with `workstation:`, `repositoryShared:` and `changeLocal:` labels. An invalid or unresolved ref is refused with the existing context/change identities, and the verb adds no capsule event, commit, artifact byte or state record.

Under lane containment, proactive allowed-location naming keeps roles inside the
allowed locations: every role's context bundle scopes name the three local-state
scopes (`workstation`, `repositoryShared`, `changeLocal` `<changeFolder>/.local`),
per-change scratch is `<changeFolder>/.local`, and `/tmp` and `/tmp/opencode` are
external and refused, so roles use `<changeFolder>/.local` and the three
local-state scopes instead. The committed lane containment also admits reads of
the shared host shell-output pattern `~/.local/share/opencode/shell/<shell-dir>/sh_*.out`.
The shared tree is not session-partitioned across host sessions and sibling lanes and counts vary:
non-`sh_*.out` files can exist and are read-denied for the five declaring
standard seats without an appended `read *` allow (`ceo-assistant`, `coder`,
`contract-author`, `pm`, `pr-manager`) and for list-less seats, and are readable
for the six seats appending `read *` allow (`readiness-reviewer`,
`review-feedback-applier`, `reviewer`, `toolsmith`, `external-researcher`,
`image-generator`) as a declared limitation; reads are limited to `sh_*.out`,
shell-tree edits are allowed only for the four edit-* seats appending `edit *`
allow (`readiness-reviewer`, `review-feedback-applier`, `reviewer`, `toolsmith`)
and denied for every other seat (including the two read-only seats
`external-researcher` and `image-generator`, which append `edit *` deny), and
grep reaches the shared tree through the base grep allow. Paths under `~/.local/share/opencode/` outside the shell tree stay
external-denied. A harness refusal reads `Permission denied: external_directory`,
its failure header names the target path, and the message prints no literal
directory string. See the TDR-0089 GH-567 amendment.

### 3.2 The ten roles and their mandatory sets

| Role | Mandatory sections |
|---|---|
| `pm` | `ticket`, `decisions`, `flags`, `handover`, `state`, `notes` |
| `contract-author` | `ticket`, `facts`, `criteria`, `decisions`, `flags` |
| `acceptance-author` | `ticket`, `goal`, `criteria`, `proofs` |
| `coder` | `ticket`, `goal`, `criteria`, `proofs`, `work`, `flags`, `handover` |
| `pre-code-reader` | `ticket`, `goal`, `facts`, `criteria`, `decisions`, `proofs`, `work`, `flags` |
| `reviewer` | `ticket`, `goal`, `criteria`, `proofs`, `decisions`, `flags`, `handover` |
| `doc-syncer` | `ticket`, `goal`, `criteria` |
| `runner` | `proofs`, `work` |
| `pr-manager` | `ticket`, `goal`, `criteria`, `proofs`, `flags` |
| `retrospective` | `facts`, `criteria`, `proofs`, `work`, `flags`, `handover`, `state` |

The CEO reads the brief instead of a bundle. The tool's set is the authority: a phase's `contextFor` add-on may add a section, and an exclusion naming a mandatory section is ignored, so the excluded section is still served.

### 3.3 The section vocabulary and order

Sections are emitted in one declared order: `ticket`, `goal`, `facts`, `criteria`, `decisions`, `proofs`, `work`, `flags`, `notes`, `handover`, `state`. The same identifiers are the fetch vocabulary. A phase-scoped bundle narrows `work` to that phase and its commands, and serves the previous phase's confirmed handover only.

The `notes` section serves exactly the contract's role-addressed free text: the notes whose `readBy` names the bundle role and that are not declared `archived`, with an archived note never served. The same filtered value is what `context get --section notes` serves. A role that no non-archived note addresses is served no notes value: the section is absent and, when the role's selected set carries `notes` (for example the `pm` mandatory set), it appears once in `missing` with the builder's reason `the contract carries no notes section` rather than an empty list. A role whose selected set does not carry `notes` receives no notes section at all.

A mandatory section the contract cannot produce is absent from the sections and appears once in `missing` with its reason: the tracker read was not supplied, no handover was committed for that phase, or the contract carries no such section.

The shape reads in one declared order: three or more declared phases is `phased`; below that count an active flag is `flagged`; below that a decision whose stored entry carries the record it needed is `phased`; and neither is `light`. It is the contract's own shape derivation, so the bundle header and the workflow state never disagree. The shape selects the bundle's warning line.

A light change's coder is its first reader: its bundle carries the ticket and the card (the contract's `goal`, `criteria`, `proofs`, `work` and `flags` sections), and the change runs no `pre_code_read`. A card that leaves a check of the ticket's typed block without an obligation refuses the bundle: the builder serves no sections and returns one `refusal` naming the uncovered check with `change.coverage.missing`. The join is the preflight's declared textual one — the check identifier or its statement appears in an obligation, a criterion or a fact.

### 3.4 The identity and the warning line

The bundle schema is `delivery.context-bundle.v1`. The header carries `shape`, `flags`, `role`, `phase`, `state`, `revision` and `bundle`. `bundle` is `sha256:` followed by the digest of the header without the hash, the ordered section identifiers, the missing list and the measures. It covers no clock value, so two builds from the same inputs are byte-identical and carry the same hash, and a reader comparing two hashes learns whether the projection changed. When the runtime supplies the resolved local-state scopes, the document carries them as `scopes` and the hash covers `scopes`, so the hash is location-dependent once scopes with absolute host and worktree paths are supplied; no in-repo consumer compares hashes across checkouts. A bundle build without scopes omits the field and keeps its delivered hash.

Three measures are computed from the rendered sections:

| Measure | Meaning |
|---|---|
| `lines` | The bundle's line count against its shape's line (`light` 200, `flagged` 400, `phased` 700). |
| `duplicateLineShare` | The percentage of lines stated in more than one section, against a 10 percent target. |
| `wordsPerCriterion` | The free-text words a section spends per criterion, against a 40 word target. |

A bundle over its line is served whole. It carries one `warning` naming the measure and the sections that carry the excess, in the precedence `shape-line`, `duplicate-line-share`, `words-per-criterion`. Nothing is truncated and the machine payload stays authoritative.

### 3.5 Read telemetry

Every served bundle appends one record of kind `bundle` to a host-local JSONL store under the configured state root at `<state root>/read-telemetry/<ref>/read-telemetry.jsonl`. The record carries the schema identifier `delivery.read-telemetry.v1`, the role, the tool's time in UTC RFC 3339 with milliseconds, the optional phase, the contract revision, the bundle hash and the served byte count. An on-demand `get` appends one record of kind `fetch` carrying the section and the reason.

Read telemetry is never committed. A refused record is disclosed as a warning on the served answer and never gates it. An absent state root refuses the record with the state layer's own identity and the read still answers.

### 3.6 The reported measures

The PM's change brief folds the store and the change's artifact bytes into `readTelemetry`:

- **Fetch rate:** fetches divided by bundles served, overall and per role and phase, against the 10 percent target. The target is a risk signal and a retrospective input, never a merge gate.
- **Served-read amplification:** the bytes every bundle of one change served divided by the artifact set's bytes, against the 5 times target.

Both figures are computed from the host-local records and the artifact files, with no new measurement. `context bundle` prints the size measures; `brief change` prints the rate and the amplification.

### 3.7 Edge cases and refusals

- A contract that is absent, unreadable or invalid is a classified `change.*` refusal, never an empty bundle.
- A light coder bundle whose card leaves a ticket check without an obligation is refused with `change.coverage.missing`, naming the uncovered check, and no section is served.
- An exclusion that names a mandatory section is ignored, and the served bundle still carries that section.
- A note whose `archived` is true is never served, and a note whose `readBy` does not name the bundle role is never served; when no addressed non-archived note exists the notes value is absent, listed in `missing` when the role's set carries `notes` and never served as an empty list.
- A section identifier outside the declared vocabulary, or an item identifier the section does not carry, is `change.schema.invalid` and writes no fetch record.
- A bundle over its warning line is served with its warning, not refused.
- Two concurrent readers each append their own host-local record; the store's append is atomic and no read changes the committed scope.

## 4. Technical Architecture & Codebase Map

### 4.1 High-level design

The builder is a pure function of the parsed contract and the injected reading facts. The command handler reads the contract, builds the envelope, renders it, appends one host-local record and returns data. The CLI edge owns streams, human rendering and exit codes.

### 4.2 Core components

| Path | Responsibility |
|---|---|
| `packages/core/src/contracts/context-bundle.ts` | The schema identifier, roles, section order, mandatory sets, shapes, header keys, measure targets and warning lines. |
| `packages/core/src/domain/context-bundle.ts` | Section selection with `contextFor`, section values, the missing list, the hash and the on-demand section resolver. |
| `packages/core/src/domain/bundle-measures.ts` | The three measures, the single warning, the fetch rate, the amplification and the read report. |
| `packages/core/src/contracts/read-telemetry.ts` | The read-record schema, kinds and keys. |
| `packages/adapters/src/host/read-telemetry-store.ts` | The host-local JSONL store, its path and its atomic append and read. |
| `packages/core/src/domain/change-brief.ts` | The `brief change` projection that carries `readTelemetry`. |
| `packages/core/src/app/state-scope.ts` | The pure `resolveLocalStateScopes` resolver: workstation `<hostRoot>`, repository-shared `<projectStateRoot>/local` and per-change `<changeFolder>/.local`. |
| `packages/cli/src/commands/context.ts` | The `bundle`, `get` and `scopes` handlers and their refusals. |
| `packages/cli/src/output/context-text.ts` | The human bundle, section and scopes render. |

### 4.3 API and data architecture

A bundle carries no stored artifact. The read store is one append-only JSONL file per change under the state root, outside the repository. The bundle envelope is the data contract other pages cite: `header`, `sections`, `missing`, `measures` and optional `warning`.

## 5. Non-Functional Requirements

### 5.1 Security and privacy

Read telemetry carries role, phase, section, reason, revision, hash and byte count only. It never carries section content, ticket text or a credential. The store lives under the host state root and is excluded from commits.

### 5.2 Performance and scalability

A bundle build is linear in the contract's nodes. The hash is one sha256 over the emitted body. The store append is one file append. The measures are one pass over the rendered lines.

### 5.3 Localization and accessibility

The machine payload is the authority. The human render names each section and the warning; a truncation of a large section names the total and never changes the served set.

## 6. Quality Assurance Strategy

### 6.1 Testing approach

| Level | Location | Scope |
|---|---|---|
| Behaviour | `tests/behaviour/context-bundle-envelope.test.ts` | Every mandatory section in order, the missing list, the revision and the hash |
| Behaviour | `tests/behaviour/context-bundle-mandatory-set.test.ts` | An excluded mandatory section is still served; the `notes` section serves only the role-addressed non-archived notes, is absent when no addressed note exists, sits in the `pm` mandatory set, and the shipped `context bundle --for pm` live probe serves a `readBy: ["pm"]` dispatch-order note beside the shipped `pm.md` step 6 |
| Behaviour | `tests/behaviour/context-bundle-warning-line.test.ts` | An over-line bundle is served with one warning |
| Behaviour | `tests/behaviour/context-bundle-determinism.test.ts` | Two builds are byte-identical with the same hash |
| Behaviour | `tests/behaviour/context-get-section.test.ts` | One section is fetched and one record is written; `context scopes` returns the three resolved local-state scopes in machine and human form and refuses an invalid or unresolved ref with the existing identities |
| Behaviour | `tests/behaviour/context-read-telemetry.test.ts` | A read leaves no committed byte |
| Behaviour | `tests/behaviour/bundle-measures-amplification.test.ts` | The fetch rate and the amplification for the fixture change |
| Behaviour | `tests/behaviour/change-surface-entrypoint.test.ts` | The family through the shipped entrypoint |

## 7. Operational and Support

### 7.1 Configuration

The store uses the state layer's configured state root and no second configuration key. A missing state root is a disclosed refusal, not a failed read.

### 7.2 Observability

`brief change` reports the fetch rate per role and phase and the amplification. A record refusal is named in the command warning.

## 8. Dependencies and Risks

- **Risk: a bundle that grows without a reader noticing.** The shape line and the duplicate and per-criterion measures warn, and the removal test in review decides content.
- **Risk: a mandatory set that drifts per role.** The set is one declaration in the contracts module and a change to it lands only as a reviewed change.
- **Risk: a read record mistaken for committed evidence.** The record lives under the host state root and never enters a capsule event, a commit or a state record.

## 9. Glossary and References

| Term | Meaning |
|---|---|
| Context bundle | The deterministic per-role projection of one contract at one moment. |
| Mandatory section | A section the tool serves to a role and a phase cannot remove. |
| `contextFor` | The optional per-role include and exclude add-on a work phase declares. |
| Bundle hash | The sha256 over the emitted header without the hash, sections, missing list and measures. |
| Read telemetry | The host-local bundle and fetch records that make reads measurable. |

- [Change Contract](feature-contract.md)
- [Workflow Family](feature-workflow-family.md)
- [Brief](feature-brief.md)
- [Change Lifecycle Guide](../../guides/change-lifecycle.md)

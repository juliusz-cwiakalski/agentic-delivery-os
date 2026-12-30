---
ados_distribution: internal
id: SPEC-VOCABULARY-CONFORMANCE
status: Current
created: 2026-11-30
last_updated: 2026-12-29
owners: ["engineering"]
service: delivery-os
summary: "The vocabulary-conformance fences: the new-code naming fence over the three bare tokens and the retired-noun identifier segment, with a pinned base, tracker-word exemption, a categorised reason-bearing shrink-only baseline and stale-entry failure; the whole-tree head proof and its four allow-list classes; the governed prose scan with its matcher and exclusions, registry allow-list, shrink-only occurrence baseline, `pnpm check` wiring and stale-entry failure; the credential-layer vocabulary by product, productKey and cloneKey with declared product-key enforcement and the additive credential branches bringing the catalog to 169 keys; and the permanent live-name and legacy-alias boundary both fences protect."
links:
  related_changes: ["GH-408", "GH-418", "GH-396"]
  related_decisions: ["ODR-0007", "ODR-0006"]
  contracts:
    - "scripts/checks/new-code-naming.ts"
    - "scripts/checks/new-code-naming.baseline.json"
    - "scripts/checks/vocabulary-prose.ts"
    - "scripts/checks/vocabulary-prose.registry.json"
    - "scripts/checks/vocabulary-prose.baseline.json"
---

# Feature: Vocabulary Conformance

> **Role of this Document:** Source of truth for the vocabulary-conformance feature. States the two mechanical fences, the data they read, the checks they run in `pnpm check`, and the permanent live-name and legacy-alias boundary the fences protect.

## 1. Overview

Vocabulary conformance is the pair of deterministic checks that keep the delivery tool's vocabulary from regressing. One check governs new TypeScript source and refuses the retired identifier vocabulary; the other governs the declared prose surfaces and refuses the retired noun and the phrase that names the tool a product. Both read committed, shrink-only, reason-bearing baselines and both run inside `pnpm check`.

The checks protect a permanent compatibility boundary. The live names are `products`, `clones`, `cloneKey`, and `productKey`; the legacy names — `projects`, `repos`, `--project`, `--flat`, `projects.yaml`, `project-groups.v1`, `projects.v1`, `repos.v1`, and the `projects.*` and `repos.*` error identities — stay as permanent, byte-compatible aliases. The fences do not retire aliases; they keep new code and new prose from inventing more occurrences of the retired vocabulary that the aliases already carry.

## 2. Business Context

### 2.1 Problem Statement

- **Problem:** One word, the retired noun `project`, named a product, a repository, a clone, and the tracker's own resource. The mechanical rename moves the live command families and identifiers to product, repository, clone, and product-key vocabulary while the delivered legacy names stay as permanent aliases. Without a mechanical guard, new source can re-coin the retired identifiers and new governed prose can reintroduce the retired noun, so the language silently drifts back to the pre-decision vocabulary.
- **Affected Users:** Contributors and AI agents who write source and governed prose; operators who learn the vocabulary from help, reference pages, and guides; later lanes that are written against the final names.
- **Business Impact:** The vocabulary contradicts the decided product model, the permanent alias boundary erodes through uncoordinated additions, and later delivery lanes bind to pre-rename identifiers.

### 2.2 Goals & Success Metrics

- **Primary Goal:** Keep the governed surfaces free of unlisted retired-vocabulary occurrences, with mechanical, reviewable, offline checks that fail closed.
- **KPI:** Unlisted bare tokens `projectKey`, `repoKey`, and `groupKey` in new source files under `packages/`, `tests/`, and `scripts/checks/` → 0.
- **KPI:** Unlisted identifiers whose camel, snake, or kebab segment is the retired noun in new source files → 0.
- **KPI:** Unlisted retired-noun and tool-meaning occurrences on the governed prose surfaces → 0.
- **KPI:** Stale baseline entries → 0; every baseline and registry entry carries a non-empty reason.
- **KPI:** Check runtime on the reference host → under 30 seconds per scan, offline, reading only the working tree.

## 3. User Experience & Functionality

### 3.1 Capabilities

- **Capability 1 — New-code naming fence.** `scripts/checks/new-code-naming.ts` governs TypeScript files under `packages/**`, `tests/**`, and `scripts/checks/**` that do not exist at the pinned base. A governed file may not carry the bare tokens `projectKey`, `repoKey`, or `groupKey`, nor any identifier whose camel, snake, or kebab segment is the retired noun, unless a committed baseline entry covers the path.
- **Capability 2 — Whole-tree head proof.** A dedicated suite scans the fence's entire `.ts`/`.tsx` file set at the change head and requires zero occurrences of the three bare tokens outside the exact allow-list. Every allow-list entry is classified into one of four categories and its count is reported as change evidence.
- **Capability 3 — Governed prose scan.** `scripts/checks/vocabulary-prose.ts` scans the owner's declared prose surfaces for the retired noun and for the tool-meaning phrase, subtracts the registry allow-list and the committed occurrence baseline, and fails on an unlisted occurrence or a stale entry.
- **Capability 4 — Permanent vocabulary boundary.** The two fences protect a fixed boundary of live names and permanent legacy aliases; the aliases are documented as aliases and are never retired by these checks.
- **Capability 5 — Credential-layer vocabulary.** New credential-layer identifiers and fields (GH-396) use product, `productKey` and `cloneKey` vocabulary and avoid retired project identifier segments and bare `projectKey`, `repoKey` or `groupKey`. Credential bindings are keyed by a declared product key validated with `DECLARED_PRODUCT_KEY_PATTERN` and `isDeclaredProductKey` (refusing the reserved `unbound` and `projects` segments), duplicate declared product keys are refused naming the key and both products, and the clone identity is never a credential key. The additive `credentials`, `bindings` and `integrations` branches bring the configuration catalog to 169 keys; credential profiles and bindings live only in the host layer `<hostStateRoot>/credentials/config.yaml`.

### 3.2 User Flows

```mermaid
flowchart LR
    A["New source file"] --> B["new-code-naming fence"]
    B -->|"bare token or retired segment, no baseline entry"| C["fail"]
    B -->|"covered by a reason-bearing baseline entry"| D["pass"]
    E["Governed prose file"] --> F["vocabulary-prose scan"]
    F -->|"unlisted retired noun or tool-meaning phrase"| C
    F -->|"registry token or reason-bearing baseline entry"| D
    G["Stale baseline or registry entry"] --> C
    B --> H["pnpm check"]
    F --> H
```

### 3.3 Edge Cases & Error Handling

- **Pre-base exemption.** A source file present at the pinned base is exempt from the post-base fence; the rule is file existence at the pinned base, never a per-file count.
- **Unreachable base.** When the pinned base cannot be resolved, the fence fails closed; the base is re-pointed only deliberately, through review, by changing the baseline's `baseCommit` and the exported constant together.
- **Tracker words.** Identifiers naming the tracker's own word — `jiraProject`, `githubProject`, `jiraProjectKey`, and identifiers whose segments include `jira` or `github` — are exempt from the retired-segment rule.
- **Code versus prose in source.** Comments and string or template literals are masked before the identifier-segment rule, so a delivered alias token in a comment or a payload string is prose, not a code name; bare tokens are read from the raw text because the fence must see the literals it refuses.
- **Stale entries fail.** A baseline entry that names a file off the governed surface, names a missing file, or carries none of the governed tokens fails the check; a prose baseline entry whose text does not match its file fails the check.
- **Prose exclusions.** The prose matcher excludes front matter, fenced code blocks, inline code spans (which may cross a line break), HTML comments, wiki and markdown links, URLs, and path-like tokens; a shell script is read as comment lines and heredoc bodies only, so identifiers and runtime strings never match.
- **Allowed senses.** `Jira project` and `GitHub Project` name the trackers' own resources and are allowed; the registry allow-list holds retained machine tokens such as the distribution-marker value `project-generated`.

## 4. Technical Architecture & Codebase Map

### 4.1 High-Level Design

The feature is two pure detection cores plus two read-only tree-walk entry points. Each core validates its committed baseline or registry first, then classifies the working tree, then reports unlisted occurrences and stale entries. The pinned base is read from git. The checks never write to a tree and never touch the network.

### 4.2 Core Components & Directory Structure

| Path | Component | Responsibility |
|---|---|---|
| `scripts/checks/new-code-naming.ts` | Naming fence | Governs new `.ts`/`.tsx` files for the three bare tokens and the retired-noun segment; validates the baseline; fails closed on an unreachable base; reports stale entries. |
| `scripts/checks/new-code-naming.baseline.json` | Naming baseline | Schema `new-code-naming.baseline.v2`; the pinned `baseCommit`, the governed `tokens`, and the reason-bearing `entries[]` with one category each. |
| `tests/checks/new-code-naming.test.ts` | Fence tests | Mutation-tests the token, segment, tracker-word, baseline, staleness, and pinned-base rules. |
| `tests/checks/new-code-naming-head-scan.test.ts` | Head proof | Scans the fence's whole `.ts`/`.tsx` set at the change head and asserts zero unlisted bare tokens. |
| `scripts/checks/vocabulary-prose.ts` | Prose scan | Governs the declared prose surfaces; applies the matcher and exclusions; subtracts the registry and baseline; reports unlisted occurrences and stale entries. |
| `scripts/checks/vocabulary-prose.registry.json` | Prose registry | Schema `vocabulary-prose.registry.v1`; retained machine tokens and aliases with non-empty reasons. |
| `scripts/checks/vocabulary-prose.baseline.json` | Prose baseline | Schema `vocabulary-prose.baseline.v1`; per-path permitted occurrences with non-empty reasons. |
| `tests/checks/vocabulary-prose.test.ts` | Prose tests | Mutation-tests the matcher, exclusions, registry, baseline, staleness, and tree walk. |
| `tests/structure/vocabulary-conformance.test.ts` | Vocabulary sweep | Applies the narrowed vocabulary conformance rules to help summaries, text headers, the guides, tools, overview, and every milestone command-page tree. |

### 4.3 Key Classes & Functions

- `scanTree` (naming fence) — validates the baseline, resolves the pinned base, enumerates the governed files, and returns failures and violations.
- `scanNaming` — the pure rule over injected base files, baseline, and source files.
- `findBareTokenLines` — reports bare, identifier-delimited occurrences of the three tokens.
- `findRetiredIdentifiers` / `hasRetiredSegment` — report identifiers whose segments include the retired noun, with the tracker-word exemption.
- `findStaleEntries` — reports off-surface, missing, or token-free baseline entries.
- `scanRoot` / `scanProse` (prose scan) — validate the registry and baseline, mask non-prose syntax, subtract allowed forms, and report unlisted occurrences and stale entries.
- `maskMarkdown`, `maskShell`, `maskFrontMatter`, `maskFences`, `maskInlineCode` — the prose exclusions.
- `listGovernedFiles` — enumerates the governed source or prose files, including untracked-but-not-ignored files and excluding `node_modules`, `dist`, and `tmp`.

### 4.4 Data Architecture

- **Naming baseline (`new-code-naming.baseline.v2`):** `schemaVersion`, a full-SHA `baseCommit`, `tokens` (exactly `projectKey`, `repoKey`, `groupKey`), and `entries[]` where each entry is `{ path, category, reason }`. `category` is exactly one of `fence-self`, `alias-renderer`, `persistence-boundary`, or `persisted-name-pin`. Entries are unique by path and apply only to files on the governed source surface.
- **Prose registry (`vocabulary-prose.registry.v1`):** `schemaVersion` and `tokens[]` where each token is `{ kind, text, reason }`; `kind` is `machine-token` or `retained-alias`. A token is subtracted from the masked prose before matching.
- **Prose baseline (`vocabulary-prose.baseline.v1`):** `schemaVersion` and `entries[]` where each entry is `{ path, text, reason }`. An entry is subtracted once from its file; the first unmatched entry is stale and fails.

### 4.5 API & Interface Contracts

- `bun run scripts/checks/new-code-naming.ts` exits non-zero on any failure or violation and prints the scanned file count, the violation count, and the baseline-entry count on success.
- `bun run scripts/checks/vocabulary-prose.ts` exits non-zero on any failure or occurrence and prints the governed-file count and the unlisted-occurrence count on success.
- `pnpm check` runs the forbidden-literal scan, then the naming fence, then `pnpm check:vocabulary-prose` (`bun run scripts/checks/vocabulary-prose.ts`), then the namespace-tree invariant.
- Each check reads only the working tree and local git history; neither accepts network input.

## 5. Non-Functional Requirements

### 5.1 Security & Privacy

Both checks are read-only over repository content and local git history. They never write to a tree, never touch the network, and never read a secret or a personal datum. The allow-list and baseline hold vocabulary tokens and reasons, not credentials.

### 5.2 Performance & Scalability

Each scan completes in well under 30 seconds on the reference host, has no new runtime dependency, and reads only the working tree. Repeated runs on one host are deterministic and produce identical output.

### 5.3 Localization & Accessibility

Not applicable: the checks produce machine output and gate CI; they expose no user interface.

## 6. Quality Assurance Strategy

### 6.1 Testing Approach

| Level | Location | Scope/Goal |
|---|---|---|
| Unit | `tests/checks/new-code-naming.test.ts` | Token, segment, tracker-word, baseline-shape, staleness, and pinned-base rules; synthetic inputs only. |
| Head proof | `tests/checks/new-code-naming-head-scan.test.ts` | The whole-tree `.ts`/`.tsx` scan at the change head with the exact allow-list. |
| Unit | `tests/checks/vocabulary-prose.test.ts` | Matcher, exclusions, registry, baseline, staleness, and tree-walk rules; synthetic inputs only. |
| Structure | `tests/structure/vocabulary-conformance.test.ts` | The narrowed vocabulary rules over the live help summaries, text headers, guides, tools, overview, and milestone command pages. |
| Gate | `pnpm check` | Both scans plus the forbidden-literal and namespace-tree invariants in the aggregate chain. |

### 6.2 Test Data & Scenarios

- A planted bare token in a synthetic new file fails and names the file, line, and token.
- A planted retired-noun segment fails; the tracker words do not.
- A baseline entry off the surface, missing at the tree, or carrying no governed token fails as stale.
- A prose occurrence that crosses a markdown line wrap is still found; a retained alias, a machine token, `Jira project`, `GitHub Project`, and a quoted historical title do not match.
- A stale prose baseline entry fails by name.
- The committed tree passes both scans; no negative proof writes into the committed tree.

## 7. Operational & Support

### 7.1 Configuration

Each fence is configured by its committed baseline and, for the prose scan, its registry. Removing a baseline entry is allowed; adding one requires review and a non-empty reason. The prose registry is the allow-list of retained machine tokens and aliases; the prose baseline is the shrink-only set of permitted residual occurrences. The pinned base lives in the naming baseline and the exported constant and moves together only through review.

### 7.2 Observability

The checks are deterministic gate output, not telemetry. A failure prints the failing path and line, the token or phrase, and the governing baseline path; a stale entry prints its path and text. A success prints the scanned-file count.

### 7.3 Cost & Infrastructure

No infrastructure and no external service. The checks run inside the existing `pnpm check` job on the developer host and in CI, consume no tokens, and add no dependency.

## 8. Dependencies & Risks

- **Depends on:** git for the pinned base and the tracked-plus-untracked file listing; ODR-0007 for the live names and the permanent aliases; ODR-0006 for the vocabulary the aliases abbreviate.
- **Risk — baseline widening:** a baseline or registry entry added without review would hide a regression. Mitigation: every entry carries a non-empty reason, the ledger is review-visible, and the prose baseline is shrink-only.
- **Risk — silent stale entries:** a resolved occurrence left in the ledger would allow a future regression. Mitigation: a stale entry fails the check.
- **Risk — over- or under-matching:** a matcher that is too broad or too narrow misclassifies prose. Mitigation: the exclusions are explicit, the allowed senses are enumerated, and mutation tests drive both directions.
- **Risk — unreachable base:** a shallow clone or a re-pointed base could weaken the fence. Mitigation: an unreachable base fails closed and the base moves only with review.

## 9. Glossary & References

| Term | Definition |
|---|---|
| Live name | A name an operator or new code learns: `products`, `clones`, `cloneKey`, `productKey`, `--product`, `--clone`, `products.local.yaml`, `repository-committed`, `repository-local`. |
| Legacy alias | A declared, permanent, byte-compatible old name: `projects`, `repos`, `--project`, `--project-root`, `--flat` (only on `projects`), `projects.yaml`, `project-groups.v1`, `projects.v1`, `repos.v1`, the `projects.*` and `repos.*` error identities, `--enable-project-local-config`. |
| Retired noun | The word `project` as the model's own word; allowed only inside `Jira project`, `GitHub Project`, a declared alias, or a machine token. |
| Governed surface | The declared prose set the prose scan reads: `.opencode/agents/**`, `.opencode/commands/**`, `.ai/rules/**`, `doc/guides/**`, the root `AGENTS.md` and its `CLAUDE.md` symlink, and `scripts/install.sh`. |
| Pinned base | The full-SHA commit at which a source file is exempt from the post-base fence; the baseline and the exported constant hold it in lockstep. |
| Allow-list | The exact, path-enumerated set of baseline entries that the whole-tree head proof accepts, each classified into one of the four categories. |
| Shrink-only | A baseline that may lose entries but gains one only through review with a reason. |
| Head proof | The change-time whole-tree scan that proves zero unlisted bare tokens at the change head; the post-base fence is the permanent invariant. |

**References:**

- [ODR-0007 — Mechanical rename to the product vocabulary](../../decisions/ODR-0007-mechanical-rename-product-vocabulary.md)
- [ODR-0006 — Delivery vocabulary](../../decisions/ODR-0006-delivery-vocabulary.md)
- GH-408 change specification: [chg-GH-408-spec.md](../../changes/2026-11/2026-11-30--GH-408--mechanical-rename-product-vocabulary/chg-GH-408-spec.md)
- GH-408 delivery plan: [chg-GH-408-plan.yaml](../../changes/2026-11/2026-11-30--GH-408--mechanical-rename-product-vocabulary/chg-GH-408-plan.yaml)
- GH-408 test plan: [chg-GH-408-test-plan.md](../../changes/2026-11/2026-11-30--GH-408--mechanical-rename-product-vocabulary/chg-GH-408-test-plan.md)
- Related feature pages: [Repositories and the host overview](feature-projects.md), [Products and product groups](feature-project-groups.md), [Result contract](feature-result-contract.md), [Configuration layer](feature-config-layer.md), [State layer](feature-state-layer.md), [Branding seam](feature-branding-seam.md), [Agents and commands](feature-agents-and-commands.md).
- [Ubiquitous language](../../overview/ubiquitous-language.md) and [glossary](../../overview/glossary.md).

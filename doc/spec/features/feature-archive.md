---
ados_distribution: internal
id: SPEC-ARCHIVE
status: Current
created: 2026-12-21
last_updated: 2026-12-24
owners: ["engineering"]
service: delivery-os
summary: "The landed-change archive tag: archive/<YYYY-MM-DD>/<ref> naming from the UTC landing date with -2/-3 suffixes only on an exact existing tag name, the archive.tag.v1 tag-channel template and tagSubjectMax/tagLineMax 120 caps, the archive.enabled and archive.sign configuration keys, the archive-tag adapter operation with read-back verification, the post-landing archive-tag step before branch deletion with branch-commit secret scanning and owner blockers, the delivery.capsule.event.v5 archive.created event, the archive retry and backfill CLI family, the bounded 25-requests-per-page, at-most-40-page (1000-item) backfill discovery shape with a truncation flag fitting the GitHub CLI 1 MiB response cap, precise provider.payload.invalid classification, and the archive/** consumer exclusion."
links:
  related_changes: ["GH-546", "GH-672", "GH-677"]
  related_decisions: ["DEC-01", "DEC-03", "DEC-05", "DEC-07", "DEC-08", "DEC-09"]
  contracts:
    - "packages/core/src/contracts/message.ts"
    - "packages/core/src/contracts/merge.ts"
    - "packages/core/src/contracts/ports.ts"
    - "packages/core/src/contracts/adapter-capabilities.ts"
    - "packages/core/src/contracts/capsule.ts"
    - "packages/core/src/domain/archive.ts"
    - "packages/core/src/domain/merge-transaction.ts"
---

# Feature: Archive Landed Changes as Annotated Tags

## Overview

Every landed change can be archived as one annotated git tag under the
`archive/` namespace. The tag captures the change reference, the landing
metadata, the ordered step commits and the squash commit, so the history of a
delivered change remains addressable after its branch is deleted. The archive
surface is provider-side: the `archive-tag` adapter operation creates and
reads back the annotated tag through the provider API, while the landing
transaction coordinates naming, message rendering, secret scanning, branch
deletion and the `archive.created` capsule event.

The archive namespace is `archive/`; the exported exclusion glob is
`archive/**`, and every consumer that reacts to tags — tag-triggered
workflows, changelog tooling and version tooling — excludes `archive/**`.
`isArchiveTag` recognizes `archive/<YYYY-MM-DD>/<ref>` and its `-2`/`-3`
suffix form.

## Tag naming

The tag name is `archive/<YYYY-MM-DD>/<changeRef>`, where the date is the UTC
calendar date of the provider-asserted landing instant. A suffix is applied
only when that exact tag name already exists: a second same-day landing of the
same change takes `archive/<YYYY-MM-DD>/<changeRef>-2`, a third takes `-3`,
and so on. Distinct change refs landing on the same UTC date never collide and
stay unsuffixed: the tag name is keyed by the change ref, not by a global
sequence. An existing tag is never deleted, retagged or force-updated, and the
suffix is never applied to a tag whose target differs from the landing target.

The tag target is the merged pull-request head SHA, not the squash commit. The
squash merge commit SHA, when the provider supplies it, is recorded in the
`Squash` trailer. The tagger is the landing actor's git identity (`user.name`
and `user.email` from the repository configuration) at the landing instant
date. Annotated tags are unsigned by default; `archive.sign` requests a signed
tag and an absent signer fails closed without creating a tag.

## Message template and tag channel

The tag message is rendered through the shipped `archive.tag.v1` template on
the `tag` channel. The tag channel declares two limits: `tagSubjectMax` 120 and
`tagLineMax` 120, while the `commit`, `pr` and `squash` channels keep the
72-character subject and line caps. The subject is the raw archive tag ref name
alone (`archive/<YYYY-MM-DD>/<ref>` with an optional `-2`/`-3` suffix), never a
conventional-commit header.

The body opens with `Archive of <changeRef>` followed by a blank line and the
eleven ordered trailers:

- `Change-Ref`, `Title`, `Branch`, `Branch-Head`, `Base`, `Squash`, `Request`,
  `Merged-At`, `Change-Folder`, `Steps` and `Commits`.

`Steps` is repeatable: one `Steps: <stepId> <sha>` line is rendered per step,
never concatenated. Long values wrap onto two-space-indented continuation lines
within the 120-character tag line cap. The typed landing facts are carried by
the `landing.*` paths (`landing.tagName`, `landing.squashSha`,
`landing.baseSha`, `landing.mergedHeadSha`, `landing.mergedAt`,
`landing.branch`, `landing.changeFolder`, `landing.steps` and
`landing.commitCount`). The template resolves over the same five layers as the
other message templates, and `message show archive.tag --effective --layers`
and `message render archive.tag --channel tag` expose it.

## Configuration

The typed `archive` configuration branch declares exactly two keys:

| Key | Shape | Default | Semantics |
|---|---|---|---|
| `archive.enabled` | boolean | `true` | Gates the post-landing archive tag; a resolved `false` suppresses the tag. |
| `archive.sign` | boolean | `false` | Requests a signed annotated tag; an absent signer fails closed. |

Both keys resolve across the seven configuration layers with `ConfigNodeOrigins`
naming the winning layer. When archiving is disabled the merge report names the
config layer that disabled it.

## Landing transaction and branch safety

Archiving runs after the landing is verified and before the branch is deleted.
The three-step post-landing order is `archive-tag`, `branch-deletion`,
`closeout-ready`; branch deletion is `ok` only after `archive-tag` succeeded
or was skipped-disabled. When `archive.enabled` is false the archive step is
skipped, branch deletion proceeds as today, and the report carries the
disabling layer.

Before a tag is created, every branch commit is scanned with the delivered
secret scanner using `SECRET_CONTENT_PATTERNS` and
`SECRET_FILENAME_PATTERNS`, including committed paths that are not reachable
from the default branch. A credential finding in any branch commit stops
archival: no tag is created, branch deletion is not called, the branch remains,
the archive outcome is the typed refused outcome carrying the finding class and
path, and one owner blocker is published.

A provider tag failure or failed read-back also leaves the branch in place and
reports the typed refused outcome. A rerun at the same target is idempotent:
an existing tag at the same target returns `already-present` with no provider
write. An existing tag at a different target refuses without moving it. Missing
archive ports fail closed before any tag or branch deletion. The merged report
and the persisted `merge.transaction` record carry the optional `archive`
outcome (and the merge transaction record remains readable under the state
store's `TRANSACTION_KEYS` validation).

## Adapter operation and discovery

`archive-tag` is the eleventh closed adapter operation, appended after
`close-milestone` without reordering the first ten. GitHub and GitLab support
`archive-tag` through their `archiveTag` client method, which creates the
annotated tag with the rendered message and verifies it by reading the tag back
through the provider API. GitHub posts the flat GitHub REST tag-create body to
`POST /repos/{owner}/{name}/git/tags`: `object` is the target commit SHA string
and a top-level `type` of `"commit"` sits beside `tag`, `message` and `tagger`,
with the tag attached through ref creation. The read-back tag object response
keeps the nested `object: { sha, type }` shape, and GitHub verifies the
read-back target SHA and requires the create-path read-back message to equal
the requested message before reporting `created`. A non-2xx response such as
HTTP 422 stays `provider.payload.invalid` with its `httpStatus` and no false
success, a same-target existing tag stays `already-present` with no provider
write, and a different target refuses as a conflict without moving the tag.
GitLab creates the annotated tag through the repository tags API. Jira declares
its seventh gap for `archive-tag` with reason `provider-unsupported`.

Backfill discovery uses the non-closed `LandedRequestDiscoveryPort` (the
GitHub and GitLab `listLandedRequestsSince` reads), bounded to 25 requests per
page and at most 40 pages (1000 items) with a truncation flag. The bound fits
the GitHub CLI transport response cap `GITHUB_CLI_MAX_OUTPUT_BYTES` = 1,048,576
(1 MiB): the measured closed-pull page sizes at 100 items per page
(2,331,069 bytes on page 1, 2,688,964 bytes on page 2 and 1,691,282 bytes on
page 3, about 1.7-2.7 MB) exceed the cap, while the worst measured page scales
to about 672,241 bytes at 25 per page. GitHub discovery requests
`GET /repos/{owner}/{name}/pulls?state=closed&sort=updated&direction=desc&per_page=25&page=<n>`,
clamps any requested page size to 25, filters `merged_at >= since`, returns
`nextPage` while a full page is below page 40, and reports `truncated=true`
with no `nextPage` on a full 40th page. The port adds no closed adapter
operation and never writes.

## Capsule event

Capsule schema advances to `delivery.capsule.event.v5`; the reader accepts
v1 through v5 and never rewrites prior envelopes. `archive.created` is the
seventeenth event kind, appended after `gate.run`, and `archive` is the eighth
writer. Its payload records the outcome (`created`, `already-present`,
`skipped-disabled` or `refused`) and optional `tagName`, `targetSha`, `layer`,
`findingClass`, `path`, `reason` and `commitCount`; the key set is closed and
unknown keys are refused on append.

## CLI family

`archive` is the forty-fourth prompt-required command family, appended after
`doctor` (which is the forty-third). It exposes two verbs:

- `archive retry <ref>` finds the landed request for the ref, resolves its
  merged head and branch commits locally, and completes a failed tag create or
  read-back without moving an existing tag.
- `archive backfill --since <date or ref> [--apply]` defaults to a dry-run that
  reports `planned` and `skipped` entries without creating tags; `--apply`
  creates only resolved, parseable, in-range tags, reports an existing
  same-target tag as `already-present` without writing, and skips unresolved
  heads, unparseable refs and entries before the bound. A conflicting target
  refuses without moving tags. Discovery failure fails closed with no tag
  writes.

Archive retry and backfill classify provider discovery and archive-tag faults
precisely: over-cap transport output or a malformed provider payload is
`provider.payload.invalid` rather than generic `provider.outage` and writes no
tag, an HTTP 401/403 stays `provider.auth.rejected`, a missing credential
stays `config.credential.missing`, an explicit declared outage stays
`provider.outage`, and no error-table row is added.

## Consumer exclusion and workflow guard

Tag-triggered workflows, changelog tooling and version tooling exclude the
archive namespace: every workflow that declares a `push.tags` trigger must
exclude `archive/**` (or declare no tag trigger at all), and the archive helper
recognizes archive tags. No CI trigger or workflow is changed to match archive
tags; the guard proves the exclusion is present wherever a tag trigger is
declared.

## Quality Assurance Strategy

| Level | Location | Scope |
|---|---|---|
| Template and config | `tests/behaviour/message-*.test.ts`, `tests/behaviour/config-*.test.ts` | `archive.tag` operation kind, `archive.tag.v1` rendering, tag caps 120, layered overrides, `archive.enabled` and `archive.sign` origins. |
| Adapter | `tests/behaviour/providers/*-landing.test.ts`, `tests/behaviour/providers/provider-capabilities.test.ts`, `tests/structure/conformance-coverage.test.ts` | Eleventh operation, create/read-back, conflicts, discovery bounds, sixteen conformance steps and thirty-three parity cells. |
| Landing | `tests/behaviour/merge-landing.test.ts`, `tests/behaviour/merge-production-composition.test.ts`, `tests/behaviour/commit-safety.test.ts` | Naming and suffixes, secret refusal, owner blocker, signing fail-closed, idempotent rerun, conflict refusal, post-landing order, record persistence and `archive.created`. |
| CLI | `tests/behaviour/entrypoint-help-coverage.test.ts`, `tests/checks/contract-prompt-inventory.test.ts`, `tests/checks/help-guide-coverage.test.ts` | Forty-fourth family after `doctor`, retry/backfill grammar, dry-run default, bounded discovery. |
| Docs | `tests/checks/doc-conformance.test.ts`, `tests/checks/operation-count-pages.test.ts`, `tests/checks/t5-current-truth.test.ts`, `tests/checks/t4-current-truth.test.ts` | Reconciled specs, guides, glossary, index, registry, eleven operations, nineteen message operation kinds, 32 trailer keys, capsule v5 and workflow guard. |
| Acceptance | `tests/acceptance/gh-546-archive-landed-change-tag.acceptance.test.ts` | Command-level acceptance over fixture repositories and injected provider seams. |

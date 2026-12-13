---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Admit a newer harness minor through the optional typed `harness.versionWindow`
key. The key declares an explicit list of minor lines and is validated
non-empty, at most 16 entries, each matching `^[0-9]{1,3}\.[0-9]{1,3}$`, with no
duplicates; any violation refuses `config.value.invalid` naming the key. Absent,
the effective window is the shipped `2.3` and `2.2` with origin `shipped`;
present, the declared list replaces it with origin `configured`. The key is an
ordinary typed key available in every layer, and the documented operator path is
the git-ignored repository-local overlay `<repo>/.jaiship/config.local.yaml`,
where a nested `harness:` block with `versionWindow: ["2.5", "2.4", "2.3", "2.2"]` admits the incident
2.5.1 line with no rebuild and no downgrade; `CI=true` skips that layer, so the
shipped default applies there unless a read layer declares the key. The
`harness.version.unsupported` refusal stays pre-session and one bounded single
line, now naming the observed version, the effective supported minors, the key,
and an exact edit example, and the error-table row's remediation hint states the
admission path; an indeterminate version stays `harness.version.unknown` and a
version below the effective minimum refuses. The probe is unchanged: one bounded,
shell-free `--version` invocation with no retry and no second child process. The
effective window and its origin become evidence: the production harness facts
carry them, the dispatch attempt record and the durable lane record carry the
additive optional `versionWindow` and `versionWindowOrigin` members validated
when present, and `dispatch status` reports them, while `detail.harness` stays
exactly four members. Every configuration and record member is additive and
optional, so a plain revert rolls the change back with no state migration.

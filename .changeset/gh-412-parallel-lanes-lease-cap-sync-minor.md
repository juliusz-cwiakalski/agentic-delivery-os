---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Deliver parallel lanes: the dispatch family claims a `worktree`-scope lease per
lane keyed by repository and work item, with the ledger folded per lane and a
per-repository cap (`lane.max-concurrent-lanes`, shipped default 1) decided
inside the atomic claim together with the declared budget
(`lane.min-paid-balance-per-lane` and `lane.paid-balance`) and the durable
`dispatch.lane-sync` sync-iteration fact. The `pr_creation` tail gains one
bounded base fetch through a new adapter fetch seam and one append-only sync
merge (never a rebase), records `dispatch.lane-sync`, re-runs the commit-range
gate over the current range, pushes the synced head, reads CI on it through the
new CI-only `verify gates <ref> --head <sha>` mode within `lane.ci-wait`, and
creates the pull request only on that head; `sync` is the thirtieth
prompt-required command and its answer carries the `behind` and `consumed`
booleans. Closeout becomes explicitly per lane (own merge, own sweep, own
worktree, own queue entry), the three lane surfaces answer `behind`, and a
multi-repository work item is refused by name with
`dispatch.multi-repository-unsupported` after one bounded plan read. The
change amends TDR-0050 and TDR-0078.

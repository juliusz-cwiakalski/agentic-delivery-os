---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Move the committed `delivery` profile's `pm` and `editor` seats in
`.jaiship/config.yaml` from `zai-coding-plan/glm-5.3-flash` to
`deepseek/deepseek-flash`, keeping their pacingClass and capability unchanged
and leaving the other 22 delivery seats, the paid profile, providers, chains,
watch, commandPolicy, compaction and surfaceMap unchanged. Recompute and
reconcile every test, fixture, golden and inventory pin without loosening:
delivery resolves 10 `zai-coding-plan/glm-5.4` and 14 `deepseek/deepseek-flash`
seats (13 judgment, 11 execution, two distinct models), paid resolves 24
`deepseek/deepseek-flash` seats, and `provider profile resolve --agent pm` and
`--agent editor` name `deepseek/deepseek-flash` from committed policy alone.

Consequences: both `pm` and `editor` now depend on the paid `deepseek` provider,
so a lane cannot run its planning phases when that provider is parked,
exhausted, or inside its peak window, exactly as its coding seats already
cannot. The operator-local override repeats the whole seat table, because under
a replacing merge a partial override would drop seats; after merge the
owner/operator removes the reference worker's override and reads
`provider profile resolve --agent pm` and `--agent editor` live from committed
policy alone, recorded as owner evidence on ticket GH-414 and pm-notes outside
the repo diff.

Rollback: revert the seat-table config change and the pinned test, fixture,
golden and inventory edits and remove this changeset; there is no schema,
state, migration, data or runtime effect, and the owner separately restores or
removes any operator-local override.

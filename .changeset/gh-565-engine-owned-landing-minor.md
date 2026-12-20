---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Add engine-owned landing under the typed `landing.engine-owned` policy flag default false: a pure landing-class evaluator classifying a change at `pr` as `ready`, `gate` or `held` with a closed reason, the additive change-shard `merge.landing-decision` record (`delivery.merge.landing-decision.v1`) carrying the relied-on verdict, ready landing through the delivered merge transaction and an injected resident-daemon landing duty on `daemon.heartbeat-cycle` with `mergeCodePath` present, the one deterministic owner-audience `q-landing-<changeRef>-<headSha12>` decision-needed wake question with its bounded brief and verification output, the held handoff to the GH-568 held-landing evaluator, the `retro report --level window` `landingShadow` comparison listing with the closed `ceoDecision` mapping and agreement table, and the CEO gate-wake rule in `.opencode/agents/ceo.md` with the regenerated `.ados-claude/agents/ceo.md` plugin.

Rollback plan (DEC-07): the immediate lever is `landing.engine-owned` false (the default), which records shadow decisions only and performs no landing or wake. Full rollback reverts the change commits and this minor changeset, leaving the additive `merge.landing-decision` record kind and `landing.engine-owned` key unused: because the key defaults false and every record, document and export is additive, older readers ignore prior `merge.landing-decision` records and the delivered `merge.transaction`, `merge.waiver`, `merge.gate-verification` and `merge.held-landing` records stay byte-compatible with no migration, and reverting restores the tool-authored CEO rule and generated plugin from source.

---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Reuse a green full-tier gate outcome for an unchanged product tree, tier the
gates fast versus full, and deduplicate CI runs for one branch. The capsule
`gate.outcome` payload keeps its required keys and gains the optional provenance
keys `tier`, `productTreeHash`, `baseTreeHash`, `toolchainHash` and
`reusedFromSha`, and stays closed. One pure product tree identity over the
committed tree excludes `.changeset/` and the change's evidence artifacts while
keeping its contract, and is paired with the merge-base and toolchain
identities. A reuse is accepted only for a green full-tier outcome whose three
identities equal the current ones with a clean working tree, and is appended at
the current head under an event key derived from the gate set, the head and the
three hashes. `verify gate-run <ref> [--tier fast|full] [--head <sha>]`
evaluates, reuses or runs the declared tier and records one outcome under its
gate set. One tier declaration in `.jaiship/config.yaml`, projected by one
closed step table, feeds both `pnpm check:fast` and the CLI: the full tier is the
unchanged twenty-one-step `pnpm check` chain under `delivery.merge.gates.v1`,
and the fast tier is ten declared steps under `delivery.gate.fast.v1`, so a fast
green is never merge evidence. CI gains one head-keyed concurrency group that
cancels a superseded run and never cancels `refs/heads/main` or
`refs/heads/main-tools`, pinned by the revised `ci-topology` guard.

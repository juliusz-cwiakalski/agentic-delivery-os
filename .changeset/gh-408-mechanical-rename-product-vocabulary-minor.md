---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Rename the delivery surface to the product vocabulary: `products` and `clones`
are the live command families, `cloneKey` and `productKey` are the code names
for the clone identity and the product key, and `projects`, `repos`,
`--project`, `--flat`, `projects.yaml` and the `projects.*`/`repos.*` error
payloads stay as permanent byte-compatible aliases. Every persisted field, file
and array name is unchanged; a newly minted identity marker and a re-derived
host index carry the `delivery.products.*` schema ids while older documents and
an existing create-once marker keep loading under `delivery.projects.*`, with no
data migration. A new-code naming fence and a prose vocabulary scan keep the
retired nouns from returning.

---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Add the contract write-time impact scan and typed impact answers:

- Add the pure reverse index `sourceIdentifiersOf` and `evaluateImpactPins`, and the optional closed `work.impactAnswers` `{ path, reason }` answers, parsed, canonically emitted and rendered by `contract show`.
- Refuse `contract set` and `contract revise` with `change.impact.undeclared` over the bounded offline reverse index when a declared source path's identifier is referenced by an undeclared test or document, with zero bytes, no event and no commit; declaring the pinning path in work paths, `proofs.tests` or `goal.docs`, or answering it in `work.impactAnswers`, lets the write land.
- Report the same undeclared pins on `lint change` step 4 and the eighth preflight `impact` check, move the error table to 230 identities / 27 change rows / 229 delivered rows, and reconcile the current-truth docs and count pins.

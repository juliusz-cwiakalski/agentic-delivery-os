---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Tune delivery agent and command prompts for lower turn overhead and clearer contract, execution, and review discipline:

- Add turn-discipline rules for `@pm` and `@coder` (batched reads, projection-first state checks, non-polling waits, write-once receipts, and scanner-readable shell).
- Cap `@runner` and `/check` reports at 1,500 characters with artifact pointers and failure-only excerpts.
- Add first-round-ready verification checks and grammar-reading rules to `@contract-author` and `/write-contract`.
- Add a materiality bar and out-of-scope defect handling to `@readiness-reviewer`, `/check-readiness`, `@reviewer`, `/review`, and `doc/guides/definition-of-ready.md`.
- Allow read-only git inspection (`git log*`, `git diff*`, `git show*`, `git rev-parse*`, `git rev-list*`, `git ls-files*`, `git worktree list*`, `git branch` listing forms, and `git merge-base*` after `git merge*` deny) and deny `sleep*` on the PM seat.

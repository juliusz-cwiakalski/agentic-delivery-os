---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Report additive per-check and per-command `durationMs` in preflight and its bounded human report, reuse unchanged passing non-tracker checks from a bounded disposable git-ignored `.local/preflight-check-cache.json` cache with `disposition`, and run cited commands concurrently under the new `verify.preflight-max-concurrent-commands` cap (default 2) while keeping citation order, verdicts, `RFIND-` and the `gate.outcome` payload unchanged.

- Add `durationMs` and `disposition` to `PreflightCheckReport` and additive `durationMs` to `CommandReviewerRecord`.
- Add bounded per-check reuse keyed by check inputs and the production fingerprint, with lifecycle carve-out and never-reuse rules for tracker, non-pass and change-folder command vectors.
- Reconcile the preflight spec, the M6 preflight command reference, the command-policy spec and the config-layer spec.

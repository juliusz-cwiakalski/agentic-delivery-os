# GH-664 paired cold/warm build measurement

## Decision

Outcome: **keep** (per DEC-06 and OQ-01). The paired runs show a lower warm-hook wall time for the validated invocation helper on both entry points, with validation cost included in the warm-hook wall time, and no cold-run end-to-end regression against the diff-pinned direct-build candidate.

- `pnpm-check-pre-hooks`: warm hook 483 ms keep vs 4591 ms direct (net 4108 ms; validation cost 189 ms keep vs 0 ms direct); cold hook 4428 ms keep vs 5066 ms direct; end-to-end 1160853 ms keep vs 1637781 ms direct.
- `recorder-split-steps`: warm hook 508 ms keep vs 4627 ms direct (net 4119 ms; validation cost 196 ms keep vs 0 ms direct); cold hook 5583 ms keep vs 6575 ms direct; end-to-end 1490904 ms keep vs 1496155 ms direct.

Per-package build counts are recorded in the structured block: cold hooks count one build per package; the keep candidate warm hooks count zero builds per package while the direct-build candidate warm hooks count one per package.

## Candidate and method

- Fixed candidate head: `3e9f95cedeab747f8903e1b873e2a47a84b33b11`.
- Diff-pinned direct-build candidate: base `9b61e47a75c95264684c5da48486c4ade65761f6` plus the disclosed revert-state file set (root `package.json`, the six package manifests and `packages/cli/src/production.ts` restored to base, `scripts/gate/build-once.ts` absent, frozen outcome constant and temp spec/changeset revert wording matching the disclosure).
- Direct-build candidate state was committed on the disposable measurement worktree branch as `a1a0252c749354cf619d0c0d72d1323df12886eb` (fixture paths regenerated for that diff) so the real check and recorder runs execute on a clean tree and index.
- Root entry point: the real committed non-stubbed 21-step `pnpm check` invoked from the checkout root with lazy root marker open from the first package build hook under the nearest ancestor pnpm `check` process and postcheck close; no script bodies were stubbed.
- Recorder entry point: the production `verify gates --quality-gates` handler through the production `runAggregate` split-step composition with production-minted marker and token and the real host spawn runner.
- Driver: local paired wrapper instrumentation on `PATH` logging `pnpm`, `bun` and `node` start/end timestamps, cwd and argv; per-package builds counted from actual `tsc -p tsconfig.json` executions per package cwd per hook window; validation cost is the union of helper `run` intervals inside the warm hook; cold is the first root build hook, warm the second; end-to-end is the outer invocation wall time; a harness-only commit on the measurement worktree supplied an obsolete-month fixture change folder (GH-999) declaring the candidate committed diff paths so quality-gates admission could run without changing the measured code head; runs were paired back-to-back on one checkout; no absolute host path recorded.
- Host: shared Linux x86_64 host under concurrent unrelated load; measurements were sequential on the same host and checkout; raw logs are repository-local scratch and not committed.

## Structured record

```gh-664-measurement
{
  "schema": "gh-664-measurement.v1",
  "candidateHead": "3e9f95cedeab747f8903e1b873e2a47a84b33b11",
  "directCandidate": {
    "pin": "9b61e47a75c95264684c5da48486c4ade65761f6",
    "description": "same candidate head with root package.json, the six package manifests and packages/cli/src/production.ts restored to the base commit, scripts/gate/build-once.ts removed, the frozen outcome constant set to revert and the four spec pages and changeset carrying their revert-state phrases so the identical committed 21-step check and production recorder entry run green (measurement fixture disclosed in the driver description)"
  },
  "driver": {
    "description": "local paired measurement driver on the same cloned checkout of the fixed candidate head: wrapper scripts on PATH log start/end timestamps, cwd and argv for pnpm, bun and node wrapper processes; tsc invocations counted per package and hook, helper run intervals unioned for validation cost; a harness-only commit on the measurement worktree adds one obsolete-month fixture change folder (GH-999) declaring the candidate committed diff paths so production verify-gates quality-gates admission can run without changing the measured code head; keep and direct states were swapped in the same checkout between paired runs, with the direct run using the disclosed revert-state files; no absolute host path recorded",
    "rootEntry": "real committed non-stubbed 21-step pnpm check run from the candidate checkout root with lazy root marker open and postcheck close",
    "recorderEntry": "production verify-gates --quality-gates handler driving the production runAggregate split-step composition with production-minted marker and token"
  },
  "packages": [
    "adapters",
    "cli",
    "core",
    "mcp",
    "opencode",
    "testkit"
  ],
  "entryPoints": [
    {
      "id": "pnpm-check-pre-hooks",
      "label": "real committed non-stubbed 21-step pnpm check entry point",
      "keep": {
        "cold": {
          "perPackageBuilds": {
            "adapters": 1,
            "cli": 1,
            "core": 1,
            "mcp": 1,
            "opencode": 1,
            "testkit": 1
          },
          "wallMs": 4428
        },
        "warm": {
          "perPackageBuilds": {
            "adapters": 0,
            "cli": 0,
            "core": 0,
            "mcp": 0,
            "opencode": 0,
            "testkit": 0
          },
          "wallMs": 483
        },
        "endToEndWallMs": 1160853,
        "validationCostMs": 189
      },
      "direct": {
        "cold": {
          "perPackageBuilds": {
            "adapters": 1,
            "cli": 1,
            "core": 1,
            "mcp": 1,
            "opencode": 1,
            "testkit": 1
          },
          "wallMs": 5066
        },
        "warm": {
          "perPackageBuilds": {
            "adapters": 1,
            "cli": 1,
            "core": 1,
            "mcp": 1,
            "opencode": 1,
            "testkit": 1
          },
          "wallMs": 4591
        },
        "endToEndWallMs": 1637781,
        "validationCostMs": 0
      }
    },
    {
      "id": "recorder-split-steps",
      "label": "production runAggregate split-step composition entry point",
      "keep": {
        "cold": {
          "perPackageBuilds": {
            "adapters": 1,
            "cli": 1,
            "core": 1,
            "mcp": 1,
            "opencode": 1,
            "testkit": 1
          },
          "wallMs": 5583
        },
        "warm": {
          "perPackageBuilds": {
            "adapters": 0,
            "cli": 0,
            "core": 0,
            "mcp": 0,
            "opencode": 0,
            "testkit": 0
          },
          "wallMs": 508
        },
        "endToEndWallMs": 1490904,
        "validationCostMs": 196
      },
      "direct": {
        "cold": {
          "perPackageBuilds": {
            "adapters": 1,
            "cli": 1,
            "core": 1,
            "mcp": 1,
            "opencode": 1,
            "testkit": 1
          },
          "wallMs": 6575
        },
        "warm": {
          "perPackageBuilds": {
            "adapters": 1,
            "cli": 1,
            "core": 1,
            "mcp": 1,
            "opencode": 1,
            "testkit": 1
          },
          "wallMs": 4627
        },
        "endToEndWallMs": 1496155,
        "validationCostMs": 0
      }
    }
  ],
  "outcome": "keep"
}
```

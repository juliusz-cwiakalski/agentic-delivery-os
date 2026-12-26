# GH-664 paired cold/warm build measurement

## Decision

Outcome: **keep** (per DEC-06 and OQ-01).

The paired runs on the repository show a lower warm-hook wall time for the
validated invocation helper on both entry points, with the recorded validation
cost already included in the warm-hook wall time, and no cold-run wall-time
regression against the diff-pinned direct-build candidate:

- `pnpm-check-pre-hooks`: warm hook 947 ms vs 5806 ms direct (net 4859 ms
  lower after validation cost; validation cost 330 ms); cold hook 6277 ms vs
  8282 ms direct; end-to-end 7442 ms vs 14288 ms direct.
- `recorder-split-steps`: warm hook 886 ms vs 5613 ms direct (net 4727 ms
  lower after validation cost; validation cost 191 ms); cold hook 6333 ms vs
  6544 ms direct; end-to-end 7229 ms vs 12167 ms direct.
- In both warm keep runs every package build hook validated and reused the
  package built in the cold hook (0 rebuilds per package warm, 1 rebuild per
  package cold), so each package is built at most once within the invocation.

## Candidate and method

- Fixed candidate head: `3817649a7a9bc5c81c5c33eb746148283b0a8a9a`.
- Diff-pinned direct-build candidate: the same candidate head with root
  `package.json`, the six package manifests and
  `packages/cli/src/production.ts` restored from base
  `9b61e47a75c95264684c5da48486c4ade65761f6` (direct `pnpm -r build` hooks,
  no root `precheck`/`postcheck`, no recorder token).
- Same checkout, same repository sources, lockfile, tsconfigs, dist outputs
  and build commands for both sides; the only difference is the candidate
  build-once/hook diff.
- Root entry `pnpm-check-pre-hooks`: a real root `pnpm check` invocation whose
  non-build script bodies were temporarily stubbed so the measured timing
  isolates the lifecycle pre-hook chain (`precheck` -> `pnpm typecheck` with
  `pretypecheck` build -> `pnpm test` with `pretest` build -> `postcheck`).
  The manifest was restored after the measurement; no harness edit is part of
  the delivered change.
- Recorder entry `recorder-split-steps`: the recorder split-step composition
  (one recorder-owned marker and token passed to `pnpm typecheck` then
  `pnpm test`, steps spawned separately) over the same two build hooks.
- Instrumentation: local `pnpm`/`bun` wrapper scripts on `PATH` recorded
  start/end milliseconds for every nested invocation and package build output
  lines supplied per-package counts; cold = first build hook of the
  invocation, warm = second build hook; validation cost = union of
  `scripts/gate/build-once.ts run` intervals inside the warm hook.
- Host: shared Linux x86_64 host, measurements taken sequentially on the same
  host and checkout; no absolute host paths are recorded.
- Raw instrumentation outputs and timing logs were repository-local scratch
  (`tmp/tmpdir/gh664-measure/`, ignored) and are not committed.

## Structured record

```gh-664-measurement
{
  "schema": "gh-664-measurement.v1",
  "candidateHead": "3817649a7a9bc5c81c5c33eb746148283b0a8a9a",
  "directCandidate": {
    "pin": "9b61e47a75c95264684c5da48486c4ade65761f6",
    "description": "same candidate head with root package.json, six package manifests and packages/cli/src/production.ts restored to direct build scripts and no recorder token"
  },
  "packages": ["adapters", "cli", "core", "mcp", "opencode", "testkit"],
  "entryPoints": [
    {
      "id": "pnpm-check-pre-hooks",
      "label": "root pnpm check lifecycle pre-hook chain",
      "keep": {
        "cold": {
          "perPackageBuilds": {"adapters": 1, "cli": 1, "core": 1, "mcp": 1, "opencode": 1, "testkit": 1},
          "wallMs": 6277
        },
        "warm": {
          "perPackageBuilds": {"adapters": 0, "cli": 0, "core": 0, "mcp": 0, "opencode": 0, "testkit": 0},
          "wallMs": 947
        },
        "endToEndWallMs": 7442,
        "validationCostMs": 330
      },
      "direct": {
        "cold": {
          "perPackageBuilds": {"adapters": 1, "cli": 1, "core": 1, "mcp": 1, "opencode": 1, "testkit": 1},
          "wallMs": 8282
        },
        "warm": {
          "perPackageBuilds": {"adapters": 1, "cli": 1, "core": 1, "mcp": 1, "opencode": 1, "testkit": 1},
          "wallMs": 5806
        },
        "endToEndWallMs": 14288,
        "validationCostMs": 0
      }
    },
    {
      "id": "recorder-split-steps",
      "label": "recorder split-step entry point (typecheck then test under one recorder marker)",
      "keep": {
        "cold": {
          "perPackageBuilds": {"adapters": 1, "cli": 1, "core": 1, "mcp": 1, "opencode": 1, "testkit": 1},
          "wallMs": 6333
        },
        "warm": {
          "perPackageBuilds": {"adapters": 0, "cli": 0, "core": 0, "mcp": 0, "opencode": 0, "testkit": 0},
          "wallMs": 886
        },
        "endToEndWallMs": 7229,
        "validationCostMs": 191
      },
      "direct": {
        "cold": {
          "perPackageBuilds": {"adapters": 1, "cli": 1, "core": 1, "mcp": 1, "opencode": 1, "testkit": 1},
          "wallMs": 6544
        },
        "warm": {
          "perPackageBuilds": {"adapters": 1, "cli": 1, "core": 1, "mcp": 1, "opencode": 1, "testkit": 1},
          "wallMs": 5613
        },
        "endToEndWallMs": 12167,
        "validationCostMs": 0
      }
    }
  ],
  "outcome": "keep"
}
```

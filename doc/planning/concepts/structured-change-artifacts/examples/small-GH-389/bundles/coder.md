---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/doc/planning/concepts/structured-change-artifacts/examples/small-GH-389/bundles/coder.md
---
# Bundle: coder / GH-389 / PH-01
shape=flagged flags=protected-path role=coder phase=PH-01 step=PH-01-S01
revision=contract:6 open-items:5 bundle=sha256:9c21...
done=[] open=PH-01-S01

## Ticket (tracker)
GH-389: adopt zai-coding-plan/glm-5.4 wherever glm-5.3 was used, keep glm-5.3-flash, and treat
glm-5.4 as multimodal. Keep 24 seats, capability identical per seat across profiles, flash seats
text-only, vision seats on glm-5.4 or deepseek.

## Goal and non-goal (author)
Goal: the eight judgment seats and the two visual seats of the delivery profile run on
zai-coding-plan/glm-5.4. `docs:` is none.
NG-01: no change to the paid profile, to seats pm, editor and image-generator, to the schema of
the configuration, to the command allowlist or to a pattern of the surface map.

## Criteria and proofs (author; the runs are the tool's)
| ID | Statement | Proof: observable, predicate | Base |
|---|---|---|---|
| AC-01 | Given the candidate tree, when the two reference suites run, every selected case executes and passes, and none is skipped. | PROOF-01, the exit status and case counts of `bun test` on the two suites: exit 0; selected, executed and passed are equal; nothing failed or skipped | red |
| AC-02 | The delivery profile maps every seat as the six rows below say. | PROOF-02 (test TC-01), the 48 seat bodies the reference suite reads: every row holds; the model set is the three ids | red |
| AC-03 | TC-LAYER-001 passes on the candidate and asserts the tracked set, the committed-clean state and the structural anchors of the configuration file, comparing no digest. | PROOF-03 (test TC-LAYER-001), the run and its case names: exit 0; exactly three cases pass; no case compares a digest | green, a guard |

AC-02 (author), row by row:

| Seats or set | Expected |
|---|---|
| bootstrapper, ceo, decision-advisor, decision-critic, plan-writer, readiness-reviewer, reviewer, toolsmith | zai-coding-plan/glm-5.4, pacing class judgment, text-only |
| designer, image-reviewer | zai-coding-plan/glm-5.4, pacing class execution, vision-capable |
| pm, editor | zai-coding-plan/glm-5.3-flash, unchanged and text-only |
| image-generator, coder, committer, doc-syncer, external-researcher, fixer, meeting-organizer, pr-manager, review-feedback-applier, runner, spec-writer, test-plan-writer | deepseek/deepseek-flash, unchanged |
| the paid profile | unchanged, and the capability of each seat equals its capability in the delivery profile |
| the models declared in the delivery profile | deepseek/deepseek-flash, zai-coding-plan/glm-5.3-flash and zai-coding-plan/glm-5.4, and no other |

## Note for the coder and the reviewer (author)
suites-that-read-the-configuration: the two reference suites and TC-LAYER-001 assert the
committed content of .jaiship/config.yaml, and PH-01-S01 runs all three. Follow AC-02 row by row
and loosen no check beyond its row.

## Work: PH-01, move the judgment and vision seats to glm-5.4 (author)
| Step | Action | Paths (write) | Verify |
|---|---|---|---|
| PH-01-S01 | Move the ten seats to the models of AC-02, update the expectations of the two reference suites, and rework TC-LAYER-001 to assert the tracked set, the committed-clean state and the structural anchors, with no digest. | `.jaiship/config.yaml`, `tests/behaviour/provider-policy-adoption.test.ts`, `tests/structure/provider-policy-adoption-reference.test.ts`, `tests/structure/namespace-layer.test.ts` | `bun test` on the three test files, exit 0 |

The phase verify is `pnpm check`. The command of the step has the origin author and that one
the origin tool. `protected-path` adds nothing inside delivery (tool proposed, PM confirmed).

## State (tool)
state=delivery step=PH-01-S01 done=[] lint=pass preflight=pass
RFIND-01 (coder, contract, material) returned the card at revision 4. Revision 6 cites it and
answers it; the contract author claims the fix, and the reviewer's verdict closes the finding.

## Next (tool)
PH-01-S01, then the reviewer: PH-01 is the last phase, with no handover and no document.

## Missing (fetch on demand)
- facts.VFACT-04: how the two digests were found, if an anchor is unclear.
- decisions.OQ-01 and flags.RSK-01: the open question on the vision claim.

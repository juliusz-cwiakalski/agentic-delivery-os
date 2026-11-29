---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/doc/planning/concepts/structured-change-artifacts/examples/small-GH-389/preflight.md
---
# Preflight / GH-389
contract=6 tree=fee051d6f458 result=pass

The run on revision 5. The run on revision 4 differed in two rows: three cited paths and two
anchors, because the layer test was not yet a declared path.

| Check (tool) | Count | Result |
|---|---|---|
| Cited paths exist | 4, each declared `modify` | pass |
| Cited anchors exist | 3: `provider.profiles.delivery.seats`, `baseModelFor`, `TC-LAYER-001` | pass |
| Cited commands ran once under the command policy | 4: 2 with origin author, 1 with origin tool, 1 check of a fact | pass; each on the allowlist, none through a shell |
| A search pattern that matches itself | 1 search, `git grep -l -F glm-5.4` | pass |
| Named gates exist | 1, `pnpm check` | pass |
| Every criterion has a `proofs` entry | 3 of 3 | pass |
| Every check of a typed block of the ticket has an obligation | the ticket has no typed block | not applicable |

## Changed literals at the merge base (tool)
| Literal | Where it occurs | Outside the declared paths |
|---|---|---|
| `zai-coding-plan/glm-5.3`, the id that leaves eight seats | 3 files, 12 occurrences, and one bare `glm-5.3` | none; CI and documentation hold none |
| `deepseek/deepseek-flash`, the id that leaves two seats | 11 files, 61 occurrences | 8 files of fixtures and other suites; the id stays declared, so they need no edit |
| `zai-coding-plan/glm-5.4`, the new id | nowhere | none |

Exit 0. An exit that differs from the expectation of a step on the untouched tree is not a miss:
the expectation belongs to the step.

---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/doc/planning/concepts/structured-change-artifacts/examples/large-GH-416/brief/03-before-dod.md
---
# PM brief: before the definition of done

Served when the gates are green on the merge candidate and the state is `dod`.

```text
state: dod
contract: revision 7; candidate: the branch head the final gate ran on
next: the PM judges the definition of done (dod.md); then the pull request opens with the goal, the criteria and the flags
judgment: the definition of done: every criterion has a recorded proof, the documents in docs are reconciled, and every finding is closed, withdrawn or accepted
open items:
  - blockers: none
  - questions 1 (OQ-01) and 2 (OQ-02): unanswered; the defaults apply and travel in the pull request description
  - decision 6: propose the plan diff defect to the owner as separate work (pm; RFIND-54 was withdrawn)
flags and their add-ons (all met):
  - data: reader closed; rehearsal (PROOF-03) PASS; acceptance tests written first
  - contract: reader closed; consumer check (PROOF-07) PASS
  - first-of-a-kind: reader closed
  - protected-path: deep review closed; the owner's sign-off: not required
  - thin-coverage: added at revision 6 on RFIND-31; characterization test (PROOF-09) red on the base leg, PASS on the candidate
open findings: 4 raised and none material, 48 closed, 2 withdrawn; before the verdict, the PM accepts the four or sends them back
last handover: PH-02, the fold and the status fact read the cause from the record
```

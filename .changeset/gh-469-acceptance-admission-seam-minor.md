---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Deliver the acceptance-admission seam that lets the PM admit the acceptance author before any coder phase:

- Serve role-addressed contract notes through the context bundle: the notes section carries exactly the non-archived notes whose `readBy` names the served role, and `notes` joins the PM mandatory section set.
- Add the acceptance-test-path declaration guard in core, wired into contract write, lint change, preflight and plan validate, refusing a security or data contract whose acceptance proof test path no acceptance-author phase declares or whose acceptance-author phase pins no acceptance test path.
- Add the acceptance-author-before-coder ordering guards: `step done` refuses a coder-phase step while a preceding acceptance-author phase has an open step, and `commit` refuses a non-acceptance-author commit with `commit.atomic-abort` naming the acceptance-author phase while that phase records no done step.
- Update the PM, contract-author and acceptance-author definitions and their mirrors so the PM reads the served notes and dispatches the acceptance-author phase before any coder phase, and the acceptance author commits its declared acceptance suite before recording its steps.

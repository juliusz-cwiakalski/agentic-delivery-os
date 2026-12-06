---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Bind a resume's reported completion to the run the resume itself started. A
resumed iteration captures its reference instant before the resume call,
awaits the recorded session row's persisted run start within the new
`lane.resume-start-bound`, and accepts a completion only at that run's
published end; a client-stream close is never a completion. A run that does
not begin, or cannot be observed, answers the named `dispatch.resume-not-started`
outcome with its closed reason and appends no terminal lane record, leaving the
lane resumable. The attempt record carries the additive-optional `observedRun`
identity, `dispatch status` carries the additive `sessionActivity` fact, and the
stall ladder is admitted on a resumed iteration only after an observed start and
answers only at an observed end. `dispatch last-message`'s `final` becomes true
only for a message later than the terminal record's attempt acquisition.

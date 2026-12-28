---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Stabilize the TC-13 local-only socket test: replace its fixed 50 ms post-send sleep with a bounded condition wait (10,000 ms deadline, 10 ms poll) that awaits the expected response and refusal frames and names any missing frame or requestId on deadline, and track every opened client connection so finally closes them before awaiting transport.close(), reporting the real assertion failure promptly instead of hanging to the 30,000 ms timeout. Add delayed-reply and cleanup guard cases in the same test file with all socket security assertions unchanged.

Rollback: revert the test helper and cleanup change in tests/behaviour/state-service-socket.test.ts and remove this changeset; no runtime, schema, state or data effect.

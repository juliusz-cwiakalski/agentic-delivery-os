---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Shorten the committed lane-watch late peak window's before-buffer on the weekday 06:00-10:00Z window from 7200 to 300 seconds in both the delivery and paid profiles, so the buffer-inclusive open moves from 04:00Z to 05:55Z and the 04:05-05:55Z gap between the early window's effective end and the late window's start becomes usable by in-flight lanes. The entry-level admission pause, the early window's 1800/300 buffers, the late after-buffer, the multipliers, the day sets and the stop margin stay unchanged.

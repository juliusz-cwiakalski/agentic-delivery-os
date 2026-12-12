---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Report a prior-identity input only when it is read. The notice register narrows
to the three read reasons (`config-read`, `state-read`, `override-read`); a
merely present legacy artifact is silent while the current identity wins,
and the configuration and host-root fallback and their read notices are
unchanged.

AC-06 evidence obligation: the quality-gates aggregate run
(`TMPDIR=$PWD/tmp/tmpdir pnpm check`).

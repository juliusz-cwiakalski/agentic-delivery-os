# Reference-host harness resolution

- harness version: v2.3.2
- run date: 2026-12-03
- invocation: opencode --standalone debug agents
- scratch roots: /tmp/gh418-agent-resolution-iPrHdh/project, /tmp/gh418-agent-resolution-iPrHdh

## control

- `*|*|allow`
- `read|*.env|ask`
- `read|*.env.*|ask`
- `read|*.env.example|allow`
- `browser|*|deny`
- `skill|browser|deny`

## agents (25)

- `bootstrapper`: 0 declared rule(s), prefix ok, tail ok
- `ceo`: 0 declared rule(s), prefix ok, tail ok
- `ceo-assistant`: 69 declared rule(s), prefix ok, tail ok
- `coder`: 0 declared rule(s), prefix ok, tail ok
- `committer`: 0 declared rule(s), prefix ok, tail ok
- `decision-advisor`: 0 declared rule(s), prefix ok, tail ok
- `decision-critic`: 0 declared rule(s), prefix ok, tail ok
- `designer`: 0 declared rule(s), prefix ok, tail ok
- `doc-syncer`: 0 declared rule(s), prefix ok, tail ok
- `editor`: 0 declared rule(s), prefix ok, tail ok
- `external-researcher`: 9 declared rule(s), prefix ok, tail ok
- `fixer`: 0 declared rule(s), prefix ok, tail ok
- `image-generator`: 7 declared rule(s), prefix ok, tail ok
- `image-reviewer`: 0 declared rule(s), prefix ok, tail ok
- `meeting-organizer`: 0 declared rule(s), prefix ok, tail ok
- `plan-writer`: 0 declared rule(s), prefix ok, tail ok
- `pm`: 0 declared rule(s), prefix ok, tail ok
- `pr-manager`: 1 declared rule(s), prefix ok, tail ok
- `readiness-reviewer`: 7 declared rule(s), prefix ok, tail ok
- `review-feedback-applier`: 7 declared rule(s), prefix ok, tail ok
- `reviewer`: 7 declared rule(s), prefix ok, tail ok
- `runner`: 0 declared rule(s), prefix ok, tail ok
- `spec-writer`: 0 declared rule(s), prefix ok, tail ok
- `test-plan-writer`: 0 declared rule(s), prefix ok, tail ok
- `toolsmith`: 7 declared rule(s), prefix ok, tail ok

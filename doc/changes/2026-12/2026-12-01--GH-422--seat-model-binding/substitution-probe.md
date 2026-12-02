# Substitution probe (DEC-10, TC-SEATB-EVID-001) — GH-422

Recorded 2026-12-01 on the reference host. This is a delivery-time evidence act,
not a runtime call and not part of any suite: it observes a model identity only
and reads no account figure.

## §1 — the configuration `model` field (always recorded)

**Harness.** opencode 2.3.2; the pinned supported window is the current minor at
delivery plus one previous minor (`2.3`, `2.2`), so the installed line is inside
the window.

**Configuration files in play.**

- The scratch project's `.opencode/opencode.jsonc`: a byte copy of the
  repository's committed `.opencode/opencode.jsonc`, with exactly one added
  entry, `agent.committer.model` set to the variable reference
  `{env:OC_JAISHIP_PROBE_MODEL}`. No other key of the document was changed.
- The harness's user-global configuration (`opencode.jsonc` under the user
  configuration root): its `agent.committer.model` is a conflicting value,
  supplied through `OC_ADOS_AGENT_COMMITTER_MODEL` and changed between the two
  arms.
- The scratch project carries a byte copy of `.opencode/agent/` so the probed
  agent definition resolves. Neither the repository's committed configuration
  nor its agent definitions were edited for the probe.

**Controlled binding variable and value.** `OC_JAISHIP_PROBE_MODEL` =
`zai-coding-plan/glm-5.4` in both arms. That value is unmistakable: it differs
from the ambient per-agent model and from both conflicting user-global values.

**Invocation.** One session-bearing invocation per arm, through the installed
harness, in the scratch project directory, with the controlled variable in its
environment:

| Arm | Conflicting user-global value | Session identity |
| --- | --- | --- |
| 1 | `deepseek/deepseek-flash` | `ses_dcce3ade3ffeGzZLVe44rSaVLd` |
| 2 | `deepseek/deepseek-v4-pro` | `ses_dcce348f9ffeyrTef16etwdDex` |

**Recorded model.** Read from the observed store's assistant row identity field
(`data.model`, the provider identity `{providerID, id, variant}`), normalised to
`provider/model[#variant]`:

- Arm 1: `zai-coding-plan/glm-5.4`.
- Arm 2: `zai-coding-plan/glm-5.4`.

**Substitution comparison (condition 1).** The recorded model equals the
variable's value exactly in both arms, so the configuration document's `model`
field is substituted by the harness. Condition 1 holds.

**Precedence comparison (condition 2).** In each arm the project configuration
declared the probe variable's value and the user-global configuration declared a
different value for the same agent. The recorded model is the project
configuration's value in both arms, so the project configuration wins over the
conflicting user-global value. Condition 2 holds.

**Verdict.** PASS. Neither condition failed: there is no substitution failure
and no precedence failure, so §2 (the agent-definition frontmatter probe) is not
recorded and no second probe was run or declined.

**Carrier that ships.** The committed harness configuration
`.opencode/opencode.jsonc` (the per-agent `model` map, ALT-7 of TDR-0082). Phase
3 seeds one `model` entry per roster agent there. `AGENTS.md` is untouched on
this outcome, and no agent definition is edited as a carrier. The verdict moves
no acceptance criterion and no TDR-0082 clause: the contract is agent to product
variable and is carrier-independent.

## Fences observed

- Both probes ran in a scratch project under the checkout's repository-local
  temporary root, which was removed after the run; the working tree shows no
  change under `.opencode/`.
- The committed configuration was never edited to make the probe pass; the
  document under test is a byte copy of the one that ships, and phase 3 seeds it.
- The scratch project is not part of any suite, and no suite reads the
  operator's real harness configuration or store.

## §3 — the subagent arm (remediation, code review F-8)

Recorded 2026-12-01. §1 proves the **root** session's substitution. The change
exists because a lane's delegated seats are what the ticket measured, and a
root-only observation does not show that a harness-spawned **child** session
uses the project configuration's model. This arm adds that one bounded
observation; it is not the deferred §2 frontmatter probe.

**Harness.** opencode 2.3.2 (inside the pinned `2.3`/`2.2` window), run as
`opencode run --standalone --agent pm --format json --auto --archived`.

**Scratch project.** A copy of the committed `.opencode/opencode.jsonc` and
`.opencode/agent/`, with exactly two `model` values replaced by the variable
reference `{env:OC_PROBE_SUBAGENT_MODEL}`: `agent.pm` (the primary) and
`agent.coder` (the delegated child). `OC_PROBE_SUBAGENT_MODEL` =
`zai-coding-plan/glm-5.4`. The conflicting ambient values were
`OC_ADOS_AGENT_PM_MODEL` and `OC_ADOS_AGENT_CODER_MODEL` =
`deepseek/deepseek-flash` (exported into the launching environment) and the
user-global configuration's own `model` = `deepseek/deepseek-flash`.

**Invocation.** The prompt instructed exactly one `task` call with
`subagent_type: coder`. The harness spawned the child and the primary relayed
`SUBAGENT-OK`.

**Recorded models** (read from the observed store's session row and assistant
rows, normalised to `provider/model[#variant]`):

| Session | Role | Recorded model |
| --- | --- | --- |
| `ses_dcc343f26ffeEgHgEty9RANElj` | primary `pm` | `zai-coding-plan/glm-5.4` |
| `ses_dcc342764ffeV6J3G52LRzn7pN` | subagent `coder` (parent: the session above) | `zai-coding-plan/glm-5.4` |

**Verdict.** PASS. The child session's recorded model is the project
configuration's variable value, not the conflicting `OC_ADOS_AGENT_CODER_MODEL`
value, so the configuration document's `model` field binds a harness-spawned
subagent exactly as it binds the root. This is the arm the root-only pivot read
could not see.

**Method note.** Two earlier attempts without `--standalone` reused the running
background service, whose environment did not carry the exported variable; both
sessions fell back to the user-global `model` and are not evidence either way.
The recorded PASS is the `--standalone` run, where the variable is in the
server's own environment.

**Fences.** The scratch projects were created under the checkout's
repository-local temporary root (`tmp/tmpdir/`) and removed after the runs; the
working tree shows no change under `.opencode/`, the committed configuration was
never edited, and no suite reads the operator's harness configuration or store.

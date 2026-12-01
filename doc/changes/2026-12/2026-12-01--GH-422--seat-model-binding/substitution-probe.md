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
`.opencode/opencode.jsonc` (the per-agent `model` map, ALT-7 of TDR-0081). Phase
3 seeds one `model` entry per roster agent there. `AGENTS.md` is untouched on
this outcome, and no agent definition is edited as a carrier. The verdict moves
no acceptance criterion and no TDR-0081 clause: the contract is agent to product
variable and is carrier-independent.

## Fences observed

- Both probes ran in a scratch project under the checkout's repository-local
  temporary root, which was removed after the run; the working tree shows no
  change under `.opencode/`.
- The committed configuration was never edited to make the probe pass; the
  document under test is a byte copy of the one that ships, and phase 3 seeds it.
- The scratch project is not part of any suite, and no suite reads the
  operator's real harness configuration or store.

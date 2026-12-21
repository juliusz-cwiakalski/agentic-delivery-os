---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Ship bounded environmental gate-stop readmission (GH-596, TDR-0097).

- Add the closed `DispatchStopCause` and `DispatchStopParkReason` vocabularies (`environmental` and `non-environmental`, no `parked:` prefix and separate from queue park causes), `DispatchEligibleAt`, `DISPATCH_MAX_ENVIRONMENTAL_READMISSIONS` 2, and the additive optional `DispatchLaneRecord` fields `stopCause`, `parkReason`, `eligibleAt` and `readmissionCount`; a continuing environmental stop appends one active stop record with no token and no outcome.
- Select a failed recorded quality-gates outcome through the existing `RecordedGateOutcome` shape and `recordedGateOutcomeOf` reader at the lane head after the gate-stop reference instant captured from the injected clock before every harness call, spawn or resume, separate from the ladder's resume-only reference instant; classify `aggregate-check-timed-out` and word-bounded `timeout`/`timed-out`/`load` as environmental, with the measured reach disclosed (15 timed-out versus 7 failed on 2026-12-17 and 0 versus 8 on 2026-12-18).
- Record `eligibleAt` from the two new lane keys, wait on the eligible-at condition while renewing the lease at `min(lane.liveness-interval, floor(queue.lease-ttl / 2))`, re-admit the recorded session with the lifecycle prompt at most twice under the two-re-admission bound, publish one typed blocker question on the third environmental stop, and expose the additive `gateStop` status fact. A re-admission is not a restart: zero `economics.restart` records, no restart ordinal, and not bound by `lane.restart-budget`; a non-environmental stop stays terminal with no `eligibleAt` and pre-change records read unchanged with no migration.
- Add `lane.environmental-load-threshold` (default 4, finite number greater than 0) and `lane.environmental-cool-down` (default 300000 ms, integer greater than 0), validated `config.value.invalid` naming the key, with `.jaiship/config.yaml` untouched; add the production host-load reader reading `node:os.loadavg()[0]`, the absolute 1-minute load average, injected through `DispatchPorts`.
- Reconciled the eight current-truth pages (`feature-dispatch-engine.md`, `feature-session-lifecycle-economics.md`, `test-spec-dispatch-engine.md`, `feature-verify-gates.md`, `doc/guides/change-lifecycle.md`, `feature-peak-pausing.md`, `feature-scheduling-engine.md`, `feature-config-layer.md`), preserve all existing doc-conformance phrases, add GH-596 doc-conformance assertions and TDR-0097 scoped supersession of TDR-0052 C-1/DC-2 and TDR-0049 DC-2.

Rollback plan: revert the GH-596 test, source, documentation and changeset commits normally. There is no stored-record format break and no migration: the stop fields and config keys are additive and optional, a prior build ignores them or reads absent as unknown/non-environmental with zero readmissions, and no operator configuration change is needed because `.jaiship/config.yaml` is untouched and the added keys leave no persisted state.

# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-489
Date: 2026-12-12
Pause Required: yes (owner confirmation of the `security` flag, route of RFIND-04)

## Read

- Ticket: `gh issue view 489 -R juliusz-cwiakalski/agentic-delivery-os` (title, body, milestone M6, state OPEN).
- Decision: `doc/decisions/TDR-0090-resident-state-service-architecture.md` (status `Proposed`, `decision_date: null`; D1-D13 read).
- Contract: `chg-GH-489-contract.yaml` revision 5, shape `phased`, flags `data, contract, thin-coverage, first-of-a-kind`.
- Bundle: `jaiship context bundle --for pre-code-reader --ref GH-489` (revision 5, `sha256:87b757...`, missing none).
- Plan: `jaiship plan validate GH-489` -> `verdict=valid artifact=yaml:chg-GH-489-contract.yaml tier=full readyForDevelopment=true`.
- Lint: `jaiship lint change GH-489` -> pass with `commands` warnings (`ci-mirror-missing` on every `cmd-*` verify command) and a `paths` pre-start warning.

## Reproduction established

- #486 is delivered: commit `8369446ef feat(GH-486): O(1) state append and size-fresh indexed reads (#500)`; `packages/core/src/state/index.ts` declares `APPEND_READ_CAP_BYTES = 256 * 1024` and states the append reads a suffix, never the whole body. The ticket's "O(1) append after #486" premise holds.
- TDR-0090 is delivered by GH-488: commit `9b90f3484`, PR #499 merged 2026-12-11T20:25:58Z. The record itself still reads `status: Proposed`, `decision_date: null`, and `doc/decisions/00-register.md` reads `Proposed`.
- Every VFACT anchor is real: `RECORD_FIELDS` (`packages/core/src/state/ledger.ts:22`), `createStateStore` and its `ledger.<workspace>.jsonl` paths (`packages/core/src/state/index.ts:580-583`), `createProductionComposer` and `telemetry.<workspace>.jsonl` (`packages/cli/src/production.ts:2747,3055`), `projectStateRoot` (`packages/core/src/app/state-scope.ts:273`), `createUnixTransport` and the 0700/0600 checks (`packages/adapters/src/daemon/unix.ts:24-28,81,100`), `renderSystemdUnit` (`packages/core/src/domain/daemon-supervisor.ts:39`), `DAEMON_MAX_FRAME_BYTES = 65_536` and `DAEMON_DEFAULT_RESPONSE_TIMEOUT_MS = 2_000` (`packages/core/src/contracts/daemon.ts:21,28`), `DEFAULT_FENCE_ATTEMPTS = 40` at `25 ms` base (`packages/core/src/state/index.ts:305-310`), `StateStorePort` (`packages/core/src/contracts/state.ts:337-393`), `analyzeTear` and `buildSalvageRecord` (`packages/core/src/state/ledger.ts:214,299`).
- The delivered `StateStorePort` has 14 members, including `replaceDocument`, `recoverFence`, `checkIntegrity`, `repairTornTail`, `salvage`, `readStoreArtifact`, `ensureStoreArtifact`. The contract's protocol action list (API-3) has 9 verbs, none of those.
- `packages/mcp/src/serve.ts:373` composes its own `createStateStore` at `roots.projectRoot` with `fenceNamespace: "mcp"`; `packages/mcp` is not in any phase path.
- `tests/behaviour/state-ledger.test.ts`, `state-torn.test.ts`, `control-conformance.test.ts`, `tests/structure/state-contract.test.ts` exist; no `tests/behaviour/state-service-*.test.ts` exists yet. `TC-02` (`tests/behaviour/state-service-read-latency.test.ts`) appears in the proof table but in no phase path.
- `.dependency-cruiser.cjs` `runtime-apis-confinement` allows runtime APIs only in the named adapter subpaths and `packages/core/src/state/driver/`; `packages/adapters/src/service/` is not listed and `.dependency-cruiser.cjs` is in no phase path.
- The delivered `renderSystemdUnit` hardcodes `ExecStart=<binary> daemon start --foreground`, emits no `KillMode`, and no `PartOf`.
- TDR-0090 D4/D13 require a stored per-shard previous-frame checksum link and a WAL rotation/archive; DEC-01 chooses the delivered ledger file, six fields unchanged, no seventh link. TDR-0090 D8 requires a `state.migration` record; DEC-07 chooses a sidecar marker and NG-05 forbids a new kind.
- Not reproduced: no latency, concurrency, restart, migration or socket-permission measurement exists yet; the contract's proof tables are plans, not results.

## Facet Summary

- spec_completeness: FAIL
- ac_quality: FAIL
- plan_coverage: FAIL
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: FAIL
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS (goal.docs lists the pages; the TDR-status update is a decision-capture finding)
- plan_code_area_coverage: FAIL
- dod_defined: FAIL

## Findings

1. [material] coverage - RFIND-01 - `chg-GH-489-contract.yaml#work.phases[*]`
   Gap: every phase `verify` and every proof step cites only pre-existing tests (`state-ledger`, `state-torn`, `control-conformance`, `state-contract`); no phase runs any `tests/behaviour/state-service-*.test.ts`, while PROOF-01..PROOF-11 name TC-01..TC-11. A phase can be marked done with AC-01..AC-11 unproven.
   Target: contract.
   Fix: add a proof command (for example `bun test tests/behaviour/state-service-protocol.test.ts ...`, or the full new set) and cite it in PH-01..PH-04 step and phase `verify`.

2. [material] coverage - RFIND-02 - `chg-GH-489-contract.yaml#proofs.tests.TC-02`
   Gap: TC-02 `tests/behaviour/state-service-read-latency.test.ts` is absent from every phase path; no phase creates or runs the 50k-record in-memory read-latency test, so AC-02/PROOF-02 cannot be delivered.
   Target: contract.
   Fix: add the TC-02 path (and the 50k fixture method) to PH-01 or PH-04, and a verify command that runs it.

3. [material] contract - RFIND-03 - `chg-GH-489-contract.yaml#criteria`
   Gap: the ticket acceptance "crash between append and ack loses nothing acked and duplicates nothing" and TDR-0090 D11 "No double writes" have no AC or proof. DEC-06 and PH-03-S03 implement replay idempotency, but no obligation tests it; TC-04 kills after a snapshot and does not retry a lost ack.
   Target: contract.
   Fix: add AC-12 + PROOF-12 + TC-12 that kills the service between WAL write and ack, retries with the same (client instance, request id) and, after restart, with the same (kind, key, digest), and asserts one record plus the prior sequence/checksum.

4. [material] security - RFIND-04 - `chg-GH-489-contract.yaml#criteria`
   Gap: no criterion or proof asserts the 0600 socket inside a verified 0700 root, refusal of a path outside the root, or no network/TCP listener. TDR-0090 C-4 names a test; NG-06 and ticket scope 2 state the boundary; AC-09 covers only the single-instance lock and the unit flags.
   Target: contract.
   Fix: add AC-13 + PROOF-13 + TC-13 for the socket mode, the 0700 verification, the outside-root refusal and the absence of a listener; carry the `security` flag with owner confirmation.

5. [material] contract - RFIND-05 - `packages/core/src/contracts/state.ts#StateStorePort`
   Gap: API-4 claims the service-backed port answers "the same port surface", but API-3's server actions cover only read/readRecords/append/appendBatch/fence/status/stats/verify/hello; `replaceDocument`, `recoverFence`, `checkIntegrity`, `repairTornTail`, `salvage`, `readStoreArtifact` and `ensureStoreArtifact` are undefined with a live service. A direct file write by any of them is a second writer on the root.
   Target: contract.
   Fix: enumerate per-method routing (service action, service-owned admin, or explicit refusal) in API-3/API-4, add the needed actions, and add an AC/proof that a live-service CLI never writes a ledger file or takes the file fence.

6. [material] coverage - RFIND-06 - `chg-GH-489-contract.yaml#goal.interfaces.API-1`
   Gap: ticket scope 4 names the in-memory derived views "workflow fold, queue, leases, parks"; API-1 and the scope name only "workflow-fold/values views", and no criterion or proof exercises the queue, lease or park folds, though TDR-0090 D5 says the client asks the service for them.
   Target: contract.
   Fix: add the queue, lease and park folds to API-1 and a proof that the service returns them at `atSeq`.

7. [material] design - RFIND-07 - `packages/mcp/src/serve.ts`
   Gap: only the CLI composition is routed. `packages/mcp/src/serve.ts:373` composes its own `createStateStore` at the same project root with `fenceNamespace: "mcp"`; with a live service it reads and writes outside the service, and a write is a second writer (and a different fence). VFACT-03 records that the MCP store has its own composition, but no phase path includes it, so "every jaiship state read and write goes through the service" is false.
   Target: contract.
   Fix: add `packages/mcp/src/serve.ts` (and every other `createStateStore` composition) to PH-03, or move the service-lock arbitration into `createStateStore`; add a criterion/proof and narrow the claim to the compositions actually routed.

8. [material] contract - RFIND-08 - `doc/decisions/TDR-0090-resident-state-service-architecture.md#D4`
   Gap: TDR-0090 D4/D13 require the WAL frame to carry a per-shard previous-frame checksum link and the WAL to rotate and archive sealed segments. DEC-01 chooses the delivered ledger file, the six fields unchanged, an in-memory chain and no seventh link. The reason (the delivered `parseRecordLine` accepts exactly six fields) is sound, but the contract silently amends a decision it cites as authority.
   Target: contract (and the decision record).
   Fix: state in DEC-01 that it amends TDR-0090 D4/D13 for this change and why, and either amend TDR-0090 before acceptance or record a decision-record erratum; add the TDR to PH-05 paths if amended.

9. [material] contract - RFIND-09 - `doc/decisions/TDR-0090-resident-state-service-architecture.md#D8`
   Gap: TDR-0090 D8 requires the migration identity to be "a `state.migration` record, declared by #489", while D3 fixes the delivered set at 60 kinds and NG-05/DEC-07 forbid a new kind. The contract chooses a sidecar marker, which is defensible, but it resolves a self-contradiction in the cited decision without recording the resolution.
   Target: contract (and the decision record).
   Fix: state in DEC-07 that the sidecar marker prevails over D8 because D3's 60-kind set is fixed, and record the TDR erratum or the decision-record amendment.

10. [material] design - RFIND-10 - `.dependency-cruiser.cjs`
    Gap: the plan adds `packages/adapters/src/service/` and `packages/core/src/state/service/{lock,server,wal}.ts`. The new adapter subpath is outside `runtime-apis-confinement`'s allowlist; core may use runtime APIs only under `packages/core/src/state/driver/` (the delivered store injects `StateRuntimeEdge`). `.dependency-cruiser.cjs` is in no phase path, so `pnpm check:boundaries` will fail once the socket, lock or WAL touches the filesystem or `node:net`.
    Target: contract.
    Fix: add `.dependency-cruiser.cjs` to PH-02 paths, state the injected service edge (or relocate the socket/lock/fs into an allowlisted edge), and correct API-3's "binds a socket" to a port.

11. [material] coverage - RFIND-11 - `chg-GH-489-contract.yaml#criteria`
    Gap: TDR-0090 C-10 requires a test that a lane or daemon stop signals no service process and that a lane survives a service restart; ticket scope 1 states the independence from lane lifecycles (#417). AC-09 asserts only that a second start is refused and the unit carries `KillMode=process`/no `PartOf`; no test exercises the stop/restart surfaces.
    Target: contract.
    Fix: add an AC/proof that a daemon or lane stop leaves the service running and a service restart does not interrupt a lane.

12. [useful] contract - RFIND-12 - `chg-GH-489-contract.yaml#facts.VFACT-09`
    Gap: the goal and VFACT-09 claim "every jaiship state read and write" routes through the port, while TDR-0090 D5/D7 keep the capsule `events.jsonl` and the findings fold on the file path and never in the service.
    Target: contract.
    Fix: narrow the claim to shard records and name the capsule/findings reads as file-path reads.

13. [useful] contract - RFIND-13 - `chg-GH-489-contract.yaml#criteria.AC-03`
    Gap: AC-03 omits "twenty concurrent clients" though PROOF-03 and TDR-0090 D11 include them; a single-client ack test can pass under 100 ms without exercising group commit.
    Target: contract.
    Fix: state twenty concurrent clients in AC-03.

14. [useful] contract - RFIND-14 - `chg-GH-489-contract.yaml#decisions.DEC-03`
    Gap: the snapshot cadence is referenced as "the declared cadence" but never declared; AC-04 and AC-11 depend on it. TDR-0090 D4 gives 10,000 frames, 16 MiB or 60 s.
    Target: contract.
    Fix: state the cadence in DEC-03 and PH-02.

15. [useful] security - RFIND-15 - `chg-GH-489-contract.yaml#goal.scope`
    Gap: TDR-0090 D9 requires the client identity on every gating write and a declared refusal for an unknown identity; the contract omits it, and NG-05 forbids the record kind it might need.
    Target: contract.
    Fix: state the mechanism (for example a telemetry sidecar, not a new record kind) or an explicit deferral with the TDR clause.

16. [useful] fact - RFIND-16 - `doc/decisions/TDR-0090-resident-state-service-architecture.md`
    Gap: the record reads `Proposed` with a null decision date and the register reads `Proposed` after GH-488 PR #499 merged. `goal.docs` names TDR-0090 but no phase updates it.
    Target: contract (and the decision record).
    Fix: record the owner acceptance (status, decision date, register row) or state why it stays Proposed; add it to PH-05 if it is to be amended.

17. [useful] contract - RFIND-17 - `chg-GH-489-contract.yaml#criteria.AC-10`
    Gap: "a read older than the retained history is refused" is undefined in an MVP with no retention (#487), and PROOF-10's own `notProven` concedes the retention case to #487; TC-10 can only test the `atSeq` boundary.
    Target: contract.
    Fix: narrow AC-10/PROOF-10 to the pinned-sequence and out-of-range refusals, and move the retention refusal to #487.

## Gate Result

NOT_READY. Eleven material findings stand. The PM must reopen `contract` (and the `security` route needs owner confirmation) and the author must revise the contract; this round earns a further round because it carried material findings. No finding targets `delivery`.

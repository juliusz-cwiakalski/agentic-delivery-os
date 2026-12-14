# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-531
Date: 2026-12-14
Pause Required: no

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Findings
1. [material|major] cross_artifact_consistency — `chg-GH-531-contract.yaml#AC-03/PROOF-03` vs `#API-4/DEC-02/PH-01-S03`
   Gap: AC-03 and PROOF-03 require `evidence recordCount` to equal the assembled (page-concatenated, prefix-filtered) count, while API-4, DEC-02 and PH-01-S03 require the client to preserve the pinned `evidence recordCount`. The delivered client returns `evidenceFor(identity, snapshot?.records ?? 0)` (`packages/core/src/state/service/client.ts:486`), i.e. the whole shard's record total, not the filtered/assembled count (the file path likewise returns whole-store verified evidence at `packages/core/src/state/index.ts:1563-1566`). Left unresolved, the coder either changes delivered evidence semantics against API-4/DEC-02 or cannot satisfy the required PROOF-03 predicate.
   Suggested remediation target: contract
   Suggested fix: Make AC-03, PROOF-03, API-4, DEC-02 and PH-01-S03 agree on one `evidence recordCount` definition for prefixed paged reads (preserve the delivered shard total, or explicitly require and justify the assembled count) and align the TC-03 assertion with it.
2. [useful|minor] contract — `chg-GH-531-contract.yaml#AC-05/PROOF-05/TC-05` vs `#DEC-03`
   Gap: AC-05, PROOF-05 and TC-05 say the refusal echoes the request's `requestId` for both an unencodable response and an oversize declared-length frame; a frame that fails to decode carries no request id. DEC-03 defines `lastRequestId + 1` for a request that failed to decode, matching the delivered receive path (`packages/core/src/state/service/server.ts:684-718`).
   Suggested remediation target: contract
   Suggested fix: State the synthesized `lastRequestId + 1` id for undecodable/oversize-declared frames and reserve "echoed requestId" for a decoded request's response encode failure.
3. [useful|minor] contract — `chg-GH-531-contract.yaml#DEC-04/API-6/PH-02-S02`
   Gap: The contract says `appendLedger` in `packages/core/src/app/dispatch-ledger.ts` passes `store.readRecords(spec.keyPrefix)`, but its signature is `appendLedger(store, fenceToken, kind, recordKey, payload, immutable)` with no `spec`, and it calls unfiltered `store.readRecords()` at lines 278 and 314. The eight exported append call sites (lines 358, 392, 464, 633, 725, 861, 939, 1157) must supply a prefix or the helper must derive it by kind.
   Suggested remediation target: contract
   Suggested fix: Correct DEC-04/API-6/PH-02-S02 to say the dispatch-ledger append helper gains or derives the family key prefix for both its before and after reads.
4. [useful|minor] contract — `chg-GH-531-contract.yaml#API-1/API-2/declared-constants`
   Gap: API-1 requires `frame-malformed` parse refusal for malformed `cursor`/`limit`, but no AC/PROOF/TC obligation exercises malformed field rejection. API-2 and declared-constants also leave cursor-only requests (absent `limit`, making `min(limit, 1,000)` undefined) and non-numeric opaque cursor tokens unspecified.
   Suggested remediation target: contract
   Suggested fix: Define the default limit for cursor-only requests and the refusal for an invalid cursor token, and add a TC/PROOF case for malformed `cursor`/`limit` parse rejection.

## Reproduction Log
- Ticket: `GITHUB_TOKEN=$(gh auth token) gh issue view 531 --repo juliusz-cwiakalski/agentic-delivery-os --json number,title,state,body,labels,milestone` — read title, three root causes and four acceptance criteria; matches contract AC-01..AC-07 intent. `jaiship context bundle` omitted the ticket (`tracker read was not supplied`), so the tracker was read directly via `gh`.
- Gate artifacts: `jaiship plan validate GH-531` → `verdict=valid artifact=yaml:chg-GH-531-contract.yaml tier=full readyForDevelopment=true`; `jaiship lint change GH-531` → pass (warnings only); `jaiship preflight GH-531` → `verdict=pass checks=7 misses=0`, `typed-block=skipped` (tracker not supplied); all seven cited bun test commands and `pnpm typecheck` exited 0 on base.
- Facts verified by code read: VFACT-01/02/03/04/05/06 constants, codec, server route/`encodeOrEmpty`, engine `readRecordsAt`, client `exchangeOnce`/`readRecords`, transport two-frame 10s/32MiB; VFACT-07/08/09/10/11 queue/dispatch/daemon unfiltered reads and prefix constants; VFACT-12/13 `.jaiship/config.yaml` allowlist and CI `ts-aggregate`; VFACT-14 spec pages; VFACT-15 suites exist; VFACT-16 inventories; VFACT-17 ticket body. `git diff b31990a8e..HEAD --name-only` shows only change-folder artifacts.
- Could not reproduce: the live ~30 s hang / `state.service.unavailable` on a >16 MiB resident store was not executed (no live resident service in this checkout and ticket-cited `jaiship queue` commands are outside `.jaiship/config.yaml` `commandPolicy.allow`); the mechanism is established from code reading (`server.ts:171-174` zero-byte encode failure, `server.ts:684-718` receive/processOne, `transport.ts:110-151,202-235` two-frame wait/10s timeout, `client.ts:196-238`).

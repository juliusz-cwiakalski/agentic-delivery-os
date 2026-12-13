---
id: TDR-0094
decision_type: tdr
status: Proposed
created: 2026-12-13
decision_date: null
last_updated: 2026-12-13
summary: "GH-520: a green full-tier gate outcome carries the product tree, merge-base and toolchain identities it was decided on and is reusable for a later head whose three identities are equal, appended as a fresh gate.outcome at the current head under an identity-scoped event key; the battery gains a declared fast tier beside the unchanged twenty-one-step chain, and each tier records under its own gate-set identity so a fast green can never be merge evidence; CI cancels superseded runs for one branch through one head-keyed concurrency group while never cancelling an integration ref. The capsule gate.outcome payload gains five optional provenance keys, no new kind, schema version or migration appears, and the merge guard stays tier-blind by construction. It is Proposed and the owner accepts it at the GH-520 pull-request review."
owners: ["Juliusz Ćwiąkalski"]
service: "delivery-os gate evidence, capsule, verify family, CI topology"
decision_scope: repo
review_date: null
ados_distribution: internal
business_impact: "One final head pays one gate battery instead of three or four: an evidence-only commit reuses a recorded green outcome in seconds instead of re-running a 35 to 115 minute chain, and a branch's superseded CI runs are cancelled rather than executed beside the newest one. The full tier stays the only evidence the merge candidate accepts, so the saving buys no weaker merge decision."
customer_impact: "An operator sees `verify gate-run` answer `mode=reuse` with the recorded head in `reusedFromSha` and the three identities it matched, or `mode=run` with the tier and its steps; a fast run is a fast answer and never a merge pass. GitHub shows one surviving run per branch head and no cancelled run on `main` or `main-tools`."
classification:
  domains: [delivery-lifecycle, gate-evidence, capsule, configuration, ci, efficiency]
  archetype: design
  environment: complicated
  rigor: R2
  reversibility: easy
  stakes: medium
  urgency: medium
  uncertainty: medium
  blast_radius: team
  recurrence: one-off
governance:
  driver: "@decision-advisor (GH-520 contract DEC-01 to DEC-08 and PH-05-S02 route this record here)"
  decider: "Juliusz Ćwiąkalski: human acceptance at the GH-520 pull-request review; AI does not accept this R2 record and grants no authority until then"
  contributors:
    - "@contract-author (the contract decisions, facts, proofs and phase order)"
    - "@readiness-reviewer (three pre-code rounds that named the identity-scoped key, the ref/ref_name namespace defect, the per-step bound, the evidence-path grammar and the tier-blind guard)"
    - "@coder (PH-01 to PH-04 implementation)"
    - "@doc-syncer (the reconciled pages in PH-05-S01)"
  reviewers:
    - "@reviewer"
    - "Human owner (GH-520 pull-request review)"
  performers:
    - "GH-520 PH-01 (provenance keys, step table, configuration branch), PH-02 (the product tree identity and its read port), PH-03 (the reuse decision, gate-run and the fast-tier script), PH-04 (the CI concurrency block and the topology pin)"
    - "@doc-syncer (the current-truth pages and the verify reference page, PH-05-S01)"
    - "@pm (orchestration and lifecycle state)"
  informed:
    - "Operators and adopters: what a reuse means, how a fast run differs from a merge pass, and which runs CI cancels"
    - "Future authors of a new gate step, a new tier, a new evidence exclusion or a new CI trigger"
ai_assistance:
  used: true
  roles: [repository-analyst, analyst, option-generator, record-writer]
  external_data_shared: false
  citations_verified: true
  human_decider: null
  reviewers: []
revisit_triggers:
  - "A reused outcome is observed to answer for a product change: the identity or its exclusion rule is reopened with the diff it admitted, never patched by widening the exclusion silently."
  - "The fast tier is measured over 300 s in total or a step over 120 s on the reference host: the tier's membership or its bound is re-decided, not restated as met."
  - "A fast-tier outcome is ever read as merge evidence, or a guard needs tier-specific code: the two gate-set identities are reopened, because they exist so no guard filters a tier."
  - "An evidence-only path that should reuse does not, or the identity moves for a commit confined to `.changeset/` or to a change's evidence artifacts: the exclusion list is reopened with that vector."
  - "A run on `refs/heads/main` or `refs/heads/main-tools` is cancelled, or a push run and a pull_request run of one branch do not share a group: the concurrency expression is reopened with the observed run ids."
  - "The authenticity of a recorded gate outcome by its own producer is proposed: that trust boundary is its own ticket and is not decided here."
links:
  related_changes: ["GH-520", "GH-424"]
  supersedes: []
  superseded_by: []
  spec:
    - "doc/spec/features/feature-capsule.md"
    - "doc/spec/features/feature-verify-gates.md"
    - "doc/spec/features/feature-config-layer.md"
    - "doc/spec/features/feature-quality-gates-and-pr.md"
    - "doc/spec/features/feature-workflow-family.md"
    - "doc/spec/features/feature-merge-verify-deploy.md"
    - "doc/spec/features/feature-monorepo-scaffold-toolchain.md"
    - "doc/spec/nonfunctional.md"
    - "doc/changes/2026-12/2026-12-13--GH-520--gate-outcome-reuse-fast-tier-ci-dedupe/chg-GH-520-contract.yaml"
  contracts:
    - "packages/core/src/contracts/capsule.ts"
    - "packages/core/src/contracts/gate-tier.ts"
    - "packages/core/src/contracts/product-tree.ts"
    - "packages/core/src/domain/gate-tier.ts"
    - "packages/core/src/domain/gate-reuse.ts"
    - "packages/core/src/domain/product-tree.ts"
    - "packages/core/src/app/gate-run.ts"
    - "packages/cli/src/commands/verify-gate-run.ts"
    - "scripts/gate/tier.ts"
    - "scripts/checks/ci-topology.ts"
    - ".github/workflows/ci.yml"
  diagrams: []
  decisions: ["TDR-0081", "TDR-0083"]
  experiments: []
  metrics: []
  roadmap_items: ["M6"]
---

# TDR-0094: Gate-Outcome Reuse on Three Identities, a Declared Fast Tier Beside the Unchanged Full Chain, and Head-Keyed CI Run Deduplication

> **Traceability.** Change GH-520 (milestone M6: Efficient change delivery), decisions DEC-01 to DEC-08: how a closed capsule payload carries the identity a gate outcome was decided on, when a recorded green outcome may be reused, what the fast and full tiers are and which gate set each records under, and how duplicate CI runs are removed without weakening a required check. The record is authored after the mechanisms are delivered and before PH-05's page reconciliation, so it states what the code enforces and what the pages must then describe. It is `Proposed`; `decision_date` stays null until the owner accepts it at the GH-520 pull-request review. The record decides; it delivers nothing.

## Context

The local `pnpm check` battery is one ordered twenty-one-step chain in `package.json`, run by `@runner` in the `gates` state. The ticket measures it at 35 to 115 minutes per run, and a delivery pays it for a head that differs from the last green one only by evidence: a note appended to the change's pm-notes, a measurement line, an events append, a changeset body. The capsule already records gate outcomes — `verify gates` appends a `gate.outcome` carrying `gateSet`, `headSha` and `gates`, keyed on the gate set and the head — but that key says nothing about the tree, so it cannot answer "is this head's product the same one that was green?"

The guard that decides whether the `gates` state may complete reads one fact, `gatesGreen`, as a gate verdict over the latest `delivery.merge.gates.v1` outcome. It reads no tier and no identity (`packages/cli/src/production.ts#gatesGreen`, VFACT-04). The capsule payload is closed: `CAPSULE_PAYLOAD_FIELDS` declares `gate.outcome` with `optional: []`, and an undeclared payload key is a refusal (`packages/core/src/contracts/capsule.ts`, `packages/core/src/domain/capsule.ts#payloadFieldViolations`, VFACT-01, VFACT-02). An outcome that needs new provenance therefore has to declare it in the same revision that writes it.

CI runs every `push` and `pull_request` trigger with no concurrency key (VFACT-09), so one branch's head can pay a push battery and a pull-request battery, and a superseded head keeps running beside its successor. The topology guard enforces an additions-only edit to `.github/workflows/ci.yml` (VFACT-07), so the shape of the fix is constrained before the fix is chosen.

**Why now.** The two costs are the same cost. A tree identity makes a re-run unnecessary; a branch-keyed concurrency group makes a duplicate run unnecessary; a fast tier makes the run that still has to happen short. All three are evidence decisions about one battery, and each is unsafe alone: reuse without an identity reuses a stale verdict, a fast tier without a separate gate set can satisfy the merge guard, and a concurrency group without an integration-ref exception can cancel the run a required check reads.

## Problem Framing (Clarified)

**The decision question.** How does a green gate outcome become honest, reusable evidence for a later head without weakening the merge decision, what exactly decides equality, and how are duplicate CI runs removed without cancelling a required run?

**What is happening now.** `verify gates` records the merge battery's verdicts; `gatesGreen` reads the latest merge-set outcome and nothing else; the capsule key is head-bound; the battery is one chain with no declared subset; and the workflow has no interaction control.

**Root cause versus symptom.** The symptom is a battery that reruns for an evidence commit. The cause is that a gate outcome records *that* a head was green, not *what* was green: the product tree, the base it was merged against, and the toolchain that ran it. The record's job is to name those three, define equality over them, and separate the tier that may stand as merge evidence from the tier that saves time.

**What this record does not reopen.** It does not re-decide the twenty-one-step chain, the changeset pre-check's position, the five merge gates, the `merge.gate-verification` record, the freshness envelope, the trigger set or the required jobs. It adds optional provenance to one existing payload, one declared tier, and one workflow interaction control.

## Constraints (Hard Requirements)

> **Table stakes:** no new capsule event kind, record kind, schema version or migration; no new workspace package or subpath; no new network, credential or egress surface; no trigger narrowing, no required check removed, no job or display name changed; no authority, permission, merge-policy or decision-policy change. Every alternative below keeps them, so they are not listed per constraint.

### C-1: The payload stays closed with exactly five optional provenance keys

- **Statement:** `gate.outcome` keeps its required `gateSet`, `headSha` and `gates` and gains exactly `tier`, `productTreeHash`, `baseTreeHash`, `toolchainHash` and `reusedFromSha` as optional keys. `tier` is `fast` or `full`; the three hashes are lower-case hex at the declared digest width; `reusedFromSha` is a full 40-character commit SHA. A payload carrying any other key is still refused as an undeclared payload key, and a delivered three-key payload validates unchanged.
- **Source:** AC (AC-07, DEC-01); delivered `packages/core/src/contracts/capsule.ts`; `packages/core/src/domain/capsule.ts#payloadFieldViolations`
- **Verification:** test (`tests/structure/capsule-contract.test.ts` and `tests/behaviour/preflight-pass.test.ts` assert exactly the five optional keys, refuse an undeclared key, and validate a delivered three-key payload)
- **Negotiable:** no

### C-2: The identity is the committed tree, and its exclusions are evidence-only

- **Statement:** The product tree identity is one sha256 over the committed tree entries, each contributing path, mode, type and blob SHA, at 64 lower-case hex characters. It excludes `.changeset/` and the change's evidence artifacts under `doc/changes/` — `chg-<ref>-pm-notes.yaml`, `chg-<ref>-open-items.yaml`, `chg-<ref>-handovers.yaml`, `events.jsonl`, `measurements.md`, `candidates/**` and `readiness-review/**` — and keeps `chg-<ref>-contract.yaml`. `verify.evidence-paths` may add prefixes, and only under the exclusion rule: a prefix is admissible only when no declared fast- or full-tier step reads a file under it in a way that can change that step's verdict.
- **Source:** AC (AC-06, AC-09, DEC-02, API-2); delivered `packages/core/src/contracts/product-tree.ts`; `packages/core/src/domain/gate-tier.ts#evidencePathViolations`
- **Verification:** test (`tests/structure/verify-gates-contract.test.ts` proves every AC-06 vector, the contract-in-identity rule and determinism; `tests/structure/config-contract.test.ts` proves every AC-09 refusal)
- **Negotiable:** no

### C-3: Reuse requires three equal identities and a clean tree, and writes at the current head

- **Statement:** Only a green full-tier outcome whose `productTreeHash`, `baseTreeHash` and `toolchainHash` all equal the current ones, with an empty `git status --porcelain`, is reusable. A reuse appends one `gate.outcome` at the current head under the recorded full-tier gate set, carrying the three hashes, `tier: full` and `reusedFromSha`. The event key is the gate set, the head and the three hashes, so a re-run at the same head with the same identities appends nothing and a moved base or toolchain at an unchanged head appends its own record. A fast-tier outcome is never accepted for a full-tier question.
- **Source:** AC (AC-01, AC-02, DEC-03, API-3, API-4); delivered `packages/core/src/domain/gate-reuse.ts#decideGateReuse`, `packages/core/src/app/gate-run.ts`
- **Verification:** test (`tests/structure/verify-gates-contract.test.ts` proves every invalidation vector and `tests/behaviour/verify-gates-surface.test.ts` plus `tests/behaviour/capsule-verify-producer.test.ts` prove one append, a no-append re-run, no step spawn, and a same-head base move recording its own outcome)
- **Negotiable:** no

### C-4: The fast tier is a declared subset with its own gate set and the full tier is unchanged

- **Statement:** The full tier is the delivered twenty-one-step `pnpm check` chain, unchanged, recorded under `delivery.merge.gates.v1`. The fast tier is ten ordered steps recorded under `delivery.gate.fast.v1`, every one naming a chain step or a declared refinement of one (`test-structure` refines `test`), including the structure and unit-contract suites, completing below 300 s in total with a 120 s per-step ceiling on the reference host. A fast-tier green is never merge evidence, and `gatesGreen` stays tier-blind by construction.
- **Source:** AC (AC-03, AC-05, DEC-04, DEC-05); delivered `packages/core/src/contracts/gate-tier.ts`; `.jaiship/config.yaml`; `package.json#check`
- **Verification:** test (`tests/gate/gate-wiring-invariants.test.ts` proves the ten-step plan, the subset and refinement relation, the input-path/exclusion mapping, and the unchanged twenty-one-step chain) + measurement (the reference-host run recorded in `measurements.md`)
- **Negotiable:** no

### C-5: One tier declaration, projected once, consumed by both surfaces

- **Statement:** One closed step table in core maps each identifier to one argv vector, its tier membership and its input paths; one pure projection turns `verify.tiers` into the ordered plan; `pnpm check:fast` and `verify gate-run` both consume that projection, and no caller-supplied token reaches argv. The configuration layer validates identifiers and values only; the subset, refinement and completeness relation against the aggregate chain is proven by the gate-wiring test that reads `package.json`.
- **Source:** AC (DEC-05, API-5); delivered `packages/core/src/domain/gate-tier.ts`, `scripts/gate/tier.ts`
- **Verification:** test (`tests/gate/gate-wiring-invariants.test.ts` asserts the script and the verb resolve the same plan and that `check:fast` adds no chain member)
- **Negotiable:** no

### C-6: One head-keyed concurrency group, no cancellation on an integration ref, no other change

- **Statement:** `ci.yml` declares one workflow-level concurrency block whose group is `${{ github.workflow }}-${{ github.head_ref || github.ref_name }}` and whose `cancel-in-progress` is false for `refs/heads/main` and `refs/heads/main-tools` and true otherwise. `head_ref` is the bare branch name on `pull_request` and empty on `push` while `ref` is fully qualified, so `ref_name` is what shares a group across both triggers. The triggers, all twenty-four jobs, their display names and their `pull_request` execution are unchanged, and `ci-topology` pins the group and the exception as additions.
- **Source:** AC (AC-04, DEC-06, DEC-07, API-6); delivered `.github/workflows/ci.yml`; `scripts/checks/ci-topology.ts#CONCURRENCY_GROUP`
- **Verification:** test (`tests/checks/ci-wiring.test.ts`, `tests/checks/ci-checks.test.ts` and `tests/structure/ci-topology-pin.test.ts` prove the expressions, one group per event type, the preserved display names, and the two refusals)
- **Negotiable:** no

## Decision Drivers

**Evidence-integrity drivers (ranked):**

1. **A reused outcome must be true for the tree it answers for.** Equality over the product tree, the merge base and the toolchain is the only claim a local read can verify.
2. **The merge candidate must keep needing a full-tier green.** The tier separation must hold by construction, not by a guard remembering to filter.
3. **A reuse must be a new record, never a rewrite.** The record has to be honest at the head it was decided on.

**Compatibility drivers:**

4. **The payload stays closed.** A key is declared before it is written; a delivered payload keeps parsing.
5. **The aggregate chain keeps its order and literals.** `pnpm check` is unchanged, so every existing pin and goldens hold.
6. **No delivered guard changes.** Two gate-set identities make the merge guard blind to tiers without editing it.

**Operational drivers:**

7. **One final head, one battery.** An evidence-only commit reuses in seconds; one branch pays one CI battery.
8. **A cancelled run is never a required one.** Integration refs are never cancelled; the survivor is always the newest run of the head's own branch.
9. **One definition, two surfaces.** The script and the verb cannot drift because they read one projection.
10. **Solo-maintainer cost.** One table, one declaration, one expression, one optional key set.

## Decision Rights (DACI)

- **Driver:** `@decision-advisor`, per GH-520 contract DEC-01 to DEC-08 and PH-05-S02.
- **Decider / Approver:** Juliusz Ćwiąkalski, human acceptance at the GH-520 pull-request review. The AI does not accept this record; `decision_date` stays null until that acceptance.
- **Contributors:** `@contract-author` (the decisions, facts and proofs); `@readiness-reviewer` (the three rounds that named the identity-scoped key, the `ref`/`ref_name` namespace defect, the per-step bound, the evidence-path grammar and the tier-blind guard); `@coder` (the delivered code); `@doc-syncer` (the pages).
- **Required reviewers:** `@reviewer`; the human owner at the GH-520 pull-request review. No `@decision-critic` pass is commissioned: this is an R2 record whose load-bearing facts are delivered code and a delivered contract, and the change's own structure, behaviour and gate-wiring suites read it.
- **Performers:** GH-520 PH-01 to PH-04; `@doc-syncer` reconciles the pages in PH-05-S01; `@pm` orchestrates.
- **Informed:** operators and adopters; future authors of a new step, tier, exclusion or trigger.

**Type and rigor note.** TDR. The question is how gate evidence, tiering and CI run identity relate in the delivered tooling. It is **R2**: it changes a public configuration shape, adds a command verb, and sets the reuse precedent every delivery inherits. It is **not R3**: it reverses by removing one declared tier, one verb and one optional key set; no record is rewritten and no migration is owed, because a payload without the new keys keeps parsing. `reversibility` is `easy` for that reason; `blast_radius` is `team` because it is inside the product's own evidence surfaces.

## Evidence, Assumptions & Unknowns

| Item | Label | Source | Impact if false | Confidence |
|------|-------|--------|-----------------|------------|
| The `gate.outcome` payload is closed and carries no optional key on the base. | FACT | `packages/core/src/contracts/capsule.ts#CAPSULE_PAYLOAD_FIELDS` (VFACT-01) | An undeclared key would be a damaged event, so the provenance keys would be impossible. | High |
| An undeclared payload key is refused by the delivered validator. | FACT | `packages/core/src/domain/capsule.ts#payloadFieldViolations` (VFACT-02) | The payload would already be open and no contract change would be owed. | High |
| The delivered event key is the gate set plus the head SHA, so a fresh outcome at one head under a moved base collides with the reused one. | FACT | `packages/core/src/domain/capsule.ts#capsuleGateEventKey` (VFACT-03) | An identity-scoped key would be unnecessary. | High |
| `gatesGreen` reads the latest `delivery.merge.gates.v1` outcome and no tier. | FACT | `packages/cli/src/production.ts#gatesGreen` (VFACT-04) | The tier separation would need guard code. | High |
| The aggregate chain is twenty-one ordered steps with the changeset pre-check immediately before `test`. | FACT | `package.json#check`; `tests/gate/gate-wiring-invariants.test.ts` (VFACT-10) | The full tier would not equal the chain and C-4 would be false. | High |
| The workflow declares no concurrency key and every job runs on both triggers. | FACT | `.github/workflows/ci.yml` (VFACT-09) | The dedupe would already exist or need trigger edits. | High |
| The topology guard enforces an additions-only `ci.yml` diff and pins the job sets and triggers. | FACT | `scripts/checks/ci-topology.ts` (VFACT-07) | The concurrency block could be replaced rather than added, and the pin could be relaxed. | High |
| A new `package.json` script may not be an alternate aggregate; `check:fast` is not one. | FACT | `scripts/checks/script-surface.ts#ALTERNATE_AGGREGATES` (VFACT-12) | The fast-tier script would contradict the script-surface invariant. | High |
| The reference host completes the fast tier in 122 461 ms with `test-structure` at 78 900 ms. | FACT | the change's `measurements.md`, 2026-12-13 run | A slower host could breach a bound, which reopens the bound rather than weakening it. | Medium-High |
| The three identities are a sufficient proxy for "the gate verdict would not change". | ASSUMPTION | the step table's declared input paths and the exclusion rule | A path read by a step but absent from its declared inputs would let a change reuse; the gate-wiring test maps every declared input against every exclusion. | Medium-High |
| The authenticity of a recorded outcome by its own producer is out of scope. | TO-CONFIRM | contract NG-08 | A hand-appended outcome is reusable exactly as a legitimate one; the trust boundary needs its own ticket. | - |
| No repository needs an evidence-only prefix beyond the built-ins. | TO-CONFIRM | contract OQ-02; `.jaiship/config.yaml` declares an empty list | An adopter with a generated evidence tree would declare `verify.evidence-paths` and pass the exclusion rule; the built-ins do not grow silently. | - |

The facts that carry this decision are read in the delivered contracts, domain modules, orchestration, workflow and guard. The sufficiency of the identity and the producer trust boundary are disclosed as an assumption and a `TO-CONFIRM`, not waived.

## Mental Models & Techniques Used

- **First principles:** what must be true for a recorded green outcome to answer for a later head? (i) the record names what was green; (ii) equality is defined over the things that decide the verdict; (iii) the reuse is recorded at the head it answers for; (iv) the tier that saves time is not the tier that authorises merge; (v) a duplicate run is removed without removing a required one. C-1 to C-6 are these five properties.
- **Inversion:** what makes reuse dangerous? A stale outcome answering a changed tree (answered by the identity), an evidence commit that cannot reuse (answered by the exclusions), a contract edit that reuses (answered by keeping the contract in the identity), a dirty tree reusing (answered by the clean-tree rule), and a fast green authorising merge (answered by the second gate set).
- **Second-order thinking:** reusing without recording at the current head looks cheaper, but `gatesGreen` reads the latest outcome and the key is head-bound, so the guard would read an older head's green while the working head is a different tree; appending the reuse at the current head keeps the guard's read and the record's claim the same. Recording the fast tier under the merge gate set looks simpler, but then the merge guard accepts a ten-step run for a twenty-one-step decision.
- **Systems thinking:** the identity read, the exclusion rule, the step table's input paths, the decision, the append and the guard are one chain. A gap anywhere returns either a reused false green or a reuse that never applies.
- **Opportunity cost:** the identity costs one bounded tree read and one merged-base read per gate-run; the alternative is a battery per evidence commit. The second gate set costs one constant; the alternative is guard code that must remember a tier.
- **KISS and least mechanism:** one key set, one identity, one decision, one table, one expression. The record reuses the delivered event kind, the delivered guard, the delivered chain and the delivered job set.
- **Reversibility:** every element reverses independently — remove the tier declaration, stop reusing, or drop the concurrency block — and no written record becomes unreadable.

## Alternatives Considered

Three axes are in play: how an outcome carries what it was decided on (C-1, C-3); how a fast answer is separated from the merge decision (C-4); and how duplicate CI runs are removed under an additions-only rule (C-6). C-2 and C-5 are not axes: an identity over the committed tree and one projected definition are the only shapes that make the first and the third axis verifiable.

### Per-Alternative Constraint-Compliance Evaluation

Legend: ✅ passes · ❌ fails. Every constraint is `negotiable: no`, so no driver score rescues a failing option.

| | C-1 closed payload | C-2 evidence-only identity | C-3 honest reuse | C-4 tier separation | C-5 one projection | C-6 dedupe without weakening |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| ALT-0 reuse on the delivered head-bound key | ✅ | ✅ | ❌ | ✅ | ✅ | ✅ |
| ALT-1 a new event kind for gate provenance | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ |
| ALT-2 record the fast tier under the merge gate set | ✅ | ✅ | ✅ | ❌ | ✅ | ✅ |
| ALT-3 selected: five optional keys, an identity-scoped key, two gate sets, one head-keyed group | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

### Alternative 0: Reuse on the Delivered Head-Bound Key

- **Eligibility:** Not eligible (fails C-3).
- **Summary:** Reuse whenever the delivered outcome is green and the head is unchanged, and never reuse for a later head.
- **Constraint compliance:** Fails C-3: the delivered key is the gate set plus the head, so a later head cannot carry the reuse record, and at the same head a moved base cannot record its own outcome beside the reused one.
- **Driver fit:** Serves 4, 5 and 6; fails 1, 3 and 7.
- **Pros:** No new key, no new payload, no new identity.
- **Cons:** An evidence-only commit still pays the battery, which is the cost the ticket exists to remove; the "head unchanged" condition never holds when a commit is what starts the run.
- **Residual risk:** The ticket's cost stays.
- **Why rejected:** It fails the reuse property the change is built on.

### Alternative 1: A New Event Kind for Gate Provenance

- **Eligibility:** Not eligible (fails C-1).
- **Summary:** Leave `gate.outcome` closed and add a `gate.provenance` event kind that names the identity of a recorded outcome.
- **Constraint compliance:** Fails C-1: a new kind is a kind-set change, a schema-version change and a migration story for every delivered capsule, and the count of fifteen kinds and seven writers moves.
- **Driver fit:** Serves 1 and 3; fails 4, 6 and 10.
- **Pros:** The delivered payload is untouched.
- **Cons:** A provenance record and its outcome can disagree, an older binary cannot read the new kind, and every reader learns a second kind for one fact.
- **Residual risk:** Two records that must agree and no single writer that guarantees it.
- **Why rejected:** It buys a closed payload at the price of a kind set, a schema version and a migration.

### Alternative 2: Record the Fast Tier Under the Merge Gate Set

- **Eligibility:** Not eligible (fails C-4).
- **Summary:** One gate set for both tiers; the guard filters by `tier`.
- **Constraint compliance:** Fails C-4: `gatesGreen` reads no tier (VFACT-04), so a fast green would satisfy the merge guard unless guard code learns to filter, which is the code change the separation exists to avoid.
- **Driver fit:** Serves 4 and 9; fails 2, 6 and 8.
- **Pros:** One gate-set identity to reason about.
- **Cons:** The merge decision depends on a guard remembering a tier, and any future reader of the merge set inherits the same obligation.
- **Residual risk:** A fast green consumed as merge evidence, silently.
- **Why rejected:** It makes the merge decision depend on a filter rather than on identity.

### Alternative 3: Selected: Five Optional Keys, an Identity-Scoped Key, Two Gate Sets and One Head-Keyed Group

- **Eligibility:** Eligible (passes C-1 to C-6).
- **Summary:** Declare `tier`, `productTreeHash`, `baseTreeHash`, `toolchainHash` and `reusedFromSha` optional on the delivered payload. Decide equality over the committed-tree identity, the merge-base identity and the toolchain identity, with evidence-only exclusions and a clean tree. Append the reuse at the current head under the gate set, the head and the three hashes. Declare two tiers under two gate-set identities, projected once from one table and one configuration branch. Add one head-keyed concurrency group that never cancels an integration ref.
- **Constraint compliance:** C-1 by declaring exactly the five keys; C-2 by the committed-tree identity and the exclusion rule; C-3 by three equal identities, a clean tree and the identity-scoped key; C-4 by two gate-set identities; C-5 by one table and one projection; C-6 by the head-keyed group and the integration-ref exception.
- **Driver fit:** Best on 1, 2, 3, 4, 5, 6, 7, 8 and 10; strong on 9.
- **Pros:** An evidence-only commit reuses in seconds with verifiable provenance; a fast answer cannot authorise merge; the aggregate chain and the job set are untouched; a branch pays one CI battery and no integration run is cancelled.
- **Cons:** A recorded outcome authenticates nothing beyond its own claim (NG-08); the exclusions are a maintained list; a host slower than the measured one reopens the fast-tier bound.
- **Why chosen:** It is the only alternative that keeps the delivered payload, chain, guard and job set while making a reuse honest and a fast answer clearly weaker than a merge pass.

## Decision

- **Recommendation:** Adopt **ALT-3**. A green full-tier outcome carries the product tree, merge-base and toolchain identities it was decided on, is reusable only when those three equal the current ones with a clean tree, and is recorded as a fresh `gate.outcome` at the current head under an identity-scoped key. The battery gains a declared fast tier under its own gate-set identity beside the unchanged full chain. CI cancels a superseded run of one branch through one head-keyed group and never cancels an integration ref.
- **Authorized Decision (pending human acceptance):** The owner accepts or rejects this record at the GH-520 pull-request review; `decision_date` stays null until then and the record stays `Proposed`. The record decides; the delivery implements and the pages restate.
- **Decider:** Juliusz Ćwiąkalski.
- **Conditions for revisit:** See `revisit_triggers`; the first post-implementation retrospective confirms that an evidence-only commit reuses, that a product edit runs, that a fast-tier outcome never satisfies the guard, and that no integration-ref run is cancelled.

### D-1: The provenance contract: five optional keys on a closed payload

**The rule, stated in one place.**

1. **Required keys stay required.** `gateSet`, `headSha` and `gates` are unchanged in name, meaning and validation.
2. **Exactly five optional keys are declared.** `tier` (`fast` or `full`), `productTreeHash`, `baseTreeHash` and `toolchainHash` (lower-case hex at the declared digest width) and `reusedFromSha` (a full 40-character commit SHA). No other key is declared.
3. **The payload stays closed.** A key outside the required-plus-optional set is still an undeclared payload key; the five keys are declared in the same revision that writes them.
4. **A delivered payload keeps parsing.** A payload with only the three required keys validates unchanged under the delivered event key.
5. **The event key follows the payload.** The key is the gate set and the head when no provenance key is present, and the gate set, the head and the three hashes when they are present.

**Why declare rather than extend the validator.** The payload's closure is the property that makes a damaged event detectable (VFACT-02). Declaring the keys keeps that property; relaxing the validator to admit unknown keys would make every future payload defect a silent acceptance.

### D-2: The identity: what decides equality, and what it deliberately ignores

**The three identities.**

1. **Product tree.** One sha256 over `git ls-tree -r` entries at the head, each contributing mode, type, blob SHA and path. It covers every product, test, script, agent, configuration, workflow and lockfile path in one bounded read, and it is deterministic for a given tree.
2. **Merge base.** The same digest at the merge base of the declared integration base, so a base that moved changes the answer even when the head's tree did not.
3. **Toolchain.** A digest over the declared pins: the Bun version pin, the `packageManager` field and the lockfile digest.

**What it excludes, and why each exclusion is safe.** `.changeset/` is excluded because no step opens a changeset body and the changeset pre-check's verdict is monotone under a change confined to it. The change's own evidence artifacts are excluded because no step reads a pm-notes, an open-items file, a handover, an events stream, a measurement, a candidate or a review artifact in a way that changes a verdict. The change's `chg-<ref>-contract.yaml` is deliberately *kept*: the `surface-map` step reads the contract, so a blanket `doc/changes/` exclusion would let a contract edit reuse a stale surface-map verdict.

**Why a per-step ceiling and a whole-tier bound were both stated.** A per-step ceiling alone does not bound a tier of ten steps, so the contract states both: no step above 120 s and no tier above 300 s. The measurement is the evidence, and a miss re-decides the bound.

**Why the clean-tree rule, and why it is `git status --porcelain`.** An untracked or modified file is not in the committed-tree identity, so reuse over a dirty tree could answer for content no commit records. `git status --porcelain` (ignored files included in neither side) is the delivered definition of "clean", and it is stated rather than implied.

### D-3: The reuse rule and the identity-scoped key

**The rule.**

1. **Only a green full-tier outcome is a candidate.** A fast-tier outcome answers `fast-tier-outcome-never-full` for a full-tier question, and `fast-tier-not-reusable` when the request itself is fast.
2. **All three identities must be equal.** A mismatch answers `product-tree-mismatch`, `base-tree-mismatch` or `toolchain-mismatch`; a dirty tree answers `dirty-tree`; no recorded outcome answers `no-recorded-outcome`; a recorded outcome that is not green answers `no-green-full-tier-outcome`.
3. **The reuse is a new record at the current head.** It carries the recorded gate entries, the three hashes, `tier: full` and `reusedFromSha` naming the recorded head.
4. **The key makes a re-run a no-op and a base move a record.** The key is the gate set, the head and the three hashes, so a re-run with the same head and identities appends nothing, while a same-head run with a different base or toolchain identity appends its own outcome rather than colliding.
5. **A mismatch runs the declared tier.** The run appends one outcome under the tier's gate set with its own three identities.

**Why the identity-scoped key rather than the delivered head-bound key.** The delivered key cannot record a fresh outcome at an unchanged head (VFACT-03), so a base or toolchain move would either overwrite nothing (leaving a stale green live) or be refused. The identity-scoped key records both a genuine re-run and a reuse, and it keeps the delivered derivation for a payload that carries no provenance.

**Why the reuse is appended rather than inherited.** The guard reads the latest merge-set outcome and the capsule is append-only, so the honest way to make a later head carry a green is a new record at that head. Appending keeps the guard's read and the record's claim identical.

### D-4: The two tiers, their gate sets and the CI posture

**Tiers and gate sets.**

| Tier | Membership | Gate set | Merge evidence |
|---|---|---|---|
| `full` | The delivered twenty-one-step chain, unchanged | `delivery.merge.gates.v1` | Yes, and the only such evidence |
| `fast` | Ten ordered steps, `test-structure` refining `test` | `delivery.gate.fast.v1` | No; outside every merge read |

The separation is by identity rather than by a guard filter: `gatesGreen` reads `delivery.merge.gates.v1`, and a fast outcome is not in that set, so no guard code changes and no future reader of the merge set can mistake a fast run for a full one.

**The CI posture and its safety argument.** The concurrency group is `${{ github.workflow }}-${{ github.head_ref || github.ref_name }}`. On `pull_request` the run's `head_ref` is the bare branch name and on `push` it is empty, so `ref_name` is the field that makes both triggers of one branch resolve to one identical group; `ref` is fully qualified and would not. A newer head of the branch supersedes the older run in that group. `cancel-in-progress` is false exactly for `refs/heads/main` and `refs/heads/main-tools`, so no run whose checks branch protection reads is cancelled. Because the group is keyed on the head's own branch, a different branch or pull request never shares it, and the surviving run of a group is always the newest run of that head's own branch. No trigger is narrowed and no job is removed, renamed or reordered, so the required contexts stay attached to the newest run of their own branch.

**Out of scope.**

- The authenticity of a recorded outcome by its own producer (NG-08): a hand-appended outcome is reusable exactly as a legitimate one, and that trust boundary needs its own ticket.
- The chain's membership, order and literals; the five merge gates; the `merge.gate-verification` record and the freshness envelope; the triggers, jobs and display names.
- Any new event kind, record kind, schema version, package, subpath, network or credential surface.
- This record decides; it delivers nothing. The code landed in PH-01 to PH-04, and the pages are PH-05-S01's.

### Constraint Compliance Attestation

The chosen alternative (ALT-3) satisfies every constraint C-1 to C-6. No accepted-risk exception is taken and no constraint is knowingly violated.

| Constraint | Attestation |
|---|---|
| C-1 | Exactly the five optional keys are declared; the payload stays closed; a delivered three-key payload validates unchanged. |
| C-2 | The identity is the committed tree with evidence-only exclusions that keep the change's contract; `verify.evidence-paths` admits a prefix only under the exclusion rule. |
| C-3 | Reuse needs three equal identities and a clean tree; the reuse is appended at the current head under the identity-scoped key; a same-head base move records its own outcome; a fast outcome never answers a full question. |
| C-4 | The full tier is the unchanged chain under `delivery.merge.gates.v1`; the fast tier is ten declared steps under `delivery.gate.fast.v1`; a fast green is never merge evidence. |
| C-5 | One step table, one projection, two consumers; no caller token reaches argv; the relation to the chain is proven by the wiring test. |
| C-6 | One head-keyed group; no cancellation on `refs/heads/main` or `refs/heads/main-tools`; no trigger, job or display-name change; the guard pins both additions. |

## Trade-offs & Consequences

### Positive Outcomes

- An evidence-only commit reuses a green outcome in seconds with verifiable provenance, and the record says which head it came from.
- A fast run answers in about two minutes and can never be mistaken for a merge pass, because the two tiers record under different gate-set identities.
- One branch's head pays one CI battery, and no integration-ref run is cancelled.
- The delivered payload, event kind, aggregate chain, job set, guard and merge policy are unchanged.
- The script and the verb cannot drift, because both consume one projection of one declaration.
- A moved base or toolchain at an unchanged head records its own outcome instead of inheriting a stale green.

### Negative Outcomes

- A recorded outcome authenticates nothing beyond its own claim; a hand-appended outcome is reusable exactly as a legitimate one until the trust boundary gets its own ticket.
- The exclusion list is maintained data: a step that begins reading an excluded path would let a change reuse, and only the gate-wiring test's input-path mapping guards it.
- The fast tier is bounded on one reference host; a slower host reopens the bound rather than weakening it.
- The concurrency posture is only observable on live GitHub runs; the guard and the vectors prove the expressions, not the scheduler's behaviour.
- A push run and the pull-request run of a branch share a group, so a fast succession of pushes can cancel a run whose checks a reviewer had started reading.

### Unresolved Questions

- [ ] What does the reference host sustain per fast-tier step under normal (uncontended) load, and does the recorded distribution hold there? (owner: the first post-merge measurement; the bound stands until re-decided)
- [ ] Does any adopter need an evidence-only prefix beyond the built-ins? (owner: contract OQ-02; a declaration must pass the exclusion rule and takes its own decision)
- [ ] Should reuse carry an age bound as well as an identity bound? (owner: this record's answer is no; the three identities decide, and a pin change or a base move invalidates)
- [ ] What authenticates a recorded gate outcome against its own producer? (owner: NG-08; a separate ticket, not this record)

## Implementation Plan

This record is GH-520's DEC-01 to DEC-08 decision, so its implementation is that change's own delivery, and the record is landed by the step that reconciles it.

1. **Delivered: provenance, the table and the configuration branch (PH-01).** The five optional keys, the closed step table with input paths and tier membership, the pure projection, the configuration branch with `verify.tiers` and `verify.evidence-paths` and their refusals, and the declared tiers in `.jaiship/config.yaml`. **Exit:** the payload declares exactly the five keys, an unknown step or an illegal prefix is refused, and the projection yields both plans.
2. **Delivered: the identity and its read port (PH-02).** The product tree, merge-base and toolchain identities, the exclusion rule, and one injected bounded tree read. **Exit:** every AC-06 vector holds and the digest is deterministic.
3. **Delivered: the decision, gate-run and the fast-tier script (PH-03).** The pure reuse decision, the orchestration, `verify gate-run` with its grammar and help entry, `check:fast` over the same projection, and the reference-host measurement. **Exit:** an evidence-only head reuses with no step spawn, a re-run appends nothing, and the fast plan is a subset or declared refinement of the chain.
4. **Delivered: the CI dedupe and its pin (PH-04).** The concurrency block and the topology guard's two additions. **Exit:** one group per event type, no integration-ref cancellation, and all twenty-four jobs keep their display name and `pull_request` execution.
5. **This step (PH-05): the pages, the record and the release.** The eight reconciled pages, the verify reference page, this record with its index and register rows, and the minor changeset. **Exit:** the current-truth, distribution and aggregate gates are green and no page contradicts the rule.

**Rollout guardrails.** No phase rewrites a recorded outcome; a reuse is a new append. No phase moves an existing record. No phase narrows a trigger or removes a job. Documentation is reconciled by PH-05, not by this decision.

## Verification Criteria

- **Metric: the payload's declared key set.** Measurement point: `CAPSULE_PAYLOAD_FIELDS` and the payload validator. Method: the capsule-contract and preflight suites assert exactly the five optional keys, refuse an undeclared key, and validate a delivered three-key payload. Window: PH-01 and the pull-request review. Owner: `@reviewer`.
- **Metric: the identity moves exactly for product classes.** Measurement point: the identity over each AC-06 vector. Method: the verify-gates contract suite proves every vector, the contract-in-identity rule and determinism. Window: PH-02. Owner: GH-520.
- **Metric: reuse is honest and idempotent.** Measurement point: the decision and the gate-run append. Method: the structure and behaviour suites prove reuse only on three equal identities with a clean tree, one append at the current head, no append on a same-head re-run, no step spawn on reuse, and a same-head base move recording its own outcome. Window: PH-03. Owner: GH-520.
- **Metric: the tiers are separated and bounded.** Measurement point: the projected plans, the two gate-set constants and the reference-host measurement. Method: the gate-wiring suite proves the ten-step plan, its subset or refinement relation and the unchanged chain; the measurement records 122.46 s whole-tier and 78.90 s worst step. Window: PH-03. Owner: GH-520 and `@doc-syncer`.
- **Metric: one group per branch and no integration cancellation.** Measurement point: the parsed workflow concurrency expressions and the guard's verdicts. Method: the CI wiring, CI checks and topology-pin suites prove the expressions, one group per event type, the preserved display names and the two refusals. Window: PH-04. Owner: GH-520.
- **Metric: the record, the index and the register agree.** Measurement point: this record, `00-index.md` and `00-register.md`. Method: the current-truth suite asserts the record is indexed and registered and that the pages state the rule; every delivered decision is byte-unchanged. Window: PH-05. Owner: `@doc-syncer`.

## Confidence Rating

**High on the delivered facts and the separation; medium on the identity's sufficiency as a proxy for an unchanged verdict and on the fast-tier bound's portability.** The payload, the event key, the guard, the chain, the workflow and the guard are read in code, and the contract pins them as verified facts, so the problem, the constraints and the chosen shape are high confidence. The identity is a proxy: it is exactly as good as the step table's declared input paths plus the exclusion rule, which is why the wiring test maps every declared input against every exclusion. The fast-tier bound is one reference-host measurement, and the producer trust boundary is explicitly out of scope. AI-generated confidence is not evidence; the code, the tests and the recorded measurement are.

## References

- GitHub issue #520: the ticket, its acceptance list and its classification.
- [Change contract](../changes/2026-12/2026-12-13--GH-520--gate-outcome-reuse-fast-tier-ci-dedupe/chg-GH-520-contract.yaml): DEC-01 to DEC-08, AC-01 to AC-09, PROOF-01 to PROOF-09, PH-01 to PH-05.
- [Reference-host measurement](../changes/2026-12/2026-12-13--GH-520--gate-outcome-reuse-fast-tier-ci-dedupe/measurements.md): the ten-step run, its per-step durations and the command that produced them.
- [Change Capsule](../spec/features/feature-capsule.md): the `gate.outcome` payload table, the five optional provenance keys and the identity-scoped event key.
- [Verify Gates](../spec/features/feature-verify-gates.md): the tiers, the identity, the reuse rule and `verify gate-run`.
- [Configuration Layer](../spec/features/feature-config-layer.md): the `verify.tiers` and `verify.evidence-paths` branch with its refusals.
- [Monorepo Scaffold and Toolchain](../spec/features/feature-monorepo-scaffold-toolchain.md): the CI jobs, the topology guard and the pinned concurrency facts.
- [Merge and Verify Deploy](../spec/features/feature-merge-verify-deploy.md): the gate-verification record, the freshness envelope and the full-tier-only merge evidence.
- [TDR-0081](TDR-0081-gate-battery-duration-and-affected-selection.md): the gate battery's duration and affected-selection design this record's tiers sit beside.
- [TDR-0083](TDR-0083-release-gate-docs-only-boundary-by-changed-paths.md): the documentation-only boundary that decides which deliveries owe a changeset.

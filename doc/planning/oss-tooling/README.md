---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/doc/planning/oss-tooling/README.md
---
# OSS tooling planning

Planning documents for the open-source tooling: a TypeScript CLI plus MCP
server plus opencode-native surface over one shared typed core. The accepted
structure decision is [ADR-0003](../../decisions/ADR-0003-oss-monorepo-structure.md)
(six packages, pnpm + Bun, layered configuration, wrapper-based strangler
migration). The working name is `ados` until the naming freeze; everything
name-derived comes from the single branding constant.

## Documents

| Document | Content |
|---|---|
| [roadmap.md](roadmap.md) | Milestones M0-M4, principles, exit criteria (OSS track only) |
| [backlog.md](backlog.md) | The story backlog per milestone; the unit of delivery |
| [backlog-ranking.md](backlog-ranking.md) | Stories top to bottom in suggested delivery order, with dependencies and ranking rationale |
| [cli-command-registry.md](cli-command-registry.md) | The `ados(1)` man page v1 (locked) and the command registry with delivery and extension stories |
| [operator-requirements-2026-11.md](operator-requirements-2026-11.md) | Recorded production-operator input behind the M1 delivery-engine redefinition (sanitized; R1-R12, hard constraints, acceptance criteria, evidence appendix) |
| [milestones/](milestones/README.md) | Per-milestone outcome packs for review: architecture (C4), journeys, command man page, and command contracts as they will exist at milestone end (M0 backfill: architecture only) |
| [measurement-baseline.yaml](measurement-baseline.yaml) | Committed bash-era measurement baseline log: the canonical data for M2-S6 comparison (schema version 1; four `MET-` metric IDs) |
| [user-journeys.md](user-journeys.md) | How the CEO agent and other agents use the commands: the change lifecycle and multi-repository coordination |
| [status.md](status.md) | Milestone status snapshots: story delivery state, exit-criteria progress, recorded amendments |
| [delivery-master-plan.md](delivery-master-plan.md) | The order of record for every pending ticket of M3 to M7 (second edition, 2026-12-18): the measured limits, the lane ladder, two streams, four lines, a pool taken by one rule, the surface check, the amendments, and the kickoff and resume prompt |

Design-level intentions that mature into decision records and stories are
collected separately in [../concepts/README.md](../concepts/README.md):
adapter and harness seams, telemetry, model profiles, policy as code, the
agent memory model, retrospectives, delivery autonomy, and parked
infrastructure concepts (containerized delivery, credential sidecar,
external-research isolation, inter-agent communication, parallel
delivery). Parked concepts shape design seams without adding scheduled
work; each names what current stories must not foreclose.

## Status

Living planning documents, reconciled by the delivery process as milestones
land: story delivery updates the backlog rows, delivered primitives
graduate in the catalogue, and the roadmap is re-baselined after each
milestone retrospective. Changes to these documents flow through pull
requests on the tooling branch.

## Constraints honored by everything here

- Open source only in committed files; local telemetry is exportable by
  design, but no hosted capability gates local function.
- Working name `ados` protected by the branding seam; publication stays
  blocked until the naming freeze.
- The bash delivery stack keeps running until each replacement passes
  parity; removal happens at the very last stage with deprecation notices.
- Delivery of this repo itself flows through the 11-phase lifecycle on the
  `main-tools` branch.

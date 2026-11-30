---
ados_distribution: redistributable
---

# Memory Doctor Checklist Template

Template for the manual memory-health checklist installed into a bootstrapped repository. Documentation only: it prescribes an audit cadence and performs nothing — no script, gate, or automation ships with it. A repository whose gates run the memory invariant gets these areas checked mechanically; otherwise this checklist is the audit path. The memory invariant is a repository check of the delivery repository; the bootstrap template set installs this checklist, not the invariant.

## Cadence

Run the audit per retro (after each retrospective) or on a periodic cadence the repository fixes (for example monthly). Findings are fixed or filed as retro notes.

## The six audit areas

1. **Index coverage.** Every record in the tree has an index row (`.ai/memory/README.md`), and the index claims no coverage it lacks.
2. **Budget caps.** Agent entry points at or under 150 lines; the memory index at or under 200; the `AGENTS.md` memory section around 200 lines or fewer; oversized files split into topic files with one-line pointers left behind.
3. **Dangling references.** Every pointer — index rows, record links, replacement links — resolves to an existing file or entry.
4. **Contradictions.** No two records give conflicting guidance; conflicts resolve by evidence and current repo or spec truth, with the losing record superseded, never rewritten.
5. **Derivable content.** Nothing is stored that the repository or a single git or repo command answers; derivable entries are pruned with a recorded reason.
6. **Secret-pattern scan.** No secrets, tokens, credentials, or private identifiers in any memory location; scan for credential patterns before promoting or indexing anything.

## Rules of engagement

- The audit reads; it does not modify shared surfaces directly. Fixes route through the promotion path (consolidation-owned) or the owning agent's own folder.
- Record the audit outcome as a retro note (append-only, dated, evidence-linked).

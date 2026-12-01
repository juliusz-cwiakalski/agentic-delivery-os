# Identifier-register fixtures (GH-441)

Committed case definitions for `tests/checks/id-prefix-register.test.ts` and
`tests/checks/id-prefix-register-mutants.test.ts`. Nothing here is named
`*.test.ts`, so Bun never discovers it as a suite. The mutation suites copy a
fixture into a temporary workspace and never mutate the live repository.

- `register-excerpt.yaml` — a minimal, schema-valid register (`id-prefix-register.v1`)
  used as the independent base for the added-row and contracts-seam cases.
- `scanned-valid.md` — identifiers that are valid against the live register.
- `scanned-defects.md` — one planted grammar, width or case defect per line as
  `<token> | <expected clue>`; TC-IDREG-010 reads it as its table-driven input.
- `scanned-exempt.md` — one token per declared exemption kind.
- `scanned-unregistered.md` — an unregistered prefix next to an accounted one.

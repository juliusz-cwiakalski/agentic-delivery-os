/**
 * GH-604 planted negative-control source for the conformance fixture guard
 * (AC-01, DEC-04, PROOF-01). The source text is never executed: the guard
 * parses it with the TypeScript AST and must report its direct ledger write.
 */
export const PLANTED_LEDGER_WRITE_SOURCE = [
  'import { writeFileSync } from "node:fs";',
  'import { join } from "node:path";',
  "",
  "export const plantLedgerWrite = (root: string): void => {",
  '  writeFileSync(join(root, "ledger.default.jsonl"), "");',
  "};",
].join("\n");

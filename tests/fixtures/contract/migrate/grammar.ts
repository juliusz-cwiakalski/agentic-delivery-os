/**
 * The injected register grammar value the identifier suites allocate against.
 *
 * This is test data, never the live register: the live register is read once per
 * composition by `packages/cli/src/production.ts`, and the pure allocator only
 * ever sees this injected value (DEC-17).
 */
import type { ChangeRegisterGrammar } from "../../../packages/core/src/contracts/index";

export const GRAMMAR: ChangeRegisterGrammar = {
  schemaVersion: "id-prefix-register.v1",
  separator: "-",
  prefixPattern: "^[A-Z][A-Z0-9_]*$",
  segmentPattern: "^[A-Z][A-Z0-9_]*$",
  numericPattern: "^[0-9]+$",
  casePolicy: "uppercase",
  rows: [
    {
      prefix: "AC",
      bodyStyle: "numeric",
      widths: [1, 2],
      allocationWidth: 2,
      scoped: false,
      homes: [{ scope: "change-local", allocator: "the contract's criteria section" }],
    },
    {
      prefix: "PH",
      bodyStyle: "numeric",
      widths: [1, 2],
      allocationWidth: 2,
      scoped: true,
      homes: [{ scope: "change-local", allocator: "the contract's work section" }],
    },
    {
      prefix: "VFACT",
      bodyStyle: "numeric",
      widths: [1, 2],
      allocationWidth: 2,
      scoped: false,
      homes: [{ scope: "change-local", allocator: "the contract's facts section" }],
    },
    {
      prefix: "RFIND",
      bodyStyle: "numeric",
      widths: [1, 2],
      allocationWidth: 2,
      scoped: false,
      homes: [{ scope: "change-local", allocator: "the tool alone" }],
    },
  ],
};

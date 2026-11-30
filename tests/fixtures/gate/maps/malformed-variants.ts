/**
 * Inline malformed map variants for the loader's negative arms. Each string is a
 * complete YAML document; none is a suite and none is read from disk.
 */
export const MALFORMED_MAP_VARIANTS = {
  stringBudget: `version: 1
budgetMs: "300000"
entries:
  - prefix: "doc/"
    suites: []
`,
  duplicatePrefix: `version: 1
budgetMs: 300000
entries:
  - prefix: "doc/"
    suites: []
  - prefix: "doc/"
    suites: []
`,
  absolutePrefix: `version: 1
budgetMs: 300000
entries:
  - prefix: "/doc/"
    suites: []
`,
  nonArraySuites: `version: 1
budgetMs: 300000
entries:
  - prefix: "doc/"
    suites: "none"
`,
  wildcardPrefix: `version: 1
budgetMs: 300000
entries:
  - prefix: "doc/**"
    suites: []
`,
  globRootConfig: `version: 1
budgetMs: 300000
entries:
  - prefix: "tsconfig*.json"
    suites: ["tests/structure"]
`,
  equalLengthAmbiguous: `version: 1
budgetMs: 300000
entries:
  - prefix: "ab/"
    suites: []
  - prefix: "ab/c"
    suites: ["tests/structure"]
`,
} as const;

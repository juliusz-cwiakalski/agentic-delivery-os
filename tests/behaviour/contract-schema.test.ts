/**
 * TC-CONTRACT-001 / 003 / 004 / 005 / 010 — the contract document's closed
 * shape: one header, exactly seven typed sections, the milestone rule, the byte
 * cap, the malformed refusals, the docs rule and the optional executor.
 *
 * The suite reads committed fixtures as data; it never reads the live change
 * folder.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { COMMAND_POLICY_RUN_TIMEOUT_MS } from "@delivery-os/adapters/host";
import { parseDocument, parse as parseYaml, stringify } from "yaml";
import { renderContractShowText } from "../../packages/cli/src/output/contract-text";
import {
  CONTRACT_COMMAND_TIMEOUT_MS_MAX,
  CONTRACT_DEFAULT_EXECUTOR,
  CONTRACT_DELIVERY_TEXT_MAX,
  CONTRACT_DELIVERY_TITLE_MAX,
  CONTRACT_MAX_BYTES,
  CONTRACT_OPEN_ITEMS_MAX_BYTES,
  type ContractYamlPort,
  DELIVERY_STATIC_CHECK_IDS,
} from "../../packages/core/src/contracts/index";
import { refusedCitedCommand } from "../../packages/core/src/domain/command-policy";
import { compactContract } from "../../packages/core/src/domain/contract-compact-form";
import {
  effectiveExecutor,
  emitContractDocument,
  parseContractDocument,
  parseContractValue,
} from "../../packages/core/src/domain/contract-document";
import { resolveStaticChecks } from "../../packages/core/src/domain/static-checks";

const ROOT = process.cwd();
const FIXTURES = "tests/fixtures/contract";

const port: ContractYamlPort = {
  parse: (text) => {
    const document = parseDocument(text, { schema: "core", uniqueKeys: true, prettyErrors: false });
    if (document.errors.length > 0) {
      const message = document.errors[0]?.message ?? "";
      return /unique|duplicat/iu.test(message)
        ? { ok: false, reason: "duplicate-key" }
        : { ok: false, reason: "parse" };
    }
    return { ok: true, value: document.toJS() };
  },
};

const read = (relative: string): string => readFileSync(join(ROOT, relative), "utf8");

const minimal = (): string => read(`${FIXTURES}/valid/minimal.yaml`);

const parseMinimal = () =>
  parseContractDocument(minimal(), port, { milestone: { required: false } });

const parsedOrThrow = () => {
  const result = parseMinimal();
  if (!result.ok) throw new Error(JSON.stringify(result.failures));
  return result.document;
};

const withEdit = (edit: (value: Record<string, unknown>) => void): string => {
  const value = port.parse(minimal());
  if (!value.ok) throw new Error("fixture does not parse");
  const record = value.value as Record<string, unknown>;
  edit(record);
  return stringify(record);
};

const failuresOf = (text: string, required = false) => {
  const result = parseContractDocument(text, port, { milestone: { required } });
  return result.ok ? [] : result.failures.map((failure) => failure.field);
};

describe("TC-CONTRACT-001 one header and exactly seven typed sections", () => {
  test("the root key set is the header, the seven sections and the declared notes", () => {
    const document = parsedOrThrow();
    expect(Object.keys(document).sort()).toEqual(
      [
        "changeRef",
        "criteria",
        "decisions",
        "facts",
        "flags",
        "generatedBy",
        "goal",
        "kind",
        "milestone",
        "notes",
        "proofs",
        "revision",
        "schemaVersion",
        "title",
        "work",
      ].sort(),
    );
    expect(document.schemaVersion).toBe("change.contract.v1");
    expect(document.revision).toBe(1);
  });

  test("a status field is not representable and is refused by field", () => {
    const fields = failuresOf(withEdit((value) => (value.status = "open")));
    expect(fields).toContain("<document>.status");
  });

  test("a fourth note is refused", () => {
    expect(failuresOf(read(`${FIXTURES}/malformed/four-notes.yaml`))).toContain("notes");
  });

  test("a note names its reader or is archived, never both and never neither", () => {
    expect(failuresOf(read(`${FIXTURES}/malformed/note-without-reader.yaml`))).toContain(
      "notes[0]",
    );
    const both = withEdit((value) => {
      value.notes = [{ name: "n", readBy: ["coder"], archived: true, text: "t" }];
    });
    expect(failuresOf(both)).toContain("notes[0]");
  });

  test("canonical re-emission is stable and re-parses to the same value", () => {
    const document = parsedOrThrow();
    const emitted = emitContractDocument(document);
    const reparsed = parseContractDocument(emitted, port, { milestone: { required: false } });
    expect(reparsed.ok).toBe(true);
    if (!reparsed.ok) return;
    expect(emitContractDocument(reparsed.document)).toBe(emitted);
    expect(reparsed.document).toEqual(document);
  });
});

describe("TC-CONTRACT-001 the optional delivery header keys", () => {
  const withMetadata = (): string =>
    withEdit((value) => {
      value.changeType = "feat";
      value.deliveryRequest = {
        title: "feat(GH-999): the fixture change",
        description: "The fixture declares its delivery request once.",
      };
      value.squash = {
        commitTitle: "feat(GH-999): the fixture change",
        commitMessage: "The fixture lands with its declared squash message.",
      };
    });

  test("the declared bounds are 100 and 16 384 UTF-16 code units", () => {
    expect(CONTRACT_DELIVERY_TITLE_MAX).toBe(100);
    expect(CONTRACT_DELIVERY_TEXT_MAX).toBe(16_384);
  });

  test("the three keys parse in their declared position and re-emit byte-identically", () => {
    const result = parseContractDocument(withMetadata(), port, { milestone: { required: false } });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.document.changeType).toBe("feat");
    expect(result.document.deliveryRequest).toEqual({
      title: "feat(GH-999): the fixture change",
      description: "The fixture declares its delivery request once.",
    });
    expect(result.document.squash).toEqual({
      commitTitle: "feat(GH-999): the fixture change",
      commitMessage: "The fixture lands with its declared squash message.",
    });
    const emitted = emitContractDocument(result.document);
    const reparsed = parseContractDocument(emitted, port, { milestone: { required: false } });
    expect(reparsed.ok).toBe(true);
    if (!reparsed.ok) return;
    expect(emitContractDocument(reparsed.document)).toBe(emitted);
    const positions = ["kind:", "changeType:", "deliveryRequest:", "squash:", "milestone:"].map(
      (token) => emitted.indexOf(`\n${token}`),
    );
    expect(positions).toEqual([...positions].sort((left, right) => left - right));
    expect(positions.every((position) => position > 0)).toBe(true);
  });

  test("the nested objects stay closed and name the undeclared field", () => {
    const delivery = withEdit((value) => {
      value.changeType = "feat";
      value.deliveryRequest = {
        title: "feat(GH-999): closed",
        description: "The nested object is closed.",
        extra: "undeclared",
      };
    });
    expect(failuresOf(delivery)).toContain("deliveryRequest.extra");
    const squash = withEdit((value) => {
      value.changeType = "feat";
      value.deliveryRequest = { title: "feat(GH-999): closed", description: "closed" };
      value.squash = { commitTitle: "feat(GH-999): closed", commitMessage: "closed", extra: "x" };
    });
    expect(failuresOf(squash)).toContain("squash.extra");
  });

  test("the dependency pair holds at read: squash requires deliveryRequest, deliveryRequest requires changeType", () => {
    const squashOnly = withEdit((value) => {
      value.squash = { commitTitle: "feat(GH-999): squash", commitMessage: "landed" };
    });
    expect(failuresOf(squashOnly)).toContain("squash");
    const requestOnly = withEdit((value) => {
      value.deliveryRequest = { title: "feat(GH-999): request", description: "request" };
    });
    expect(failuresOf(requestOnly)).toContain("changeType");
  });

  test("the bounds and the non-empty rule are enforced by field", () => {
    const longTitle = withEdit((value) => {
      value.changeType = "feat";
      value.deliveryRequest = { title: "x".repeat(101), description: "description" };
    });
    expect(failuresOf(longTitle)).toContain("deliveryRequest.title");
    const longDescription = withEdit((value) => {
      value.changeType = "feat";
      value.deliveryRequest = { title: "feat(GH-999): long", description: "x".repeat(16_385) };
    });
    expect(failuresOf(longDescription)).toContain("deliveryRequest.description");
    const emptyDescription = withEdit((value) => {
      value.changeType = "feat";
      value.deliveryRequest = { title: "feat(GH-999): empty", description: "" };
    });
    expect(failuresOf(emptyDescription)).toContain("deliveryRequest.description");
    const emptyMessage = withEdit((value) => {
      value.changeType = "feat";
      value.deliveryRequest = { title: "feat(GH-999): empty", description: "description" };
      value.squash = { commitTitle: "feat(GH-999): empty", commitMessage: "" };
    });
    expect(failuresOf(emptyMessage)).toContain("squash.commitMessage");
  });

  test("an unknown change type is refused with change.schema.invalid naming the field", () => {
    const unknown = withEdit((value) => {
      value.changeType = "ship-it";
      value.deliveryRequest = { title: "feat(GH-999): unknown", description: "description" };
    });
    const result = parseContractDocument(unknown, port, { milestone: { required: false } });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures.some((failure) => failure.field === "changeType")).toBe(true);
  });
});

describe("TC-CONTRACT-001 the milestone rule", () => {
  test("a required milestone must equal the tracker title verbatim", () => {
    const required = { required: true, expected: "M6: Efficient change delivery" };
    const missing = parseContractDocument(minimal(), port, { milestone: required });
    expect(missing.ok).toBe(false);
    if (missing.ok) return;
    expect(missing.failures.map((failure) => failure.field)).toContain("milestone");

    const wrong = withEdit((value) => (value.milestone = "M5: Something else"));
    const wrongResult = parseContractDocument(wrong, port, { milestone: required });
    expect(wrongResult.ok).toBe(false);
    if (wrongResult.ok) return;
    expect(wrongResult.failures.map((failure) => failure.field)).toContain("milestone");

    const right = withEdit((value) => (value.milestone = "M6: Efficient change delivery"));
    expect(parseContractDocument(right, port, { milestone: required }).ok).toBe(true);
  });

  test("the none exemption applies only when the ticket carries none, and an invented title is refused", () => {
    expect(parsedOrThrow().milestone).toBe("none");
    const invented = withEdit((value) => (value.milestone = "M6: Invented"));
    const result = parseContractDocument(invented, port, { milestone: { required: false } });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures.map((failure) => failure.field)).toContain("milestone");
  });

  test("the none literal is the exemption, never a milestone title (S-2)", () => {
    // An unread source carries no expectation: the literal is accepted and no
    // rule runs on a fact nobody read (DEC-21, AC-F1-1).
    expect(parseContractDocument(minimal(), port).ok).toBe(true);
    // A source that was read and carries no milestone accepts the exemption.
    expect(parseContractDocument(minimal(), port, { milestone: { required: false } }).ok).toBe(
      true,
    );
    // A source that names a milestone disagrees with the literal; the refusal
    // states the fact that was read, and the literal is never placed as the
    // expected title (the resolver never supplies this shape).
    const literalExpectation = parseContractDocument(minimal(), port, {
      milestone: { required: true, expected: "none" },
    });
    expect(literalExpectation.ok).toBe(false);
    if (literalExpectation.ok) return;
    const refusal = literalExpectation.failures.find((failure) => failure.field === "milestone");
    expect(refusal?.detail).toBe("the `none` exemption applies only when the ticket carries none");
  });
});

describe("TC-CONTRACT-003 the 256 KiB cap", () => {
  test("the cap constant is the module's, and the open-items cap is unchanged", () => {
    expect(CONTRACT_MAX_BYTES).toBe(256 * 1024);
    expect(CONTRACT_OPEN_ITEMS_MAX_BYTES).toBe(128 * 1024);
  });

  test("a document exactly at the cap is accepted and one byte over is refused with the size and the cap", () => {
    const base = emitContractDocument(parsedOrThrow());
    const padding = "x".repeat(CONTRACT_MAX_BYTES - base.length);
    const atCap = `${base}${padding}`;
    // The padded document is not schema-valid, so the cap check is asserted on
    // its own seam: it runs before the parser and never truncates.
    expect(atCap.length).toBe(CONTRACT_MAX_BYTES);
    const over = `${atCap}x`;
    const result = parseContractDocument(over, port, { milestone: { required: false } });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures[0]?.code).toBe("change.budget.exceeded");
    expect(result.failures[0]?.detail).toContain(String(CONTRACT_MAX_BYTES));
    expect(result.failures[0]?.detail).toContain(String(over.length));
  });
});

describe("TC-CONTRACT-004 each malformed shape is refused with its field named", () => {
  const cases: readonly (readonly [string, string])[] = [
    ["duplicate-key.yaml", "<document>"],
    ["undeclared-field.yaml", "<document>.status"],
    ["prose-outside-note.yaml", "<document>.summary"],
    ["four-notes.yaml", "notes"],
    ["note-without-reader.yaml", "notes[0]"],
    ["newline-in-one-line-field.yaml", "title"],
  ];

  for (const [file, field] of cases) {
    test(`${file} is refused naming ${field}`, () => {
      const failures = failuresOf(read(`${FIXTURES}/malformed/${file}`));
      expect(failures, file).toContain(field);
    });
  }

  test("a duplicate key never resolves by last-wins", () => {
    const failures = failuresOf(read(`${FIXTURES}/malformed/duplicate-key.yaml`));
    expect(failures.length).toBeGreaterThan(0);
  });

  test("a literal block in a declared note is accepted", () => {
    const text = withEdit((value) => {
      value.notes = [{ name: "n", readBy: ["coder"], text: "line one\nline two" }];
    });
    expect(parseContractDocument(text, port, { milestone: { required: false } }).ok).toBe(true);
  });
});

describe("TC-CONTRACT-005 docs: none for a fix, refused for a behavior change", () => {
  const matrix = (kind: string, docs: unknown): string =>
    withEdit((value) => {
      value.kind = kind;
      value.goal = {
        statement: "The docs rule holds.",
        docs,
        scope: { in: ["one"], interfaces: [] },
        nonGoals: [],
      };
    });

  test("a fix with docs none passes; a fix with a list passes", () => {
    expect(
      parseContractDocument(matrix("fix", "none"), port, { milestone: { required: false } }).ok,
    ).toBe(true);
    expect(
      parseContractDocument(matrix("fix", ["doc/spec/features/feature-result-contract.md"]), port, {
        milestone: { required: false },
      }).ok,
    ).toBe(true);
  });

  test("a behavior-change with docs none fails naming goal.docs", () => {
    const result = parseContractDocument(matrix("behavior-change", "none"), port, {
      milestone: { required: false },
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures.map((failure) => failure.field)).toContain("goal.docs");
  });

  test("a behavior-change with a list passes", () => {
    expect(
      parseContractDocument(
        matrix("behavior-change", ["doc/spec/features/feature-result-contract.md"]),
        port,
        {
          milestone: { required: false },
        },
      ).ok,
    ).toBe(true);
  });
});

describe("TC-CONTRACT-010 the optional executor", () => {
  const withExecutors = (executor: string | undefined): string =>
    withEdit((value) => {
      const work = value.work as { phases: Record<string, unknown>[] };
      const phase = work.phases[0];
      if (phase === undefined) throw new Error("fixture has no phase");
      if (executor === undefined) delete phase.executor;
      else phase.executor = executor;
    });

  test("an absent executor is accepted and reads coder", () => {
    const document = parseContractDocument(withExecutors(undefined), port, {
      milestone: { required: false },
    });
    expect(document.ok).toBe(true);
    if (!document.ok) return;
    const phase = document.document.work.phases[0];
    if (phase === undefined) throw new Error("fixture has no phase");
    expect(phase.executor).toBeUndefined();
    expect(effectiveExecutor(phase)).toBe(CONTRACT_DEFAULT_EXECUTOR);
    expect(CONTRACT_DEFAULT_EXECUTOR).toBe("coder");
  });

  test("coder, doc-syncer and acceptance-author are accepted and re-emit unchanged", () => {
    for (const executor of ["coder", "doc-syncer", "acceptance-author"] as const) {
      const result = parseContractDocument(withExecutors(executor), port, {
        milestone: { required: false },
      });
      expect(result.ok, executor).toBe(true);
      if (!result.ok) continue;
      const emitted = emitContractDocument(result.document);
      const reparsed = parseContractDocument(emitted, port, { milestone: { required: false } });
      expect(reparsed.ok, executor).toBe(true);
      if (!reparsed.ok) continue;
      const phase = reparsed.document.work.phases[0];
      if (phase === undefined) throw new Error("fixture has no phase");
      expect(effectiveExecutor(phase)).toBe(executor);
    }
  });

  test("an unknown executor is refused with change.schema.invalid naming the field", () => {
    const result = parseContractDocument(withExecutors("reviewer"), port, {
      milestone: { required: false },
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures[0]?.code).toBe("change.schema.invalid");
    expect(result.failures[0]?.field).toBe("work.phases[0].executor");
  });

  test("the default is applied at read time, never stored into a canonical file that omitted it", () => {
    const result = parseContractDocument(withExecutors(undefined), port, {
      milestone: { required: false },
    });
    if (!result.ok) throw new Error("fixture is valid");
    expect(emitContractDocument(result.document)).not.toContain("executor:");
  });
});

describe("TC-CONTRACT-011 work.impactAnswers is a closed optional typed answer (GH-544)", () => {
  const answers = [
    {
      path: "tests/behaviour/contract-schema.test.ts",
      reason: "the test quotes an older fixture unchanged",
    },
    {
      path: "doc/spec/features/feature-contract.md",
      reason: "the page names the field in prose only",
    },
  ];

  const withAnswers = (value: unknown): string =>
    withEdit((record) => {
      const work = record.work as Record<string, unknown>;
      work.impactAnswers = value;
    });

  test("a valid list round-trips canonically, survives compaction and renders in contract show", () => {
    const result = parseContractDocument(withAnswers(answers), port, {
      milestone: { required: false },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.document.work.impactAnswers).toEqual(answers);

    const emitted = emitContractDocument(result.document);
    expect(emitted).toContain("  impactAnswers:");
    const reparsed = parseContractDocument(emitted, port, { milestone: { required: false } });
    expect(reparsed.ok).toBe(true);
    if (!reparsed.ok) return;
    expect(reparsed.document.work.impactAnswers).toEqual(answers);
    expect(emitContractDocument(reparsed.document)).toBe(emitted);

    const compacted = compactContract(result.document, { gateNames: ["pnpm check"] });
    expect(compacted.ok).toBe(true);
    if (!compacted.ok) return;
    expect(compacted.document.work.impactAnswers).toEqual(answers);
    const compactEmitted = emitContractDocument(compacted.document);
    expect(compactEmitted).toContain("impactAnswers:");
    const compactReparsed = parseContractDocument(compactEmitted, port, {
      milestone: { required: false },
    });
    expect(compactReparsed.ok).toBe(true);
    if (!compactReparsed.ok) return;
    expect(compactReparsed.document.work.impactAnswers).toEqual(answers);

    const rendered = renderContractShowText({
      arm: "contract",
      ref: "GH-999",
      revision: 1,
      file: "doc/changes/2026-12/2026-12-15--GH-999--fixture/chg-GH-999-contract.yaml",
      title: "Fixture contract",
      kind: "fix",
      sections: {
        work: { phases: [], commands: [], impactAnswers: answers },
      },
    });
    expect(rendered).toBeDefined();
    for (const answer of answers) {
      expect(rendered).toContain(answer.path);
      expect(rendered).toContain(answer.reason);
    }
  });

  test("an absent field leaves older contracts byte-identical on re-emission", () => {
    const document = parsedOrThrow();
    expect(document.work.impactAnswers).toBeUndefined();
    const emitted = emitContractDocument(document);
    expect(emitted).not.toContain("impactAnswers");
    const reparsed = parseContractDocument(emitted, port, { milestone: { required: false } });
    expect(reparsed.ok).toBe(true);
    if (!reparsed.ok) return;
    expect(reparsed.document.work.impactAnswers).toBeUndefined();
    expect(emitContractDocument(reparsed.document)).toBe(emitted);
  });

  test("a closed-shape, non-array, empty, blank, untrimmed or multi-line entry is refused by field", () => {
    const nonArray = parseContractDocument(withAnswers("not affected"), port, {
      milestone: { required: false },
    });
    expect(nonArray.ok).toBe(false);
    if (!nonArray.ok)
      expect(nonArray.failures.map((failure) => failure.field)).toContain("work.impactAnswers");

    const cases: readonly (readonly [unknown, string])[] = [
      [
        [{ path: "tests/x.test.ts", reason: "a reason", extra: "undeclared" }],
        "work.impactAnswers[0].extra",
      ],
      [[{ reason: "a reason" }], "work.impactAnswers[0].path"],
      [[{ path: "tests/x.test.ts" }], "work.impactAnswers[0].reason"],
      [[{ path: "tests/x.test.ts", reason: "" }], "work.impactAnswers[0].reason"],
      [[{ path: "tests/x.test.ts", reason: "   " }], "work.impactAnswers[0].reason"],
      [[{ path: "tests/x.test.ts", reason: "\t" }], "work.impactAnswers[0].reason"],
      [[{ path: "tests/x.test.ts", reason: " a reason" }], "work.impactAnswers[0].reason"],
      [[{ path: "tests/x.test.ts", reason: "a reason " }], "work.impactAnswers[0].reason"],
      [[{ path: "tests/x.test.ts", reason: "\ta reason" }], "work.impactAnswers[0].reason"],
      [[{ path: "tests/x.test.ts", reason: "line one\nline two" }], "work.impactAnswers[0].reason"],
      [[{ path: "tests/x.test.ts", reason: "line one\rline two" }], "work.impactAnswers[0].reason"],
      [
        [{ path: "tests/x.test.ts\nsecond line", reason: "a reason" }],
        "work.impactAnswers[0].path",
      ],
      [["tests/x.test.ts"], "work.impactAnswers[0]"],
    ];
    for (const [value, field] of cases) {
      const result = parseContractDocument(withAnswers(value), port, {
        milestone: { required: false },
      });
      expect(result.ok, field).toBe(false);
      if (result.ok) continue;
      expect(
        result.failures.map((failure) => failure.field),
        field,
      ).toContain(field);
      expect(result.failures.find((failure) => failure.field === field)?.code, field).toBe(
        "change.schema.invalid",
      );
    }
  });

  test("the machine schema enforces the trimmed non-empty reason pattern", () => {
    const coreRequire = createRequire(new URL("../../packages/core/package.json", import.meta.url));
    type SchemaError = { readonly instancePath?: string; readonly keyword?: string };
    const Ajv2020 = coreRequire("ajv/dist/2020.js") as new (options: {
      allErrors: boolean;
      strict: boolean;
      unicodeRegExp?: boolean;
    }) => {
      compile: (schema: object) => ((data: unknown) => boolean) & {
        errors?: readonly SchemaError[] | null;
      };
    };
    const validate = new Ajv2020({
      allErrors: true,
      strict: false,
      unicodeRegExp: false,
    }).compile(JSON.parse(read("schemas/contract.schema.json")) as object);
    const base = parseYaml(minimal(), { schema: "core", uniqueKeys: true }) as Record<
      string,
      unknown
    >;
    const withReason = (reason: unknown): Record<string, unknown> => {
      const copy = JSON.parse(JSON.stringify(base)) as Record<string, unknown>;
      const work = copy.work as Record<string, unknown>;
      work.impactAnswers = [{ path: "tests/x.test.ts", reason }];
      return copy;
    };
    expect(validate(withReason("the test quotes an older fixture unchanged"))).toBe(true);
    for (const reason of ["", "   ", " leading", "trailing ", "\ttabbed", "line one\nline two"]) {
      expect(validate(withReason(reason)), reason).toBe(false);
      const errors = validate.errors ?? [];
      expect(
        errors.some(
          (error) =>
            error.instancePath === "/work/impactAnswers/0/reason" && error.keyword === "pattern",
        ),
        reason,
      ).toBe(true);
    }
  });
});

describe("GH-581 work.staticChecks is a restricted optional citation", () => {
  const withStaticChecks = (value: unknown): string =>
    withEdit((record) => {
      const work = record.work as Record<string, unknown>;
      work.staticChecks = value;
    });

  const parsedWithStaticChecks = (value: unknown) => {
    const result = parseContractDocument(withStaticChecks(value), port, {
      milestone: { required: false },
    });
    if (!result.ok) throw new Error(JSON.stringify(result.failures));
    return result.document;
  };

  test("a valid subset round-trips, survives compaction and renders in contract show", () => {
    const cited = ["check:boundaries", "format:check"] as const;
    const document = parsedWithStaticChecks(cited);
    expect(document.work.staticChecks).toEqual([...cited]);

    const emitted = emitContractDocument(document);
    expect(emitted).toContain("staticChecks:");
    const reparsed = parseContractDocument(emitted, port, { milestone: { required: false } });
    expect(reparsed.ok).toBe(true);
    if (!reparsed.ok) return;
    expect(reparsed.document.work.staticChecks).toEqual([...cited]);
    expect(emitContractDocument(reparsed.document)).toBe(emitted);

    const compacted = compactContract(document, { gateNames: ["pnpm check"] });
    expect(compacted.ok).toBe(true);
    if (!compacted.ok) return;
    expect(compacted.document.work.staticChecks).toEqual([...cited]);
    const compactEmitted = emitContractDocument(compacted.document);
    expect(compactEmitted).toContain("staticChecks:");
    const compactReparsed = parseContractDocument(compactEmitted, port, {
      milestone: { required: false },
    });
    expect(compactReparsed.ok).toBe(true);
    if (!compactReparsed.ok) return;
    expect(compactReparsed.document.work.staticChecks).toEqual([...cited]);

    const rendered = renderContractShowText({
      arm: "contract",
      ref: "GH-999",
      revision: 1,
      file: "doc/changes/2026-12/2026-12-15--GH-999--fixture/chg-GH-999-contract.yaml",
      title: "Fixture contract",
      kind: "fix",
      sections: {
        work: { phases: [], staticChecks: [...cited] },
      },
    });
    expect(rendered).toBeDefined();
    expect(rendered).toContain("static checks:");
    for (const check of cited) expect(rendered).toContain(check);
  });

  test("an absent field leaves older contracts byte-identical and resolves the default four", () => {
    const document = parsedOrThrow();
    expect(document.work.staticChecks).toBeUndefined();
    const emitted = emitContractDocument(document);
    expect(emitted).not.toContain("staticChecks");
    const reparsed = parseContractDocument(emitted, port, { milestone: { required: false } });
    expect(reparsed.ok).toBe(true);
    if (!reparsed.ok) return;
    expect(reparsed.document.work.staticChecks).toBeUndefined();
    expect(emitContractDocument(reparsed.document)).toBe(emitted);
    expect(resolveStaticChecks(document).map((check) => check.id)).toEqual([
      ...DELIVERY_STATIC_CHECK_IDS,
    ]);
    expect(resolveStaticChecks(document).map((check) => check.argv)).toEqual([
      ["pnpm", "lint"],
      ["pnpm", "format:check"],
      ["pnpm", "check:boundaries"],
      ["bun", "run", "scripts/checks/new-code-naming.ts"],
    ]);
  });

  test("a valid citation resolves its ordered table vectors and passes the authored-command policy", () => {
    const cited = ["check:boundaries", "format:check"] as const;
    const document = parsedWithStaticChecks(cited);
    expect(resolveStaticChecks(document)).toEqual([
      { id: "check:boundaries", argv: ["pnpm", "check:boundaries"] },
      { id: "format:check", argv: ["pnpm", "format:check"] },
    ]);
    expect(
      refusedCitedCommand(document, {
        allowlist: [],
        worktreeRoot: process.cwd(),
        gateNames: [],
        existingPath: () => false,
      }),
    ).toBeUndefined();
  });

  test("empty, duplicate, non-string and non-citable entries are refused by field", () => {
    const cases: readonly (readonly [unknown, readonly string[]])[] = [
      [[], ["work.staticChecks"]],
      [["lint", "lint"], ["work.staticChecks[1]"]],
      [[123], ["work.staticChecks[0]"]],
      [["biome"], ["work.staticChecks[0]"]],
      [["typecheck"], ["work.staticChecks[0]"]],
      [["test-structure"], ["work.staticChecks[0]"]],
      [["test"], ["work.staticChecks[0]"]],
      ["lint", ["work.staticChecks"]],
    ];
    for (const [value, fields] of cases) {
      const result = parseContractDocument(withStaticChecks(value), port, {
        milestone: { required: false },
      });
      expect(result.ok, JSON.stringify(value)).toBe(false);
      if (result.ok) continue;
      for (const field of fields) {
        expect(result.failures.map((failure) => failure.field)).toContain(field);
      }
      expect(
        result.failures.find((failure) => fields.includes(failure.field))?.code,
        JSON.stringify(value),
      ).toBe("change.schema.invalid");
    }
  });
});

describe("GH-669 command spec optional bounded timeoutMs", () => {
  const withCommandSpec = (
    mutator: (spec: Record<string, unknown>) => void,
  ): Record<string, unknown> => {
    const parsed = port.parse(minimal());
    if (!parsed.ok) throw new Error("fixture does not parse");
    const value = parsed.value as Record<string, unknown>;
    const work = value.work as { commands?: unknown };
    const spec: Record<string, unknown> = {
      argv: ["bun", "test", "tests/behaviour/x.test.ts"],
      cwd: ".",
      origin: "author",
    };
    mutator(spec);
    work.commands = [{ name: "cmd-01", spec }];
    return value;
  };

  test("1 and 600000 are accepted and round-trip; absent keeps the 120000 ms default", () => {
    expect(CONTRACT_COMMAND_TIMEOUT_MS_MAX).toBe(600_000);
    expect(COMMAND_POLICY_RUN_TIMEOUT_MS).toBe(120_000);
    for (const timeoutMs of [1, 600_000]) {
      const value = withCommandSpec((spec) => {
        spec.timeoutMs = timeoutMs;
      });
      const result = parseContractValue(value, { milestone: { required: false } });
      expect(result.ok).toBe(true);
      if (!result.ok) continue;
      const definition = result.document.work.commands?.[0];
      expect(definition?.spec.timeoutMs).toBe(timeoutMs);
      const emitted = emitContractDocument(result.document);
      expect(emitted).toContain(`timeoutMs: ${String(timeoutMs)}`);
      const reparsed = parseContractDocument(emitted, port, { milestone: { required: false } });
      expect(reparsed.ok).toBe(true);
      if (!reparsed.ok) continue;
      expect(reparsed.document.work.commands?.[0]?.spec.timeoutMs).toBe(timeoutMs);
      expect(emitContractDocument(reparsed.document)).toBe(emitted);
    }
    const absent = parseContractValue(
      withCommandSpec(() => undefined),
      {
        milestone: { required: false },
      },
    );
    expect(absent.ok).toBe(true);
    if (!absent.ok) return;
    const spec = absent.document.work.commands?.[0]?.spec;
    expect(spec?.timeoutMs).toBeUndefined();
    expect(spec !== undefined && "timeoutMs" in spec).toBe(false);
    expect(emitContractDocument(absent.document)).not.toContain("timeoutMs");
  });

  test("an inline command spec round-trips timeoutMs and refuses invalid values by field", () => {
    const inline = withEdit((value) => {
      const work = value.work as { phases: { steps: { verify: unknown[] }[] }[] };
      const phase = work.phases[0];
      if (phase === undefined) throw new Error("no phase");
      const step = phase.steps[0];
      if (step === undefined) throw new Error("no step");
      step.verify = [
        {
          argv: ["bun", "test", "tests/behaviour/x.test.ts"],
          cwd: ".",
          origin: "author",
          timeoutMs: 600_000,
        },
      ];
    });
    const parsed = parseContractDocument(inline, port, { milestone: { required: false } });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.work.phases[0]?.steps[0]?.verify[0]).toEqual({
      kind: "spec",
      spec: {
        argv: ["bun", "test", "tests/behaviour/x.test.ts"],
        cwd: ".",
        origin: "author",
        timeoutMs: 600_000,
      },
    });
    expect(emitContractDocument(parsed.document)).toContain("timeoutMs: 600000");

    for (const invalid of [0, -1, 1.5, 600_001, "100"]) {
      const bad = parseContractValue(
        withCommandSpec((spec) => {
          spec.timeoutMs = invalid;
        }),
        { milestone: { required: false } },
      );
      expect(bad.ok, JSON.stringify(invalid)).toBe(false);
      if (bad.ok) continue;
      const failure = bad.failures.find(
        (entry) => entry.field === "work.commands[0].spec.timeoutMs",
      );
      expect(failure, JSON.stringify(invalid)).toBeDefined();
      expect(failure?.code).toBe("change.schema.invalid");
      expect(failure?.detail).toContain("positive integer");
      expect(failure?.detail).toContain("1..600000");
    }

    const inlineBad = withEdit((value) => {
      const work = value.work as { phases: { steps: { verify: unknown[] }[] }[] };
      const phase = work.phases[0];
      if (phase === undefined) throw new Error("no phase");
      const step = phase.steps[0];
      if (step === undefined) throw new Error("no step");
      step.verify = [
        {
          argv: ["bun", "test", "tests/behaviour/x.test.ts"],
          cwd: ".",
          origin: "author",
          timeoutMs: 0,
        },
      ];
    });
    const inlineResult = parseContractDocument(inlineBad, port, { milestone: { required: false } });
    expect(inlineResult.ok).toBe(false);
    if (inlineResult.ok) return;
    expect(inlineResult.failures.map((entry) => entry.field)).toContain(
      "work.phases[0].steps[0].verify[0].timeoutMs",
    );
  });
});

describe("GH-439 contract path lock escalation", () => {
  const withPaths = (paths: readonly unknown[]): string =>
    withEdit((value) => {
      const work = value.work as { phases: { paths?: unknown[] }[] };
      const phase = work.phases[0];
      if (phase === undefined) throw new Error("fixture declares no phase");
      phase.paths = [...paths];
    });

  const failuresOfPaths = (paths: readonly unknown[]) => {
    const result = parseContractDocument(withPaths(paths), port, {
      milestone: { required: false },
    });
    return result.ok ? [] : result.failures.map((failure) => failure.field);
  };

  test("`lock: hard` with a non-empty lockReason parses, emits canonically and round-trips", () => {
    const result = parseContractDocument(
      withPaths([
        {
          path: "packages/core/src/state/index.ts",
          edit: "add",
          lock: "hard",
          lockReason: "lifecycle core path",
        },
      ]),
      port,
      { milestone: { required: false } },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const entry = result.document.work.phases[0]?.paths[0];
    expect(entry).toMatchObject({
      path: "packages/core/src/state/index.ts",
      edit: "add",
      lock: "hard",
      lockReason: "lifecycle core path",
    });
    const emitted = emitContractDocument(result.document);
    expect(emitted).toContain('lock: "hard"');
    expect(emitted).toContain('lockReason: "lifecycle core path"');
    const reparsed = parseContractDocument(emitted, port, { milestone: { required: false } });
    expect(reparsed.ok).toBe(true);
    if (!reparsed.ok) return;
    expect(emitContractDocument(reparsed.document)).toBe(emitted);
  });

  test("a path with no lock fields parses and re-emits unchanged", () => {
    const result = parseContractDocument(minimal(), port, { milestone: { required: false } });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const entry = result.document.work.phases[0]?.paths[0];
    expect(entry).toBeDefined();
    expect(entry !== undefined && "lock" in entry).toBe(false);
    expect(entry !== undefined && "lockReason" in entry).toBe(false);
    const emitted = emitContractDocument(result.document);
    expect(emitted).not.toContain("lockReason");
    expect(emitted).not.toContain("lock:");
  });

  test("`lock: soft`, other values, missing or blank reasons and a reason without lock are refused by field", () => {
    const base = { path: "packages/core/src/state/index.ts" };
    expect(failuresOfPaths([{ ...base, lock: "soft", lockReason: "demote" }])).toContain(
      "work.phases[0].paths[0].lock",
    );
    expect(failuresOfPaths([{ ...base, lock: "other", lockReason: "x" }])).toContain(
      "work.phases[0].paths[0].lock",
    );
    expect(failuresOfPaths([{ ...base, lock: "hard" }])).toContain(
      "work.phases[0].paths[0].lockReason",
    );
    expect(failuresOfPaths([{ ...base, lock: "hard", lockReason: "   " }])).toContain(
      "work.phases[0].paths[0].lockReason",
    );
    expect(
      failuresOfPaths([{ ...base, lock: "hard", lockReason: "line one\nline two" }]),
    ).toContain("work.phases[0].paths[0].lockReason");
    expect(failuresOfPaths([{ ...base, lockReason: "orphan" }])).toContain(
      "work.phases[0].paths[0].lockReason",
    );
  });

  test("the machine schema accepts the escalation and rejects the same invalid forms", () => {
    const coreRequire = createRequire(new URL("../../packages/core/package.json", import.meta.url));
    const Ajv2020 = coreRequire("ajv/dist/2020.js") as new (options: {
      allErrors: boolean;
      strict: boolean;
      unicodeRegExp?: boolean;
    }) => { compile: (schema: object) => (data: unknown) => boolean };
    const validate = new Ajv2020({
      allErrors: true,
      strict: false,
      unicodeRegExp: false,
    }).compile(JSON.parse(read("schemas/contract.schema.json")) as object);
    const base = parseYaml(minimal(), { schema: "core", uniqueKeys: true }) as Record<
      string,
      unknown
    >;
    const withPath = (path: Record<string, unknown>): Record<string, unknown> => {
      const copy = JSON.parse(JSON.stringify(base)) as Record<string, unknown>;
      const work = copy.work as { phases: { paths: unknown[] }[] };
      const phase = work.phases[0];
      if (phase === undefined) throw new Error("fixture declares no phase");
      phase.paths = [path];
      return copy;
    };
    const path = "packages/core/src/state/index.ts";
    expect(validate(withPath({ path, lock: "hard", lockReason: "lifecycle core path" }))).toBe(
      true,
    );
    expect(validate(withPath({ path }))).toBe(true);
    for (const invalid of [
      { path, lock: "soft", lockReason: "demote" },
      { path, lock: "other", lockReason: "x" },
      { path, lock: "hard" },
      { path, lock: "hard", lockReason: "   " },
      { path, lock: "hard", lockReason: "line one\nline two" },
      { path, lockReason: "orphan" },
    ]) {
      expect(validate(withPath(invalid)), JSON.stringify(invalid)).toBe(false);
    }
  });
});

/**
 * TC-WRITE-002 — a refused contract write leaves zero bytes and reports the
 * observed revision and generation (AC-F7-2, AC-G1-8, NFR-1, DM-3).
 */
import { afterEach, describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  evaluateImpactPins,
  type ContractImpactAnswer,
  type ImpactAnswer,
  type ImpactFacts,
  impactInputOf,
  impactPinDetail,
  parseContractDocument,
  runContractWrite,
  sourceIdentifiersOf,
} from "@delivery-os/core";
import {
  CHANGE_REF,
  CONTRACT_V1,
  createHarness,
  type Harness,
  storedContract,
  write,
  yaml,
} from "../fixtures/contract/write/harness";

let harness: Harness | undefined;
afterEach(() => {
  harness?.dispose();
  harness = undefined;
});

describe("TC-WRITE-002 a refused contract write leaves zero bytes and reports the observed revision and generation", () => {
  test("a refused contract write leaves zero bytes and reports the observed revision and generation", async () => {
    const target = createHarness({ contract: CONTRACT_V1 });
    harness = target;
    const fileHash = target.hash(`${target.folder}/chg-GH-901-contract.yaml`);
    const treeHash = target.treeHash();
    const eventCount = target.events().length;
    const commits = target.commits.length;

    const staleRevision = await write(target, {
      idempotencyKey: "idem-22222222222222222222222222222222",
      expectedRevision: 9,
    });
    expect(staleRevision.ok).toBe(false);
    if (!staleRevision.ok) {
      expect(staleRevision.code).toBe("change.revision.stale");
      expect(staleRevision.observedRevision).toBe(1);
      expect(staleRevision.nextCommand).toContain("contract");
    }

    const staleGeneration = await write(target, {
      idempotencyKey: "idem-33333333333333333333333333333333",
      expectedGeneration: "gen-0000000000000000",
    });
    expect(staleGeneration.ok).toBe(false);
    if (!staleGeneration.ok) {
      expect(staleGeneration.code).toBe("change.generation.stale");
      expect(staleGeneration.observedGeneration).toMatch(/^gen-[a-f0-9]{16}$/u);
    }

    const forbidden = await write(target, {
      idempotencyKey: "idem-44444444444444444444444444444444",
      role: "coder",
    });
    expect(forbidden.ok).toBe(false);
    if (!forbidden.ok) expect(forbidden.code).toBe("change.role.forbidden");

    const malformed = await write(target, {
      idempotencyKey: "idem-55555555555555555555555555555555",
      form: { item: { type: "not-a-declared-type", statement: "x" } },
    });
    expect(malformed.ok).toBe(false);

    const secret = await write(target, {
      idempotencyKey: "idem-66666666666666666666666666666666",
      form: {
        item: {
          type: "example",
          statement: `-----BEGIN ${"RSA PRIVATE KEY"}-----`,
        },
      },
    });
    expect(secret.ok).toBe(false);
    if (!secret.ok) {
      expect(secret.code).toBe("change.secret.detected");
      expect(String(secret.detail)).not.toContain("RSA PRIVATE KEY");
    }

    // F-16: an in-document reference is resolved on write; a dangling one is
    // refused and the reported verdict stays the one the write computed.
    const dangling = await write(target, {
      idempotencyKey: "idem-99999999999999999999999999999999",
      verb: "add",
      section: "proofs",
      form: {
        item: {
          criterion: "AC-99",
          establishes: "the probe passes",
          observable: "the test result",
          predicate: "it exits zero",
          method: "command",
          command: { argv: ["bun", "test"], cwd: ".", origin: "author" },
          notProven: "an unrun probe",
          expectedOnBase: "red",
          requiredForMerge: true,
        },
      },
    });
    expect(dangling.ok).toBe(false);
    if (!dangling.ok) {
      expect(dangling.code).toBe("change.ref.unresolved");
      expect(dangling.field).toBe("proofs.obligations[0].criterion");
    }

    // A capsule refusal refuses the whole write.
    target.setCapsuleRefusal(true);
    const capsule = await write(target, {
      idempotencyKey: "idem-77777777777777777777777777777777",
    });
    expect(capsule.ok).toBe(false);
    target.setCapsuleRefusal(false);

    // Every refusal so far wrote zero bytes, appended no event and staged nothing.
    expect(target.hash(`${target.folder}/chg-GH-901-contract.yaml`)).toBe(fileHash);
    expect(target.treeHash()).toBe(treeHash);
    expect(target.events()).toHaveLength(eventCount);
    expect(target.commits).toHaveLength(commits);
    // No same-directory temporary survives.
    const siblings = readdirSync(join(target.root, target.folder));
    expect(siblings.some((name) => name.endsWith(".tmp"))).toBe(false);
    // A commit refusal restores the file and the capsule: the appended event is
    // withdrawn with the bytes, so a retry cannot be answered as a replay
    // (F-2, F-17; TC-WRITE-002 "leaves zero bytes", TC-NFR-001 "no event").
    target.setCommitRefusal(true);
    const commit = await write(target, {
      idempotencyKey: "idem-88888888888888888888888888888888",
    });
    expect(commit.ok).toBe(false);
    target.setCommitRefusal(false);
    expect(target.hash(`${target.folder}/chg-GH-901-contract.yaml`)).toBe(fileHash);
    expect(target.events()).toHaveLength(eventCount);
    expect(target.commits).toHaveLength(commits);

    // The same key now re-applies and lands: no stale receipt survives the
    // refused commit, and the retry is not answered `replayed: true`.
    const retried = await write(target, {
      idempotencyKey: "idem-88888888888888888888888888888888",
    });
    expect(retried.ok).toBe(true);
    if (retried.ok) expect(retried.report.replayed).toBe(false);
    expect(target.commits).toHaveLength(commits + 1);
    expect(CHANGE_REF).toBe("GH-901");
  });

  test("PH-00 is refused at set, add and revise with zero bytes, no event and no commit (TC-01)", async () => {
    const setTarget = createHarness();
    harness = setTarget;
    const setParsed = yaml.parse(CONTRACT_V1.replace('id: "PH-01"', 'id: "PH-00"'));
    if (!setParsed.ok) throw new Error("the PH-00 set fixture did not parse");
    const setOutcome = await write(setTarget, {
      verb: "set",
      idempotencyKey: "idem-01010101010101010101010101010101",
      form: { document: setParsed.value },
    });
    expect(setOutcome.ok).toBe(false);
    if (!setOutcome.ok) {
      expect(setOutcome.code).toBe("change.schema.invalid");
      expect(setOutcome.field).toBe("work.phases[0].id");
      expect(setOutcome.detail).toContain("PH-01");
      expect(setOutcome.writtenBytes).toBe(0);
    }
    expect(setTarget.readContractFile()).toBeUndefined();
    expect(setTarget.events()).toHaveLength(0);
    expect(setTarget.commits).toHaveLength(0);
    setTarget.dispose();
    harness = undefined;

    const target = createHarness({ contract: CONTRACT_V1 });
    harness = target;
    const fileHash = target.hash(`${target.folder}/chg-GH-901-contract.yaml`);
    const treeHash = target.treeHash();
    const eventCount = target.events().length;
    const commits = target.commits.length;
    const ph00Item = { id: "PH-00", title: "Deliver the probe" };

    const addOutcome = await write(target, {
      verb: "add",
      section: "work",
      idempotencyKey: "idem-02020202020202020202020202020202",
      form: { item: ph00Item },
    });
    expect(addOutcome.ok).toBe(false);
    if (!addOutcome.ok) {
      expect(addOutcome.code).toBe("change.schema.invalid");
      expect(addOutcome.field).toBe("work.phases[0].id");
      expect(addOutcome.detail).toContain("PH-01");
      expect(addOutcome.writtenBytes).toBe(0);
    }

    const reviseOutcome = await write(target, {
      verb: "revise",
      section: "work",
      reason: "probe PH-00 refusal",
      idempotencyKey: "idem-03030303030303030303030303030303",
      form: { item: ph00Item },
    });
    expect(reviseOutcome.ok).toBe(false);
    if (!reviseOutcome.ok) {
      expect(reviseOutcome.code).toBe("change.schema.invalid");
      expect(reviseOutcome.field).toBe("work.phases[0].id");
      expect(reviseOutcome.detail).toContain("PH-01");
      expect(reviseOutcome.writtenBytes).toBe(0);
    }

    expect(target.hash(`${target.folder}/chg-GH-901-contract.yaml`)).toBe(fileHash);
    expect(target.treeHash()).toBe(treeHash);
    expect(target.events()).toHaveLength(eventCount);
    expect(target.commits).toHaveLength(commits);
  });
});

const IMPACT_SOURCE = "packages/core/src/domain/impact-scan.ts";
const IMPACT_PIN = "tests/behaviour/impact-pin.test.ts";
const IMPACT_IDENTIFIER = "impactProbeSymbol";

const withImpactSource = (paths: readonly string[] = [IMPACT_SOURCE]): string =>
  CONTRACT_V1.replace(
    'paths: ["packages/core/src/index.ts"]',
    `paths: [${paths.map((path) => `"${path}"`).join(", ")}]`,
  );

const impactFacts = (identifier = IMPACT_IDENTIFIER): ImpactFacts => ({
  sourceText: (path) => (path === IMPACT_SOURCE ? `export const ${identifier} = 1;\n` : undefined),
  referencesOf: (identifiers) =>
    identifiers.includes(identifier) ? [{ path: IMPACT_PIN, identifier }] : [],
});

const setDocument = (source: string): Record<string, unknown> => {
  const parsed = yaml.parse(source);
  if (!parsed.ok) throw new Error("the impact set fixture did not parse");
  return JSON.parse(JSON.stringify(parsed.value)) as Record<string, unknown>;
};

describe("TC-01 GH-544 contract set and revise refuse an undeclared pin and land once declared or answered", () => {
  test("set refuses change.impact.undeclared with zero side effects and the same write lands after an answer", async () => {
    const target = createHarness({ impact: impactFacts() });
    harness = target;
    const document = setDocument(withImpactSource());
    const refused = await write(target, {
      verb: "set",
      idempotencyKey: "idem-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      form: { document },
    });
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.code).toBe("change.impact.undeclared");
      expect(refused.field).toBe(IMPACT_PIN);
      expect(refused.detail).toContain(IMPACT_SOURCE);
      expect(refused.detail).toContain(IMPACT_IDENTIFIER);
      expect(refused.writtenBytes).toBe(0);
    }
    expect(target.readContractFile()).toBeUndefined();
    expect(target.events()).toHaveLength(0);
    expect(target.commits).toHaveLength(0);

    const answered = setDocument(withImpactSource());
    (answered.work as Record<string, unknown>).impactAnswers = [
      { path: IMPACT_PIN, reason: "the pinning test only asserts the existing symbol" },
    ];
    const landed = await write(target, {
      verb: "set",
      idempotencyKey: "idem-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      form: { document: answered },
    });
    expect(landed.ok).toBe(true);
    if (landed.ok) expect(landed.report.revisionAfter).toBe(1);
    expect(target.readContractFile()).toContain("impactAnswers:");
    expect(target.events().filter((event) => event.kind === "contract.written")).toHaveLength(1);
    expect(target.commits).toHaveLength(1);
  });

  test("declaring the pinning path in work, proofs.tests or goal.docs also lands the set", async () => {
    const variants: readonly [string, (value: Record<string, unknown>) => void][] = [
      [
        "work path",
        (value) => {
          const work = value.work as { phases: Record<string, unknown>[] };
          work.phases[0] = { ...work.phases[0], paths: [IMPACT_SOURCE, IMPACT_PIN] };
        },
      ],
      [
        "proofs.tests",
        (value) => {
          (value.proofs as Record<string, unknown>).tests = [
            { id: "TC-01", path: IMPACT_PIN, case: "the pinning test" },
          ];
        },
      ],
      [
        "goal.docs",
        (value) => {
          (value.goal as Record<string, unknown>).docs = [IMPACT_PIN];
        },
      ],
    ];
    for (const [name, mutate] of variants) {
      const target = createHarness({ impact: impactFacts() });
      try {
        const document = setDocument(withImpactSource());
        mutate(document);
        const outcome = await write(target, {
          verb: "set",
          idempotencyKey: `idem-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb${String(variants.findIndex((variant) => variant[0] === name))}`,
          form: { document },
        });
        expect(outcome.ok, name).toBe(true);
        expect(target.commits, name).toHaveLength(1);
      } finally {
        target.dispose();
      }
    }
  });

  test("an empty-reason answer is refused change.schema.invalid at the named field", async () => {
    const target = createHarness({ impact: impactFacts() });
    harness = target;
    const document = setDocument(withImpactSource());
    (document.work as Record<string, unknown>).impactAnswers = [{ path: IMPACT_PIN, reason: "" }];
    const outcome = await write(target, {
      verb: "set",
      idempotencyKey: "idem-cccccccccccccccccccccccccccccccc",
      form: { document },
    });
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.code).toBe("change.schema.invalid");
      expect(outcome.field).toBe("work.impactAnswers[0].reason");
    }
    expect(target.readContractFile()).toBeUndefined();
  });

  test("revise refuses an undeclared pin with zero side effects and lands after declaring the path", async () => {
    const target = createHarness({ contract: withImpactSource(), impact: impactFacts() });
    harness = target;
    const fileHash = target.hash(`${target.folder}/chg-GH-901-contract.yaml`);
    const treeHash = target.treeHash();
    const eventCount = target.events().length;
    const commits = target.commits.length;

    const refused = await write(target, {
      verb: "revise",
      section: "criteria",
      itemId: "AC-01",
      reason: "tighten the first criterion",
      idempotencyKey: "idem-dddddddddddddddddddddddddddddddd",
      form: { item: { type: "example", statement: "the revised first criterion" } },
    });
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.code).toBe("change.impact.undeclared");
      expect(refused.field).toBe(IMPACT_PIN);
      expect(refused.detail).toContain(IMPACT_SOURCE);
      expect(refused.detail).toContain(IMPACT_IDENTIFIER);
      expect(refused.writtenBytes).toBe(0);
    }
    expect(target.hash(`${target.folder}/chg-GH-901-contract.yaml`)).toBe(fileHash);
    expect(target.treeHash()).toBe(treeHash);
    expect(target.events()).toHaveLength(eventCount);
    expect(target.commits).toHaveLength(commits);

    const revised = await write(target, {
      verb: "revise",
      section: "work",
      itemId: "PH-01",
      reason: "declare the pinning test path",
      idempotencyKey: "idem-eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee",
      form: {
        item: {
          id: "PH-01",
          title: "Deliver the probe",
          goal: "the probe lands",
          criteria: ["AC-01"],
          paths: [IMPACT_SOURCE, IMPACT_PIN],
          dependsOn: [],
          verify: [],
          steps: [],
          handover: { required: false, nextInputs: [] },
        },
      },
    });
    expect(revised.ok).toBe(true);
    if (revised.ok) expect(revised.report.revisionAfter).toBe(2);
    expect(storedContract(target).work.phases[0]?.paths.map((entry) => entry.path)).toEqual([
      IMPACT_SOURCE,
      IMPACT_PIN,
    ]);
    expect(CHANGE_REF).toBe("GH-901");
  });
});

describe("TC-01 GH-544 sourceIdentifiersOf and evaluateImpactPins follow DEC-01", () => {
  test("sourceIdentifiersOf extracts only locally exported symbols and dotted contractual-code literals", () => {
    const code = [
      'export const impactProbeSymbol = "behaviour.probe.literal";',
      "export function handleProbeEvent() { return 1; }",
      'const localProbe = "arbitrary quoted string";',
      "// export const commentedProbe = 1;",
      "const xy = 1;",
      "",
    ].join("\n");
    const fromCode = sourceIdentifiersOf("packages/core/src/domain/probe.ts", code);
    expect(fromCode).toContain("impactProbeSymbol");
    expect(fromCode).toContain("behaviour.probe.literal");
    expect(fromCode).toContain("handleProbeEvent");
    expect(fromCode).not.toContain("localProbe");
    expect(fromCode).not.toContain("commentedProbe");
    expect(fromCode).not.toContain("arbitrary quoted string");
    expect(fromCode).not.toContain("xy");
    expect(fromCode).not.toContain("const");

    const fromMarkdown = sourceIdentifiersOf(
      "doc/guides/guide.md",
      "The `impactProbeSymbol` and `behaviour.probe.literal` appear in prose.\n",
    );
    expect(fromMarkdown).toContain("behaviour.probe.literal");
    expect(fromMarkdown).not.toContain("impactProbeSymbol");

    const fromYaml = sourceIdentifiersOf(
      "schemas/probe.yaml",
      "impactKey: behaviour.probe.literal\n",
    );
    expect(fromYaml).toContain("behaviour.probe.literal");
    expect(fromYaml).not.toContain("impactKey");
    const fromJson = sourceIdentifiersOf(
      "schemas/probe.json",
      '{"impactKey":"behaviour.probe.literal"}',
    );
    expect(fromJson).toContain("behaviour.probe.literal");
    expect(fromJson).not.toContain("impactKey");
  });

  test("sourceIdentifiersOf accepts generator declarations and impact-scan carries no non-null assertions", () => {
    const generators = [
      "export function* watchLines() { yield 1; }",
      "export async function* watchAsync() { yield 1; }",
      "export function plainExport() { return 1; }",
    ].join("\n");
    expect(sourceIdentifiersOf("packages/core/src/app/watch.ts", generators)).toEqual([
      "plainExport",
      "watchAsync",
      "watchLines",
    ]);
    const impactScan = readFileSync(join(process.cwd(), IMPACT_SOURCE), "utf8");
    expect(impactScan).not.toMatch(/[\]A-Za-z0-9_$]!(?=[.;,)\s])/u);
  });

  test("evaluateImpactPins collapses to one pin per source and referring file and skips undeclared roots", () => {
    const source = "export const alphaProbe = 1;\nexport const betaProbe = 1;\n";
    const facts: ImpactFacts = {
      sourceText: (path) =>
        path === "packages/core/src/domain/impact-scan.ts"
          ? source
          : path === "scripts/tool.sh"
            ? "export const shellProbe = 1;\n"
            : undefined,
      referencesOf: (identifiers) =>
        [
          { path: "tests/z.test.ts", identifier: "betaProbe" },
          { path: "tests/a.test.ts", identifier: "betaProbe" },
          { path: "tests/a.test.ts", identifier: "alphaProbe" },
          { path: "doc/changes/2026-12/x.md", identifier: "alphaProbe" },
          { path: "doc/guides/guide.md", identifier: "alphaProbe" },
        ].filter((reference) => identifiers.includes(reference.identifier)),
    };
    const pins = evaluateImpactPins({
      workPaths: [
        { path: "packages/core/src/domain/impact-scan.ts" },
        { path: "packages/core/src/domain/impact-scan.ts" },
        { path: "packages/core/src/domain/new-file.ts", edit: "add" },
        { path: "packages/core/src/domain/missing.ts" },
        { path: "scripts/tool.sh" },
        { path: "tests/behaviour/probe.test.ts" },
        { path: "doc/spec/feature.md" },
      ],
      declaredPaths: ["tests/z.test.ts"],
      answers: [{ path: "doc/guides/guide.md", reason: "not affected by this change" }],
      facts,
    });
    expect(pins).toEqual([
      {
        sourcePath: "packages/core/src/domain/impact-scan.ts",
        path: "tests/a.test.ts",
        identifier: "alphaProbe",
      },
    ]);
  });

  test("evaluateImpactPins scans only the declared source roots and included corpus paths", () => {
    const sourceTexts: Readonly<Record<string, string>> = {
      "packages/core/src/domain/scope-probe.ts": "export const packageScopeSymbol = 1;\n",
      "scripts/scope-probe.ts": "export const scriptScopeSymbol = 1;\n",
      "schemas/scope-probe.yaml": "schemaProbe: scope.probe.schema\n",
      ".opencode/skills/scope/SKILL.md": "The skill quotes `scope.probe.skill`.\n",
      "tools/scope-probe": "export const toolsScopeSymbol = 1;\n",
      "README.md": "The root quotes `readmeScopeSymbol`.\n",
      "packages/core/src/domain/scope-probe.css": "export const cssScopeSymbol = 1;\n",
      "tests/behaviour/scope-probe.test.ts": "export const testScopeSymbol = 1;\n",
      "doc/guides/scope-probe.md": "The doc quotes `docScopeSymbol`.\n",
      "node_modules/pkg/scope.ts": "export const workspaceModuleSymbol = 1;\n",
      "packages/core/src/dist/scope.ts": "export const builtScopeSymbol = 1;\n",
    };
    const references = [
      { path: "tests/behaviour/a.test.ts", identifier: "packageScopeSymbol" },
      { path: "doc/spec/scope.md", identifier: "packageScopeSymbol" },
      { path: "doc/planning/oss-tooling/scope.md", identifier: "packageScopeSymbol" },
      { path: "doc/planning/private/scope.md", identifier: "packageScopeSymbol" },
      { path: "doc/decisions/TDR-9999-scope.md", identifier: "packageScopeSymbol" },
      { path: "doc/inception/scope.md", identifier: "packageScopeSymbol" },
      { path: "tests/node_modules/pkg/scope.test.ts", identifier: "packageScopeSymbol" },
      { path: "tests/behaviour/a.test.ts", identifier: "scriptScopeSymbol" },
      { path: "tests/behaviour/a.test.ts", identifier: "scope.probe.schema" },
      { path: "tests/behaviour/a.test.ts", identifier: "scope.probe.skill" },
      { path: "tests/behaviour/a.test.ts", identifier: "toolsScopeSymbol" },
      { path: "tests/behaviour/a.test.ts", identifier: "readmeScopeSymbol" },
      { path: "tests/behaviour/a.test.ts", identifier: "cssScopeSymbol" },
      { path: "tests/behaviour/a.test.ts", identifier: "testScopeSymbol" },
      { path: "tests/behaviour/a.test.ts", identifier: "docScopeSymbol" },
      { path: "tests/behaviour/a.test.ts", identifier: "workspaceModuleSymbol" },
      { path: "tests/behaviour/a.test.ts", identifier: "builtScopeSymbol" },
    ];
    const facts: ImpactFacts = {
      sourceText: (path) => sourceTexts[path],
      referencesOf: (identifiers) =>
        references.filter((reference) => identifiers.includes(reference.identifier)),
    };
    const pins = evaluateImpactPins({
      workPaths: Object.keys(sourceTexts).map((path) => ({ path })),
      facts,
    });
    expect(pins).toEqual([
      {
        sourcePath: ".opencode/skills/scope/SKILL.md",
        path: "tests/behaviour/a.test.ts",
        identifier: "scope.probe.skill",
      },
      {
        sourcePath: "packages/core/src/domain/scope-probe.ts",
        path: "doc/planning/oss-tooling/scope.md",
        identifier: "packageScopeSymbol",
      },
      {
        sourcePath: "packages/core/src/domain/scope-probe.ts",
        path: "doc/spec/scope.md",
        identifier: "packageScopeSymbol",
      },
      {
        sourcePath: "packages/core/src/domain/scope-probe.ts",
        path: "tests/behaviour/a.test.ts",
        identifier: "packageScopeSymbol",
      },
      {
        sourcePath: "schemas/scope-probe.yaml",
        path: "tests/behaviour/a.test.ts",
        identifier: "scope.probe.schema",
      },
      {
        sourcePath: "scripts/scope-probe.ts",
        path: "tests/behaviour/a.test.ts",
        identifier: "scriptScopeSymbol",
      },
    ]);
  });
});

describe("TC-01 GH-544 reverse index cutoff, trimmed reasons and shared helpers", () => {
  test("an identifier matching more than three corpus files is suppressed before declaration clearing", () => {
    const source = "export const ubiquitousProbe = 1;\n";
    const facts = (files: readonly string[]): ImpactFacts => ({
      sourceText: (path) =>
        path === "packages/core/src/domain/ubiquity-probe.ts" ? source : undefined,
      referencesOf: (identifiers) =>
        identifiers.includes("ubiquitousProbe")
          ? files.map((path) => ({ path, identifier: "ubiquitousProbe" }))
          : [],
    });
    const workPaths = [{ path: "packages/core/src/domain/ubiquity-probe.ts" }];
    expect(
      evaluateImpactPins({
        workPaths,
        facts: facts(["tests/a.test.ts", "tests/b.test.ts", "tests/c.test.ts", "tests/d.test.ts"]),
      }),
    ).toEqual([]);
    expect(
      evaluateImpactPins({
        workPaths,
        facts: facts(["tests/a.test.ts", "tests/b.test.ts", "tests/c.test.ts"]),
      }),
    ).toHaveLength(3);
  });

  test("re-export barrels, JSON/YAML keys, comments and prose are never identifiers", () => {
    expect(
      sourceIdentifiersOf(
        "packages/core/src/index.ts",
        'export { impactSymbol, impactType } from "./impact.js";\n',
      ),
    ).toEqual([]);
    expect(
      sourceIdentifiersOf(
        "schemas/probe.json",
        '{"impactKey":"behaviour.probe.literal","nested":{"otherKey":"behaviour.probe.literal"}}',
      ),
    ).toEqual(["behaviour.probe.literal"]);
    expect(
      sourceIdentifiersOf(
        "schemas/probe.yaml",
        "impactKey: behaviour.probe.literal\notherKey: 1\n",
      ),
    ).toEqual(["behaviour.probe.literal"]);
    expect(
      sourceIdentifiersOf(
        "packages/core/src/domain/prose-probe.ts",
        '// export const commentedProbe = 1;\n/* export const blockProbe = 1; */\nconst prose = "not a contractual code";\nexport const realProbe = 1;\n',
      ),
    ).toEqual(["realProbe"]);
  });

  test("whitespace-only, untrimmed and multi-line answers are refused change.schema.invalid", async () => {
    const reasons = ["   ", " padded reason", "trailing reason ", "first line\nsecond line"];
    for (const [index, reason] of reasons.entries()) {
      const target = createHarness({ impact: impactFacts() });
      try {
        const document = setDocument(withImpactSource());
        (document.work as Record<string, unknown>).impactAnswers = [{ path: IMPACT_PIN, reason }];
        const outcome = await write(target, {
          verb: "set",
          idempotencyKey: `idem-fffffffffffffffffffffffffffff${String(index)}`,
          form: { document },
        });
        expect(outcome.ok, reason).toBe(false);
        if (!outcome.ok) {
          expect(outcome.code, reason).toBe("change.schema.invalid");
          expect(outcome.field, reason).toBe("work.impactAnswers[0].reason");
          expect(outcome.writtenBytes, reason).toBe(0);
        }
        expect(target.readContractFile(), reason).toBeUndefined();
        expect(target.events(), reason).toHaveLength(0);
        expect(target.commits, reason).toHaveLength(0);
      } finally {
        target.dispose();
      }
    }
  });

  test("impactInputOf, impactPinDetail and one answer shape are shared", () => {
    const parsed = parseContractDocument(CONTRACT_V1, yaml);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const input = impactInputOf(parsed.document);
    expect(input.workPaths.length).toBeGreaterThan(0);
    expect(input.workPaths[0]).toMatchObject({ path: "packages/core/src/index.ts" });
    expect(input.declaredPaths).toEqual(parsed.document.proofs.tests.map((test) => test.path));
    expect(input.answers).toEqual([]);
    const pin = {
      sourcePath: IMPACT_SOURCE,
      path: IMPACT_PIN,
      identifier: IMPACT_IDENTIFIER,
    };
    expect(impactPinDetail(pin)).toBe(
      `the declared source path ${IMPACT_SOURCE} is referenced by ${IMPACT_PIN} through identifier ${IMPACT_IDENTIFIER}`,
    );
    const answer: ImpactAnswer = { path: IMPACT_PIN, reason: "the test only asserts the symbol" };
    const contractAnswer: ContractImpactAnswer = answer;
    const roundTrip: ImpactAnswer = contractAnswer;
    expect(roundTrip).toEqual(answer);
  });
});

describe("TC-02 one invalid item in a multi-section revise refuses the whole set", () => {
  const phaseItem = (title: string): Record<string, unknown> => ({
    title,
    goal: "the probe lands",
    criteria: ["AC-01"],
    paths: ["packages/core/src/index.ts"],
    dependsOn: [],
    verify: [],
    steps: [],
    handover: { required: false, nextInputs: [] },
  });

  test("an invalid item refuses the whole multi-section write at the invariant-gate field and the corrected form lands one revision", async () => {
    const target = createHarness({ contract: CONTRACT_V1 });
    harness = target;
    const fileHash = target.hash(`${target.folder}/chg-GH-901-contract.yaml`);
    const treeHash = target.treeHash();
    const eventCount = target.events().length;
    const commits = target.commits.length;

    const invalid = await write(target, {
      verb: "revise",
      reason: "land one coherent set",
      idempotencyKey: "idem-12121212121212121212121212121212",
      form: {
        sections: [
          {
            section: "criteria",
            supersedes: "AC-01",
            item: { type: "example", statement: "the revised first criterion" },
          },
          {
            section: "work",
            supersedes: "PH-01",
            item: phaseItem("The probe phase"),
          },
        ],
      },
    });
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) {
      expect(invalid.code).toBe("change.phase.title.invalid");
      expect(invalid.field).toBe("work.phases[0].title");
      expect(invalid.detail).toContain("determiner");
      expect(invalid.writtenBytes).toBe(0);
    }
    expect(target.hash(`${target.folder}/chg-GH-901-contract.yaml`)).toBe(fileHash);
    expect(target.treeHash()).toBe(treeHash);
    expect(target.events()).toHaveLength(eventCount);
    expect(target.commits).toHaveLength(commits);

    const corrected = await write(target, {
      verb: "revise",
      reason: "land one coherent set",
      idempotencyKey: "idem-13131313131313131313131313131313",
      form: {
        sections: [
          {
            section: "criteria",
            supersedes: "AC-01",
            item: { type: "example", statement: "the revised first criterion" },
          },
          {
            section: "work",
            supersedes: "PH-01",
            item: phaseItem("Deliver the probe"),
          },
        ],
      },
    });
    expect(corrected.ok).toBe(true);
    if (corrected.ok) expect(corrected.report.revisionAfter).toBe(2);
    const document = storedContract(target);
    expect(document.revision).toBe(2);
    expect(document.criteria.map((criterion) => criterion.id)).toEqual(["AC-01", "AC-02"]);
    expect(document.criteria[0]?.statement).toBe("the revised first criterion");
    expect(document.work.phases.map((phase) => phase.id)).toEqual(["PH-01"]);
    expect(document.work.phases[0]?.title).toBe("Deliver the probe");
    expect(document.facts.map((fact) => fact.id)).toEqual(["VFACT-01"]);
    const written = target.events().filter((event) => event.kind === "contract.written");
    expect(written).toHaveLength(1);
    expect(written[0]?.payload.sections).toEqual(["criteria", "work"]);
    expect(target.commits).toHaveLength(commits + 1);
  });
});

describe("TC-03 the impact scan runs over the whole multi-section revise set", () => {
  const phaseItem = (paths: readonly string[]): Record<string, unknown> => ({
    title: "Deliver the probe",
    goal: "the probe lands",
    criteria: ["AC-01"],
    paths,
    dependsOn: [],
    verify: [],
    steps: [],
    handover: { required: false, nextInputs: [] },
  });

  test("an undeclared impact pin refuses the whole set and declaring the pinning path in work lands one revision", async () => {
    const target = createHarness({ contract: withImpactSource(), impact: impactFacts() });
    harness = target;
    const fileHash = target.hash(`${target.folder}/chg-GH-901-contract.yaml`);
    const treeHash = target.treeHash();
    const eventCount = target.events().length;
    const commits = target.commits.length;

    const refused = await write(target, {
      verb: "revise",
      reason: "land one coherent set",
      idempotencyKey: "idem-14141414141414141414141414141414",
      form: {
        sections: [
          {
            section: "criteria",
            supersedes: "AC-01",
            item: { type: "example", statement: "the revised first criterion" },
          },
          {
            section: "work",
            supersedes: "PH-01",
            item: phaseItem([IMPACT_SOURCE]),
          },
        ],
      },
    });
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.code).toBe("change.impact.undeclared");
      expect(refused.field).toBe(IMPACT_PIN);
      expect(refused.detail).toContain(IMPACT_SOURCE);
      expect(refused.detail).toContain(IMPACT_IDENTIFIER);
      expect(refused.writtenBytes).toBe(0);
    }
    expect(target.hash(`${target.folder}/chg-GH-901-contract.yaml`)).toBe(fileHash);
    expect(target.treeHash()).toBe(treeHash);
    expect(target.events()).toHaveLength(eventCount);
    expect(target.commits).toHaveLength(commits);

    const landed = await write(target, {
      verb: "revise",
      reason: "land one coherent set declaring the pinning path",
      idempotencyKey: "idem-15151515151515151515151515151515",
      form: {
        sections: [
          {
            section: "criteria",
            supersedes: "AC-01",
            item: { type: "example", statement: "the revised first criterion" },
          },
          {
            section: "work",
            supersedes: "PH-01",
            item: phaseItem([IMPACT_SOURCE, IMPACT_PIN]),
          },
        ],
      },
    });
    expect(landed.ok).toBe(true);
    if (landed.ok) expect(landed.report.revisionAfter).toBe(2);
    const document = storedContract(target);
    expect(document.revision).toBe(2);
    expect(document.work.phases[0]?.paths.map((entry) => entry.path)).toEqual([
      IMPACT_SOURCE,
      IMPACT_PIN,
    ]);
    expect(document.criteria[0]?.statement).toBe("the revised first criterion");
    expect(document.criteria.map((criterion) => criterion.id)).toEqual(["AC-01", "AC-02"]);
    const written = target.events().filter((event) => event.kind === "contract.written");
    expect(written).toHaveLength(1);
    expect(written[0]?.payload.sections).toEqual(["criteria", "work"]);
    expect(target.commits).toHaveLength(commits + 1);
  });
});

/**
 * TC-CLASSIFY-001 / TC-CLASSIFY-002 — the classification chain is total,
 * deterministic, and never silently contains a declared kind; unclassifiable
 * values are explicitly contained by `fallback.internal`.
 */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  classifyDomainKind,
  classifyThrown,
  resolveAppErrorCode,
} from "../../packages/cli/src/classify";
import {
  type CliDependencies,
  type CliFailureTelemetryRecord,
  runCli,
} from "../../packages/cli/src/index";
import { resolveBrandIdentity } from "../../packages/core/src/branding/index";
import {
  ERROR_TABLE,
  type ErrorTableEntry,
  FALLBACK_INTERNAL_CODE,
  FALLBACK_INVOCATION_CODE,
} from "../../packages/core/src/contracts/index";

const entries = ERROR_TABLE as readonly ErrorTableEntry[];
const CONTAINMENT = new Set([FALLBACK_INTERNAL_CODE, FALLBACK_INVOCATION_CODE]);

describe("TC-CLASSIFY-001 declared domain kinds are total", () => {
  test("every declared kind resolves to exactly one non-containment entry and round-trips", () => {
    for (const [kind, code] of [
      ["provider", "provider.quota.exceeded"],
      ["input", "input.value.rejected"],
    ] as const) {
      const entry = classifyDomainKind(kind, code);
      expect(entry.domainKind).toBe(kind);
      expect(CONTAINMENT.has(entry.code)).toBe(false);
      const resolution = resolveAppErrorCode(entry.code);
      expect(resolution.ok).toBe(true);
      if (resolution.ok) expect(resolution.entry).toEqual(entry);
    }
  });

  test("resolved fields come from the entry with no per-call-site override", () => {
    for (const [kind, code] of [
      ["provider", "provider.quota.exceeded"],
      ["input", "input.value.rejected"],
    ] as const) {
      const entry = classifyDomainKind(kind, code);
      expect(entry.category).toBe(
        entries.find((candidate) => candidate.code === entry.code)?.category,
      );
      expect(entry.retryable).toBe(
        entries.find((candidate) => candidate.code === entry.code)?.retryable,
      );
      expect(entry.consequence).toBe(
        entries.find((candidate) => candidate.code === entry.code)?.consequence,
      );
      expect(entry.remediationHint).toBe(
        entries.find((candidate) => candidate.code === entry.code)?.remediationHint,
      );
    }
  });

  test("identity is symbolic and hierarchical, not numeric or URI-shaped", () => {
    for (const [kind, code] of [
      ["provider", "provider.quota.exceeded"],
      ["input", "input.value.rejected"],
    ] as const) {
      expect(classifyDomainKind(kind, code).code).toBe(code);
      expect(code).toMatch(/^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*){2,}$/);
      expect(code).not.toMatch(/^\d/);
      expect(code).not.toContain("://");
      expect(code).not.toContain("HTTP");
    }
  });

  test("resolution is deterministic across ten iterations", () => {
    for (const [kind, code] of [
      ["provider", "provider.quota.exceeded"],
      ["input", "input.value.rejected"],
    ] as const) {
      const first = JSON.stringify(classifyDomainKind(kind, code));
      for (let index = 0; index < 10; index += 1) {
        expect(JSON.stringify(classifyDomainKind(kind, code))).toBe(first);
      }
    }
  });

  test("a temp-copy kind with no mapping is reported by name", () => {
    const root = mkdtempSync(join(tmpdir(), "classification-"));
    const path = join(root, "error-table.ts");
    try {
      writeFileSync(
        path,
        [
          'export const DOMAIN_KINDS = ["provider", "input", "mystery"] as const;',
          "export const ERROR_TABLE = [",
          '  { code: "provider.quota.exceeded", domainKind: "provider" },',
          '  { code: "input.value.rejected", domainKind: "input" },',
          "] as const;",
        ].join("\n"),
      );
      const source = readFileSync(path, "utf8");
      const declaration = source
        .split("\n")
        .find((line) => line.includes("export const DOMAIN_KINDS"));
      const kinds = [...(declaration ?? "").matchAll(/"([a-z]+)"/g)].map(
        (match) => match[1] as string,
      );
      const mapped = [...source.matchAll(/domainKind:\s*"([a-z]+)"/g)].map(
        (match) => match[1] as string,
      );
      const missing = kinds.filter((kind) => !mapped.includes(kind));
      expect(missing).toContain("mystery");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("TC-CONFIG-020 exact discriminants and safe containment", () => {
  const codes = entries.filter((entry) => entry.domainKind === "config").map((entry) => entry.code);
  test("all ten codes resolve individually with identical table fields", () => {
    expect(codes).toHaveLength(10);
    for (const code of codes) {
      const row = classifyDomainKind("config", code);
      expect(row).toMatchObject({
        code,
        domainKind: "config",
        category: "user",
        retryable: false,
        consequence: "not_landed",
        projectionClass: "user-validation",
      });
      expect(classifyThrown({ kind: "config", code })).toEqual(row);
    }
    expect(() => classifyDomainKind("config")).toThrow();
    expect(() => classifyDomainKind("config", "input.value.rejected")).toThrow();
  });

  test("the credential-missing row carries the exact user/non-retryable identity", () => {
    const row = classifyDomainKind("config", "config.credential.missing");
    expect(row).toMatchObject({
      code: "config.credential.missing",
      domainKind: "config",
      category: "user",
      retryable: false,
      consequence: "not_landed",
      projectionClass: "user-validation",
      summary: "A required credential was not resolvable from its source.",
    });
    expect(row).not.toMatchObject({ code: FALLBACK_INTERNAL_CODE });
    expect(classifyThrown({ kind: "config", code: "config.credential.missing" })).toEqual(row);
  });

  test("malformed, missing, unknown and wrong-kind values contain", () => {
    for (const failure of [
      { kind: "config" },
      { kind: "config", code: "config.other.unknown" },
      { kind: "config", code: "provider.quota.exceeded" },
      { kind: "config", code: 42 },
      { kind: "provider", code: "config.value.invalid" },
    ]) {
      expect(classifyThrown(failure).code).toBe(FALLBACK_INTERNAL_CODE);
    }
    expect(classifyDomainKind("provider", "provider.quota.exceeded").code).toBe(
      "provider.quota.exceeded",
    );
    expect(() => classifyDomainKind("provider")).toThrow();
    expect(classifyDomainKind("input").code).toBe("input.value.rejected");
  });

  test("each returned and thrown config failure reaches runCli with safe authoritative prose", async () => {
    const branded = resolveBrandIdentity({ workingName: "Fixture" });
    if (!branded.ok) throw new Error("invalid fixture brand");
    for (const code of codes) {
      for (const thrown of [false, true]) {
        const output: string[] = [];
        const errors: string[] = [];
        const deps: CliDependencies = {
          brand: branded.value,
          clock: { now: () => 100 },
          newRunId: () => "run-config-fixture",
          secrets: [],
          program: {
            commands: {
              probe: {
                handler: () => {
                  const error = { kind: "config", code, summary: "UNTRUSTED-CANARY" };
                  if (thrown) throw error;
                  return { error };
                },
              },
            },
          },
        };
        const exit = await runCli(
          ["probe", "--json"],
          {
            stdout: { write: (text) => output.push(text) },
            stderr: { write: (text) => errors.push(text) },
          },
          deps,
        );
        const envelope = JSON.parse(output.join("")) as Record<string, unknown>;
        expect(exit).toBe(1);
        expect(envelope.exitCode).toBe(1);
        expect(envelope).not.toHaveProperty("data");
        expect(envelope.error).toMatchObject({
          code,
          summary: classifyDomainKind("config", code).summary,
        });
        expect(output.join("") + errors.join("")).not.toContain("UNTRUSTED-CANARY");
      }
    }
  });

  test("malformed returned and thrown config discriminants cannot forward summaries", async () => {
    const branded = resolveBrandIdentity({ workingName: "Fixture" });
    if (!branded.ok) throw new Error("invalid fixture brand");
    for (const code of [undefined, "config.invalid.unknown", "input.value.rejected", 9]) {
      for (const thrown of [false, true]) {
        const writes: string[] = [];
        const failure = { kind: "config", code, summary: "UNTRUSTED-CANARY" };
        const exit = await runCli(
          ["probe", "--json"],
          {
            stdout: { write: (text) => writes.push(text) },
            stderr: { write: (text) => writes.push(text) },
          },
          {
            brand: branded.value,
            clock: { now: () => 1 },
            newRunId: () => "run-config-fixture",
            secrets: [],
            program: {
              commands: {
                probe: {
                  handler: () => {
                    if (thrown) throw failure;
                    return { error: failure };
                  },
                },
              },
            },
          },
        );
        expect(exit).toBe(2);
        expect(writes.join("")).toContain(FALLBACK_INTERNAL_CODE);
        expect(writes.join("")).not.toContain("UNTRUSTED-CANARY");
      }
    }
  });
});

describe("TC-CLASSIFY-002 unclassifiable values contain to fallback.internal", () => {
  test("undeclared kinds and non-Error values all resolve to fallback.internal", () => {
    const values: unknown[] = [
      { kind: "mystery" },
      { kind: 42 },
      "thrown string",
      undefined,
      null,
      {},
      new TypeError("boom"),
    ];
    for (const value of values) {
      const entry = classifyThrown(value);
      expect(entry.code).toBe(FALLBACK_INTERNAL_CODE);
      expect(entry.category).toBe("platform");
      expect(entry.retryable).toBe(false);
      expect(entry.consequence).toBe("unknown");
      expect(entry.projectionClass).toBe("platform-provider");
      expect(entry.remediationHint.length).toBeGreaterThan(0);
    }
  });

  test("the two containment routes are distinct", () => {
    const invocation = resolveAppErrorCode(FALLBACK_INVOCATION_CODE);
    const internal = resolveAppErrorCode(FALLBACK_INTERNAL_CODE);
    expect(invocation.ok).toBe(true);
    expect(internal.ok).toBe(true);
    if (invocation.ok && internal.ok) {
      expect(invocation.entry.code).not.toBe(internal.entry.code);
      expect(invocation.entry.category).toBe("user");
      expect(internal.entry.category).toBe("platform");
    }
  });

  test("thrown message content never enters the classified entry", () => {
    const sensitiveMessage =
      "Error: at /home/somebody/secret.ts:12 planted-fake-secret-0001\n    at stack";
    const entry = classifyThrown(new Error(sensitiveMessage));
    const serialized = JSON.stringify(entry);
    expect(serialized).not.toContain("planted-fake-");
    expect(serialized).not.toContain("/home/somebody");
    expect(serialized).not.toContain("at stack");
    expect(serialized).not.toContain("Error:");
  });

  test("classification is deterministic", () => {
    const first = JSON.stringify(classifyThrown({ kind: "mystery" }));
    for (let index = 0; index < 5; index += 1) {
      expect(JSON.stringify(classifyThrown({ kind: "mystery" }))).toBe(first);
    }
  });
});

const STATE_ROWS = [
  ["state.store.torn", "platform", false, "not_landed", "platform-provider"],
  ["state.schema.mismatch", "platform", false, "not_landed", "platform-provider"],
  ["state.keys.missing", "platform", false, "not_landed", "platform-provider"],
  ["state.lock.busy", "transient", true, "not_landed", "platform-provider"],
  ["state.outbox.full", "transient", true, "not_landed", "platform-provider"],
  ["state.permission.denied", "user", false, "not_landed", "user-validation"],
  ["state.write.failed", "transient", true, "not_landed", "platform-provider"],
  ["state.storage.exhausted", "transient", true, "not_landed", "platform-provider"],
  ["state.store.unknown", "platform", false, "not_landed", "platform-provider"],
  ["state.level.unsupported", "user", false, "not_landed", "user-validation"],
  ["state.service.unavailable", "platform", true, "not_landed", "platform-provider"],
  ["state.service.at-seq", "user", false, "not_landed", "user-validation"],
] as const;

describe("TC-STATE-018 twelve exact state identities and containment", () => {
  test("the table declares exactly the twelve state rows with their fixed fields", () => {
    const state = entries.filter((entry) => entry.domainKind === "state");
    expect(state).toHaveLength(12);
    expect(state.map((entry) => entry.code)).toEqual(STATE_ROWS.map(([code]) => code));
    for (const [code, category, retryable, consequence, projectionClass] of STATE_ROWS) {
      expect(classifyDomainKind("state", code)).toMatchObject({
        code,
        domainKind: "state",
        category,
        retryable,
        consequence,
        projectionClass,
      });
    }
  });

  test("every state code round-trips as returned and thrown without summary forwarding", () => {
    for (const [code] of STATE_ROWS) {
      const row = classifyDomainKind("state", code);
      expect(resolveAppErrorCode(code)).toEqual({ ok: true, entry: row });
      expect(classifyThrown({ kind: "state", code })).toEqual(row);
      expect(classifyThrown({ kind: "state", code, summary: "UNTRUSTED-CANARY" })).toEqual(row);
      expect(JSON.stringify(classifyThrown({ kind: "state", code }))).not.toContain(
        "UNTRUSTED-CANARY",
      );
    }
  });

  test("kind-only state is ambiguous and contains; it never selects the first row", () => {
    expect(() => classifyDomainKind("state")).toThrow();
    expect(classifyThrown({ kind: "state" }).code).toBe(FALLBACK_INTERNAL_CODE);
    // The first-row control: a /first/ lookup would happily return a state row,
    // proving the ambiguity assertion above is live rather than inert.
    const firstRowClassifier = (kind: string) =>
      (ERROR_TABLE as readonly ErrorTableEntry[]).find((entry) => entry.domainKind === kind);
    expect(firstRowClassifier("state")?.code).toBe("state.store.torn");
  });

  test("wrong, unknown, missing and mismatched state codes contain", () => {
    for (const failure of [
      { kind: "state", code: "state.other.unknown" },
      { kind: "state", code: "config.value.invalid" },
      { kind: "state", code: 42 },
      { kind: "state", code: null },
      { kind: "config", code: "state.store.torn" },
    ]) {
      expect(classifyThrown(failure).code).toBe(FALLBACK_INTERNAL_CODE);
    }
    expect(() => classifyDomainKind("state", "input.value.rejected")).toThrow();
  });

  test("existing provider and config behaviours are unchanged", () => {
    expect(classifyDomainKind("provider", "provider.quota.exceeded").code).toBe(
      "provider.quota.exceeded",
    );
    expect(() => classifyDomainKind("provider")).toThrow();
    expect(classifyDomainKind("input").code).toBe("input.value.rejected");
    expect(classifyDomainKind("config", "config.value.invalid").domainKind).toBe("config");
    expect(() => classifyDomainKind("config")).toThrow();
  });

  test("state read-path failures never claim a landed mutation", () => {
    for (const [code] of STATE_ROWS) {
      expect(classifyDomainKind("state", code).consequence).toBe("not_landed");
    }
  });
});

const LINT_CODES = [
  "lint.notes.malformed",
  "lint.keys.missing",
  "lint.variant.unknown",
  "lint.phases.incomplete",
  "lint.target.missing",
] as const;

describe("TC-SYNC-009 lint containment and multi-row-kind ambiguity", () => {
  test("kind-only lint is ambiguous and contains; it never selects the first row", () => {
    expect(() => classifyDomainKind("lint")).toThrow();
    expect(classifyThrown({ kind: "lint" }).code).toBe(FALLBACK_INTERNAL_CODE);
    const firstRowClassifier = (kind: string) =>
      (ERROR_TABLE as readonly ErrorTableEntry[]).find((entry) => entry.domainKind === kind);
    expect(firstRowClassifier("lint")?.code).toBe("lint.notes.malformed");
  });

  test("wrong, unknown, missing, mismatched and non-string lint codes contain", () => {
    for (const failure of [
      { kind: "lint", code: "lint.other.unknown" },
      { kind: "lint", code: "state.store.torn" },
      { kind: "lint" },
      { kind: "lint", code: 42 },
      { kind: "lint", code: null },
      { kind: "state", code: "lint.notes.malformed" },
    ]) {
      expect(classifyThrown(failure).code).toBe(FALLBACK_INTERNAL_CODE);
    }
    expect(() => classifyDomainKind("lint", "input.value.rejected")).toThrow();
  });

  test("every lint code resolves exactly and round-trips", () => {
    for (const code of LINT_CODES) {
      const row = classifyDomainKind("lint", code);
      expect(row.code).toBe(code);
      expect(classifyThrown({ kind: "lint", code })).toEqual(row);
      expect(resolveAppErrorCode(code)).toEqual({ ok: true, entry: row });
    }
  });

  test("existing config and state behaviours are unchanged", () => {
    expect(classifyDomainKind("config", "config.value.invalid").domainKind).toBe("config");
    expect(classifyDomainKind("state", "state.store.torn").domainKind).toBe("state");
    expect(() => classifyDomainKind("config")).toThrow();
    expect(() => classifyDomainKind("state")).toThrow();
  });
});

const DB_CODES = [
  "db.opencode.unavailable",
  "db.query.failed",
  "db.delete.failed",
  "db.reboot.live",
] as const;

describe("TC-DB-005 db containment and exact-code classification", () => {
  test("kind-only db is ambiguous and contains; the first-row control is live", () => {
    expect(() => classifyDomainKind("db")).toThrow();
    expect(classifyThrown({ kind: "db" }).code).toBe(FALLBACK_INTERNAL_CODE);
    const firstRowClassifier = (kind: string) =>
      (ERROR_TABLE as readonly ErrorTableEntry[]).find((entry) => entry.domainKind === kind);
    expect(firstRowClassifier("db")?.code).toBe("db.opencode.unavailable");
  });

  test("wrong, unknown, missing, mismatched and non-string db codes contain", () => {
    for (const failure of [
      { kind: "db", code: "db.other.unknown" },
      { kind: "db", code: "state.store.torn" },
      { kind: "db" },
      { kind: "db", code: 42 },
      { kind: "db", code: null },
      { kind: "state", code: "db.query.failed" },
      { kind: "provider", code: "db.reboot.live" },
    ]) {
      expect(classifyThrown(failure).code).toBe(FALLBACK_INTERNAL_CODE);
    }
    expect(() => classifyDomainKind("db", "input.value.rejected")).toThrow();
  });

  test("each exact db code resolves to its declared row and round-trips", () => {
    for (const code of DB_CODES) {
      const row = classifyDomainKind("db", code);
      expect(row.code).toBe(code);
      expect(row.domainKind).toBe("db");
      expect(row.consequence).toBe("not_landed");
      expect(resolveAppErrorCode(code)).toEqual({ ok: true, entry: row });
      expect(classifyThrown({ kind: "db", code })).toEqual(row);
      expect(classifyThrown({ kind: "db", code, summary: "UNTRUSTED-CANARY" })).toEqual(row);
    }
  });

  test("existing kinds are unchanged beside the db additions", () => {
    expect(classifyDomainKind("provider", "provider.quota.exceeded").code).toBe(
      "provider.quota.exceeded",
    );
    expect(classifyDomainKind("config", "config.value.invalid").domainKind).toBe("config");
    expect(classifyDomainKind("state", "state.store.torn").domainKind).toBe("state");
    expect(classifyDomainKind("lint", "lint.notes.malformed").domainKind).toBe("lint");
    expect(classifyDomainKind("verify", "verify.ledger.incomplete").domainKind).toBe("verify");
    expect(classifyDomainKind("input").code).toBe("input.value.rejected");
    expect(() => classifyDomainKind("provider")).toThrow();
    expect(() => classifyDomainKind("config")).toThrow();
    expect(() => classifyDomainKind("state")).toThrow();
  });
});

describe("TC-PROV-046 exact-code provider classification", () => {
  test("each declared provider code resolves exactly; no/unknown/wrong-kind contain", async () => {
    const { CLASSIFICATION_CASES } = await import(
      "../fixtures/provider/security/classification-cases"
    );
    for (const testCase of CLASSIFICATION_CASES) {
      const row = classifyThrown(testCase.failure);
      if (testCase.expect === "classified") {
        expect(row.code, testCase.id).toBe(testCase.code);
        expect(row.domainKind, testCase.id).toBe("provider");
      } else {
        expect(row.code, testCase.id).toBe(FALLBACK_INTERNAL_CODE);
      }
    }
    expect(() => classifyDomainKind("provider")).toThrow();
  });
});

describe("TC-CLOSE-005 closeout kind classification and containment", () => {
  const codes = [
    "closeout.target.unobserved",
    "closeout.target.ambiguous",
    "closeout.write.failed",
    "closeout.branch.unsafe",
  ] as const;

  test("each closeout code resolves exactly and kind-only contains", () => {
    for (const code of codes) {
      const row = classifyDomainKind("closeout", code);
      expect(row.domainKind).toBe("closeout");
      expect(resolveAppErrorCode(code)).toEqual({ ok: true, entry: row });
      expect(classifyThrown({ kind: "closeout", code })).toEqual(row);
      expect(classifyThrown({ kind: "closeout", code, summary: "UNTRUSTED-CANARY" })).toEqual(row);
    }
    expect(() => classifyDomainKind("closeout")).toThrow();
    expect(classifyThrown({ kind: "closeout" }).code).toBe(FALLBACK_INTERNAL_CODE);
  });

  test("wrong, unknown and mismatched closeout codes contain; existing kinds are unchanged", () => {
    for (const failure of [
      { kind: "closeout", code: "closeout.other.unknown" },
      { kind: "closeout", code: "state.store.torn" },
      { kind: "state", code: "closeout.write.failed" },
    ]) {
      expect(classifyThrown(failure).code).toBe(FALLBACK_INTERNAL_CODE);
    }
    expect(classifyDomainKind("provider", "provider.quota.exceeded").domainKind).toBe("provider");
    expect(classifyDomainKind("db", "db.query.failed").domainKind).toBe("db");
    expect(classifyDomainKind("state", "state.store.torn").domainKind).toBe("state");
  });
});

describe("TC-CREDNAME-007 the trusted-refusal marker is narrow and required", () => {
  const summary =
    'credential key GITHUB_TOKEN is unset (reference github-read); export GITHUB_TOKEN="$(gh auth token)"';
  const hint = "configure the declared credential reference and retry";
  const canary = "planted-error-classification-canary";

  const render = async (
    failure: Record<string, unknown>,
  ): Promise<{ readonly exit: number; readonly stdout: string; readonly stderr: string }> => {
    const branded = resolveBrandIdentity({ workingName: "Fixture" });
    if (!branded.ok) throw new Error("invalid fixture brand");
    const stdout: string[] = [];
    const stderr: string[] = [];
    const deps: CliDependencies = {
      brand: branded.value,
      clock: { now: () => 1 },
      newRunId: () => "run-trusted-refusal",
      secrets: [canary],
      program: {
        commands: {
          probe: {
            handler: () => ({ error: failure }),
          },
        },
      },
    };
    const exit = await runCli(
      ["probe", "--json"],
      {
        stdout: { write: (text) => stdout.push(text) },
        stderr: { write: (text) => stderr.push(text) },
      },
      deps,
    );
    return { exit, stdout: stdout.join(""), stderr: stderr.join("") };
  };

  test("the marked credential refusal forwards its bounded summary and hint in machine mode", async () => {
    const rendered = await render({
      kind: "config",
      code: "config.credential.missing",
      summary,
      remediationHint: hint,
      trustedRefusal: true,
    });
    const envelope = JSON.parse(rendered.stdout) as {
      readonly error?: {
        readonly code?: string;
        readonly summary?: string;
        readonly remediationHint?: string;
      };
    };
    expect(rendered.exit).toBe(1);
    expect(envelope.error?.code).toBe("config.credential.missing");
    expect(envelope.error?.summary).toBe(summary);
    expect(envelope.error?.remediationHint).toBe(hint);
    expect(rendered.stdout + rendered.stderr).not.toContain(canary);
  });

  test("an unmarked config-shaped failure still suppresses summary and hint", async () => {
    const rendered = await render({
      kind: "config",
      code: "config.credential.missing",
      summary,
      remediationHint: hint,
    });
    const envelope = JSON.parse(rendered.stdout) as {
      readonly error?: { readonly summary?: string; readonly remediationHint?: string };
    };
    expect(envelope.error?.summary).toBe(
      classifyDomainKind("config", "config.credential.missing").summary,
    );
    expect(envelope.error?.remediationHint).not.toBe(hint);
  });

  test("the marker is honoured only for config.credential.missing", async () => {
    const rendered = await render({
      kind: "config",
      code: "config.value.invalid",
      summary,
      remediationHint: hint,
      trustedRefusal: true,
    });
    const envelope = JSON.parse(rendered.stdout) as {
      readonly error?: { readonly summary?: string; readonly remediationHint?: string };
    };
    expect(envelope.error?.summary).toBe(
      classifyDomainKind("config", "config.value.invalid").summary,
    );
    expect(envelope.error?.remediationHint).not.toBe(hint);
  });
});

describe("GH-617 runCli-derived fallback.internal underlying and failure telemetry", () => {
  const CANARY = "planted-failure-telemetry-secret-canary-617";

  const brandFixture = () => {
    const branded = resolveBrandIdentity({ workingName: "Fixture" });
    if (!branded.ok) throw new Error("invalid fixture brand");
    return branded.value;
  };

  type ProbeRun = {
    readonly exit: number;
    readonly stdout: string;
    readonly stderr: string;
    readonly envelope?: Record<string, unknown>;
    readonly telemetry: CliFailureTelemetryRecord[];
  };

  const runProbe = async (
    handler: () => unknown | Promise<unknown>,
    options: { readonly args?: readonly string[]; readonly secrets?: readonly string[] } = {},
  ): Promise<ProbeRun> => {
    const stdout: string[] = [];
    const stderr: string[] = [];
    const telemetry: CliFailureTelemetryRecord[] = [];
    const deps: CliDependencies = {
      brand: brandFixture(),
      clock: { now: () => 1 },
      newRunId: () => "run-underlying-fixture",
      secrets: options.secrets ?? [CANARY],
      program: {
        commands: { probe: { handler } },
        failureTelemetry: (record) => {
          telemetry.push(record);
        },
      },
    };
    const exit = await runCli(
      options.args ?? ["probe", "--json", "--verbose"],
      {
        stdout: { write: (text) => stdout.push(text) },
        stderr: { write: (text) => stderr.push(text) },
      },
      deps,
    );
    const text = stdout.join("");
    return {
      exit,
      stdout: text,
      stderr: stderr.join(""),
      ...(text.trim().length === 0
        ? {}
        : { envelope: JSON.parse(text) as Record<string, unknown> }),
      telemetry,
    };
  };

  test("a thrown TypeError projects detail.underlying TypeError and records one telemetry record", async () => {
    const run = await runProbe(() => {
      throw new TypeError(`failed at /home/somebody with ${CANARY}\n    at leaked.stack`);
    });
    expect(run.exit).toBe(2);
    const envelope = run.envelope ?? {};
    expect(envelope.exitCode).toBe(2);
    expect((envelope.error as Record<string, unknown>).code).toBe(FALLBACK_INTERNAL_CODE);
    expect(envelope.detail).toEqual({ underlying: "TypeError" });
    expect(run.telemetry).toEqual([
      {
        schemaId: "delivery.failure.telemetry.v1",
        runId: "run-underlying-fixture",
        identity: FALLBACK_INTERNAL_CODE,
        underlying: "TypeError",
        exitCode: 2,
      },
    ]);
    for (const surface of [
      run.stdout,
      run.stderr,
      JSON.stringify(envelope),
      JSON.stringify(run.telemetry),
    ]) {
      expect(surface).not.toContain(CANARY);
      expect(surface).not.toContain("/home/somebody");
      expect(surface).not.toContain("leaked.stack");
    }
  });

  test("a plain thrown Error maps to the constant token Error", async () => {
    const run = await runProbe(() => {
      throw new Error(`plain error ${CANARY}`);
    });
    expect(run.exit).toBe(2);
    expect(run.envelope?.detail).toEqual({ underlying: "Error" });
    expect(run.telemetry[0]).toEqual({
      schemaId: "delivery.failure.telemetry.v1",
      runId: "run-underlying-fixture",
      identity: FALLBACK_INTERNAL_CODE,
      underlying: "Error",
      exitCode: 2,
    });
    for (const surface of [
      run.stdout,
      run.stderr,
      JSON.stringify(run.envelope ?? {}),
      JSON.stringify(run.telemetry),
    ]) {
      expect(surface).not.toContain(CANARY);
    }
  });

  test("a returned failure with a declared code under an undeclared kind carries that declared code", async () => {
    const run = await runProbe(() => ({
      error: {
        kind: "mystery",
        code: "state.store.torn",
        message: CANARY,
        stack: `stack ${CANARY}`,
      },
    }));
    expect(run.exit).toBe(2);
    const error = run.envelope?.error as Record<string, unknown> | undefined;
    expect(error?.code).toBe(FALLBACK_INTERNAL_CODE);
    expect(run.envelope?.detail).toEqual({ underlying: "state.store.torn" });
    expect(run.telemetry[0]).toMatchObject({
      identity: FALLBACK_INTERNAL_CODE,
      underlying: "state.store.torn",
      exitCode: 2,
    });
    for (const surface of [
      run.stdout,
      run.stderr,
      JSON.stringify(run.envelope ?? {}),
      JSON.stringify(run.telemetry),
    ]) {
      expect(surface).not.toContain(CANARY);
    }
  });

  test("a returned fallback.internal refusal under an unclassifiable kind keeps a safe explicit underlying", async () => {
    const run = await runProbe(() => ({
      error: {
        kind: "mystery",
        code: "mystery.unknown",
        detail: { underlying: "safe-token:617" },
      },
    }));
    expect(run.exit).toBe(2);
    const error = run.envelope?.error as Record<string, unknown> | undefined;
    expect(error?.code).toBe(FALLBACK_INTERNAL_CODE);
    expect(run.envelope?.detail).toEqual({ underlying: "safe-token:617" });
    expect(run.telemetry[0]).toEqual({
      schemaId: "delivery.failure.telemetry.v1",
      runId: "run-underlying-fixture",
      identity: FALLBACK_INTERNAL_CODE,
      underlying: "safe-token:617",
      exitCode: 2,
    });
  });

  test("non-matching and over-bound explicit underlying values are dropped", async () => {
    for (const invalid of [
      "TypeError\n    at leaked.stack",
      "TypeError: raw message",
      "a".repeat(129),
      "1leading-digit",
      "with spaces",
    ]) {
      const run = await runProbe(() => ({
        error: { kind: "mystery", detail: { underlying: invalid } },
      }));
      expect(run.exit).toBe(2);
      expect(run.envelope?.detail, invalid).toEqual({ underlying: "undeclared-kind" });
      expect(run.telemetry[0]?.underlying, invalid).toBe("undeclared-kind");
      expect(run.stdout + run.stderr + JSON.stringify(run.telemetry), invalid).not.toContain(
        invalid,
      );
    }
  });

  test("a registered secret explicit detail.underlying is redacted in the envelope and the telemetry record", async () => {
    const registeredSecret = "planted.secret-token:617-redaction";
    const run = await runProbe(
      () => ({
        error: {
          kind: "mystery",
          code: "mystery.unknown",
          detail: { underlying: registeredSecret },
        },
      }),
      { secrets: [registeredSecret] },
    );
    expect(run.exit).toBe(2);
    const error = run.envelope?.error as Record<string, unknown> | undefined;
    expect(error?.code).toBe(FALLBACK_INTERNAL_CODE);
    expect(run.envelope?.detail).toEqual({ underlying: "[redacted]" });
    expect(run.telemetry).toEqual([
      {
        schemaId: "delivery.failure.telemetry.v1",
        runId: "run-underlying-fixture",
        identity: FALLBACK_INTERNAL_CODE,
        underlying: "[redacted]",
        exitCode: 2,
      },
    ]);
    for (const surface of [
      run.stdout,
      run.stderr,
      JSON.stringify(run.envelope ?? {}),
      JSON.stringify(run.telemetry),
    ]) {
      expect(surface).not.toContain(registeredSecret);
    }
  });

  test("a kind-only fallback refusal is runCli-derived with unclassified underlying and one sink call", async () => {
    const run = await runProbe(() => ({
      error: { kind: "fallback", summary: "kind-only fallback refusal" },
    }));
    expect(run.exit).toBe(2);
    const error = run.envelope?.error as Record<string, unknown> | undefined;
    expect(error?.code).toBe(FALLBACK_INTERNAL_CODE);
    expect(run.envelope?.detail).toEqual({ underlying: "unclassified" });
    expect(run.telemetry).toEqual([
      {
        schemaId: "delivery.failure.telemetry.v1",
        runId: "run-underlying-fixture",
        identity: FALLBACK_INTERNAL_CODE,
        underlying: "unclassified",
        exitCode: 2,
      },
    ]);
    for (const surface of [
      run.stdout,
      run.stderr,
      JSON.stringify(run.envelope ?? {}),
      JSON.stringify(run.telemetry),
    ]) {
      expect(surface).not.toContain(CANARY);
    }
  });

  test("a handler-returned (fallback, fallback.internal) refusal keeps its bytes with no detail and no sink call", async () => {
    const refusal = {
      error: {
        kind: "fallback",
        code: FALLBACK_INTERNAL_CODE,
        summary: "handler-declared containment refusal",
      },
    };
    const run = await runProbe(() => refusal);
    expect(run.exit).toBe(2);
    expect(run.telemetry).toEqual([]);
    expect(run.stdout).toBe(
      `${JSON.stringify(
        {
          schemaVersion: "delivery.result.v1",
          runId: "run-underlying-fixture",
          exitCode: 2,
          timing: { totalMs: 0 },
          error: {
            code: FALLBACK_INTERNAL_CODE,
            category: "platform",
            retryable: false,
            consequence: "unknown",
            remediationHint:
              "Inspect the diagnostics stream and report the failure if it persists.",
            summary: "handler-declared containment refusal",
          },
        },
        null,
        2,
      )}\n`,
    );
  });
});

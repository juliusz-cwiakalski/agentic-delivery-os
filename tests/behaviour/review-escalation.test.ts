/**
 * TC-08 (GH-437, AC-08) — escalation follows category and materiality, never a
 * severity word.
 *
 * A material finding in `design`, `contract`, `security` or `data` names the
 * flag it earns, the add-ons that flag carries and the `contract classify`
 * command that declares them; the escalation is reported by the fold and the
 * read writes no byte of its own. A `useful` or `cosmetic` finding names none,
 * and a severity word in a summary names none. A material `code` finding on a
 * surface the contract does not flag is reported as a `process` finding — the
 * misclassification — with the classify command that corrects it.
 */
import { describe, expect, test } from "bun:test";
import { parseDocument } from "yaml";
import {
  createReviewCommandDefinition,
  type ReviewAppendRequest,
  type ReviewCommandRuntime,
  type ReviewUnflaggedSurface,
} from "../../packages/cli/src/commands/review";
import type {
  CapsuleEvent,
  ContractDocument,
  ContractYamlPort,
} from "../../packages/core/src/contracts/index";
import { CHANGE_BRIEF_FLAG_ADD_ONS } from "../../packages/core/src/domain/change-brief";
import { parseContractDocument } from "../../packages/core/src/domain/contract-document";
import { type FoldedFinding, foldFindings } from "../../packages/core/src/domain/finding-lifecycle";

const port: ContractYamlPort = {
  parse: (text) => {
    const document = parseDocument(text, { schema: "core", uniqueKeys: true, prettyErrors: false });
    if (document.errors.length > 0) return { ok: false, reason: "parse" };
    return { ok: true, value: document.toJS() };
  },
};

const CONTRACT = `schemaVersion: "change.contract.v1"
changeRef: "GH-999"
revision: 2
generatedBy: "contract set@0.1.0"
title: "Fixture contract"
kind: "feature"
goal:
  statement: "The fixture is a valid stored contract."
  docs: none
  scope: { in: ["One fixture."], interfaces: [] }
  nonGoals: []
criteria:
  - { id: "AC-01", type: "property", statement: "The fixture parses." }
facts: []
decisions: { taken: [], openQuestions: [] }
proofs: { obligations: [], tests: [] }
work:
  phases:
    - id: "PH-01"
      title: "Prove the fixture"
      goal: "One phase."
      criteria: ["AC-01"]
      paths: ["tests/fixtures/contract/valid/minimal.yaml"]
      steps:
        - { id: "PH-01-S01", action: "First step.", verify: [{ gate: "pnpm check" }] }
      verify: [{ gate: "pnpm check" }]
      dependsOn: []
      handover: { required: false, nextInputs: [] }
flags: { active: [], removed: [], risks: [] }
`;

const documentOf = (): ContractDocument => {
  const parsed = parseContractDocument(CONTRACT, port, { milestone: { required: false } });
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.failures));
  return parsed.document;
};

/**
 * The unflagged-surface read a composition supplies: the mapped surfaces the
 * contract does not flag for the finding's path. `absent` is a composition that
 * supplies none; `unreadable` is a read that could not run.
 */
type SurfaceRead = readonly ReviewUnflaggedSurface[] | "absent" | "unreadable";

type Harness = { readonly runtime: ReviewCommandRuntime; readonly events: CapsuleEvent[] };

const harness = (surfaces: SurfaceRead = "absent"): Harness => {
  const events: CapsuleEvent[] = [];
  let counter = 0;
  const runtime: ReviewCommandRuntime = {
    read: () => ({ ok: true, ref: "GH-999", document: documentOf() }),
    events: () => ({
      ok: true,
      events: [...events],
      folder: "/changes/2026-12/fixture",
      file: "/changes/2026-12/fixture/events.jsonl",
    }),
    append: (request: ReviewAppendRequest) => {
      counter += 1;
      events.push({
        schemaId: "delivery.capsule.event.v3",
        sequence: counter,
        eventKey: request.eventKey,
        workItemRef: request.changeRef,
        runId: "review-write",
        kind: request.kind,
        writer: request.writer,
        occurredAt: "2026-12-07T10:00:00.000Z",
        payload: request.payload,
      });
      return { ok: true, appended: true, sequence: counter, eventKey: request.eventKey };
    },
    snapshot: (folder) => ({ folder, bytes: undefined }),
    restore: () => undefined,
    commit: async () => ({ ok: true, sha: "abc123" }),
    nowIso: () => "2026-12-07T10:00:00.000Z",
    runId: "review-write",
    ...(surfaces === "absent"
      ? {}
      : {
          unflaggedSurfaces: async () => (surfaces === "unreadable" ? undefined : surfaces),
        }),
  };
  return { runtime, events };
};

const run = async (
  h: Harness,
  argv: readonly string[],
  flags: Record<string, string> = {},
): Promise<Record<string, unknown>> => {
  const definition = createReviewCommandDefinition(h.runtime);
  return (await definition.handler({
    command: "review",
    flags,
    argv: [],
    positionals: [...argv],
    brand: { binaryName: "jaiship", workingName: "jaiship" } as never,
  })) as Record<string, unknown>;
};

const dataOf = (result: Record<string, unknown>): Record<string, unknown> =>
  (result.data ?? {}) as Record<string, unknown>;

type Escalation = {
  readonly category?: string;
  readonly flag?: string;
  readonly role?: string;
  readonly addOns?: readonly { readonly name: string; readonly due: string }[];
  readonly command?: string;
};

type ProcessRecord = {
  readonly category?: string;
  readonly flag?: string;
  readonly role?: string;
  readonly summary?: string;
  readonly command?: string;
};

const escalationOf = (result: Record<string, unknown>): Escalation | undefined =>
  dataOf(result).escalation as Escalation | undefined;

const processOf = (result: Record<string, unknown>): ProcessRecord | undefined =>
  dataOf(result).processFinding as ProcessRecord | undefined;

const add = (h: Harness, flags: Record<string, string>) =>
  run(h, ["finding", "add", "GH-999"], {
    "--raised-by": "reviewer",
    "--round": "1",
    ...flags,
  });

describe("TC-08 escalation follows category and materiality", () => {
  test("a material security finding names the flag, its add-ons and the classify command", async () => {
    const h = harness();
    const result = await add(h, {
      "--category": "security",
      "--materiality": "material",
      "--summary": "the debug path writes the raw token to the log",
    });
    expect(result.error).toBeUndefined();
    const escalation = escalationOf(result);
    expect(escalation?.category).toBe("security");
    expect(escalation?.flag).toBe("security");
    expect(escalation?.role).toBe("owner");
    expect(escalation?.command).toBe("contract classify GH-999 --confirm security --role owner");
    expect(escalation?.addOns?.map((addOn) => addOn.name)).toEqual(
      CHANGE_BRIEF_FLAG_ADD_ONS.security.map((addOn) => addOn.name),
    );
    expect(escalation?.addOns?.map((addOn) => addOn.due)).toEqual(
      CHANGE_BRIEF_FLAG_ADD_ONS.security.map((addOn) => addOn.due),
    );
    expect(dataOf(result).nextCommand).toBe(escalation?.command);
    // The escalation is reported by the read; the write is the finding alone.
    expect(h.events).toHaveLength(1);
    expect(h.events[0]?.kind).toBe("review.finding");
  });

  test("design and contract name the contract flag with the PM's role", async () => {
    for (const category of ["design", "contract"] as const) {
      const h = harness();
      const result = await add(h, {
        "--category": category,
        "--materiality": "material",
        "--summary": `a material ${category} gap`,
      });
      const escalation = escalationOf(result);
      expect(escalation?.flag).toBe("contract");
      expect(escalation?.role).toBe("pm");
      expect(escalation?.command).toBe("contract classify GH-999 --confirm contract --role pm");
      expect(escalation?.addOns?.map((addOn) => addOn.name)).toEqual(
        CHANGE_BRIEF_FLAG_ADD_ONS.contract.map((addOn) => addOn.name),
      );
    }
  });

  test("data names the data flag with its owner's role", async () => {
    const h = harness();
    const result = await add(h, {
      "--category": "data",
      "--materiality": "material",
      "--summary": "the migration drops a column no backup carries",
    });
    const escalation = escalationOf(result);
    expect(escalation?.flag).toBe("data");
    expect(escalation?.role).toBe("owner");
    expect(escalation?.command).toBe("contract classify GH-999 --confirm data --role owner");
    expect(escalation?.addOns?.map((addOn) => addOn.name)).toEqual(
      CHANGE_BRIEF_FLAG_ADD_ONS.data.map((addOn) => addOn.name),
    );
  });

  test("a useful finding names no escalation", async () => {
    const h = harness();
    const result = await add(h, {
      "--category": "security",
      "--materiality": "useful",
      "--non-material-reason": "no path reaches the value",
      "--summary": "a weak default that nothing reads",
    });
    expect(result.error).toBeUndefined();
    expect(escalationOf(result)).toBeUndefined();
    expect(dataOf(result).nextCommand).toBe("review finding list GH-999");
  });

  test("a cosmetic finding names no escalation", async () => {
    const h = harness();
    const result = await add(h, {
      "--category": "contract",
      "--materiality": "cosmetic",
      "--non-material-reason": "the wording is already unambiguous to the coder",
      "--summary": "a clumsy sentence",
    });
    expect(result.error).toBeUndefined();
    expect(escalationOf(result)).toBeUndefined();
  });

  test("a severity word alone names no escalation", async () => {
    const h = harness();
    const material = await add(h, {
      "--category": "code",
      "--materiality": "material",
      "--summary": "CRITICAL severity 1 blocker: the evidence packaging is untidy",
      "--cites": "AC-01",
    });
    expect(material.error).toBeUndefined();
    expect(escalationOf(material)).toBeUndefined();
    const cosmetic = await add(h, {
      "--category": "security",
      "--materiality": "cosmetic",
      "--non-material-reason": "no behaviour changes",
      "--summary": "CRITICAL: a comment names the wrong constant",
    });
    expect(escalationOf(cosmetic)).toBeUndefined();
  });

  test("the fold carries the escalation, so the list reports it too", async () => {
    const h = harness();
    await add(h, {
      "--category": "design",
      "--materiality": "material",
      "--summary": "the flow has no recovery step",
    });
    const folded = foldFindings(h.events);
    expect(folded).toHaveLength(1);
    const finding = folded[0] as FoldedFinding;
    expect(finding.escalation?.flag).toBe("contract");
    expect(h.events).toHaveLength(1);
    const listed = await run(h, ["finding", "list", "GH-999"]);
    const findings = dataOf(listed).findings as readonly FoldedFinding[];
    expect(findings[0]?.escalation?.command).toBe(
      "contract classify GH-999 --confirm contract --role pm",
    );
  });
});

describe("TC-08 a material code finding on a missed surface is a process finding", () => {
  const SURFACE = "packages/api/src/handler.ts";

  test("the answer names the misclassification and the classify command", async () => {
    const h = harness([{ path: SURFACE, flag: "contract" }]);
    const result = await add(h, {
      "--category": "code",
      "--materiality": "material",
      "--path": SURFACE,
      "--summary": "the handler returns a body the contract never declared",
    });
    expect(result.error).toBeUndefined();
    const process = processOf(result);
    expect(process?.category).toBe("process");
    expect(process?.flag).toBe("contract");
    expect(process?.role).toBe("pm");
    expect(process?.command).toBe("contract classify GH-999 --confirm contract --role pm");
    expect(process?.summary).toContain("misclassification");
    expect(process?.summary).toContain(SURFACE);
    // The process finding replaces the escalation of the code category, which
    // names none.
    expect(escalationOf(result)).toBeUndefined();
    expect(dataOf(result).nextCommand).toBe(process?.command);
    expect(h.events).toHaveLength(1);
  });

  test("a surface the contract flags names no process finding", async () => {
    const h = harness([]);
    const result = await add(h, {
      "--category": "code",
      "--materiality": "material",
      "--path": SURFACE,
      "--summary": "the handler returns the declared body",
    });
    expect(result.error).toBeUndefined();
    expect(processOf(result)).toBeUndefined();
    expect(dataOf(result).nextCommand).toBe("review finding list GH-999");
  });

  test("a non-material code finding names no process finding", async () => {
    const h = harness([{ path: SURFACE, flag: "contract" }]);
    const result = await add(h, {
      "--category": "code",
      "--materiality": "useful",
      "--path": SURFACE,
      "--summary": "the handler could read better",
    });
    expect(result.error).toBeUndefined();
    expect(processOf(result)).toBeUndefined();
  });

  test("an unread surface is reported, never silence", async () => {
    const unreadable = harness("unreadable");
    const result = await add(unreadable, {
      "--category": "code",
      "--materiality": "material",
      "--path": SURFACE,
      "--summary": "the handler returns a body the contract never declared",
    });
    expect(result.error).toBeUndefined();
    expect(processOf(result)).toBeUndefined();
    const read = dataOf(result).processRead as { status?: string; detail?: string } | undefined;
    expect(read?.status).toBe("unreadable");
    expect(read?.detail).toBeDefined();

    const absent = harness();
    const uncovered = await add(absent, {
      "--category": "code",
      "--materiality": "material",
      "--path": SURFACE,
      "--summary": "the handler returns a body the contract never declared",
    });
    const readAbsent = dataOf(uncovered).processRead as { status?: string } | undefined;
    expect(readAbsent?.status).toBe("unreadable");
  });
});

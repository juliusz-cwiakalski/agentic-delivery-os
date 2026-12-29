/**
 * TC-CLI-005 — `contract show` and `contract ids` are read-only projections
 * (AC-F2-5, AC-G1-6, DM-3).
 */
import { afterEach, describe, expect, test } from "bun:test";
import { parseContractDocument } from "@delivery-os/core";
import type {
  ContractCommandRuntime,
  ContractConflictContext,
} from "../../packages/cli/src/commands/contract";
import { createContractCommandDefinition } from "../../packages/cli/src/commands/contract";
import {
  CHANGE_REF,
  CONTRACT_V1,
  createHarness,
  criterionItem,
  type Harness,
  invoke,
  writeForm,
  yaml,
} from "../fixtures/contract/write/harness";

let harness: Harness | undefined;
afterEach(() => {
  harness?.dispose();
  harness = undefined;
});

describe("TC-CLI-005 contract show and contract ids are read-only projections", () => {
  test("contract show and contract ids are read-only projections", async () => {
    const target = createHarness();
    harness = target;
    // A first `set` records revision 1, so the minting revision is observable.
    const setForm = writeForm(target, "set.yaml", CONTRACT_V1);
    await invoke(target, ["set", CHANGE_REF, "--from-file", setForm], {
      "--from-file": setForm,
      "--role": "contract-author",
    });

    // One recorded write so `--since-revision` has a delta to add.
    const form = writeForm(target, "two.yaml", criterionItem("the second criterion"));
    await invoke(target, ["add", CHANGE_REF, "--section", "criteria", "--from-file", form], {
      "--section": "criteria",
      "--from-file": form,
      "--role": "contract-author",
    });
    // One classification, so `show --since-revision` lists it (F-13).
    await invoke(target, ["classify", CHANGE_REF, "--confirm", "contract"], {
      "--confirm": "contract",
      "--role": "pm",
    });

    const before = target.treeHash();
    const commitsBefore = target.commits.length;

    const ids = await invoke(target, ["ids", CHANGE_REF], {});
    expect(ids.arm).toBe("contract");
    const identifiers = ids.identifiers as readonly {
      id: string;
      kind: string;
      status: string;
      home: string;
      revision: number;
    }[];
    expect(identifiers.map((entry) => entry.id)).toContain("AC-01");
    expect(identifiers.map((entry) => entry.id)).toContain("VFACT-01");
    expect(identifiers.map((entry) => entry.id)).toContain("PH-01");
    for (const entry of identifiers) {
      expect(entry.kind.length).toBeGreaterThan(0);
      expect(entry.status.length).toBeGreaterThan(0);
      expect(entry.home.length).toBeGreaterThan(0);
      expect(typeof entry.revision).toBe("number");
    }
    // F-14: the home is the holding section, and the revision is the minting
    // revision, not the document's current one.
    const byId = new Map(identifiers.map((entry) => [entry.id, entry]));
    expect(byId.get("AC-01")?.home).toBe("criteria");
    expect(byId.get("VFACT-01")?.home).toBe("facts");
    expect(byId.get("PH-01")?.home).toBe("work");
    expect(byId.get("AC-01")?.revision).toBe(1);
    expect(byId.get("AC-03")?.revision).toBe(2);

    const show = await invoke(target, ["show", CHANGE_REF], {});
    expect(show.arm).toBe("contract");
    expect(show.sections).toBeDefined();

    const since = await invoke(target, ["show", CHANGE_REF, "--since-revision", "1"], {
      "--since-revision": "1",
    });
    const delta = since.since as
      | {
          sections?: readonly string[];
          classifications?: readonly { flag: string; reason: string }[];
        }
      | undefined;
    expect(delta?.sections).toEqual(["criteria"]);
    // F-13: a classification at revision 2 is listed for `--since-revision 1`.
    expect(delta?.classifications?.map((entry) => entry.flag)).toEqual(["contract"]);

    // Both readers leave every byte and every commit alone.
    expect(target.treeHash()).toBe(before);
    expect(target.commits).toHaveLength(commitsBefore);
  });
});

/* --------------------- GH-439 contract conflicts (AC-03, AC-04) --------------------- */

const conflictContract = (ref: string, paths: readonly string[]): string =>
  CONTRACT_V1.replaceAll("GH-901", ref).replace(
    'paths: ["packages/core/src/index.ts"]',
    `paths: [${paths.join(", ")}]`,
  );

type ConflictDocs = Readonly<Record<string, string>>;

const conflictRuntime = (
  target: Harness,
  docs: ConflictDocs,
  context?: ContractConflictContext,
): ContractCommandRuntime => ({
  ...target.command,
  read: (ref) => {
    const text = docs[ref];
    if (text === undefined) {
      return {
        ok: false,
        code: "change.schema.invalid",
        detail: `no contract is stored at doc/changes/2026-12/2026-12-04--${ref}--probe/chg-${ref}-contract.yaml; write it with contract set ${ref}`,
      };
    }
    const parsed = parseContractDocument(text, yaml);
    if (!parsed.ok) {
      const first = parsed.failures[0];
      return {
        ok: false,
        code: first?.code ?? "change.schema.invalid",
        detail: `${first?.field ?? "document"} ${first?.detail ?? "is invalid"}`,
      };
    }
    return {
      ok: true,
      ref,
      folder: `doc/changes/2026-12/2026-12-04--${ref}--probe`,
      file: `chg-${ref}-contract.yaml`,
      text,
      document: parsed.document,
    };
  },
  apply: async () => {
    throw new Error("contract conflicts must not write");
  },
  writeForm: () => {
    throw new Error("contract conflicts must not write");
  },
  ...(context === undefined ? {} : { conflictContext: () => context }),
});

const runConflicts = async (
  target: Harness,
  refs: readonly string[],
  docs: ConflictDocs,
  context?: ContractConflictContext,
): Promise<Record<string, unknown>> => {
  const definition = createContractCommandDefinition(conflictRuntime(target, docs, context));
  return (await definition.handler({
    command: "contract",
    positionals: ["conflicts", ...refs],
    flags: {},
    argv: ["contract", "conflicts", ...refs],
    brand: { binaryName: "jaiship" },
  } as never)) as Record<string, unknown>;
};

const conflictData = async (
  target: Harness,
  left: string,
  right: string,
  docs: ConflictDocs,
  context?: ContractConflictContext,
): Promise<Record<string, unknown>> => {
  const outcome = await runConflicts(target, [left, right], docs, context);
  expect(outcome.error).toBeUndefined();
  return outcome.data as Record<string, unknown>;
};

describe("GH-439 TC-06 contract conflicts returns the closed same-repository verdict read-only", () => {
  test("exactly two refs, no write, same-repository classes and deterministic swapped order", async () => {
    const target = createHarness({ contract: CONTRACT_V1 });
    harness = target;
    const sharedWrite = "packages/core/src/shared.ts";
    const testPath = "tests/behaviour/shared.test.ts";
    const lockfile = "pnpm-lock.yaml";
    const softPath = "packages/cli/src/production.ts";
    const readPath = "packages/core/src/read-only.ts";
    const docs: ConflictDocs = {
      "GH-901": conflictContract("GH-901", [`"${sharedWrite}"`]),
      "GH-902": conflictContract("GH-902", [`"${sharedWrite}"`]),
      "GH-903": conflictContract("GH-903", [`"${testPath}"`]),
      "GH-904": conflictContract("GH-904", [`"${testPath}"`]),
      "GH-905": conflictContract("GH-905", [`"${lockfile}"`]),
      "GH-906": conflictContract("GH-906", [`"${lockfile}"`]),
      "GH-907": conflictContract("GH-907", [`"${softPath}"`]),
      "GH-908": conflictContract("GH-908", [`"${softPath}"`]),
      "GH-909": conflictContract("GH-909", [`{path: "${softPath}", access: read}`]),
      "GH-910": conflictContract("GH-910", [`{path: "${readPath}", access: read}`]),
      "GH-911": conflictContract("GH-911", [`{path: "${readPath}", access: read}`]),
      "GH-912": conflictContract("GH-912", [`"${sharedWrite}"`]),
    };
    const noWrites = (before: string, commits: number, events: number): void => {
      expect(target.treeHash()).toBe(before);
      expect(target.commits).toHaveLength(commits);
      expect(target.events()).toHaveLength(events);
    };
    const before = target.treeHash();
    const commits = target.commits.length;
    const events = target.events().length;
    const hard = {
      schemaVersion: "delivery.lock-classes.v1",
      hard: [],
      soft: [softPath],
    } as const;
    const context: ContractConflictContext = {
      lockClasses: { status: "read", base: { ref: "base", table: hard } },
      repository: "github.com/acme/widgets",
      storedWriteAt: (ref) => (ref === "GH-902" ? "2026-12-01T00:00:00Z" : "2026-12-02T00:00:00Z"),
    };

    // Shared write in the same repository: hard by default -> serialize.
    const shared = await conflictData(target, "GH-901", "GH-902", docs, context);
    expect(shared).toMatchObject({
      schemaVersion: "delivery.contract-conflicts.v1",
      verdict: "serialize",
      conflictClass: "write-overlap",
      lockClass: "hard",
      overlappingPaths: [sharedWrite],
      reason: "hard-lock",
      order: ["GH-902", "GH-901"],
    });
    const swapped = await conflictData(target, "GH-902", "GH-901", docs, context);
    expect(JSON.stringify(swapped)).toBe(JSON.stringify(shared));

    // Shared writes under tests/ classify as test-overlap.
    const tests = await conflictData(target, "GH-903", "GH-904", docs, context);
    expect(tests).toMatchObject({
      verdict: "serialize",
      conflictClass: "test-overlap",
      overlappingPaths: [testPath],
    });
    // Lockfiles and generated inventories classify as generated-or-lockfile.
    const generated = await conflictData(target, "GH-905", "GH-906", docs, context);
    expect(generated).toMatchObject({
      verdict: "serialize",
      conflictClass: "generated-or-lockfile",
      overlappingPaths: [lockfile],
    });
    // Soft write overlap is parallel with advisory order and lockClass soft.
    const soft = await conflictData(target, "GH-907", "GH-908", docs, context);
    expect(soft).toMatchObject({
      verdict: "parallel",
      conflictClass: "write-overlap",
      lockClass: "soft",
      overlappingPaths: [softPath],
      reason: "soft-overlap",
    });
    // One writer and one reader on a soft path: read-only-overlap.
    const readOnly = await conflictData(target, "GH-907", "GH-909", docs, context);
    expect(readOnly).toMatchObject({
      verdict: "parallel",
      conflictClass: "read-only-overlap",
      lockClass: "soft",
      overlappingPaths: [softPath],
      reason: "read-only-overlap",
    });
    // Both read: disjoint, never interface-overlap/order-dependency.
    const reads = await conflictData(target, "GH-910", "GH-911", docs, context);
    expect(reads).toMatchObject({
      verdict: "parallel",
      conflictClass: "disjoint",
      lockClass: "none",
      overlappingPaths: [],
      reason: "no-overlap",
    });
    for (const verdict of [shared, tests, generated, soft, readOnly, reads]) {
      expect(verdict.conflictClass).not.toBe("interface-overlap");
      expect(verdict.conflictClass).not.toBe("order-dependency");
      expect(verdict.verdict).not.toBe("order");
    }

    // Contract escalation soft -> hard serializes the same pair.
    const escalatedDocs: ConflictDocs = {
      "GH-907": conflictContract("GH-907", [
        `{path: "${softPath}", lock: hard, lockReason: "shared shared-file conflict"}`,
      ]),
      "GH-908": docs["GH-908"] as string,
    };
    const escalated = await conflictData(target, "GH-907", "GH-908", escalatedDocs, context);
    expect(escalated).toMatchObject({
      verdict: "serialize",
      lockClass: "hard",
      reason: "hard-lock",
      overlappingPaths: [softPath],
    });

    // An unresolved invocation identity compares conservatively as same repository.
    const unresolved = await conflictData(target, "GH-901", "GH-912", docs, {
      lockClasses: context.lockClasses,
    });
    expect(unresolved).toMatchObject({
      verdict: "serialize",
      overlappingPaths: [sharedWrite],
      order: ["GH-901", "GH-912"],
    });
    noWrites(before, commits, events);

    // Grammar: exactly two refs.
    const one = await runConflicts(target, ["GH-901"], docs, context);
    expect((one.error as { code?: string }).code).toBe("fallback.invocation");
    const three = await runConflicts(target, ["GH-901", "GH-902", "GH-903"], docs, context);
    expect((three.error as { code?: string }).code).toBe("fallback.invocation");

    // Missing and unreadable contracts keep the existing classified identities.
    const missing = await runConflicts(target, ["GH-901", "GH-999"], docs, context);
    expect((missing.error as { kind?: string; code?: string }).kind).toBe("change");
    expect((missing.error as { code?: string }).code).toBe("change.schema.invalid");
    expect(String((missing.error as { summary?: string }).summary)).toContain(
      "no contract is stored",
    );
    const unreadableDocs: ConflictDocs = {
      "GH-901": docs["GH-901"] as string,
      "GH-902": "schemaVersion: [unterminated",
    };
    const unreadable = await runConflicts(target, ["GH-901", "GH-902"], unreadableDocs, context);
    expect((unreadable.error as { kind?: string; code?: string }).kind).toBe("change");
    expect((unreadable.error as { code?: string }).code).toBe("change.schema.invalid");
  });

  test("glob and folder coverage detects hard overlap and a soft exact path never masks it", async () => {
    const target = createHarness({ contract: CONTRACT_V1 });
    harness = target;
    const softPath = "packages/cli/src/production.ts";
    const globPath = "packages/core/src/domain/**";
    const concretePath = "packages/core/src/domain/contract-write.ts";
    const folderPath = "packages/core/src/state/";
    const folderFile = "packages/core/src/state/index.ts";
    const docs: ConflictDocs = {
      "GH-921": conflictContract("GH-921", [`"${globPath}"`]),
      "GH-922": conflictContract("GH-922", [`"${concretePath}"`]),
      "GH-923": conflictContract("GH-923", [`"${softPath}"`, `"${globPath}"`]),
      "GH-924": conflictContract("GH-924", [`"${softPath}"`, `"${concretePath}"`]),
      "GH-925": conflictContract("GH-925", [`"${folderPath}"`]),
      "GH-926": conflictContract("GH-926", [`"${folderFile}"`]),
    };
    const context: ContractConflictContext = {
      lockClasses: {
        status: "read",
        base: {
          ref: "base",
          table: {
            schemaVersion: "delivery.lock-classes.v1",
            hard: [],
            soft: [softPath],
          },
        },
      },
      repository: "github.com/acme/widgets",
    };

    const globHard = await conflictData(target, "GH-921", "GH-922", docs, context);
    expect(globHard).toMatchObject({
      verdict: "serialize",
      conflictClass: "write-overlap",
      lockClass: "hard",
      overlappingPaths: [concretePath],
      reason: "hard-lock",
      order: ["GH-921", "GH-922"],
    });

    const mixed = await conflictData(target, "GH-923", "GH-924", docs, context);
    expect(mixed).toMatchObject({
      verdict: "serialize",
      conflictClass: "write-overlap",
      lockClass: "hard",
      overlappingPaths: [softPath, concretePath],
      reason: "hard-lock",
      order: ["GH-923", "GH-924"],
    });
    const swappedMixed = await conflictData(target, "GH-924", "GH-923", docs, context);
    expect(swappedMixed).toEqual(mixed);

    const folderHard = await conflictData(target, "GH-925", "GH-926", docs, context);
    expect(folderHard).toMatchObject({
      verdict: "serialize",
      conflictClass: "write-overlap",
      lockClass: "hard",
      overlappingPaths: [folderFile],
      reason: "hard-lock",
    });
  });
});

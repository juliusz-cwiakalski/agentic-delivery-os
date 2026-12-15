/**
 * TC-STATE-021 — a landed repair commits through the delivered `commit`
 * primitive with `Repaired-By` and `Repaired-File` as trailer lines in the
 * message body, staging only the repaired file (AC-F5-3).
 */
import { describe, expect, test } from "bun:test";
import {
  createStateCommandDefinition,
  type StateCommandRuntime,
} from "../../packages/cli/src/commands/state";
import { hasIntactRepairTrailers } from "../../packages/core/src/domain/commit-message";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

const ROOT = process.cwd();
const FILE = "chg-GH-434-open-items.yaml";
const healthy = readFileSync(join(ROOT, "tests/fixtures/open-items/healthy.yaml"), "utf8");
const handEdited = readFileSync(join(ROOT, "tests/fixtures/open-items/hand-edited.yaml"), "utf8");

describe("TC-STATE-021 the repair commit shape", () => {
  test("the body carries both trailer lines intact and only the repaired file is staged", async () => {
    const commits: {
      files: readonly string[];
      subject: string;
      body?: string;
      message?: { templateId: string; templateVersion: string; contextHash: string };
    }[] = [];
    const runtime: StateCommandRuntime = {
      repairedBy: "pm",
      readFile: () => handEdited,
      committedBlob: () => healthy,
      decode: (text) => {
        try {
          return parse(text);
        } catch {
          return undefined;
        }
      },
      writeFile: () => undefined,
      commit: async (request) => {
        commits.push(request);
        return { ok: true, sha: "sha-1" };
      },
    };
    const definition = createStateCommandDefinition(runtime);
    const result = (await definition.handler?.({
      positionals: ["repair", "GH-434"],
      flags: { "--file": FILE },
    } as never)) as { data?: { commitSha?: string } };
    // Q-2: the handler answers the envelope's `{ data }`; the repair commit's
    // SHA is the success payload's member.
    expect(result.data?.commitSha).toBe("sha-1");
    expect(commits).toHaveLength(1);
    const body = commits[0]?.body ?? "";
    expect(body).toContain("Repaired-By: pm");
    expect(body).toContain(`Repaired-File: ${FILE}`);
    expect(hasIntactRepairTrailers(body)).toBe(true);
    expect(body).toContain("Refs: GH-434");
    expect(body).toContain("Areas: change");
    expect(body).toContain("Generated-by:");
    expect(commits[0]?.message?.templateId).toBe("state.repair.v1");
    expect(commits[0]?.message?.contextHash.length).toBeGreaterThan(0);
    expect(commits[0]?.files).toEqual([FILE]);
    expect(commits[0]?.subject).toBe("fix(change): repair the open-items file");
  });

  test("a refused commit refuses the repair outcome", async () => {
    const runtime: StateCommandRuntime = {
      repairedBy: "pm",
      readFile: () => handEdited,
      committedBlob: () => healthy,
      decode: (text) => {
        try {
          return parse(text);
        } catch {
          return undefined;
        }
      },
      writeFile: () => undefined,
      commit: async () => ({ ok: false, code: "commit.atomic-abort", detail: "refused" }),
    };
    const definition = createStateCommandDefinition(runtime);
    const result = (await definition.handler?.({
      positionals: ["repair", "GH-434"],
      flags: { "--file": FILE },
    } as never)) as { error?: { code?: string } };
    expect(result.error?.code).toBe("commit.atomic-abort");
  });
});

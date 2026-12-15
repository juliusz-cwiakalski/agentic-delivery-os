/**
 * TC-PLANSUM-005 / TC-PSCAN-001/002 (foundation slice) — the prompt scan is
 * deterministic, non-vacuous, and rejects plan progress, hand-edited phase
 * state, and raw git writes in the foundation lifecycle prompts.
 */
import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  PROMPT_INVENTORY_PATH,
  type PromptInventory,
  runPromptConformance,
  scanInventory,
  scannedPromptFiles,
  scanPromptText,
  scanRootCoverage,
} from "../../scripts/checks/prompt-conformance";

describe("TC-PLANSUM-005 plan progress stays out of the plan", () => {
  test("a prompt that writes a tasks key or updates the plan is rejected", () => {
    for (const text of [
      "Add a tasks: list to each phase.",
      "Update the plan file with task completion.",
      "Mark phase 2 complete in the plan.",
    ]) {
      const findings = scanPromptText("fixture.md", text);
      expect(findings.map((finding) => finding.rule)).toContain("plan.no-progress");
    }
  });

  test("a prompt that keeps progress in pm-notes is accepted", () => {
    const findings = scanPromptText(
      "fixture.md",
      "Append a pm-notes notes entry; never add a tasks key.",
    );
    expect(findings).toEqual([]);
  });
});

describe("TC-PSCAN-001/002 foundation prompt invariants", () => {
  test("hand-written phase state and raw git writes are rejected", () => {
    const phase = scanPromptText("fixture.md", "Mark delivery completed in pm-notes.");
    expect(phase.map((finding) => finding.rule)).toContain("phase.no-hand-edit");
    const git = scanPromptText("fixture.md", "Run git add -A and then git commit.");
    expect(git.map((finding) => finding.rule)).toContain("git.no-raw-write");
    const url = scanPromptText("fixture.md", "Set phases.pr_creation.url: https://example.test");
    expect(url.map((finding) => finding.rule)).toContain("phase.no-pr-url-write");
  });

  test("negated prohibitions are allowed", () => {
    expect(scanPromptText("fixture.md", "Never run git add or git commit.")).toEqual([]);
    expect(scanPromptText("fixture.md", "Do not mark delivery completed in pm-notes.")).toEqual([]);
  });
});

describe("TC-PSCAN-005 determinism and non-vacuity", () => {
  test("the live inventory scans clean twice with identical counts", () => {
    const first = runPromptConformance();
    const second = runPromptConformance();
    expect(first).toEqual([]);
    expect(second).toEqual([]);
    expect(first.length).toBe(second.length);
  });

  test("missing required phrases and non-negated forbidden literals fail", () => {
    const inventory: PromptInventory = {
      schemaVersion: "prompt.inventory.v1",
      prompts: [
        {
          path: "a.md",
          required: ["phase complete"],
          forbidden: ["git add"],
        },
      ],
    };
    const findings = scanInventory(inventory, (relative) =>
      relative === "a.md" ? "git add -A\n" : "",
    );
    const rules = findings.map((finding) => finding.rule);
    expect(rules).toContain("forbidden.literal");
    expect(rules).toContain("required.phrase");
  });
});

describe("GH-521 TC-23 the definitions name the batch verbs and the rendered pull request text", () => {
  const read = (relative: string): string => readFileSync(join(process.cwd(), relative), "utf8");

  /** The batch-verb rule each coordination definition must state, source and generated copy. */
  const BATCH_DEFINITIONS = [
    { path: ".opencode/agents/reviewer.md", phrase: "jaiship review finding add-batch" },
    { path: ".opencode/agents/readiness-reviewer.md", phrase: "jaiship review finding add-batch" },
    { path: ".opencode/agents/contract-author.md", phrase: "jaiship contract add-batch" },
    { path: ".opencode/agents/pm.md", phrase: "jaiship contract add-batch" },
    { path: ".opencode/agents/pm.md", phrase: "jaiship review finding add-batch" },
  ] as const;

  /** The rendered-text rule each pull request definition must state. */
  const MESSAGE_PR_DEFINITIONS = [
    ".opencode/agents/coder.md",
    ".opencode/agents/pr-manager.md",
  ] as const;

  test("the reviewer, the pre-code reader, the contract author and the pm name the batch verbs", () => {
    const missing = BATCH_DEFINITIONS.filter(
      ({ path, phrase }) => !read(path).includes(phrase),
    ).map(({ path, phrase }) => `${path}: ${phrase}`);
    expect(missing).toEqual([]);
  });

  test("the coder and the pr-manager read the pull request text from the message service", () => {
    for (const path of MESSAGE_PR_DEFINITIONS) {
      const text = read(path);
      expect(text, path).toContain("jaiship message pr");
      expect(text, path).not.toContain(
        "copy `deliveryRequest.title` and `deliveryRequest.description`",
      );
    }
  });

  test("the generated plugin carries the same rules as its sources", () => {
    const missing: string[] = [];
    for (const { path, phrase } of BATCH_DEFINITIONS) {
      const generated = `.ados-claude/agents/${path.split("/").at(-1) ?? ""}`;
      if (!read(generated).includes(phrase)) missing.push(`${generated}: ${phrase}`);
    }
    for (const path of MESSAGE_PR_DEFINITIONS) {
      const generated = `.ados-claude/agents/${path.split("/").at(-1) ?? ""}`;
      if (!read(generated).includes("jaiship message pr")) missing.push(`${generated}: message pr`);
    }
    expect(missing).toEqual([]);
  });

  test("the pin is not vacuous: a stripped definition fails by name", () => {
    const stripped = read(".opencode/agents/reviewer.md").replaceAll(
      "jaiship review finding add-batch",
      "",
    );
    const missing = BATCH_DEFINITIONS.filter(
      ({ path, phrase }) =>
        (path === ".opencode/agents/reviewer.md" ? stripped : read(path)).includes(phrase) ===
        false,
    ).map(({ path, phrase }) => `${path}: ${phrase}`);
    expect(missing).toEqual([".opencode/agents/reviewer.md: jaiship review finding add-batch"]);
  });
});

describe("TC-GH418-030 the scan covers every declared root, non-vacuously", () => {
  test("the counted walk visits every definition file under both plural roots", () => {
    const files = scannedPromptFiles();
    expect(files.filter((file) => file.startsWith(".opencode/agents/"))).toHaveLength(24);
    expect(files.filter((file) => file.startsWith(".opencode/commands/"))).toHaveLength(18);
    expect(files).toHaveLength(42);
    expect(new Set(files).size).toBe(42);
  });

  test("an absent or empty declared root is a finding, not a silent pass", () => {
    expect(scanRootCoverage()).toEqual([]);
    const root = mkdtempSync(join(tmpdir(), "gh418-prompt-root-"));
    try {
      mkdirSync(join(root, ".opencode/agents"), { recursive: true });
      mkdirSync(join(root, "tests/fixtures/prompt-inventory"), { recursive: true });
      writeFileSync(
        join(root, PROMPT_INVENTORY_PATH),
        JSON.stringify({
          schemaVersion: "prompt.inventory.v1",
          scanRoots: [".opencode/agents", ".opencode/commands"],
          prompts: [],
        }),
      );
      writeFileSync(join(root, ".opencode/agents/planted.md"), "A prompt with no violation.\n");
      const findings = scanRootCoverage(root);
      expect(findings.map((finding) => finding.rule)).toEqual(["root.empty"]);
      expect(findings[0]?.file).toBe(".opencode/commands");
      expect(scannedPromptFiles(root)).toContain(".opencode/agents/planted.md");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("GH-530 TC-07 no prompt definition carries the recovery guidance sentence", () => {
  const GUIDANCE_PHRASES = [
    "Read the existing artifacts in",
    "recreate the change through jaiship commands without hand-editing tool-owned state",
  ] as const;

  test("GH-530 no .opencode agents or commands definition contains the recovery guidance sentence and the conformance suite stays green", () => {
    const files = scannedPromptFiles().filter(
      (file) => file.startsWith(".opencode/agents/") || file.startsWith(".opencode/commands/"),
    );
    expect(files.filter((file) => file.startsWith(".opencode/agents/")).length).toBeGreaterThan(0);
    expect(files.filter((file) => file.startsWith(".opencode/commands/")).length).toBeGreaterThan(
      0,
    );
    const offending = files.filter((file) => {
      const text = readFileSync(join(process.cwd(), file), "utf8");
      return GUIDANCE_PHRASES.some((phrase) => text.includes(phrase));
    });
    expect(offending).toEqual([]);
    expect(runPromptConformance()).toEqual([]);
  });
});

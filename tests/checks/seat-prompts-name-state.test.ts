/**
 * AC-03 / PROOF-03 / TC-03 — every seat prompt and the built lifecycle prompt
 * name where state lives, and neither instructs a search for state outside the
 * change folder's declared discovery path and product roots.
 *
 * Deterministic and offline: it reads the committed agent definitions as text
 * and the pure lifecycle-prompt builder. It asserts the additive state stanza,
 * never a particular surrounding wording, and the existing `doc/changes/**`
 * discovery instruction (a checkout search) stays.
 */
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { buildLifecyclePrompt } from "../../packages/core/src/domain/dispatch-prompt";

const AGENT_ROOT = join(process.cwd(), ".opencode", "agents");
const GENERATED_AGENT_ROOT = join(process.cwd(), ".ados-claude", "agents");
const AGENTS_MD = join(process.cwd(), "AGENTS.md");

/** The exact facts the state stanza must name (AC-03, DEC-04, TDR-0089). */
const STANZA_MARKERS = [
  "chg-<workItemRef>-pm-notes.yaml",
  "chg-<workItemRef>-open-items.yaml",
  "events.jsonl",
  "candidates/",
  "~/.jaiship-state/**",
  ".ai/memory/**",
  ".ai/local/**",
] as const;

/** The three resolved local-state scopes and the command that resolves them (AC-09, DEC-07). */
const SCOPE_MARKERS = [
  "jaiship context scopes <ref>",
  "workstation",
  "~/.jaiship-state/projects/<cloneKey>/local",
  "repository-shared",
  "<changeFolder>/.local",
  "per-change",
] as const;

/** The repository-shared and per-change scopes are readable and writable local state. */
const READABLE_WRITABLE_SCOPES =
  "The repository-shared and per-change scopes are readable and writable local-state locations";

/** `.ai/local/**` is checkout-local scratch only, never a local-state scope. */
const CHECKOUT_LOCAL_SCRATCH = "`.ai/local/**` is checkout-local scratch only";

/** The change-folder discovery instruction is inside the checkout and stays. */
const CHANGE_FOLDER_DISCOVERY = "doc/changes/**";

/** The narrower no-search statement every prompt carries verbatim. */
const NO_OUTSIDE_SEARCH =
  "State is never searched for outside the change folder's declared discovery path and product roots.";

/** Instructions that would send a seat searching for state outside the roots. */
const FORBIDDEN_OUTSIDE_SEARCH = [
  "search the home directory",
  "search the filesystem for state",
  "find ~/.jaiship-state",
  "grep -r ~/.jaiship-state",
  "glob ~/.jaiship-state",
] as const;

/** Collapse whitespace so a wrapped stanza matches its one-line sentence. */
const normalize = (text: string): string => text.replace(/\s+/g, " ").trim();

const agentFiles = (root: string = AGENT_ROOT): readonly string[] =>
  readdirSync(root)
    .filter((entry) => entry.endsWith(".md"))
    .sort();

const readAgent = (file: string, root: string = AGENT_ROOT): string =>
  readFileSync(join(root, file), "utf8");

/** Assert every required fact of the state stanza on one normalized carrier. */
const expectStateStanza = (normalized: string): void => {
  for (const marker of STANZA_MARKERS) {
    expect({ marker, present: normalized.includes(marker) }).toEqual({ marker, present: true });
  }
  for (const marker of SCOPE_MARKERS) {
    expect({ marker, present: normalized.includes(marker) }).toEqual({ marker, present: true });
  }
  expect(normalized.includes(CHANGE_FOLDER_DISCOVERY)).toBe(true);
  expect(normalized.includes(NO_OUTSIDE_SEARCH)).toBe(true);
  expect(normalized.includes(READABLE_WRITABLE_SCOPES)).toBe(true);
  expect(normalized.includes(CHECKOUT_LOCAL_SCRATCH)).toBe(true);
  for (const forbidden of FORBIDDEN_OUTSIDE_SEARCH) {
    expect({ forbidden, present: normalized.includes(forbidden) }).toEqual({
      forbidden,
      present: false,
    });
  }
};

describe("TC-03 every seat prompt carries the state stanza", () => {
  test("the definitions directory is non-empty and every file names the state stores", () => {
    const files = agentFiles();
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const text = normalize(readAgent(file));
      for (const marker of STANZA_MARKERS) {
        expect({ file, marker, present: text.includes(marker) }).toEqual({
          file,
          marker,
          present: true,
        });
      }
      expect({ file, discovery: text.includes(CHANGE_FOLDER_DISCOVERY) }).toEqual({
        file,
        discovery: true,
      });
      expect({ file, noSearch: text.includes(NO_OUTSIDE_SEARCH) }).toEqual({
        file,
        noSearch: true,
      });
    }
  });

  test("every seat definition names the three local-state scopes as readable and writable", () => {
    for (const file of agentFiles()) {
      expectStateStanza(normalize(readAgent(file)));
    }
  });

  test("no seat prompt instructs a search for state outside the declared roots", () => {
    for (const file of agentFiles()) {
      const text = normalize(readAgent(file));
      for (const forbidden of FORBIDDEN_OUTSIDE_SEARCH) {
        expect({ file, forbidden, present: text.includes(forbidden) }).toEqual({
          file,
          forbidden,
          present: false,
        });
      }
    }
  });
});

describe("TC-03 the generated Claude agent mirror carries the state stanza", () => {
  test("every generated agent mirrors its source seat definition", () => {
    const sourceFiles = agentFiles();
    expect(agentFiles(GENERATED_AGENT_ROOT)).toEqual(sourceFiles);
    for (const file of sourceFiles) {
      const text = normalize(readAgent(file, GENERATED_AGENT_ROOT));
      expectStateStanza(text);
      expect({ file, memory: text.includes(".ai/memory/**") }).toEqual({ file, memory: true });
    }
  });
});

describe("TC-03 the built lifecycle prompt carries the state stanza", () => {
  const prompt = buildLifecyclePrompt({ ref: "GH-427", baseBranch: "main-tools" });
  const normalized = normalize(prompt);

  test("the State detection section keeps its marker", () => {
    expect(prompt).toContain("## State detection");
  });

  test("the prompt names every state store and the no-search rule", () => {
    for (const marker of STANZA_MARKERS) {
      expect({ marker, present: normalized.includes(marker) }).toEqual({
        marker,
        present: true,
      });
    }
    expect(normalized.includes(CHANGE_FOLDER_DISCOVERY)).toBe(true);
    expect(normalized.includes(NO_OUTSIDE_SEARCH)).toBe(true);
  });

  test("the prompt names the three local-state scopes as readable and writable", () => {
    expectStateStanza(normalized);
  });

  test("the prompt instructs no outside search", () => {
    for (const forbidden of FORBIDDEN_OUTSIDE_SEARCH) {
      expect({ forbidden, present: normalized.includes(forbidden) }).toEqual({
        forbidden,
        present: false,
      });
    }
    expect(normalized.includes("read-denied for non-edit seats")).toBe(false);
    expect(normalized.includes("edits are denied for standard seats")).toBe(false);
  });
});

describe("TC-03 root AGENTS.md carries the state stanza", () => {
  const normalized = normalize(readFileSync(AGENTS_MD, "utf8"));

  test("AGENTS.md names the three local-state scopes and keeps checkout-local scratch only", () => {
    for (const marker of SCOPE_MARKERS) {
      expect({ marker, present: normalized.includes(marker) }).toEqual({
        marker,
        present: true,
      });
    }
    expect(normalized.includes(".ai/memory/**")).toBe(true);
    expect(normalized.includes(".ai/local/**")).toBe(true);
    expect(normalized.includes(READABLE_WRITABLE_SCOPES)).toBe(true);
    expect(normalized.includes(CHECKOUT_LOCAL_SCRATCH)).toBe(true);
    for (const forbidden of FORBIDDEN_OUTSIDE_SEARCH) {
      expect({ forbidden, present: normalized.includes(forbidden) }).toEqual({
        forbidden,
        present: false,
      });
    }
  });
});

/** GH-567 proactive allowed-location and shared host shell-output guidance on root AGENTS.md (TC-07). */
const GH567_AGENTS_TOKENS = [
  "~/.local/share/opencode/shell/<shell-dir>/sh_*.out",
  "<changeFolder>/.local",
  "workstation",
  "repositoryShared",
  "changeLocal",
  "three local-state scopes",
  "bundle scopes",
  "proactive allowed-location naming",
  "external and refused",
  "/tmp",
  "/tmp/opencode",
  "roles use `<changeFolder>/.local` and the three local-state scopes instead",
  "Permission denied: external_directory",
  "no literal directory string",
  "not session-partitioned",
  "counts vary",
  "non-`sh_*.out` files can exist",
  "read-denied for the five declaring standard seats without an appended `read *` allow",
  "ceo-assistant",
  "list-less seats",
  "readable for the six seats appending `read *` allow",
  "external-researcher",
  "image-generator",
  "shell-tree edits are allowed only for the four edit-* seats appending `edit *` allow",
  "denied for every other seat",
  "two read-only seats `external-researcher` and `image-generator`, which append `edit *` deny",
  "grep reaches the shared tree through the base grep allow",
  "TDR-0089 GH-567 amendment",
] as const;

describe("GH-567 TC-07 root AGENTS.md names proactive allowed locations and shared host shell-output guidance", () => {
  const normalized = normalize(readFileSync(AGENTS_MD, "utf8"));

  test("AGENTS.md names the shared host shell-output pattern, per-change scratch, three scopes and /tmp refusal", () => {
    for (const token of GH567_AGENTS_TOKENS) {
      expect({ token, present: normalized.includes(token) }).toEqual({ token, present: true });
    }
  });

  // GH-567 adds the current-state no-outside-search sentence; the merge base
  // fe0e6308a carries no such sentence, so this pins an addition, not a preserved clause.
  test("AGENTS.md keeps the three-scope state stanza and checkout-local scratch rule and adds the current-state no-outside-search sentence", () => {
    for (const marker of SCOPE_MARKERS) {
      expect({ marker, present: normalized.includes(marker) }).toEqual({
        marker,
        present: true,
      });
    }
    expect(normalized.includes(READABLE_WRITABLE_SCOPES)).toBe(true);
    expect(normalized.includes(CHECKOUT_LOCAL_SCRATCH)).toBe(true);
    expect(normalized.includes(NO_OUTSIDE_SEARCH)).toBe(true);
    for (const forbidden of FORBIDDEN_OUTSIDE_SEARCH) {
      expect({ forbidden, present: normalized.includes(forbidden) }).toEqual({
        forbidden,
        present: false,
      });
    }
  });
});

/** GH-468 lane-containment plugin guard and tool-call bound guidance on root AGENTS.md (TC-08). */
const GH468_BRACED_HOME = "$" + "{HOME}";
const GH468_AGENTS_TOKENS = [
  ".opencode/plugin/lane-containment.ts",
  "TDR-0105",
  "permission.evaluate",
  "best-effort",
  "not a sandbox",
  "shell",
  "glob",
  "tool-call bound",
  "2,700,000 ms",
  "`0` disables",
  "the factory is the only override",
  "execCtx.signal",
  "guarantees the session-visible error, not that the underlying work stopped",
  "per call",
  "`list` tool",
  "2.3/2.2",
  "2.6.7",
  "unprobed",
  "(token: <token>)",
  "operator-like",
  "slash-only",
  "~<user>",
  GH468_BRACED_HOME,
  "token-read-as-a-path",
] as const;

const GH468_AGENTS_FORBIDDEN = [
  "GH-468 pull request",
  "owner accepts at the GH-468",
  "pending human owner review",
  "proposed for human owner review",
  "proposed for review",
  "not accepted now",
  "decision provenance",
] as const;

describe("GH-468 TC-08 root AGENTS.md names the committed plugin guard and bound with a TDR-0105 pointer", () => {
  const normalized = normalize(readFileSync(AGENTS_MD, "utf8"));

  test("AGENTS.md names the committed plugin best-effort shell/glob guard and tool-call bound with a one-time TDR-0105 pointer", () => {
    for (const token of GH468_AGENTS_TOKENS) {
      expect({ token, present: normalized.includes(token) }).toEqual({ token, present: true });
    }
    const pointerCount = normalized.split("TDR-0105").length - 1;
    expect({ pointerCount }).toEqual({ pointerCount: 1 });
    for (const forbidden of GH468_AGENTS_FORBIDDEN) {
      expect({ forbidden, present: normalized.includes(forbidden) }).toEqual({
        forbidden,
        present: false,
      });
    }
  });

  test("AGENTS.md preserves the three-scope state stanza, scratch rule and prior tokens", () => {
    for (const marker of SCOPE_MARKERS) {
      expect({ marker, present: normalized.includes(marker) }).toEqual({
        marker,
        present: true,
      });
    }
    expect(normalized.includes(READABLE_WRITABLE_SCOPES)).toBe(true);
    expect(normalized.includes(CHECKOUT_LOCAL_SCRATCH)).toBe(true);
    expect(normalized.includes(NO_OUTSIDE_SEARCH)).toBe(true);
    expect(normalized.includes("TDR-0089 GH-567 amendment")).toBe(true);
  });
});

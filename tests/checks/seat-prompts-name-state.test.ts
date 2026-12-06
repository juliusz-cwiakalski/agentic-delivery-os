/**
 * AC-04 / PROOF-04 / TC-03 — every seat prompt and the built lifecycle prompt
 * name where state lives, and neither instructs a search for state outside the
 * change folder's declared discovery path and the product roots.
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

/** The exact facts the state stanza must name (AC-04, DEC-04, TDR-0089). */
const STANZA_MARKERS = [
  "chg-<workItemRef>-pm-notes.yaml",
  "chg-<workItemRef>-open-items.yaml",
  "events.jsonl",
  "candidates/",
  "~/.jaiship-state/**",
  ".ai/memory/**",
  ".ai/local/**",
] as const;

/** The change-folder discovery instruction is inside the checkout and stays. */
const CHANGE_FOLDER_DISCOVERY = "doc/changes/**";

/** The narrower no-search statement every prompt carries verbatim. */
const NO_OUTSIDE_SEARCH =
  "State is never searched for outside the change folder's declared discovery path and the product roots.";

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

const agentFiles = (): readonly string[] =>
  readdirSync(AGENT_ROOT)
    .filter((entry) => entry.endsWith(".md"))
    .sort();

const readAgent = (file: string): string => readFileSync(join(AGENT_ROOT, file), "utf8");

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

  test("the prompt instructs no outside search", () => {
    for (const forbidden of FORBIDDEN_OUTSIDE_SEARCH) {
      expect({ forbidden, present: normalized.includes(forbidden) }).toEqual({
        forbidden,
        present: false,
      });
    }
  });
});

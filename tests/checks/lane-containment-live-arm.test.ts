/**
 * GH-468 TC-11 — the committed live-harness arm artifact records the real
 * nested `opencode run` session from a scratch project inside the lane
 * worktree carrying the committed plugin, the four guard outcomes with the
 * exact token-suffixed messages and the 200 ms factory variant cutting shell
 * `sleep 5` at about 257 ms; the emitted PR description carries the same
 * observations.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";

const ROOT = process.cwd();
const CHANGE_FOLDER =
  "doc/changes/2027-01/2027-01-01--GH-468--lane-containment-shell-glob-and-tool-call-bound";
const ARTIFACT = `${CHANGE_FOLDER}/live-harness-arm.md`;
const CONTRACT = `${CHANGE_FOLDER}/chg-GH-468-contract.yaml`;

const SHELL_REFUSAL =
  "LANE_BOUNDARY(GH-468): shell command references an absolute path outside the worktree boundary (token: /etc/hostname)";
const GLOB_REFUSAL =
  "LANE_BOUNDARY(GH-468): glob pattern targets an absolute path outside the worktree boundary (token: /etc/*.conf)";
const BOUND_REFUSAL =
  "LANE_TOOL_CALL_BOUND(GH-468): shell call exceeded the 200 ms tool-call bound";

const artifact = readFileSync(join(ROOT, ARTIFACT), "utf8");

type ContractShape = {
  readonly deliveryRequest?: { readonly description?: unknown };
};
const parsed = parseYaml(readFileSync(join(ROOT, CONTRACT), "utf8")) as ContractShape | null;
const description = parsed?.deliveryRequest?.description;

describe("GH-468 TC-11 the committed live-harness arm artifact records the real nested session", () => {
  test("the artifact is committed in the change folder, run via the harness CLI in a scratch project inside the lane worktree carrying the committed plugin", () => {
    expect(existsSync(join(ROOT, ARTIFACT))).toBe(true);
    expect(ARTIFACT.startsWith(".local/")).toBe(false);
    expect(ARTIFACT.includes("/.local/")).toBe(false);
    for (const token of [
      "opencode v2.6.7",
      "opencode run",
      "harness CLI",
      "scratch project",
      "lane worktree",
      ".opencode/plugin/lane-containment.ts",
      "not a CI gate",
      "scratch-r19-guard",
      "scratch-r19-bound",
      "guard.jsonl",
      "bound-7.jsonl",
    ]) {
      expect({ token, present: artifact.includes(token) }).toEqual({ token, present: true });
    }
  });

  test("the artifact records the four guard outcomes and the 200 ms bound cut with the exact token-suffixed messages", () => {
    for (const token of [
      "shell",
      "`echo hello`: allowed, output `hello`",
      "echo hello",
      "hello",
      "cat /etc/hostname",
      "session-visible `permission.rejected`",
      SHELL_REFUSAL,
      "`glob` `**/*.txt`: allowed",
      "prompt.txt",
      "note.txt",
      "/etc/*.conf",
      GLOB_REFUSAL,
      "createLaneContainmentPlugin(200)",
      "sleep 5",
      BOUND_REFUSAL,
      "about 257 ms",
      "observed elapsed 257 ms",
    ]) {
      expect({ token, present: artifact.includes(token) }).toEqual({ token, present: true });
    }
    for (const rawEvent of [
      '"type":"tool_use"',
      '\\"type\\":\\"permission.rejected\\"',
      '"tool":"shell"',
      '"tool":"glob"',
      '"status":"completed"',
      '"status":"error"',
      '"start":1798863675706,"end":1798863675963',
    ]) {
      expect({ rawEvent, present: artifact.includes(rawEvent) }).toEqual({
        rawEvent,
        present: true,
      });
    }
  });

  test("the emitted PR description carries the same live-harness arm observations", () => {
    expect(typeof description).toBe("string");
    const text = typeof description === "string" ? description : "";
    for (const token of [
      "## Live harness arm (opencode v2.6.7)",
      "live-harness-arm.md",
      "`shell` `echo hello`: allowed, output `hello`",
      SHELL_REFUSAL,
      "`glob` `**/*.txt`: allowed",
      "`prompt.txt`, `note.txt`",
      GLOB_REFUSAL,
      "createLaneContainmentPlugin(200)",
      "`shell` `sleep 5` cut at about 257 ms",
      BOUND_REFUSAL,
    ]) {
      expect({ token, present: text.includes(token) }).toEqual({ token, present: true });
    }
  });
});

/**
 * GH-468 TC-10 — the pull-request description emitted from the change
 * contract's `deliveryRequest.description` carries the concise pre-contract
 * live-probe evidence section and the committed live-harness arm observations
 * with the exact token-suffixed refusal messages, the 257 ms bound cut, the
 * truthful limits and the rollback note.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";

const ROOT = process.cwd();
const CONTRACT_PATH = join(
  ROOT,
  "doc",
  "changes",
  "2027-01",
  "2027-01-01--GH-468--lane-containment-shell-glob-and-tool-call-bound",
  "chg-GH-468-contract.yaml",
);

type DeliveryRequest = {
  readonly title?: unknown;
  readonly description?: unknown;
};

type ContractShape = {
  readonly deliveryRequest?: DeliveryRequest;
};

const loadDescription = (): string => {
  const parsed = parseYaml(readFileSync(CONTRACT_PATH, "utf8")) as ContractShape | null;
  const description = parsed?.deliveryRequest?.description;
  if (typeof description !== "string") {
    throw new Error("the GH-468 contract carries no deliveryRequest.description string");
  }
  return description;
};

const sectionBetween = (text: string, heading: string, nextHeading: string): string => {
  const start = text.indexOf(heading);
  expect({ heading, present: start >= 0 }).toEqual({ heading, present: true });
  const rest = text.slice(start + heading.length);
  const end = rest.indexOf(nextHeading);
  expect({ nextHeading, present: end >= 0 }).toEqual({ nextHeading, present: true });
  return rest.slice(0, end < 0 ? rest.length : end);
};

const description = loadDescription();
const liveProbe = sectionBetween(
  description,
  "## Live probe (opencode v2.6.7)",
  "## Live harness arm (opencode v2.6.7)",
);
const liveHarness = sectionBetween(
  description,
  "## Live harness arm (opencode v2.6.7)",
  "## Truthful limits and rollback",
);

describe("GH-468 TC-10 the emitted PR description carries the live-probe and live-harness arm evidence", () => {
  test("the Live probe (opencode v2.6.7) section records the eleven tools, the probe facts and the 2000 ms cut", () => {
    expect(description).toContain("## Live probe (opencode v2.6.7)");
    const required = [
      "Installed harness: opencode v2.6.7",
      "`execute`, `edit`, `glob`, `grep`, `read`, `shell`, `skill`, `subagent`, `webfetch`, `websearch`, `write`",
      "no `list` tool exists",
      "shell tool is named `shell`",
      "Committed block still refuses external read, grep, edit and write with `Permission denied: external_directory`",
      "in-worktree operations succeed",
      'Unguarded `glob /etc/*.conf` returned "No files found" silently',
      "`glob **/*.txt` matched",
      "glob pattern `*.conf` with path `/etc` was refused `Permission denied: external_directory`",
      "Unguarded shell `find / -maxdepth 2 -name passwd`, `cat /etc/hostname` and `echo hello` succeeded",
      "`permission.evaluate` receives `shell` with `[command]` and `glob` with `[pattern]`",
      "a deny with a message is session-visible `permission.rejected` carrying the exact message",
      "`tool.transform` with a 2,000 ms race and AbortSignal cut an 8 s busy-wait shell call at about 2,001 ms",
      "`LANE_TOOL_CALL_BOUND(GH-468): shell call exceeded the 2000 ms tool-call bound`",
      "`session_part`",
      "`session_message` carries no tool content",
    ];
    for (const token of required) {
      expect({ token, present: liveProbe.includes(token) }).toEqual({ token, present: true });
    }
  });

  test("the Live harness arm (opencode v2.6.7) section records the five committed-plugin outcomes with exact tokens", () => {
    expect(description).toContain("## Live harness arm (opencode v2.6.7)");
    const required = [
      "live-harness-arm.md",
      "`shell` `echo hello`: allowed, output `hello`",
      "`shell` `cat /etc/hostname`: refused session-visible `permission.rejected` with `LANE_BOUNDARY(GH-468): shell command references an absolute path outside the worktree boundary (token: /etc/hostname)`",
      "`glob` `**/*.txt`: allowed, matched the scratch project's text files (`prompt.txt`, `note.txt`)",
      "`glob` `/etc/*.conf`: refused with `LANE_BOUNDARY(GH-468): glob pattern targets an absolute path outside the worktree boundary (token: /etc/*.conf)`",
      "200 ms factory variant (`createLaneContainmentPlugin(200)`)",
      "`shell` `sleep 5` cut at about 257 ms with session-visible `LANE_TOOL_CALL_BOUND(GH-468): shell call exceeded the 200 ms tool-call bound`",
      "not a CI gate",
    ];
    for (const token of required) {
      expect({ token, present: liveHarness.includes(token) }).toEqual({ token, present: true });
    }
  });

  test("the description carries the truthful limits, token-read-as-a-path limit, rollback note and evidence references", () => {
    expect(description).toContain("## Truthful limits and rollback");
    const required = [
      "best-effort lexical check of literal command and pattern text, not a shell parser or sandbox",
      "a path built at run time from a variable or command substitution",
      "nested interpreter",
      "obfuscation",
      "symlink",
      "native code",
      "token-read-as-a-path",
      "tools outside the guard arm (`execute`, `skill`, `subagent`, `webfetch`, `websearch`) are not covered by the shell/glob guard while their execute is still wrapped by the bound",
      "The bound guarantees the session-visible error, not that the underlying work stopped",
      "Rollback: normal revert",
      "pm-notes",
      "committed `live-harness-arm.md` artifact",
    ];
    for (const token of required) {
      expect({ token, present: description.includes(token) }).toEqual({ token, present: true });
    }
  });
});

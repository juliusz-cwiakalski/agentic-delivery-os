/**
 * TC-HELP-003 — the reference pages match the delivered help surface: every
 * see-also target exists, and the coverage inventory names exactly the
 * prompt-required set.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PROMPT_REQUIRED_COMMANDS } from "../../packages/cli/src/entrypoint";
import { allHelpEntries } from "../../packages/cli/src/help";

const ROOT = process.cwd();
const PAGE_ROOT = "doc/planning/oss-tooling/milestones/m1/commands";
const M2_PAGE_ROOT = "doc/planning/oss-tooling/milestones/m2/commands";
const M4_PAGE_ROOT = "doc/planning/oss-tooling/milestones/m4/commands";
const M6_PAGE_ROOT = "doc/planning/oss-tooling/milestones/m6/commands";

/** The per-command reference-page root (GH-288 DEC-13). */
const pageFor = (command: string): string =>
  command === "verify"
    ? `${PAGE_ROOT}/verify-change.md`
    : command === "projects"
      ? `${M2_PAGE_ROOT}/projects.md`
      : command === "repos"
        ? `${M2_PAGE_ROOT}/repos.md`
        : command === "events"
          ? `${M2_PAGE_ROOT}/events.md`
          : command === "board"
            ? `${M2_PAGE_ROOT}/board.md`
            : command === "steer"
              ? `${M2_PAGE_ROOT}/steer.md`
              : command === "ceremony"
                ? `${M2_PAGE_ROOT}/ceremony.md`
                : command === "retro"
                  ? `${M2_PAGE_ROOT}/retro.md`
                  : command === "metrics"
                    ? `${M2_PAGE_ROOT}/metrics.md`
                    : command === "supervise"
                      ? `${M2_PAGE_ROOT}/supervise.md`
                      : command === "install"
                        ? `${M4_PAGE_ROOT}/install.md`
                        : command === "loop"
                          ? `${M4_PAGE_ROOT}/loop.md`
                          : command === "push"
                            ? `${M4_PAGE_ROOT}/push.md`
                            : command === "sync"
                              ? `${M4_PAGE_ROOT}/sync.md`
                              : command === "products"
                                ? `${M4_PAGE_ROOT}/products.md`
                                : command === "clones"
                                  ? `${M4_PAGE_ROOT}/clones.md`
                                  : command === "state"
                                    ? `${M6_PAGE_ROOT}/state.md`
                                    : command === "decisions"
                                      ? `${M6_PAGE_ROOT}/decisions.md`
                                      : command === "contract"
                                        ? `${M6_PAGE_ROOT}/contract.md`
                                        : command === "preflight"
                                          ? `${M6_PAGE_ROOT}/preflight.md`
                                          : command === "context"
                                            ? `${M6_PAGE_ROOT}/context.md`
                                            : command === "step"
                                              ? `${M6_PAGE_ROOT}/step.md`
                                              : command === "workflow"
                                                ? `${M6_PAGE_ROOT}/workflow.md`
                                                : command === "review"
                                                  ? `${M6_PAGE_ROOT}/review.md`
                                                  : command === "obligation"
                                                    ? `${M6_PAGE_ROOT}/obligation.md`
                                                    : command === "message"
                                                      ? `${M6_PAGE_ROOT}/message.md`
                                                      : command === "evidence"
                                                        ? `${M6_PAGE_ROOT}/evidence.md`
                                                        : command === "archive"
                                                          ? `${M6_PAGE_ROOT}/archive.md`
                                                          : `${PAGE_ROOT}/${command}.md`;
const coverage = JSON.parse(
  readFileSync(join(ROOT, "tests/fixtures/help-guide/coverage.json"), "utf8"),
) as { readonly commands: readonly string[]; readonly referencePages: readonly string[] };

describe("TC-HELP-003 reference-page parity", () => {
  test("every see-also target exists and is covered by the inventory", () => {
    const failures: string[] = [];
    for (const help of allHelpEntries()) {
      for (const target of help.seeAlso) {
        if (!existsSync(join(ROOT, target))) failures.push(`missing page ${target}`);
        if (!coverage.referencePages.includes(target)) failures.push(`unregistered ${target}`);
      }
    }
    expect(failures).toEqual([]);
  });

  test("each command page names its command and documents help", () => {
    const failures: string[] = [];
    for (const command of coverage.commands) {
      const page = pageFor(command);
      const text = readFileSync(join(ROOT, page), "utf8");
      if (!text.toLowerCase().includes(command)) failures.push(`${page}: missing command name`);
      if (!text.includes("--help")) failures.push(`${page}: missing --help`);
    }
    expect(failures).toEqual([]);
  });

  test("the inventory names exactly the prompt-required commands", () => {
    expect([...coverage.commands].sort()).toEqual([...PROMPT_REQUIRED_COMMANDS].sort());
  });

  test("archive is shipped as the last family after doctor and dispatch keeps exactly ten help entries", () => {
    expect(PROMPT_REQUIRED_COMMANDS).toContain("doctor");
    expect(PROMPT_REQUIRED_COMMANDS.at(-1)).toBe("archive");
    expect(PROMPT_REQUIRED_COMMANDS.at(-2)).toBe("doctor");
    expect(PROMPT_REQUIRED_COMMANDS.at(-3)).toBe("evidence");
    expect(PROMPT_REQUIRED_COMMANDS.at(-4)).toBe("message");
    expect(coverage.commands).toContain("doctor");
    expect(coverage.commands).toContain("archive");
    expect(coverage.referencePages).toContain(`${M6_PAGE_ROOT}/archive.md`);
    expect(coverage.referencePages).toContain(`${PAGE_ROOT}/doctor.md`);
    const doctorPage = readFileSync(join(ROOT, `${PAGE_ROOT}/doctor.md`), "utf8");
    expect(doctorPage).toContain("--help");
    expect(doctorPage).toContain("--version");
    expect(doctorPage.toLowerCase()).toContain("mounted");
    // §25.1 / TC-CONTRACT-002: the four operator forms are declared entries, so
    // the dispatch family count moves 5 -> 10 with an unchanged page set.
    expect(allHelpEntries().filter((entry) => entry.path[0] === "dispatch")).toHaveLength(10);
    // The coverage inventory carries one prompt-required `dispatch` entry.
    expect(coverage.commands.filter((command) => command === "dispatch")).toHaveLength(1);
  });
});

describe("TC-ACTION-036 the retro family's reference page is the M2 page", () => {
  test("the retro help entry points at the reconciled M2 page and the M1 snapshot stays", () => {
    expect(pageFor("retro")).toBe(`${M2_PAGE_ROOT}/retro.md`);
    expect(pageFor("metrics")).toBe(`${M2_PAGE_ROOT}/metrics.md`);
    const retro = allHelpEntries().filter((help) => help.path[0] === "retro");
    expect(retro.length).toBeGreaterThanOrEqual(2);
    for (const help of retro) {
      for (const target of help.seeAlso) {
        expect(coverage.referencePages).toContain(target);
      }
    }
    expect(coverage.referencePages).toContain(
      "doc/planning/oss-tooling/milestones/m1/commands/retro.md",
    );
  });
});

describe("GH-442 TC-08 the conflict-audit verb keeps the retro page parity", () => {
  test("the reconciled M2 page carries the conflicts verb beside the M1 snapshot and the help targets stay", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const m2 = readFileSync(
      join(process.cwd(), `${M2_PAGE_ROOT}/retro.md`),
      "utf8",
    );
    expect(m2).toContain("retro conflicts <ref> --base <base> [--json]");
    expect(m2).toContain("`--base <base>`");
    expect(m2).toContain("delivery.retro.conflict-audit.v1");
    const m1 = readFileSync(
      join(process.cwd(), "doc/planning/oss-tooling/milestones/m1/commands/retro.md"),
      "utf8",
    );
    expect(m1).toContain("retro conflicts <ref> --base <base> [--json]");
    expect(pageFor("retro")).toBe(`${M2_PAGE_ROOT}/retro.md`);
    const retro = allHelpEntries().filter((help) => help.path[0] === "retro");
    for (const help of retro) {
      for (const target of help.seeAlso) {
        expect(coverage.referencePages).toContain(target);
      }
    }
  });
});

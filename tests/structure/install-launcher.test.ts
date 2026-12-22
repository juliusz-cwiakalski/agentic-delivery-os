/**
 * GH-320 TC-BIN-054/066 — the launcher registration is its own declared step.
 *
 * The step is a named function, invoked only from the local-install path, reads
 * the install path from the executable's state-free self-description, adds one
 * declared layout reference to the CLI entry, composes no name-derived path, and
 * classifies its preconditions instead of skipping. Every assertion is driven by
 * an exported scanner so a seeded violation proves the guard is live.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  CLI_ENTRY,
  definitionsArmViolations,
  functionBody,
  harnessScopeViolations,
  installerArrayViolations,
  launcherStepViolations,
} from "./install-launcher-support";

const ROOT = process.cwd();
const installScript = readFileSync(join(ROOT, "scripts/install.sh"), "utf8");

describe("TC-BIN-066 the launcher step is its own declaration", () => {
  test("the installer's launcher step satisfies the declared structure", () => {
    expect(launcherStepViolations(installScript)).toEqual([]);
  });

  test("the step is declared once and invoked only from the local install", () => {
    expect(installScript.split("install_local_launcher() {").length - 1).toBe(1);
    expect(functionBody(installScript, "do_local_install")).toContain("install_local_launcher");
    expect(functionBody(installScript, "do_global_install") ?? "").not.toContain(
      "install_local_launcher",
    );
  });

  test("a seeded violation in a temp copy fails by name", () => {
    const withoutSelfDescription = installScript.replaceAll("--print-install-path", "--describe");
    expect(launcherStepViolations(withoutSelfDescription).join("\n")).toContain(
      "does not read the install path from self-description",
    );
    const withoutRuntimeCheck = installScript.replaceAll("command -v bun", "command -v sh");
    expect(launcherStepViolations(withoutRuntimeCheck).join("\n")).toContain(
      "does not classify a missing runtime",
    );
    const withPathSearch = installScript.replace(
      "exec bun",
      "command -v jaiship || true\nexec bun",
    );
    expect(launcherStepViolations(withPathSearch).join("\n")).toContain(
      "searches PATH for the product",
    );
    const composedPath = installScript.replace(
      `readonly CLI_ENTRY_RELATIVE="${CLI_ENTRY}"`,
      'readonly CLI_ENTRY_RELATIVE="${HOME}/.jaiship/bin/jaiship"',
    );
    expect(launcherStepViolations(composedPath).join("\n")).toContain(
      "composes a jaiship dot-directory path",
    );
    const calledFromGlobal = installScript.replace(
      "do_global_install() {",
      "do_global_install() {\n  install_local_launcher /tmp",
    );
    expect(launcherStepViolations(calledFromGlobal).join("\n")).toContain(
      "global-install path invokes the launcher step",
    );
  });
});

describe("TC-BIN-054 the installer arrays still name no binary", () => {
  const arrayBody = (name: string): string => {
    const start = installScript.indexOf(`${name}=(`);
    const end = installScript.indexOf(")", start);
    return start < 0 || end < 0 ? "" : installScript.slice(start, end);
  };

  test("neither array names a binary, entrypoint, or composer", () => {
    expect(installerArrayViolations(installScript)).toEqual([]);
    expect(arrayBody("ADOS_DELIVERY_SCRIPTS")).toContain('"scripts/deliver-ticket.sh"');
    expect(arrayBody("ADOS_DELIVERY_TOOLS")).toContain('"tools/clean-merged-branches"');
  });

  test("an injected array entry fails by name", () => {
    const injected = installScript.replace(
      "ADOS_DELIVERY_SCRIPTS=(",
      `ADOS_DELIVERY_SCRIPTS=(\n  "${CLI_ENTRY}"`,
    );
    expect(injected).not.toBe(installScript);
    const failures = installerArrayViolations(injected).join("\n");
    expect(failures).toContain("installer array ADOS_DELIVERY_SCRIPTS names the CLI surface");
    expect(failures).toContain("packages/cli");
  });
});

describe("GH-346 TC-INST-090/091 the managed-artifact guard is live", () => {
  test("the delivered guard is green and the delivered launcher is still owned", () => {
    expect(launcherStepViolations(installScript)).toEqual([]);
    expect(installScript).toContain(
      'readonly LAUNCHER_CONTENT_MARKER="# Installed by the local install"',
    );
    expect(installScript).toContain('readonly LAUNCHER_TARGET_MARKER="readonly TARGET="');
    expect(installScript).toContain('return "${EXIT_CONFIG}"');
  });

  test("a seeded copy without the guard, and one keyed on the record, fail by name", () => {
    const withoutGuard = installScript
      .replaceAll('"${existing}" != *"${LAUNCHER_CONTENT_MARKER}"*', "false")
      .replace(
        'if [[ -L "${install_path}" ]] || [[ -d "${install_path}" ]]; then',
        "if false; then",
      );
    const guardFailures = launcherStepViolations(withoutGuard).join("\n");
    expect(guardFailures).toContain("content predicate");
    expect(guardFailures).toContain("symlink");
    const recordKeyed = installScript.replace(
      'local existing=""',
      'local existing="" # install.json',
    );
    expect(launcherStepViolations(recordKeyed).join("\n")).toContain("reads the install record");
    const wholeFileRead = installScript.replace(
      `head -c "\${LAUNCHER_PROBE_BYTES}" "\${install_path}"`,
      'cat "${install_path}"',
    );
    expect(wholeFileRead).not.toBe(installScript);
    expect(launcherStepViolations(wholeFileRead).join("\n")).toContain(
      "not bounded to a probe window",
    );
  });
});

describe("TC-GH415-DEST-004 the global seed writes only the selected harness", () => {
  test("each harness branch is gated and writes only its own root", () => {
    expect(harnessScopeViolations(installScript)).toEqual([]);
  });

  test("a branch that writes the other harness's root fails by name", () => {
    const planted = installScript.replace(
      'ensure_dir "${agent_dest}" "~/.config/opencode/agents"',
      'ensure_dir "${CLAUDE_GLOBAL_DIR}/agents" "planted"',
    );
    expect(harnessScopeViolations(planted).join("\n")).toContain(
      "the OpenCode branch writes the Claude directory",
    );
  });
});

describe("TC-GH415-SHELL-012/013 the definitions step writes a selected Claude projection", () => {
  test("the delivered step reaches the Claude write before both arms", () => {
    expect(definitionsArmViolations(installScript)).toEqual([]);
  });

  test("a step that drops the Claude write, or seeds a managed install, fails by name", () => {
    const withoutClaude = installScript
      .split('install_claude_files "${CLAUDE_GLOBAL_DIR}"')
      .join(":");
    expect(definitionsArmViolations(withoutClaude).join("\n")).toContain(
      "never writes the Claude projection",
    );
    const seedingManaged = installScript.replace(
      "the OpenCode definitions are not seeded here",
      "install_global_files opencode; the OpenCode definitions are not seeded here",
    );
    expect(seedingManaged).not.toBe(installScript);
    expect(definitionsArmViolations(seedingManaged).join("\n")).toContain(
      "the managed-install arm seeds the OpenCode definitions",
    );
  });
});

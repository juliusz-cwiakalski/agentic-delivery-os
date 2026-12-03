/**
 * GH-346 TC-INST-093 (and the scanner arm behind TC-INST-092) — one owner per
 * artifact class.
 *
 * The installer owns repository artifacts and the launcher step; the lifecycle
 * family owns the binary, its slot, its record, and the managed PATH block. Each
 * surface names the other and neither deletes the other's artifacts. The
 * uninstaller derives both the install path and the record path from the
 * product's own read-free self-description — no hardcoded brand or record path —
 * and a missing binary reports no managed install without an error.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const INSTALLER = readFileSync(join(ROOT, "scripts/install.sh"), "utf8");
const UNINSTALLER = readFileSync(join(ROOT, "scripts/uninstall.sh"), "utf8");

const functionBody = (source: string, name: string): string | undefined => {
  const start = source.indexOf(`${name}() {`);
  if (start < 0) return undefined;
  const end = source.indexOf("\n}\n", start);
  return end < 0 ? undefined : source.slice(start, end);
};

/** The ownership split's structural rule over both script texts. */
export const ownershipViolations = (input: {
  readonly installer: string;
  readonly uninstaller: string;
}): readonly string[] => {
  const failures: string[] = [];
  const report = functionBody(input.uninstaller, "report_managed_install");
  if (report === undefined) {
    failures.push("the uninstaller declares no managed-install reporting arm");
  } else {
    if (!report.includes("--print-install-path")) {
      failures.push("the reporting arm does not ask the product for its install path");
    }
    if (!report.includes("env -u DELIVERY_OS_WORKING_NAME")) {
      failures.push("the reporting arm does not scrub the working-name override");
    }
    if (!report.includes("install uninstall")) {
      failures.push("the reporting arm does not name the owning removal command");
    }
    if (!report.includes("No managed install detected")) {
      failures.push("the reporting arm has no no-binary answer");
    }
    if (/rm -|rmdir|remove_file/u.test(report)) {
      failures.push("the reporting arm removes something");
    }
  }
  // No hardcoded brand install path and no hardcoded record path.
  if (input.uninstaller.includes("${HOME}/.jaiship")) {
    failures.push("the uninstaller hardcodes the brand install path");
  }
  if (/\/\.jaiship\/install\.json/u.test(input.uninstaller)) {
    failures.push("the uninstaller hardcodes the record path");
  }
  if (/stateDirectoryName|configDirectoryName/u.test(input.uninstaller)) {
    failures.push("the uninstaller composes a name-derived path");
  }
  // The installer names the lifecycle command and owns no lifecycle member.
  const launcher = functionBody(input.installer, "install_local_launcher") ?? "";
  if (!launcher.includes("lifecycle command")) {
    failures.push("the installer's refusal does not name the lifecycle command");
  }
  for (const forbidden of ["install.json", "install.record", ".previous"]) {
    if (input.installer.includes(forbidden)) {
      failures.push(`the installer names the lifecycle member ${forbidden}`);
    }
  }
  return failures;
};

describe("TC-INST-093 neither surface deletes the other's artifacts and each names the other", () => {
  test("the delivered ownership split is green", () => {
    expect(ownershipViolations({ installer: INSTALLER, uninstaller: UNINSTALLER })).toEqual([]);
  });

  test("the uninstaller's report removes nothing and the installer's refusal names the family", () => {
    const report = functionBody(UNINSTALLER, "report_managed_install") ?? "";
    expect(report).toContain("removes no binary, slot, record, or Jaiship root");
    expect(report).toContain("Managed install detected at");
    const launcher = functionBody(INSTALLER, "install_local_launcher") ?? "";
    expect(launcher).toContain("refusing:");
    expect(launcher).toContain("no launcher was written");
  });

  test("a missing reporting arm and a hardcoded path both fail by name", () => {
    const withoutReport = UNINSTALLER.replace("report_managed_install() {", "report_nothing() {");
    const failures = ownershipViolations({
      installer: INSTALLER,
      uninstaller: withoutReport,
    }).join("\n");
    expect(failures).toContain("no managed-install reporting arm");
    const hardcoded = `${UNINSTALLER}\nrm -f "\${HOME}/.jaiship/install.json"\n`;
    expect(
      ownershipViolations({ installer: INSTALLER, uninstaller: hardcoded }).join("\n"),
    ).toContain("hardcodes the record path");
    const composed = `${UNINSTALLER}\npath="\${HOME}/.jaiship"\n`;
    expect(
      ownershipViolations({ installer: INSTALLER, uninstaller: composed }).join("\n"),
    ).toContain("hardcodes the brand install path");
  });

  test("a scanner arm records the uninstaller's probe source", () => {
    // TC-INST-092's detection source is asserted, not left to review.
    expect(UNINSTALLER).toContain('readonly CLI_ENTRY_RELATIVE="packages/cli/bin/jaiship.ts"');
    expect(UNINSTALLER).toContain("env -u DELIVERY_OS_WORKING_NAME");
    expect(UNINSTALLER).toContain("install_path}.previous");
    expect(UNINSTALLER).toContain("record_path=");
  });
});

describe("GH-365 the migration verb is one owned family member", () => {
  test("the family declares the migration subcommand and keeps ownership in one gate", async () => {
    const { INSTALL_SUBCOMMANDS } = await import("../../packages/cli/src/commands/install");
    expect(INSTALL_SUBCOMMANDS).toContain("migrate");
    const source = readFileSync(join(ROOT, "packages/cli/src/commands/install.ts"), "utf8");
    const gate = source.indexOf("if (!runtime.ownsInstallation) return notOwningRefusal(runtime);");
    const dispatch = source.indexOf("const [subcommand] = invocation.positionals;");
    expect(gate).toBeGreaterThan(-1);
    expect(dispatch).toBeGreaterThan(gate);
  });
});

/**
 * GH-415 TC-GH415-DOC-004 — the ownership statement moves to the lifecycle.
 *
 * The installer carries the declared statement (the lifecycle owns the installed
 * definitions; the shell installer seeds them only before a product exists),
 * names `install` as the update path, and claims no ownership of the installed
 * set. Three controls prove the scanner can fail by name.
 */
export const definitionsOwnershipViolations = (installer: string): readonly string[] => {
  const failures: string[] = [];
  if (!installer.includes("the lifecycle owns the installed")) {
    failures.push("the installer does not state that the lifecycle owns the installed definitions");
  }
  if (!installer.includes("seeds them only before a product exists")) {
    failures.push("the installer does not state the gated seed");
  }
  const seed = functionBody(installer, "do_global_definitions") ?? "";
  if (!seed.includes("Update the product with its own")) {
    failures.push("the installer does not name install as the update path");
  }
  if (/owns the installed definitions/iu.test(seed) && !/lifecycle owns/iu.test(seed)) {
    failures.push("the installer claims ownership of the installed set");
  }
  if (/shell installers own/iu.test(installer)) {
    failures.push("a surviving 'shell installers own' clause");
  }
  return failures;
};

describe("TC-GH415-DOC-004 the ownership split names one owner per artifact class", () => {
  test("the installer carries the declared statement and names install", () => {
    expect(definitionsOwnershipViolations(INSTALLER)).toEqual([]);
  });

  test("the three negative controls fail by name", () => {
    const withoutStatement = INSTALLER.replace("the lifecycle owns the installed", "definitions");
    expect(definitionsOwnershipViolations(withoutStatement).join("\n")).toContain(
      "does not state that the lifecycle owns the installed definitions",
    );
    const withoutSeedGate = INSTALLER.replace(
      "seeds them only before a product exists",
      "seeds the definitions",
    );
    expect(definitionsOwnershipViolations(withoutSeedGate).join("\n")).toContain(
      "does not state the gated seed",
    );
    const staleClaim = `${INSTALLER}\n# the shell installers own repository artifacts\n`;
    expect(definitionsOwnershipViolations(staleClaim).join("\n")).toContain(
      "a surviving 'shell installers own' clause",
    );
  });

  test("the uninstaller still reports a managed install without removing it", () => {
    const report = functionBody(UNINSTALLER, "report_managed_install") ?? "";
    expect(report).toContain("Managed install detected at");
    expect(report).toContain("removes no binary, slot, record, or Jaiship root");
    expect(report).not.toMatch(/rm -|rmdir|remove_file/u);
  });
});

/**
 * Shared installer/launcher scanners for the launcher-step and installer-array
 * suites. Kept out of the `*.test` module so importing a scanner does not
 * register the launcher suite's tests in another worker.
 */

/** The declared layout reference to the CLI entry (the only binary-shaped name). */
export const CLI_ENTRY = "packages/cli/bin/jaiship.ts";
const STEP = "install_local_launcher";

export const functionBody = (source: string, name: string): string | undefined => {
  const start = source.indexOf(`${name}() {`);
  if (start < 0) return undefined;
  const end = source.indexOf("\n}\n", start);
  return end < 0 ? undefined : source.slice(start, end);
};

/** Structural violations for one installer source text (the guard's rule). */
export const launcherStepViolations = (source: string): string[] => {
  const failures: string[] = [];
  const declarations = source.split(`${STEP}() {`).length - 1;
  if (declarations !== 1) {
    failures.push(`launcher step ${STEP} is declared ${String(declarations)} times, expected once`);
  }
  const body = functionBody(source, STEP);
  if (body === undefined) {
    failures.push(`launcher step ${STEP} has no function body`);
    return failures;
  }
  const resolver = functionBody(source, "resolve_launcher_path") ?? "";
  const relevant = `${body}\n${resolver}`;
  if (!relevant.includes("--print-install-path")) {
    failures.push("the launcher step does not read the install path from self-description");
  }
  if (!relevant.includes("DELIVERY_OS_WORKING_NAME")) {
    failures.push("the launcher step does not scrub the working-name override");
  }
  if (!relevant.includes('"~/"')) {
    failures.push("the launcher step does not expand only the leading home marker");
  }
  if (!body.includes("command -v bun")) {
    failures.push("the launcher step does not classify a missing runtime");
  }
  if (!body.includes("has no CLI entry")) {
    failures.push("the launcher step does not classify a source without the CLI entry");
  }
  if (!body.includes("DRY_RUN")) {
    failures.push("the launcher step does not honour DRY_RUN");
  }
  if (!source.includes(`CLI_ENTRY_RELATIVE="${CLI_ENTRY}"`)) {
    failures.push(`the installer does not declare the CLI entry layout reference ${CLI_ENTRY}`);
  }
  if (/command -v\s+jaiship|which\s+jaiship/u.test(body)) {
    failures.push("the launcher step searches PATH for the product");
  }
  if (/--version/u.test(body)) {
    failures.push("the launcher step probes a version");
  }
  // No bash-side composition of a dot-directory or binary name from a working name.
  if (/\$\{HOME\}\/\.\$|stateDirectoryName|configDirectoryName/u.test(body)) {
    failures.push("the launcher step composes a name-derived path");
  }
  if (source.includes("${HOME}/.jaiship")) {
    failures.push("the installer composes a jaiship dot-directory path");
  }
  // The step is invoked from the local-install path only.
  const local = functionBody(source, "do_local_install");
  const global = functionBody(source, "do_global_install");
  if (local === undefined || !local.includes(STEP)) {
    failures.push("the local-install path does not invoke the launcher step");
  }
  if (global?.includes(STEP)) {
    failures.push("the global-install path invokes the launcher step");
  }
  // GH-346: the one content predicate. The step refuses anything at the install
  // path that is not the delivered launcher, decided by content, and names the
  // lifecycle command as the update path without reading the install record.
  if (!body.includes("LAUNCHER_CONTENT_MARKER")) {
    failures.push("the launcher step carries no content predicate for the delivered launcher");
  }
  if (!body.includes("LAUNCHER_PROBE_BYTES")) {
    failures.push("the launcher content predicate is not bounded to a probe window");
  }
  if (!body.includes("refusing:")) {
    failures.push("the launcher step has no classified refusal arm");
  }
  if (!body.includes("lifecycle command")) {
    failures.push("the launcher step's refusal does not name the lifecycle command");
  }
  if (/-L "\$\{install_path\}"/u.test(body) === false) {
    failures.push("the launcher step does not refuse a symlink at the install path");
  }
  if (/install\.json|install\.record|recordState|record_path/u.test(body)) {
    failures.push("the launcher step reads the install record as its guard");
  }
  // The launcher content executes exactly one absolute target.
  if ((body.match(/exec bun/gu) ?? []).length !== 1) {
    failures.push("the launcher content does not exec exactly one runtime target");
  }
  return failures;
};

/** Structural violations for the installer's delivery arrays (the guard's rule). */
export const installerArrayViolations = (source: string): string[] => {
  const failures: string[] = [];
  for (const name of ["ADOS_DELIVERY_SCRIPTS", "ADOS_DELIVERY_TOOLS"]) {
    const start = source.indexOf(`${name}=(`);
    if (start < 0) {
      failures.push(`installer array ${name} is missing`);
      continue;
    }
    const end = source.indexOf(")", start);
    if (end < 0) {
      failures.push(`installer array ${name} is unterminated`);
      continue;
    }
    const body = source.slice(start, end);
    if (!/"[^"]+"/u.test(body)) {
      failures.push(`installer array ${name} names no delivered member`);
    }
    for (const forbidden of [
      "packages/cli",
      "bin/jaiship",
      "bin/delivery-os",
      "bin-launcher",
      "jaiship.ts",
      "delivery-os.ts",
      "src/entrypoint",
      "createProductionComposer",
    ]) {
      if (body.includes(forbidden)) {
        failures.push(`installer array ${name} names the CLI surface ${forbidden}`);
      }
    }
  }
  return failures;
};

/** Structural violations for the global seed's harness scope (GH-415 DEST-004). */
export const harnessScopeViolations = (source: string): string[] => {
  const failures: string[] = [];
  const body = functionBody(source, "install_global_files");
  if (body === undefined) {
    failures.push("the global seed step has no function body");
    return failures;
  }
  const opencodeStart = body.indexOf('if [[ "${TOOL}" == "opencode"');
  const claudeStart = body.indexOf('if [[ "${TOOL}" == "claude"');
  if (opencodeStart < 0 || claudeStart < 0) {
    failures.push("the global seed does not gate both harness branches on --tool");
    return failures;
  }
  const opencodeBranch = body.slice(opencodeStart, claudeStart);
  const claudeBranch = body.slice(claudeStart);
  if (!opencodeBranch.includes("OPENCODE_GLOBAL_DIR")) {
    failures.push("the OpenCode branch does not write OPENCODE_GLOBAL_DIR");
  }
  if (opencodeBranch.includes("CLAUDE_GLOBAL_DIR")) {
    failures.push("the OpenCode branch writes the Claude directory");
  }
  if (!claudeBranch.includes("CLAUDE_GLOBAL_DIR")) {
    failures.push("the Claude branch does not write CLAUDE_GLOBAL_DIR");
  }
  if (claudeBranch.includes("OPENCODE_GLOBAL_DIR")) {
    failures.push("the Claude branch writes the OpenCode directory");
  }
  return failures;
};

/**
 * Structural violations for the definitions step's harness handling (GH-415
 * review F-1, TC-GH415-SHELL-012/013): the Claude projection is reached before
 * the delegation and managed-install arms, and only the OpenCode seed is gated on
 * the managed-install state.
 */
export const definitionsArmViolations = (source: string): string[] => {
  const failures: string[] = [];
  const body = functionBody(source, "do_global_definitions");
  if (body === undefined) {
    failures.push("the definitions step has no function body");
    return failures;
  }
  const claude = body.indexOf("install_claude_files");
  const delegation = body.indexOf("Delegating to the checkout's compiled artifact");
  const managed = body.indexOf("a managed install is present");
  const opencodeSeed = body.indexOf("install_global_files opencode");
  if (claude < 0) failures.push("the definitions step never writes the Claude projection");
  if (delegation < 0) failures.push("the definitions step does not declare its delegation arm");
  if (managed < 0) failures.push("the definitions step does not declare its managed-install arm");
  if (opencodeSeed < 0) {
    failures.push("the definitions step does not seed only the OpenCode harness");
  }
  if (!body.includes('want_claude="true"') || !body.includes('want_opencode="true"')) {
    failures.push("the definitions step does not derive the harness selection from --tool");
  }
  if (claude >= 0 && delegation >= 0 && !(claude < delegation)) {
    failures.push("the Claude projection is not reached before the delegation arm");
  }
  if (claude >= 0 && managed >= 0 && !(claude < managed)) {
    failures.push("the Claude projection is not reached before the managed-install arm");
  }
  if (managed >= 0 && body.slice(managed).includes("install_global_files")) {
    failures.push("the managed-install arm seeds the OpenCode definitions");
  }
  return failures;
};

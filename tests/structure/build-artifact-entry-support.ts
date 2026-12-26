/**
 * Shared build-entry scanners for the build-artifact-entry and entrypoint
 * suites. Kept out of the `*.test` module so importing a scanner does not
 * register the build-entry suite's tests in another worker.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

const WORKING_NAMES = ["delivery-os", "jaiship"] as const;
export const BUILD_ENTRY = "scripts/build-binary.ts";

export type Gh664RecordedOutcome = "keep" | "revert";

/** Frozen GH-664 measurement outcome; permanent suites import this instead of doc/changes. */
export const GH664_RECORDED_OUTCOME: Gh664RecordedOutcome = "keep";

export type Manifest = {
  readonly scripts?: Readonly<Record<string, string>>;
};

export const readManifest = (root: string): Manifest =>
  JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as Manifest;

/** The two delivered installer arrays, when the tree carries the installer. */
const installerArrays = (root: string): Readonly<Record<string, string>> => {
  const path = join(root, "scripts/install.sh");
  let text = "";
  try {
    text = readFileSync(path, "utf8");
  } catch {
    return {};
  }
  const arrays: Record<string, string> = {};
  for (const name of ["ADOS_DELIVERY_SCRIPTS", "ADOS_DELIVERY_TOOLS"]) {
    const start = text.indexOf(`${name}=(`);
    const end = start < 0 ? -1 : text.indexOf(")", start);
    arrays[name] = start < 0 || end < 0 ? "" : text.slice(start, end);
  }
  return arrays;
};

/**
 * The declared build-entry invariants (TC-BIN-060 step 1 and step 2): the
 * artifact entry is additive, the package build and the aggregate gate are
 * unchanged, and neither delivery array names the artifact, the CLI, or the
 * build entry.
 */
export const buildEntryViolations = (root: string): string[] => {
  const failures: string[] = [];
  const manifest = readManifest(root);
  const build = manifest.scripts?.build;
  const binary = manifest.scripts?.["build:binary"];
  const aggregate = manifest.scripts?.check;
  if (binary === undefined || !binary.includes(BUILD_ENTRY)) {
    failures.push(`build:binary must exist and invoke ${BUILD_ENTRY}`);
  }
  if (build !== "pnpm -r build") {
    failures.push(`the package build chain must stay "pnpm -r build" (found ${String(build)})`);
  }
  if (aggregate?.includes("build:binary")) {
    failures.push("the aggregate check must not chain the artifact build");
  }
  for (const [name, script] of Object.entries(manifest.scripts ?? {})) {
    if (name === "build:binary") continue;
    if (script.includes("build-binary") || /--compile/u.test(script)) {
      failures.push(`script ${name} declares a second artifact build path`);
    }
  }
  const arrays = installerArrays(root);
  for (const [name, body] of Object.entries(arrays)) {
    for (const forbidden of [
      BUILD_ENTRY,
      "build-binary",
      "packages/cli",
      "bin/jaiship",
      "bin/delivery-os",
      "dist/jaiship",
    ]) {
      if (body.includes(forbidden)) failures.push(`${name} names ${forbidden}`);
    }
  }
  return failures;
};

export type LiteralSite = {
  readonly file: string;
  readonly constant: string;
  readonly value: string;
};

export const listTypeScriptFiles = (root: string, relative: string): string[] => {
  const results: string[] = [];
  const walk = (current: string): void => {
    let entries: ReturnType<typeof readdirSync>;
    try {
      entries = readdirSync(join(root, current), { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const next = `${current}/${entry.name}`;
      if (entry.isDirectory()) {
        if (entry.name === "dist" || entry.name === "node_modules") continue;
        walk(next);
      } else if (entry.name.endsWith(".ts")) results.push(next);
    }
  };
  walk(relative);
  return results.sort();
};

/** The declared build-side scan root: `scripts/`, outside the `packages/**` walk. */
export const buildSideLiteralSites = (root: string): readonly LiteralSite[] => {
  const sites: LiteralSite[] = [];
  for (const file of listTypeScriptFiles(root, "scripts")) {
    const source = ts.createSourceFile(
      file,
      readFileSync(join(root, file), "utf8"),
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TS,
    );
    const visit = (node: ts.Node): void => {
      if (
        (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) &&
        (WORKING_NAMES as readonly string[]).includes(node.text)
      ) {
        const parent = node.parent;
        const constant =
          ts.isVariableDeclaration(parent) && ts.isIdentifier(parent.name)
            ? parent.name.text
            : "expression";
        sites.push({ file, constant, value: node.text });
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return sites;
};

/** The declared build-side inventory: exactly one site, on the build entry. */
const DECLARED_BUILD_SIDE_SITES: readonly LiteralSite[] = [
  { file: BUILD_ENTRY, constant: "PRIMARY_WORKING_NAME", value: "jaiship" },
  // GH-422 A-6: the seat-binding invariant declares this repository's working
  // name as its static input; it never resolves the brand at check time.
  {
    file: "scripts/checks/harness-seat-binding.ts",
    constant: "PINNED_WORKING_NAME",
    value: "jaiship",
  },
];

/** Compare the build-side scan with its declared inventory in both directions. */
export const buildSideViolations = (root: string): string[] => {
  const failures: string[] = [];
  const found = buildSideLiteralSites(root);
  for (const declared of DECLARED_BUILD_SIDE_SITES) {
    if (!found.some((site) => site.file === declared.file && site.constant === declared.constant)) {
      failures.push(`declared build-side site ${declared.file}:${declared.constant} is missing`);
    }
  }
  for (const site of found) {
    if (
      !DECLARED_BUILD_SIDE_SITES.some(
        (declared) =>
          declared.file === site.file &&
          declared.constant === site.constant &&
          declared.value === site.value,
      )
    ) {
      failures.push(
        `undeclared build-side literal ${site.file}:${site.constant} ("${site.value}")`,
      );
    }
  }
  return failures;
};

/** The primary bin's declared identity, read from its one process-edge constant. */
export const declaredPrimaryName = (root: string): string | undefined => {
  const source = ts.createSourceFile(
    "packages/cli/bin/jaiship.ts",
    readFileSync(join(root, "packages/cli/bin/jaiship.ts"), "utf8"),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  let name: string | undefined;
  const visit = (node: ts.Node): void => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === "DEFAULT_WORKING_NAME" &&
      node.initializer !== undefined &&
      ts.isStringLiteral(node.initializer)
    ) {
      name = node.initializer.text;
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return name;
};

/** The artifact name the build entry derives, read from its one declared site. */
export const derivedArtifactName = (root: string): string | undefined =>
  buildSideLiteralSites(root).find((site) => site.file === BUILD_ENTRY)?.value;

/**
 * TC-BIN-060 step 6 and TC-BIN-071: the two identity declarations agree, and no
 * second (alias-named) artifact entry exists anywhere.
 */
export const artifactSetViolations = (root: string): string[] => {
  const failures: string[] = [];
  const primary = declaredPrimaryName(root);
  const derived = derivedArtifactName(root);
  if (primary === undefined) failures.push("the primary bin declares no working name");
  if (derived === undefined) failures.push("the build entry derives no artifact name");
  if (primary !== undefined && derived !== undefined && primary !== derived) {
    failures.push(`artifact name ${derived} disagrees with the primary identity ${primary}`);
  }
  const manifest = readManifest(root);
  for (const [name, script] of Object.entries(manifest.scripts ?? {})) {
    if (name === "build:binary") continue;
    if (/--compile|--outfile/u.test(script) && /jaiship|delivery-os/u.test(script)) {
      failures.push(`script ${name} declares a second artifact-producing entry`);
    }
  }
  const buildSource = readFileSync(join(root, BUILD_ENTRY), "utf8");
  if (buildSource.includes("delivery-os")) {
    failures.push("the build entry names the compatibility alias");
  }
  return failures;
};

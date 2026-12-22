/**
 * Shared branding-seam scanner for the branding seam and entrypoint suites.
 * Kept out of the `*.test` module so importing the scanner does not register
 * the branding suite's tests in another worker.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

export const BRANDING_DIR = "packages/core/src/branding/";
const CONTRACTS_DIR = "packages/core/src/contracts/";
export const FIELDS = [
  "productName",
  "binaryName",
  "packageScope",
  "environmentPrefix",
  "configDirectoryName",
  "stateDirectoryName",
  "mcpToolPrefix",
  "telemetryNamespace",
  "docsBaseUrl",
  "repositoryUrl",
  "releaseAssetPrefix",
  "installPath",
] as const;
const SYNTHETIC_NAMES = [".renamed-product", ".alt-brand", ".synthetic", "example-product"];
const OVERRIDE_VARIABLE = "DELIVERY_OS_WORKING_NAME";

const listTypeScriptFiles = (root: string): string[] => {
  const results: string[] = [];
  const walk = (relative: string): void => {
    for (const entry of readdirSync(join(root, relative), { withFileTypes: true })) {
      const next = `${relative}/${entry.name}`;
      if (entry.isDirectory()) {
        if (entry.name === "dist" || entry.name === "node_modules") continue;
        walk(next);
      } else if (entry.name.endsWith(".ts")) {
        results.push(next);
      }
    }
  };
  walk("packages");
  return results.sort();
};

const parseFile = (root: string, relative: string): ts.SourceFile =>
  ts.createSourceFile(
    relative,
    readFileSync(join(root, relative), "utf8"),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );

const propertyText = (name: ts.PropertyName | undefined, source: ts.SourceFile): string => {
  if (!name) return "";
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name))
    return name.text;
  return name.getText(source);
};

const isStringLiteralInitializer = (node: ts.Expression | undefined): boolean =>
  node !== undefined && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node));

const exportedStringConstants = (source: ts.SourceFile): string[] => {
  const names: string[] = [];
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    const exported = (statement.modifiers ?? []).some(
      (modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword,
    );
    if (!exported) continue;
    for (const declaration of statement.declarationList.declarations) {
      if (
        ts.isIdentifier(declaration.name) &&
        isStringLiteralInitializer(declaration.initializer)
      ) {
        names.push(declaration.name.text);
      }
    }
  }
  return names;
};

/**
 * GH-365 F-5/DM-9's one declared prior-literal exception: the override contract
 * commits the prior working-name input as a budgeted shim value. The exception
 * is exact — one file, one constant name, one value — and never covers a
 * current working-name literal.
 */
const DECLARED_PRIOR_OVERRIDE_FILE = "packages/core/src/contracts/config.ts";
const DECLARED_PRIOR_OVERRIDE_NAME = "PRIOR_WORKING_NAME_ENVIRONMENT_VARIABLE";

const isDeclaredPriorOverride = (file: string, source: ts.SourceFile, name: string): boolean => {
  if (file !== DECLARED_PRIOR_OVERRIDE_FILE || name !== DECLARED_PRIOR_OVERRIDE_NAME) return false;
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const declaration of statement.declarationList.declarations) {
      if (
        ts.isIdentifier(declaration.name) &&
        declaration.name.text === name &&
        declaration.initializer?.getText(source) === `"${OVERRIDE_VARIABLE}"`
      ) {
        return true;
      }
    }
  }
  return false;
};

const fieldLiterals = (source: ts.SourceFile): string[] => {
  const findings: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isPropertyAssignment(node) && isStringLiteralInitializer(node.initializer)) {
      const name = propertyText(node.name, source);
      if ((FIELDS as readonly string[]).includes(name)) findings.push(name);
    }
    if (ts.isVariableDeclaration(node) && isStringLiteralInitializer(node.initializer)) {
      const name = propertyText(node.name, source);
      if ((FIELDS as readonly string[]).includes(name)) findings.push(name);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return findings;
};

const brandShapedLiterals = (source: ts.SourceFile): number => {
  let count = 0;
  const visit = (node: ts.Node): void => {
    if (ts.isObjectLiteralExpression(node)) {
      const properties = new Set(
        node.properties
          .filter(ts.isPropertyAssignment)
          .map((entry) => propertyText(entry.name, source)),
      );
      if (FIELDS.every((field) => properties.has(field))) count += 1;
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return count;
};

const resolverParameterFailures = (root: string): string[] => {
  const file = `${BRANDING_DIR}index.ts`;
  const source = parseFile(root, file);
  const failures: string[] = [];
  const resolver = source.statements.find(
    (statement): statement is ts.FunctionDeclaration =>
      ts.isFunctionDeclaration(statement) && statement.name?.text === "resolveBrandIdentity",
  );
  if (!resolver) return [`${file}: missing resolveBrandIdentity declaration`];
  if (resolver.parameters.length !== 1) {
    failures.push(`${file}: resolveBrandIdentity must take exactly one input parameter`);
  }
  for (const parameter of resolver.parameters) {
    if (parameter.initializer !== undefined) {
      failures.push(`${file}: resolver parameter must not have a default value`);
    }
    if (!ts.isIdentifier(parameter.name) || parameter.name.text !== "input") {
      failures.push(`${file}: resolver parameter must be the ResolverInput object`);
    }
  }
  const resolverInput = source.statements.find(
    (statement): statement is ts.TypeAliasDeclaration =>
      ts.isTypeAliasDeclaration(statement) && statement.name.text === "ResolverInput",
  );
  if (!resolverInput || !ts.isTypeLiteralNode(resolverInput.type)) {
    failures.push(`${file}: ResolverInput type alias is required`);
  } else {
    for (const member of resolverInput.type.members) {
      if (!ts.isPropertySignature(member)) continue;
      const name = propertyText(member.name, source);
      if (name === "workingName" && member.questionToken !== undefined) {
        failures.push(`${file}: workingName must not be optional`);
      }
      if (name === "workingName" && member.type?.kind !== ts.SyntaxKind.StringKeyword) {
        failures.push(`${file}: workingName must be a string`);
      }
    }
  }
  return failures;
};

export const validateSeam = (root: string): string[] => {
  const failures: string[] = [...resolverParameterFailures(root)];
  const brandingFile = `${BRANDING_DIR}index.ts`;
  const brandingText = readFileSync(join(root, brandingFile), "utf8");
  if (brandingText.includes(OVERRIDE_VARIABLE)) {
    failures.push(`${brandingFile}: branding must not mention ${OVERRIDE_VARIABLE}`);
  }
  for (const name of SYNTHETIC_NAMES) {
    if (brandingText.includes(name)) {
      failures.push(`${brandingFile}: committed fixture name ${name} must not appear in branding`);
    }
  }
  for (const file of listTypeScriptFiles(root)) {
    const source = parseFile(root, file);
    for (const constant of exportedStringConstants(source)) {
      if (isDeclaredPriorOverride(file, source, constant)) continue;
      failures.push(`${file}: exported module-level string constant ${constant} is not permitted`);
    }
    if (!file.startsWith(BRANDING_DIR)) {
      for (const field of fieldLiterals(source)) {
        failures.push(
          `${file}: field ${field} is assigned a string literal outside branding/contracts`,
        );
      }
      const shaped = brandShapedLiterals(source);
      if (shaped > 0 && !file.startsWith(CONTRACTS_DIR)) {
        failures.push(
          `${file}: BrandIdentity-shaped object literal is constructed outside branding`,
        );
      }
    }
  }
  return failures;
};

/**
 * The definitions source fixture (GH-415 F16, Appendix D).
 *
 * A scratch checkout carrying the product's agent and command markdown set, with
 * controllable content. Every path lives under the repo-local `tmp/tmpdir/`, so
 * no case touches an operator root.
 */
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();

export type DefinitionsSourceFixture = {
  readonly checkout: string;
  readonly agents: readonly string[];
  readonly commands: readonly string[];
  /** Read one product file's content. */
  readonly read: (subdirectory: "agents" | "commands", name: string) => string;
  /** Overwrite one product file (a hand edit or a dirty source). */
  readonly write: (subdirectory: "agents" | "commands", name: string, content: string) => void;
  /** Add an untracked product-named file. */
  readonly add: (subdirectory: "agents" | "commands", name: string, content: string) => void;
  /** Remove one product file. */
  readonly remove: (subdirectory: "agents" | "commands", name: string) => void;
  dispose: () => void;
};

const AGENT_COUNT = 25;
const COMMAND_COUNT = 20;

const pad = (value: number): string => String(value).padStart(2, "0");

/** Build one scratch checkout holding `agents` agent and `commands` command files. */
export const createDefinitionsSource = (
  input: {
    readonly label?: string;
    readonly agents?: number;
    readonly commands?: number;
    readonly revision?: string;
  } = {},
): DefinitionsSourceFixture => {
  const base = mkdtempSync(join(ROOT, `tmp/tmpdir/gh415-source-${input.label ?? "set"}-`));
  const checkout = join(base, "checkout");
  const agentNames = Array.from(
    { length: input.agents ?? AGENT_COUNT },
    (_unused, index) => `agent-${pad(index + 1)}.md`,
  );
  const commandNames = Array.from(
    { length: input.commands ?? COMMAND_COUNT },
    (_unused, index) => `command-${pad(index + 1)}.md`,
  );
  for (const subdirectory of ["agents", "commands"] as const) {
    mkdirSync(join(checkout, ".opencode", subdirectory), { recursive: true });
  }
  const revision = input.revision ?? "x".repeat(40);
  for (const name of agentNames) {
    writeFileSync(join(checkout, ".opencode", "agents", name), `# agent ${name} at ${revision}\n`);
  }
  for (const name of commandNames) {
    writeFileSync(
      join(checkout, ".opencode", "commands", name),
      `# command ${name} at ${revision}\n`,
    );
  }
  return {
    checkout,
    agents: agentNames,
    commands: commandNames,
    read: (subdirectory, name) =>
      readFileSync(join(checkout, ".opencode", subdirectory, name), "utf8"),
    write: (subdirectory, name, content) =>
      writeFileSync(join(checkout, ".opencode", subdirectory, name), content),
    add: (subdirectory, name, content) =>
      writeFileSync(join(checkout, ".opencode", subdirectory, name), content),
    remove: (subdirectory, name) =>
      rmSync(join(checkout, ".opencode", subdirectory, name), { force: true }),
    dispose: () => rmSync(base, { recursive: true, force: true }),
  };
};

/** The product basenames present in one source subdirectory. */
export const sourceNamesOf = (
  checkout: string,
  subdirectory: "agents" | "commands",
): readonly string[] => {
  try {
    return readdirSync(join(checkout, ".opencode", subdirectory))
      .filter((name) => name.endsWith(".md"))
      .sort();
  } catch {
    return [];
  }
};

/**
 * A scratch checkout carrying the repository's own definitions names and
 * content, so a case that pairs the lifecycle with the shell uninstaller's
 * by-name list uses the delivered basenames.
 */
export const createProductNamedDefinitionsSource = (
  label = "product-named",
): DefinitionsSourceFixture => {
  const base = mkdtempSync(join(ROOT, `tmp/tmpdir/gh415-source-${label}-`));
  const checkout = join(base, "checkout");
  const copied: Record<"agents" | "commands", string[]> = { agents: [], commands: [] };
  for (const subdirectory of ["agents", "commands"] as const) {
    const destination = join(checkout, ".opencode", subdirectory);
    mkdirSync(destination, { recursive: true });
    for (const name of readdirSync(join(ROOT, ".opencode", subdirectory))) {
      if (!name.endsWith(".md")) continue;
      writeFileSync(
        join(destination, name),
        readFileSync(join(ROOT, ".opencode", subdirectory, name)),
      );
      copied[subdirectory].push(name);
    }
    copied[subdirectory].sort();
  }
  return {
    checkout,
    agents: copied.agents,
    commands: copied.commands,
    read: (subdirectory, name) =>
      readFileSync(join(checkout, ".opencode", subdirectory, name), "utf8"),
    write: (subdirectory, name, content) =>
      writeFileSync(join(checkout, ".opencode", subdirectory, name), content),
    add: (subdirectory, name, content) =>
      writeFileSync(join(checkout, ".opencode", subdirectory, name), content),
    remove: (subdirectory, name) =>
      rmSync(join(checkout, ".opencode", subdirectory, name), { force: true }),
    dispose: () => rmSync(base, { recursive: true, force: true }),
  };
};

/**
 * The definitions destination fixture (GH-415 F4, F9, F10, Appendix D).
 *
 * A scratch harness destination seeded from a source set, with the sentinel and
 * occupant shapes the preservation cases need: a non-product file per
 * subdirectory, a hand-edited product file, a retired product name, and a
 * symlink or directory planted at a product name.
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { DefinitionsSourceFixture } from "./source.js";

/** The two destination subdirectories, resolved from one root. */
export const definitionsDirectoriesOf = (
  root: string,
): { readonly agents: string; readonly commands: string } => ({
  agents: join(root, "agents"),
  commands: join(root, "commands"),
});

/** The two destination subdirectories of one root, as a list. */
export const destinationsOf = (root: string): readonly string[] => {
  const directories = definitionsDirectoriesOf(root);
  return [directories.agents, directories.commands];
};

/** Write one non-product sentinel in one subdirectory and answer its path. */
export const plantSentinel = (
  destinationRoot: string,
  subdirectory: "agents" | "commands",
  name: string,
): string => {
  const directories = definitionsDirectoriesOf(destinationRoot);
  mkdirSync(directories[subdirectory], { recursive: true });
  const path = join(directories[subdirectory], name);
  writeFileSync(path, "# a sentinel\n");
  return path;
};

/** The product basenames present in one destination subdirectory. */
export const destinationNamesOf = (
  root: string,
  subdirectory: "agents" | "commands",
): readonly string[] => {
  try {
    return readdirSync(join(root, subdirectory))
      .filter((name) => name.endsWith(".md"))
      .sort();
  } catch {
    return [];
  }
};

/** Copy one source set into the destination by name, reading the source files. */
export const seedDestination = (input: {
  readonly destinationRoot: string;
  readonly source: DefinitionsSourceFixture;
  readonly omit?: readonly string[];
}): void => {
  const directories = definitionsDirectoriesOf(input.destinationRoot);
  mkdirSync(directories.agents, { recursive: true });
  mkdirSync(directories.commands, { recursive: true });
  const omit = new Set(input.omit ?? []);
  for (const subdirectory of ["agents", "commands"] as const) {
    const names = subdirectory === "agents" ? input.source.agents : input.source.commands;
    for (const name of names) {
      if (omit.has(name)) continue;
      writeFileSync(join(directories[subdirectory], name), input.source.read(subdirectory, name));
    }
  }
};

/** Write one non-product sentinel per subdirectory and answer their paths. */
export const plantSentinels = (destinationRoot: string): readonly string[] => {
  const directories = definitionsDirectoriesOf(destinationRoot);
  mkdirSync(directories.agents, { recursive: true });
  mkdirSync(directories.commands, { recursive: true });
  const agent = join(directories.agents, "my-own-notes.md");
  const command = join(directories.commands, "my-own-script.md");
  writeFileSync(agent, "# an adopter's own agent note\n");
  writeFileSync(command, "# an adopter's own command note\n");
  return [agent, command];
};

/** Edit one destination product file (the `modified` fixture). */
export const editDestinationFile = (
  destinationRoot: string,
  subdirectory: "agents" | "commands",
  name: string,
  content: string,
): string => {
  const path = join(destinationRoot, subdirectory, name);
  writeFileSync(path, content);
  return path;
};

/** Write a retired product name the current source does not ship. */
export const plantRetiredName = (destinationRoot: string): string => {
  const directories = definitionsDirectoriesOf(destinationRoot);
  mkdirSync(directories.commands, { recursive: true });
  const path = join(directories.commands, "retired-command.md");
  writeFileSync(path, "# a product name this revision no longer ships\n");
  return path;
};

/** Plant a symlink at a product name, pointing at a foreign target. */
export const plantSymlinkAtProductName = (input: {
  readonly destinationRoot: string;
  readonly subdirectory: "agents" | "commands";
  readonly name: string;
  readonly foreignTarget: string;
}): { readonly entry: string; readonly target: string } => {
  const directories = definitionsDirectoriesOf(input.destinationRoot);
  mkdirSync(directories[input.subdirectory], { recursive: true });
  writeFileSync(input.foreignTarget, "# a foreign target\n");
  const entry = join(directories[input.subdirectory], input.name);
  rmSync(entry, { force: true });
  symlinkSync(input.foreignTarget, entry);
  return { entry, target: input.foreignTarget };
};

/** Plant a directory at a product name, carrying one file. */
export const plantDirectoryAtProductName = (input: {
  readonly destinationRoot: string;
  readonly subdirectory: "agents" | "commands";
  readonly name: string;
}): { readonly entry: string; readonly inner: string } => {
  const directories = definitionsDirectoriesOf(input.destinationRoot);
  const entry = join(directories[input.subdirectory], input.name);
  mkdirSync(entry, { recursive: true });
  const inner = join(entry, "kept.txt");
  writeFileSync(inner, "# kept inside the directory\n");
  return { entry, inner };
};

/** Read one destination file's bytes, or `undefined` when it cannot be read. */
export const readDestinationFile = (path: string): string | undefined => {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return undefined;
  }
};

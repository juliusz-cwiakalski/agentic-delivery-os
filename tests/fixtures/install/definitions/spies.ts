/**
 * The instrumented install file port (GH-415 F17).
 *
 * Wraps the delivered node port and records every mutating call with its target,
 * so a case can assert that nothing outside the product's names is opened,
 * renamed, or removed, and that a second run performs zero destination writes.
 */
import { createNodeInstallFilePort } from "../../../../packages/adapters/src/file/index";
import type {
  InstallFilePort,
  InstallFileStat,
  InstallStagedWrite,
} from "../../../../packages/core/src/contracts/install";

export type PortOperation = {
  readonly op:
    | "writeStaged"
    | "copyStaged"
    | "rename"
    | "remove"
    | "mkdirp"
    | "chmod"
    | "removeTree";
  readonly path: string;
  readonly target?: string;
};

export type SpyFilePort = {
  readonly port: InstallFilePort;
  readonly operations: () => readonly PortOperation[];
  /** The mutating operations whose target lies under `root`. */
  readonly operationsUnder: (root: string) => readonly PortOperation[];
  readonly reset: () => void;
};

/**
 * Compose the spy port.
 *
 * `failCopyAt` fails the Nth `copyStaged` call (1-based); `failRenameAt` fails
 * the Nth `rename`. Both leave the previous destination bytes in place, which is
 * the property the atomicity case asserts.
 */
export const createSpyFilePort = (
  input: { readonly failCopyAt?: number; readonly failRenameAt?: number } = {},
): SpyFilePort => {
  const inner = createNodeInstallFilePort();
  let operations: PortOperation[] = [];
  let copies = 0;
  let renames = 0;
  const record = (operation: PortOperation): void => {
    operations = [...operations, operation];
  };
  const port: InstallFilePort = {
    stat: (path): InstallFileStat | undefined => inner.stat(path),
    readText: (path) => inner.readText(path),
    readPrefix: (path, maxBytes) => inner.readPrefix(path, maxBytes),
    writeStaged: (path, bytes, mode): InstallStagedWrite => {
      record({ op: "writeStaged", path });
      return inner.writeStaged(path, bytes, mode);
    },
    copyStaged: (path, sourcePath, mode): InstallStagedWrite => {
      record({ op: "copyStaged", path, target: sourcePath });
      copies += 1;
      if (input.failCopyAt !== undefined && copies === input.failCopyAt) {
        return { ok: false, reason: "the staged copy was injected to fail" };
      }
      return inner.copyStaged(path, sourcePath, mode);
    },
    digest: (path) => inner.digest(path),
    rename: (from, to) => {
      record({ op: "rename", path: from, target: to });
      renames += 1;
      if (input.failRenameAt !== undefined && renames === input.failRenameAt) return false;
      return inner.rename(from, to);
    },
    remove: (path) => {
      record({ op: "remove", path });
      return inner.remove(path);
    },
    list: (path) => inner.list(path),
    exists: (path) => inner.exists(path),
    mkdirp: (path) => {
      record({ op: "mkdirp", path });
      return inner.mkdirp(path);
    },
    chmod: (path, mode) => {
      record({ op: "chmod", path });
      return inner.chmod(path, mode);
    },
    removeTree: (path) => {
      record({ op: "removeTree", path });
      return inner.removeTree(path);
    },
  };
  return {
    port,
    operations: () => operations,
    operationsUnder: (root) =>
      operations.filter(
        (operation) => operation.path === root || operation.path.startsWith(`${root}/`),
      ),
    reset: () => {
      operations = [];
      copies = 0;
      renames = 0;
    },
  };
};

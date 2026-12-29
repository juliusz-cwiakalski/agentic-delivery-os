/**
 * The host-layer credential configuration reader (GH-396 API-2).
 *
 * Profiles and bindings live only in `<hostStateRoot>/credentials/config.yaml`.
 * The reader takes injected filesystem facts, parses through the delivered
 * yaml-parser seam, refuses any branch the host file does not own and validates
 * profiles and bindings through the shared credential-layer model. Origins are
 * rendered with the declared `layer=host file=<path> line=<n>` grammar.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import type {
  ConfigFailure,
  CredentialBindings,
  CredentialCredentials,
} from "@delivery-os/core/contracts";
import {
  credentialFileOrigin,
  credentialHostConfigPath,
  credentialOriginLabel,
  validateCredentialBindings,
  validateCredentialCredentials,
  validateCredentialPlacement,
} from "@delivery-os/core/contracts";
import { duplicateKeyField, parseConfigYaml } from "./yaml-parser.js";

/** Injected filesystem facts for the host credentials document. */
export type HostCredentialsFileSystem = {
  readonly exists: (path: string) => boolean;
  readonly readText: (path: string) => string;
  readonly size?: (path: string) => number | undefined;
};

/** Production filesystem facts over `node:fs`. */
export const nodeHostCredentialsFileSystem = (): HostCredentialsFileSystem => ({
  exists: (path) => {
    try {
      return existsSync(path);
    } catch {
      return false;
    }
  },
  readText: (path) => readFileSync(path, "utf8"),
  size: (path) => {
    const stat = statSync(path, { throwIfNoEntry: false });
    return stat?.isFile() === true ? stat.size : undefined;
  },
});

/** The host credentials read outcome. */
export type HostCredentialsConfigRead =
  | {
      readonly ok: true;
      readonly path: string;
      readonly credentials: CredentialCredentials;
      readonly bindings: CredentialBindings;
      readonly origins: Readonly<Record<string, string>>;
    }
  | { readonly ok: false; readonly error: ConfigFailure };

const failure = (
  path: string,
  key: string,
  message: string,
  code: ConfigFailure["code"] = "config.value.invalid",
): HostCredentialsConfigRead => ({
  ok: false,
  error: { kind: "config", code, file: path, key, message },
});

/** The host file owns only the credentials and bindings branches. */
const HOST_FILE_BRANCHES = new Set(["credentials", "bindings"]);

/**
 * Read and validate the host credentials document. An absent file is the valid
 * empty host layer; any other branch or malformed credential declaration is
 * refused by dotted field with the fixed host-layer message.
 */
export const readHostCredentialsConfig = (input: {
  readonly hostStateRoot: string;
  readonly fs?: HostCredentialsFileSystem;
}): HostCredentialsConfigRead => {
  const fs = input.fs ?? nodeHostCredentialsFileSystem();
  const path = credentialHostConfigPath(input.hostStateRoot);
  let present = false;
  try {
    present = fs.exists(path);
  } catch {
    return failure(path, "credentials", "the host credentials file could not be probed");
  }
  if (!present) {
    return { ok: true, path, credentials: {}, bindings: {}, origins: {} };
  }
  let text: string;
  try {
    text = fs.readText(path);
  } catch {
    return failure(path, "credentials", "the host credentials file could not be read");
  }
  const parsed = parseConfigYaml(text, "repository-committed", path);
  if (!parsed.ok) {
    const duplicate = duplicateKeyField(text);
    if (duplicate !== undefined) {
      return failure(path, duplicate, `duplicate key "${duplicate}" in the host credentials file`);
    }
    return { ok: false, error: parsed.error };
  }
  const values = parsed.facts.values;
  const placement = validateCredentialPlacement({ layer: "host", values });
  if (!placement.ok) {
    return failure(path, placement.key, placement.message);
  }
  for (const key of Object.keys(values)) {
    if (!HOST_FILE_BRANCHES.has(key)) {
      return failure(
        path,
        key,
        `${key}: the host credentials file accepts only credentials and bindings`,
      );
    }
  }
  let credentials: CredentialCredentials = {};
  if (values.credentials !== undefined) {
    const validated = validateCredentialCredentials(values.credentials);
    if (!validated.ok) return failure(path, validated.key, validated.message);
    credentials = validated.value;
  }
  let bindings: CredentialBindings = {};
  if (values.bindings !== undefined) {
    const validated = validateCredentialBindings(values.bindings);
    if (!validated.ok) return failure(path, validated.key, validated.message);
    bindings = validated.value;
  }
  const origins: Record<string, string> = {};
  for (const [configPath, origin] of Object.entries(parsed.facts.origins)) {
    if (origin.layer === "environment" || origin.layer === "cli") continue;
    origins[configPath] = credentialOriginLabel(
      credentialFileOrigin("host", origin.file, origin.line),
    );
  }
  return { ok: true, path, credentials, bindings, origins };
};

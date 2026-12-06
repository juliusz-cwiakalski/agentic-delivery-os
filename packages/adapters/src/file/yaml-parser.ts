import {
  CONTRACT_MAX_BYTES,
  type ConfigFailure,
  type ConfigFileLayer,
  type ConfigOrigin,
  type ConfigSourceFacts,
  type ConfigValue,
} from "@delivery-os/core/contracts";
import {
  isAlias,
  isMap,
  isNode,
  isScalar,
  isSeq,
  LineCounter,
  type Node,
  parseAllDocuments,
} from "yaml";

export type ParsedConfig =
  | { readonly ok: true; readonly facts: ConfigSourceFacts }
  | { readonly ok: false; readonly error: ConfigFailure };

const MAX_SOURCE_BYTES = 1_048_576;
const MAX_NODES = 2_048;
/**
 * The contract document's node budget (GH-435 U-1): one visit per byte of the
 * declared 256 KiB contract cap, so the cap the spec names is the binding limit
 * rather than the configuration file's 2,048-node budget. Only
 * `parseContractYaml` applies it; the configuration and every other document
 * keep MAX_NODES.
 */
const CONTRACT_NODE_BUDGET = CONTRACT_MAX_BYTES;
const MAX_DEPTH = 64;
const MAX_ALIASES = 100;
const CORE_TAG_PREFIX = "tag:yaml.org,2002:";
const ALLOWED_TAGS = new Set([
  `${CORE_TAG_PREFIX}str`,
  `${CORE_TAG_PREFIX}int`,
  `${CORE_TAG_PREFIX}float`,
  `${CORE_TAG_PREFIX}bool`,
  `${CORE_TAG_PREFIX}null`,
  `${CORE_TAG_PREFIX}seq`,
  `${CORE_TAG_PREFIX}map`,
]);

/**
 * The field name of the first duplicate key in one YAML source, or `undefined`.
 *
 * The contract port surfaces `duplicate-key` with the named field (GH-435
 * F-29): the pinned parser refuses the document, and this read names the key
 * that repeated so the refusal is not a bare "does not parse".
 */
export const duplicateKeyField = (text: string): string | undefined => {
  if (utf8ByteLength(text) > MAX_SOURCE_BYTES) return undefined;
  try {
    const lineCounter = new LineCounter();
    const documents = parseAllDocuments(text, {
      version: "1.2",
      schema: "core",
      uniqueKeys: true,
      merge: false,
      logLevel: "silent",
      lineCounter,
    });
    for (const document of documents) {
      for (const error of document.errors) {
        const code = (error as { readonly code?: unknown }).code;
        if (code !== "DUPLICATE_KEY") continue;
        const quoted = /"([^"]+)"/u.exec(error.message);
        if (quoted?.[1] !== undefined) return quoted[1];
        // The message names the position, not the key: read the key from the
        // source line the parser points at.
        const position = (error as { readonly pos?: readonly [number, number] }).pos;
        if (position === undefined) return undefined;
        const line = lineCounter.linePos(position[0]).line;
        const source = text.split("\n")[line - 1] ?? "";
        const match = /^\s*(?:-\s+)?([^\s:#][^:#]*?)\s*:/u.exec(source);
        return match?.[1]?.replace(/^["']|["']$/gu, "");
      }
    }
    return undefined;
  } catch {
    return undefined;
  }
};

/**
 * UTF-8 byte length computed from code points: a surrogate pair is one 4-byte
 * code point; a lone surrogate counts as the 3-byte replacement encoding. Kept
 * local to this neutral adapter file: no TextEncoder, no Buffer, no
 * runtime-specific imports.
 */
const utf8ByteLength = (value: string): number => {
  let bytes = 0;
  for (const character of value) {
    const point = character.codePointAt(0) ?? 0;
    if (point <= 0x7f) bytes += 1;
    else if (point <= 0x7ff) bytes += 2;
    else if (point <= 0xffff) bytes += 3;
    else bytes += 4;
  }
  return bytes;
};

const malformed = (layer: ConfigFileLayer, file: string, line?: number): ParsedConfig => ({
  ok: false,
  error: {
    kind: "config",
    code: "config.file.malformed",
    layer,
    file,
    ...(line !== undefined && line > 0 ? { line } : {}),
  },
});

/** The Node-selected yaml entry reads these switches independently of log level. */
export const parserHostSwitchBlocked = (): boolean =>
  Boolean(process.env.LOG_TOKENS || process.env.LOG_STREAM);

const isJsonScalar = (value: unknown): value is string | number | boolean | null =>
  value === null ||
  typeof value === "string" ||
  typeof value === "boolean" ||
  (typeof value === "number" && Number.isFinite(value));

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0;

/** One permissive YAML document read: a sequence root is accepted. */
export type ParsedYamlValue =
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false; readonly reason: "parse" };

/**
 * Parse one bounded YAML 1.2 document of any root shape (GH-435 F-22).
 *
 * A ticket's typed block may be a YAML list, which the strict config parser
 * refuses because a configuration file must be a mapping. This read keeps the
 * same parser, byte bound and silent failure, and accepts a sequence root. It
 * exposes no parser message, stack or snippet.
 */
export const parseYamlValue = (text: string): ParsedYamlValue => {
  if (parserHostSwitchBlocked()) return { ok: false, reason: "parse" };
  if (utf8ByteLength(text) > MAX_SOURCE_BYTES) return { ok: false, reason: "parse" };
  try {
    const documents = parseAllDocuments(text, {
      version: "1.2",
      schema: "core",
      uniqueKeys: true,
      merge: false,
      logLevel: "silent",
      prettyErrors: false,
    });
    if (documents.length !== 1) return { ok: false, reason: "parse" };
    const document = documents[0];
    if (!document || document.errors.length > 0 || document.warnings.length > 0) {
      return { ok: false, reason: "parse" };
    }
    return { ok: true, value: document.toJS({ maxAliasCount: MAX_ALIASES }) };
  } catch {
    return { ok: false, reason: "parse" };
  }
};

/**
 * Parse one YAML 1.2 document into plain facts under one node budget. Parser
 * exceptions, messages and snippets stay inside this function; callers receive
 * constructed codes only.
 */
const parseBoundedYaml = (
  text: string,
  layer: ConfigFileLayer,
  file: string,
  nodeBudget: number,
): ParsedConfig => {
  // Guard the actual host switches before constructing a parser. Never mutate
  // the host environment or intercept a global stream.
  if (parserHostSwitchBlocked()) {
    return {
      ok: false,
      error: { kind: "config", code: "config.value.invalid", layer, file },
    };
  }
  if (utf8ByteLength(text) > MAX_SOURCE_BYTES) return malformed(layer, file);

  try {
    const lines = new LineCounter();
    const documents = parseAllDocuments(text, {
      version: "1.2",
      schema: "core",
      uniqueKeys: true,
      merge: false,
      logLevel: "silent",
      prettyErrors: false,
      keepSourceTokens: true,
      lineCounter: lines,
    });
    if (documents.length !== 1) return malformed(layer, file);
    const document = documents[0];
    if (!document) return malformed(layer, file);
    const first = document.errors[0] ?? document.warnings[0];
    if (document.errors.length > 0 || document.warnings.length > 0) {
      const line = first ? lines.linePos(first.pos[0]).line : undefined;
      return malformed(layer, file, line);
    }
    const contents = document.contents;
    if (!isMap(contents)) return malformed(layer, file);

    const origins: Record<string, ConfigOrigin> = {};
    const ancestors = new Set<Node>();
    let visited = 0;
    let aliases = 0;

    const walk = (node: Node, path: string, depth: number): ConfigValue => {
      visited += 1;
      if (visited > nodeBudget || depth > MAX_DEPTH) throw new Error("node limit");
      if (ancestors.has(node)) throw new Error("cyclic node");
      if (isAlias(node)) {
        aliases += 1;
        if (aliases > MAX_ALIASES) throw new Error("alias limit");
        const target = node.resolve(document);
        if (!target) throw new Error("unresolved alias");
        return walk(target, path, depth + 1);
      }
      if (node.tag !== undefined && !ALLOWED_TAGS.has(node.tag)) {
        throw new Error("unsupported tag");
      }
      if (node.range === undefined || node.range === null) throw new Error("missing position");
      origins[path] = { layer, file, line: lines.linePos(node.range[0]).line };
      ancestors.add(node);
      try {
        if (isScalar(node)) {
          if (!isJsonScalar(node.value)) throw new Error("non-JSON scalar");
          return node.value;
        }
        if (isSeq(node)) {
          return node.items.map((item, index) => {
            if (!isNode(item)) throw new Error("invalid sequence item");
            return walk(item, `${path}[${index}]`, depth + 1);
          });
        }
        if (isMap(node)) {
          const result: Record<string, ConfigValue> = {};
          const keys = new Set<string>();
          for (const pair of node.items) {
            const keyNode = pair.key;
            const valueNode = pair.value;
            if (!isScalar(keyNode) || !isNonEmptyString(keyNode.value)) {
              throw new Error("non-string key");
            }
            if (keyNode.tag !== undefined && keyNode.tag !== `${CORE_TAG_PREFIX}str`) {
              throw new Error("non-string key tag");
            }
            const key = keyNode.value;
            if (
              keys.has(key) ||
              key === "<<" ||
              key === "__proto__" ||
              key === "prototype" ||
              key === "constructor" ||
              !isNode(valueNode)
            ) {
              throw new Error("invalid mapping key");
            }
            keys.add(key);
            result[key] = walk(valueNode, path ? `${path}.${key}` : key, depth + 1);
          }
          return result;
        }
        throw new Error("unsupported node");
      } finally {
        ancestors.delete(node);
      }
    };

    const root = walk(contents, "", 0);
    if (!root || Array.isArray(root) || typeof root !== "object") {
      return malformed(layer, file);
    }
    delete origins[""];
    return { ok: true, facts: { layer, values: root, origins, loadedFile: { layer, file } } };
  } catch {
    // Never forward an upstream exception message, stack, document or snippet.
    return malformed(layer, file);
  }
};

/**
 * Parse one configuration document: always the 2,048-node configuration budget.
 *
 * The document kind selects the budget, never a label or a file name. A caller
 * that reads a contract calls `parseContractYaml`.
 */
export const parseConfigYaml = (text: string, layer: ConfigFileLayer, file: string): ParsedConfig =>
  parseBoundedYaml(text, layer, file, MAX_NODES);

/**
 * Parse one contract document under the contract node budget (GH-464, DEC-02).
 *
 * Same parser walk, same facts shape and same refusals as `parseConfigYaml`; the
 * 256 KiB-derived budget lets a contract carry the identifiers its cap allows.
 */
export const parseContractYaml = (
  text: string,
  layer: ConfigFileLayer,
  file: string,
): ParsedConfig => parseBoundedYaml(text, layer, file, CONTRACT_NODE_BUDGET);

/**
 * The `message.templates` configuration reader (GH-521 PH-03; AC-17).
 *
 * One override document per configuration layer. The reader maps the resolved
 * layer values into the typed layer sources the pure resolver consumes; an
 * absent branch declares no override and the shipped defaults win. The product
 * layer is supplied only when the repository belongs to a product registry;
 * without one the layer is skipped silently.
 */
import type {
  ConfigValue,
  MessageLayerSource,
  MessageTemplateDocument,
  MessageTemplateLayer,
  MessageTemplateOverride,
} from "#contracts";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const asOverride = (value: unknown): MessageTemplateOverride | undefined => {
  if (!isRecord(value)) return undefined;
  return value as MessageTemplateOverride;
};

/** Parse one `message.templates` value into a typed override document. */
export const parseMessageTemplateDocument = (
  value: ConfigValue | undefined,
): MessageTemplateDocument | undefined => {
  if (!isRecord(value)) return undefined;
  const version = typeof value["version"] === "number" ? value["version"] : 1;
  const templates = value["templates"];
  if (!isRecord(templates)) return { version, templates: {} };
  const parsed: Record<string, MessageTemplateOverride> = {};
  for (const [id, override] of Object.entries(templates)) {
    const entry = asOverride(override);
    if (entry !== undefined) parsed[id] = entry;
  }
  return { version, templates: parsed };
};

/** The layer names the resolver understands, in precedence order. */
const MESSAGE_LAYER_ORDER: readonly MessageTemplateLayer[] = [
  "user-global",
  "product",
  "repository-committed",
  "repository-local",
];

/** Map acquired configuration layer values into message layer sources. */
export const messageLayerSources = (
  sources: readonly {
    readonly layer: string;
    readonly values: Readonly<Record<string, ConfigValue>>;
  }[],
  product?: MessageTemplateDocument,
): readonly MessageLayerSource[] => {
  const found: MessageLayerSource[] = [];
  for (const source of sources) {
    if (!(MESSAGE_LAYER_ORDER as readonly string[]).includes(source.layer)) continue;
    const message = source.values["message"];
    const templates = isRecord(message) ? message["templates"] : undefined;
    const parsed = parseMessageTemplateDocument(templates as ConfigValue | undefined);
    if (parsed === undefined) continue;
    found.push({ layer: source.layer as MessageTemplateLayer, document: parsed });
  }
  if (product !== undefined) found.push({ layer: "product", document: product });
  return found;
};

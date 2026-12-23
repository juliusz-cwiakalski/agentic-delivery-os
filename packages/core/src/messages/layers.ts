/**
 * The layered template resolver (GH-521 PH-03; AC-17).
 *
 * Precedence, lowest to highest: shipped defaults, user-global, product,
 * repository-committed, repository-local. A product layer is absent when the
 * repository composes no product registry: the resolver simply receives no such
 * source and reports no warning.
 *
 * Per template: `subject` and `limits` deep-merge, `body` and `trailers`
 * replace. The merge is per template and per channel.
 */
import {
  MESSAGE_GLOBAL_LIMITS,
  type MessageChannel,
  type MessageTemplate,
  type MessageTemplateDocument,
  type MessageTemplateLayer,
  type MessageTemplateOverride,
  MESSAGE_TEMPLATE_LAYERS,
} from "#contracts";

/** The global subject and line caps for one template channel (GH-546). */
export const messageChannelLimitCaps = (
  channel: MessageChannel,
): { readonly subjectMax: number; readonly lineMax: number } =>
  channel === "tag"
    ? {
        subjectMax: MESSAGE_GLOBAL_LIMITS.tagSubjectMax,
        lineMax: MESSAGE_GLOBAL_LIMITS.tagLineMax,
      }
    : {
        subjectMax: MESSAGE_GLOBAL_LIMITS.subjectMax,
        lineMax: MESSAGE_GLOBAL_LIMITS.lineMax,
      };

/** One effective template plus every declaring layer. */
export type ResolvedMessageTemplate = {
  readonly template: MessageTemplate;
  readonly layer: MessageTemplateLayer;
  readonly declaringLayers: readonly MessageTemplateLayer[];
};

/** A resolution outcome: the effective templates and any layer failures. */
export type MessageResolution = {
  readonly templates: readonly ResolvedMessageTemplate[];
  readonly failures: readonly { readonly layer: MessageTemplateLayer; readonly detail: string }[];
};

const layerRank = (layer: MessageTemplateLayer): number => MESSAGE_TEMPLATE_LAYERS.indexOf(layer);

const mergeTemplate = (
  base: MessageTemplate,
  override: MessageTemplateOverride,
  id: string,
): MessageTemplate => ({
  id,
  operation: override.operation ?? base.operation,
  channel: override.channel ?? base.channel,
  subject: {
    type: override.subject?.type ?? base.subject.type,
    area: override.subject?.area ?? base.subject.area,
    summary: override.subject?.summary ?? base.subject.summary,
  },
  body: override.body ?? base.body,
  trailers: override.trailers ?? base.trailers,
  limits: { ...base.limits, ...(override.limits ?? {}) },
});

/** Resolve the effective templates from shipped defaults plus layer sources. */
export const resolveMessageTemplates = (
  defaults: readonly MessageTemplate[],
  layers: readonly {
    readonly layer: MessageTemplateLayer;
    readonly document: MessageTemplateDocument;
  }[],
): MessageResolution => {
  const byId = new Map<string, MessageTemplate>();
  const declaring = new Map<string, MessageTemplateLayer[]>();
  const winners = new Map<string, MessageTemplateLayer>();
  const failures: { layer: MessageTemplateLayer; detail: string }[] = [];
  for (const template of defaults) {
    byId.set(template.id, template);
    declaring.set(template.id, ["shipped"]);
    winners.set(template.id, "shipped");
  }
  const ordered = [...layers].sort((left, right) => layerRank(left.layer) - layerRank(right.layer));
  for (const source of ordered) {
    for (const [id, override] of Object.entries(source.document.templates)) {
      const base = byId.get(id);
      if (base === undefined) {
        failures.push({
          layer: source.layer,
          detail: `the override ${id} names no shipped template`,
        });
        continue;
      }
      byId.set(id, mergeTemplate(base, override, id));
      declaring.set(id, [...(declaring.get(id) ?? []), source.layer]);
      winners.set(id, source.layer);
    }
  }
  return {
    templates: [...byId.values()].map((template) => ({
      template,
      layer: winners.get(template.id) ?? "shipped",
      declaringLayers: declaring.get(template.id) ?? ["shipped"],
    })),
    failures,
  };
};

/** The layers a template declares, lowest first. */
export const declaringLayersOf = (
  resolution: MessageResolution,
  templateId: string,
): readonly MessageTemplateLayer[] =>
  resolution.templates.find((entry) => entry.template.id === templateId)?.declaringLayers ?? [];

/** The effective template for one operation and channel, if any. */
export const effectiveTemplate = (
  resolution: MessageResolution,
  operation: string,
  channel: string,
): ResolvedMessageTemplate | undefined =>
  resolution.templates.find(
    (entry) => entry.template.operation === operation && entry.template.channel === channel,
  );

/** The layer contribution, for `message show --layers`: the ids and each one's override diff. */
export const layerContribution = (
  layer: MessageTemplateLayer,
  document: MessageTemplateDocument | undefined,
  templateIds?: readonly string[],
): {
  readonly layer: MessageTemplateLayer;
  readonly templates: readonly string[];
  readonly diff: Readonly<Record<string, MessageTemplateOverride>>;
} => {
  if (document === undefined) return { layer, templates: [], diff: {} };
  const entries = Object.entries(document.templates)
    .filter(([id]) => templateIds === undefined || templateIds.includes(id))
    .sort(([left], [right]) => left.localeCompare(right));
  return {
    layer,
    templates: entries.map(([id]) => id),
    diff: Object.fromEntries(entries),
  };
};

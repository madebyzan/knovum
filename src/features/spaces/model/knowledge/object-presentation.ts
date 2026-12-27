import type { SpaceKnowledgeObjectPayload, SpaceKnowledgeObjectPropertyValue } from "../nodes/node-payload";
import {
  SYSTEM_OBJECT_TYPES,
  systemKnowledgeObjectKind,
  type SpaceKnowledgeObjectStatus,
  type SpaceObjectFieldDefinition,
  type SystemKnowledgeObjectKind,
} from "./object-types";

export interface KnowledgeObjectAccent {
  readonly iconClass: string;
  readonly borderAccentClass: string;
}

const ACCENT_BY_SYSTEM_KIND: Readonly<Record<SystemKnowledgeObjectKind, KnowledgeObjectAccent>> = {
  claim: {
    iconClass: "text-content-blue",
    borderAccentClass: "border-l-content-blue",
  },
  evidence: {
    iconClass: "text-content-green",
    borderAccentClass: "border-l-content-green",
  },
  question: {
    iconClass: "text-content-amber",
    borderAccentClass: "border-l-content-amber",
  },
  decision: {
    iconClass: "text-content-purple",
    borderAccentClass: "border-l-content-purple",
  },
  concept: {
    iconClass: "text-content-teal",
    borderAccentClass: "border-l-content-teal",
  },
  experiment: {
    iconClass: "text-content-cyan",
    borderAccentClass: "border-l-content-cyan",
  },
};

const CUSTOM_OBJECT_ACCENT: KnowledgeObjectAccent = {
  iconClass: "text-fg-secondary",
  borderAccentClass: "border-l-stroke-strong",
};

const SYSTEM_FIELD_LABEL_KEYS: Readonly<Record<string, string>> = {
  statement: "spaces.knowledge.fields.systemLabels.statement",
  definition: "spaces.knowledge.fields.systemLabels.definition",
  decision: "spaces.knowledge.fields.systemLabels.decision",
  owner: "spaces.knowledge.fields.systemLabels.owner",
  observation: "spaces.knowledge.fields.systemLabels.observation",
  hypothesis: "spaces.knowledge.fields.systemLabels.hypothesis",
  result: "spaces.knowledge.fields.systemLabels.result",
  question: "spaces.knowledge.fields.systemLabels.question",
};

export function knowledgeObjectAccent(objectTypeId: string): KnowledgeObjectAccent {
  const kind = systemKnowledgeObjectKind(objectTypeId);
  return kind ? ACCENT_BY_SYSTEM_KIND[kind] : CUSTOM_OBJECT_ACCENT;
}

export function knowledgeObjectStatusDotClass(status: SpaceKnowledgeObjectStatus): string {
  switch (status) {
    case "accepted":
    case "resolved":
      return "bg-fg-success";
    case "open":
    case "contested":
      return "bg-fg-warning";
    case "invalidated":
      return "bg-fg-danger";
    case "draft":
    case "superseded":
      return "bg-fg-tertiary";
  }
}

export function knowledgeObjectTypeLabel(
  objectTypeId: string,
  t: (key: string) => string,
  customTypeName?: string,
): string {
  const kind = systemKnowledgeObjectKind(objectTypeId);
  if (kind) return t(`spaces.knowledgeObjectTypes.${kind}`);
  return customTypeName?.trim() || t("spaces.knowledge.objects.custom");
}

export function localizedKnowledgeFieldLabel(
  field: Pick<SpaceObjectFieldDefinition, "key" | "label">,
  objectTypeId: string,
  t: (key: string) => string,
): string {
  const key = systemKnowledgeObjectKind(objectTypeId) ? SYSTEM_FIELD_LABEL_KEYS[field.key] : undefined;
  return key ? t(key) : field.label;
}

function normalizeForCompare(text: string): string {
  return text.replace(/\s+/gu, " ").trim().toLowerCase();
}

function formatScalarProperty(value: SpaceKnowledgeObjectPropertyValue | undefined): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
}

function selectPrimaryContent(data: SpaceKnowledgeObjectPayload): {
  primaryFieldKey?: string;
  primaryText: string;
} {
  const kind = systemKnowledgeObjectKind(data.objectTypeId);
  const schemaPrimaryKey = kind ? SYSTEM_OBJECT_TYPES[kind].primaryField : undefined;
  const schemaPrimaryText = schemaPrimaryKey ? formatScalarProperty(data.properties[schemaPrimaryKey]) : "";
  if (schemaPrimaryText && schemaPrimaryKey) {
    return { primaryFieldKey: schemaPrimaryKey, primaryText: schemaPrimaryText };
  }
  const summaryText = data.summary?.trim() ?? "";
  if (summaryText) return { primaryText: summaryText };
  for (const [key, raw] of Object.entries(data.properties)) {
    const formatted = formatScalarProperty(raw);
    if (formatted) return { primaryFieldKey: key, primaryText: formatted };
  }
  return { primaryText: "" };
}

export interface KnowledgeObjectPrimaryContent {
  /** Key of the featured primary field when `primaryText` came from a schema property. */
  readonly primaryFieldKey?: string;
  /** The canonical proposition / observation / decision / question displayed across all surfaces. */
  readonly primaryText: string;
  /** Secondary summary shown only when genuinely distinct from `primaryText`. */
  readonly secondarySummary?: string;
  /** Concise non-primary scalar attributes (e.g. `owner`, `result`) for compact metadata displays. */
  readonly extraProperties: readonly { readonly key: string; readonly value: string }[];
}

/**
 * Single canonical content projection for Knowledge Objects shared by the Canvas Card,
 * WikiLink hover popover, AI reference excerpts, and the Opened Inspection Overview.
 */
export function extractKnowledgeObjectContent(
  data: SpaceKnowledgeObjectPayload,
): KnowledgeObjectPrimaryContent {
  const { primaryFieldKey, primaryText } = selectPrimaryContent(data);
  const summaryText = data.summary?.trim() ?? "";
  const normalizedPrimary = normalizeForCompare(primaryText);
  const normalizedSummary = normalizeForCompare(summaryText);
  const hasDistinctSummary =
    Boolean(primaryFieldKey) &&
    Boolean(summaryText) &&
    normalizedSummary !== normalizedPrimary &&
    !normalizedPrimary.includes(normalizedSummary);
  const secondarySummary = hasDistinctSummary ? summaryText : undefined;

  const extraProperties = Object.entries(data.properties).flatMap(([key, raw]) => {
    if (key === primaryFieldKey) return [];
    const value = formatScalarProperty(raw);
    if (!value) return [];
    const normalized = normalizeForCompare(value);
    if (normalized === normalizedPrimary || (secondarySummary && normalized === normalizedSummary)) {
      return [];
    }
    return [{ key, value }];
  });

  return {
    ...(primaryFieldKey ? { primaryFieldKey } : {}),
    primaryText,
    ...(secondarySummary ? { secondarySummary } : {}),
    extraProperties,
  };
}

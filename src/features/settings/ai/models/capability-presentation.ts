import { Image, PenLine, ScanSearch, Video, Wrench } from "@lucide/vue";
import type { Component } from "vue";

import type { AiModelDefinition } from "../../../../shared/contracts/generated/ai/AiModelDefinition";
import type { ExecutionCapability } from "../../../../shared/contracts/generated/ai/ExecutionCapability";
import type { ModelSpec } from "../../../../shared/contracts/generated/ai/ModelSpec";

/** Label key for every capability (embedding remains local-only and is never offered in cloud model editors). */
export const CAPABILITY_LABEL_KEYS: Record<ExecutionCapability, string> = {
  "text-generation": "settings.ai.models.capabilities.text",
  "tool-calling": "settings.ai.models.capabilities.toolCalling",
  "vision-understanding": "settings.ai.models.capabilities.vision",
  "image-generation": "settings.ai.models.capabilities.image",
  "video-generation": "settings.ai.models.capabilities.video",
  embedding: "settings.ai.models.capabilities.embedding",
};

/** Selectable model capabilities in editor display order (never includes local-only embedding). */
export const SELECTABLE_CAPABILITIES: readonly {
  value: ExecutionCapability;
  labelKey: string;
  icon: Component;
}[] = [
  {
    value: "text-generation",
    labelKey: CAPABILITY_LABEL_KEYS["text-generation"],
    icon: PenLine,
  },
  {
    value: "tool-calling",
    labelKey: CAPABILITY_LABEL_KEYS["tool-calling"],
    icon: Wrench,
  },
  {
    value: "vision-understanding",
    labelKey: CAPABILITY_LABEL_KEYS["vision-understanding"],
    icon: ScanSearch,
  },
  {
    value: "image-generation",
    labelKey: CAPABILITY_LABEL_KEYS["image-generation"],
    icon: Image,
  },
  {
    value: "video-generation",
    labelKey: CAPABILITY_LABEL_KEYS["video-generation"],
    icon: Video,
  },
];

const SELECTABLE_VALUES = SELECTABLE_CAPABILITIES.map(({ value }) => value);

const BADGE_PRIORITY: readonly ExecutionCapability[] = [
  "tool-calling",
  "vision-understanding",
  "image-generation",
  "video-generation",
  "text-generation",
];

/** Derives at most 3 high-signal capability badges for a single-row model card. */
export function deriveModelBadges(model: Pick<AiModelDefinition, "capabilities">): ExecutionCapability[] {
  const ordered = BADGE_PRIORITY.filter((cap) => model.capabilities.includes(cap));
  // Omit redundant "text-generation" pill when "tool-calling" is already shown as the stronger badge.
  const compact = ordered.includes("tool-calling")
    ? ordered.filter((cap) => cap !== "text-generation")
    : ordered;
  return compact.slice(0, 3);
}

/**
 * Capabilities published by the catalog, narrowed to what the provider supports.
 * Undefined for provider-protocol fallback specs so we never overwrite explicit overrides.
 */
export function catalogCapabilities(
  spec: ModelSpec | undefined,
  allowed: readonly ExecutionCapability[],
): ExecutionCapability[] | undefined {
  if (spec?.provenance !== "catalog") return undefined;
  return SELECTABLE_VALUES.filter(
    (capability) => spec.capabilities.includes(capability) && allowed.includes(capability),
  );
}

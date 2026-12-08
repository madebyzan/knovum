import { Image, PenLine, ScanSearch, Video } from "@lucide/vue";
import type { Component } from "vue";

import type { ExecutionCapability } from "../../../../shared/contracts/generated/ai/ExecutionCapability";
import type { ModelSpec } from "../../../../shared/contracts/generated/ai/ModelSpec";

/** The label every capability carries, including the embedding capability this editor does not offer. */
export const CAPABILITY_LABEL_KEYS: Record<ExecutionCapability, string> = {
  "text-generation": "settings.ai.models.capabilities.text",
  "vision-understanding": "settings.ai.models.capabilities.vision",
  "image-generation": "settings.ai.models.capabilities.image",
  "video-generation": "settings.ai.models.capabilities.video",
  embedding: "settings.ai.models.capabilities.embedding",
};

/** The capabilities a model definition can be given here, in the order the editor shows them. */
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

/**
 * The capabilities the catalog publishes that this editor manages, narrowed to what the connection
 * offers. Undefined for a provider-protocol spec, which is a weaker claim than a catalogued model's.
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

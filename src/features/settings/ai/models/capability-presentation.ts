import { Image, MessageSquareText, ScanSearch, Video, Wrench } from "@lucide/vue";
import type { Component } from "vue";

import type { AiModelDefinition } from "../../../../shared/contracts/generated/ai/AiModelDefinition";
import type { ChatModelTrait } from "../../../../shared/contracts/generated/ai/ChatModelTrait";
import type { ModelKind } from "../../../../shared/contracts/generated/ai/ModelKind";
import type { ModelSpec } from "../../../../shared/contracts/generated/ai/ModelSpec";
import ReasoningTraceIcon from "../../../../shared/ui/icons/ReasoningTraceIcon.vue";

const MODEL_KIND_LABEL_KEYS: Record<ModelKind, string> = {
  chat: "settings.ai.models.kinds.chat",
  image: "settings.ai.models.kinds.image",
  video: "settings.ai.models.kinds.video",
};

const CHAT_TRAIT_LABEL_KEYS: Record<ChatModelTrait, string> = {
  tools: "settings.ai.models.traits.tools",
  vision: "settings.ai.models.traits.vision",
  reasoning: "settings.ai.models.traits.reasoning",
};

export const SELECTABLE_MODEL_KINDS: readonly {
  value: ModelKind;
  labelKey: string;
  icon: Component;
}[] = [
  { value: "chat", labelKey: MODEL_KIND_LABEL_KEYS.chat, icon: MessageSquareText },
  { value: "image", labelKey: MODEL_KIND_LABEL_KEYS.image, icon: Image },
  { value: "video", labelKey: MODEL_KIND_LABEL_KEYS.video, icon: Video },
];

export const SELECTABLE_CHAT_TRAITS: readonly {
  value: ChatModelTrait;
  labelKey: string;
  icon: Component;
}[] = [
  { value: "tools", labelKey: CHAT_TRAIT_LABEL_KEYS.tools, icon: Wrench },
  { value: "vision", labelKey: CHAT_TRAIT_LABEL_KEYS.vision, icon: ScanSearch },
  { value: "reasoning", labelKey: CHAT_TRAIT_LABEL_KEYS.reasoning, icon: ReasoningTraceIcon },
];

export interface ModelBadgeDescriptor {
  readonly key: string;
  readonly labelKey: string;
  readonly accent: boolean;
}

/** Derives concise badges: species pill + up to 2 chat traits (3 pills max). */
export function deriveModelBadges(model: Pick<AiModelDefinition, "kind" | "traits">): ModelBadgeDescriptor[] {
  const badges: ModelBadgeDescriptor[] = [
    {
      key: `kind:${model.kind}`,
      labelKey: MODEL_KIND_LABEL_KEYS[model.kind],
      accent: model.kind !== "chat",
    },
  ];
  if (model.kind === "chat") {
    for (const trait of ["tools", "vision", "reasoning"] as const) {
      if (model.traits.includes(trait) && badges.length < 3) {
        badges.push({
          key: `trait:${trait}`,
          labelKey: CHAT_TRAIT_LABEL_KEYS[trait],
          accent: trait === "tools",
        });
      }
    }
  }
  return badges;
}

/**
 * Authoritative model species and traits published by the catalog, narrowed to what the provider
 * supports. Undefined for provider-protocol fallbacks so explicit user choices are preserved.
 */
export function catalogModelShape(
  spec: ModelSpec | undefined,
  allowedKinds: readonly ModelKind[],
): { kind: ModelKind; traits: ChatModelTrait[] } | undefined {
  if (spec?.provenance !== "catalog") return undefined;
  if (!allowedKinds.includes(spec.kind)) return undefined;
  return {
    kind: spec.kind,
    traits: spec.kind === "chat" ? [...spec.traits] : [],
  };
}

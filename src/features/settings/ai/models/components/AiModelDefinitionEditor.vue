<script setup lang="ts">
import { Check, Image, PenLine, ScanSearch, Video } from "@lucide/vue";
import { computed, shallowRef, type Component } from "vue";
import { useI18n } from "vue-i18n";

import type { AiModelDefinition } from "../../../../../shared/contracts/generated/AiModelDefinition";
import type { ExecutionCapability } from "../../../../../shared/contracts/generated/ExecutionCapability";
import type { ModelSpec } from "../../../../../shared/contracts/generated/ModelSpec";
import type { ProviderDescriptor } from "../../../../../shared/contracts/generated/ProviderDescriptor";
import type { ProviderModelOption } from "../../../../../shared/contracts/generated/ProviderModelOption";
import UiInput from "../../../../../shared/ui/UiInput.vue";
import AiModelIdentifierField from "./AiModelIdentifierField.vue";

const model = defineModel<AiModelDefinition>({ required: true });
const props = defineProps<{
  connectionId?: string | undefined;
  connectionBaseUrl?: string | undefined;
  supportsModelListing?: boolean | undefined;
  provider: ProviderDescriptor["id"];
  modelSpec: ModelSpec | null;
  modelSpecLoading: boolean;
  modelSpecFailed: boolean;
  protected: boolean;
  allowedCapabilities: readonly ExecutionCapability[];
  showErrors?: boolean;
}>();
const { t } = useI18n();
const capabilityTouched = shallowRef(false);
const autoFilledName = shallowRef<string>();

function applySelectedModel(option: ProviderModelOption) {
  const current = model.value.name.trim();
  if (!current || current === autoFilledName.value) {
    const label = option.displayName ?? option.id;
    model.value.name = label;
    autoFilledName.value = label;
  }
}

const CAPABILITY_DEFINITIONS: readonly {
  value: ExecutionCapability;
  labelKey: string;
  icon: Component;
}[] = [
  { value: "text-generation", labelKey: "settings.ai.models.capabilities.text", icon: PenLine },
  { value: "vision-understanding", labelKey: "settings.ai.models.capabilities.vision", icon: ScanSearch },
  { value: "image-generation", labelKey: "settings.ai.models.capabilities.image", icon: Image },
  { value: "video-generation", labelKey: "settings.ai.models.capabilities.video", icon: Video },
];

function mediaCapabilityAvailable(capability: ExecutionCapability): boolean {
  if (capability === "image-generation") {
    return props.modelSpec?.image?.inputModes.includes("text-to-image") === true;
  }
  if (capability === "video-generation") {
    return (props.modelSpec?.video?.inputModes.length ?? 0) > 0;
  }
  return true;
}

const capabilities = computed(() =>
  CAPABILITY_DEFINITIONS.filter(({ value }) => props.allowedCapabilities.includes(value)).map((item) => ({
    value: item.value,
    label: t(item.labelKey),
    icon: item.icon,
    available: mediaCapabilityAvailable(item.value),
  })),
);

const gridColsClass = computed(() => {
  if (capabilities.value.length === 1) return "grid-cols-1 sm:grid-cols-2";
  if (capabilities.value.length === 2) return "grid-cols-2";
  if (capabilities.value.length === 4) return "grid-cols-2 sm:grid-cols-4";
  return "grid-cols-3";
});

function toggleCapability(capability: ExecutionCapability) {
  const selected = model.value.capabilities.includes(capability);
  if (selected && props.protected) return;
  if (!selected && (
    (capability === "image-generation" || capability === "video-generation") &&
    !mediaCapabilityAvailable(capability)
  )) return;
  capabilityTouched.value = true;
  if (selected && capability === "text-generation") model.value.builtinAgent = false;
  model.value.capabilities = selected
    ? model.value.capabilities.filter((value) => value !== capability)
    : [...model.value.capabilities, capability];
}
</script>

<template>
  <div class="pt-2 pb-4">
    <div class="grid gap-4">
      <label class="grid min-w-0 gap-1 text-caption text-fg-secondary">
        {{ t("settings.ai.models.displayName") }}
        <UiInput v-model="model.name" />
        <span v-if="showErrors && !model.name.trim()" class="text-fg-danger">{{ t("common.required") }}</span>
      </label>
      <AiModelIdentifierField
        v-model="model.model"
        :connection-id="connectionId"
        :connection-base-url="connectionBaseUrl"
        :supports-model-listing="supportsModelListing"
        :show-error="showErrors"
        @select="applySelectedModel"
      />
    </div>
    <p class="mt-5 text-caption font-medium text-fg-secondary">
      {{ t("settings.ai.models.capabilities.label") }}
    </p>
    <div
      class="mt-2 grid gap-2.5"
      :class="gridColsClass"
      role="group"
      :aria-label="t('settings.ai.models.capabilities.label')"
    >
      <button
        v-for="capability in capabilities"
        :key="capability.value"
        type="button"
        :aria-pressed="model.capabilities.includes(capability.value)"
        :disabled="
          (protected && model.capabilities.includes(capability.value)) ||
          (!model.capabilities.includes(capability.value) &&
            (capability.value === 'image-generation' || capability.value === 'video-generation') &&
            (modelSpecLoading || modelSpecFailed || !capability.available))
        "
        class="group relative flex flex-col items-center justify-center gap-2 rounded-lg border px-2 py-3 text-center transition-all duration-150 select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stroke-focus disabled:cursor-not-allowed disabled:opacity-60"
        :class="
          model.capabilities.includes(capability.value)
            ? 'border-stroke-accent bg-surface-accent-subtle text-fg-accent shadow-xs'
            : 'border-stroke-default bg-surface-raised text-fg-secondary hover:border-stroke-default-hover hover:bg-surface-control-hover hover:text-fg-primary'
        "
        @click="toggleCapability(capability.value)"
      >
        <div
          class="flex size-8 items-center justify-center rounded-md transition-colors"
          :class="
            model.capabilities.includes(capability.value)
              ? 'bg-surface-accent/15 text-fg-accent'
              : 'bg-surface-control text-fg-tertiary group-hover:text-fg-secondary'
          "
        >
          <component :is="capability.icon" class="size-4 shrink-0" />
        </div>
        <span class="text-caption leading-snug font-medium">{{ capability.label }}</span>
        <span
          v-if="model.capabilities.includes(capability.value)"
          class="absolute top-1.5 right-1.5 flex size-4 items-center justify-center rounded-full bg-surface-accent text-fg-on-accent"
        >
          <Check class="size-2.5 stroke-[3]" />
        </span>
      </button>
    </div>
    <p class="mt-3 text-caption text-fg-secondary">{{ t("settings.ai.models.modelSpec.description") }}</p>
    <p v-if="modelSpecLoading" class="mt-1 text-caption text-fg-secondary" aria-live="polite">
      {{ t("settings.ai.models.modelSpec.checking") }}
    </p>
    <div v-else-if="!modelSpecFailed" class="mt-1 grid gap-1">
      <p
        v-if="modelSpec?.image?.inputModes.includes('text-to-image')"
        class="text-caption text-fg-secondary"
      >{{ t("settings.ai.models.modelSpec.imageSupported") }}</p>
      <p
        v-else-if="model.capabilities.includes('image-generation')"
        class="text-caption text-fg-danger"
        role="alert"
      >{{ t("settings.ai.models.modelSpec.imageUnavailable") }}</p>
      <p
        v-if="(modelSpec?.video?.inputModes.length ?? 0) > 0"
        class="text-caption text-fg-secondary"
      >{{ t("settings.ai.models.modelSpec.videoSupported") }}</p>
      <p
        v-else-if="model.capabilities.includes('video-generation')"
        class="text-caption text-fg-danger"
        role="alert"
      >{{ t("settings.ai.models.modelSpec.videoUnavailable") }}</p>
    </div>
    <p v-else class="mt-1 text-caption text-fg-danger" role="alert">
      {{ t("settings.ai.models.modelSpec.lookupFailed") }}
    </p>
    <p v-if="protected" class="mt-2 text-caption text-fg-secondary">{{ t("settings.ai.models.inUse") }}</p>
    <p
      v-if="(showErrors || capabilityTouched) && !model.capabilities.length"
      class="mt-2 text-caption text-fg-danger"
      role="alert"
    >
      {{ t("settings.ai.models.capabilities.required") }}
    </p>
  </div>
</template>

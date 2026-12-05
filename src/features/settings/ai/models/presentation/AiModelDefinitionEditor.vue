<script setup lang="ts">
import { useQuery } from "@tanstack/vue-query";
import { computed, shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { modelSpecQueryOptions } from "../../../../../foundation/ai/model-spec";
import type { AiModelDefinition } from "../../../../../shared/contracts/generated/ai/AiModelDefinition";
import type { ExecutionCapability } from "../../../../../shared/contracts/generated/ai/ExecutionCapability";
import type { ProviderKind } from "../../../../../shared/contracts/generated/ai/ProviderKind";
import type { ProviderModelOption } from "../../../../../shared/contracts/generated/ai/ProviderModelOption";
import type { RoutingPurpose } from "../../../../../shared/contracts/generated/ai/RoutingPurpose";
import UiInput from "../../../../../shared/ui/UiInput.vue";
import { catalogCapabilities } from "../capability-presentation";
import AiModelCapabilities from "./AiModelCapabilities.vue";
import AiModelIdentifierField from "./AiModelIdentifierField.vue";
import AiModelSpecInspection from "./AiModelSpecInspection.vue";

const model = defineModel<AiModelDefinition>({ required: true });
const props = defineProps<{
  provider: ProviderKind;
  connectionId?: string | undefined;
  connectionBaseUrl?: string | undefined;
  supportsModelListing?: boolean | undefined;
  allowedCapabilities: readonly ExecutionCapability[];
  defaultPurposes?: readonly RoutingPurpose[] | undefined;
  showErrors?: boolean | undefined;
}>();
const { t } = useI18n();
/** Capabilities a saved definition already carries are the person's own choice. */
const capabilitiesChosen = shallowRef(model.value.capabilities.length > 0);
const autoFilledName = shallowRef<string>();

const specIdentifier = computed(() => model.value.model.trim() || undefined);
const modelSpecQuery = useQuery(modelSpecQueryOptions(() => props.provider, specIdentifier));
const modelSpec = computed(() => modelSpecQuery.data.value);
const modelSpecFailure = computed(() => modelSpecQuery.error.value ?? undefined);
const modelSpecLoading = computed(
  () => modelSpecQuery.isPending.value && modelSpecQuery.fetchStatus.value === "fetching",
);

function applySelectedModel(option: ProviderModelOption) {
  const current = model.value.name.trim();
  if (!current || current === autoFilledName.value) {
    const label = option.displayName ?? option.id;
    model.value.name = label;
    autoFilledName.value = label;
  }
}

/**
 * A catalogued model publishes what it does, so a definition nobody has chosen
 * for yet starts from that instead of from nothing. One toggle by hand ends it:
 * the chips then hold the person's own choice and are never written over.
 */
watch(
  modelSpec,
  (spec) => {
    if (capabilitiesChosen.value) return;
    const supported = catalogCapabilities(spec, props.allowedCapabilities);
    if (!supported?.length) return;
    model.value.capabilities = supported;
  },
  { immediate: true },
);

/** A model that no longer generates text cannot stay the built-in Agent's model. */
watch(
  () => model.value.capabilities,
  (selected) => {
    if (!selected.includes("text-generation")) model.value.builtinAgent = false;
  },
);

function chooseCapability(value: ExecutionCapability[]) {
  capabilitiesChosen.value = true;
  model.value.capabilities = value;
}

function reloadModelSpec() {
  void modelSpecQuery.refetch();
}
</script>

<template>
  <div class="grid gap-5 pb-1">
    <div class="grid gap-3">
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
      <AiModelSpecInspection
        :capabilities="model.capabilities"
        :spec="modelSpec"
        :pending="modelSpecLoading"
        :failure="modelSpecFailure"
        @retry="reloadModelSpec"
      />
    </div>
    <AiModelCapabilities
      :model-value="model.capabilities"
      :allowed-capabilities="allowedCapabilities"
      :spec="modelSpec"
      :default-purposes="defaultPurposes"
      :show-errors="showErrors"
      @update:model-value="chooseCapability"
    />
  </div>
</template>

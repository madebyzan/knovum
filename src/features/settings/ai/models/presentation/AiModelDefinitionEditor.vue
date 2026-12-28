<script setup lang="ts">
import { useQuery } from "@tanstack/vue-query";
import { computed, shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { modelSpecQueryOptions } from "../../../../../foundation/ai/model-spec";
import type { AiModelDefinition } from "../../../../../shared/contracts/generated/ai/AiModelDefinition";
import type { ChatModelTrait } from "../../../../../shared/contracts/generated/ai/ChatModelTrait";
import type { ModelKind } from "../../../../../shared/contracts/generated/ai/ModelKind";
import type { ProviderId } from "../../../../../shared/contracts/generated/ai/ProviderId";
import type { ProviderModelOption } from "../../../../../shared/contracts/generated/ai/ProviderModelOption";
import type { RoutingPurpose } from "../../../../../shared/contracts/generated/ai/RoutingPurpose";
import UiInput from "../../../../../shared/ui/UiInput.vue";
import { catalogModelShape } from "../capability-presentation";
import AiModelCapabilities from "./AiModelCapabilities.vue";
import AiModelIdentifierField from "./AiModelIdentifierField.vue";
import AiModelSpecInspection from "./AiModelSpecInspection.vue";

const model = defineModel<AiModelDefinition>({ required: true });
const props = defineProps<{
  provider: ProviderId;
  connectionId?: string | undefined;
  connectionBaseUrl?: string | undefined;
  supportsModelListing?: boolean | undefined;
  allowedKinds: readonly ModelKind[];
  defaultPurposes?: readonly RoutingPurpose[] | undefined;
  showErrors?: boolean | undefined;
}>();
const { t } = useI18n();
const shapeChosen = shallowRef(Boolean(model.value.model.trim()));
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
  if (!shapeChosen.value && option.kind && props.allowedKinds.includes(option.kind)) {
    model.value.kind = option.kind;
    model.value.traits = option.kind === "chat" ? [...(option.traits ?? [])] : [];
  }
}

watch(
  modelSpec,
  (spec) => {
    if (shapeChosen.value) return;
    const shape = catalogModelShape(spec, props.allowedKinds);
    if (!shape) return;
    model.value.kind = shape.kind;
    model.value.traits = shape.traits;
  },
  { immediate: true },
);

function chooseKind(value: ModelKind) {
  shapeChosen.value = true;
  model.value.kind = value;
  if (value !== "chat") model.value.traits = [];
}

function chooseTraits(value: ChatModelTrait[]) {
  shapeChosen.value = true;
  model.value.traits = value;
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
        :kind="model.kind"
        :spec="modelSpec"
        :pending="modelSpecLoading"
        :failure="modelSpecFailure"
        @retry="reloadModelSpec"
      />
    </div>
    <AiModelCapabilities
      :kind="model.kind"
      :traits="model.traits"
      :allowed-kinds="allowedKinds"
      :spec="modelSpec"
      :default-purposes="defaultPurposes"
      @update:kind="chooseKind"
      @update:traits="chooseTraits"
    />
  </div>
</template>

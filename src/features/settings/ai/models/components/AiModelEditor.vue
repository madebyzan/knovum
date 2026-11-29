<script setup lang="ts">
import { cloneDeep, isEqual } from "es-toolkit";
import { useId } from "reka-ui";
import { computed, reactive, shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { fetchModelSpec } from "../../../../../foundation/ai/providers";
import { aiModelDefinitionSchema } from "../../../../../foundation/ai/schema/models";
import type { AiModelDefinition } from "../../../../../shared/contracts/generated/AiModelDefinition";
import type { ExecutionCapability } from "../../../../../shared/contracts/generated/ExecutionCapability";
import type { ModelSpec } from "../../../../../shared/contracts/generated/ModelSpec";
import type { ProviderDescriptor } from "../../../../../shared/contracts/generated/ProviderDescriptor";
import UiButton from "../../../../../shared/ui/UiButton.vue";
import UiDialog from "../../../../../shared/ui/UiDialog.vue";
import UiSwitch from "../../../../../shared/ui/UiSwitch.vue";
import AiModelDefinitionEditor from "./AiModelDefinitionEditor.vue";

const open = defineModel<boolean>("open", { required: true });
const props = defineProps<{
  connectionId?: string | undefined;
  connectionBaseUrl?: string | undefined;
  connectionName: string;
  provider: ProviderDescriptor["id"];
  builtinAgentSupported: boolean;
  supportsModelListing?: boolean | undefined;
  model?: AiModelDefinition | undefined;
  allowedCapabilities: readonly ExecutionCapability[];
  protected: boolean;
  busy: boolean;
  error?: string | undefined;
}>();
const emit = defineEmits<{ save: [model: AiModelDefinition]; dirty: [value: boolean] }>();
const { t } = useI18n();
const builtinAgentSwitchId = useId();
const draft = reactive<AiModelDefinition>(
  props.model
    ? cloneDeep(props.model)
    : { id: crypto.randomUUID(), name: "", model: "", capabilities: [], builtinAgent: false },
);
const initial = cloneDeep(draft);
const changed = computed(() => !isEqual(draft, initial));
const attempted = shallowRef(false);
const modelSpec = shallowRef<ModelSpec | null>(null);
const modelSpecLoading = shallowRef(false);
const modelSpecFailed = shallowRef(false);

watch(
  () => [props.provider, draft.model.trim()] as const,
  async ([provider, identifier], _previous, onCleanup) => {
    let active = true;
    onCleanup(() => {
      active = false;
    });
    modelSpec.value = null;
    modelSpecFailed.value = false;
    if (!identifier) {
      modelSpecLoading.value = false;
      return;
    }
    modelSpecLoading.value = true;
    try {
      const spec = await fetchModelSpec(provider, identifier);
      if (active) modelSpec.value = spec;
    } catch {
      if (active) modelSpecFailed.value = true;
    } finally {
      if (active) modelSpecLoading.value = false;
    }
  },
  { immediate: true },
);

const sameModelAsInitiallyConfigured = computed(
  () => draft.model.trim() === initial.model.trim(),
);
const imageCapabilityValid = computed(
  () =>
    !draft.capabilities.includes("image-generation") ||
    (modelSpec.value?.image?.inputModes.length ?? 0) > 0 ||
    (sameModelAsInitiallyConfigured.value &&
      initial.capabilities.includes("image-generation")),
);
const videoCapabilityValid = computed(
  () =>
    !draft.capabilities.includes("video-generation") ||
    (modelSpec.value?.video?.inputModes.length ?? 0) > 0 ||
    (sameModelAsInitiallyConfigured.value &&
      initial.capabilities.includes("video-generation")),
);
const valid = computed(
  () =>
    aiModelDefinitionSchema.safeParse(draft).success &&
    draft.capabilities.every((capability) => props.allowedCapabilities.includes(capability)) &&
    imageCapabilityValid.value &&
    videoCapabilityValid.value,
);
watch(changed, (value) => emit("dirty", value), { immediate: true });

function save() {
  if (props.model && !changed.value) {
    open.value = false;
    return;
  }
  attempted.value = true;
  if (props.busy || !valid.value) return;
  emit("save", {
    id: draft.id,
    name: draft.name.trim(),
    model: draft.model.trim(),
    capabilities: [...draft.capabilities],
    builtinAgent: draft.builtinAgent,
  });
}
</script>

<template>
  <UiDialog
    v-model:open="open"
    :title="t(props.model ? 'settings.ai.models.edit' : 'settings.ai.models.add')"
    :description="connectionName"
  >
    <fieldset :disabled="busy" class="border-0 p-0">
      <AiModelDefinitionEditor
        :model-value="draft"
        :connection-id="connectionId"
        :connection-base-url="connectionBaseUrl"
        :model-spec="modelSpec"
        :model-spec-loading="modelSpecLoading"
        :model-spec-failed="modelSpecFailed"
        :supports-model-listing="supportsModelListing"
        :protected="protected"
        :allowed-capabilities="allowedCapabilities"
        :show-errors="attempted"
        @update:model-value="Object.assign(draft, $event)"
      />
      <section
        v-if="builtinAgentSupported && draft.capabilities.includes('text-generation')"
        class="mt-5 grid gap-3 border-t border-stroke-divider pt-4"
      >
        <div class="flex items-center justify-between gap-3">
          <label :for="builtinAgentSwitchId" class="text-label text-fg-primary">{{
            t("settings.ai.models.builtinAgent.enabled")
          }}</label>
          <UiSwitch
            :id="builtinAgentSwitchId"
            v-model="draft.builtinAgent"
            :disabled="busy"
            :label="t('settings.ai.models.builtinAgent.enabled')"
          />
        </div>
        <p class="text-caption text-fg-secondary">{{ t("settings.ai.models.builtinAgent.help") }}</p>
      </section>
    </fieldset>
    <p
      v-if="attempted && !imageCapabilityValid"
      class="mt-3 text-caption text-fg-danger"
      role="alert"
    >{{ t("settings.ai.models.modelSpec.imageUnavailable") }}</p>
    <p
      v-if="attempted && !videoCapabilityValid"
      class="mt-3 text-caption text-fg-danger"
      role="alert"
    >{{ t("settings.ai.models.modelSpec.videoUnavailable") }}</p>
    <p v-if="error" class="mt-3 text-caption text-fg-danger" role="alert">{{ error }}</p>
    <template #footer>
      <UiButton variant="ghost" :disabled="busy" @click="open = false">{{ t("common.cancel") }}</UiButton>
      <UiButton variant="primary" :disabled="busy" @click="save">{{ t("common.save") }}</UiButton>
    </template>
  </UiDialog>
</template>

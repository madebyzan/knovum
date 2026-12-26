<script setup lang="ts">
import { cloneDeep, isEqual } from "es-toolkit";
import { computed, reactive, shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { aiModelDefinitionSchema } from "../../../../../foundation/ai/schema/models";
import type { AiModelDefinition } from "../../../../../shared/contracts/generated/ai/AiModelDefinition";
import type { ModelKind } from "../../../../../shared/contracts/generated/ai/ModelKind";
import type { ProviderId } from "../../../../../shared/contracts/generated/ai/ProviderId";
import type { RoutingPurpose } from "../../../../../shared/contracts/generated/ai/RoutingPurpose";
import UiButton from "../../../../../shared/ui/UiButton.vue";
import UiDialog from "../../../../../shared/ui/UiDialog.vue";
import AiModelDefinitionEditor from "./AiModelDefinitionEditor.vue";

const open = defineModel<boolean>("open", { required: true });
const props = defineProps<{
  provider: ProviderId;
  connectionId?: string | undefined;
  connectionBaseUrl?: string | undefined;
  connectionName: string;
  supportsModelListing?: boolean | undefined;
  model?: AiModelDefinition | undefined;
  allowedKinds: readonly ModelKind[];
  defaultPurposes?: readonly RoutingPurpose[] | undefined;
  busy: boolean;
  error?: string | undefined;
}>();
const emit = defineEmits<{ save: [model: AiModelDefinition]; dirty: [value: boolean] }>();
const { t } = useI18n();
const defaultKind = props.allowedKinds[0] ?? "chat";
const draft = reactive<AiModelDefinition>(
  props.model
    ? cloneDeep(props.model)
    : {
        id: crypto.randomUUID(),
        name: "",
        model: "",
        kind: defaultKind,
        traits: defaultKind === "chat" ? ["tools"] : [],
      },
);
const initial = cloneDeep(draft);
const changed = computed(() => !isEqual(draft, initial));
const attempted = shallowRef(false);
const valid = computed(
  () => aiModelDefinitionSchema.safeParse(draft).success && props.allowedKinds.includes(draft.kind),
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
    kind: draft.kind,
    traits: draft.kind === "chat" ? [...draft.traits] : [],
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
        :provider="provider"
        :connection-id="connectionId"
        :connection-base-url="connectionBaseUrl"
        :supports-model-listing="supportsModelListing"
        :allowed-kinds="allowedKinds"
        :default-purposes="defaultPurposes"
        :show-errors="attempted"
        @update:model-value="Object.assign(draft, $event)"
      />
    </fieldset>
    <p v-if="error" class="mt-3 text-caption text-fg-danger" role="alert">{{ error }}</p>
    <template #footer>
      <UiButton variant="ghost" :disabled="busy" @click="open = false">{{ t("common.cancel") }}</UiButton>
      <UiButton variant="primary" :disabled="busy" @click="save">{{ t("common.save") }}</UiButton>
    </template>
  </UiDialog>
</template>

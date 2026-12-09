<script setup lang="ts">
import { useId } from "reka-ui";
import { computed, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import type { GatewayAccessLevel } from "../../../../shared/contracts/generated/settings/GatewayAccessLevel";
import UiInput from "../../../../shared/ui/UiInput.vue";
import UiSelect from "../../../../shared/ui/UiSelect.vue";
import {
  buildGatewayAccessLevelOptions,
  GATEWAY_ACCESS_LEVEL_DESCRIPTION_KEYS,
} from "../local-gateway-labels";
import type { GatewaySpaceOption } from "../local-gateway-operations";
import { MAX_CLIENT_NAME_LENGTH } from "../local-gateway-validation";
import SpaceScopePicker from "./SpaceScopePicker.vue";

const name = defineModel<string>("name", { required: true });
const accessLevel = defineModel<GatewayAccessLevel>("accessLevel", { required: true });
const allowedSpaceIds = defineModel<string[] | null>("allowedSpaceIds", { required: true });

defineProps<{
  spaces: readonly GatewaySpaceOption[];
  busy: boolean;
  attempted: boolean;
  nameLabelKey: string;
  namePlaceholderKey?: string | undefined;
  nameTestId: string;
  nameErrorKey?: string | undefined;
  scopeErrorKey?: string | undefined;
}>();

const emit = defineEmits<{ commit: [] }>();

const { t } = useI18n();
const nameInputId = useId();
const accessSelectId = useId();
const nameInputRef = useTemplateRef<{ focus: () => void }>("nameInput");
const accessLevelOptions = computed(() => buildGatewayAccessLevelOptions(t));

defineExpose({ focusName: () => nameInputRef.value?.focus() });
</script>

<template>
  <div class="space-y-1.5">
    <label :for="nameInputId" class="block text-caption font-medium text-fg-secondary">
      {{ t(nameLabelKey) }}
    </label>
    <UiInput
      ref="nameInput"
      :id="nameInputId"
      v-model="name"
      :data-testid="nameTestId"
      :maxlength="MAX_CLIENT_NAME_LENGTH"
      :class="attempted && nameErrorKey ? 'border-stroke-danger focus:border-stroke-danger' : ''"
      :aria-invalid="Boolean(attempted && nameErrorKey)"
      :placeholder="namePlaceholderKey ? t(namePlaceholderKey) : undefined"
      @commit="emit('commit')"
    />
    <p v-if="attempted && nameErrorKey" role="alert" class="text-caption-sm text-fg-danger">
      {{ t(nameErrorKey) }}
    </p>
  </div>

  <slot name="after-name" />

  <div class="space-y-1.5">
    <label :for="accessSelectId" class="block text-caption font-medium text-fg-secondary">
      {{ t("settings.localGateway.clientDialog.accessLevelLabel") }}
    </label>
    <UiSelect
      :id="accessSelectId"
      v-model="accessLevel"
      :label="t('settings.localGateway.clientDialog.accessLevelLabel')"
      :options="accessLevelOptions"
      :disabled="busy"
    />
    <p class="text-caption-sm text-fg-tertiary">
      {{ t(GATEWAY_ACCESS_LEVEL_DESCRIPTION_KEYS[accessLevel]) }}
    </p>
  </div>

  <div class="space-y-1.5">
    <span class="block text-caption font-medium text-fg-secondary">
      {{ t("settings.localGateway.scope.label") }}
    </span>
    <SpaceScopePicker
      v-model="allowedSpaceIds"
      :spaces="spaces"
      :disabled="busy"
      :error-message="attempted && scopeErrorKey ? t(scopeErrorKey) : undefined"
    />
  </div>
</template>

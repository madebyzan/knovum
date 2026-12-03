<script setup lang="ts">
import { X } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiSelect from "../../../../shared/ui/UiSelect.vue";

const DEFAULT_DEVICE_OPTION = "default";
const DEVICE_OPTION_PREFIX = "device:";

const props = defineProps<{
  inputDevices: readonly { deviceId: string; label: string }[];
  selectedDeviceId: string;
  isSaving: boolean;
}>();

const emit = defineEmits<{
  switchDevice: [deviceId: string];
  close: [];
}>();

const { t } = useI18n();
const showDevicePicker = computed(() => props.inputDevices.length > 1 && !props.isSaving);
const selectedDeviceOption = computed(() =>
  props.selectedDeviceId ? `${DEVICE_OPTION_PREFIX}${props.selectedDeviceId}` : DEFAULT_DEVICE_OPTION,
);
const deviceOptions = computed(() => [
  { value: DEFAULT_DEVICE_OPTION, label: t("spaces.media.recording.microphone.default") },
  ...props.inputDevices.map((device, index) => ({
    value: `${DEVICE_OPTION_PREFIX}${device.deviceId}`,
    label: device.label || `${t("spaces.media.recording.microphone.select")} ${index + 1}`,
  })),
]);

function onDeviceChange(option: string) {
  const deviceId = option.startsWith(DEVICE_OPTION_PREFIX) ? option.slice(DEVICE_OPTION_PREFIX.length) : "";
  emit("switchDevice", deviceId);
}
</script>

<template>
  <header class="flex h-8 items-center gap-1.5 border-b border-stroke-divider px-2.5">
    <span class="text-label font-medium text-fg-primary">{{ t("spaces.media.recording.note") }}</span>
    <UiSelect
      v-if="showDevicePicker"
      :model-value="selectedDeviceOption"
      size="sm"
      class="ml-auto h-6 max-w-36 border-transparent bg-transparent px-1 text-caption-sm text-fg-secondary shadow-none"
      :label="t('spaces.media.recording.microphone.select')"
      :options="deviceOptions"
      @update:model-value="onDeviceChange"
    />
    <UiIconButton
      :label="t('common.cancel')"
      size="sm"
      class="size-6"
      :class="!showDevicePicker && 'ml-auto'"
      :disabled="isSaving"
      @click="emit('close')"
    >
      <X class="size-3" :stroke-width="1.7" />
    </UiIconButton>
  </header>
</template>

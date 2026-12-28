<script setup lang="ts">
import { ChevronDown, RotateCcw, X } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { popupContextMenu } from "../../../../foundation/desktop/context-menu/popup";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";

type DevicePresetId = "responsive" | "desktop" | "ipad-air" | "iphone-15-pro" | "iphone-se";

const presetId = defineModel<DevicePresetId>("presetId", { required: true });

const props = defineProps<{
  width: number;
  height: number;
}>();

const emit = defineEmits<{
  rotate: [];
  close: [];
}>();

const { t } = useI18n();

const presets = computed<ReadonlyArray<{ id: DevicePresetId; label: string; size?: string }>>(() => [
  { id: "responsive", label: t("spaces.publishing.browser.responsive") },
  { id: "desktop", label: "Desktop", size: "1280 × 800" },
  { id: "ipad-air", label: "iPad Air", size: "820 × 1180" },
  { id: "iphone-15-pro", label: "iPhone 15 Pro", size: "393 × 852" },
  { id: "iphone-se", label: "iPhone SE", size: "375 × 667" },
]);

const activePresetLabel = computed(
  () => presets.value.find((item) => item.id === presetId.value)?.label ?? "",
);
const canRotate = computed(() => presetId.value !== "responsive");

function openPresetMenu(event: MouseEvent) {
  const button = event.currentTarget as HTMLElement | null;
  const rect = button?.getBoundingClientRect();
  const position = rect ? { x: Math.round(rect.left), y: Math.round(rect.bottom + 4) } : undefined;
  void popupContextMenu(
    presets.value.map((preset) => ({
      text: preset.size ? `${preset.label}  (${preset.size})` : preset.label,
      checked: presetId.value === preset.id,
      action: () => {
        presetId.value = preset.id;
      },
    })),
    { position, scope: "EmbeddedBrowserDevicePreset" },
  );
}
</script>

<template>
  <div
    class="flex h-8 shrink-0 items-center justify-between gap-2 border-b border-stroke-divider bg-surface-muted/50 px-2.5 select-none"
  >
    <div class="flex min-w-0 items-center gap-2">
      <button
        type="button"
        class="inline-flex h-6 items-center gap-1.5 rounded-md border border-stroke-divider bg-surface-raised px-2 text-caption-sm font-medium text-fg-primary transition-colors duration-100 hover:border-stroke-default hover:bg-surface-control/60"
        @click="openPresetMenu"
      >
        <span class="truncate">{{ activePresetLabel }}</span>
        <ChevronDown class="size-3 text-fg-tertiary" :stroke-width="1.75" />
      </button>

      <span class="shrink-0 font-mono text-caption-sm text-fg-tertiary tabular-nums">
        {{ props.width }} × {{ props.height }}
      </span>

      <UiIconButton
        size="sm"
        :label="t('spaces.publishing.browser.rotate')"
        :disabled="!canRotate"
        tooltip
        @click="emit('rotate')"
      >
        <RotateCcw class="size-3.5" :stroke-width="1.6" />
      </UiIconButton>
    </div>

    <UiIconButton size="sm" :label="t('common.close')" tooltip @click="emit('close')">
      <X class="size-3.5" :stroke-width="1.7" />
    </UiIconButton>
  </div>
</template>

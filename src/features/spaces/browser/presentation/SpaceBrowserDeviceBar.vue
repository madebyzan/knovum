<script setup lang="ts">
import { ChevronDown, Monitor, RotateCw, Smartphone, Tablet, X } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { popupContextMenu } from "../../../../foundation/desktop/context-menu/popup";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiTooltip from "../../../../shared/ui/UiTooltip.vue";
import {
  BROWSER_DEVICE_PRESETS,
  getBrowserDevicePreset,
  type BrowserDevicePresetId,
} from "./browser-device-presets";

const presetId = defineModel<BrowserDevicePresetId>("presetId", { required: true });

const props = defineProps<{
  width: number;
  height: number;
  scalePercent?: number | null;
}>();

const emit = defineEmits<{
  rotate: [];
  close: [];
}>();

const { t } = useI18n();

function resolvePresetLabel(preset: (typeof BROWSER_DEVICE_PRESETS)[number]): string {
  if (preset.kind === "responsive") return t("spaces.browser.responsive");
  if (preset.kind === "desktop") return t("spaces.browser.desktop");
  return preset.label ?? "";
}

const activePreset = computed(() => getBrowserDevicePreset(presetId.value));
const activePresetLabel = computed(() => resolvePresetLabel(activePreset.value));
const canRotate = computed(() => activePreset.value.kind !== "responsive");

function openPresetMenu(event: MouseEvent) {
  const button = event.currentTarget as HTMLElement | null;
  const rect = button?.getBoundingClientRect();
  const position = rect ? { x: Math.round(rect.left), y: Math.round(rect.bottom + 4) } : undefined;
  void popupContextMenu(
    BROWSER_DEVICE_PRESETS.map((preset) => {
      const name = resolvePresetLabel(preset);
      return {
        text: preset.width && preset.height ? `${name}  (${preset.width} × ${preset.height})` : name,
        checked: presetId.value === preset.id,
        action: () => {
          presetId.value = preset.id;
        },
      };
    }),
    { position, scope: "SpaceBrowserDevicePreset" },
  );
}
</script>

<template>
  <div
    class="relative flex h-9 shrink-0 items-center justify-center border-b border-stroke-divider bg-surface-chrome/75 pr-9 pl-2 select-none"
  >
    <div
      class="flex h-6.5 max-w-full items-center gap-1.5 rounded-full bg-surface-raised px-1 shadow-panel ring-1 ring-stroke-default"
    >
      <button
        type="button"
        class="inline-flex h-5 min-w-0 items-center gap-1.5 rounded-full px-2 text-caption-sm font-medium text-fg-primary transition-[color,background-color,transform] duration-100 hover:bg-surface-control-hover active:scale-95"
        @click="openPresetMenu"
      >
        <Tablet
          v-if="activePreset.kind === 'tablet'"
          class="size-3 shrink-0 text-fg-tertiary"
          :stroke-width="1.6"
        />
        <Smartphone
          v-else-if="activePreset.kind === 'mobile'"
          class="size-3 shrink-0 text-fg-tertiary"
          :stroke-width="1.6"
        />
        <Monitor v-else class="size-3 shrink-0 text-fg-tertiary" :stroke-width="1.6" />
        <span class="truncate">{{ activePresetLabel }}</span>
        <ChevronDown class="size-3 shrink-0 text-fg-tertiary" :stroke-width="1.75" />
      </button>

      <span aria-hidden="true" class="h-3 w-px shrink-0 bg-stroke-divider" />

      <span class="shrink-0 px-1 font-mono text-caption-sm text-fg-secondary tabular-nums">
        {{ props.width }} <span class="text-fg-tertiary">×</span> {{ props.height }}
      </span>

      <span
        v-if="props.scalePercent && props.scalePercent < 100"
        class="shrink-0 rounded-full bg-surface-control/75 px-1.5 py-px font-mono text-caption-sm text-fg-tertiary tabular-nums"
      >
        {{ props.scalePercent }}%
      </span>

      <UiTooltip :text="t('spaces.browser.rotate')" side="top" :disabled="!canRotate">
        <button
          type="button"
          class="grid size-5 shrink-0 place-items-center rounded-full text-fg-secondary transition-[color,background-color,transform] duration-100 hover:bg-surface-control-hover hover:text-fg-primary active:scale-90 disabled:pointer-events-none disabled:opacity-40"
          :disabled="!canRotate"
          :aria-label="t('spaces.browser.rotate')"
          @click="emit('rotate')"
        >
          <RotateCw class="size-3" :stroke-width="1.6" />
        </button>
      </UiTooltip>
    </div>

    <UiIconButton
      size="sm"
      class="absolute right-2 active:scale-95 transition-[color,background-color,opacity,transform] duration-120"
      :label="t('common.close')"
      @click="emit('close')"
    >
      <X class="size-3.5" :stroke-width="1.6" />
    </UiIconButton>
  </div>
</template>

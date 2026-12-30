<script setup lang="ts">
import {
  AlignCenter,
  AlignCenterVertical,
  AlignEndVertical,
  AlignLeft,
  AlignRight,
  AlignStartVertical,
  Bold,
  Check,
  Italic,
  Underline,
} from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import UiDropdownMenu from "../../../../shared/ui/UiDropdownMenu.vue";
import UiDropdownMenuItem from "../../../../shared/ui/UiDropdownMenuItem.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiPopover from "../../../../shared/ui/UiPopover.vue";
import UiSeparator from "../../../../shared/ui/UiSeparator.vue";
import UiTooltip from "../../../../shared/ui/UiTooltip.vue";
import { canvasBaseFontSize, effectiveCanvasFontSize } from "../../canvas/core/document/canvas-typography";
import { DEFAULT_CANVAS_TEXT_FONT_SIZE } from "../../canvas/core/node-size";
import type { CanvasNodeAppearance } from "../../canvas/core/schema/document";
import {
  NODE_ACTION_LABEL_CLASS,
  nodeActionLabelState,
} from "../../canvas/host/presentation/selection/node-action-label";
import { CANVAS_FONT_SIZES } from "./canvas-typography-options";

const props = defineProps<{ kind: "note" | "text"; appearance?: CanvasNodeAppearance; compact: boolean }>();
const emit = defineEmits<{ update: [patch: Partial<CanvasNodeAppearance>] }>();
const { t } = useI18n();
const typographyScale = computed(() => props.appearance?.typographyScale ?? 1);
const fontSize = computed(() =>
  effectiveCanvasFontSize(props.appearance?.fontSize ?? DEFAULT_CANVAS_TEXT_FONT_SIZE, typographyScale.value),
);
const textAlign = computed(() => props.appearance?.textAlign ?? (props.kind === "text" ? "center" : "left"));
const verticalAlign = computed(
  () => props.appearance?.verticalAlign ?? (props.kind === "text" ? "middle" : "top"),
);
const HORIZONTAL_OPTIONS = [
  { value: "left", icon: AlignLeft },
  { value: "center", icon: AlignCenter },
  { value: "right", icon: AlignRight },
] as const;
const VERTICAL_OPTIONS = [
  { value: "top", icon: AlignStartVertical },
  { value: "middle", icon: AlignCenterVertical },
  { value: "bottom", icon: AlignEndVertical },
] as const;
</script>

<template>
  <UiPopover side="top" align="center" :side-offset="6" class="p-0.5">
    <template #trigger>
      <UiTooltip :text="t('spaces.canvas.typography')" side="top" :disabled="!compact">
        <button
          type="button"
          class="inline-flex h-(--knovum-control-height-md) min-w-8 items-center justify-center gap-1.5 rounded-md px-2.5 text-label font-medium text-fg-secondary transition-colors duration-100 outline-none hover:bg-surface-control-hover hover:text-fg-primary focus-visible:ring-2 focus-visible:ring-stroke-focus"
          :aria-label="t('spaces.canvas.typography')"
        >
          Aa
          <span :class="[NODE_ACTION_LABEL_CLASS, nodeActionLabelState(compact ? 'compact' : 'expanded')]">{{
            t("spaces.canvas.typography")
          }}</span>
        </button>
      </UiTooltip>
    </template>

    <div class="flex items-center gap-0.5">
      <div class="flex items-center gap-0.5">
        <UiIconButton
          :label="t('spaces.richtext.bold')"
          tooltip
          size="sm"
          :active="appearance?.fontWeight === 'bold'"
          @click="emit('update', { fontWeight: appearance?.fontWeight === 'bold' ? 'regular' : 'bold' })"
        >
          <Bold class="size-3.5" :stroke-width="1.6" />
        </UiIconButton>
        <UiIconButton
          :label="t('spaces.richtext.italic')"
          tooltip
          size="sm"
          :active="appearance?.fontStyle === 'italic'"
          @click="emit('update', { fontStyle: appearance?.fontStyle === 'italic' ? 'normal' : 'italic' })"
        >
          <Italic class="size-3.5" :stroke-width="1.6" />
        </UiIconButton>
        <UiIconButton
          :label="t('spaces.richtext.underline')"
          tooltip
          size="sm"
          :active="appearance?.textDecoration === 'underline'"
          @click="
            emit('update', {
              textDecoration: appearance?.textDecoration === 'underline' ? 'none' : 'underline',
            })
          "
        >
          <Underline class="size-3.5" :stroke-width="1.6" />
        </UiIconButton>
      </div>
      <UiSeparator orientation="vertical" class="mx-0.5 h-4" />
      <UiDropdownMenu side="top" align="center" :side-offset="5" :modal="false" class="min-w-20">
        <template #trigger>
          <UiTooltip :text="t('spaces.canvas.fontSize')" side="top">
            <button
              type="button"
              class="h-(--knovum-control-height-sm) min-w-10 rounded-md px-1.5 text-caption font-medium text-fg-secondary tabular-nums transition-colors duration-100 outline-none hover:bg-surface-control-hover hover:text-fg-primary focus-visible:ring-2 focus-visible:ring-stroke-focus"
              :aria-label="t('spaces.canvas.fontSize')"
            >
              {{ fontSize }}
            </button>
          </UiTooltip>
        </template>
        <UiDropdownMenuItem
          v-for="size in CANVAS_FONT_SIZES"
          :key="size"
          @select="emit('update', { fontSize: canvasBaseFontSize(size, typographyScale) })"
        >
          <Check class="size-3" :class="fontSize === size ? 'opacity-100' : 'opacity-0'" />
          <span class="tabular-nums">{{ size }} pt</span>
        </UiDropdownMenuItem>
      </UiDropdownMenu>
      <UiSeparator orientation="vertical" class="mx-0.5 h-4" />
      <UiIconButton
        v-for="option in HORIZONTAL_OPTIONS"
        :key="option.value"
        :label="t(`spaces.canvas.textAlignments.${option.value}`)"
        tooltip
        size="sm"
        :active="textAlign === option.value"
        @click="emit('update', { textAlign: option.value })"
      >
        <component :is="option.icon" class="size-3.5" :stroke-width="1.6" />
      </UiIconButton>
      <UiSeparator orientation="vertical" class="mx-0.5 h-4" />
      <UiIconButton
        v-for="option in VERTICAL_OPTIONS"
        :key="option.value"
        :label="t(`spaces.canvas.verticalAlignments.${option.value}`)"
        tooltip
        size="sm"
        :active="verticalAlign === option.value"
        @click="emit('update', { verticalAlign: option.value })"
      >
        <component :is="option.icon" class="size-3.5" :stroke-width="1.6" />
      </UiIconButton>
    </div>
  </UiPopover>
</template>

<script setup lang="ts">
import {
  Check,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  Download,
  GitFork,
  Maximize2,
  Minus,
  Network,
  Palette,
  Plus,
} from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import UiDropdownMenu from "../../../../shared/ui/UiDropdownMenu.vue";
import UiDropdownMenuItem from "../../../../shared/ui/UiDropdownMenuItem.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import type { KnovumMarkmapLayoutId, KnovumMarkmapThemeId } from "../../model/mind-map/markmap-theme";
import { SPACE_COMMAND_SHORTCUTS } from "../../model/space-command-shortcuts";

const props = defineProps<{
  layoutId: KnovumMarkmapLayoutId;
  themeId: KnovumMarkmapThemeId;
  zoomPercent: number;
  hasFoldedNodes: boolean;
}>();

const emit = defineEmits<{
  selectLayout: [layout: KnovumMarkmapLayoutId];
  selectTheme: [theme: KnovumMarkmapThemeId];
  toggleOverviewDepth: [];
  zoomOut: [];
  zoomIn: [];
  fitView: [];
  exportSvg: [];
}>();

const { t } = useI18n();

const layoutOptions = computed(() => [
  { id: "two-sided" as const, label: t("spaces.mindMap.hud.layout.twoSided") },
  { id: "tree" as const, label: t("spaces.mindMap.hud.layout.tree") },
]);

const themeOptions = computed(() => [
  { id: "minimal" as const, label: t("spaces.mindMap.hud.theme.minimal") },
  { id: "cards" as const, label: t("spaces.mindMap.hud.theme.cards") },
  { id: "classic" as const, label: t("spaces.mindMap.hud.theme.classic") },
]);

const currentLayoutLabel = computed(
  () => layoutOptions.value.find((item) => item.id === props.layoutId)?.label ?? "",
);
const currentThemeLabel = computed(
  () => themeOptions.value.find((item) => item.id === props.themeId)?.label ?? "",
);
</script>

<template>
  <div
    data-mind-map-overlay
    class="pointer-events-auto absolute bottom-3 left-3 z-20 flex items-center gap-0.5 rounded-lg border border-stroke-default bg-surface-raised/95 p-1 shadow-control backdrop-blur-md"
  >
    <UiDropdownMenu side="top" align="start" :side-offset="8" class="w-36">
      <template #trigger>
        <button
          type="button"
          data-testid="mind-map-layout-toggle"
          :aria-label="t('spaces.mindMap.hud.layoutLabel')"
          class="inline-flex h-6 items-center gap-1 rounded-md px-2 text-caption-sm font-medium text-fg-secondary transition-colors duration-100 ease-standard hover:bg-surface-control-hover hover:text-fg-primary focus-visible:outline-2 focus-visible:outline-stroke-focus"
        >
          <Network v-if="layoutId === 'two-sided'" class="size-3.5 shrink-0" :stroke-width="1.6" />
          <GitFork v-else class="size-3.5 shrink-0" :stroke-width="1.6" />
          <span>{{ currentLayoutLabel }}</span>
          <ChevronDown class="size-3 shrink-0 text-fg-tertiary" :stroke-width="1.6" />
        </button>
      </template>
      <UiDropdownMenuItem
        v-for="item in layoutOptions"
        :key="item.id"
        @select="emit('selectLayout', item.id)"
      >
        <Check class="size-3.5 text-fg-accent" :class="layoutId === item.id ? 'visible' : 'invisible'" />
        <span>{{ item.label }}</span>
      </UiDropdownMenuItem>
    </UiDropdownMenu>

    <UiDropdownMenu side="top" align="start" :side-offset="8" class="w-36">
      <template #trigger>
        <button
          type="button"
          data-testid="mind-map-theme-toggle"
          :aria-label="t('spaces.mindMap.hud.themeLabel')"
          class="inline-flex h-6 items-center gap-1 rounded-md px-2 text-caption-sm font-medium text-fg-secondary transition-colors duration-100 ease-standard hover:bg-surface-control-hover hover:text-fg-primary focus-visible:outline-2 focus-visible:outline-stroke-focus"
        >
          <Palette class="size-3.5 shrink-0" :stroke-width="1.6" />
          <span>{{ currentThemeLabel }}</span>
          <ChevronDown class="size-3 shrink-0 text-fg-tertiary" :stroke-width="1.6" />
        </button>
      </template>
      <UiDropdownMenuItem v-for="item in themeOptions" :key="item.id" @select="emit('selectTheme', item.id)">
        <Check class="size-3.5 text-fg-accent" :class="themeId === item.id ? 'visible' : 'invisible'" />
        <span>{{ item.label }}</span>
      </UiDropdownMenuItem>
    </UiDropdownMenu>

    <UiIconButton
      size="sm"
      data-testid="mind-map-depth-toggle"
      :label="hasFoldedNodes ? t('spaces.mindMap.hud.expandAll') : t('spaces.mindMap.hud.collapseOverview')"
      tooltip
      tooltip-side="top"
      @click="emit('toggleOverviewDepth')"
    >
      <ChevronsUpDown v-if="hasFoldedNodes" class="size-3.5" :stroke-width="1.6" />
      <ChevronsDownUp v-else class="size-3.5" :stroke-width="1.6" />
    </UiIconButton>

    <span aria-hidden="true" class="mx-0.5 h-3.5 w-px bg-stroke-divider" />

    <UiIconButton
      size="sm"
      :label="t('spaces.canvas.zoom.out')"
      :shortcut="SPACE_COMMAND_SHORTCUTS.zoomOut"
      tooltip
      tooltip-side="top"
      @click="emit('zoomOut')"
    >
      <Minus class="size-3.5" :stroke-width="1.6" />
    </UiIconButton>
    <span class="min-w-10 text-center text-caption-sm font-medium text-fg-secondary tabular-nums">
      {{ zoomPercent }}%
    </span>
    <UiIconButton
      size="sm"
      :label="t('spaces.canvas.zoom.in')"
      :shortcut="SPACE_COMMAND_SHORTCUTS.zoomIn"
      tooltip
      tooltip-side="top"
      @click="emit('zoomIn')"
    >
      <Plus class="size-3.5" :stroke-width="1.6" />
    </UiIconButton>
    <UiIconButton
      size="sm"
      data-testid="mind-map-fit-view"
      :label="t('spaces.mindMap.hud.fitView')"
      :shortcut="SPACE_COMMAND_SHORTCUTS.zoomToFit"
      tooltip
      tooltip-side="top"
      @click="emit('fitView')"
    >
      <Maximize2 class="size-3.5" :stroke-width="1.6" />
    </UiIconButton>

    <span aria-hidden="true" class="mx-0.5 h-3.5 w-px bg-stroke-divider" />

    <UiIconButton
      size="sm"
      data-testid="mind-map-export-svg"
      :label="t('spaces.mindMap.hud.exportSvg')"
      tooltip
      tooltip-side="top"
      @click="emit('exportSvg')"
    >
      <Download class="size-3.5" :stroke-width="1.6" />
    </UiIconButton>
  </div>
</template>

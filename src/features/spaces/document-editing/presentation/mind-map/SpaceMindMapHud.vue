<script setup lang="ts">
import {
  ChevronsDownUp,
  ChevronsUpDown,
  Download,
  GitFork,
  LayoutGrid,
  Maximize2,
  Minus,
  Network,
  Palette,
  Plus,
} from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import UiIconButton from "../../../../../shared/ui/UiIconButton.vue";
import type { KnovumMarkmapLayoutId, KnovumMarkmapThemeId } from "../../../model/mind-map/markmap-theme";

const props = defineProps<{
  layoutId: KnovumMarkmapLayoutId;
  themeId: KnovumMarkmapThemeId;
  zoomPercent: number;
  hasFoldedNodes: boolean;
}>();

const emit = defineEmits<{
  cycleLayout: [];
  cycleTheme: [];
  toggleOverviewDepth: [];
  zoomOut: [];
  zoomIn: [];
  fitView: [];
  exportSvg: [];
}>();

const { t } = useI18n();

const layoutLabel = computed(() => {
  if (props.layoutId === "two-sided") return t("spaces.mindMap.hud.layout.twoSided");
  if (props.layoutId === "tree") return t("spaces.mindMap.hud.layout.tree");
  return t("spaces.mindMap.hud.layout.orgChart");
});

const themeLabel = computed(() => {
  if (props.themeId === "classic") return t("spaces.mindMap.hud.theme.classic");
  if (props.themeId === "cards") return t("spaces.mindMap.hud.theme.cards");
  return t("spaces.mindMap.hud.theme.minimal");
});
</script>

<template>
  <div
    class="pointer-events-auto absolute right-3 bottom-3 z-20 flex items-center gap-0.5 rounded-lg border border-stroke-default bg-surface-raised/95 p-1 shadow-control backdrop-blur-md"
  >
    <button
      type="button"
      data-testid="mind-map-layout-toggle"
      :title="layoutLabel"
      class="inline-flex h-6 items-center gap-1 rounded-md px-2 text-caption-sm font-medium text-fg-secondary transition-colors duration-100 ease-standard hover:bg-surface-control-hover hover:text-fg-primary focus-visible:outline-2 focus-visible:outline-stroke-focus"
      @click="emit('cycleLayout')"
    >
      <Network v-if="layoutId === 'two-sided'" class="size-3.5" :stroke-width="1.6" />
      <GitFork v-else-if="layoutId === 'tree'" class="size-3.5" :stroke-width="1.6" />
      <LayoutGrid v-else class="size-3.5" :stroke-width="1.6" />
      <span>{{ layoutLabel }}</span>
    </button>

    <button
      type="button"
      data-testid="mind-map-theme-toggle"
      :title="themeLabel"
      class="inline-flex h-6 items-center gap-1 rounded-md px-2 text-caption-sm font-medium text-fg-secondary transition-colors duration-100 ease-standard hover:bg-surface-control-hover hover:text-fg-primary focus-visible:outline-2 focus-visible:outline-stroke-focus"
      @click="emit('cycleTheme')"
    >
      <Palette class="size-3.5" :stroke-width="1.6" />
      <span>{{ themeLabel }}</span>
    </button>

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

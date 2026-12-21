<script setup lang="ts">
import {
  ChevronsDownUp,
  ChevronsUpDown,
  Download,
  GitFork,
  Maximize2,
  Minus,
  Network,
  Plus,
} from "@lucide/vue";
import { useI18n } from "vue-i18n";

import UiIconButton from "../../../../../shared/ui/UiIconButton.vue";
import type { MindMapLayoutMode } from "../../../model/mind-map/mind-map-document";

defineProps<{
  layoutMode: MindMapLayoutMode;
  zoomPercent: number;
  hasCollapsedBranches: boolean;
  canCollapseOverview: boolean;
}>();

const emit = defineEmits<{
  toggleLayoutMode: [];
  toggleOverviewDepth: [];
  zoomOut: [];
  zoomIn: [];
  fitView: [];
  exportSvg: [];
}>();

const { t } = useI18n();
</script>

<template>
  <div
    data-mind-map-chrome
    class="pointer-events-auto absolute right-3 bottom-3 z-20 flex items-center gap-0.5 rounded-lg border border-stroke-default bg-surface-raised/95 p-1 shadow-control backdrop-blur-md"
  >
    <UiIconButton
      size="sm"
      data-testid="mind-map-layout-toggle"
      :label="
        layoutMode === 'mind-map'
          ? t('spaces.mindMap.hud.switchToTree')
          : t('spaces.mindMap.hud.switchToMindMap')
      "
      tooltip
      tooltip-side="top"
      @click="emit('toggleLayoutMode')"
    >
      <GitFork v-if="layoutMode === 'mind-map'" class="size-3.5" :stroke-width="1.6" />
      <Network v-else class="size-3.5" :stroke-width="1.6" />
    </UiIconButton>

    <UiIconButton
      v-if="hasCollapsedBranches || canCollapseOverview"
      size="sm"
      data-testid="mind-map-depth-toggle"
      :label="
        hasCollapsedBranches ? t('spaces.mindMap.hud.expandAll') : t('spaces.mindMap.hud.collapseOverview')
      "
      tooltip
      tooltip-side="top"
      @click="emit('toggleOverviewDepth')"
    >
      <ChevronsUpDown v-if="hasCollapsedBranches" class="size-3.5" :stroke-width="1.6" />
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

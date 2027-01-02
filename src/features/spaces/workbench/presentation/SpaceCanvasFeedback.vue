<script setup lang="ts">
import { useI18n } from "vue-i18n";

import SpaceCanvasSceneFeedback from "../../scenes/presentation/SpaceCanvasSceneFeedback.vue";
import SpaceEmptyState from "./SpaceEmptyState.vue";

defineProps<{
  empty: boolean;
  fileHover: boolean;
  fileHoverPosition?: { x: number; y: number } | undefined;
}>();
const { t } = useI18n();
</script>

<template>
  <SpaceCanvasSceneFeedback />
  <SpaceEmptyState v-if="empty" />
  <div
    v-if="fileHover && fileHoverPosition"
    class="pointer-events-none fixed z-40 -translate-y-full pb-3 pl-3"
    :style="{ left: `${fileHoverPosition.x}px`, top: `${fileHoverPosition.y}px` }"
  >
    <div
      class="rounded-md border border-stroke-default bg-surface-overlay px-3 py-1.5 text-label font-medium"
    >
      {{ t("spaces.canvas.dropToSave") }}
    </div>
  </div>
</template>

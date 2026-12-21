<script setup lang="ts">
import { ref, watch } from "vue";

import { nodeIcon } from "../../canvas/host/presentation/node-icon";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";

const props = defineProps<{
  previewUrl: string;
  nodeKind: SpaceCanvasNode["data"]["kind"];
  title: string;
}>();

const failed = ref(false);
watch(
  () => props.previewUrl,
  () => {
    failed.value = false;
  },
);
</script>

<template>
  <div
    class="relative grid size-9 shrink-0 place-items-center overflow-hidden rounded-md border border-stroke-default bg-surface-raised text-fg-tertiary"
  >
    <img
      v-if="previewUrl && !failed"
      :src="previewUrl"
      :alt="title"
      loading="lazy"
      decoding="async"
      class="size-full object-cover object-top"
      @error="failed = true"
    />
    <component v-else :is="nodeIcon(nodeKind)" class="size-4" :stroke-width="1.5" />
  </div>
</template>

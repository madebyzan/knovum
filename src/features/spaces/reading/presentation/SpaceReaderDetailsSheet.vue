<script setup lang="ts">
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import SpaceReaderInfoSurface from "./SpaceReaderInfoSurface.vue";

defineProps<{
  node: SpaceCanvasNode;
  open: boolean;
  readable: boolean;
}>();

const emit = defineEmits<{
  close: [];
}>();
</script>

<template>
  <template v-if="readable && open">
    <div
      data-reader-ignore-selection
      class="absolute inset-0 z-10 bg-black/10 backdrop-blur-[1px] transition-opacity duration-150"
      @click="emit('close')"
    />
    <div
      data-reader-ignore-selection
      class="absolute inset-y-0 right-0 z-20 w-[min(22rem,88%)] border-l border-stroke-divider bg-surface-panel shadow-xl"
    >
      <SpaceReaderInfoSurface :node="node" />
    </div>
  </template>
  <SpaceReaderInfoSurface v-else-if="!readable" class="absolute inset-0 z-10" :node="node" />
</template>

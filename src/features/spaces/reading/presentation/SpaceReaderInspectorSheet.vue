<script setup lang="ts">
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import SpaceReaderInspectionSurface from "./SpaceReaderInspectionSurface.vue";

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
  <template v-if="readable">
    <Transition name="sheet-scrim">
      <div
        v-if="open"
        data-reader-ignore-selection
        class="absolute inset-0 z-10 bg-black/12"
        @click="emit('close')"
      />
    </Transition>
    <Transition name="sheet-drawer">
      <div
        v-if="open"
        data-reader-ignore-selection
        class="absolute inset-y-0 right-0 z-20 w-[min(22rem,88%)] border-l border-stroke-divider bg-surface-panel shadow-xl"
      >
        <SpaceReaderInspectionSurface :node="node" />
      </div>
    </Transition>
  </template>
  <SpaceReaderInspectionSurface v-else class="absolute inset-0 z-10" :node="node" />
</template>

<style scoped>
.sheet-scrim-enter-active,
.sheet-scrim-leave-active {
  transition: opacity var(--knovum-motion-base) var(--ease-standard);
}

.sheet-scrim-enter-from,
.sheet-scrim-leave-to {
  opacity: 0;
}

.sheet-drawer-enter-active {
  transition:
    transform var(--knovum-motion-panel) var(--ease-panel),
    opacity var(--knovum-motion-base) var(--ease-decelerate);
}

.sheet-drawer-leave-active {
  transition:
    transform var(--knovum-motion-base) var(--ease-exit),
    opacity var(--knovum-motion-base) var(--ease-exit);
}

.sheet-drawer-enter-from,
.sheet-drawer-leave-to {
  opacity: 0;
  transform: translate3d(24px, 0, 0);
}

@media (prefers-reduced-motion: reduce) {
  .sheet-scrim-enter-active,
  .sheet-scrim-leave-active,
  .sheet-drawer-enter-active,
  .sheet-drawer-leave-active {
    transition: none;
  }
}
</style>

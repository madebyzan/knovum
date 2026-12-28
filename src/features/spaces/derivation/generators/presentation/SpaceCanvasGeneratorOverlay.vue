<script setup lang="ts">
import { useCanvasGeneratorStore } from "../generator-store";
import SpaceCanvasGeneratorComposer from "./SpaceCanvasGeneratorComposer.vue";
import { useReferencePicking } from "./use-reference-picking";

/** Active generator composer mounted in 1:1 screen pixel space, anchored beneath its world-space frame. */
const store = useCanvasGeneratorStore();
const { refused } = useReferencePicking();
</script>

<template>
  <Transition name="generator-hud">
    <SpaceCanvasGeneratorComposer
      v-if="store.active && !store.active.submission"
      :key="store.active.id"
      :generator="store.active"
      :refused="refused"
    />
  </Transition>
</template>

<style scoped>
/* Opacity-only transition: avoids temporary transform layers that cause WebKit subpixel jitter. */
.generator-hud-enter-active {
  transition: opacity 120ms var(--ease-standard);
}
.generator-hud-leave-active {
  transition: opacity 80ms var(--ease-standard);
}
.generator-hud-enter-from,
.generator-hud-leave-to {
  opacity: 0;
}
</style>

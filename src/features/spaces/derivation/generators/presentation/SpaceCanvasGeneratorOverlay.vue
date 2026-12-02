<script setup lang="ts">
import { useCanvasGeneratorStore } from "../generator-store";
import SpaceCanvasGeneratorComposer from "./SpaceCanvasGeneratorComposer.vue";
import { useReferencePicking } from "./use-reference-picking";

/** Active generator composer mounted in 1:1 screen pixel space, anchored beneath its world-space frame. */
const store = useCanvasGeneratorStore();
const { refused } = useReferencePicking();
</script>

<template>
  <SpaceCanvasGeneratorComposer
    v-if="store.active && !store.active.submission"
    :key="store.active.id"
    :generator="store.active"
    :refused="refused"
  />
</template>

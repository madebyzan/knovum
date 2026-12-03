<script setup lang="ts">
import { useCanvasGeneratorStore } from "../generator-store";
import SpaceCanvasGeneratorFrame from "./SpaceCanvasGeneratorFrame.vue";

/** The generator frames of the open Space, drawn in world space so they pan and zoom with canvas nodes. */
const store = useCanvasGeneratorStore();
</script>

<template>
  <SpaceCanvasGeneratorFrame
    v-for="generator in store.generators"
    :key="generator.id"
    :generator="generator"
    :active="store.active?.id === generator.id"
  />
</template>

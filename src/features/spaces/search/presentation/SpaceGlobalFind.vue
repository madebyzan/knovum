<script setup lang="ts">
import SpaceSearchWorkbench from "./SpaceSearchWorkbench.vue";

const open = defineModel<boolean>("open", { required: true });
</script>

<template>
  <SpaceSearchWorkbench v-model:open="open" initial-scope="global" />
</template>

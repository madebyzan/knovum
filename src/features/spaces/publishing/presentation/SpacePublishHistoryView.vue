<script setup lang="ts">
import SpacePublishingCenter from "./SpacePublishingCenter.vue";

defineProps<{
  spaceId: string;
}>();

const emit = defineEmits<{
  revealNode: [spaceId: string, nodeId: string];
  repurpose: [spaceId: string, nodeIds: string[]];
}>();
</script>

<template>
  <SpacePublishingCenter
    :locked-space-id="spaceId"
    embedded
    @reveal-node="(s, n) => emit('revealNode', s, n)"
    @repurpose="(s, ids) => emit('repurpose', s, ids)"
  />
</template>

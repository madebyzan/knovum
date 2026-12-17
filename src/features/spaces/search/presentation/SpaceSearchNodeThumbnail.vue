<script setup lang="ts">
import { computed, shallowRef, watch } from "vue";

import { nodeIcon } from "../../canvas/host/presentation/node-icon";

const props = defineProps<{
  nodeKind: string;
  src?: string | undefined;
}>();

const imageFailed = shallowRef(false);

watch(
  () => props.src,
  () => {
    imageFailed.value = false;
  },
);

const showImage = computed(() => Boolean(props.src) && !imageFailed.value);
</script>

<template>
  <span
    class="grid size-9 shrink-0 place-items-center overflow-hidden rounded-lg text-fg-secondary"
    :class="
      showImage
        ? 'bg-surface-muted ring-1 ring-stroke-default ring-inset'
        : 'bg-surface-control/80 ring-1 ring-stroke-divider ring-inset'
    "
  >
    <img
      v-if="showImage"
      :src="src"
      alt=""
      loading="lazy"
      class="size-full object-cover"
      @error="imageFailed = true"
    />
    <component :is="nodeIcon(nodeKind)" v-else class="size-4" />
  </span>
</template>

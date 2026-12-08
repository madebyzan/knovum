<script setup lang="ts">
import { computed } from "vue";

import { toDesktopAssetUrl as convertFileSrc } from "../../../../../foundation/desktop/asset-url";

const props = defineProps<{ path: string; title: string }>();
const source = computed(() => convertFileSrc(props.path));
</script>

<template>
  <div class="h-full overflow-hidden bg-surface-canvas">
    <img
      :src="source"
      :alt="title"
      class="block size-full object-contain"
      draggable="false"
      loading="lazy"
      decoding="async"
    />
  </div>
</template>

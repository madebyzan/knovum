<script setup lang="ts">
import { computed } from "vue";

import { toDesktopAssetUrl as convertFileSrc } from "../../../../../foundation/desktop/asset-url";
import SpacePreviewImage from "./SpacePreviewImage.vue";

const props = defineProps<{ path: string; title: string }>();
const source = computed(() => convertFileSrc(props.path));
</script>

<template>
  <SpacePreviewImage :src="source" :alt="title" fit="contain" loaded-surface="canvas" />
</template>

<script setup lang="ts">
import type { ImageGroupLayout } from "../../../../shared/rich-content/image-group-layout";

type ImageLayoutIconKind = ImageGroupLayout | "merge" | "align-top" | "align-center";

defineProps<{ kind: ImageLayoutIconKind }>();
</script>

<template>
  <svg
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    stroke-width="1.4"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <template v-if="kind === 'auto'">
      <rect x="2" y="2.5" width="5.5" height="11" rx="1.2" />
      <rect x="9.5" y="2.5" width="4.5" height="4.5" rx="1.1" />
      <rect x="9.5" y="9" width="4.5" height="4.5" rx="1.1" />
    </template>

    <template v-else-if="kind === 'gallery'">
      <rect x="2" y="2" width="5" height="5" rx="1.1" />
      <rect x="9" y="2" width="5" height="5" rx="1.1" />
      <rect x="2" y="9" width="5" height="5" rx="1.1" />
      <rect x="9" y="9" width="5" height="5" rx="1.1" />
    </template>

    <template v-else-if="kind === 'compare'">
      <rect x="2" y="2.5" width="12" height="11" rx="1.5" />
      <line x1="8" y1="1.5" x2="8" y2="14.5" />
      <path d="M5.5 6.5 4 8l1.5 1.5" />
      <path d="M10.5 6.5 12 8l-1.5 1.5" />
    </template>

    <template v-else-if="kind === 'masonry'">
      <rect x="2" y="2" width="5" height="7" rx="1.1" />
      <rect x="2" y="11" width="5" height="3" rx="1" />
      <rect x="9" y="2" width="5" height="4" rx="1" />
      <rect x="9" y="8" width="5" height="6" rx="1.1" />
    </template>

    <template v-else-if="kind === 'cards'">
      <rect x="1.75" y="2.25" width="5.25" height="6.25" rx="1" />
      <line x1="2.25" y1="11" x2="6.5" y2="11" />
      <line x1="2.25" y1="13.25" x2="5.25" y2="13.25" />
      <rect x="9" y="2.25" width="5.25" height="6.25" rx="1" />
      <line x1="9.5" y1="11" x2="13.75" y2="11" />
      <line x1="9.5" y1="13.25" x2="12.5" y2="13.25" />
    </template>

    <template v-else-if="kind === 'media-left'">
      <rect x="1.75" y="3" width="5.5" height="10" rx="1.2" />
      <line x1="9.5" y1="4.75" x2="14.25" y2="4.75" />
      <line x1="9.5" y1="8" x2="14.25" y2="8" />
      <line x1="9.5" y1="11.25" x2="12.75" y2="11.25" />
    </template>

    <template v-else-if="kind === 'media-right'">
      <line x1="1.75" y1="4.75" x2="6.5" y2="4.75" />
      <line x1="1.75" y1="8" x2="6.5" y2="8" />
      <line x1="1.75" y1="11.25" x2="5" y2="11.25" />
      <rect x="8.75" y="3" width="5.5" height="10" rx="1.2" />
    </template>

    <template v-else-if="kind === 'stack'">
      <rect x="2" y="2.25" width="12" height="4.75" rx="1.2" />
      <rect x="2" y="9" width="12" height="4.75" rx="1.2" />
    </template>

    <template v-else-if="kind === 'align-top'">
      <line x1="2" y1="2.5" x2="14" y2="2.5" />
      <rect x="2.75" y="5" width="4.5" height="8.5" rx="1" />
      <rect x="8.75" y="5" width="4.5" height="5" rx="1" />
    </template>

    <template v-else-if="kind === 'align-center'">
      <line x1="1.75" y1="8" x2="3.25" y2="8" />
      <line x1="12.75" y1="8" x2="14.25" y2="8" />
      <rect x="3.5" y="3" width="4" height="10" rx="1" />
      <rect x="8.5" y="5" width="4" height="6" rx="1" />
    </template>

    <template v-else>
      <rect x="2" y="2" width="4.75" height="4.75" rx="1.1" />
      <rect x="9.25" y="2" width="4.75" height="4.75" rx="1.1" />
      <rect x="2" y="9.25" width="4.75" height="4.75" rx="1.1" />
      <rect x="9.25" y="9.25" width="4.75" height="4.75" rx="1.1" />
    </template>
  </svg>
</template>

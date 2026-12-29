<script setup lang="ts">
import { computed, shallowRef, watch } from "vue";

import { toDesktopAssetUrl } from "../../../../../foundation/desktop/asset-url";
import type { StagedPublishAsset } from "../../../../../shared/contracts/generated/spaces/StagedPublishAsset";

const LANDSCAPE_COVER_MIN_RATIO = 1.25;

const props = withDefaults(
  defineProps<{
    asset: StagedPublishAsset;
    aspectClass?: string;
    containMaxHeightClass?: string;
    frameClass?: string;
  }>(),
  {
    aspectClass: "aspect-video",
    containMaxHeightClass: "max-h-64",
    frameClass: "rounded-xl border border-stroke-divider/60",
  },
);

const measuredRatio = shallowRef<number | null>(null);

watch(
  () => props.asset.assetId,
  () => {
    measuredRatio.value = null;
  },
);

const naturalRatio = computed(() => {
  if (measuredRatio.value) return measuredRatio.value;
  const { width, height } = props.asset;
  return width && height && height > 0 ? width / height : null;
});

/**
 * Wide landscape photos fill the article cover banner edge-to-edge; portrait images,
 * square cutouts, and rasterized diagrams stay intact via `object-contain` so heads
 * or diagram labels are never sliced off.
 */
const useContain = computed(
  () =>
    props.asset.kind === "rendered_card" ||
    (naturalRatio.value !== null && naturalRatio.value < LANDSCAPE_COVER_MIN_RATIO),
);

function handleImageLoad(event: Event) {
  const img = event.target as HTMLImageElement | null;
  if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
    measuredRatio.value = img.naturalWidth / img.naturalHeight;
  }
}
</script>

<template>
  <div
    class="overflow-hidden"
    :class="[
      frameClass,
      useContain ? 'flex items-center justify-center bg-surface-muted/50 p-2' : 'bg-surface-muted',
    ]"
  >
    <img
      :src="toDesktopAssetUrl(asset.assetPath)"
      :alt="asset.fileName"
      class="w-full"
      :class="useContain ? `${containMaxHeightClass} object-contain` : `${aspectClass} object-cover`"
      @load="handleImageLoad"
    />
  </div>
</template>

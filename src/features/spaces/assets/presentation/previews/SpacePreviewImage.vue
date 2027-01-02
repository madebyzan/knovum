<script setup lang="ts">
import { shallowRef, useTemplateRef, watch } from "vue";

import UiSkeleton from "../../../../../shared/ui/UiSkeleton.vue";
import { useDelayedLoading } from "../../../../../shared/ui/use-delayed-loading";

const SKELETON_REVEAL_DELAY_MS = 120;

const props = withDefaults(
  defineProps<{
    src: string;
    alt?: string;
    fit?: "cover" | "contain";
    loadedSurface?: "transparent" | "canvas";
  }>(),
  { alt: "", fit: "cover", loadedSurface: "transparent" },
);

const imgElement = useTemplateRef<HTMLImageElement>("imgElement");
const loadState = shallowRef<"loading" | "loaded" | "failed">("loading");
const instantReveal = shallowRef(false);
const skeletonVisible = useDelayedLoading(() => loadState.value === "loading", {
  delayMs: SKELETON_REVEAL_DELAY_MS,
});

function markReady(element: HTMLImageElement, { immediate = false }: { immediate?: boolean } = {}) {
  if (element.naturalWidth <= 0 || element.naturalHeight <= 0) {
    loadState.value = "failed";
    return;
  }
  if (immediate) instantReveal.value = true;
  loadState.value = "loaded";
}

function handleLoad(event: Event) {
  if (event.target instanceof HTMLImageElement) markReady(event.target);
}

function handleError() {
  loadState.value = "failed";
}

watch(
  () => props.src,
  () => {
    instantReveal.value = false;
    loadState.value = "loading";
  },
  { flush: "sync", immediate: true },
);

watch(
  [() => props.src, imgElement],
  ([, element]) => {
    if (element && element.complete && element.naturalWidth > 0) markReady(element, { immediate: true });
  },
  { flush: "post", immediate: true },
);
</script>

<template>
  <div
    class="relative size-full overflow-hidden"
    :class="
      loadState === 'loaded'
        ? loadedSurface === 'canvas'
          ? 'bg-surface-canvas'
          : undefined
        : skeletonVisible
          ? 'bg-surface-skeleton'
          : undefined
    "
  >
    <Transition name="ui-fade">
      <UiSkeleton
        v-if="loadState === 'loading' && skeletonVisible"
        class="pointer-events-none absolute inset-0 rounded-none"
      />
    </Transition>
    <img
      ref="imgElement"
      :src="src"
      :alt="alt"
      draggable="false"
      decoding="async"
      class="pointer-events-none block size-full object-center"
      :class="[
        fit === 'cover' ? 'object-cover' : 'object-contain',
        !instantReveal && 'transition-opacity duration-160 ease-standard motion-reduce:transition-none',
        loadState === 'loaded' ? 'opacity-100' : 'opacity-0',
      ]"
      @load="handleLoad"
      @error="handleError"
    />
  </div>
</template>

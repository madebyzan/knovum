<script setup lang="ts">
import { useTimeoutFn } from "@vueuse/core";
import { shallowRef, useTemplateRef, watch } from "vue";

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
const skeletonVisible = shallowRef(false);
const skeletonTimer = useTimeoutFn(
  () => {
    if (loadState.value === "loading") skeletonVisible.value = true;
  },
  SKELETON_REVEAL_DELAY_MS,
  { immediate: false },
);

function markReady(element: HTMLImageElement, { immediate = false }: { immediate?: boolean } = {}) {
  skeletonTimer.stop();
  skeletonVisible.value = false;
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
  skeletonTimer.stop();
  skeletonVisible.value = false;
  loadState.value = "failed";
}

watch(
  () => props.src,
  () => {
    instantReveal.value = false;
    skeletonVisible.value = false;
    loadState.value = "loading";
    skeletonTimer.start();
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
    <Transition
      leave-active-class="transition-opacity duration-180 ease-out motion-reduce:transition-none"
      leave-to-class="opacity-0"
    >
      <span
        v-if="loadState === 'loading' && skeletonVisible"
        class="pointer-events-none absolute inset-0 overflow-hidden"
        aria-hidden="true"
      >
        <i class="preview-image-sheen" />
      </span>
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
        !instantReveal && 'transition-opacity duration-180 ease-out motion-reduce:transition-none',
        loadState === 'loaded' ? 'opacity-100' : 'opacity-0',
      ]"
      @load="handleLoad"
      @error="handleError"
    />
  </div>
</template>

<style scoped>
.preview-image-sheen {
  position: absolute;
  top: 0;
  bottom: 0;
  left: -50%;
  width: 200%;
  background-image: linear-gradient(
    112deg,
    transparent 28%,
    var(--knovum-shimmer-sheen) 45%,
    var(--knovum-work-sheen) 50%,
    var(--knovum-shimmer-sheen) 55%,
    transparent 72%
  );
  transform: translateX(-50%);
  animation: preview-image-sheen-sweep 1.5s cubic-bezier(0.4, 0, 0.2, 1) -0.25s infinite;
  will-change: transform;
}

@keyframes preview-image-sheen-sweep {
  0% {
    transform: translateX(-50%);
  }
  70%,
  100% {
    transform: translateX(50%);
  }
}

@media (prefers-reduced-motion: reduce) {
  .preview-image-sheen {
    display: none;
  }
}
</style>

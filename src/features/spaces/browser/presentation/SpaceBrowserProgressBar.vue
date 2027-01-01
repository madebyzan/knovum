<script setup lang="ts">
import { useIntervalFn, useRafFn, useTimeoutFn } from "@vueuse/core";
import { shallowRef, watch } from "vue";

const props = defineProps<{ loading: boolean }>();

const visible = shallowRef(false);
const fading = shallowRef(false);
const progress = shallowRef(0);

const initialAdvance = useRafFn(
  () => {
    if (props.loading) progress.value = 0.34;
  },
  { immediate: false, once: true },
);

const trickle = useIntervalFn(
  () => {
    progress.value = Math.min(0.9, progress.value + (0.92 - progress.value) * 0.18);
  },
  320,
  { immediate: false },
);

const fadeTimer = useTimeoutFn(
  () => {
    fading.value = true;
    resetTimer.start();
  },
  160,
  { immediate: false },
);

const resetTimer = useTimeoutFn(
  () => {
    visible.value = false;
    fading.value = false;
    progress.value = 0;
  },
  220,
  { immediate: false },
);

function startLoading() {
  fadeTimer.stop();
  resetTimer.stop();
  initialAdvance.pause();
  fading.value = false;
  visible.value = true;
  progress.value = 0.08;
  initialAdvance.resume();
  trickle.resume();
}

function finishLoading() {
  initialAdvance.pause();
  trickle.pause();
  if (!visible.value) return;
  progress.value = 1;
  fadeTimer.start();
}

watch(
  () => props.loading,
  (isLoading) => {
    if (isLoading) startLoading();
    else finishLoading();
  },
  { immediate: true },
);
</script>

<template>
  <div
    v-if="visible"
    aria-hidden="true"
    class="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 overflow-hidden transition-opacity duration-200 ease-standard"
    :class="fading ? 'opacity-0' : 'opacity-100'"
  >
    <div
      class="h-full w-full origin-left bg-fg-accent transition-transform duration-280 ease-out"
      :style="{ transform: `scaleX(${progress})` }"
    />
  </div>
</template>

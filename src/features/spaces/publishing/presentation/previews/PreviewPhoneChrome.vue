<script setup lang="ts">
import { computed } from "vue";

const props = withDefaults(
  defineProps<{
    widthClass?: string;
    variant?: "light" | "dark";
  }>(),
  {
    widthClass: "w-[356px]",
    variant: "light",
  },
);

const surfaceClass = computed(() =>
  props.variant === "dark" ? "bg-surface-stage text-fg-on-image" : "bg-surface-document text-fg-primary",
);

const islandClass = computed(() => (props.variant === "dark" ? "bg-black ring-1 ring-white/15" : "bg-black"));
const homeBarClass = computed(() => (props.variant === "dark" ? "bg-fg-on-image/70" : "bg-fg-primary/70"));
</script>

<template>
  <div
    class="mx-auto flex h-[648px] max-w-full flex-col overflow-hidden rounded-[44px] border-[4px] border-fg-primary/14 shadow-dialog ring-1 ring-stroke-divider"
    :class="[widthClass, surfaceClass]"
  >
    <div
      class="relative flex h-11 shrink-0 items-center justify-between px-7 pt-1.5 text-[12px] font-semibold tracking-tight select-none"
    >
      <span class="tabular-nums">9:41</span>
      <span
        aria-hidden="true"
        class="pointer-events-none absolute top-2.5 left-1/2 h-[22px] w-[88px] -translate-x-1/2 rounded-full"
        :class="islandClass"
      />
      <div class="flex items-center gap-1.5 opacity-90" aria-hidden="true">
        <svg class="h-2.5 w-3.5" viewBox="0 0 16 12" fill="currentColor">
          <rect x="0.5" y="7.5" width="2.4" height="4" rx="0.6" />
          <rect x="4.5" y="5.5" width="2.4" height="6" rx="0.6" />
          <rect x="8.5" y="3" width="2.4" height="8.5" rx="0.6" />
          <rect x="12.5" y="0.5" width="2.4" height="11" rx="0.6" />
        </svg>
        <svg class="h-2.5 w-3.5" viewBox="0 0 16 12" fill="currentColor">
          <path
            d="M8 9.2a1.4 1.4 0 1 1 0 2.8 1.4 1.4 0 0 1 0-2.8zm0-3.3c1.9 0 3.6.7 4.9 1.9l-1.2 1.2A5.2 5.2 0 0 0 8 7.6c-1.4 0-2.7.5-3.7 1.4L3.1 7.8A6.9 6.9 0 0 1 8 5.9zm0-3.4c2.8 0 5.4 1.1 7.3 2.9l-1.2 1.2A8.6 8.6 0 0 0 8 4.2c-2.4 0-4.5.9-6.1 2.4L.7 5.4A10.3 10.3 0 0 1 8 2.5z"
          />
        </svg>
        <svg class="h-3 w-5.5" viewBox="0 0 25 12" fill="none">
          <rect
            x="0.75"
            y="1.25"
            width="20.5"
            height="9.5"
            rx="2.6"
            stroke="currentColor"
            stroke-width="1.2"
            opacity="0.45"
          />
          <rect x="2.4" y="2.9" width="16.2" height="6.2" rx="1.4" fill="currentColor" />
          <path
            d="M22.5 4.2v3.6c.75-.3 1.25-1 1.25-1.8s-.5-1.5-1.25-1.8z"
            fill="currentColor"
            opacity="0.5"
          />
        </svg>
      </div>
    </div>

    <slot />

    <div class="flex h-5 shrink-0 items-center justify-center">
      <span class="h-1 w-28 rounded-full" :class="homeBarClass" aria-hidden="true" />
    </div>
  </div>
</template>

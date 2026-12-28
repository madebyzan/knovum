<script setup lang="ts">
import { computed, shallowRef, watch } from "vue";

import { resolveHttpUrl } from "./cloud-presentation";

const props = withDefaults(
  defineProps<{
    name: string;
    email?: string | undefined;
    image?: string | null | undefined;
    size?: "sm" | "md" | "lg" | undefined;
  }>(),
  {
    email: undefined,
    image: null,
    size: "md",
  },
);

const imageFailed = shallowRef(false);
watch(
  () => props.image,
  () => {
    imageFailed.value = false;
  },
);

const resolvedImage = computed(() => (imageFailed.value ? null : resolveHttpUrl(props.image)));

const initials = computed(() => {
  const source = (props.name || props.email || "").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0]![0]}${parts[1]![0]}`.toUpperCase();
  return source.slice(0, 2).toUpperCase() || "K";
});

const sizeClass = computed(() => {
  if (props.size === "sm") return "size-6 text-caption-sm";
  if (props.size === "lg") return "size-10 text-body-lg";
  return "size-9 text-label";
});
</script>

<template>
  <img
    v-if="resolvedImage"
    :src="resolvedImage"
    :alt="name || email || 'Knovum'"
    referrerpolicy="no-referrer"
    :class="['shrink-0 rounded-full border border-stroke-default object-cover', sizeClass]"
    @error="imageFailed = true"
  />
  <span
    v-else
    aria-hidden="true"
    :class="[
      'flex shrink-0 items-center justify-center rounded-full border border-stroke-default bg-surface-control font-semibold text-fg-secondary select-none',
      sizeClass,
    ]"
  >
    {{ initials }}
  </span>
</template>

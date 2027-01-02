<script setup lang="ts">
import { CircleAlert, CircleCheck, Info, LoaderCircle, TriangleAlert, X } from "@lucide/vue";
import { Toaster } from "vue-sonner";

// oxlint-disable-next-line import/no-unassigned-import
import "vue-sonner/style.css";
// oxlint-disable-next-line import/no-unassigned-import
import "./toast.css";

defineProps<{
  theme: "light" | "dark" | "system";
}>();
</script>

<template>
  <Toaster
    class="knovum-toaster"
    :theme="theme"
    position="top-right"
    close-button-position="top-right"
    :offset="{ top: 48, right: 16 }"
    :gap="8"
    :visible-toasts="4"
    :style="{ '--width': '328px' }"
    close-button
  >
    <template #success-icon>
      <CircleCheck class="size-4 text-fg-success" :stroke-width="1.6" />
    </template>
    <template #error-icon>
      <CircleAlert class="size-4 text-fg-danger" :stroke-width="1.6" />
    </template>
    <template #warning-icon>
      <TriangleAlert class="size-4 text-fg-warning" :stroke-width="1.6" />
    </template>
    <template #info-icon>
      <Info class="size-4 text-fg-accent" :stroke-width="1.6" />
    </template>
    <template #loading-icon>
      <LoaderCircle class="size-4 animate-spin text-fg-secondary" :stroke-width="1.6" />
    </template>
    <template #close-icon>
      <X class="size-3" :stroke-width="1.75" />
    </template>
  </Toaster>
</template>

<script setup lang="ts">
import { Server } from "@lucide/vue";
import { ref, watch } from "vue";

import type { ProviderDescriptor } from "../../../../../shared/contracts/generated/ai/ProviderDescriptor";

const props = withDefaults(
  defineProps<{
    provider: Pick<ProviderDescriptor, "logoUrl" | "logoMonochrome">;
    size?: "sm" | "md";
  }>(),
  { size: "sm" },
);

const failed = ref(false);
watch(
  () => props.provider.logoUrl,
  () => {
    failed.value = false;
  },
);
</script>

<template>
  <img
    v-if="provider.logoUrl && !failed"
    :src="provider.logoUrl"
    alt=""
    class="shrink-0 object-contain"
    :class="[size === 'md' ? 'size-5' : 'size-4', provider.logoMonochrome && 'dark:invert']"
    @error="failed = true"
  />
  <Server
    v-else
    class="shrink-0"
    :class="size === 'md' ? 'size-5 text-fg-secondary' : 'size-4 text-fg-tertiary'"
  />
</template>

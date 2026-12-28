<script setup lang="ts">
import { computed, inject, provide } from "vue";

import { overlayScopeVisibleKey } from "../../shared/contracts/overlay-scope-visibility";

const props = defineProps<{ active: boolean }>();
const parent = inject(overlayScopeVisibleKey, undefined);

provide(
  overlayScopeVisibleKey,
  computed(() => (parent?.value ?? true) && props.active),
);
</script>

<template>
  <slot />
</template>

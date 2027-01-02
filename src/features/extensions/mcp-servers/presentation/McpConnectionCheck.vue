<script setup lang="ts">
import { RefreshCw } from "@lucide/vue";

import UiButton from "../../../../shared/ui/UiButton.vue";

defineProps<{ disabled: boolean; checking: boolean }>();
const emit = defineEmits<{ check: [] }>();
</script>

<template>
  <UiButton
    :disabled="disabled"
    data-testid="check-mcp-connection"
    size="sm"
    variant="secondary"
    @click="emit('check')"
  >
    <RefreshCw class="size-3.5" :class="checking && 'animate-spin'" />
    <span>{{ $t("extensions.connections.check") }}</span>
  </UiButton>
</template>

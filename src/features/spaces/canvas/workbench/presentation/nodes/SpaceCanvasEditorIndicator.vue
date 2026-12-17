<script setup lang="ts">
import { PencilLine } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { useSpaceStore } from "../../../../session/space-store";
import { useCanvasSpaceContext } from "../canvas-space-context";

const props = defineProps<{ nodeId: string }>();
const store = useSpaceStore();
const canvasSpace = useCanvasSpaceContext();
const { t } = useI18n();
const opened = computed(() =>
  store.editorTabs.some((tab) => tab.spaceId === canvasSpace.spaceId.value && tab.nodeId === props.nodeId),
);
</script>

<template>
  <span
    v-if="opened"
    class="inline-flex items-center justify-center"
    role="status"
    :title="t('spaces.editor.tabs.opened')"
    :aria-label="t('spaces.editor.tabs.opened')"
  >
    <PencilLine class="size-3.5 text-fg-accent" :stroke-width="1.65" />
  </span>
</template>

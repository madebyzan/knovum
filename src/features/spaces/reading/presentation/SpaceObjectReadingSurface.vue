<script setup lang="ts">
import { inject } from "vue";

import { SPACE_CAPABILITY_COMPONENTS_KEY } from "../../canvas/host/presentation/space-capability-components";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";

defineProps<{ node: SpaceCanvasNode }>();
const capabilities = inject(SPACE_CAPABILITY_COMPONENTS_KEY, {});
</script>

<template>
  <component
    :is="capabilities.KnowledgeObjectReadingSurface"
    v-if="capabilities.KnowledgeObjectReadingSurface && node.data.kind === 'object'"
    :node="node"
  />
</template>

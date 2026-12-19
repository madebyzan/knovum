<script setup lang="ts">
import { CircleAlert, Clock3 } from "@lucide/vue";
import { toRef } from "vue";

import SpaceCanvasWorkEffect from "../../../canvas/host/presentation/nodes/SpaceCanvasWorkEffect.vue";
import type { SpaceNodePayload } from "../../../model/nodes/node-payload";
import SpaceCanvasEditorIndicator from "./SpaceCanvasEditorIndicator.vue";
import { useCanvasNodeStatus } from "./use-canvas-node-status";

const props = defineProps<{ id: string; data: SpaceNodePayload }>();
const { enrichment, enrichmentLabel, work, workLabel } = useCanvasNodeStatus(
  toRef(props, "id"),
  toRef(props, "data"),
);
</script>

<template>
  <SpaceCanvasEditorIndicator :node-id="id" />
  <span
    v-if="enrichment"
    class="inline-flex items-center justify-center"
    :title="enrichmentLabel"
    :aria-label="enrichmentLabel"
    role="status"
  >
    <CircleAlert v-if="enrichment.status === 'failed'" class="size-3 text-fg-danger" :stroke-width="1.65" />
    <CircleAlert
      v-else-if="enrichment.status === 'awaiting_configuration'"
      class="size-3 text-fg-warning"
      :stroke-width="1.65"
    />
    <Clock3
      v-else-if="enrichment.status === 'pending'"
      class="size-3 text-fg-tertiary"
      :stroke-width="1.65"
    />
    <SpaceCanvasWorkEffect v-else placement="inline" />
  </span>
  <span
    v-if="work?.surface === 'chrome'"
    class="inline-flex items-center justify-center"
    :title="workLabel"
    :aria-label="workLabel"
    role="status"
  >
    <CircleAlert v-if="work.phase === 'failed'" class="size-3 text-fg-danger" :stroke-width="1.65" />
    <SpaceCanvasWorkEffect v-else placement="inline" />
  </span>
  <span
    v-else-if="work?.surface === 'selection'"
    class="inline-flex items-center text-caption-sm text-fg-accent"
    role="status"
  >
    {{ workLabel }}
  </span>
</template>

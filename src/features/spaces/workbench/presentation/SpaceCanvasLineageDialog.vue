<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import UiDialog from "../../../../shared/ui/UiDialog.vue";
import UiTreeProjection from "../../../../shared/ui/UiTreeProjection.vue";
import { buildBidirectionalLineageProjection } from "../../model/tree-projection/lineage-projection";
import { useSpaceStore } from "../../session/space-store";

const open = defineModel<boolean>("open", { required: true });

const props = defineProps<{
  focusNodeId?: string | undefined;
}>();

const emit = defineEmits<{
  focusNode: [nodeId: string];
}>();

const store = useSpaceStore();
const { t } = useI18n();

const lineage = computed(() =>
  props.focusNodeId
    ? buildBidirectionalLineageProjection(props.focusNodeId, store.nodes, store.relations, {
        maxDepth: 3,
        contestedBadge: t("spaces.treeProjection.badges.contested"),
      })
    : undefined,
);

const hasConnections = computed(() =>
  Boolean(lineage.value && (lineage.value.leftBranches.length || lineage.value.rightBranches.length)),
);

function selectNode(nodeId: string) {
  if (!props.focusNodeId || nodeId === props.focusNodeId) return;
  open.value = false;
  emit("focusNode", nodeId);
}
</script>

<template>
  <UiDialog
    v-model:open="open"
    size="wide"
    class="max-w-4xl"
    :title="t('spaces.treeProjection.lineage.title')"
    :description="t('spaces.treeProjection.lineage.description')"
  >
    <div data-testid="canvas-lineage-dialog" class="flex h-[540px] min-h-0 flex-col">
      <div
        v-if="!lineage || !hasConnections"
        class="flex flex-1 items-center justify-center text-caption text-fg-tertiary"
      >
        {{ t("spaces.treeProjection.lineage.empty") }}
      </div>
      <UiTreeProjection
        v-else
        :center="lineage.center"
        :left-branches="lineage.leftBranches"
        :right-branches="lineage.rightBranches"
        :selected-id="focusNodeId"
        :zoom-in-label="t('spaces.canvas.zoom.in')"
        :zoom-out-label="t('spaces.canvas.zoom.out')"
        :reset-zoom-label="t('spaces.canvas.shortcuts.zoomReset')"
        @select="selectNode"
        @activate="selectNode"
      />
    </div>
  </UiDialog>
</template>

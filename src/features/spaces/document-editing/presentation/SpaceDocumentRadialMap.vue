<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import type { WikiLinkBacklink } from "../../../../shared/contracts/generated/spaces/WikiLinkBacklink";
import UiDialog from "../../../../shared/ui/UiDialog.vue";
import UiTreeProjection from "../../../../shared/ui/UiTreeProjection.vue";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import { buildLocalWikilinkRadialProjection } from "../../model/tree-projection/lineage-projection";
import { useSpaceStore } from "../../session/space-store";

const open = defineModel<boolean>("open", { required: true });

const props = defineProps<{
  node: SpaceCanvasNode;
  markdown: string;
  backlinks: readonly WikiLinkBacklink[];
  unresolvedBacklinks: readonly WikiLinkBacklink[];
}>();

const emit = defineEmits<{
  navigate: [nodeId: string];
}>();

const store = useSpaceStore();
const { t } = useI18n();

const radial = computed(() =>
  buildLocalWikilinkRadialProjection({
    focusNode: props.node,
    markdown: props.markdown,
    nodes: store.nodes,
    backlinks: props.backlinks,
    unresolvedBacklinks: props.unresolvedBacklinks,
    relations: store.relations,
    labels: {
      backlinkEdge: t("spaces.treeProjection.radial.incomingEdge"),
      outgoingLinkEdge: t("spaces.treeProjection.radial.outgoingEdge"),
      unresolvedBadge: t("spaces.treeProjection.radial.unresolvedBadge"),
      contestedBadge: t("spaces.treeProjection.badges.contested"),
    },
  }),
);

const hasLinks = computed(
  () => radial.value.leftBranches.length > 0 || radial.value.rightBranches.length > 0,
);

function handleSelectNode(nodeId: string) {
  if (nodeId === props.node.id || nodeId.startsWith("unresolved:")) return;
  open.value = false;
  emit("navigate", nodeId);
}
</script>

<template>
  <UiDialog
    v-model:open="open"
    size="wide"
    class="max-w-4xl"
    :title="t('spaces.treeProjection.radial.title')"
    :description="t('spaces.treeProjection.radial.description')"
  >
    <div data-testid="document-radial-map" class="flex h-[520px] min-h-0 flex-col">
      <div v-if="!hasLinks" class="flex flex-1 items-center justify-center text-caption text-fg-tertiary">
        {{ t("spaces.treeProjection.radial.empty") }}
      </div>
      <UiTreeProjection
        v-else
        :center="radial.center"
        :left-branches="radial.leftBranches"
        :right-branches="radial.rightBranches"
        :selected-id="node.id"
        :zoom-in-label="t('spaces.canvas.zoom.in')"
        :zoom-out-label="t('spaces.canvas.zoom.out')"
        :reset-zoom-label="t('spaces.canvas.shortcuts.zoomReset')"
        @select="handleSelectNode"
        @activate="handleSelectNode"
      />
    </div>
  </UiDialog>
</template>

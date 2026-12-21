<script setup lang="ts">
import type { Editor } from "@tiptap/vue-3";
import { computed, nextTick, shallowRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { getErrorMessage } from "../../../../../foundation/errors/error-format";
import { cleanSerializedMarkdown } from "../../../assets/markdown-document";
import { unescapeCitationMarkers } from "../../../model/knowledge/citation-markers";
import type { GroundedCitation } from "../../../model/knowledge/schema/grounded-citation";
import {
  deleteMindMapBranch,
  insertMindMapChildBranch,
  insertMindMapSiblingBranch,
  moveMindMapBranch,
  renameMindMapBranch,
} from "../../../model/mind-map/markdown-mind-map-mutations";
import {
  collectCollapsedIdsAtDepth,
  collectOverviewCollapsedIds,
  findMindMapBranch,
  parseMarkdownToMindMap,
  serializeMarkdownMindMap,
} from "../../../model/mind-map/markdown-mind-map-parser";
import {
  MIND_MAP_ROOT_ID,
  type MindMapDocument,
  type MindMapDropPosition,
  type MindMapLayoutMode,
} from "../../../model/mind-map/mind-map-document";
import { computeMindMapLayout } from "../../../model/mind-map/mind-map-layout";
import { useSpaceStore } from "../../../session/space-store";
import { exportMindMapToSvgFile, extractMindMapBranchToCanvas } from "./mind-map-document-actions";
import { mindMapBranchColor } from "./mind-map-theme";
import SpaceMindMapBranchPeek from "./SpaceMindMapBranchPeek.vue";
import SpaceMindMapHud from "./SpaceMindMapHud.vue";
import SpaceMindMapNode from "./SpaceMindMapNode.vue";
import { useMindMapCamera } from "./use-mind-map-camera";
import { useMindMapInteraction } from "./use-mind-map-interaction";

const props = defineProps<{
  editor: Editor | undefined;
  title: string;
  nodeId: string;
  readOnly: boolean;
  citations: readonly GroundedCitation[];
}>();

const emit = defineEmits<{
  switchToDocument: [headingIndex?: number];
  persist: [];
}>();

const store = useSpaceStore();
const { t } = useI18n();
const viewportEl = useTemplateRef<HTMLElement>("viewportEl");
const selectedId = shallowRef<string>(MIND_MAP_ROOT_ID);
const layoutMode = shallowRef<MindMapLayoutMode>("mind-map");
const extracting = shallowRef(false);
const revision = shallowRef(0);
let initializedForNodeId: string | undefined;

const camera = useMindMapCamera(viewportEl);

function bumpRevision() {
  revision.value += 1;
}

function readLiveMarkdown(): string {
  if (!props.editor || props.editor.isDestroyed) return "";
  return cleanSerializedMarkdown(unescapeCitationMarkers(props.editor.getMarkdown()));
}

watch(
  () => props.editor,
  (instance, _previous, onCleanup) => {
    if (!instance) return;
    instance.on("update", bumpRevision);
    onCleanup(() => instance.off("update", bumpRevision));
  },
  { immediate: true },
);

const mindMapDoc = computed<MindMapDocument>(() => {
  void revision.value;
  return parseMarkdownToMindMap(props.title, readLiveMarkdown(), props.citations);
});

function applyMutation(nextDoc: MindMapDocument, nextSelectedId?: string) {
  if (props.readOnly || !props.editor || props.editor.isDestroyed) return;
  props.editor.commands.setContent(serializeMarkdownMindMap(nextDoc), { contentType: "markdown" });
  bumpRevision();
  if (nextSelectedId) selectedId.value = nextSelectedId;
  emit("persist");
}

function insertChild(parentId: string): string | undefined {
  const created = insertMindMapChildBranch(mindMapDoc.value, parentId, t("spaces.mindMap.newBranchTitle"));
  applyMutation(created.doc, created.branchId);
  return created.branchId;
}

function insertSibling(branchId: string): string | undefined {
  const created = insertMindMapSiblingBranch(mindMapDoc.value, branchId, t("spaces.mindMap.newBranchTitle"));
  applyMutation(created.doc, created.branchId);
  return created.branchId;
}

function jumpToNodeInDocument(nodeId: string) {
  const headingIndex =
    nodeId === MIND_MAP_ROOT_ID
      ? undefined
      : findMindMapBranch(mindMapDoc.value.branches, nodeId)?.headingIndex;
  emit("switchToDocument", headingIndex);
}

const interaction = useMindMapInteraction({
  isEditable: () => !props.readOnly,
  getNodes: () => layout.value.nodes,
  onSelect: (id) => {
    selectedId.value = id;
    const node = layout.value.nodes.find((entry) => entry.id === id);
    if (node) camera.ensureNodeVisible(node);
  },
  onActivate: jumpToNodeInDocument,
  onInsertChild: insertChild,
  onInsertSibling: insertSibling,
  onRename: ({ id, title }) => applyMutation(renameMindMapBranch(mindMapDoc.value, id, title), id),
  onRemove: (id) => applyMutation(deleteMindMapBranch(mindMapDoc.value, id), MIND_MAP_ROOT_ID),
  onMove: ({
    sourceId,
    targetId,
    position,
  }: {
    sourceId: string;
    targetId: string;
    position: MindMapDropPosition;
  }) => applyMutation(moveMindMapBranch(mindMapDoc.value, sourceId, targetId, position), sourceId),
});

const layout = computed(() =>
  computeMindMapLayout(mindMapDoc.value, {
    mode: layoutMode.value,
    collapsedIds: interaction.collapsedIds.value,
  }),
);

const selectedNode = computed(() => layout.value.nodes.find((node) => node.id === selectedId.value));
const canCollapseOverview = computed(() => collectCollapsedIdsAtDepth(mindMapDoc.value.branches, 2).size > 0);

watch(
  [() => props.nodeId, () => camera.viewportWidthPx.value > 0],
  ([nodeId, hasSize]) => {
    if (!hasSize || initializedForNodeId === nodeId) return;
    initializedForNodeId = nodeId;
    interaction.setCollapsedIds(collectOverviewCollapsedIds(mindMapDoc.value));
    void nextTick(() => camera.fitBounds(layout.value.bounds, false));
  },
  { immediate: true },
);

function toggleLayoutMode() {
  layoutMode.value = layoutMode.value === "mind-map" ? "logic-tree" : "mind-map";
  void nextTick(() => camera.fitBounds(layout.value.bounds, true));
}

function toggleOverviewDepth() {
  if (interaction.collapsedIds.value.size > 0) {
    interaction.setCollapsedIds(new Set());
  } else {
    interaction.setCollapsedIds(collectCollapsedIdsAtDepth(mindMapDoc.value.branches, 2));
  }
  void nextTick(() => camera.fitBounds(layout.value.bounds, true));
}

async function extractSelectedBranchToCanvas() {
  const branch = selectedNode.value?.branch;
  if (!branch || extracting.value) return;
  extracting.value = true;
  try {
    if (await extractMindMapBranchToCanvas(store, props.nodeId, branch)) {
      toast.success(t("spaces.mindMap.feedback.extractedBranch", { title: branch.title }));
    }
  } catch (caught) {
    toast.error(t("spaces.mindMap.feedback.extractFailed"), { description: getErrorMessage(caught) });
  } finally {
    extracting.value = false;
  }
}

async function exportSvg() {
  try {
    if (await exportMindMapToSvgFile(mindMapDoc.value.title, layout.value)) {
      toast.success(t("spaces.importExport.export.completed"));
    }
  } catch (caught) {
    toast.error(getErrorMessage(caught));
  }
}
</script>

<template>
  <div
    ref="viewportEl"
    data-testid="document-mind-map"
    class="mind-map-viewport relative flex min-h-0 flex-1 overflow-hidden bg-surface-canvas select-none"
    :class="camera.panning.value ? 'cursor-grabbing' : 'cursor-grab'"
    @wheel="camera.handleWheel"
    @pointerdown="camera.handlePointerDown"
    @pointermove="camera.handlePointerMove"
    @pointerup="camera.handlePointerUp"
    @pointercancel="camera.handlePointerUp"
    @click="selectedId = MIND_MAP_ROOT_ID"
  >
    <div
      data-testid="mind-map-stage"
      class="absolute top-0 left-0 origin-top-left will-change-transform"
      :class="camera.animated.value && 'transition-transform duration-200 ease-standard'"
      :style="camera.stageTransformStyle.value"
    >
      <svg
        class="pointer-events-none absolute top-0 left-0 overflow-visible"
        :width="layout.widthPx"
        :height="layout.heightPx"
      >
        <path
          v-for="edge in layout.edges"
          :key="edge.id"
          :d="edge.path"
          fill="none"
          :stroke="mindMapBranchColor(edge.colorIndex)"
          :stroke-opacity="edge.depth === 1 ? 0.65 : 0.42"
          :stroke-width="edge.depth === 1 ? 2 : 1.4"
          stroke-linecap="round"
        />
      </svg>

      <SpaceMindMapNode
        v-for="node in layout.nodes"
        :key="node.id"
        :node="node"
        :selected="selectedId === node.id"
        :editing="interaction.editingId.value === node.id"
        :editing-draft="interaction.editingDraft.value"
        :drop-position="
          interaction.dropTarget.value?.id === node.id ? interaction.dropTarget.value.position : undefined
        "
        @select="selectedId = node.id"
        @activate="jumpToNodeInDocument(node.id)"
        @start-edit="readOnly ? jumpToNodeInDocument(node.id) : interaction.beginRename(node)"
        @update:editing-draft="interaction.editingDraft.value = $event"
        @commit-edit="interaction.commitRename"
        @cancel-edit="interaction.cancelRename"
        @toggle-collapse="interaction.toggleCollapse(node.id)"
        @keydown="interaction.handleNodeKeydown($event, node, t('spaces.mindMap.newBranchTitle'))"
        @pointer-drag-start="interaction.startBranchDrag($event, node)"
      />
    </div>

    <SpaceMindMapBranchPeek
      v-if="selectedNode && (mindMapDoc.branches.length > 0 || !readOnly)"
      :node="selectedNode"
      :read-only="readOnly"
      :extracting="extracting"
      @insert-child="
        interaction.ensureExpanded(selectedNode.id);
        interaction.beginRenameById(insertChild(selectedNode.id) ?? '', t('spaces.mindMap.newBranchTitle'));
      "
      @insert-sibling="
        interaction.beginRenameById(insertSibling(selectedNode.id) ?? '', t('spaces.mindMap.newBranchTitle'))
      "
      @open-in-document="jumpToNodeInDocument(selectedNode.id)"
      @extract-to-canvas="void extractSelectedBranchToCanvas()"
      @remove="applyMutation(deleteMindMapBranch(mindMapDoc, selectedNode.id), MIND_MAP_ROOT_ID)"
    />

    <SpaceMindMapHud
      :layout-mode="layoutMode"
      :zoom-percent="camera.zoomPercent.value"
      :has-collapsed-branches="interaction.collapsedIds.value.size > 0"
      :can-collapse-overview="canCollapseOverview"
      @toggle-layout-mode="toggleLayoutMode"
      @toggle-overview-depth="toggleOverviewDepth"
      @zoom-out="camera.zoomByFactor(0.84)"
      @zoom-in="camera.zoomByFactor(1.18)"
      @fit-view="camera.fitBounds(layout.bounds, true)"
      @export-svg="void exportSvg()"
    />
  </div>
</template>

<style scoped>
.mind-map-viewport {
  background-image: radial-gradient(var(--color-stroke-default) 1px, transparent 1px);
  background-size: 20px 20px;
}
</style>

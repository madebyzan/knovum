<script setup lang="ts">
import { CornerDownRight, FileText, GitFork, Network, Plus, Trash2 } from "@lucide/vue";
import type { Editor } from "@tiptap/vue-3";
import { computed, shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import type { TreeDropPosition } from "../../../../shared/ui/tree-projection-geometry";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiTreeProjection from "../../../../shared/ui/UiTreeProjection.vue";
import { cleanSerializedMarkdown } from "../../assets/markdown-document";
import { createSpaceNode } from "../../canvas/core/node";
import { unescapeCitationMarkers } from "../../model/knowledge/citation-markers";
import type { GroundedCitation } from "../../model/knowledge/schema/grounded-citation";
import { markdownTreeToCanvasPlan } from "../../model/tree-projection/canvas-tree-codec";
import {
  deleteMarkdownBranch,
  insertMarkdownChildBranch,
  insertMarkdownSiblingBranch,
  moveMarkdownBranch,
  renameMarkdownBranch,
} from "../../model/tree-projection/markdown-tree-mutations";
import {
  markdownTreeToProjectionItem,
  parseMarkdownToTree,
  serializeMarkdownTree,
  type MarkdownTreeDocument,
} from "../../model/tree-projection/markdown-tree-parser";
import { useSpaceStore } from "../../session/space-store";

const props = defineProps<{
  editor: Editor | undefined;
  title: string;
  nodeId: string;
  readOnly: boolean;
  citations: readonly GroundedCitation[];
}>();

const emit = defineEmits<{
  switchToDocument: [headingIndex?: number];
  openRadialMap: [];
  persist: [];
}>();

const store = useSpaceStore();
const { t } = useI18n();
const selectedId = shallowRef<string>("__root__");
const exploding = shallowRef(false);
const revision = shallowRef(0);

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

const treeDocument = computed<MarkdownTreeDocument>(() => {
  void revision.value;
  return parseMarkdownToTree(props.title, readLiveMarkdown(), props.citations);
});

const projectionRoot = computed(() =>
  markdownTreeToProjectionItem(treeDocument.value, {
    citations: (count) => t("spaces.treeProjection.badges.citations", { count }, count),
    stale: (count) => t("spaces.treeProjection.badges.stale", { count }, count),
    uncited: t("spaces.treeProjection.badges.uncited"),
  }),
);

function applyTreeMutation(nextDoc: MarkdownTreeDocument, nextSelectedId?: string) {
  if (props.readOnly || !props.editor || props.editor.isDestroyed) return;
  props.editor.commands.setContent(serializeMarkdownTree(nextDoc), { contentType: "markdown" });
  bumpRevision();
  if (nextSelectedId) selectedId.value = nextSelectedId;
  emit("persist");
}

function handleInsertChild(parentId: string) {
  const created = insertMarkdownChildBranch(
    treeDocument.value,
    parentId,
    t("spaces.treeProjection.mindMap.newBranchTitle"),
  );
  applyTreeMutation(created.doc, created.branchId);
}

function handleInsertSibling(branchId: string) {
  const created = insertMarkdownSiblingBranch(
    treeDocument.value,
    branchId,
    t("spaces.treeProjection.mindMap.newBranchTitle"),
  );
  applyTreeMutation(created.doc, created.branchId);
}

function handleRename(payload: { id: string; title: string }) {
  applyTreeMutation(renameMarkdownBranch(treeDocument.value, payload.id, payload.title), payload.id);
}

function handleRemove(branchId: string) {
  applyTreeMutation(deleteMarkdownBranch(treeDocument.value, branchId), "__root__");
}

function handleMove(payload: { sourceId: string; targetId: string; position: TreeDropPosition }) {
  applyTreeMutation(
    moveMarkdownBranch(treeDocument.value, payload.sourceId, payload.targetId, payload.position),
    payload.sourceId,
  );
}

function findHeadingIndex(branches: MarkdownTreeDocument["branches"], branchId: string): number | undefined {
  for (const branch of branches) {
    if (branch.id === branchId) return branch.headingIndex;
    const nested = findHeadingIndex(branch.children, branchId);
    if (nested !== undefined) return nested;
  }
  return undefined;
}

function jumpToSelectedInDocument() {
  const headingIndex =
    selectedId.value === "__root__"
      ? undefined
      : findHeadingIndex(treeDocument.value.branches, selectedId.value);
  emit("switchToDocument", headingIndex);
}

async function createPlannedTreeOnCanvas(spaceId: string) {
  const sourceNode = store.nodeById.get(props.nodeId);
  const anchor = sourceNode
    ? { x: sourceNode.initialPosition.x + 380, y: sourceNode.initialPosition.y }
    : { x: 160, y: 120 };
  const planned = markdownTreeToCanvasPlan(treeDocument.value, anchor);
  const stagedNodes = planned.map((entry) => createSpaceNode(entry.payload, entry.position));
  const createdNodes = await store.addContents(stagedNodes);
  const idByTempId = new Map<string, string>();
  planned.forEach((entry, index) => {
    const node = createdNodes[index];
    if (node) idByTempId.set(entry.tempId, node.id);
  });

  const relationPromises = planned.flatMap((entry) => {
    const targetId = idByTempId.get(entry.tempId);
    const parentId = entry.parentTempId ? idByTempId.get(entry.parentTempId) : props.nodeId;
    return parentId && targetId && parentId !== targetId
      ? [store.createRelation(parentId, targetId, entry.relationKind)]
      : [];
  });
  await Promise.all(relationPromises);
  await store.openSpace(spaceId);
  const createdIds = createdNodes.map((node) => node.id);
  if (createdIds.length) store.canvasFocusIds = createdIds;
}

async function explodeToCanvasTree() {
  const spaceId = store.activeSpaceId;
  if (exploding.value || !spaceId) return;
  exploding.value = true;
  try {
    await createPlannedTreeOnCanvas(spaceId);
    toast.success(t("spaces.treeProjection.mindMap.explodedToCanvas"));
  } catch (caught) {
    toast.error(t("spaces.treeProjection.mindMap.explodeFailed"), {
      description: getErrorMessage(caught),
    });
  } finally {
    exploding.value = false;
  }
}
</script>

<template>
  <div data-testid="document-mind-map" class="flex min-h-0 flex-1 flex-col bg-surface-canvas">
    <div
      class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-stroke-divider bg-surface-panel/70 px-4 py-2"
    >
      <div class="flex items-center gap-1.5">
        <UiButton
          size="sm"
          variant="secondary"
          data-testid="mind-map-add-child"
          :disabled="readOnly"
          @click="handleInsertChild(selectedId)"
        >
          <CornerDownRight class="size-3.5" />
          {{ t("spaces.treeProjection.mindMap.addChild") }}
        </UiButton>
        <UiButton
          size="sm"
          variant="secondary"
          data-testid="mind-map-add-sibling"
          :disabled="readOnly"
          @click="handleInsertSibling(selectedId)"
        >
          <Plus class="size-3.5" />
          {{ t("spaces.treeProjection.mindMap.addSibling") }}
        </UiButton>
        <UiButton
          v-if="selectedId !== '__root__'"
          size="sm"
          variant="ghost"
          data-testid="mind-map-delete-branch"
          :disabled="readOnly"
          @click="handleRemove(selectedId)"
        >
          <Trash2 class="size-3.5" />
          {{ t("common.delete") }}
        </UiButton>
      </div>
      <div class="flex items-center gap-1.5">
        <UiButton size="sm" variant="ghost" data-testid="mind-map-jump-doc" @click="jumpToSelectedInDocument">
          <FileText class="size-3.5" />
          {{ t("spaces.treeProjection.mindMap.openInDocument") }}
        </UiButton>
        <UiButton size="sm" variant="ghost" data-testid="mind-map-radial" @click="emit('openRadialMap')">
          <Network class="size-3.5" />
          {{ t("spaces.treeProjection.radial.title") }}
        </UiButton>
        <UiButton
          size="sm"
          variant="secondary"
          data-testid="mind-map-explode-canvas"
          :disabled="exploding || treeDocument.branches.length === 0"
          @click="explodeToCanvasTree"
        >
          <GitFork class="size-3.5" />
          {{ t("spaces.treeProjection.mindMap.explodeToCanvas") }}
        </UiButton>
      </div>
    </div>

    <UiTreeProjection
      :root="projectionRoot"
      :selected-id="selectedId"
      :editable="!readOnly"
      :draggable-branches="!readOnly"
      :empty-text="t('spaces.treeProjection.mindMap.empty')"
      :zoom-in-label="t('spaces.canvas.zoom.in')"
      :zoom-out-label="t('spaces.canvas.zoom.out')"
      :reset-zoom-label="t('spaces.canvas.shortcuts.zoomReset')"
      @select="selectedId = $event"
      @activate="jumpToSelectedInDocument"
      @insert-child="handleInsertChild"
      @insert-sibling="handleInsertSibling"
      @rename="handleRename"
      @remove="handleRemove"
      @move="handleMove"
    />
  </div>
</template>

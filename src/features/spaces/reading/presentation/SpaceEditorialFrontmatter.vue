<script setup lang="ts">
import { Plus, X } from "@lucide/vue";
import { camelCase, compact, union, without } from "es-toolkit";
import { storeToRefs } from "pinia";
import { computed, inject, nextTick, shallowRef, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import { useNodeOperationGate } from "../../canvas/host/use-node-operation-gate";
import { selectedTagCounts, spaceTagCounts, suggestTags } from "../../knowledge/presentation/tag-projections";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import { isSpaceManagedAssetPayload } from "../../model/nodes/capabilities";
import type { SpaceMarkdownPayload, SpaceNotePayload } from "../../model/nodes/node-payload";
import { createTagChanges } from "../../model/nodes/tag-changes";
import { estimateReadingMinutes, projectNodeLineage } from "../../model/reading/reader-spatial-tether";
import { openSpaceNode, revealSpaceNode } from "../../session/canvas/selection-actions";
import {
  buildSourceReaderLocator,
  classifyReadableSource,
  defaultSourceLocation,
} from "../../session/source-reader-target";
import { useSpaceStore } from "../../session/space-store";
import { SOURCE_READER_NAVIGATE_KEY } from "./source-reader-navigation";
import SpaceLineageFilmstrip from "./SpaceLineageFilmstrip.vue";

const props = defineProps<{
  node: SpaceCanvasNode<SpaceMarkdownPayload | SpaceNotePayload>;
}>();

const { d, t } = useI18n();
const store = useSpaceStore();
const { nodes, relations } = storeToRefs(store);
const nodeOperations = useNodeOperationGate();
const navigateReader = inject(SOURCE_READER_NAVIGATE_KEY, undefined);

const addingTag = shallowRef(false);
const tagDraft = shallowRef("");
const savingTag = shallowRef(false);
const tagInputRef = useTemplateRef<HTMLInputElement>("tagInput");

const kindLabel = computed(() => t(`spaces.nodeTypes.${camelCase(props.node.data.kind)}`));
const bodyText = computed(() =>
  props.node.data.kind === "markdown" ? props.node.data.text : props.node.data.plainText,
);
const readingMinutes = computed(() => estimateReadingMinutes(bodyText.value));
const modifiedAt = computed(() =>
  isSpaceManagedAssetPayload(props.node.data) ? props.node.data.modifiedAt : undefined,
);
const metadataTokens = computed(() =>
  compact([
    kindLabel.value,
    modifiedAt.value !== undefined ? d(modifiedAt.value, "short") : undefined,
    readingMinutes.value !== undefined
      ? t("spaces.inspector.reader.readingMinutes", { minutes: readingMinutes.value })
      : undefined,
  ]),
);

const activeNodeList = computed(() => [props.node]);
const nodeTags = computed(() => [...selectedTagCounts(activeNodeList.value).keys()]);
const spaceTags = computed(() => spaceTagCounts(nodes.value));
const tagSuggestions = computed(() =>
  suggestTags(tagDraft.value, spaceTags.value, selectedTagCounts(activeNodeList.value)).slice(0, 5),
);
const canEditTags = computed(() => nodeOperations.allows("edit"));
const lineage = computed(() => projectNodeLineage(props.node.id, nodes.value, relations.value));

async function openTagInput() {
  if (!canEditTags.value) return;
  addingTag.value = true;
  await nextTick();
  tagInputRef.value?.focus();
}

function closeTagInput() {
  addingTag.value = false;
  tagDraft.value = "";
}

async function applyTag(rawTag = tagDraft.value) {
  const value = rawTag.trim();
  if (!value || savingTag.value || !canEditTags.value) return;
  const changes = createTagChanges(activeNodeList.value, (tags) => union(tags, [value]));
  if (!changes.length) {
    closeTagInput();
    return;
  }
  savingTag.value = true;
  try {
    await store.updateNodeContents(changes);
    closeTagInput();
  } catch (error) {
    toast.error(getErrorMessage(error));
  } finally {
    savingTag.value = false;
  }
}

async function removeTag(tag: string) {
  if (savingTag.value || !canEditTags.value) return;
  const changes = createTagChanges(activeNodeList.value, (tags) => without(tags, tag));
  if (!changes.length) return;
  savingTag.value = true;
  try {
    await store.updateNodeContents(changes);
  } catch (error) {
    toast.error(getErrorMessage(error));
  } finally {
    savingTag.value = false;
  }
}

function openNeighbor(targetNode: SpaceCanvasNode) {
  if (navigateReader) {
    navigateReader(targetNode);
    return;
  }
  if (classifyReadableSource(targetNode.data)) {
    store.openSource({
      nodeId: targetNode.id,
      nodeTitle: targetNode.data.title,
      locator: buildSourceReaderLocator(targetNode.data, defaultSourceLocation(targetNode.data)),
    });
    return;
  }
  void openSpaceNode(targetNode);
}
</script>

<template>
  <section
    data-reader-ignore-selection
    class="mb-6 border-b border-stroke-divider/55 pb-5 select-none"
  >
    <div class="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-caption text-fg-tertiary tabular-nums">
      <template v-for="(token, index) in metadataTokens" :key="token">
        <span v-if="index > 0" aria-hidden="true" class="text-fg-tertiary/45">·</span>
        <span>{{ token }}</span>
      </template>
    </div>

    <div
      v-if="nodeTags.length || canEditTags"
      class="mt-2.5 flex flex-wrap items-center gap-1.5"
    >
      <span
        v-for="tag in nodeTags"
        :key="tag"
        class="group inline-flex h-6 items-center gap-1 rounded-full bg-surface-control/75 px-2.5 text-caption-sm text-fg-secondary transition-colors hover:bg-surface-control hover:text-fg-primary"
      >
        <span>#{{ tag }}</span>
        <button
          v-if="canEditTags"
          type="button"
          :disabled="savingTag"
          :aria-label="t('spaces.tags.remove', { tag })"
          class="-mr-1 grid size-3.5 place-items-center rounded-full text-fg-tertiary opacity-0 transition-opacity group-hover:opacity-100 hover:bg-surface-danger-subtle hover:text-fg-danger focus-visible:opacity-100"
          @click="void removeTag(tag)"
        >
          <X class="size-2.5" :stroke-width="1.8" />
        </button>
      </span>

      <div v-if="canEditTags" class="relative">
        <button
          v-if="!addingTag"
          type="button"
          :aria-label="t('spaces.tags.add')"
          :title="t('spaces.tags.add')"
          class="grid size-6 place-items-center rounded-full bg-surface-control/55 text-fg-tertiary transition-colors hover:bg-surface-control hover:text-fg-primary focus-visible:outline-2 focus-visible:outline-stroke-focus"
          @click="void openTagInput()"
        >
          <Plus class="size-3" :stroke-width="1.8" />
        </button>
        <input
          v-else
          ref="tagInput"
          v-model="tagDraft"
          type="text"
          :disabled="savingTag"
          :placeholder="t('spaces.tags.add')"
          class="h-6 w-28 rounded-full bg-surface-control px-2.5 text-caption-sm text-fg-primary outline-none ring-1 ring-stroke-focus placeholder:text-fg-tertiary"
          @keydown.enter.prevent="void applyTag()"
          @keydown.escape.prevent="closeTagInput()"
          @blur="closeTagInput()"
        />
        <div
          v-if="addingTag && tagSuggestions.length"
          class="absolute top-full left-0 z-20 mt-1 min-w-36 rounded-panel bg-surface-overlay p-1 shadow-popover ring-1 ring-stroke-default"
        >
          <button
            v-for="[suggestion, count] in tagSuggestions"
            :key="suggestion"
            type="button"
            class="flex h-7 w-full items-center justify-between rounded-md px-2 text-left text-caption-sm text-fg-primary hover:bg-surface-control-hover"
            @mousedown.prevent="void applyTag(suggestion)"
          >
            <span class="truncate">#{{ suggestion }}</span>
            <span class="text-fg-tertiary tabular-nums">{{ count }}</span>
          </button>
        </div>
      </div>
    </div>

    <SpaceLineageFilmstrip
      v-if="lineage.sources.length || lineage.derived.length"
      :source-node-id="node.id"
      :sources="lineage.sources"
      :derived="lineage.derived"
      @open-neighbor="openNeighbor"
      @locate-neighbor="revealSpaceNode($event, 'focus')"
    />
  </section>
</template>

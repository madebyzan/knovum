<script setup lang="ts">
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/vue-3";
import { computed, shallowRef, watch } from "vue";

import { toDesktopAssetUrl as convertFileSrc } from "../../../../foundation/desktop/asset-url";
import {
  formatImagePlainCaption,
  normalizeImageGroupFit,
  normalizeImageGroupLayout,
  resolveImageGroupColumns,
  type ImageGroupFit,
  type ImageGroupLayout,
  type LightboxImageItem,
} from "../../../../shared/rich-content/image-group-layout";
import { chooseSpaceTiptapImages } from "../../rich-text/tiptap-images";
import {
  removeGroupImage,
  reorderGroupImage,
  splitImageGroupIntoParagraphs,
  updateGroupImageAlt,
} from "../tiptap-image-group-actions";
import { appendImagesIntoGroup, convertImageToEditorialSplit } from "../tiptap-image-layout-actions";
import SpaceTiptapImageCompare from "./SpaceTiptapImageCompare.vue";
import SpaceTiptapImageGroupBar from "./SpaceTiptapImageGroupBar.vue";
import SpaceTiptapImageGroupTile from "./SpaceTiptapImageGroupTile.vue";
import SpaceTiptapImageLightbox from "./SpaceTiptapImageLightbox.vue";
import { useImageGroupDrag } from "./use-image-group-drag";

const props = defineProps<NodeViewProps>();

const isEditable = shallowRef(props.editor.isEditable);
const editingIndex = shallowRef<number | null>(null);
const lightboxOpen = shallowRef(false);
const lightboxIndex = shallowRef(0);

watch(
  () => props.editor,
  (editor, _prev, cleanup) => {
    const syncEditable = () => (isEditable.value = editor.isEditable);
    syncEditable();
    editor.on("update", syncEditable);
    cleanup(() => editor.off("update", syncEditable));
  },
  { immediate: true },
);

const layout = computed<ImageGroupLayout>(() => normalizeImageGroupLayout(props.node.attrs.layout));
const fit = computed<ImageGroupFit>(() => normalizeImageGroupFit(props.node.attrs.fit));

watch(layout, () => {
  editingIndex.value = null;
  const active = document.activeElement;
  if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) active.blur();
});

const images = computed<readonly LightboxImageItem[]>(() => {
  const list: LightboxImageItem[] = [];
  props.node.forEach((child) => {
    if (child.type.name !== "image") return;
    const assetPath = child.attrs.assetPath;
    const src =
      typeof assetPath === "string" && assetPath
        ? convertFileSrc(assetPath)
        : typeof child.attrs.src === "string"
          ? child.attrs.src
          : "";
    list.push({ src, caption: typeof child.attrs.alt === "string" ? child.attrs.alt : "" });
  });
  return list;
});

const lightboxItems = computed<readonly LightboxImageItem[]>(() =>
  images.value.map((item) => ({ src: item.src, caption: formatImagePlainCaption(item.caption) })),
);
const columns = computed(() => resolveImageGroupColumns(layout.value, images.value.length));
const useCompare = computed(() => layout.value === "compare" && images.value.length >= 2);
const gridItems = computed(() => (useCompare.value ? images.value.slice(2) : images.value));
const gridOffset = computed(() => (useCompare.value ? 2 : 0));

const { dragSourceIndex, dragTargetIndex, startDrag } = useImageGroupDrag({
  isEditable,
  getCount: () => images.value.length,
  onReorder: (from, to) => reorderGroupImage(props.editor, props.getPos, from, to),
});

function openLightbox(index: number) {
  lightboxIndex.value = index;
  lightboxOpen.value = true;
}

async function handleAddImages() {
  await chooseSpaceTiptapImages(props.editor, (items) =>
    appendImagesIntoGroup(props.editor, props.getPos, items),
  );
}

function handleSetLayout(next: ImageGroupLayout) {
  editingIndex.value = null;
  if (images.value.length === 1 && (next === "media-left" || next === "media-right")) {
    convertImageToEditorialSplit(props.editor, props.getPos, next === "media-right" ? "right" : "left");
    return;
  }
  props.updateAttributes({ layout: next });
}

function handleToggleFit() {
  props.updateAttributes({ fit: fit.value === "contain" ? "cover" : "contain" });
}
</script>

<template>
  <NodeViewWrapper
    as="section"
    data-type="image-group"
    data-testid="tiptap-image-group"
    :data-layout="layout"
    :data-fit="fit === 'contain' ? 'contain' : undefined"
    :data-count="images.length"
    :style="{ '--image-group-cols': columns }"
    class="ui-image-group group/img-group relative rounded-xl"
    :class="selected && 'ring-[1.5px] ring-fg-accent/70 ring-offset-3 ring-offset-surface-canvas'"
  >
    <SpaceTiptapImageGroupBar
      v-if="isEditable"
      :layout="layout"
      :fit="fit"
      :image-count="images.length"
      :visible="selected || editingIndex !== null"
      @set-layout="handleSetLayout"
      @toggle-fit="handleToggleFit"
      @add-images="void handleAddImages()"
      @split-group="splitImageGroupIntoParagraphs(editor, getPos)"
    />

    <SpaceTiptapImageCompare
      v-if="useCompare"
      :before="images[0]!"
      :after="images[1]!"
      @preview="openLightbox"
    />

    <div v-if="gridItems.length" class="ui-image-group-grid" :class="useCompare && 'mt-3'">
      <SpaceTiptapImageGroupTile
        v-for="(item, localIdx) in gridItems"
        :key="`${item.src}-${localIdx + gridOffset}`"
        :item="item"
        :index="localIdx + gridOffset"
        :layout="layout"
        :is-editable="isEditable"
        :editing="editingIndex === localIdx + gridOffset"
        :drag-source="dragSourceIndex === localIdx + gridOffset"
        :drag-target="dragTargetIndex === localIdx + gridOffset"
        @preview="openLightbox(localIdx + gridOffset)"
        @remove="removeGroupImage(editor, getPos, localIdx + gridOffset)"
        @start-edit="editingIndex = localIdx + gridOffset"
        @stop-edit="editingIndex = null"
        @update-alt="(value) => updateGroupImageAlt(editor, getPos, localIdx + gridOffset, value)"
        @drag-start="(event) => startDrag(localIdx + gridOffset, event)"
      />
    </div>

    <SpaceTiptapImageLightbox
      :open="lightboxOpen"
      :images="lightboxItems"
      :initial-index="lightboxIndex"
      @close="lightboxOpen = false"
    />
  </NodeViewWrapper>
</template>

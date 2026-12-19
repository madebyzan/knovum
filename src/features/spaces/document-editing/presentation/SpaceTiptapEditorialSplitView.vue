<script setup lang="ts">
import { NodeViewContent, NodeViewWrapper, type NodeViewProps } from "@tiptap/vue-3";
import { clamp } from "es-toolkit";
import { computed, onBeforeUnmount, shallowRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { toDesktopAssetUrl as convertFileSrc } from "../../../../foundation/desktop/asset-url";
import {
  DEFAULT_SPLIT_RATIO,
  MAX_SPLIT_RATIO,
  MIN_SPLIT_RATIO,
  normalizeSplitAlign,
  normalizeSplitRatio,
  normalizeSplitSide,
} from "../../../../shared/rich-content/markdown/editorial-split";
import { chooseSpaceTiptapImages } from "../../rich-text/tiptap-images";
import { unwrapEditorialSplit } from "../tiptap-image-layout-actions";
import SpaceTiptapEditorialSplitBar from "./SpaceTiptapEditorialSplitBar.vue";
import SpaceTiptapImageLightbox from "./SpaceTiptapImageLightbox.vue";

const props = defineProps<NodeViewProps>();
const { t } = useI18n();

const hostRef = useTemplateRef<HTMLElement>("hostRef");
const isEditable = shallowRef(props.editor.isEditable);
const lightboxOpen = shallowRef(false);
const dragging = shallowRef(false);
let dragState: { startX: number; startRatio: number; width: number; sign: 1 | -1; latest: number } | null =
  null;

watch(
  () => props.editor,
  (editor, _prev, cleanup) => {
    const sync = () => (isEditable.value = editor.isEditable);
    sync();
    editor.on("update", sync);
    cleanup(() => editor.off("update", sync));
  },
  { immediate: true },
);

const side = computed(() => normalizeSplitSide(props.node.attrs.side));
const align = computed(() => normalizeSplitAlign(props.node.attrs.align));
const ratio = computed(() => normalizeSplitRatio(props.node.attrs.ratio));
const alt = computed(() => (typeof props.node.attrs.alt === "string" ? props.node.attrs.alt : ""));
const resolvedSrc = computed(() => {
  const assetPath = props.node.attrs.assetPath;
  if (typeof assetPath === "string" && assetPath) return convertFileSrc(assetPath);
  return typeof props.node.attrs.src === "string" ? props.node.attrs.src : "";
});

function stopSplitResize(restoreRatio = true) {
  globalThis.removeEventListener("pointermove", onSplitResizeMove);
  globalThis.removeEventListener("pointerup", onSplitResizeUp);
  globalThis.removeEventListener("pointercancel", onSplitResizeCancel);
  dragging.value = false;
  dragState = null;
  if (restoreRatio) hostRef.value?.style.setProperty("--split-ratio", `${ratio.value}%`);
}

function onSplitResizeCancel() {
  stopSplitResize(true);
}

function onSplitResizeMove(event: PointerEvent) {
  if (!dragState || !hostRef.value) return;
  const deltaPct = ((event.clientX - dragState.startX) / dragState.width) * 100 * dragState.sign;
  const next = clamp(Math.round(dragState.startRatio + deltaPct), MIN_SPLIT_RATIO, MAX_SPLIT_RATIO);
  dragState.latest = next;
  hostRef.value.style.setProperty("--split-ratio", `${next}%`);
}

function onSplitResizeUp() {
  const finalRatio = dragState?.latest;
  const changed = finalRatio !== undefined && finalRatio !== ratio.value;
  stopSplitResize(!changed);
  if (changed) props.updateAttributes({ ratio: finalRatio });
}

function startSplitResize(event: PointerEvent) {
  if (!isEditable.value || event.button !== 0 || !hostRef.value) return;
  const rect = hostRef.value.getBoundingClientRect();
  if (rect.width <= 0) return;
  event.preventDefault();
  dragging.value = true;
  dragState = {
    startX: event.clientX,
    startRatio: ratio.value,
    width: rect.width,
    sign: side.value === "left" ? 1 : -1,
    latest: ratio.value,
  };
  globalThis.addEventListener("pointermove", onSplitResizeMove, { passive: true });
  globalThis.addEventListener("pointerup", onSplitResizeUp);
  globalThis.addEventListener("pointercancel", onSplitResizeCancel);
}

async function handleReplaceImage() {
  await chooseSpaceTiptapImages(props.editor, (items) => {
    const first = items[0];
    if (!first) return false;
    props.updateAttributes({ src: first.attrs.src, assetPath: first.attrs.assetPath });
    return true;
  });
}

onBeforeUnmount(stopSplitResize);
</script>

<template>
  <NodeViewWrapper
    as="section"
    data-type="editorial-split"
    data-testid="editorial-split"
    class="group/split relative mt-10 mb-7"
  >
    <SpaceTiptapEditorialSplitBar
      v-if="isEditable"
      :side="side"
      :align="align"
      :visible="selected || dragging"
      @set-side="(next) => updateAttributes({ side: next })"
      @set-align="(next) => updateAttributes({ align: next })"
      @replace-image="void handleReplaceImage()"
      @preview="lightboxOpen = true"
      @unwrap="unwrapEditorialSplit(editor, getPos)"
      @remove="deleteNode()"
    />

    <div
      ref="hostRef"
      class="ui-editorial-split relative"
      :data-side="side"
      :data-align="align"
      :data-resizing="dragging || undefined"
      :style="{ '--split-ratio': `${ratio}%` }"
    >
      <figure contenteditable="false" data-split-control class="ui-editorial-split-media select-none">
        <div
          class="ui-editorial-split-frame cursor-zoom-in"
          @dblclick.stop="lightboxOpen = true"
          @click.stop="lightboxOpen = true"
        >
          <img v-if="resolvedSrc" :src="resolvedSrc" :alt="alt" draggable="false" />
        </div>
        <figcaption
          v-if="isEditable || alt.trim()"
          class="ui-editorial-split-caption-wrap transition-opacity duration-150"
          :class="!alt.trim() && 'opacity-0 group-hover/split:opacity-100 focus-within:opacity-100'"
        >
          <input
            type="text"
            :value="alt"
            :disabled="!isEditable"
            :placeholder="t('spaces.richtext.image.caption.placeholder')"
            class="ui-editorial-split-caption-input"
            @mousedown.stop
            @click.stop
            @input="(event) => updateAttributes({ alt: (event.target as HTMLInputElement).value })"
            @keydown.stop
            @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"
          />
        </figcaption>
      </figure>

      <div
        v-if="isEditable"
        contenteditable="false"
        data-split-control
        class="ui-editorial-split-gutter"
        :title="t('spaces.richtext.image.group.resizeSplit')"
        @pointerdown.stop="startSplitResize"
        @dblclick.stop="updateAttributes({ ratio: DEFAULT_SPLIT_RATIO })"
      >
        <span class="ui-editorial-split-pill" />
      </div>

      <NodeViewContent class="ui-editorial-split-prose min-w-0" />
    </div>

    <SpaceTiptapImageLightbox
      :open="lightboxOpen"
      :src="resolvedSrc"
      :caption="alt"
      @close="lightboxOpen = false"
    />
  </NodeViewWrapper>
</template>

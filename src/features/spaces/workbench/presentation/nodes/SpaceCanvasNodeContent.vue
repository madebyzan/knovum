<script setup lang="ts">
import { computed } from "vue";

import type { CanvasContentHeightMeasurement } from "../../../canvas/core/contracts/canvas-editor-port";
import { CANVAS_NODE_HEADER_HEIGHT, PREVIEW_CAPTION_HEIGHT } from "../../../canvas/core/node-size";
import { canvasNodePresentationContext, type CanvasPreviewPolicy } from "../../../canvas/core/preview-policy";
import type { CanvasNodeLayoutV1 } from "../../../canvas/core/schema/document";
import {
  isCanvasNodeClipDisabled,
  isCanvasNodeForceInteractive,
} from "../../../canvas/host/canvas-node-renderer-registry";
import { nodePayloadWork } from "../../../canvas/host/presentation/nodes/canvas-node-work";
import type { SpaceCanvasNode } from "../../../model/nodes/canvas-node";
import { canvasTextPresentation } from "./canvas-text-appearance";
import { spaceCanvasNodePresentation } from "./space-canvas-node-presentation";
import SpaceCanvasCredential from "./SpaceCanvasCredential.vue";
import SpaceCanvasKnowledgeObject from "./SpaceCanvasKnowledgeObject.vue";
import SpaceCanvasMediaStatusOverlay from "./SpaceCanvasMediaStatusOverlay.vue";
import SpaceCanvasNodeBody from "./SpaceCanvasNodeBody.vue";
import SpaceCanvasNodeStatus from "./SpaceCanvasNodeStatus.vue";
import SpaceCanvasNote from "./SpaceCanvasNote.vue";
import SpaceCanvasPortal from "./SpaceCanvasPortal.vue";
import SpaceCanvasText from "./SpaceCanvasText.vue";
import SpaceCanvasWebsite from "./SpaceCanvasWebsite.vue";

// Canvas text styles are deliberately loaded for this composition surface.
// oxlint-disable-next-line import/no-unassigned-import
import "./canvas-text-content.css";

const props = defineProps<{
  layout: CanvasNodeLayoutV1;
  node: SpaceCanvasNode;
  previewPolicy: CanvasPreviewPolicy;
  interactive: boolean;
  persist: (nodeId: string, payload: SpaceCanvasNode["data"]) => Promise<void>;
  fitContentHeight: (nodeId: string, measurement: CanvasContentHeightMeasurement) => void;
}>();
const contentInteractive = computed(() => props.interactive || isCanvasNodeForceInteractive(props.node));
const isCropping = computed(() => isCanvasNodeClipDisabled(props.node));
const presentation = computed(() => spaceCanvasNodePresentation(props.node.data));
const isText = computed(() => props.node.data.kind === "text");
const isNote = computed(() => props.node.data.kind === "note");
const presentationContext = computed(() =>
  canvasNodePresentationContext(props.previewPolicy, props.interactive ? "interactive" : "preview"),
);
const interactiveMedia = computed(
  () => props.interactive && (props.node.data.kind === "audio" || props.node.data.kind === "video"),
);
const visualOnly = computed(() => props.node.data.kind === "image" || props.node.data.kind === "video");
const previewFirst = computed(() => ["audio", "file", "image", "video"].includes(props.node.data.kind));
const isContentProcessing = computed(() => nodePayloadWork(props.node.data)?.surface === "content");
const hasInteractiveWork = computed(() => {
  const surface = nodePayloadWork(props.node.data)?.surface;
  return surface === "content" || (props.node.data.kind === "image" && surface === "chrome");
});
const articleInert = computed(() => !contentInteractive.value && !hasInteractiveWork.value);
const showsFileFooter = computed(() => props.node.data.kind === "file" && !isContentProcessing.value);
const textPresentation = computed(() =>
  canvasTextPresentation(isNote.value ? "note" : "text", props.layout.appearance),
);
</script>

<template>
  <div class="relative size-full">
    <article
      class="canvas-node-surface flex size-full min-h-0 flex-col text-fg-primary select-none"
      :class="[
        // Crop handles deliberately protrude past the frame; clipping would cut them in half.
        // Never add `contain: paint` here: WebKit clips repaint invalidation to the border-box and
        // leaves outer `box-shadow` strips orphaned on `#world` when cards unmount (e.g. collapsing a Section).
        !isCropping && 'overflow-hidden',
        isText
          ? 'bg-transparent'
          : isNote
            ? 'rounded-sm shadow-(--knovum-space-node-box-shadow)'
            : visualOnly
              ? 'relative rounded-lg bg-surface-panel shadow-(--knovum-space-node-box-shadow)'
              : 'rounded-lg border border-stroke-default bg-surface-panel shadow-(--knovum-space-node-box-shadow)',
        (isNote || isText) && textPresentation.classes,
        contentInteractive && !interactiveMedia && node.data.kind !== 'credential' && 'pointer-events-auto',
      ]"
      :style="(isNote || isText) && textPresentation.style"
      :data-kind="node.data.kind"
      :aria-hidden="articleInert ? true : undefined"
      :inert="articleInert ? true : undefined"
    >
      <SpaceCanvasCredential
        v-if="node.data.kind === 'credential'"
        :id="node.id"
        :data="node.data"
        :interactive="interactive"
        :persist="persist"
      />
      <SpaceCanvasNote
        v-else-if="node.data.kind === 'note'"
        :id="node.id"
        :data="node.data"
        :interactive="interactive"
        :presentation-context="presentationContext"
        :persist="persist"
        :vertical-class="textPresentation.verticalClass"
        :font-size-px="textPresentation.fontSize"
        :text-align="textPresentation.textAlign"
      />
      <SpaceCanvasText
        v-else-if="node.data.kind === 'text'"
        :id="node.id"
        :data="node.data"
        :interactive="interactive"
        :presentation-context="presentationContext"
        :persist="persist"
        :vertical-class="textPresentation.verticalClass"
        :fit-content-height="fitContentHeight"
        :font-size-px="textPresentation.fontSize"
        :frame-width="layout.frame.width"
        :sizing-mode="layout.sizingMode"
        :text-align="textPresentation.textAlign"
        :typography-scale="layout.appearance?.typographyScale ?? 1"
      />
      <SpaceCanvasWebsite
        v-else-if="node.data.kind === 'website'"
        :id="node.id"
        :data="node.data"
        :frame="layout.frame"
        :presentation-context="presentationContext"
      />
      <SpaceCanvasKnowledgeObject v-else-if="node.data.kind === 'object'" :id="node.id" :data="node.data" />
      <SpaceCanvasPortal v-else-if="node.data.kind === 'portal'" :data="node.data" />
      <template v-else>
        <header
          v-if="!previewFirst && !isContentProcessing"
          class="pointer-events-none flex shrink-0 items-center gap-2 border-b border-stroke-divider px-3"
          :style="{ height: `${CANVAS_NODE_HEADER_HEIGHT}px` }"
        >
          <component
            :is="presentation.icon"
            class="size-3.5 shrink-0 text-fg-secondary"
            :stroke-width="1.55"
          />
          <span class="min-w-0 flex-1">
            <strong class="block truncate text-label font-medium">{{ presentation.title }}</strong>
            <span v-if="presentation.subtitle" class="block truncate text-caption-sm text-fg-tertiary">{{
              presentation.subtitle
            }}</span>
          </span>
          <SpaceCanvasNodeStatus :id="node.id" :data="node.data" />
        </header>
        <SpaceCanvasNodeBody
          :id="node.id"
          :data="node.data"
          :presentation-context="presentationContext"
          :interactive="contentInteractive"
          :frame-rotation="layout.frame.rotation"
        />
        <footer
          v-if="showsFileFooter"
          class="pointer-events-none flex shrink-0 items-center gap-2 border-t border-stroke-divider px-3"
          :style="{ height: `${PREVIEW_CAPTION_HEIGHT}px` }"
        >
          <strong class="line-clamp-2 min-w-0 flex-1 text-caption leading-4 font-medium wrap-break-word">{{
            presentation.title
          }}</strong>
          <SpaceCanvasNodeStatus :id="node.id" :data="node.data" />
        </footer>
        <div v-if="layout.fileSubpath && !visualOnly && !isContentProcessing" class="shrink-0 px-3 pb-2">
          <p class="mt-2 truncate text-caption-sm text-fg-tertiary">{{ layout.fileSubpath }}</p>
        </div>
      </template>
      <!-- Visual cards (image/video) use a zero-layout inset hairline instead of CSS `border` so
           Konva <-> DOM swaps never shrink media frames by 2px on click or activation. -->
      <span
        v-if="visualOnly && !isCropping"
        aria-hidden="true"
        class="pointer-events-none absolute inset-0 rounded-lg ring-1 ring-stroke-default ring-inset"
      />
    </article>
    <SpaceCanvasMediaStatusOverlay
      v-if="visualOnly"
      :id="node.id"
      :data="node.data"
      :node-width="layout.frame.width"
    />
  </div>
</template>

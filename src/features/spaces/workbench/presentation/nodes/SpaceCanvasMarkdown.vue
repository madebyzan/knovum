<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import UiMarkdown from "../../../../../shared/rich-content/UiMarkdown.vue";
import type { CanvasNodePresentationContext } from "../../../canvas/core/preview-policy";
import { nodePayloadWork } from "../../../canvas/host/presentation/nodes/canvas-node-work";
import SpaceCanvasProcessingState from "../../../canvas/host/presentation/nodes/SpaceCanvasProcessingState.vue";
import type { SpaceMarkdownPayload } from "../../../model/nodes/node-payload";
import { useCanvasSpaceContext } from "../canvas-space-context";
import { projectMarkdownPreview } from "./markdown-preview-projection";

const props = defineProps<{
  id: string;
  data: SpaceMarkdownPayload;
  presentationContext: CanvasNodePresentationContext;
}>();
const { t } = useI18n();
const canvasSpace = useCanvasSpaceContext();
const work = computed(() => nodePayloadWork(props.data));
const projection = computed(() =>
  props.presentationContext.mode === "interactive"
    ? { projectedSource: props.data.text, remainingBlockCount: 0, truncated: false }
    : projectMarkdownPreview(props.data, props.presentationContext.viewport.previewItemLimit),
);
</script>

<template>
  <div class="relative flex min-h-0 flex-1 overflow-hidden">
    <UiMarkdown
      v-if="work?.surface !== 'content' && data.text"
      :content="projection.projectedSource"
      :resolved-wiki-links="canvasSpace.resolvedTitleSet.value"
      citations="preview"
      wiki-links="preview"
      class="canvas-markdown-preview min-h-0 flex-1 overflow-hidden px-3 py-2.5 text-caption leading-relaxed text-fg-secondary"
    />
    <p
      v-else-if="work?.surface !== 'content'"
      class="min-h-0 flex-1 px-3 py-2.5 text-caption text-fg-tertiary"
    >
      {{ t("spaces.editor.markdown.empty") }}
    </p>
    <Transition
      leave-active-class="transition-opacity duration-220 motion-reduce:transition-none"
      leave-to-class="opacity-0"
    >
      <SpaceCanvasProcessingState
        v-if="work?.surface === 'content'"
        class="absolute inset-0"
        :node-id="id"
        :label="t(work.labelKey)"
        :phase="work.phase"
      />
    </Transition>
    <span
      v-if="projection.remainingBlockCount > 0 || projection.truncated"
      class="pointer-events-none absolute right-2 bottom-1 rounded-md bg-surface-panel/90 px-1.5 text-caption-sm text-fg-tertiary"
    >
      {{ projection.remainingBlockCount > 0 ? `+${projection.remainingBlockCount}` : "…" }}
    </span>
  </div>
</template>

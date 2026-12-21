<script setup lang="ts">
import { SplitterGroup, SplitterPanel } from "reka-ui";
import { computed, inject, shallowRef } from "vue";

import UiSplitterHandle from "../../../../shared/ui/UiSplitterHandle.vue";
import { SPACE_CAPABILITY_COMPONENTS_KEY } from "../../canvas/host/presentation/space-capability-components";
import type { ReaderLocationSnapshot, ReaderViewState } from "../../model/reading/reader-navigation-snapshot";
import {
  clampSourceReaderWidth,
  SOURCE_READER_WIDTH_DEFAULT,
  SOURCE_READER_WIDTH_MAX,
  SOURCE_READER_WIDTH_MIN,
  type SourceReaderRequest,
  type SourceReadingTarget,
} from "../../session/source-reader-target";

const capabilities = inject(SPACE_CAPABILITY_COMPONENTS_KEY, {});

const props = defineProps<{
  active: boolean;
  target?: SourceReadingTarget | undefined;
  history?: readonly ReaderLocationSnapshot[] | undefined;
  historyIndex?: number | undefined;
}>();
const emit = defineEmits<{
  close: [];
  navigate: [nodeId: string];
  openReference: [request: SourceReaderRequest];
  stepHistory: [delta: -1 | 1];
  jumpHistory: [index: number];
  captureViewState: [viewState: ReaderViewState];
}>();
// Keep mounted whenever a source target is open so switching document/canvas tabs pauses the
// reader via `:active` instead of destroying and recreating PDFViewer on every tab switch.
const sourceMounted = computed(() => Boolean(props.target));
const panelWidth = shallowRef(SOURCE_READER_WIDTH_DEFAULT);

function updatePanelWidth(size: number) {
  const clamped = clampSourceReaderWidth(size);
  if (clamped !== undefined) panelWidth.value = clamped;
}
</script>

<template>
  <SplitterGroup direction="horizontal" class="min-h-0 flex-1 outline-none">
    <SplitterPanel
      id="document-editor"
      :order="1"
      :min-size="32"
      class="relative flex min-h-0 flex-1 flex-col"
    >
      <slot />
    </SplitterPanel>
    <template v-if="sourceMounted">
      <UiSplitterHandle />
      <SplitterPanel
        id="document-source-reader"
        :order="2"
        :min-size="SOURCE_READER_WIDTH_MIN"
        :default-size="panelWidth"
        :max-size="SOURCE_READER_WIDTH_MAX"
        class="flex h-full min-h-0 flex-col border-l border-(--knovum-window-border-color) bg-surface-panel"
        @resize="updatePanelWidth"
      >
        <component
          :is="capabilities.SourceReader"
          v-if="capabilities.SourceReader"
          host="document"
          :active="active"
          :target="target"
          :history="history"
          :history-index="historyIndex"
          @close="emit('close')"
          @navigate="(nodeId: string) => emit('navigate', nodeId)"
          @open-reference="(request: SourceReaderRequest) => emit('openReference', request)"
          @step-history="(delta: -1 | 1) => emit('stepHistory', delta)"
          @jump-history="(index: number) => emit('jumpHistory', index)"
          @capture-view-state="(viewState: ReaderViewState) => emit('captureViewState', viewState)"
        />
      </SplitterPanel>
    </template>
  </SplitterGroup>
</template>

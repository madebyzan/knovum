<script setup lang="ts">
import { Trash2 } from "@lucide/vue";
import { nodeViewProps, NodeViewWrapper } from "@tiptap/vue-3";
import { useDebounceFn } from "@vueuse/core";
import { computed, shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import UiTooltip from "../../../../shared/ui/UiTooltip.vue";
import { spaceTiptapHeadings, type SpaceTiptapHeading } from "../tiptap-outline";

const props = defineProps(nodeViewProps);
const { t } = useI18n();
const headings = shallowRef<SpaceTiptapHeading[]>([]);
let lastSignature = "";

function syncHeadings() {
  if (props.editor.isDestroyed) return;
  const next = spaceTiptapHeadings(props.editor);
  const signature = next.map((h) => `${h.level}:${h.position}:${h.text}`).join("\u001f");
  if (signature === lastSignature) return;
  lastSignature = signature;
  headings.value = next;
}

const scheduleSyncHeadings = useDebounceFn(syncHeadings, 120);

watch(
  () => props.editor,
  (editor, _prev, cleanup) => {
    syncHeadings();
    editor.on("update", scheduleSyncHeadings);
    cleanup(() => editor.off("update", scheduleSyncHeadings));
  },
  { immediate: true },
);

const minLevel = computed(() => headings.value.reduce((lowest, item) => Math.min(lowest, item.level), 6));

function jumpToHeading(position: number) {
  const dom = props.editor.view.nodeDOM(position);
  if (dom instanceof HTMLElement) {
    dom.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  props.editor
    .chain()
    .focus()
    .setTextSelection(Math.min(position + 1, props.editor.state.doc.content.size))
    .run();
}
</script>

<template>
  <NodeViewWrapper
    as="nav"
    data-type="table-of-contents"
    data-testid="tiptap-toc-block"
    contenteditable="false"
    class="group relative my-4 rounded-md py-1 select-none"
    :class="selected && 'ring-2 ring-fg-accent/55 ring-offset-4 ring-offset-surface-canvas'"
  >
    <div class="mb-2 flex items-center justify-between gap-2">
      <div class="text-[0.9375rem] leading-[1.4] font-semibold tracking-[-0.01em] text-fg-primary">
        {{ t("spaces.richtext.toc.title") }}
      </div>
      <UiTooltip v-if="editor.isEditable" :text="t('common.delete')" side="top">
        <button
          type="button"
          :aria-label="t('common.delete')"
          class="grid size-6 place-items-center rounded-md text-fg-tertiary opacity-0 transition-opacity duration-100 group-hover:opacity-100 hover:bg-surface-danger-subtle hover:text-fg-danger focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-stroke-focus"
          @click="deleteNode"
        >
          <Trash2 class="size-3.5" :stroke-width="1.6" />
        </button>
      </UiTooltip>
    </div>

    <ol v-if="headings.length" class="m-0 list-none space-y-0.5 p-0">
      <li v-for="heading in headings" :key="heading.id">
        <button
          type="button"
          class="group/item -mx-2 flex w-[calc(100%+1rem)] items-center rounded-md py-1.5 pr-2 text-left transition-colors duration-100 hover:bg-surface-control/80 focus-visible:outline-2 focus-visible:outline-stroke-focus"
          :style="{ paddingLeft: `${8 + (heading.level - minLevel) * 20}px` }"
          @click="jumpToHeading(heading.position)"
        >
          <span
            class="truncate text-[0.9375rem] leading-[1.45] text-fg-secondary underline decoration-stroke-strong decoration-1 underline-offset-[5px] transition-colors duration-100 group-hover/item:text-fg-primary group-hover/item:decoration-fg-secondary"
          >
            {{ heading.text }}
          </span>
        </button>
      </li>
    </ol>
    <p v-else class="m-0 py-1 text-caption text-fg-tertiary">
      {{ t("spaces.richtext.toc.empty") }}
    </p>
  </NodeViewWrapper>
</template>

<script setup lang="ts">
import { ListTree, Trash2 } from "@lucide/vue";
import { nodeViewProps, NodeViewWrapper } from "@tiptap/vue-3";
import { computed, shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { spaceTiptapHeadings, type SpaceTiptapHeading } from "../tiptap-outline";

const props = defineProps(nodeViewProps);
const { t } = useI18n();
const headings = shallowRef<SpaceTiptapHeading[]>([]);

function syncHeadings() {
  if (props.editor.isDestroyed) return;
  headings.value = spaceTiptapHeadings(props.editor);
}

watch(
  () => props.editor,
  (editor, _prev, cleanup) => {
    syncHeadings();
    editor.on("update", syncHeadings);
    cleanup(() => editor.off("update", syncHeadings));
  },
  { immediate: true },
);

const minLevel = computed(() =>
  headings.value.reduce((lowest, item) => Math.min(lowest, item.level), 6),
);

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
    class="group relative my-4 rounded-panel border border-stroke-divider bg-surface-muted/45 px-4 py-3 select-none"
    :class="selected && 'ring-2 ring-fg-accent/65 ring-offset-2 ring-offset-surface-canvas'"
  >
    <div class="mb-2 flex items-center justify-between gap-2">
      <div class="flex items-center gap-1.5 text-caption font-semibold text-fg-secondary">
        <ListTree class="size-3.5 text-fg-tertiary" :stroke-width="1.7" />
        <span>{{ t("spaces.richtext.toc.title") }}</span>
      </div>
      <button
        v-if="editor.isEditable"
        type="button"
        :aria-label="t('common.delete')"
        :title="t('common.delete')"
        class="grid size-6 place-items-center rounded-md text-fg-tertiary opacity-0 transition-opacity duration-100 group-hover:opacity-100 hover:bg-surface-danger-subtle hover:text-fg-danger focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-stroke-focus"
        @click="deleteNode"
      >
        <Trash2 class="size-3.5" :stroke-width="1.65" />
      </button>
    </div>

    <ol v-if="headings.length" class="m-0 list-none space-y-0.5 p-0">
      <li
        v-for="heading in headings"
        :key="heading.id"
        :style="{ paddingLeft: `${(heading.level - minLevel) * 14}px` }"
      >
        <button
          type="button"
          class="flex w-full items-center rounded-md px-2 py-1 text-left text-caption text-fg-secondary transition-colors duration-100 hover:bg-surface-control-hover hover:text-fg-primary focus-visible:outline-2 focus-visible:outline-stroke-focus"
          @click="jumpToHeading(heading.position)"
        >
          <span class="truncate">{{ heading.text }}</span>
        </button>
      </li>
    </ol>
    <p v-else class="m-0 text-caption text-fg-tertiary">
      {{ t("spaces.richtext.toc.empty") }}
    </p>
  </NodeViewWrapper>
</template>

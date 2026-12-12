<script setup lang="ts">
import { ChevronRight } from "@lucide/vue";
import { NodeViewContent, NodeViewWrapper, type NodeViewProps } from "@tiptap/vue-3";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

const props = defineProps<NodeViewProps>();
const { t } = useI18n();

const isOpen = computed(() => props.node.attrs.open !== false);
const summary = computed(() => String(props.node.attrs.summary ?? ""));

function toggleOpen() {
  props.updateAttributes({ open: !isOpen.value });
}

function updateSummary(event: Event) {
  const value = (event.target as HTMLInputElement).value;
  props.updateAttributes({ summary: value });
}

function focusBodyStart(event: KeyboardEvent) {
  event.preventDefault();
  if (!isOpen.value) props.updateAttributes({ open: true });
  const pos = props.getPos?.();
  if (typeof pos === "number") {
    props.editor.chain().focus().setTextSelection(pos + 2).run();
  }
}
</script>

<template>
  <NodeViewWrapper
    data-type="toggle-block"
    :data-open="isOpen ? 'true' : 'false'"
    class="my-2 rounded-lg transition-colors duration-100"
  >
    <div class="-mx-1 flex items-center gap-1 rounded-md px-1 py-0.5 transition-colors duration-100 hover:bg-surface-control/45">
      <button
        type="button"
        contenteditable="false"
        data-testid="toggle-block-chevron"
        :aria-expanded="isOpen"
        :aria-label="t('spaces.richtext.toggle.title')"
        class="grid size-6 shrink-0 place-items-center rounded-md text-fg-secondary transition-colors duration-100 hover:bg-surface-control-hover hover:text-fg-primary"
        @mousedown.prevent
        @click="toggleOpen"
      >
        <ChevronRight
          class="size-4 transition-transform duration-150 ease-standard"
          :class="isOpen && 'rotate-90'"
          :stroke-width="1.9"
        />
      </button>

      <input
        v-if="editor.isEditable"
        type="text"
        :value="summary"
        :placeholder="t('spaces.richtext.toggle.placeholder')"
        data-testid="toggle-block-summary"
        class="min-w-0 flex-1 bg-transparent text-body font-medium text-fg-primary outline-none placeholder:text-fg-tertiary/70"
        @input="updateSummary"
        @keydown.enter="focusBodyStart"
        @keydown.arrow-down="focusBodyStart"
      />
      <span v-else class="min-w-0 flex-1 text-body font-medium text-fg-primary">
        {{ summary || t("spaces.richtext.toggle.title") }}
      </span>
    </div>

    <div v-show="isOpen" class="space-toggle-body ml-3 border-l border-stroke-divider pl-4 pt-1 pb-0.5">
      <NodeViewContent />
    </div>
  </NodeViewWrapper>
</template>

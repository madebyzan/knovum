<script setup lang="ts">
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
    props.editor
      .chain()
      .focus()
      .setTextSelection(pos + 2)
      .run();
  }
}
</script>

<template>
  <NodeViewWrapper data-type="toggle-block" :data-open="isOpen ? 'true' : 'false'" class="my-1.5">
    <div class="flex items-start gap-1">
      <button
        type="button"
        contenteditable="false"
        data-testid="toggle-block-chevron"
        :aria-expanded="isOpen"
        :aria-label="t('spaces.richtext.toggle.title')"
        class="mt-[1px] grid size-6 shrink-0 place-items-center rounded-md text-fg-secondary transition-colors duration-100 hover:bg-surface-control-hover hover:text-fg-primary"
        @mousedown.prevent
        @click="toggleOpen"
      >
        <svg
          viewBox="0 0 12 12"
          aria-hidden="true"
          class="size-2.5 fill-current transition-transform duration-150 ease-out"
          :class="isOpen ? 'rotate-90' : 'rotate-0'"
        >
          <path d="M3.5 2.15a.6.6 0 0 1 .92-.5l5.4 3.45a.6.6 0 0 1 0 1l-5.4 3.45a.6.6 0 0 1-.92-.5V2.15Z" />
        </svg>
      </button>

      <input
        v-if="editor.isEditable"
        type="text"
        :value="summary"
        :placeholder="t('spaces.richtext.toggle.placeholder')"
        data-testid="toggle-block-summary"
        class="min-w-0 flex-1 bg-transparent text-[0.96875rem] leading-[1.72] font-medium text-fg-primary outline-none placeholder:text-fg-tertiary/70"
        @input="updateSummary"
        @keydown.enter="focusBodyStart"
        @keydown.arrow-down="focusBodyStart"
      />
      <span v-else class="min-w-0 flex-1 text-[0.96875rem] leading-[1.72] font-medium text-fg-primary">
        {{ summary || t("spaces.richtext.toggle.title") }}
      </span>
    </div>

    <div v-show="isOpen" class="space-toggle-body pt-0.5 pl-7">
      <NodeViewContent />
    </div>
  </NodeViewWrapper>
</template>

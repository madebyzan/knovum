<script setup lang="ts">
import {
  Check,
  Code2,
  Download,
  Eye,
  FileText,
  GitBranch,
  Link2,
  MessageSquareQuote,
  MoreHorizontal,
  Network,
} from "@lucide/vue";
import type { Editor } from "@tiptap/vue-3";
import { computed, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import UiDropdownMenu from "../../../../shared/ui/UiDropdownMenu.vue";
import UiDropdownMenuItem from "../../../../shared/ui/UiDropdownMenuItem.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiKbd from "../../../../shared/ui/UiKbd.vue";
import UiKnovumAiIcon from "../../../../shared/ui/UiKnovumAiIcon.vue";
import UiSeparator from "../../../../shared/ui/UiSeparator.vue";
import { FormatToolbarIcon, PageWidthIcon } from "../editor-icons";
import SpaceTiptapSearch from "./SpaceTiptapSearch.vue";
import SpaceTiptapToolbar from "./SpaceTiptapToolbar.vue";

const props = defineProps<{
  kind: "note" | "markdown";
  editor: Editor | undefined;
  active: boolean;
  readOnly: boolean;
  showToolbar: boolean;
  fullWidth: boolean;
  viewMode: "document" | "mind-map";
  sourceMode: boolean;
  scrolled: boolean;
  wordCount: number;
  characterCount: number;
  backlinkCount?: number;
}>();

const emit = defineEmits<{
  openAi: [];
  askInChat: [];
  toggleToolbar: [];
  toggleFullWidth: [];
  setViewMode: [mode: "document" | "mind-map"];
  openRadialMap: [];
  toggleSourceMode: [];
  exportMarkdown: [];
  jumpToBacklinks: [];
}>();

const { t } = useI18n();
const search = useTemplateRef<InstanceType<typeof SpaceTiptapSearch>>("search");
const readingMinutes = computed(() =>
  props.wordCount > 0 ? Math.max(1, Math.ceil(props.wordCount / 220)) : 0,
);
const showInlineToolbar = computed(() =>
  Boolean(
    props.editor &&
    !props.readOnly &&
    props.showToolbar &&
    !props.sourceMode &&
    props.viewMode === "document",
  ),
);

defineExpose({
  showSearch: () => search.value?.show(),
});
</script>

<template>
  <header
    class="relative z-20 flex h-toolbar shrink-0 items-center gap-2 border-b bg-surface-canvas px-3 transition-colors duration-100 ease-standard"
    :class="scrolled || showInlineToolbar ? 'border-stroke-divider' : 'border-transparent'"
  >
    <div class="flex min-w-0 flex-1 items-center">
      <SpaceTiptapToolbar v-if="showInlineToolbar && editor" :editor="editor" class="min-w-0 flex-1" />
    </div>

    <div class="flex shrink-0 items-center gap-2">
      <div
        role="tablist"
        :aria-label="t('spaces.treeProjection.viewToggle.label')"
        class="inline-flex h-6 items-center rounded-md bg-surface-control p-0.5"
      >
        <button
          type="button"
          role="tab"
          data-testid="editor-view-document"
          :aria-selected="viewMode === 'document'"
          class="inline-flex h-5 items-center gap-1 rounded px-2 text-caption-sm font-medium transition-colors duration-100 ease-standard"
          :class="
            viewMode === 'document'
              ? 'bg-surface-raised text-fg-primary shadow-control'
              : 'text-fg-secondary hover:text-fg-primary'
          "
          @click="emit('setViewMode', 'document')"
        >
          <FileText class="size-3" :stroke-width="1.6" />
          <span>{{ t("spaces.treeProjection.viewToggle.document") }}</span>
        </button>
        <button
          type="button"
          role="tab"
          data-testid="editor-view-mind-map"
          :aria-selected="viewMode === 'mind-map'"
          class="inline-flex h-5 items-center gap-1 rounded px-2 text-caption-sm font-medium transition-colors duration-100 ease-standard"
          :class="
            viewMode === 'mind-map'
              ? 'bg-surface-raised text-fg-primary shadow-control'
              : 'text-fg-secondary hover:text-fg-primary'
          "
          @click="emit('setViewMode', 'mind-map')"
        >
          <GitBranch class="size-3" :stroke-width="1.6" />
          <span>{{ t("spaces.treeProjection.viewToggle.mindMap") }}</span>
        </button>
      </div>
      <button
        v-if="backlinkCount"
        type="button"
        data-testid="editor-backlinks-pill"
        :title="t('spaces.richtext.wikilink.backlinks.count', { count: backlinkCount }, backlinkCount)"
        class="inline-flex h-6 items-center gap-1 rounded-md bg-surface-control px-2 text-caption-sm font-medium text-fg-secondary tabular-nums transition-colors duration-100 ease-standard hover:bg-surface-control-hover hover:text-fg-primary focus-visible:outline-2 focus-visible:outline-stroke-focus"
        @click="emit('jumpToBacklinks')"
      >
        <Link2 class="size-3 text-fg-tertiary" :stroke-width="1.6" />
        <span>{{ backlinkCount }}</span>
      </button>
      <span
        v-if="wordCount || characterCount"
        class="hidden text-caption-sm text-fg-tertiary tabular-nums md:block"
      >
        {{ t("spaces.richtext.statistics.words", { count: wordCount }, wordCount)
        }}<template v-if="readingMinutes">
          · {{ t("spaces.richtext.statistics.readingMinutes", { count: readingMinutes }, readingMinutes) }}
        </template>
      </span>
      <SpaceTiptapSearch ref="search" v-if="editor && active && !sourceMode" :editor="editor" />
      <UiDropdownMenu align="end" :side-offset="6" class="w-56">
        <template #trigger>
          <UiIconButton
            data-testid="editor-page-menu"
            :label="t('spaces.richtext.modes.pageOptions')"
            size="sm"
          >
            <MoreHorizontal class="size-4" :stroke-width="1.6" />
          </UiIconButton>
        </template>
        <UiDropdownMenuItem v-if="editor && !sourceMode" @select="emit('openAi')">
          <UiKnovumAiIcon class="size-3.5 text-fg-secondary" />
          <span class="min-w-0 flex-1">{{ t("spaces.richtext.ai.panel.ask") }}</span>
          <UiKbd shortcut="$mod+J" />
        </UiDropdownMenuItem>
        <UiDropdownMenuItem @select="emit('askInChat')">
          <MessageSquareQuote class="size-3.5 text-fg-secondary" :stroke-width="1.6" />
          <span class="min-w-0 flex-1">{{ t("spaces.richtext.blockMenu.askInChat") }}</span>
        </UiDropdownMenuItem>
        <UiSeparator class="my-1" />
        <UiDropdownMenuItem v-if="!sourceMode" @select="emit('toggleToolbar')">
          <FormatToolbarIcon class="size-3.5 text-fg-secondary" :stroke-width="1.65" />
          <span class="min-w-0 flex-1">{{ t("spaces.richtext.modes.formattingBar") }}</span>
          <Check v-if="showToolbar" class="ml-auto size-3.5 text-fg-accent" :stroke-width="1.75" />
        </UiDropdownMenuItem>
        <UiDropdownMenuItem @select="emit('toggleFullWidth')">
          <PageWidthIcon class="size-3.5 text-fg-secondary" :stroke-width="1.65" />
          <span class="min-w-0 flex-1">{{ t("spaces.richtext.modes.fullWidth") }}</span>
          <Check v-if="fullWidth" class="ml-auto size-3.5 text-fg-accent" :stroke-width="1.75" />
        </UiDropdownMenuItem>
        <UiDropdownMenuItem v-if="kind === 'markdown'" @select="emit('toggleSourceMode')">
          <Eye v-if="sourceMode" class="size-3.5 text-fg-secondary" :stroke-width="1.6" />
          <Code2 v-else class="size-3.5 text-fg-secondary" :stroke-width="1.6" />
          <span class="min-w-0 flex-1">{{
            sourceMode ? t("spaces.richtext.modes.rich") : t("spaces.richtext.modes.source")
          }}</span>
        </UiDropdownMenuItem>
        <UiDropdownMenuItem @select="emit('openRadialMap')">
          <Network class="size-3.5 text-fg-secondary" :stroke-width="1.6" />
          <span class="min-w-0 flex-1">{{ t("spaces.treeProjection.radial.title") }}</span>
        </UiDropdownMenuItem>
        <UiSeparator class="my-1" />
        <UiDropdownMenuItem @select="emit('exportMarkdown')">
          <Download class="size-3.5 text-fg-secondary" :stroke-width="1.6" />
          <span class="min-w-0 flex-1">{{ t("spaces.importExport.markdown.export") }}</span>
        </UiDropdownMenuItem>
      </UiDropdownMenu>
    </div>
  </header>
</template>

<script setup lang="ts">
import { ChevronRight, Crosshair, FileText, X } from "@lucide/vue";
import { computed, nextTick, shallowRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { parseKnovumNodeHref } from "../../../../shared/contracts/link-destination";
import { useDocumentTheme } from "../../../../shared/dom/use-document-theme";
import { highlightContainerCodeBlocks } from "../../../../shared/rich-content/code-highlighting/highlighter";
import type { LightboxImage } from "../../../../shared/rich-content/markdown/image-group-layout";
import type { MarkdownCitations } from "../../../../shared/rich-content/markdown/renderer";
import UiImageLightbox from "../../../../shared/rich-content/UiImageLightbox.vue";
import UiMarkdown from "../../../../shared/rich-content/UiMarkdown.vue";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiScrollEdgeFade from "../../../../shared/ui/UiScrollEdgeFade.vue";
import type { MindMapNodeProjection } from "../../model/mind-map/document";
import { SPACE_COMMAND_SHORTCUTS } from "../../model/space-command-shortcuts";

const props = defineProps<{
  nodeProjection: MindMapNodeProjection;
  bodyMarkdown: string;
  citations: MarkdownCitations;
  resolvedWikiLinks?: ReadonlySet<string> | undefined;
}>();

const emit = defineEmits<{
  jumpToSection: [];
  focusNode: [];
  openCitationIndex: [index: number];
  openWikiLink: [targetTitle: string];
  openSpaceNode: [nodeId: string];
  dismiss: [];
}>();

const { t } = useI18n();
const { isDark } = useDocumentTheme();
const bodyHost = useTemplateRef<HTMLElement>("bodyHost");

const lightboxOpen = shallowRef(false);
const lightboxImages = shallowRef<readonly LightboxImage[]>([]);
const lightboxIndex = shallowRef(0);

const isLeafListItem = computed(
  () =>
    !props.nodeProjection.isRoot &&
    !props.nodeProjection.isMediaNode &&
    props.nodeProjection.node.type !== "heading" &&
    props.nodeProjection.notesCount === 0 &&
    props.nodeProjection.childCount === 0,
);
const canJumpToSection = computed(() => props.nodeProjection.nearestHeadingIndex !== undefined);

watch(
  [bodyHost, () => props.bodyMarkdown, isDark],
  async ([container, content]) => {
    if (!container || !content) return;
    await nextTick();
    if (!container.querySelector("pre > code")) return;
    await highlightContainerCodeBlocks(container, isDark.value ? "dark" : "light");
  },
  { immediate: true, flush: "post" },
);

function openImageLightboxFromElement(clickedImg: HTMLImageElement) {
  const scope = clickedImg.closest(".ui-image-group") ?? bodyHost.value;
  const images = scope ? [...scope.querySelectorAll<HTMLImageElement>("img[src]")] : [clickedImg];
  const items: LightboxImage[] = [];
  let startIndex = 0;
  for (const img of images) {
    const src = img.getAttribute("src")?.trim();
    if (!src) continue;
    if (img === clickedImg) startIndex = items.length;
    items.push({ src, caption: img.getAttribute("alt")?.trim() ?? "" });
  }
  if (!items.length) return;
  lightboxImages.value = items;
  lightboxIndex.value = startIndex;
  lightboxOpen.value = true;
}

function handleBodyClick(event: MouseEvent) {
  const target = event.target instanceof Element ? event.target : null;
  if (!target) return;

  const anchor = target.closest<HTMLAnchorElement>("a[href]");
  if (anchor) {
    const nodeId = parseKnovumNodeHref(anchor.getAttribute("href") ?? "");
    if (nodeId) {
      event.preventDefault();
      emit("openSpaceNode", nodeId);
      return;
    }
  }

  if (target.closest("[data-image-compare='true']")) return;
  const img = target.closest<HTMLImageElement>("img[src]");
  if (img) openImageLightboxFromElement(img);
}
</script>

<template>
  <aside
    data-mind-map-overlay
    data-testid="mind-map-branch-inspector"
    :aria-label="nodeProjection.label"
    class="pointer-events-auto absolute top-3 right-3 z-20 flex max-h-[min(520px,calc(100%-84px))] w-[388px] max-w-[calc(100%-24px)] flex-col overflow-hidden rounded-panel border border-stroke-default bg-surface-raised/96 shadow-panel backdrop-blur-md"
  >
    <header class="flex shrink-0 items-start gap-2 border-b border-stroke-divider px-4 py-3">
      <div class="min-w-0 flex-1">
        <div
          v-if="nodeProjection.breadcrumbs.length"
          class="mb-1 flex flex-wrap items-center gap-1 text-caption-sm text-fg-tertiary"
        >
          <template v-for="(crumb, index) in nodeProjection.breadcrumbs" :key="`${index}-${crumb}`">
            <ChevronRight v-if="index > 0" class="size-3 shrink-0 opacity-60" :stroke-width="1.6" />
            <span class="truncate">{{ crumb }}</span>
          </template>
        </div>
        <h3
          v-if="!isLeafListItem"
          class="text-title-sm leading-snug font-semibold break-words text-fg-primary select-text"
        >
          {{ nodeProjection.label }}
        </h3>
      </div>
      <UiIconButton
        size="sm"
        :label="t('common.close')"
        tooltip
        tooltip-side="left"
        class="-mt-0.5 -mr-1 shrink-0 text-fg-tertiary"
        @click="emit('dismiss')"
      >
        <X class="size-3.5" :stroke-width="1.6" />
      </UiIconButton>
    </header>

    <div class="relative flex min-h-0 flex-1 flex-col overflow-hidden">
      <UiScrollEdgeFade surface="raised" top-class="h-3" bottom-class="h-5" />
      <div
        ref="bodyHost"
        class="mind-map-inspector-body [container-type:inline-size] min-h-0 flex-1 overflow-y-auto px-4 py-3.5"
        @click="handleBodyClick"
      >
        <UiMarkdown
          v-if="bodyMarkdown"
          :content="bodyMarkdown"
          :citations="citations"
          :resolved-wiki-links="resolvedWikiLinks"
          :wiki-links="resolvedWikiLinks ? true : 'preview'"
          class="text-body text-fg-primary"
          @cite="emit('openCitationIndex', $event)"
          @wikilink="emit('openWikiLink', $event)"
        />
        <p v-else class="py-3 text-caption text-fg-tertiary">
          {{ t("spaces.mindMap.inspector.emptyBranch") }}
        </p>
      </div>
    </div>

    <footer
      class="flex shrink-0 items-center justify-between gap-2 border-t border-stroke-divider bg-surface-panel/70 px-3 py-2"
    >
      <UiIconButton
        size="sm"
        data-testid="mind-map-focus-node"
        :label="t('spaces.mindMap.actions.focusBranch')"
        :shortcut="SPACE_COMMAND_SHORTCUTS.zoomToSelection"
        tooltip
        tooltip-side="top"
        class="shrink-0"
        @click="emit('focusNode')"
      >
        <Crosshair class="size-3.5" :stroke-width="1.6" />
      </UiIconButton>
      <UiButton
        v-if="canJumpToSection"
        size="sm"
        variant="secondary"
        data-testid="mind-map-jump-doc"
        class="whitespace-nowrap"
        @click="emit('jumpToSection')"
      >
        <FileText class="size-3.5 shrink-0" :stroke-width="1.6" />
        <span>{{ t("spaces.mindMap.actions.jumpToSection") }}</span>
      </UiButton>
    </footer>

    <UiImageLightbox
      :open="lightboxOpen"
      :images="lightboxImages"
      :initial-index="lightboxIndex"
      @close="lightboxOpen = false"
    />
  </aside>
</template>

<style scoped>
.mind-map-inspector-body :deep(img) {
  cursor: zoom-in;
}
.mind-map-inspector-body :deep(.ui-markdown > p > img) {
  margin-inline: auto;
  max-height: 15rem;
  object-fit: contain;
}
.mind-map-inspector-body :deep(figure.ui-md-video video) {
  max-height: 14rem;
}
.mind-map-inspector-body :deep(table) {
  display: block;
  overflow-x: auto;
  max-width: 100%;
}
</style>

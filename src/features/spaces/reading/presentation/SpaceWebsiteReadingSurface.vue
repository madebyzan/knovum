<script setup lang="ts">
import { Globe } from "@lucide/vue";
import { computed, nextTick, onMounted, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import UiButton from "../../../../shared/ui/UiButton.vue";
import UiOutlineRail, { type UiOutlineItem } from "../../../../shared/ui/UiOutlineRail.vue";
import UiScrollEdgeFade from "../../../../shared/ui/UiScrollEdgeFade.vue";
import type { KnowledgeLocator } from "../../model/knowledge/schema/chunk";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import type { SpaceWebsitePayload } from "../../model/nodes/node-payload";
import { openSpaceBrowserUrl } from "../../session/canvas/selection-actions";
import SpaceReaderProseToolbar from "./SpaceReaderProseToolbar.vue";
import SpaceWebsiteArticle from "./SpaceWebsiteArticle.vue";
import { useDomBlockFind } from "./use-dom-block-find";
import { useReaderActiveAnchor } from "./use-reader-active-anchor";
import { useReaderTypography } from "./use-reader-typography";

const props = defineProps<{
  node: SpaceCanvasNode<SpaceWebsitePayload>;
  locator?: KnowledgeLocator | undefined;
  locateNonce?: number | undefined;
  quote?: string | undefined;
}>();

const { t } = useI18n();
const typography = useReaderTypography();
const article = useTemplateRef<InstanceType<typeof SpaceWebsiteArticle>>("article");
const articleScroller = computed(() => article.value?.scroller ?? null);
const find = useDomBlockFind(articleScroller, {
  selector: "article h2, article p, article li, [data-website-section-body]",
});

const sections = computed(() => {
  const list = props.node.data.websiteSections;
  if (list?.length) return list;
  const fallback = props.node.data.contentPreview?.trim() || props.node.data.description?.trim();
  return fallback ? [{ heading: undefined, text: fallback }] : [];
});
const outlineItems = computed<readonly UiOutlineItem[]>(() => {
  const items = sections.value.flatMap((sec, index) =>
    sec.heading ? [{ id: String(index), label: sec.heading, level: 2 }] : [],
  );
  return items.length > 1 ? items : [];
});
const outlineAnchor = useReaderActiveAnchor({
  scroller: articleScroller,
  selector: "[data-section-index]",
  keyOf: (el) => el.dataset.sectionIndex,
  validIds: () => outlineItems.value.map((item) => item.id),
  sourceKey: () => [props.node.id, sections.value.length],
  enabled: () => outlineItems.value.length > 0,
});

function jumpToSection(id: string | number) {
  outlineAnchor.scrollTo(String(id), article.value?.sectionElement(id));
}

function openOriginalWeb() {
  if (!props.node.data.url) return;
  openSpaceBrowserUrl(props.node.data.url, props.node.data.pageTitle || props.node.data.title);
}

const activeIndex = computed(() => {
  const targetSection =
    props.locator?.location.kind === "website" ? props.locator.location.section : undefined;
  if (targetSection) {
    const byHeading = sections.value.findIndex((item) => item.heading === targetSection);
    if (byHeading >= 0) return byHeading;
  }
  const needle = props.quote?.trim();
  return needle ? sections.value.findIndex((item) => item.text.includes(needle)) : -1;
});

async function locateActiveSection() {
  if (activeIndex.value < 0) return;
  await nextTick();
  const section = article.value?.sectionElement(activeIndex.value);
  const mark = section?.querySelector<HTMLElement>("mark[data-citation-mark]");
  if (mark) {
    mark.scrollIntoView({ behavior: "smooth", block: "center" });
    return;
  }
  jumpToSection(activeIndex.value);
}

onMounted(() => void locateActiveSection());
watch(
  () => props.node.id,
  () => find.reset(),
  { immediate: true },
);
watch(
  () => [props.locator, props.quote, props.locateNonce, sections.value.length] as const,
  () => void locateActiveSection(),
  { flush: "post" },
);
</script>

<template>
  <div
    class="flex h-full min-h-0 flex-col bg-surface-canvas outline-none"
    tabindex="-1"
    @keydown="find.onKeyDown"
  >
    <SpaceReaderProseToolbar :find="find" :typography="typography">
      <template #leading>
        <UiButton
          v-if="node.data.url"
          size="sm"
          variant="ghost"
          class="gap-1.5 px-2 text-caption text-fg-secondary hover:text-fg-primary"
          :title="node.data.url"
          @click="openOriginalWeb"
        >
          <Globe class="size-3.5 text-fg-tertiary" :stroke-width="1.65" />
          <span>{{ t("spaces.canvas.nodeActions.openLink") }}</span>
        </UiButton>
      </template>
    </SpaceReaderProseToolbar>
    <div class="relative flex min-h-0 flex-1 flex-col overflow-hidden">
      <SpaceWebsiteArticle
        ref="article"
        :website="node.data"
        :sections="sections"
        :active-index="activeIndex"
        :quote="quote"
        :prose-style="typography.proseStyle.value"
        @open-original="openOriginalWeb"
      />
      <UiScrollEdgeFade surface="raised" />
      <UiOutlineRail
        :items="outlineItems"
        :active-id="outlineAnchor.activeId.value"
        :label="t('spaces.inspector.reader.outline')"
        @select="jumpToSection"
      />
    </div>
  </div>
</template>

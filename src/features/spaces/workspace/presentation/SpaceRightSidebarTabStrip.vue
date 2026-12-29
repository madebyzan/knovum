<script setup lang="ts">
import { Compass, Plus, X } from "@lucide/vue";
import { nextTick, reactive, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import type { Conversation } from "../../../../shared/contracts/generated/spaces/Conversation";
import { scrollChildIntoHorizontalView } from "../../../../shared/dom/scrollable-target";
import UiKnovumAiIcon from "../../../../shared/ui/UiKnovumAiIcon.vue";
import { useHorizontalEdgeFade } from "../../../../shared/ui/use-horizontal-edge-fade";
import SpacePublishPlatformMark from "../../publishing/presentation/SpacePublishPlatformMark.vue";
import type { EmbeddedBrowserTab } from "../../publishing/use-publish-browser";

const TAB_PILL_CLASS =
  "flex h-(--knovum-control-height-sm) shrink-0 items-center gap-1.5 rounded-lg bg-transparent text-label text-fg-tertiary outline-none transition-[background-color,color,box-shadow] duration-120 ease-standard hover:bg-surface-control/60 hover:text-fg-primary focus-visible:outline-1 focus-visible:-outline-offset-2 focus-visible:outline-stroke-focus data-[active=true]:bg-surface-raised data-[active=true]:font-medium data-[active=true]:text-fg-primary data-[active=true]:shadow-xs data-[active=true]:ring-1 data-[active=true]:ring-stroke-default/70 data-[active=true]:ring-inset data-[active=true]:hover:bg-surface-raised";

const TAB_CLOSE_CLASS =
  "grid size-4.5 shrink-0 place-items-center rounded text-fg-tertiary transition-colors duration-120 hover:bg-surface-control-hover hover:text-fg-primary focus-visible:outline-1 focus-visible:outline-stroke-focus";

const props = defineProps<{
  isChatMode: boolean;
  isNewTabActive: boolean;
  selectedConversationId: string | null;
  conversationTabs: readonly Conversation[];
  browserTabs: EmbeddedBrowserTab[];
  activeBrowserTabId: string | null;
}>();

const emit = defineEmits<{
  activateChatTab: [conversationId: string];
  activateEmptyChat: [];
  beginRename: [];
  activateBrowserTab: [tabId: string];
  closeBrowserTab: [tabId: string];
  closeNewTab: [];
}>();

const { t } = useI18n();
const tabsViewport = useTemplateRef<HTMLDivElement>("tabsViewport");
const { maskStyle: tabEdgeMaskStyle, sync: syncTabScrollEdges } = useHorizontalEdgeFade(tabsViewport);
const failedFavicons = reactive<Record<string, boolean>>({});

function markFaviconFailed(url: string | undefined) {
  if (url) failedFavicons[url] = true;
}

watch(
  [
    () => props.isChatMode,
    () => props.selectedConversationId,
    () => props.activeBrowserTabId,
    () => props.conversationTabs.length,
    () => props.browserTabs.length,
  ],
  async () => {
    await nextTick();
    scrollChildIntoHorizontalView(
      tabsViewport.value,
      tabsViewport.value?.querySelector<HTMLElement>('[data-active="true"]') ?? null,
    );
    syncTabScrollEdges();
  },
);
</script>

<template>
  <div
    ref="tabsViewport"
    role="tablist"
    :aria-label="t('spaces.conversation.title')"
    class="pointer-events-auto scrollbar-none flex min-w-0 items-center gap-1 overflow-x-auto py-1"
    :style="tabEdgeMaskStyle"
    @scroll.passive="syncTabScrollEdges"
  >
    <button
      v-for="tab in conversationTabs"
      :key="`chat-${tab.id}`"
      :data-active="isChatMode && tab.id === selectedConversationId"
      type="button"
      role="tab"
      :aria-selected="isChatMode && tab.id === selectedConversationId"
      :title="tab.title"
      :class="[TAB_PILL_CLASS, 'max-w-36 px-2.5']"
      @click="emit('activateChatTab', tab.id)"
      @dblclick="isChatMode && tab.id === selectedConversationId && emit('beginRename')"
    >
      <UiKnovumAiIcon class="size-3.5 shrink-0 text-fg-secondary" />
      <span class="truncate">{{ tab.title }}</span>
    </button>
    <button
      v-if="conversationTabs.length === 0"
      :data-active="isChatMode"
      type="button"
      role="tab"
      :aria-selected="isChatMode"
      :class="[TAB_PILL_CLASS, 'max-w-36 px-2.5']"
      @click="emit('activateEmptyChat')"
    >
      <UiKnovumAiIcon class="size-3.5 shrink-0 text-fg-secondary" />
      <span class="truncate">{{ t("spaces.conversation.title") }}</span>
    </button>
    <div
      v-for="tab in browserTabs"
      :key="`web-${tab.id}`"
      :data-active="!isChatMode && activeBrowserTabId === tab.id"
      :class="[TAB_PILL_CLASS, 'group max-w-40 pr-1.5 pl-2.5']"
    >
      <button
        type="button"
        role="tab"
        :aria-selected="!isChatMode && activeBrowserTabId === tab.id"
        class="flex h-full min-w-0 flex-1 items-center gap-1.5 text-left outline-none"
        :title="tab.title"
        @click="emit('activateBrowserTab', tab.id)"
      >
        <SpacePublishPlatformMark
          v-if="tab.platformId"
          :platform-id="tab.platformId"
          class="size-3.5 shrink-0"
        />
        <img
          v-else-if="tab.faviconUrl && !failedFavicons[tab.faviconUrl]"
          :src="tab.faviconUrl"
          alt=""
          class="size-3.5 shrink-0 rounded-sm object-contain"
          @error="markFaviconFailed(tab.faviconUrl)"
        />
        <Compass v-else class="size-3.5 shrink-0 text-fg-secondary" :stroke-width="1.6" />
        <span class="truncate">{{ tab.title }}</span>
      </button>
      <button
        type="button"
        :class="[
          TAB_CLOSE_CLASS,
          !isChatMode && activeBrowserTabId === tab.id
            ? ''
            : 'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 focus-visible:opacity-100',
        ]"
        :aria-label="t('common.close')"
        @click.stop="emit('closeBrowserTab', tab.id)"
      >
        <X class="size-3" :stroke-width="1.7" />
      </button>
    </div>
    <div v-if="isNewTabActive" data-active="true" :class="[TAB_PILL_CLASS, 'max-w-36 pr-1.5 pl-2.5']">
      <span role="tab" aria-selected="true" class="flex min-w-0 flex-1 items-center gap-1.5">
        <Plus class="size-3.5 shrink-0 text-fg-secondary" :stroke-width="1.65" />
        <span class="truncate">{{ t("spaces.publishing.browser.newTab") }}</span>
      </span>
      <button
        type="button"
        :class="TAB_CLOSE_CLASS"
        :aria-label="t('common.close')"
        @click.stop="emit('closeNewTab')"
      >
        <X class="size-3" :stroke-width="1.7" />
      </button>
    </div>
  </div>
</template>

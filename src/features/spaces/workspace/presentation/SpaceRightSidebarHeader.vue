<script setup lang="ts">
import { Compass, GitBranch, MoreHorizontal, Plus, X } from "@lucide/vue";
import { storeToRefs } from "pinia";
import { computed, nextTick, shallowRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import { scrollChildIntoHorizontalView } from "../../../../shared/dom/scrollable-target";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiDropdownMenu from "../../../../shared/ui/UiDropdownMenu.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiInput from "../../../../shared/ui/UiInput.vue";
import UiKnovumAiIcon from "../../../../shared/ui/UiKnovumAiIcon.vue";
import { useHorizontalEdgeFade } from "../../../../shared/ui/use-horizontal-edge-fade";
import { useConversationSessionStore } from "../../conversations/conversation-session-store";
import SpaceConversationHistory from "../../conversations/presentation/SpaceConversationHistory.vue";
import SpacePublishPlatformMark from "../../publishing/presentation/SpacePublishPlatformMark.vue";
import { usePublishBrowser } from "../../publishing/use-publish-browser";
import SpaceContextHeader from "../../session/presentation/SpaceContextHeader.vue";
import { useSpaceStore } from "../../session/space-store";

const MAX_VISIBLE_CHAT_TABS = 3;
const TAB_PILL_CLASS =
  "flex h-(--knovum-control-height-sm) shrink-0 items-center gap-1.5 rounded-md bg-(--knovum-tab-bg-inactive) text-label text-fg-secondary outline-none transition-colors duration-120 hover:bg-surface-control-hover hover:text-fg-primary focus-visible:outline-1 focus-visible:-outline-offset-2 focus-visible:outline-stroke-focus data-[active=true]:bg-surface-raised data-[active=true]:font-medium data-[active=true]:text-fg-primary data-[active=true]:shadow-control data-[active=true]:hover:bg-surface-raised";

const { t } = useI18n();
const spaceStore = useSpaceStore();
const session = useConversationSessionStore();
const browser = usePublishBrowser();
const {
  conversations,
  branches,
  selectedConversationId,
  selectedConversation,
  loading,
  conversationQuery,
  showingArchived,
} = storeToRefs(session);

const historyOpen = shallowRef(false);
const renaming = shallowRef(false);
const titleDraft = shallowRef("");
const titleInput = useTemplateRef<InstanceType<typeof UiInput>>("titleInput");
const tabsViewport = useTemplateRef<HTMLDivElement>("tabsViewport");
const { maskStyle: tabEdgeMaskStyle, sync: syncTabScrollEdges } = useHorizontalEdgeFade(tabsViewport);

const isChatMode = computed(() => spaceStore.rightSidebarMode === "chat");
const isNewTabActive = computed(
  () => spaceStore.rightSidebarMode === "browser" && !browser.activeTabId.value,
);

const visibleConversationTabs = computed(() => {
  const list = conversations.value;
  const active = selectedConversation.value;
  if (!list.length) return active ? [active] : [];
  const recent = list.slice(0, MAX_VISIBLE_CHAT_TABS);
  if (!active || recent.some((item) => item.id === active.id)) return recent;
  return [active, ...list.filter((item) => item.id !== active.id).slice(0, MAX_VISIBLE_CHAT_TABS - 1)];
});

async function beginRename() {
  if (!selectedConversation.value) return;
  titleDraft.value = selectedConversation.value.title;
  renaming.value = true;
  await nextTick();
  titleInput.value?.focus();
}

function activateChatTab(conversationId: string) {
  spaceStore.rightSidebarMode = "chat";
  if (conversationId !== selectedConversationId.value) void session.selectConversation(conversationId);
}

function activateBrowserTab(tabId: string) {
  browser.activeTabId.value = tabId;
  spaceStore.rightSidebarMode = "browser";
}

function openNewTab() {
  browser.activeTabId.value = null;
  spaceStore.rightSidebarMode = "browser";
}

async function closeBrowserTab(tabId: string) {
  const wasActive = spaceStore.rightSidebarMode === "browser" && browser.activeTabId.value === tabId;
  await browser.closeTab(tabId, { x: 0, y: 0, width: 1, height: 1 });
  if (wasActive && browser.tabs.value.length === 0) spaceStore.rightSidebarMode = "chat";
}

function closeNewTab() {
  const fallback = browser.tabs.value.at(-1);
  if (fallback) browser.activeTabId.value = fallback.id;
  else spaceStore.rightSidebarMode = "chat";
}

const chatActions = computed(() => [
  { label: t("common.rename"), onSelect: () => void beginRename() },
  { label: t("common.export"), onSelect: () => void session.exportSelected() },
  {
    label: t(showingArchived.value ? "common.restore" : "common.archive"),
    onSelect: () => void (showingArchived.value ? session.unarchiveSelected() : session.archiveSelected()),
  },
  { label: t("common.delete"), destructive: true, onSelect: () => void session.deleteSelected() },
]);

const branchItems = computed(() =>
  branches.value.map((id, index) => ({
    label: t("spaces.conversation.conversations.branchNumber", { number: index + 1 }),
    checked: selectedConversation.value?.branchId === id,
    onSelect: () =>
      void session.selectBranch(id).catch((cause: unknown) => toast.error(getErrorMessage(cause))),
  })),
);

watch(selectedConversation, (conversation) => {
  titleDraft.value = conversation?.title ?? "";
  renaming.value = false;
});

watch(
  [
    () => spaceStore.rightSidebarMode,
    selectedConversationId,
    () => browser.activeTabId.value,
    () => visibleConversationTabs.value.length,
    () => browser.tabs.value.length,
  ],
  async () => {
    await nextTick();
    const activeEl = tabsViewport.value?.querySelector<HTMLElement>('[data-active="true"]');
    scrollChildIntoHorizontalView(tabsViewport.value, activeEl ?? null);
    syncTabScrollEdges();
  },
);

async function saveTitle() {
  if (!renaming.value) return;
  await session.renameSelected(titleDraft.value);
  renaming.value = false;
}
</script>

<template>
  <SpaceContextHeader>
    <template #leading>
      <div class="flex min-w-0 flex-1 items-center gap-1 overflow-hidden">
        <UiInput
          v-if="renaming && isChatMode"
          ref="titleInput"
          v-model="titleDraft"
          size="sm"
          class="min-w-0 flex-1 text-label font-semibold"
          @blur="saveTitle"
          @commit.prevent="saveTitle"
          @cancel.prevent="renaming = false"
        />

        <template v-else>
          <div
            ref="tabsViewport"
            role="tablist"
            :aria-label="t('spaces.conversation.title')"
            class="pointer-events-auto scrollbar-none flex min-w-0 items-center gap-1 overflow-x-auto py-1"
            :style="tabEdgeMaskStyle"
            @scroll.passive="syncTabScrollEdges"
          >
            <button
              v-for="tab in visibleConversationTabs"
              :key="`chat-${tab.id}`"
              :data-active="isChatMode && tab.id === selectedConversationId"
              type="button"
              role="tab"
              :aria-selected="isChatMode && tab.id === selectedConversationId"
              :title="tab.title"
              :class="[TAB_PILL_CLASS, 'max-w-36 px-2.5']"
              @click="activateChatTab(tab.id)"
              @dblclick="isChatMode && tab.id === selectedConversationId && beginRename()"
            >
              <UiKnovumAiIcon class="size-3.5 shrink-0 text-fg-secondary" />
              <span class="truncate">{{ tab.title }}</span>
            </button>

            <button
              v-if="visibleConversationTabs.length === 0"
              :data-active="isChatMode"
              type="button"
              role="tab"
              :aria-selected="isChatMode"
              :class="[TAB_PILL_CLASS, 'max-w-36 px-2.5']"
              @click="spaceStore.rightSidebarMode = 'chat'"
            >
              <UiKnovumAiIcon class="size-3.5 shrink-0 text-fg-secondary" />
              <span class="truncate">{{ t("spaces.conversation.title") }}</span>
            </button>

            <div
              v-for="tab in browser.tabs.value"
              :key="`web-${tab.id}`"
              :data-active="!isChatMode && browser.activeTabId.value === tab.id"
              role="tab"
              :aria-selected="!isChatMode && browser.activeTabId.value === tab.id"
              :class="[TAB_PILL_CLASS, 'group max-w-40 pr-1.5 pl-2.5']"
            >
              <button
                type="button"
                class="flex min-w-0 flex-1 items-center gap-1.5 text-left outline-none"
                :title="tab.title"
                @click="activateBrowserTab(tab.id)"
              >
                <SpacePublishPlatformMark
                  v-if="tab.platformId"
                  :platform-id="tab.platformId"
                  class="size-3.5 shrink-0"
                />
                <Compass v-else class="size-3.5 shrink-0 text-fg-secondary" :stroke-width="1.6" />
                <span class="truncate">{{ tab.title }}</span>
              </button>
              <button
                type="button"
                class="rounded p-0.5 text-fg-tertiary opacity-70 transition-colors hover:bg-surface-control hover:text-fg-primary hover:opacity-100"
                :aria-label="t('common.close')"
                @click.stop="void closeBrowserTab(tab.id)"
              >
                <X class="size-3" :stroke-width="1.7" />
              </button>
            </div>

            <div
              v-if="isNewTabActive"
              data-active="true"
              role="tab"
              aria-selected="true"
              :class="[TAB_PILL_CLASS, 'max-w-36 pr-1.5 pl-2.5']"
            >
              <Plus class="size-3.5 shrink-0 text-fg-secondary" :stroke-width="1.65" />
              <span class="truncate">{{ t("spaces.publishing.browser.newTab") }}</span>
              <button
                type="button"
                class="rounded p-0.5 text-fg-tertiary transition-colors hover:bg-surface-control hover:text-fg-primary"
                :aria-label="t('common.close')"
                @click.stop="closeNewTab"
              >
                <X class="size-3" :stroke-width="1.7" />
              </button>
            </div>
          </div>

          <UiIconButton
            :label="t('spaces.publishing.browser.newTab')"
            size="sm"
            tooltip
            class="shrink-0"
            @click="openNewTab"
          >
            <Plus class="size-3.5" :stroke-width="1.65" />
          </UiIconButton>
        </template>
      </div>
    </template>

    <template #actions>
      <template v-if="isChatMode">
        <UiDropdownMenu v-if="branches.length > 1" :items="branchItems" align="end">
          <template #trigger>
            <UiButton size="sm" variant="ghost" :disabled="loading" class="gap-1 text-fg-secondary">
              <GitBranch class="size-3.5" />
              {{
                t("spaces.conversation.conversations.branchNumber", {
                  number: branches.indexOf(selectedConversation?.branchId ?? "") + 1,
                })
              }}
            </UiButton>
          </template>
        </UiDropdownMenu>
        <SpaceConversationHistory
          v-model:open="historyOpen"
          v-model:query="conversationQuery"
          v-model:archived="showingArchived"
          :conversations="conversations"
          :selected-id="selectedConversationId"
          @select="activateChatTab"
          @refresh="session.refreshConversations"
        />
        <UiDropdownMenu v-if="selectedConversation" :items="chatActions">
          <template #trigger>
            <UiIconButton
              :label="t('spaces.conversation.conversations.actions')"
              :title="t('spaces.conversation.conversations.actions')"
              size="sm"
            >
              <MoreHorizontal class="size-3.5" :stroke-width="1.6" />
            </UiIconButton>
          </template>
        </UiDropdownMenu>
      </template>
    </template>
  </SpaceContextHeader>
</template>

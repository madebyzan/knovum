<script setup lang="ts">
import { Ellipsis, GitBranch, Plus } from "@lucide/vue";
import { storeToRefs } from "pinia";
import { computed, inject, nextTick, shallowRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import { workspaceRightSidebarKey } from "../../../../shared/contracts/workspace-right-sidebar";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiDropdownMenu from "../../../../shared/ui/UiDropdownMenu.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiInput from "../../../../shared/ui/UiInput.vue";
import { useConversationSessionStore } from "../../conversations/conversation-session-store";
import SpaceConversationHistory from "../../conversations/presentation/SpaceConversationHistory.vue";
import { usePublishBrowser } from "../../publishing/use-publish-browser";
import SpaceContextHeader from "../../session/presentation/SpaceContextHeader.vue";
import type { CloseRightSidebarTabsResult } from "../../session/right-sidebar-tab-store";
import { useRightSidebarTabStore } from "../../session/right-sidebar-tab-store";
import SpaceRightSidebarTabStrip from "./SpaceRightSidebarTabStrip.vue";
import { useRightSidebarTabMenu } from "./use-right-sidebar-tab-menu";
import { useRightSidebarTabViews } from "./use-right-sidebar-tab-views";

const { t } = useI18n();
const rightSidebar = inject(workspaceRightSidebarKey, undefined);
const tabStore = useRightSidebarTabStore();
const session = useConversationSessionStore();
const browser = usePublishBrowser();
const tabViews = useRightSidebarTabViews();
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
let savingTitle = false;
const titleInput = useTemplateRef<InstanceType<typeof UiInput>>("titleInput");

const isChatActive = computed(() => tabStore.activeTab?.kind === "chat");

function syncActiveTab() {
  const active = tabStore.activeTab;
  if (!active) return;
  if (active.kind === "browser") {
    browser.activeTabId.value = active.browserTabId;
    return;
  }
  if (active.kind === "new-tab") {
    browser.activeTabId.value = null;
    return;
  }
  if (active.conversationId !== (selectedConversationId.value ?? "")) {
    void session.selectConversation(active.conversationId);
  }
}

function finalizeClose(result: CloseRightSidebarTabsResult) {
  for (const removed of result.removed) {
    if (removed.kind === "browser") void browser.closeTab(removed.browserTabId);
  }
  if (result.collapsed) {
    rightSidebar?.close();
    return;
  }
  syncActiveTab();
}

async function runBrowserTabAction(action: () => Promise<void>) {
  try {
    await action();
  } catch (cause) {
    toast.error(getErrorMessage(cause));
  }
}

const openTabMenu = useRightSidebarTabMenu({
  closeTab: (tabId) => finalizeClose(tabStore.closeTab(tabId)),
  closeOtherTabs: (tabId) => finalizeClose(tabStore.closeOtherTabs(tabId)),
  closeTabsToRight: (tabId) => finalizeClose(tabStore.closeTabsToRight(tabId)),
  reloadBrowserTab: (browserTabId) => void runBrowserTabAction(() => browser.reloadTab(browserTabId)),
  copyBrowserTabUrl: (browserTabId) =>
    void runBrowserTabAction(async () => {
      if (await browser.copyTabUrl(browserTabId)) toast.success(t("spaces.publishing.browser.urlCopied"));
    }),
  openBrowserTabExternal: (browserTabId) =>
    void runBrowserTabAction(() => browser.openTabInExternalBrowser(browserTabId)),
});

function activateTab(tabId: string) {
  if (!tabStore.activateTab(tabId)) return;
  syncActiveTab();
}

function selectConversationFromHistory(conversationId: string) {
  tabStore.openChatTab(conversationId);
  if (conversationId !== selectedConversationId.value) {
    void session.selectConversation(conversationId);
  }
}

function openNewTab() {
  browser.activeTabId.value = null;
  tabStore.openNewTab();
}

async function runChatAction(action: () => Promise<void>) {
  try {
    await action();
  } catch (cause) {
    toast.error(getErrorMessage(cause));
  }
}

async function beginRename() {
  if (!selectedConversation.value || !isChatActive.value) return;
  titleDraft.value = selectedConversation.value.title;
  renaming.value = true;
  await nextTick();
  titleInput.value?.focus();
}

const chatActions = computed(() => [
  { label: t("common.rename"), onSelect: () => void beginRename() },
  { label: t("common.export"), onSelect: () => void session.exportSelected() },
  {
    label: t(showingArchived.value ? "common.restore" : "common.archive"),
    onSelect: () =>
      void runChatAction(() =>
        showingArchived.value ? session.unarchiveSelected() : session.archiveSelected(),
      ),
  },
  {
    label: t("common.delete"),
    destructive: true,
    onSelect: () => void runChatAction(session.deleteSelected),
  },
]);

const branchItems = computed(() =>
  branches.value.map((id, index) => ({
    label: t("spaces.conversation.conversations.branchNumber", { number: index + 1 }),
    checked: selectedConversation.value?.branchId === id,
    onSelect: () => void runChatAction(() => session.selectBranch(id)),
  })),
);

watch(selectedConversation, (conversation) => {
  titleDraft.value = conversation?.title ?? "";
  renaming.value = false;
});

async function saveTitle() {
  if (!renaming.value || savingTitle) return;
  savingTitle = true;
  try {
    await session.renameSelected(titleDraft.value);
    renaming.value = false;
  } catch (cause) {
    toast.error(getErrorMessage(cause));
  } finally {
    savingTitle = false;
  }
}
</script>

<template>
  <SpaceContextHeader>
    <template #leading>
      <div class="flex min-w-0 flex-1 items-center gap-1 overflow-hidden">
        <UiInput
          v-if="renaming && isChatActive"
          ref="titleInput"
          v-model="titleDraft"
          size="sm"
          class="min-w-0 flex-1 text-label font-semibold"
          @blur="saveTitle"
          @commit.prevent="saveTitle"
          @cancel.prevent="renaming = false"
        />
        <template v-else>
          <SpaceRightSidebarTabStrip
            :tabs="tabViews"
            @activate="activateTab"
            @close="(tabId) => finalizeClose(tabStore.closeTab(tabId))"
            @context-menu="openTabMenu"
            @begin-rename="beginRename"
          />
          <UiIconButton
            :label="t('spaces.publishing.browser.newTab')"
            size="sm"
            tooltip
            tooltip-side="bottom"
            class="shrink-0"
            @click="openNewTab"
          >
            <Plus class="size-3.5" :stroke-width="1.6" />
          </UiIconButton>
        </template>
      </div>
    </template>
    <template #actions>
      <template v-if="isChatActive">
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
          @select="selectConversationFromHistory"
          @refresh="session.refreshConversations"
        />
        <UiDropdownMenu v-if="selectedConversation" :items="chatActions">
          <template #trigger>
            <UiIconButton
              :label="t('spaces.conversation.conversations.actions')"
              size="sm"
              tooltip
              tooltip-side="bottom"
            >
              <Ellipsis class="size-3.5" :stroke-width="1.6" />
            </UiIconButton>
          </template>
        </UiDropdownMenu>
      </template>
    </template>
  </SpaceContextHeader>
</template>

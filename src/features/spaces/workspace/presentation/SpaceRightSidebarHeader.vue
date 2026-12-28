<script setup lang="ts">
import { Compass, GitBranch, MoreHorizontal, Plus } from "@lucide/vue";
import { storeToRefs } from "pinia";
import { computed, nextTick, shallowRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiDropdownMenu from "../../../../shared/ui/UiDropdownMenu.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiInput from "../../../../shared/ui/UiInput.vue";
import { useConversationSessionStore } from "../../conversations/conversation-session-store";
import SpaceConversationHistory from "../../conversations/presentation/SpaceConversationHistory.vue";
import { usePublishBrowser } from "../../publishing/use-publish-browser";
import SpaceContextHeader from "../../session/presentation/SpaceContextHeader.vue";
import { useSpaceStore } from "../../session/space-store";
import SpaceRightSidebarTabStrip from "./SpaceRightSidebarTabStrip.vue";

const MAX_VISIBLE_CHAT_TABS = 3;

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
let savingTitle = false;
const titleInput = useTemplateRef<InstanceType<typeof UiInput>>("titleInput");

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

async function runChatAction(action: () => Promise<void>) {
  try {
    await action();
  } catch (cause) {
    toast.error(getErrorMessage(cause));
  }
}

async function beginRename() {
  if (!selectedConversation.value) return;
  titleDraft.value = selectedConversation.value.title;
  renaming.value = true;
  await nextTick();
  titleInput.value?.focus();
}

function startNewChat() {
  spaceStore.rightSidebarMode = "chat";
  void runChatAction(() => session.selectConversation(""));
}

function activateChatTab(conversationId: string) {
  spaceStore.rightSidebarMode = "chat";
  if (conversationId !== selectedConversationId.value) {
    void session.selectConversation(conversationId);
  }
}

function activateBrowserTab(tabId: string) {
  browser.activeTabId.value = tabId;
  spaceStore.rightSidebarMode = "browser";
}

function openNewBrowserTab() {
  browser.activeTabId.value = null;
  spaceStore.rightSidebarMode = "browser";
}

async function closeBrowserTab(tabId: string) {
  const wasActive = spaceStore.rightSidebarMode === "browser" && browser.activeTabId.value === tabId;
  await browser.closeTab(tabId);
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
          <SpaceRightSidebarTabStrip
            :is-chat-mode="isChatMode"
            :is-new-tab-active="isNewTabActive"
            :selected-conversation-id="selectedConversationId"
            :conversation-tabs="visibleConversationTabs"
            :browser-tabs="browser.tabs.value"
            :active-browser-tab-id="browser.activeTabId.value"
            @activate-chat-tab="activateChatTab"
            @activate-empty-chat="spaceStore.rightSidebarMode = 'chat'"
            @begin-rename="beginRename"
            @activate-browser-tab="activateBrowserTab"
            @close-browser-tab="(tabId) => void closeBrowserTab(tabId)"
            @close-new-tab="closeNewTab"
          />
          <UiIconButton
            v-if="isChatMode"
            :label="t('spaces.conversation.conversations.create')"
            size="sm"
            tooltip
            class="shrink-0"
            @click="startNewChat"
          >
            <Plus class="size-3.5" :stroke-width="1.65" />
          </UiIconButton>
          <UiIconButton
            :label="t('spaces.publishing.browser.newTab')"
            size="sm"
            tooltip
            class="shrink-0"
            @click="openNewBrowserTab"
          >
            <Compass v-if="isChatMode" class="size-3.5" :stroke-width="1.6" />
            <Plus v-else class="size-3.5" :stroke-width="1.65" />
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
            <UiIconButton :label="t('spaces.conversation.conversations.actions')" size="sm" tooltip>
              <MoreHorizontal class="size-3.5" :stroke-width="1.6" />
            </UiIconButton>
          </template>
        </UiDropdownMenu>
      </template>
    </template>
  </SpaceContextHeader>
</template>

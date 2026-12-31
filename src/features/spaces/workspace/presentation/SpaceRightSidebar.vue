<script setup lang="ts">
import { computed, defineAsyncComponent, inject, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { workspaceRightSidebarKey } from "../../../../shared/contracts/workspace-right-sidebar";
import { useConversationSessionStore } from "../../conversations/conversation-session-store";
import SpaceConversation from "../../conversations/presentation/SpaceConversation.vue";
import { mountBrowserRuntimeListeners, usePublishBrowser } from "../../publishing/use-publish-browser";
import { useRightSidebarTabStore } from "../../session/right-sidebar-tab-store";
import { useSpaceStore } from "../../session/space-store";
import SpaceRightSidebarHeader from "./SpaceRightSidebarHeader.vue";
import { useRightSidebarActions } from "./use-right-sidebar-actions";

const SpacePublishBrowserStage = defineAsyncComponent(
  () => import("../../publishing/presentation/SpacePublishBrowserStage.vue"),
);

const { t } = useI18n();
const store = useSpaceStore();
const session = useConversationSessionStore();
const browser = usePublishBrowser();
const tabStore = useRightSidebarTabStore();
const rightSidebar = inject(workspaceRightSidebarKey, undefined);
const { syncActiveSelection, closeActiveTab } = useRightSidebarActions();
const browserMounted = ref(false);

mountBrowserRuntimeListeners((download) => {
  if (download.success) {
    toast.success(t("spaces.publishing.browser.downloadCompleted", { file: download.fileName }));
  } else {
    toast.error(t("spaces.publishing.browser.downloadFailed", { file: download.fileName }));
  }
});

const activeKind = computed(() => tabStore.activeTab?.kind);
const isChatVisible = computed(() => activeKind.value === "chat");
const isBrowserVisible = computed(() => activeKind.value === "browser" || activeKind.value === "new-tab");

function handleOpenNewChat() {
  tabStore.openChatTab("");
  void session.selectConversation("");
}

watch(
  () => store.activeSpaceId,
  (spaceId) => {
    browser.activateSpace(spaceId);
    tabStore.activateSpace(spaceId);
    if (rightSidebar?.openState?.value !== false && tabStore.tabs.length === 0) {
      tabStore.ensureInitialTab(session.selectedConversationId ?? "");
    }
    syncActiveSelection();
  },
  { immediate: true },
);

watch(
  () => rightSidebar?.openState?.value,
  (open) => {
    if (open !== false && tabStore.tabs.length === 0) {
      tabStore.ensureInitialTab(session.selectedConversationId ?? "");
      syncActiveSelection();
    }
  },
  { immediate: true },
);

watch(
  activeKind,
  (kind) => {
    if (kind === "browser" || kind === "new-tab") browserMounted.value = true;
  },
  { immediate: true },
);

watch(
  () => browser.activeTabId.value,
  (browserTabId) => {
    if (!browserTabId) return;
    const alreadyTracked = tabStore.tabs.some(
      (tab) => tab.kind === "browser" && tab.browserTabId === browserTabId,
    );
    if (!alreadyTracked || tabStore.activeTab?.kind === "new-tab") {
      tabStore.openBrowserTab(browserTabId);
    }
  },
);

watch(
  () => session.selectedConversationId,
  (conversationId) => {
    const active = tabStore.activeTab;
    if (active?.kind === "chat" && conversationId && active.conversationId !== conversationId) {
      tabStore.rebindChatTab(active.id, conversationId);
    }
  },
);

watch(
  () => store.pendingBrowserUrl,
  (request) => {
    if (!request) return;
    const opened = browser.openUrlTab(request.url, request.title);
    if (opened) tabStore.openBrowserTab(opened.id);
    browserMounted.value = true;
    rightSidebar?.open();
    store.pendingBrowserUrl = undefined;
  },
  { immediate: true },
);
</script>

<template>
  <aside
    class="pointer-events-auto relative flex h-full w-full min-w-0 flex-col overflow-hidden bg-surface-panel select-none"
  >
    <SpaceRightSidebarHeader />
    <div v-show="isChatVisible" class="dock-pane min-h-0 flex-1 overflow-hidden select-text">
      <SpaceConversation class="h-full" />
    </div>
    <div v-if="browserMounted" v-show="isBrowserVisible" class="min-h-0 flex-1 overflow-hidden select-text">
      <SpacePublishBrowserStage
        :active="isBrowserVisible"
        class="h-full"
        @open-chat="handleOpenNewChat"
        @close-active-tab="closeActiveTab"
      />
    </div>
  </aside>
</template>

<style scoped>
.dock-pane {
  animation: dock-pane-enter 160ms cubic-bezier(0.22, 1, 0.36, 1);
}

@keyframes dock-pane-enter {
  from {
    opacity: 0.72;
    transform: translate3d(6px, 0, 0);
  }
  to {
    opacity: 1;
    transform: translate3d(0, 0, 0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .dock-pane {
    animation: none;
  }
}
</style>

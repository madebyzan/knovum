<script setup lang="ts">
import { computed, inject, shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { workspaceRightSidebarKey } from "../../../../shared/contracts/workspace-right-sidebar";
import { toast } from "../../../../shared/ui/toast";
import { mountBrowserRuntimeListeners, useSpaceBrowser } from "../../browser/use-space-browser";
import { useConversationSessionStore } from "../../conversations/conversation-session-store";
import type { RightSidebarTab } from "../../session/right-sidebar-tab";
import { useRightSidebarTabStore } from "../../session/right-sidebar-tab-store";
import { useSpaceStore } from "../../session/space-store";
import { provideRightSidebarPanels } from "./right-sidebar-panel-registry";
import SpaceRightSidebarHeader from "./SpaceRightSidebarHeader.vue";
import { useRightSidebarPanelsRegistration } from "./use-right-sidebar-panels";
import { useRightSidebarTabActions } from "./use-right-sidebar-tab-actions";

const { t } = useI18n();
const store = useSpaceStore();
const session = useConversationSessionStore();
const browser = useSpaceBrowser();
const tabStore = useRightSidebarTabStore();
const rightSidebar = inject(workspaceRightSidebarKey, undefined);

const registry = useRightSidebarPanelsRegistration();
provideRightSidebarPanels(registry);
const { syncActiveSelection } = useRightSidebarTabActions(registry);

mountBrowserRuntimeListeners((download) => {
  if (download.success) {
    toast.success(t("spaces.browser.downloadCompleted", { file: download.fileName }));
  } else {
    toast.error(t("spaces.browser.downloadFailed", { file: download.fileName }));
  }
});

const activeKind = computed(() => tabStore.activeTab?.kind);
const mountedKinds = shallowRef<ReadonlySet<RightSidebarTab["kind"]>>(
  new Set(registry.panels.filter((panel) => panel.mountPolicy === "keep-alive").map((panel) => panel.kind)),
);

watch(
  activeKind,
  (kind) => {
    if (!kind || mountedKinds.value.has(kind)) return;
    mountedKinds.value = new Set([...mountedKinds.value, kind]);
  },
  { immediate: true },
);

let syncedSpaceId: string | undefined;

watch(
  () => store.activeSpaceId,
  (spaceId) => {
    syncedSpaceId = spaceId;
    browser.activateSpace(spaceId);
    tabStore.activateSpace(spaceId);
    if (rightSidebar?.openState?.value !== false && tabStore.tabs.length === 0) {
      tabStore.ensureInitialTab(session.selectedConversationId ?? "");
    }
    syncActiveSelection();
  },
  { immediate: true, flush: "sync" },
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
    if (store.activeSpaceId !== syncedSpaceId) return;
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
    rightSidebar?.open();
    store.pendingBrowserUrl = undefined;
  },
  { immediate: true },
);

watch(
  () => store.askScopeRequest,
  (request) => {
    if (!request) return;
    tabStore.focusChatTab({
      conversationId: request.conversationId,
      restart: request.restart,
      fallbackConversationId: session.selectedConversationId,
    });
    syncActiveSelection();
    rightSidebar?.open();
  },
  { immediate: true, flush: "sync" },
);
</script>

<template>
  <aside
    class="pointer-events-auto relative flex h-full w-full min-w-0 flex-col overflow-hidden bg-surface-panel select-none"
  >
    <SpaceRightSidebarHeader />
    <template v-for="panel in registry.panels" :key="panel.kind">
      <div
        v-if="mountedKinds.has(panel.kind)"
        v-show="activeKind === panel.kind"
        class="min-h-0 flex-1 overflow-hidden select-text"
        :class="panel.animateEnter && 'dock-pane'"
      >
        <component :is="panel.component" :active="activeKind === panel.kind" class="h-full" />
      </div>
    </template>
  </aside>
</template>

<style scoped>
.dock-pane {
  animation: dock-pane-enter var(--knovum-motion-base) var(--ease-standard);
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

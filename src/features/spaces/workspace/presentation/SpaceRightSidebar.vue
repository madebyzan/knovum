<script setup lang="ts">
import { computed, defineAsyncComponent, inject, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import { toDesktopAssetUrl } from "../../../../foundation/desktop/asset-url";
import { workspaceRightSidebarKey } from "../../../../shared/contracts/workspace-right-sidebar";
import { toast } from "../../../../shared/ui/toast";
import { browserTabLabelFromUrl, faviconUrlFromUrl } from "../../browser/browser-url";
import {
  mountBrowserRuntimeListeners,
  useSpaceBrowser,
  type SpaceWebsiteEntry,
} from "../../browser/use-space-browser";
import { useConversationSessionStore } from "../../conversations/conversation-session-store";
import SpaceConversation from "../../conversations/presentation/SpaceConversation.vue";
import { useRightSidebarTabStore } from "../../session/right-sidebar-tab-store";
import { useSpaceStore } from "../../session/space-store";
import SpaceRightSidebarHeader from "./SpaceRightSidebarHeader.vue";
import { useRightSidebarTabActions } from "./use-right-sidebar-tab-actions";

const SpaceBrowserStage = defineAsyncComponent(
  () => import("../../browser/presentation/SpaceBrowserStage.vue"),
);

const { t } = useI18n();
const store = useSpaceStore();
const session = useConversationSessionStore();
const browser = useSpaceBrowser();
const tabStore = useRightSidebarTabStore();
const rightSidebar = inject(workspaceRightSidebarKey, undefined);
const { syncActiveSelection } = useRightSidebarTabActions();
const browserMounted = ref(false);

type SpaceNodeItem = (typeof store.nodes)[number];

mountBrowserRuntimeListeners((download) => {
  if (download.success) {
    toast.success(t("spaces.browser.downloadCompleted", { file: download.fileName }));
  } else {
    toast.error(t("spaces.browser.downloadFailed", { file: download.fileName }));
  }
});

const activeKind = computed(() => tabStore.activeTab?.kind);
const isChatVisible = computed(() => activeKind.value === "chat");
const isBrowserVisible = computed(() => activeKind.value === "browser" || activeKind.value === "new-tab");

function firstNonEmpty(values: readonly (string | undefined)[]): string | undefined {
  for (const value of values) {
    const trimmed = value?.trim();
    if (trimmed) return trimmed;
  }
  return undefined;
}

function toSpaceWebsiteEntry(node: SpaceNodeItem): SpaceWebsiteEntry | null {
  if (node.hidden || node.data.kind !== "website") return null;
  const url = node.data.url.trim();
  if (!url) return null;
  const host = browserTabLabelFromUrl(url);
  const title = firstNonEmpty([node.data.pageTitle, node.data.title, node.data.siteName]) ?? host;
  const faviconUrl = node.data.faviconPath
    ? toDesktopAssetUrl(node.data.faviconPath)
    : faviconUrlFromUrl(url);
  return { id: node.id, url, title, host, faviconUrl };
}

const spaceWebsites = computed<SpaceWebsiteEntry[]>(() => {
  const seenUrls = new Set<string>();
  const entries: SpaceWebsiteEntry[] = [];
  for (const node of store.nodes) {
    const entry = toSpaceWebsiteEntry(node);
    if (!entry || seenUrls.has(entry.url)) continue;
    seenUrls.add(entry.url);
    entries.push(entry);
  }
  return entries;
});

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
      <SpaceBrowserStage
        :active="isBrowserVisible"
        :websites="spaceWebsites"
        class="h-full"
        @open-chat="handleOpenNewChat"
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

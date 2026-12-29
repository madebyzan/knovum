<script setup lang="ts">
import { defineAsyncComponent, inject, ref, watch } from "vue";

import { workspaceRightSidebarKey } from "../../../../shared/contracts/workspace-right-sidebar";
import { useConversationSessionStore } from "../../conversations/conversation-session-store";
import SpaceConversation from "../../conversations/presentation/SpaceConversation.vue";
import { usePublishBrowser } from "../../publishing/use-publish-browser";
import { useSpaceStore } from "../../session/space-store";
import SpaceRightSidebarHeader from "./SpaceRightSidebarHeader.vue";

const SpacePublishBrowserStage = defineAsyncComponent(
  () => import("../../publishing/presentation/SpacePublishBrowserStage.vue"),
);

const store = useSpaceStore();
const session = useConversationSessionStore();
const browser = usePublishBrowser();
const rightSidebar = inject(workspaceRightSidebarKey, undefined);
const browserMounted = ref(false);

function handleOpenNewChat() {
  void session.selectConversation("");
  store.rightSidebarMode = "chat";
}

watch(
  () => store.rightSidebarMode,
  (mode) => {
    if (mode === "browser") browserMounted.value = true;
  },
  { immediate: true },
);

watch(
  () => store.pendingBrowserUrl,
  (request) => {
    if (!request) return;
    browser.openUrlTab(request.url, request.title);
    browserMounted.value = true;
    store.rightSidebarMode = "browser";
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
    <div
      v-show="store.rightSidebarMode === 'chat'"
      class="dock-pane min-h-0 flex-1 overflow-hidden select-text"
    >
      <SpaceConversation class="h-full" />
    </div>
    <div
      v-if="browserMounted"
      v-show="store.rightSidebarMode === 'browser'"
      class="min-h-0 flex-1 overflow-hidden select-text"
    >
      <SpacePublishBrowserStage
        :active="store.rightSidebarMode === 'browser'"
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

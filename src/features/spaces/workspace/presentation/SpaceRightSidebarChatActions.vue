<script setup lang="ts">
import { Ellipsis, GitBranch } from "@lucide/vue";
import { storeToRefs } from "pinia";
import { computed, shallowRef } from "vue";
import { useI18n } from "vue-i18n";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import { toast } from "../../../../shared/ui/toast";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiDropdownMenu from "../../../../shared/ui/UiDropdownMenu.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import { useConversationSessionStore } from "../../conversations/conversation-session-store";
import SpaceConversationHistory from "../../conversations/presentation/SpaceConversationHistory.vue";
import { useRightSidebarPanels } from "./right-sidebar-panel-registry";
import { useRightSidebarTabActions } from "./use-right-sidebar-tab-actions";

const { t } = useI18n();
const session = useConversationSessionStore();
const registry = useRightSidebarPanels();
const { openChatTab } = useRightSidebarTabActions();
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

async function runAction(action: () => Promise<void>) {
  try {
    await action();
  } catch (cause) {
    toast.error(getErrorMessage(cause));
  }
}

function selectConversationFromHistory(conversationId: string) {
  openChatTab(conversationId);
}

const chatActions = computed(() => [
  {
    label: t("common.rename"),
    onSelect: () => void registry.getPanel("chat")?.rename?.begin(),
  },
  { label: t("common.export"), onSelect: () => void session.exportSelected() },
  {
    label: t(showingArchived.value ? "common.restore" : "common.archive"),
    onSelect: () =>
      void runAction(() => (showingArchived.value ? session.unarchiveSelected() : session.archiveSelected())),
  },
  {
    label: t("common.delete"),
    destructive: true,
    onSelect: () => void runAction(session.deleteSelected),
  },
]);

const branchItems = computed(() =>
  branches.value.map((id, index) => ({
    label: t("spaces.conversation.conversations.branchNumber", { number: index + 1 }),
    checked: selectedConversation.value?.branchId === id,
    onSelect: () => void runAction(() => session.selectBranch(id)),
  })),
);
</script>

<template>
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

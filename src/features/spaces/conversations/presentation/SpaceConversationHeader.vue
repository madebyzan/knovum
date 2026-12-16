<script setup lang="ts">
import { GitBranch, MoreHorizontal, Plus } from "@lucide/vue";
import { storeToRefs } from "pinia";
import { computed, nextTick, shallowRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiDropdownMenu from "../../../../shared/ui/UiDropdownMenu.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiInput from "../../../../shared/ui/UiInput.vue";
import UiKnovumAiIcon from "../../../../shared/ui/UiKnovumAiIcon.vue";
import { useHorizontalEdgeFade } from "../../../../shared/ui/use-horizontal-edge-fade";
import SpaceContextHeader from "../../session/presentation/SpaceContextHeader.vue";
import { useConversationSessionStore } from "../conversation-session-store";
import SpaceConversationHistory from "./SpaceConversationHistory.vue";

const MAX_VISIBLE_TABS = 3;

const { t } = useI18n();
const session = useConversationSessionStore();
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

/**
 * Lightweight conversation tabs shown inline in Column 3's topbar:
 * always includes the active conversation plus up to 2 most recent threads for 1-click switching.
 */
const visibleConversationTabs = computed(() => {
  const list = conversations.value;
  if (!list.length) return [];
  const active = selectedConversation.value;
  const recent = list.slice(0, MAX_VISIBLE_TABS);
  if (!active || recent.some((item) => item.id === active.id)) return recent;
  return [active, ...list.filter((item) => item.id !== active.id).slice(0, MAX_VISIBLE_TABS - 1)];
});

async function beginRename() {
  if (!selectedConversation.value) return;
  titleDraft.value = selectedConversation.value.title;
  renaming.value = true;
  await nextTick();
  titleInput.value?.focus();
}

const actions = computed(() => [
  { label: t("common.rename"), onSelect: () => void beginRename() },
  { label: t("common.export"), onSelect: () => void session.exportSelected() },
  {
    label: t(showingArchived.value ? "common.restore" : "common.archive"),
    onSelect: () => void (showingArchived.value ? session.unarchiveSelected() : session.archiveSelected()),
  },
  {
    label: t("common.delete"),
    destructive: true,
    onSelect: () => void session.deleteSelected(),
  },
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
  [selectedConversationId, () => visibleConversationTabs.value.length],
  async ([conversationId]) => {
    await nextTick();
    if (conversationId) {
      tabsViewport.value
        ?.querySelector<HTMLElement>(`[data-conversation-tab-id="${CSS.escape(conversationId)}"]`)
        ?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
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
          v-if="renaming"
          ref="titleInput"
          v-model="titleDraft"
          size="sm"
          class="min-w-0 flex-1 text-label font-semibold"
          @blur="saveTitle"
          @commit.prevent="saveTitle"
          @cancel.prevent="renaming = false"
        />
        <template v-else-if="visibleConversationTabs.length">
          <div
            ref="tabsViewport"
            role="tablist"
            :aria-label="t('spaces.conversation.title')"
            class="flex min-w-0 items-center gap-1 overflow-x-auto py-0.5 scrollbar-none [&::-webkit-scrollbar]:hidden"
            :style="tabEdgeMaskStyle"
            @scroll.passive="syncTabScrollEdges"
          >
            <button
              v-for="tab in visibleConversationTabs"
              :key="tab.id"
              :data-conversation-tab-id="tab.id"
              type="button"
              role="tab"
              :aria-selected="tab.id === selectedConversationId"
              :title="tab.title"
              class="flex h-7 max-w-36 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-caption transition-colors duration-150"
              :class="
                tab.id === selectedConversationId
                  ? 'bg-surface-raised font-medium text-fg-primary shadow-2xs ring-1 ring-stroke-default'
                  : 'text-fg-secondary hover:bg-surface-control-hover/70 hover:text-fg-primary'
              "
              @click="tab.id !== selectedConversationId && session.selectConversation(tab.id)"
              @dblclick="tab.id === selectedConversationId && beginRename()"
            >
              <UiKnovumAiIcon
                v-if="tab.id === selectedConversationId"
                class="size-3.5 shrink-0 text-fg-secondary"
              />
              <span class="truncate">{{ tab.title }}</span>
            </button>
          </div>
          <UiIconButton
            :label="t('spaces.conversation.conversations.create')"
            size="sm"
            tooltip
            :disabled="loading"
            class="shrink-0"
            @click="session.selectConversation('')"
          >
            <Plus class="size-3.5" :stroke-width="1.6" />
          </UiIconButton>
        </template>
        <div v-else class="flex min-w-0 items-center gap-1.5 px-1">
          <UiKnovumAiIcon class="size-4 shrink-0 text-fg-secondary" />
          <h2 class="truncate text-label font-semibold tracking-title text-fg-primary">
            {{ t("spaces.conversation.title") }}
          </h2>
        </div>
      </div>
    </template>
    <template #actions>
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
        @select="session.selectConversation"
        @refresh="session.refreshConversations"
      />
      <UiDropdownMenu v-if="selectedConversation" :items="actions">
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
  </SpaceContextHeader>
</template>

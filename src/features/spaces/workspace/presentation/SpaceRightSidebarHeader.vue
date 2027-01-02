<script setup lang="ts">
import { Plus } from "@lucide/vue";
import { computed, nextTick, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiInput from "../../../../shared/ui/UiInput.vue";
import SpaceContextHeader from "../../session/presentation/SpaceContextHeader.vue";
import { useRightSidebarTabStore } from "../../session/right-sidebar-tab-store";
import { useRightSidebarPanels } from "./right-sidebar-panel-registry";
import SpaceRightSidebarTabStrip from "./SpaceRightSidebarTabStrip.vue";
import { useRightSidebarTabActions } from "./use-right-sidebar-tab-actions";
import { useRightSidebarTabMenu } from "./use-right-sidebar-tab-menu";
import { useRightSidebarTabViews } from "./use-right-sidebar-tab-views";

const { t } = useI18n();
const tabStore = useRightSidebarTabStore();
const registry = useRightSidebarPanels();
const tabViews = useRightSidebarTabViews();
const { activateTab, closeTab, closeOtherTabs, closeTabsToRight, openNewTab } = useRightSidebarTabActions();
const openTabMenu = useRightSidebarTabMenu({ closeTab, closeOtherTabs, closeTabsToRight });

const activePanel = computed(() =>
  tabStore.activeTab ? registry.getPanel(tabStore.activeTab.kind) : undefined,
);
const activeRename = computed(() => activePanel.value?.rename);
const titleInput = useTemplateRef<InstanceType<typeof UiInput>>("titleInput");

watch(
  () => activeRename.value?.editing.value ?? false,
  async (editing) => {
    if (!editing) return;
    await nextTick();
    titleInput.value?.focus();
  },
);

function beginRename() {
  void activeRename.value?.begin();
}

function updateRenameDraft(value: string) {
  if (activeRename.value) activeRename.value.draft.value = value;
}
</script>

<template>
  <SpaceContextHeader>
    <template #leading>
      <div class="flex min-w-0 flex-1 items-center gap-1 overflow-hidden">
        <UiInput
          v-if="activeRename?.editing.value"
          ref="titleInput"
          :model-value="activeRename.draft.value"
          size="sm"
          class="min-w-0 flex-1 text-label font-semibold"
          @update:model-value="updateRenameDraft"
          @blur="void activeRename.commit()"
          @commit.prevent="void activeRename.commit()"
          @cancel.prevent="activeRename.cancel()"
        />
        <template v-else>
          <SpaceRightSidebarTabStrip
            :tabs="tabViews"
            @activate="activateTab"
            @close="closeTab"
            @context-menu="openTabMenu"
            @begin-rename="beginRename"
          />
          <UiIconButton
            :label="t('spaces.browser.newTab')"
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
      <component :is="activePanel.headerActions" v-if="activePanel?.headerActions" />
    </template>
  </SpaceContextHeader>
</template>

<script setup lang="ts">
import { ChevronDown, Plus } from "@lucide/vue";
import { useResizeObserver } from "@vueuse/core";
import { isString } from "es-toolkit";
import { storeToRefs } from "pinia";
import { TabsList, TabsRoot } from "reka-ui";
import { computed, nextTick, onMounted, shallowRef, useTemplateRef, watch, watchEffect } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute } from "vue-router";
import { toast } from "vue-sonner";

import { logDesktopError as logError } from "../../../../foundation/desktop/logger";
import { syncWorkspaceMenuState } from "../../../../foundation/desktop/workspace-menu";
import { formatErrorDiagnostic, getErrorMessage } from "../../../../foundation/errors/error-format";
import { isApplicationLeaveCancelled } from "../../../../shared/contracts/application-leave";
import UiDropdownMenu from "../../../../shared/ui/UiDropdownMenu.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import { useSpaceStore } from "../../session/space-store";
import SpaceLibraryToolbar from "./library/SpaceLibraryToolbar.vue";
import SpaceWorkbenchTab from "./SpaceWorkbenchTab.vue";
import { useWorkbenchTabMenu } from "./use-workbench-tab-menu";
import { useWorkbenchTabViews } from "./use-workbench-tab-views";

const store = useSpaceStore();
const route = useRoute();
const { activeTabId, pendingTabId, closedTabs, permanentTabId, surface } = storeToRefs(store);
const { locale, t } = useI18n();
const tabViews = useWorkbenchTabViews();
const tabsViewport = useTemplateRef<HTMLDivElement>("tabsViewport");
const canScrollLeft = shallowRef(false);
const canScrollRight = shallowRef(false);

function syncTabScrollEdges() {
  const el = tabsViewport.value;
  if (!el) {
    canScrollLeft.value = false;
    canScrollRight.value = false;
    return;
  }
  canScrollLeft.value = el.scrollLeft > 2;
  canScrollRight.value = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
}

useResizeObserver(tabsViewport, syncTabScrollEdges);

onMounted(() => {
  void nextTick(syncTabScrollEdges);
});

const tabEdgeMaskClass = computed(() => {
  if (canScrollLeft.value && canScrollRight.value) return "tabs-fade-both";
  if (canScrollLeft.value) return "tabs-fade-left";
  if (canScrollRight.value) return "tabs-fade-right";
  return "";
});

const overflowTabItems = computed(() =>
  tabViews.value.map((view) => ({
    label: view.title,
    checked: view.active,
    onSelect: () => activateTab(view.id),
  })),
);

function createSpace() {
  void store.createSpace(t("spaces.space.untitled")).catch(reportTabFailure);
}

/**
 * Opening a tab loads a work surface and commits the outgoing one, so the strip activates manually:
 * focus — from the secondary button that opens the tab menu or from roving arrow keys — only moves,
 * and Enter or Space opens the focused tab.
 */
function activateTab(tabId: unknown) {
  if (!isString(tabId)) throw new TypeError("Workbench tab identifiers must be strings");
  void store.activateTab(tabId).catch(reportTabFailure);
}

const showTabMenu = useWorkbenchTabMenu({
  createSpace,
  closeTab: (tabId) => void closeTabs(() => store.closeTab(tabId)),
  closeOtherTabs: (tabId) => void closeTabs(() => store.closeOtherTabs(tabId)),
  closeTabsToRight: (tabId) => void closeTabs(() => store.closeTabsToRight(tabId)),
});

/** Closing a tab keeps keyboard focus in the strip, on the tab that became active. */
async function closeTabs(operation: () => Promise<void>) {
  try {
    await operation();
    await nextTick();
    focusActiveTab();
    syncTabScrollEdges();
  } catch (error) {
    reportTabFailure(error);
  }
}

function focusActiveTab() {
  tabsViewport.value?.querySelector<HTMLElement>('[role="tab"][data-state="active"]')?.focus();
}

function reportTabFailure(error: unknown) {
  if (isApplicationLeaveCancelled(error)) return;
  toast.error(`${t("spaces.space.tabs.actionFailed")}: ${getErrorMessage(error)}`);
  void logError(`Workbench tab action failed: ${formatErrorDiagnostic(error)}`);
}

watch(
  [activeTabId, () => tabViews.value.length],
  async ([tabId]) => {
    await nextTick();
    if (tabId) {
      tabsViewport.value
        ?.querySelector<HTMLElement>(`[data-tab-id="${CSS.escape(tabId)}"]`)
        ?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
    syncTabScrollEdges();
  },
);

watchEffect(() => {
  void locale.value;
  void syncWorkspaceMenuState({
    workspaceActive: route.name === "spaces",
    canClose: Boolean(activeTabId.value) && activeTabId.value !== permanentTabId.value,
    canReopen: closedTabs.value.length > 0,
  }).catch((error) =>
    logError(`Failed to synchronize workspace menu state: ${formatErrorDiagnostic(error)}`),
  );
});
</script>

<template>
  <div class="flex min-w-0 flex-1 items-center gap-1">
    <SpaceLibraryToolbar v-if="surface.kind === 'library'" @create="createSpace" />
    <TabsRoot
      v-else
      activation-mode="manual"
      :model-value="pendingTabId ?? activeTabId ?? ''"
      class="flex min-w-0 flex-1 items-center gap-1"
      @update:model-value="activateTab"
    >
      <div
        ref="tabsViewport"
        class="flex max-w-full min-w-0 scrollbar-none items-center overflow-x-auto py-1 [&::-webkit-scrollbar]:hidden"
        :class="tabEdgeMaskClass"
        @scroll.passive="syncTabScrollEdges"
      >
        <TabsList :aria-label="t('spaces.space.tabs.label')" class="flex min-w-0 items-center gap-1">
          <SpaceWorkbenchTab
            v-for="view in tabViews"
            :key="view.id"
            :view="view"
            @close="closeTabs(() => store.closeTab(view.id))"
            @context-menu="showTabMenu(view)"
          />
        </TabsList>
      </div>
      <div class="flex shrink-0 items-center gap-0.5">
        <UiIconButton :label="t('spaces.space.new')" shortcut="$mod+T" size="sm" @click="createSpace">
          <Plus class="size-3.5" :stroke-width="1.6" />
        </UiIconButton>
        <UiDropdownMenu v-if="tabViews.length > 1" :items="overflowTabItems" align="end">
          <template #trigger>
            <UiIconButton :label="t('spaces.space.tabs.label')" size="sm">
              <ChevronDown class="size-3.5" :stroke-width="1.6" />
            </UiIconButton>
          </template>
        </UiDropdownMenu>
      </div>
    </TabsRoot>
  </div>
</template>

<style scoped>
.tabs-fade-left {
  mask-image: linear-gradient(to right, transparent 0, black 24px, black 100%);
  -webkit-mask-image: linear-gradient(to right, transparent 0, black 24px, black 100%);
}

.tabs-fade-right {
  mask-image: linear-gradient(to right, black 0, black calc(100% - 24px), transparent 100%);
  -webkit-mask-image: linear-gradient(to right, black 0, black calc(100% - 24px), transparent 100%);
}

.tabs-fade-both {
  mask-image: linear-gradient(
    to right,
    transparent 0,
    black 24px,
    black calc(100% - 24px),
    transparent 100%
  );
  -webkit-mask-image: linear-gradient(
    to right,
    transparent 0,
    black 24px,
    black calc(100% - 24px),
    transparent 100%
  );
}
</style>

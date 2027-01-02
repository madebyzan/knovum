<script setup lang="ts">
import { ChevronDown, Plus } from "@lucide/vue";
import { isString } from "es-toolkit";
import { storeToRefs } from "pinia";
import { TabsList, TabsRoot } from "reka-ui";
import { computed, nextTick, useTemplateRef, watch, watchEffect } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute } from "vue-router";

import { logDesktopError as logError } from "../../../../foundation/desktop/logger";
import { syncWorkspaceMenuState } from "../../../../foundation/desktop/workspace-menu";
import { formatErrorDiagnostic, getErrorMessage } from "../../../../foundation/errors/error-format";
import { isApplicationLeaveCancelled } from "../../../../shared/contracts/application-leave";
import { scrollChildIntoHorizontalView } from "../../../../shared/dom/scrollable-target";
import { toast } from "../../../../shared/ui/toast";
import UiDropdownMenu from "../../../../shared/ui/UiDropdownMenu.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import { useHorizontalEdgeFade } from "../../../../shared/ui/use-horizontal-edge-fade";
import SpacePublishCenterToolbar from "../../publishing/presentation/SpacePublishCenterToolbar.vue";
import { useSpaceStore } from "../../session/space-store";
import SpaceLibraryToolbar from "./library/SpaceLibraryToolbar.vue";
import SpaceWorkbenchTab from "./SpaceWorkbenchTab.vue";
import { useWorkbenchTabMenu } from "./use-workbench-tab-menu";
import { useWorkbenchTabViews } from "./use-workbench-tab-views";

const store = useSpaceStore();
const route = useRoute();
const { activeTabId, closedTabs, permanentTabId, surface } = storeToRefs(store);
const { locale, t } = useI18n();
const tabViews = useWorkbenchTabViews();
const tabsViewport = useTemplateRef<HTMLDivElement>("tabsViewport");
const { maskStyle: tabEdgeMaskStyle, sync: syncTabScrollEdges } = useHorizontalEdgeFade(tabsViewport);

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
 * Keyboard roving focus (arrow keys or context-menu focus) stays manual so Enter/Space activates,
 * while pointerdown on a tab switches immediately on Frame 0.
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

function handleTabsWheel(event: WheelEvent) {
  const viewport = tabsViewport.value;
  if (!viewport || viewport.scrollWidth <= viewport.clientWidth) return;
  if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
  event.preventDefault();
  viewport.scrollLeft += event.deltaY;
}

watch([activeTabId, () => tabViews.value.length], async ([tabId]) => {
  await nextTick();
  if (tabId) {
    const activeTab = tabsViewport.value?.querySelector<HTMLElement>(`[data-tab-id="${CSS.escape(tabId)}"]`);
    scrollChildIntoHorizontalView(tabsViewport.value, activeTab);
  }
  syncTabScrollEdges();
});

watchEffect(() => {
  void locale.value;
  const onSpaceSurface = surface.value.kind !== "library" && surface.value.kind !== "publishing";
  void syncWorkspaceMenuState({
    workspaceActive: route.name === "spaces",
    canClose: onSpaceSurface && Boolean(activeTabId.value) && activeTabId.value !== permanentTabId.value,
    canReopen: closedTabs.value.length > 0,
  }).catch((error) =>
    logError(`Failed to synchronize workspace menu state: ${formatErrorDiagnostic(error)}`),
  );
});
</script>

<template>
  <div class="flex min-w-0 flex-1 items-center gap-1">
    <SpaceLibraryToolbar v-if="surface.kind === 'library'" @create="createSpace" />
    <SpacePublishCenterToolbar v-else-if="surface.kind === 'publishing'" />
    <TabsRoot
      v-else
      activation-mode="manual"
      :model-value="activeTabId ?? ''"
      class="flex min-w-0 flex-1 items-center gap-1"
      @update:model-value="activateTab"
    >
      <div class="flex min-w-0 flex-1 items-center gap-1">
        <div
          ref="tabsViewport"
          class="pointer-events-auto scrollbar-none flex max-w-full min-w-0 items-center overflow-x-auto py-1 [&::-webkit-scrollbar]:hidden"
          :style="tabEdgeMaskStyle"
          @scroll.passive="syncTabScrollEdges"
          @wheel="handleTabsWheel"
        >
          <TabsList :aria-label="t('spaces.space.tabs.label')" class="flex min-w-0 items-center gap-1">
            <SpaceWorkbenchTab
              v-for="view in tabViews"
              :key="view.id"
              :view="view"
              @activate="activateTab(view.id)"
              @close="closeTabs(() => store.closeTab(view.id))"
              @context-menu="showTabMenu(view)"
            />
          </TabsList>
        </div>
        <UiIconButton
          class="shrink-0"
          :label="t('spaces.space.new')"
          shortcut="$mod+T"
          tooltip-side="bottom"
          size="sm"
          @click="createSpace"
        >
          <Plus class="size-3.5" :stroke-width="1.6" />
        </UiIconButton>
      </div>
      <UiDropdownMenu v-if="tabViews.length > 1" :items="overflowTabItems" align="end">
        <template #trigger>
          <UiIconButton
            class="shrink-0"
            :label="t('spaces.space.tabs.label')"
            tooltip
            tooltip-side="bottom"
            size="sm"
          >
            <ChevronDown class="size-3.5" :stroke-width="1.6" />
          </UiIconButton>
        </template>
      </UiDropdownMenu>
    </TabsRoot>
  </div>
</template>

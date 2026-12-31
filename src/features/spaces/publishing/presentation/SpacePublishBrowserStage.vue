<script setup lang="ts">
import { useElementSize } from "@vueuse/core";
import { computed, inject, nextTick, shallowRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { confirmAction } from "../../../../foundation/confirm-action/confirm-action";
import { getErrorMessage } from "../../../../foundation/errors/error-format";
import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import { overlayScopeVisibleKey } from "../../../../shared/contracts/overlay-scope-visibility";
import { workspaceRightSidebarKey } from "../../../../shared/contracts/workspace-right-sidebar";
import { hasOpenModalDialog } from "../../../../shared/ui/dialog-overlay-state";
import { MIN_BROWSER_ZOOM } from "../browser-preferences";
import { findInEmbeddedPublishBrowser } from "../publish-ipc";
import { PUBLISH_PLATFORM_LABEL_KEYS } from "../publish-labels";
import { usePublishBrowser } from "../use-publish-browser";
import {
  getBrowserDevicePreset,
  readPreferredDevicePresetId,
  writePreferredDevicePresetId,
  type BrowserDevicePresetId,
} from "./browser-device-presets";
import SpaceBrowserDeviceBar from "./SpaceBrowserDeviceBar.vue";
import SpaceBrowserFindBar from "./SpaceBrowserFindBar.vue";
import SpaceBrowserLoadingState from "./SpaceBrowserLoadingState.vue";
import SpaceBrowserNewTab from "./SpaceBrowserNewTab.vue";
import SpaceBrowserToolbar from "./SpaceBrowserToolbar.vue";
import { useBrowserShortcuts } from "./use-browser-shortcuts";
import { useWebviewBrowserHost } from "./use-webview-browser-host";

const props = defineProps<{ active: boolean }>();
const emit = defineEmits<{ openChat: []; closeActiveTab: [] }>();

const { t } = useI18n();
const browser = usePublishBrowser();
const scopeVisible = inject(overlayScopeVisibleKey, undefined);
const rightSidebar = inject(workspaceRightSidebarKey, undefined);
const sectionRef = useTemplateRef<HTMLElement>("sectionRef");
const stageRef = useTemplateRef<HTMLDivElement>("stageRef");
const viewportRef = useTemplateRef<HTMLDivElement>("viewportRef");
const { width: stageWidth, height: stageHeight } = useElementSize(stageRef);
const toolbarRef = useTemplateRef<InstanceType<typeof SpaceBrowserToolbar>>("toolbarRef");
const findBarRef = useTemplateRef<InstanceType<typeof SpaceBrowserFindBar>>("findBarRef");
const newTabRef = useTemplateRef<InstanceType<typeof SpaceBrowserNewTab>>("newTabRef");

const deviceBarOpen = shallowRef(false);
const devicePresetId = shallowRef<BrowserDevicePresetId>(readPreferredDevicePresetId());
const deviceRotated = shallowRef(false);
const autoMobileUa = shallowRef(false);
const findBarOpen = shallowRef(false);

const currentTab = computed(() => browser.activeTab());
const sidebarOpen = computed(() => rightSidebar?.openState?.value !== false);
const sidebarSliding = computed(() => Boolean(rightSidebar?.panelSliding?.value));
const geometryTransitioning = computed(() => Boolean(rightSidebar?.geometryTransitioning?.value));
const coveredByLeftPreview = computed(
  () => Boolean(rightSidebar?.expanded?.value) && Boolean(rightSidebar?.sidebarPreviewOpen?.value),
);

const stageInteractive = computed(
  () =>
    props.active &&
    scopeVisible?.value !== false &&
    !hasOpenModalDialog.value &&
    sidebarOpen.value &&
    !sidebarSliding.value &&
    !coveredByLeftPreview.value,
);
const shouldShowNativeWebview = computed(() => stageInteractive.value && Boolean(currentTab.value));

const activePreset = computed(() => getBrowserDevicePreset(devicePresetId.value));
const activeDeviceSize = computed<{ width: number; height: number } | null>(() => {
  if (!deviceBarOpen.value || !activePreset.value.width || !activePreset.value.height) return null;
  return deviceRotated.value
    ? { width: activePreset.value.height, height: activePreset.value.width }
    : { width: activePreset.value.width, height: activePreset.value.height };
});
const DEVICE_STAGE_PADDING_PX = 40;
const deviceScaleRatio = computed(() => {
  if (!activeDeviceSize.value) return null;
  const availW = Math.max(0, stageWidth.value - DEVICE_STAGE_PADDING_PX);
  const availH = Math.max(0, stageHeight.value - DEVICE_STAGE_PADDING_PX);
  if (availW <= 0 || availH <= 0) return 1;
  return Math.min(1, availW / activeDeviceSize.value.width, availH / activeDeviceSize.value.height);
});
const effectiveDeviceZoom = computed(() =>
  deviceScaleRatio.value === null ? null : Math.max(MIN_BROWSER_ZOOM, deviceScaleRatio.value),
);

const { measuredViewport } = useWebviewBrowserHost({
  stageRef,
  viewportRef,
  currentTab,
  shouldShow: shouldShowNativeWebview,
  geometryTransitioning,
  deviceScaleRatio: effectiveDeviceZoom,
  layoutTriggers: [deviceBarOpen, devicePresetId, deviceRotated, findBarOpen],
});

const displayedDeviceSize = computed(() => {
  if (!activeDeviceSize.value || deviceScaleRatio.value === null || effectiveDeviceZoom.value === null) {
    return measuredViewport;
  }
  const frameW = Math.round(activeDeviceSize.value.width * deviceScaleRatio.value);
  const frameH = Math.round(activeDeviceSize.value.height * deviceScaleRatio.value);
  return {
    width: Math.round(frameW / effectiveDeviceZoom.value),
    height: Math.round(frameH / effectiveDeviceZoom.value),
  };
});
const deviceScalePercent = computed(() =>
  effectiveDeviceZoom.value === null ? null : Math.round(effectiveDeviceZoom.value * 100),
);
const viewportFrameStyle = computed(() => {
  if (!activeDeviceSize.value || deviceScaleRatio.value === null) return undefined;
  return {
    width: `${Math.round(activeDeviceSize.value.width * deviceScaleRatio.value)}px`,
    height: `${Math.round(activeDeviceSize.value.height * deviceScaleRatio.value)}px`,
  };
});

async function runBrowserAction(action: () => Promise<void>) {
  try {
    await action();
  } catch (caught) {
    toast.error(getErrorMessage(caught));
  }
}

function handleOpenPlatform(platformId: SocialPlatformId) {
  browser.openPlatformTab(platformId, t(PUBLISH_PLATFORM_LABEL_KEYS[platformId]));
}

async function handleCopyUrl() {
  await runBrowserAction(async () => {
    if (await browser.copyActiveUrl()) toast.success(t("spaces.publishing.browser.urlCopied"));
  });
}

async function handleClearData() {
  const confirmed = await confirmAction({
    title: t("spaces.publishing.browser.clearData"),
    description: t("spaces.publishing.browser.clearDataConfirmDescription"),
    confirmLabel: t("common.confirm"),
    danger: true,
  });
  if (!confirmed) return;
  await runBrowserAction(async () => {
    await browser.clearActiveData();
    toast.success(t("spaces.publishing.browser.dataCleared"));
  });
}

function clearFindForTab(tabId: string): void {
  void findInEmbeddedPublishBrowser({ tabId, query: "", forward: true }).catch(() => undefined);
}

function openFindBar() {
  findBarOpen.value = true;
  void nextTick(() => findBarRef.value?.focusInput());
}

function closeFindBar() {
  if (!findBarOpen.value) return;
  findBarOpen.value = false;
  if (currentTab.value) clearFindForTab(currentTab.value.id);
}

function toggleFindBar() {
  if (findBarOpen.value) closeFindBar();
  else openFindBar();
}

useBrowserShortcuts({
  isActive: () => stageInteractive.value,
  isFocusScoped: (target) =>
    Boolean(rightSidebar?.expanded?.value) ||
    Boolean(target instanceof Node && sectionRef.value?.contains(target)),
  hasTab: () => Boolean(currentTab.value),
  currentZoom: () => currentTab.value?.zoom ?? 1,
  focusAddressBar: () =>
    currentTab.value ? toolbarRef.value?.focusAddressBar() : newTabRef.value?.focusOmnibar(),
  openFindBar,
  closeActiveTab: () => emit("closeActiveTab"),
  navigate: (action) => void runBrowserAction(() => browser.navigateActive(action)),
  setZoom: (zoom) => browser.setActiveZoom(zoom),
});

function toggleUserAgent() {
  if (!currentTab.value) return;
  autoMobileUa.value = false;
  browser.setActiveUserAgent(currentTab.value.userAgent === "mobile" ? "desktop" : "mobile");
}

watch(devicePresetId, (presetId) => {
  deviceRotated.value = false;
  writePreferredDevicePresetId(presetId);
});

watch([deviceBarOpen, activePreset], ([open, preset]) => {
  if (!open || !currentTab.value) return;
  if (preset.kind === "mobile") {
    autoMobileUa.value = true;
    browser.setActiveUserAgent("mobile");
  } else if (autoMobileUa.value) {
    autoMobileUa.value = false;
    browser.setActiveUserAgent("desktop");
  }
});

watch(
  () => currentTab.value?.id,
  (nextId, prevId) => {
    if (!findBarOpen.value || nextId === prevId) return;
    if (prevId) clearFindForTab(prevId);
    findBarOpen.value = false;
  },
);
</script>

<template>
  <section ref="sectionRef" class="flex h-full min-h-0 flex-col bg-surface-canvas">
    <SpaceBrowserToolbar
      v-if="currentTab"
      ref="toolbarRef"
      :url="currentTab.url"
      :loading="Boolean(currentTab.loading)"
      :zoom="currentTab.zoom ?? 1"
      :device-bar-open="deviceBarOpen"
      :can-go-back="currentTab.canGoBack !== false"
      :can-go-forward="currentTab.canGoForward !== false"
      :user-agent="currentTab.userAgent"
      @navigate="(action) => void runBrowserAction(() => browser.navigateActive(action))"
      @submit-url="(raw) => browser.navigateActiveToUrl(raw)"
      @toggle-device-bar="deviceBarOpen = !deviceBarOpen"
      @toggle-user-agent="toggleUserAgent"
      @toggle-find-bar="toggleFindBar"
      @open-external="void runBrowserAction(() => browser.openActiveInExternalBrowser())"
      @print="void runBrowserAction(() => browser.printActive())"
      @zoom-change="(zoom) => browser.setActiveZoom(zoom)"
      @copy-url="void handleCopyUrl()"
      @clear-data="void handleClearData()"
    />
    <SpaceBrowserDeviceBar
      v-if="currentTab && deviceBarOpen"
      v-model:preset-id="devicePresetId"
      :width="displayedDeviceSize.width"
      :height="displayedDeviceSize.height"
      :scale-percent="deviceScalePercent"
      @rotate="deviceRotated = !deviceRotated"
      @close="deviceBarOpen = false"
    />
    <SpaceBrowserFindBar
      v-if="currentTab && findBarOpen"
      :key="currentTab.id"
      ref="findBarRef"
      @find="(q, fwd) => void runBrowserAction(() => browser.findInActive(q, fwd))"
      @close="closeFindBar"
    />
    <div
      ref="stageRef"
      class="relative flex min-h-0 flex-1 overflow-hidden"
      :class="activeDeviceSize ? 'items-center justify-center bg-surface-chrome p-5' : 'bg-surface-canvas'"
    >
      <div
        ref="viewportRef"
        class="relative min-h-0"
        :class="
          activeDeviceSize
            ? [
                'shrink-0 bg-surface-raised shadow-panel ring-1 ring-stroke-strong',
                activePreset.roundedFrame ? 'rounded-xl' : 'rounded-lg',
              ]
            : 'h-full w-full bg-surface-canvas'
        "
        :style="viewportFrameStyle"
      >
        <SpaceBrowserNewTab
          v-if="!currentTab"
          ref="newTabRef"
          :autofocus="stageInteractive"
          class="h-full overflow-y-auto"
          @navigate="(raw) => browser.navigateActiveToUrl(raw)"
          @open-platform="handleOpenPlatform"
          @open-chat="emit('openChat')"
        />
        <SpaceBrowserLoadingState
          v-else-if="!currentTab.committed"
          :url="currentTab.url"
          :nav-seq="currentTab.navSeq"
          :favicon-url="currentTab.faviconUrl"
          @reload="void runBrowserAction(() => browser.navigateActive('reload'))"
          @open-external="void runBrowserAction(() => browser.openActiveInExternalBrowser())"
        />
      </div>
    </div>
  </section>
</template>

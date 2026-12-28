<script setup lang="ts">
import {
  computed,
  inject,
  nextTick,
  onBeforeUnmount,
  onMounted,
  reactive,
  shallowRef,
  useTemplateRef,
  watch,
} from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import type { EmbeddedPublishBounds } from "../../../../shared/contracts/generated/spaces/EmbeddedPublishBounds";
import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import { overlayScopeVisibleKey } from "../../../../shared/contracts/overlay-scope-visibility";
import { workspaceLayoutMotionKey } from "../../../../shared/contracts/workspace-layout-motion";
import { workspaceRightSidebarKey } from "../../../../shared/contracts/workspace-right-sidebar";
import { useSpaceStore } from "../../session/space-store";
import { PUBLISH_PLATFORM_LABEL_KEYS } from "../publish-labels";
import { usePublishBrowser } from "../use-publish-browser";
import SpaceBrowserDeviceBar from "./SpaceBrowserDeviceBar.vue";
import SpaceBrowserFindBar from "./SpaceBrowserFindBar.vue";
import SpaceBrowserNewTab from "./SpaceBrowserNewTab.vue";
import SpaceBrowserToolbar from "./SpaceBrowserToolbar.vue";

type DevicePresetId = "responsive" | "desktop" | "ipad-air" | "iphone-15-pro" | "iphone-se";

const DEVICE_DIMENSIONS: Readonly<Record<Exclude<DevicePresetId, "responsive">, [number, number]>> = {
  desktop: [1280, 800],
  "ipad-air": [820, 1180],
  "iphone-15-pro": [393, 852],
  "iphone-se": [375, 667],
};
const HIDDEN_BOUNDS: EmbeddedPublishBounds = { x: 0, y: 0, width: 1, height: 1 };

const props = defineProps<{ active: boolean }>();
const emit = defineEmits<{ openChat: [] }>();

const { t } = useI18n();
const browser = usePublishBrowser();
const spaceStore = useSpaceStore();
const scopeVisible = inject(overlayScopeVisibleKey, undefined);
const rightSidebar = inject(workspaceRightSidebarKey, undefined);
const layoutMotion = inject(workspaceLayoutMotionKey, undefined);
const stageRef = useTemplateRef<HTMLDivElement>("stageRef");
const viewportRef = useTemplateRef<HTMLDivElement>("viewportRef");
const findBarRef = useTemplateRef<InstanceType<typeof SpaceBrowserFindBar>>("findBarRef");

const deviceBarOpen = shallowRef(false);
const devicePresetId = shallowRef<DevicePresetId>("responsive");
const deviceRotated = shallowRef(false);
const findBarOpen = shallowRef(false);
const measuredViewport = reactive({ width: 0, height: 0 });

const currentTab = computed(() => browser.activeTab());
const hostVisible = computed(
  () => scopeVisible?.value !== false && rightSidebar?.openState?.value !== false && !layoutMotion?.value,
);
const shouldShowNativeWebview = computed(
  () =>
    props.active &&
    Boolean(currentTab.value) &&
    hostVisible.value &&
    !spaceStore.publishTargetNodeIds?.length,
);
const activeDeviceSize = computed<{ width: number; height: number } | null>(() => {
  if (!deviceBarOpen.value || devicePresetId.value === "responsive") return null;
  const [w, h] = DEVICE_DIMENSIONS[devicePresetId.value];
  return deviceRotated.value ? { width: h, height: w } : { width: w, height: h };
});
const displayedDeviceSize = computed(() => activeDeviceSize.value ?? measuredViewport);
const viewportFrameStyle = computed(() =>
  activeDeviceSize.value
    ? {
        width: `${activeDeviceSize.value.width}px`,
        height: `${activeDeviceSize.value.height}px`,
        maxWidth: "100%",
        maxHeight: "100%",
      }
    : undefined,
);

let resizeObserver: ResizeObserver | undefined;
let syncRafId: number | null = null;
let lastSyncSignature = "";

function measureBounds(): EmbeddedPublishBounds {
  const el = viewportRef.value;
  if (!el) return HIDDEN_BOUNDS;
  const rect = el.getBoundingClientRect();
  return {
    x: Math.round(rect.left),
    y: Math.round(rect.top),
    width: Math.max(1, Math.round(rect.width)),
    height: Math.max(1, Math.round(rect.height)),
  };
}

function flushNativeBounds() {
  const bounds = measureBounds();
  measuredViewport.width = bounds.width;
  measuredViewport.height = bounds.height;
  const visible = shouldShowNativeWebview.value && bounds.width > 10 && bounds.height > 10;
  const signature = visible
    ? `${currentTab.value?.id ?? ""}:${bounds.x}:${bounds.y}:${bounds.width}:${bounds.height}:1`
    : "hidden";
  if (signature === lastSyncSignature) return;
  lastSyncSignature = signature;
  void browser.syncActiveBounds(bounds, visible);
}

function scheduleSyncNativeBounds() {
  if (!shouldShowNativeWebview.value) {
    if (syncRafId !== null) {
      cancelAnimationFrame(syncRafId);
      syncRafId = null;
    }
    if (lastSyncSignature !== "hidden") {
      lastSyncSignature = "hidden";
      void browser.hideAllTabs(HIDDEN_BOUNDS);
    }
    return;
  }
  if (syncRafId !== null) return;
  syncRafId = requestAnimationFrame(() => {
    syncRafId = null;
    flushNativeBounds();
  });
}

async function runBrowserAction(action: () => Promise<void>) {
  try {
    await action();
  } catch (caught) {
    toast.error(getErrorMessage(caught));
  }
}

async function handleOpenPlatform(platformId: SocialPlatformId) {
  await runBrowserAction(async () => {
    await nextTick();
    lastSyncSignature = "";
    await browser.openPlatformTab(platformId, t(PUBLISH_PLATFORM_LABEL_KEYS[platformId]), measureBounds());
    scheduleSyncNativeBounds();
  });
}

async function handleSubmitUrl(rawUrl: string) {
  await runBrowserAction(async () => {
    await nextTick();
    lastSyncSignature = "";
    await browser.navigateActiveToUrl(rawUrl, measureBounds());
    scheduleSyncNativeBounds();
  });
}

async function handleCopyUrl() {
  await runBrowserAction(async () => {
    if (await browser.copyActiveUrl()) toast.success(t("spaces.publishing.browser.urlCopied"));
  });
}

async function handleClearData() {
  await runBrowserAction(async () => {
    await browser.clearActiveData();
    toast.success(t("spaces.publishing.browser.dataCleared"));
  });
}

function toggleFindBar() {
  findBarOpen.value = !findBarOpen.value;
  if (findBarOpen.value) void nextTick(() => findBarRef.value?.focusInput());
}

function handleKeyDown(event: KeyboardEvent) {
  if (!shouldShowNativeWebview.value) return;
  if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === "f") {
    event.preventDefault();
    findBarOpen.value = true;
    void nextTick(() => findBarRef.value?.focusInput());
  }
}

watch(
  [() => browser.activeTabId.value, shouldShowNativeWebview],
  async ([, visible]) => {
    if (!visible) return scheduleSyncNativeBounds();
    lastSyncSignature = "";
    await nextTick();
    scheduleSyncNativeBounds();
  },
  { immediate: true },
);

watch([deviceBarOpen, devicePresetId, deviceRotated, findBarOpen], async () => {
  await nextTick();
  scheduleSyncNativeBounds();
});
watch(devicePresetId, () => (deviceRotated.value = false));

onMounted(() => {
  resizeObserver = new ResizeObserver(scheduleSyncNativeBounds);
  if (stageRef.value) resizeObserver.observe(stageRef.value);
  if (viewportRef.value) resizeObserver.observe(viewportRef.value);
  globalThis.addEventListener("resize", scheduleSyncNativeBounds);
  globalThis.addEventListener("keydown", handleKeyDown);
  scheduleSyncNativeBounds();
});

onBeforeUnmount(() => {
  if (syncRafId !== null) cancelAnimationFrame(syncRafId);
  resizeObserver?.disconnect();
  globalThis.removeEventListener("resize", scheduleSyncNativeBounds);
  globalThis.removeEventListener("keydown", handleKeyDown);
  lastSyncSignature = "hidden";
  void browser.hideAllTabs(HIDDEN_BOUNDS);
});
</script>

<template>
  <section class="flex h-full min-h-0 flex-col bg-surface-canvas">
    <SpaceBrowserToolbar
      v-if="currentTab"
      :url="currentTab.url"
      :loading="Boolean(currentTab.loading)"
      :zoom="currentTab.zoom ?? 1"
      :device-bar-open="deviceBarOpen"
      @navigate="(action) => void runBrowserAction(() => browser.navigateActive(action))"
      @submit-url="(raw) => void handleSubmitUrl(raw)"
      @toggle-device-bar="deviceBarOpen = !deviceBarOpen"
      @toggle-find-bar="toggleFindBar"
      @open-external="void runBrowserAction(() => browser.openActiveInExternalBrowser())"
      @print="void runBrowserAction(() => browser.printActive())"
      @zoom-change="(zoom) => void runBrowserAction(() => browser.setActiveZoom(zoom))"
      @copy-url="void handleCopyUrl()"
      @clear-data="void handleClearData()"
    />
    <SpaceBrowserDeviceBar
      v-if="currentTab && deviceBarOpen"
      v-model:preset-id="devicePresetId"
      :width="displayedDeviceSize.width"
      :height="displayedDeviceSize.height"
      @rotate="deviceRotated = !deviceRotated"
      @close="deviceBarOpen = false"
    />
    <SpaceBrowserFindBar
      v-if="currentTab && findBarOpen"
      ref="findBarRef"
      @find="(q, fwd) => void runBrowserAction(() => browser.findInActive(q, fwd))"
      @close="findBarOpen = false"
    />
    <div
      ref="stageRef"
      class="relative flex min-h-0 flex-1 overflow-hidden"
      :class="activeDeviceSize ? 'items-center justify-center bg-surface-muted/80 p-4' : 'bg-surface-canvas'"
    >
      <div
        ref="viewportRef"
        class="relative min-h-0 overflow-y-auto"
        :class="
          activeDeviceSize
            ? 'shrink-0 rounded-lg border border-stroke-default bg-surface-raised shadow-panel'
            : 'h-full w-full bg-surface-canvas'
        "
        :style="viewportFrameStyle"
      >
        <SpaceBrowserNewTab
          v-if="!currentTab"
          @navigate="(raw) => void handleSubmitUrl(raw)"
          @open-platform="(id) => void handleOpenPlatform(id)"
          @open-chat="emit('openChat')"
        />
      </div>
    </div>
  </section>
</template>

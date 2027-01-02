<script setup lang="ts">
import { ArrowUpCircle, ChevronDown, LoaderCircle, RefreshCw, Unplug } from "@lucide/vue";
import { useTimeoutFn } from "@vueuse/core";
import {
  PopoverContent,
  PopoverPortal,
  PopoverRoot,
  PopoverTrigger,
  TabsContent,
  TabsList,
  TabsRoot,
  TabsTrigger,
} from "reka-ui";
import { onMounted, onUnmounted, ref } from "vue";

import { type ExtractedPageSnapshot, inspectCurrentTab } from "../capture/page-extractor";
import { readLastClipSpaceId } from "../capture/preferences";
import { DEFAULT_GATEWAY_PORT, loadGatewayConfig, type StoredGatewayConfig } from "../gateway/client";
import {
  type DuplicateNodeMatch,
  findDuplicateWebpages,
  type GatewaySpace,
  listGatewaySpaces,
} from "../gateway/knowledge-api";
import {
  type BridgeDisconnectReply,
  type BridgeStatusReply,
  isPublishFeedUpdatedMessage,
} from "../gateway/messages";
import {
  readWatchedTabs,
  WATCHED_TABS_KEY,
  type WatchedPublishTab,
} from "../publishing/completion/activity-store";
import {
  fetchPublishRecords,
  type PublishRecordsFeed,
  triggerPublishMetricsSync,
} from "../publishing/gateway-api";
import { sendBridgeMessage } from "./bridge-rpc";
import PopupCapturePane, { type CapturedPayloadEvent } from "./PopupCapturePane.vue";
import PopupPairView from "./PopupPairView.vue";
import PopupPublishPane from "./PopupPublishPane.vue";

type PopupTab = "capture" | "publish";

const status = ref<BridgeStatusReply | null>(null);
const loading = ref(true);
const config = ref<StoredGatewayConfig | null>(null);
const page = ref<ExtractedPageSnapshot | null>(null);
const spaces = ref<GatewaySpace[]>([]);
const initialSpaceId = ref("");
const duplicates = ref<DuplicateNodeMatch[]>([]);
const watchedTabs = ref<WatchedPublishTab[]>([]);
const publishFeed = ref<PublishRecordsFeed | null>(null);
const publishFeedLoading = ref(false);
const publishFeedError = ref("");
const publishMetricsSyncing = ref(false);
const activeTab = ref<PopupTab>("capture");
const errorMessage = ref("");
const popoverOpen = ref(false);
const disconnectArmed = ref(false);
const userPickedTab = ref(false);

const RELOAD_ATTEMPT_KEY = "knovumExtensionReloadTarget";
const reloadStillOutdated = ref(false);

const { start: armDisconnectReset, stop: cancelDisconnectReset } = useTimeoutFn(
  () => {
    disconnectArmed.value = false;
  },
  3_000,
  { immediate: false },
);
let publishRefreshSeq = 0;

function setError(message?: string): void {
  errorMessage.value = message ?? "";
}

function resetConnectedState(): void {
  config.value = null;
  page.value = null;
  spaces.value = [];
  initialSpaceId.value = "";
  duplicates.value = [];
  watchedTabs.value = [];
  publishFeed.value = null;
  publishFeedLoading.value = false;
  publishFeedError.value = "";
  publishMetricsSyncing.value = false;
}

async function refreshPublishFeed(activeConfig = config.value): Promise<number> {
  const watched = await readWatchedTabs();
  watchedTabs.value = watched;
  if (!activeConfig) {
    publishFeed.value = null;
    publishFeedError.value = "";
    return watched.length;
  }

  const seq = ++publishRefreshSeq;
  publishFeedLoading.value = true;
  publishFeedError.value = "";
  try {
    const feed = await fetchPublishRecords(activeConfig, { limit: 20 });
    if (seq !== publishRefreshSeq) return watched.length;
    publishFeed.value = feed;
  } catch (err) {
    if (seq !== publishRefreshSeq) return watched.length;
    publishFeedError.value = err instanceof Error ? err.message : "Failed to load publish records.";
  } finally {
    if (seq === publishRefreshSeq) publishFeedLoading.value = false;
  }
  return watched.length;
}

async function handleSyncPublishMetrics(): Promise<void> {
  if (!config.value || publishMetricsSyncing.value) return;
  publishMetricsSyncing.value = true;
  publishFeedError.value = "";
  try {
    const update = await triggerPublishMetricsSync(config.value);
    if (update.phase === "completed" || update.phase === "failed") {
      publishMetricsSyncing.value = false;
      if (update.errorMessage) publishFeedError.value = update.errorMessage;
      await refreshPublishFeed(config.value);
    }
  } catch (err) {
    publishMetricsSyncing.value = false;
    publishFeedError.value = err instanceof Error ? err.message : "Failed to start metrics sync.";
  }
}

async function hydrateConnected(): Promise<void> {
  const loadedConfig = await loadGatewayConfig();
  config.value = loadedConfig;
  if (!loadedConfig) return;

  const [watchingCount, snap, fetchedSpaces, preferred] = await Promise.all([
    refreshPublishFeed(loadedConfig),
    inspectCurrentTab(),
    listGatewaySpaces(loadedConfig),
    readLastClipSpaceId(),
  ]);
  if (!userPickedTab.value && watchingCount > 0) activeTab.value = "publish";
  page.value = snap;
  spaces.value = fetchedSpaces;
  initialSpaceId.value =
    preferred && fetchedSpaces.some((s) => s.id === preferred) ? preferred : (fetchedSpaces[0]?.id ?? "");

  duplicates.value = snap.clippable
    ? await findDuplicateWebpages(loadedConfig, snap.canonicalUrl ?? snap.url)
    : [];
}

async function refreshStatus(): Promise<void> {
  loading.value = true;
  setError();
  try {
    const reply = await sendBridgeMessage<BridgeStatusReply>({ type: "knovum-bridge-status" });
    if (!reply) {
      resetConnectedState();
      setError("Unable to reach Knovum background service.");
      return;
    }
    status.value = reply;
    if (reply.updateAvailable && reply.desktopVersion) {
      reloadStillOutdated.value = localStorage.getItem(RELOAD_ATTEMPT_KEY) === reply.desktopVersion;
    } else {
      reloadStillOutdated.value = false;
      localStorage.removeItem(RELOAD_ATTEMPT_KEY);
    }
    if (reply.paired && reply.connected) {
      await hydrateConnected();
    } else {
      resetConnectedState();
    }
  } catch (err) {
    resetConnectedState();
    setError(err instanceof Error ? err.message : "Unable to reach Knovum background service.");
  } finally {
    loading.value = false;
  }
}

function handleCaptured(captured: CapturedPayloadEvent): void {
  if (captured.kind !== "webpage" || !captured.spaceId || !captured.nodeId) return;
  const spaceTitle = spaces.value.find((s) => s.id === captured.spaceId)?.title ?? "Knovum";
  const match: DuplicateNodeMatch = {
    nodeId: captured.nodeId,
    spaceId: captured.spaceId,
    spaceTitle,
    title: captured.title,
    url: captured.url ?? page.value?.url ?? "",
    updatedAt: Date.now(),
  };
  duplicates.value = [match, ...duplicates.value.filter((d) => d.nodeId !== match.nodeId)];
}

async function handleDisconnectClick(): Promise<void> {
  if (!disconnectArmed.value) {
    disconnectArmed.value = true;
    armDisconnectReset();
    return;
  }
  cancelDisconnectReset();
  disconnectArmed.value = false;
  popoverOpen.value = false;
  await sendBridgeMessage<BridgeDisconnectReply>({ type: "knovum-bridge-disconnect" });
  await refreshStatus();
}

function handleStorageChanged(changes: Record<string, unknown>, area: string): void {
  if (area !== "local" || !status.value?.connected) return;
  if (WATCHED_TABS_KEY in changes) {
    void refreshPublishFeed();
  }
}

function handleRuntimeMessage(message: unknown, sender: ChromeMessageSender): void {
  if (sender.id !== chrome.runtime.id || !isPublishFeedUpdatedMessage(message)) return;
  publishMetricsSyncing.value = false;
  if (status.value?.connected && config.value) {
    void refreshPublishFeed(config.value);
  }
}

function handleReloadUpdate(): void {
  if (status.value?.desktopVersion) {
    localStorage.setItem(RELOAD_ATTEMPT_KEY, status.value.desktopVersion);
  }
  chrome.runtime.reload();
}

function handleTabChange(nextTab: string | number): void {
  userPickedTab.value = true;
  if (nextTab === "publish" && config.value) {
    void refreshPublishFeed(config.value);
  }
}

onMounted(() => {
  chrome.storage.onChanged.addListener(handleStorageChanged);
  chrome.runtime.onMessage.addListener(handleRuntimeMessage);
  void refreshStatus();
});

onUnmounted(() => {
  chrome.storage.onChanged.removeListener(handleStorageChanged);
  chrome.runtime.onMessage.removeListener(handleRuntimeMessage);
});
</script>

<template>
  <div class="flex min-h-[220px] flex-col bg-white text-zinc-900 dark:bg-[#111113] dark:text-zinc-100">
    <header
      class="flex h-11 items-center justify-between border-b border-zinc-200/75 px-3.5 dark:border-white/8"
    >
      <div class="flex items-center gap-2">
        <img src="../../icons/icon-48.png" alt="Knovum" class="h-[22px] w-[22px]" />
        <span class="text-[13.5px] font-semibold tracking-[-0.015em]">Knovum</span>
      </div>

      <PopoverRoot v-if="status?.paired" v-model:open="popoverOpen">
        <PopoverTrigger
          aria-label="Connection status"
          class="inline-flex h-7 items-center gap-1.5 rounded-full border border-zinc-200/80 bg-zinc-50/70 px-2 text-[11px] font-medium text-zinc-600 transition hover:bg-zinc-100 dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-300 dark:hover:bg-white/[0.08]"
        >
          <span :class="['h-1.5 w-1.5 rounded-full', status.connected ? 'bg-emerald-500' : 'bg-amber-500']" />
          <span>{{ status.connected ? "Connected" : "Offline" }}</span>
          <ChevronDown class="h-3 w-3 text-zinc-400" />
        </PopoverTrigger>
        <PopoverPortal>
          <PopoverContent
            align="end"
            :side-offset="6"
            class="z-50 w-60 rounded-xl border border-zinc-200/90 bg-white p-3 shadow-lg dark:border-white/12 dark:bg-zinc-900"
          >
            <div class="mb-2.5 space-y-0.5">
              <div class="text-[12px] font-medium text-zinc-900 dark:text-zinc-100">
                {{ status.clientName || "Knovum Desktop" }}
              </div>
              <div class="font-mono text-[11px] text-zinc-400">
                127.0.0.1:{{ status.port || DEFAULT_GATEWAY_PORT }}
                <span v-if="status.extensionVersion"> · v{{ status.extensionVersion }}</span>
              </div>
            </div>
            <div class="flex items-center gap-1.5">
              <button
                type="button"
                class="inline-flex h-7 flex-1 items-center justify-center gap-1 rounded-lg border border-zinc-200/85 bg-white text-[11.5px] font-medium text-zinc-700 transition hover:bg-zinc-50 dark:border-white/12 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                @click="refreshStatus()"
              >
                <RefreshCw class="h-3 w-3" />
                Reconnect
              </button>
              <button
                type="button"
                :class="[
                  'inline-flex h-7 flex-1 items-center justify-center gap-1 rounded-lg text-[11.5px] font-medium transition',
                  disconnectArmed
                    ? 'bg-red-600 text-white hover:bg-red-700'
                    : 'border border-zinc-200/85 text-zinc-600 hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-white/12 dark:text-zinc-300 dark:hover:border-red-500/30 dark:hover:bg-red-500/10 dark:hover:text-red-400',
                ]"
                @click="handleDisconnectClick()"
              >
                <Unplug class="h-3 w-3" />
                {{ disconnectArmed ? "Confirm?" : "Disconnect" }}
              </button>
            </div>
          </PopoverContent>
        </PopoverPortal>
      </PopoverRoot>
    </header>

    <div
      v-if="status?.updateAvailable && status.desktopVersion"
      class="flex flex-col gap-1 border-b border-blue-200/75 bg-blue-50/80 px-3.5 py-2 text-[11.5px] text-blue-900 dark:border-blue-500/20 dark:bg-blue-500/10 dark:text-blue-200"
    >
      <div class="flex items-center justify-between gap-2.5">
        <div class="flex min-w-0 items-center gap-1.5">
          <ArrowUpCircle class="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
          <span class="truncate">v{{ status.desktopVersion }} ready — reload to update</span>
        </div>
        <button
          type="button"
          class="inline-flex h-6 shrink-0 items-center rounded-md bg-blue-600 px-2 text-[11px] font-medium text-white transition hover:bg-blue-700"
          @click="handleReloadUpdate()"
        >
          Reload
        </button>
      </div>
      <p
        v-if="reloadStillOutdated"
        class="m-0 text-[10.5px] leading-snug text-blue-800/80 dark:text-blue-200/80"
      >
        Still on v{{ status.extensionVersion }}? Load Knovum’s managed folder in Settings → Local Access for
        automatic in-place updates.
      </p>
    </div>

    <div
      v-if="errorMessage"
      class="border-b border-red-200/70 bg-red-50/80 px-3.5 py-2 text-[11.5px] text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300"
    >
      {{ errorMessage }}
    </div>

    <div
      v-if="!status && loading"
      class="flex flex-1 items-center justify-center gap-2 py-10 text-[12px] text-zinc-500 dark:text-zinc-400"
    >
      <LoaderCircle class="h-3.5 w-3.5 animate-spin" />
      <span>Connecting…</span>
    </div>

    <div
      v-else-if="!status"
      class="flex flex-1 flex-col items-center justify-center gap-2.5 px-5 py-9 text-center"
    >
      <p class="m-0 text-[12.5px] text-zinc-500 dark:text-zinc-400">Bridge unavailable</p>
      <button
        type="button"
        class="inline-flex h-8 items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 text-[12px] font-medium text-white transition hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950"
        @click="refreshStatus()"
      >
        <RefreshCw class="h-3.5 w-3.5" />
        Retry
      </button>
    </div>

    <PopupPairView
      v-else-if="!status.paired"
      :default-port="status.port || DEFAULT_GATEWAY_PORT"
      @paired="refreshStatus()"
      @error="setError"
    />

    <div v-else-if="!status.connected" class="flex flex-col items-center gap-2.5 px-5 py-9 text-center">
      <p class="m-0 text-[13px] font-medium text-zinc-900 dark:text-zinc-100">Desktop offline</p>
      <button
        type="button"
        class="inline-flex h-8 items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 text-[12px] font-medium text-white transition hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950"
        @click="refreshStatus()"
      >
        <RefreshCw class="h-3.5 w-3.5" />
        Retry
      </button>
    </div>

    <TabsRoot
      v-else-if="config && page"
      v-model="activeTab"
      class="flex flex-col"
      @update:model-value="handleTabChange"
    >
      <TabsList class="flex h-9 items-center gap-5 border-b border-zinc-200/75 px-3.5 dark:border-white/8">
        <TabsTrigger
          value="capture"
          class="relative flex h-full items-center gap-1.5 text-[12px] font-medium text-zinc-500 transition hover:text-zinc-800 data-[state=active]:text-zinc-950 data-[state=active]:after:absolute data-[state=active]:after:inset-x-0 data-[state=active]:after:bottom-0 data-[state=active]:after:h-[1.5px] data-[state=active]:after:bg-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-200 dark:data-[state=active]:text-zinc-50 dark:data-[state=active]:after:bg-zinc-50"
        >
          Capture
        </TabsTrigger>
        <TabsTrigger
          value="publish"
          class="relative flex h-full items-center gap-1.5 text-[12px] font-medium text-zinc-500 transition hover:text-zinc-800 data-[state=active]:text-zinc-950 data-[state=active]:after:absolute data-[state=active]:after:inset-x-0 data-[state=active]:after:bottom-0 data-[state=active]:after:h-[1.5px] data-[state=active]:after:bg-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-200 dark:data-[state=active]:text-zinc-50 dark:data-[state=active]:after:bg-zinc-50"
        >
          Publish
          <span
            v-if="watchedTabs.length > 0"
            class="py-0.2 rounded-full bg-amber-500/15 px-1.5 text-[10px] font-semibold text-amber-700 tabular-nums dark:text-amber-400"
          >
            {{ watchedTabs.length }}
          </span>
          <span
            v-else-if="(publishFeed?.overview.totalCount ?? 0) > 0"
            class="py-0.2 rounded-full bg-zinc-200/80 px-1.5 text-[10px] font-medium text-zinc-600 tabular-nums dark:bg-white/10 dark:text-zinc-300"
          >
            {{ publishFeed?.overview.totalCount }}
          </span>
        </TabsTrigger>
      </TabsList>
      <TabsContent value="capture">
        <PopupCapturePane
          :config="config"
          :page="page"
          :spaces="spaces"
          :initial-space-id="initialSpaceId"
          :duplicates="duplicates"
          @error="setError"
          @captured="handleCaptured"
        />
      </TabsContent>
      <TabsContent value="publish">
        <PopupPublishPane
          :watched="watchedTabs"
          :feed="publishFeed"
          :loading="publishFeedLoading"
          :syncing="publishMetricsSyncing"
          :error="publishFeedError"
          @refresh="refreshPublishFeed()"
          @sync-metrics="handleSyncPublishMetrics()"
        />
      </TabsContent>
    </TabsRoot>
  </div>
</template>

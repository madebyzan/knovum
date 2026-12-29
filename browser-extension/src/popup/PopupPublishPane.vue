<script setup lang="ts">
import { ArrowUpRight, Radio } from "@lucide/vue";
import { computed } from "vue";

import type { RecentPublishEvent, WatchedPublishTab } from "../publishing/completion/activity-store";
import type { AdapterPlatformId } from "../publishing/engine/adapter-contract";

const PLATFORM_NAMES: Record<AdapterPlatformId, string> = {
  wechat_official: "WeChat",
  xiaohongshu: "RedNote",
  zhihu: "Zhihu",
  juejin: "Juejin",
  csdn: "CSDN",
  bilibili: "Bilibili",
  douyin: "Douyin",
  wechat_channels: "Channels",
  x: "X",
  linkedin: "LinkedIn",
  reddit: "Reddit",
  youtube: "YouTube",
  instagram: "Instagram",
};

const STATUS_LABELS: Record<string, string> = {
  published: "Published",
  scheduled: "Scheduled",
  ready_to_publish: "Draft ready",
  partial_filled: "Needs review",
  failed: "Failed",
};

const props = defineProps<{
  watched: readonly WatchedPublishTab[];
  recent: readonly RecentPublishEvent[];
}>();

const visibleRecent = computed(() => {
  const activeIds = new Set(props.watched.map((w) => w.recordId));
  return props.recent.filter((r) => !activeIds.has(r.recordId)).slice(0, 5);
});

function formatAge(timestampMs: number): string {
  const sec = Math.max(0, Math.floor((Date.now() - timestampMs) / 1000));
  if (sec < 45) return "now";
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m`;
  const hr = Math.floor(min / 60);
  return hr < 24 ? `${hr}h` : `${Math.floor(hr / 24)}d`;
}

function statusDotClass(status: string): string {
  if (status === "published") return "bg-emerald-500";
  if (status === "scheduled") return "bg-blue-500";
  if (status === "ready_to_publish" || status === "partial_filled") return "bg-amber-500";
  return "bg-zinc-400";
}

async function focusTab(tabId: number): Promise<void> {
  const updated = await chrome.tabs.update(tabId, { active: true }).catch(() => null);
  if (typeof updated?.windowId === "number") {
    await chrome.windows.update(updated.windowId, { focused: true }).catch(() => undefined);
  }
}

function openExternal(url: string): void {
  void chrome.tabs.create({ url, active: true });
}
</script>

<template>
  <div class="flex flex-col gap-3 p-3.5">
    <section v-if="watched.length > 0" class="flex flex-col gap-1">
      <div class="px-1 text-[10.5px] font-medium tracking-wider text-zinc-400 uppercase">
        Listening for publish
      </div>
      <div class="divide-y divide-zinc-200/60 dark:divide-white/8">
        <button
          v-for="tab in watched"
          :key="tab.recordId"
          type="button"
          class="flex w-full items-center gap-2.5 rounded-lg px-1.5 py-2 text-left transition hover:bg-zinc-100/80 dark:hover:bg-white/[0.05]"
          @click="focusTab(tab.tabId)"
        >
          <span class="h-2 w-2 shrink-0 animate-pulse rounded-full bg-amber-500" />
          <div class="min-w-0 flex-1">
            <div class="truncate text-[12.5px] font-medium text-zinc-900 dark:text-zinc-100">
              {{ tab.title || "Untitled" }}
            </div>
            <div class="text-[11px] text-zinc-500 dark:text-zinc-400">
              {{ PLATFORM_NAMES[tab.platformId] ?? tab.platformId }} · Listening
            </div>
          </div>
          <span
            class="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-medium text-zinc-600 dark:text-zinc-300"
          >
            Tab
            <ArrowUpRight class="h-3 w-3" />
          </span>
        </button>
      </div>
    </section>

    <section v-if="visibleRecent.length > 0" class="flex flex-col gap-1">
      <div class="px-1 text-[10.5px] font-medium tracking-wider text-zinc-400 uppercase">
        Recent dispatches
      </div>
      <div class="divide-y divide-zinc-200/60 dark:divide-white/8">
        <div v-for="item in visibleRecent" :key="item.recordId" class="flex items-center gap-2.5 px-1.5 py-2">
          <span :class="['h-2 w-2 shrink-0 rounded-full', statusDotClass(item.status)]" />
          <div class="min-w-0 flex-1">
            <div class="truncate text-[12.5px] font-medium text-zinc-900 dark:text-zinc-100">
              {{ item.title || "Untitled" }}
            </div>
            <div class="text-[11px] text-zinc-500 dark:text-zinc-400">
              {{ PLATFORM_NAMES[item.platformId] ?? item.platformId }} ·
              {{ STATUS_LABELS[item.status] ?? item.status }}
            </div>
          </div>
          <button
            v-if="item.externalUrl"
            type="button"
            class="inline-flex shrink-0 items-center gap-0.5 rounded-md px-1.5 py-1 text-[11px] font-medium text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-white/10"
            @click="openExternal(item.externalUrl)"
          >
            Open
            <ArrowUpRight class="h-3 w-3" />
          </button>
          <span v-else class="shrink-0 font-mono text-[11px] text-zinc-400">
            {{ formatAge(item.updatedAt) }}
          </span>
        </div>
      </div>
    </section>

    <div
      v-if="watched.length === 0 && visibleRecent.length === 0"
      class="flex flex-col items-center gap-1.5 py-8 text-center"
    >
      <Radio class="h-4 w-4 text-zinc-300 dark:text-zinc-600" />
      <p class="m-0 text-[12.5px] font-medium text-zinc-500 dark:text-zinc-400">No recent activity</p>
    </div>
  </div>
</template>

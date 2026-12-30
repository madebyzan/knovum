<script setup lang="ts">
import {
  ArrowUpRight,
  Bookmark,
  Eye,
  Heart,
  LoaderCircle,
  MessageCircle,
  RefreshCw,
  Share,
  Share2,
} from "@lucide/vue";
import { computed, ref } from "vue";

import type { WatchedPublishTab } from "../publishing/completion/activity-store";
import type { PublishRecordMetrics, PublishRecordsFeed } from "../publishing/gateway-api";
import {
  filterPublishRecords,
  formatCompactCount,
  formatEngagementRate,
  formatPlatformLabel,
  formatRelativeTime,
  formatShortTimestamp,
  formatStatusLabel,
  isSafeHttpUrl,
  type PublishRecordFilter,
  statusDotClass,
} from "./publish-presentation";

const props = defineProps<{
  watched: readonly WatchedPublishTab[];
  feed: PublishRecordsFeed | null;
  loading: boolean;
  syncing: boolean;
  error: string;
}>();

const emit = defineEmits<{ refresh: []; syncMetrics: [] }>();
const statusFilter = ref<PublishRecordFilter>("all");

const watchedIds = computed(() => new Set(props.watched.map((tab) => tab.recordId)));
const overview = computed(() => props.feed?.overview ?? null);
const visibleRecords = computed(() =>
  filterPublishRecords(props.feed?.records ?? [], watchedIds.value, statusFilter.value),
);

const filterOptions = computed(() => {
  const stats = overview.value;
  if (!stats || stats.totalCount === 0) return [];
  const options = (
    [
      { id: "all", label: "All", count: stats.totalCount },
      { id: "published", label: "Published", count: stats.publishedCount },
      { id: "scheduled", label: "Scheduled", count: stats.scheduledCount },
      { id: "draft", label: "Draft", count: stats.draftCount },
    ] satisfies { id: PublishRecordFilter; label: string; count: number }[]
  ).filter((item) => item.id === "all" || item.count > 0);
  return options.length > 2 ? options : [];
});

function metricChips(metrics: PublishRecordMetrics) {
  return [
    { label: "Views", icon: Eye, value: metrics.views ?? 0, delta: metrics.viewsDelta ?? 0, always: true },
    { label: "Likes", icon: Heart, value: metrics.likes ?? 0, delta: 0, always: true },
    { label: "Comments", icon: MessageCircle, value: metrics.comments ?? 0, delta: 0, always: true },
    { label: "Favorites", icon: Bookmark, value: metrics.favorites ?? 0, delta: 0, always: false },
    { label: "Shares", icon: Share2, value: metrics.shares ?? 0, delta: 0, always: false },
  ].filter((chip) => chip.always || chip.value > 0);
}

async function focusTab(tabId: number): Promise<void> {
  const updated = await chrome.tabs.update(tabId, { active: true }).catch(() => null);
  if (typeof updated?.windowId === "number") {
    await chrome.windows.update(updated.windowId, { focused: true }).catch(() => undefined);
  }
}

function openExternal(url: string): void {
  if (isSafeHttpUrl(url)) void chrome.tabs.create({ url: url.trim(), active: true });
}
</script>

<template>
  <div class="flex flex-col gap-3 p-3.5">
    <section v-if="watched.length > 0" class="flex flex-col gap-1">
      <div class="px-0.5 text-[10.5px] font-medium tracking-wider text-zinc-400 uppercase">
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
              {{ formatPlatformLabel(tab.platformId) }} · Listening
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

    <div
      v-if="error"
      class="flex items-center justify-between gap-2 rounded-lg border border-red-200/80 bg-red-50/75 px-2.5 py-2 text-[11.5px] text-red-700 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-300"
    >
      <span class="min-w-0 flex-1 truncate">{{ error }}</span>
      <button
        type="button"
        class="shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-medium underline underline-offset-2 hover:opacity-80"
        @click="emit('refresh')"
      >
        Retry
      </button>
    </div>

    <div
      v-if="loading && !feed"
      class="flex items-center justify-center gap-2 py-8 text-[12px] text-zinc-400"
    >
      <LoaderCircle class="h-3.5 w-3.5 animate-spin" />
      <span>Syncing from Knovum…</span>
    </div>

    <template v-else-if="overview">
      <section
        class="rounded-xl border border-zinc-200/80 bg-zinc-50/60 p-2.5 dark:border-white/10 dark:bg-white/[0.03]"
      >
        <div class="mb-2 flex items-center justify-between gap-2">
          <div class="flex min-w-0 items-center gap-1.5">
            <span class="text-[10.5px] font-medium tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
              Overview
            </span>
            <span
              v-if="overview.lastSyncedAt"
              class="truncate text-[10.5px] text-zinc-400 dark:text-zinc-500"
            >
              · {{ formatRelativeTime(overview.lastSyncedAt) }}
            </span>
          </div>
          <button
            v-if="overview.totalCount > 0"
            type="button"
            :disabled="syncing"
            class="inline-flex h-6 shrink-0 items-center gap-1 rounded-md border border-zinc-200/90 bg-white px-2 text-[11px] font-medium text-zinc-700 transition hover:bg-zinc-50 disabled:opacity-50 dark:border-white/12 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            @click="emit('syncMetrics')"
          >
            <RefreshCw :class="['h-3 w-3', syncing && 'animate-spin']" />
            <span>{{ syncing ? "Syncing" : "Sync" }}</span>
          </button>
        </div>

        <div class="grid grid-cols-3 gap-2">
          <div class="min-w-0 rounded-lg bg-white px-2.5 py-2 dark:bg-zinc-900/80">
            <div class="text-[10.5px] text-zinc-400">Views</div>
            <div class="mt-0.5 flex items-baseline gap-1 font-mono text-[14px] font-semibold tabular-nums">
              <span>{{ formatCompactCount(overview.totalViews) }}</span>
              <span
                v-if="overview.viewsDelta > 0"
                class="text-[10px] font-medium text-emerald-600 dark:text-emerald-400"
              >
                +{{ formatCompactCount(overview.viewsDelta) }}
              </span>
            </div>
          </div>
          <div class="min-w-0 rounded-lg bg-white px-2.5 py-2 dark:bg-zinc-900/80">
            <div class="text-[10.5px] text-zinc-400">Engagement</div>
            <div class="mt-0.5 flex items-baseline gap-1 font-mono text-[14px] font-semibold tabular-nums">
              <span>{{ formatCompactCount(overview.totalEngagement) }}</span>
              <span class="text-[10px] font-normal text-zinc-400">
                {{ formatEngagementRate(overview.totalViews, overview.totalEngagement) }}
              </span>
            </div>
          </div>
          <div class="min-w-0 rounded-lg bg-white px-2.5 py-2 dark:bg-zinc-900/80">
            <div class="text-[10.5px] text-zinc-400">Published</div>
            <div class="mt-0.5 flex items-baseline gap-1 font-mono text-[14px] font-semibold tabular-nums">
              <span>{{ overview.publishedCount }}</span>
              <span v-if="overview.totalCount !== overview.publishedCount" class="text-[10px] text-zinc-400">
                / {{ overview.totalCount }}
              </span>
            </div>
          </div>
        </div>
      </section>

      <div v-if="filterOptions.length > 0" class="flex items-center gap-1">
        <button
          v-for="option in filterOptions"
          :key="option.id"
          type="button"
          :class="[
            'inline-flex h-6 items-center gap-1 rounded-md px-2 text-[11px] font-medium transition',
            statusFilter === option.id
              ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
              : 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 dark:text-zinc-400 dark:hover:bg-white/8 dark:hover:text-zinc-200',
          ]"
          @click="statusFilter = option.id"
        >
          <span>{{ option.label }}</span>
          <span class="font-mono text-[10px] tabular-nums opacity-75">{{ option.count }}</span>
        </button>
      </div>

      <section v-if="visibleRecords.length > 0" class="flex flex-col gap-1">
        <div class="flex items-center justify-between px-0.5">
          <span class="text-[10.5px] font-medium tracking-wider text-zinc-400 uppercase"
            >Publish records</span
          >
          <span class="font-mono text-[10.5px] text-zinc-400 tabular-nums">{{ visibleRecords.length }}</span>
        </div>

        <div class="max-h-[300px] divide-y divide-zinc-200/60 overflow-y-auto pr-0.5 dark:divide-white/8">
          <div v-for="item in visibleRecords" :key="item.recordId" class="flex flex-col gap-1.5 px-1 py-2.5">
            <div class="flex items-start gap-2">
              <span :class="['mt-1.5 h-2 w-2 shrink-0 rounded-full', statusDotClass(item.status)]" />
              <div class="min-w-0 flex-1">
                <div class="truncate text-[12.5px] font-medium text-zinc-900 dark:text-zinc-100">
                  {{ item.title || "Untitled" }}
                </div>
                <div
                  class="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] text-zinc-500 dark:text-zinc-400"
                >
                  <span class="font-medium text-zinc-600 dark:text-zinc-300">
                    {{ formatPlatformLabel(item.platformId) }}
                  </span>
                  <template v-if="item.spaceTitle">
                    <span>·</span>
                    <span class="max-w-[110px] truncate">{{ item.spaceTitle }}</span>
                  </template>
                  <span>·</span>
                  <span>{{ formatStatusLabel(item.status) }}</span>
                  <span>·</span>
                  <span class="font-mono text-[10.5px] text-zinc-400 tabular-nums">
                    {{ formatShortTimestamp(item.publishedAt ?? item.updatedAt) }}
                  </span>
                </div>
              </div>
              <button
                v-if="isSafeHttpUrl(item.externalUrl)"
                type="button"
                class="inline-flex shrink-0 items-center gap-0.5 rounded-md px-1.5 py-1 text-[11px] font-medium text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-white/10"
                @click="openExternal(item.externalUrl)"
              >
                Open
                <ArrowUpRight class="h-3 w-3" />
              </button>
            </div>

            <div
              v-if="item.latestMetrics"
              class="ml-4 flex items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400"
            >
              <div class="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums">
                <span
                  v-for="chip in metricChips(item.latestMetrics)"
                  :key="chip.label"
                  class="inline-flex items-center gap-1"
                  :title="chip.label"
                >
                  <component :is="chip.icon" class="h-3 w-3 text-zinc-400" />
                  <span>{{ formatCompactCount(chip.value) }}</span>
                  <span v-if="chip.delta > 0" class="text-[10px] text-emerald-600 dark:text-emerald-400">
                    +{{ formatCompactCount(chip.delta) }}
                  </span>
                </span>
              </div>
              <span class="shrink-0 text-[10px] text-zinc-400">
                {{ formatRelativeTime(item.latestMetrics.collectedAt) }}
              </span>
            </div>
          </div>
        </div>
      </section>

      <div v-else-if="watched.length === 0" class="flex flex-col items-center gap-1.5 py-6 text-center">
        <Share class="h-4 w-4 text-zinc-300 dark:text-zinc-600" />
        <p class="m-0 text-[12.5px] font-medium text-zinc-500 dark:text-zinc-400">No publish records yet</p>
      </div>
    </template>
  </div>
</template>

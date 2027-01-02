<script setup lang="ts">
import { computed } from "vue";

import { toDesktopAssetUrl } from "../../../../foundation/desktop/asset-url";
import { browserTabLabelFromUrl, faviconUrlFromUrl } from "../../browser/browser-url";
import SpaceBrowserNewTab from "../../browser/presentation/SpaceBrowserNewTab.vue";
import { useSpaceBrowser, type SpaceWebsiteEntry } from "../../browser/use-space-browser";
import { useSpaceStore } from "../../session/space-store";
import { useRightSidebarTabActions } from "./use-right-sidebar-tab-actions";

defineProps<{ active: boolean }>();

const store = useSpaceStore();
const browser = useSpaceBrowser();
const { openChatTab } = useRightSidebarTabActions();

type SpaceNodeItem = (typeof store.nodes)[number];

function firstNonEmpty(values: readonly (string | undefined)[]): string | undefined {
  for (const value of values) {
    const trimmed = value?.trim();
    if (trimmed) return trimmed;
  }
  return undefined;
}

function toSpaceWebsiteEntry(node: SpaceNodeItem): SpaceWebsiteEntry | null {
  if (node.hidden || node.data.kind !== "website") return null;
  const url = node.data.url.trim();
  if (!url) return null;
  const host = browserTabLabelFromUrl(url);
  const title = firstNonEmpty([node.data.pageTitle, node.data.title, node.data.siteName]) ?? host;
  const faviconUrl = node.data.faviconPath
    ? toDesktopAssetUrl(node.data.faviconPath)
    : faviconUrlFromUrl(url);
  return { id: node.id, url, title, host, faviconUrl };
}

const spaceWebsites = computed<SpaceWebsiteEntry[]>(() => {
  const seenUrls = new Set<string>();
  const entries: SpaceWebsiteEntry[] = [];
  for (const node of store.nodes) {
    const entry = toSpaceWebsiteEntry(node);
    if (!entry || seenUrls.has(entry.url)) continue;
    seenUrls.add(entry.url);
    entries.push(entry);
  }
  return entries;
});

function handleNavigate(rawUrl: string, title?: string) {
  browser.openUrlTab(rawUrl, title);
}

function handleOpenChat() {
  openChatTab("");
}
</script>

<template>
  <SpaceBrowserNewTab
    :websites="spaceWebsites"
    class="h-full overflow-y-auto"
    @navigate="handleNavigate"
    @open-chat="handleOpenChat"
  />
</template>

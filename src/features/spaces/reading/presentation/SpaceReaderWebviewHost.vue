<script setup lang="ts">
import { useEventListener, useRafFn, useResizeObserver } from "@vueuse/core";
import { computed, inject, onBeforeUnmount, shallowRef, useTemplateRef, watch } from "vue";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import { overlayScopeVisibleKey } from "../../../../shared/contracts/overlay-scope-visibility";
import { hasOpenModalDialog } from "../../../../shared/ui/dialog-overlay-state";
import {
  closeReaderWebview,
  openReaderAssetPreview,
  updateReaderWebviewBounds,
  type ReaderWebviewBounds,
} from "../reader-webview-operations";

interface ReaderAssetPreviewSource {
  spaceId: string;
  nodeId: string;
  revision?: string | undefined;
}

const props = withDefaults(
  defineProps<{
    asset: ReaderAssetPreviewSource;
    active?: boolean;
  }>(),
  { active: true },
);

const workspaceVisible = inject(overlayScopeVisibleKey, undefined);
const slotRef = useTemplateRef<HTMLDivElement>("slot");
const failure = shallowRef<string>();
const opened = shallowRef(false);
let syncToken = 0;
let lastLayoutSignature = "";
let loadedSourceKey = "";

const isVisible = computed(
  () => props.active && (workspaceVisible?.value ?? true) && !hasOpenModalDialog.value,
);
const sourceKey = computed(
  () => `asset:${props.asset.spaceId}:${props.asset.nodeId}:${props.asset.revision ?? ""}`,
);

function readSlotBounds(): ReaderWebviewBounds | undefined {
  const rect = slotRef.value?.getBoundingClientRect();
  if (!rect || rect.width < 20 || rect.height < 20) return undefined;
  return {
    x: Math.round(rect.left),
    y: Math.round(rect.top),
    width: Math.round(rect.width),
    height: Math.round(rect.height),
  };
}

function layoutSignature(bounds: ReaderWebviewBounds): string {
  return `1:${bounds.x},${bounds.y},${bounds.width},${bounds.height}`;
}

async function hideWebviewIfNeeded() {
  syncToken += 1;
  if (!opened.value || lastLayoutSignature === "0") return;
  lastLayoutSignature = "0";
  await updateReaderWebviewBounds({ x: 0, y: 0, width: 1, height: 1 }, "hidden").catch(() => {});
}

async function mountWebview(bounds: ReaderWebviewBounds, key: string, signature: string, token: number) {
  await openReaderAssetPreview(props.asset.spaceId, props.asset.nodeId, bounds);
  opened.value = true;
  loadedSourceKey = key;
  if (token !== syncToken || !isVisible.value) {
    if (!isVisible.value) await hideWebviewIfNeeded();
    return;
  }
  lastLayoutSignature = signature;
  failure.value = undefined;
}

async function syncWebview() {
  const token = ++syncToken;
  const bounds = isVisible.value ? readSlotBounds() : undefined;
  if (!bounds) {
    await hideWebviewIfNeeded();
    return;
  }
  const key = sourceKey.value;
  const signature = layoutSignature(bounds);
  try {
    if (!opened.value || loadedSourceKey !== key) {
      await mountWebview(bounds, key, signature, token);
      return;
    }
    if (signature === lastLayoutSignature) return;
    lastLayoutSignature = signature;
    await updateReaderWebviewBounds(bounds, "visible");
  } catch (error) {
    if (token === syncToken) failure.value = getErrorMessage(error);
  }
}

const boundsRaf = useRafFn(
  () => {
    void syncWebview();
  },
  { immediate: false, once: true },
);

function scheduleBoundsSync() {
  if (isVisible.value) boundsRaf.resume();
}

useResizeObserver(slotRef, scheduleBoundsSync);
useResizeObserver(() => document.body, scheduleBoundsSync);
useEventListener(globalThis, "resize", scheduleBoundsSync);

watch(
  [slotRef, sourceKey, isVisible],
  ([slot, key, visible]) => {
    if (!visible) {
      if (loadedSourceKey && loadedSourceKey !== key) loadedSourceKey = "";
      void hideWebviewIfNeeded();
      return;
    }
    if (slot) void syncWebview();
  },
  { immediate: true, flush: "post" },
);

onBeforeUnmount(() => {
  syncToken += 1;
  opened.value = false;
  loadedSourceKey = "";
  void closeReaderWebview().catch(() => {});
});
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col bg-surface-canvas">
    <div ref="slot" class="relative min-h-0 flex-1 bg-surface-raised">
      <p v-if="failure" class="p-6 text-center text-caption text-fg-danger" role="alert">{{ failure }}</p>
    </div>
  </div>
</template>

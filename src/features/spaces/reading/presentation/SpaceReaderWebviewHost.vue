<script setup lang="ts">
import { computed, inject, shallowRef, useTemplateRef, watch } from "vue";

import { useWebviewHost, type WebviewSlotBounds } from "../../../../foundation/desktop/use-webview-host";
import { getErrorMessage } from "../../../../foundation/errors/error-format";
import { overlayScopeVisibleKey } from "../../../../shared/contracts/overlay-scope-visibility";
import { hasOpenModalDialog } from "../../../../shared/ui/dialog-overlay-state";
import {
  closeReaderWebview,
  openReaderAssetPreview,
  updateReaderWebviewBounds,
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
let lastLayoutSignature = "";
let loadedSourceKey = "";

const isVisible = computed(
  () => props.active && (workspaceVisible?.value ?? true) && !hasOpenModalDialog.value,
);
const sourceKey = computed(
  () => `asset:${props.asset.spaceId}:${props.asset.nodeId}:${props.asset.revision ?? ""}`,
);

function layoutSignature(bounds: WebviewSlotBounds): string {
  return `1:${bounds.x},${bounds.y},${bounds.width},${bounds.height}`;
}

async function hideWebviewIfNeeded() {
  if (!opened.value || lastLayoutSignature === "0") return;
  lastLayoutSignature = "0";
  await updateReaderWebviewBounds({ x: 0, y: 0, width: 1, height: 1 }, "hidden").catch(() => undefined);
}

watch(
  [sourceKey, isVisible],
  ([key, visible]) => {
    if (!visible && loadedSourceKey && loadedSourceKey !== key) loadedSourceKey = "";
  },
  { flush: "sync" },
);

useWebviewHost({
  viewportRef: slotRef,
  observeTargets: [() => document.body],
  shouldShow: isVisible,
  stateTriggers: [sourceKey],
  onHide: () => hideWebviewIfNeeded(),
  onSync: async (bounds, isStale) => {
    const key = sourceKey.value;
    const signature = layoutSignature(bounds);
    if (!opened.value || loadedSourceKey !== key) {
      await openReaderAssetPreview(props.asset.spaceId, props.asset.nodeId, bounds);
      opened.value = true;
      loadedSourceKey = key;
      if (isStale() || !isVisible.value) {
        if (!isVisible.value) await hideWebviewIfNeeded();
        return;
      }
      lastLayoutSignature = signature;
      failure.value = undefined;
      return;
    }
    if (signature === lastLayoutSignature) return;
    lastLayoutSignature = signature;
    await updateReaderWebviewBounds(bounds, "visible");
  },
  onError: (error, isStale) => {
    if (!isStale()) failure.value = getErrorMessage(error);
  },
  onDispose: async () => {
    opened.value = false;
    loadedSourceKey = "";
    lastLayoutSignature = "";
    await closeReaderWebview().catch(() => undefined);
  },
});
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col bg-surface-canvas">
    <div ref="slot" class="relative min-h-0 flex-1 bg-surface-raised">
      <p v-if="failure" class="p-6 text-center text-caption text-fg-danger" role="alert">{{ failure }}</p>
    </div>
  </div>
</template>

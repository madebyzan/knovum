<script setup lang="ts">
import { ArrowLeft } from "@lucide/vue";
import { nextTick, provide, shallowRef } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { overlayScopeVisibleKey } from "../../shared/contracts/overlay-scope-visibility";
import SpacePublishingCenter from "./publishing/presentation/SpacePublishingCenter.vue";
import { openSpaceNode as openCanvasNode, revealSpaceNode } from "./session/canvas/selection-actions";
import { useSpaceStore } from "./session/space-store";

const props = defineProps<{
  returnToWorkspace: () => Promise<void>;
}>();

const { t } = useI18n();
const store = useSpaceStore();

provide(overlayScopeVisibleKey, shallowRef(true));

async function revealPublishedNode(spaceId: string, nodeId: string) {
  store.publishTargetNodeIds = undefined;
  await props.returnToWorkspace();
  await store.openSpace(spaceId);
  const node = store.nodeById.get(nodeId);
  if (!node) {
    toast.error(t("spaces.processing.nodeUnavailable"));
    return;
  }
  await nextTick();
  revealSpaceNode(nodeId);
  if (node.data.kind === "markdown" || node.data.kind === "note") {
    await openCanvasNode(node);
  }
}

async function openRepurposeWorkbench(spaceId: string, nodeIds: string[]) {
  if (nodeIds.length === 0) return;
  await props.returnToWorkspace();
  if (store.activeSpaceId !== spaceId) {
    await store.openSpace(spaceId);
    await nextTick();
  }
  store.publishTargetNodeIds = [...nodeIds];
}
</script>

<template>
  <main data-testid="publishing-view" class="flex h-full min-h-0 flex-col bg-surface-canvas select-none">
    <header
      class="relative flex h-(--knovum-titlebar-height) shrink-0 items-center gap-2 border-b border-stroke-divider bg-surface-chrome pr-3 pl-(--knovum-titlebar-navigation-padding-start)"
    >
      <div data-tauri-drag-region class="absolute inset-0" />
      <button
        data-testid="publishing-back"
        type="button"
        class="relative z-10 flex h-(--knovum-control-height-sm) items-center gap-1.5 rounded-md px-2 text-label text-fg-secondary transition-colors duration-100 hover:bg-surface-control-hover hover:text-fg-primary"
        @click="void props.returnToWorkspace()"
      >
        <ArrowLeft class="size-3.5" :stroke-width="1.65" />
        <span>{{ t("settings.general.backToApp") }}</span>
      </button>
      <span aria-hidden="true" class="relative z-10 h-3.5 w-px bg-stroke-divider" />
      <h1 class="relative z-10 m-0 text-label font-semibold text-fg-primary">
        {{ t("spaces.publishing.center.title") }}
      </h1>
    </header>

    <div class="min-h-0 flex-1 overflow-hidden select-text">
      <SpacePublishingCenter
        class="h-full"
        @reveal-node="(spaceId, nodeId) => void revealPublishedNode(spaceId, nodeId)"
        @repurpose="(spaceId, nodeIds) => void openRepurposeWorkbench(spaceId, nodeIds)"
      />
    </div>
  </main>
</template>

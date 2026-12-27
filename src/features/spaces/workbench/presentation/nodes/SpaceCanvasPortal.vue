<script setup lang="ts">
import { ArrowUpRight, Inbox, LayoutGrid } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { spaceAssetSource } from "../../../assets/node-preview-source";
import type { SpacePortalPayload } from "../../../model/nodes/node-payload";
import { useSpaceStore } from "../../../session/space-store";

const props = defineProps<{
  data: SpacePortalPayload;
}>();

const { t } = useI18n();
const store = useSpaceStore();

const targetSpace = computed(() => store.spaces.find((space) => space.id === props.data.targetSpaceId));
const thumbnailUrl = computed(() =>
  targetSpace.value?.thumbnailPath ? spaceAssetSource(targetSpace.value.thumbnailPath) : "",
);
const destinationName = computed(() => {
  const space = targetSpace.value;
  if (!space) return "";
  return space.kind === "inbox" ? t("spaces.space.inbox") : space.title;
});
const displayTitle = computed(
  () => props.data.title.trim() || destinationName.value || t("spaces.nodeTypes.portal"),
);
const subtitle = computed(() => {
  const space = targetSpace.value;
  if (!space) return t("spaces.nodeTypes.portal");
  const count = t("spaces.space.nodeCount", { count: space.nodeCount });
  if (destinationName.value && destinationName.value !== displayTitle.value) {
    return `${destinationName.value} · ${count}`;
  }
  return `${t("spaces.nodeTypes.portal")} · ${count}`;
});
</script>

<template>
  <div class="flex size-full min-h-0 items-center gap-2.5 p-2 select-none">
    <div
      class="portal-preview relative h-full w-21 shrink-0 overflow-hidden rounded-md bg-surface-canvas ring-1 ring-stroke-default"
    >
      <img
        v-if="thumbnailUrl"
        :src="thumbnailUrl"
        alt=""
        draggable="false"
        decoding="async"
        class="block size-full object-cover"
      />
      <div v-else class="grid size-full place-items-center text-fg-tertiary/60">
        <Inbox v-if="targetSpace?.kind === 'inbox'" class="size-4.5" :stroke-width="1.5" />
        <LayoutGrid v-else class="size-4.5" :stroke-width="1.5" />
      </div>
    </div>

    <div class="flex h-full min-w-0 flex-1 flex-col justify-between py-0.5">
      <div class="flex items-start justify-between gap-2">
        <strong class="line-clamp-2 min-w-0 flex-1 text-label leading-tight font-semibold text-fg-primary">
          {{ displayTitle }}
        </strong>
        <span
          class="grid size-5 shrink-0 place-items-center rounded-full bg-surface-control text-fg-secondary"
          aria-hidden="true"
        >
          <ArrowUpRight class="size-3" :stroke-width="1.75" />
        </span>
      </div>
      <p class="truncate text-caption-sm text-fg-tertiary tabular-nums">
        {{ subtitle }}
      </p>
    </div>
  </div>
</template>

<style scoped>
.portal-preview {
  background-image: radial-gradient(var(--color-stroke-default) 1px, transparent 1px);
  background-size: 10px 10px;
}
</style>

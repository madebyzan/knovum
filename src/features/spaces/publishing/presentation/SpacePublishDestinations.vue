<script setup lang="ts">
import { useI18n } from "vue-i18n";

import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import { listPlatformsByRegion } from "../destinations/catalog";
import { platformLabelKey } from "../publish-labels";
import SpacePublishPlatformMark from "./SpacePublishPlatformMark.vue";

const props = defineProps<{
  selected: readonly SocialPlatformId[];
  activePlatform: SocialPlatformId;
  issueCounts: Record<string, { errors: number; warnings: number }>;
}>();

const emit = defineEmits<{
  togglePlatform: [platformId: SocialPlatformId];
  selectPlatform: [platformId: SocialPlatformId];
}>();

const { t } = useI18n();
const chinaPlatforms = listPlatformsByRegion("china");
const internationalPlatforms = listPlatformsByRegion("international");

function statusDotClass(id: SocialPlatformId): string | null {
  const counts = props.issueCounts[id];
  if (!counts) return null;
  if (counts.errors > 0) return "bg-fg-danger";
  if (counts.warnings > 0) return "bg-fg-warning";
  return null;
}
</script>

<template>
  <nav
    role="tablist"
    :aria-label="t('spaces.publishing.platforms.title')"
    class="flex min-w-0 items-center gap-1 overflow-x-auto rounded-xl bg-surface-muted/70 p-1 scrollbar-none"
  >
    <button
      v-for="spec in chinaPlatforms"
      :key="spec.id"
      type="button"
      role="tab"
      :aria-selected="activePlatform === spec.id"
      :title="t(platformLabelKey(spec.id))"
      class="dock-item group relative inline-flex h-7.5 shrink-0 items-center justify-center rounded-lg text-caption whitespace-nowrap"
      :class="
        activePlatform === spec.id
          ? 'gap-1.5 bg-surface-raised px-2.5 font-medium text-fg-primary shadow-control ring-1 ring-stroke-divider/70'
          : 'w-8 text-fg-tertiary opacity-75 hover:-translate-y-px hover:bg-surface-control-hover/80 hover:text-fg-primary hover:opacity-100'
      "
      @click="emit('selectPlatform', spec.id)"
    >
      <SpacePublishPlatformMark
        :platform-id="spec.id"
        class="size-4 shrink-0 transition-transform duration-200"
        :class="activePlatform === spec.id ? 'scale-100' : 'scale-95 group-hover:scale-105'"
      />
      <span v-if="activePlatform === spec.id" class="dock-label">
        {{ t(platformLabelKey(spec.id)) }}
      </span>
      <span
        v-if="statusDotClass(spec.id)"
        class="size-1.5 shrink-0 rounded-full"
        :class="[
          statusDotClass(spec.id),
          activePlatform === spec.id ? '' : 'absolute top-1 right-1',
        ]"
      />
    </button>

    <div class="mx-1 h-4 w-px shrink-0 bg-stroke-divider" />

    <button
      v-for="spec in internationalPlatforms"
      :key="spec.id"
      type="button"
      role="tab"
      :aria-selected="activePlatform === spec.id"
      :title="t(platformLabelKey(spec.id))"
      class="dock-item group relative inline-flex h-7.5 shrink-0 items-center justify-center rounded-lg text-caption whitespace-nowrap"
      :class="
        activePlatform === spec.id
          ? 'gap-1.5 bg-surface-raised px-2.5 font-medium text-fg-primary shadow-control ring-1 ring-stroke-divider/70'
          : 'w-8 text-fg-tertiary opacity-75 hover:-translate-y-px hover:bg-surface-control-hover/80 hover:text-fg-primary hover:opacity-100'
      "
      @click="emit('selectPlatform', spec.id)"
    >
      <SpacePublishPlatformMark
        :platform-id="spec.id"
        class="size-4 shrink-0 transition-transform duration-200"
        :class="activePlatform === spec.id ? 'scale-100' : 'scale-95 group-hover:scale-105'"
      />
      <span v-if="activePlatform === spec.id" class="dock-label">
        {{ t(platformLabelKey(spec.id)) }}
      </span>
      <span
        v-if="statusDotClass(spec.id)"
        class="size-1.5 shrink-0 rounded-full"
        :class="[
          statusDotClass(spec.id),
          activePlatform === spec.id ? '' : 'absolute top-1 right-1',
        ]"
      />
    </button>
  </nav>
</template>

<style scoped>
.dock-item {
  transition:
    background-color 180ms cubic-bezier(0.22, 1, 0.36, 1),
    color 180ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 180ms cubic-bezier(0.22, 1, 0.36, 1),
    opacity 180ms cubic-bezier(0.22, 1, 0.36, 1),
    box-shadow 180ms cubic-bezier(0.22, 1, 0.36, 1);
}
.dock-label {
  animation: dock-label-in 180ms cubic-bezier(0.22, 1, 0.36, 1);
}
@keyframes dock-label-in {
  from {
    opacity: 0;
    transform: translateX(-3px);
  }
  to {
    opacity: 1;
    transform: translateX(0);
  }
}
</style>

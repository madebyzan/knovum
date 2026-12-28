<script setup lang="ts">
import { X } from "@lucide/vue";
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
const platformGroups = [listPlatformsByRegion("china"), listPlatformsByRegion("international")];

function isSelected(id: SocialPlatformId): boolean {
  return props.selected.includes(id);
}

function statusDotClass(id: SocialPlatformId): string | null {
  const counts = props.issueCounts[id];
  if (!counts) return null;
  if (counts.errors > 0) return "bg-fg-danger";
  if (counts.warnings > 0) return "bg-fg-warning";
  return null;
}

function handlePlatformClick(id: SocialPlatformId, event: MouseEvent) {
  if ((event.metaKey || event.ctrlKey || event.shiftKey) && isSelected(id)) {
    emit("togglePlatform", id);
    return;
  }
  emit("selectPlatform", id);
}
</script>

<template>
  <nav
    role="tablist"
    :aria-label="t('spaces.publishing.platforms.title')"
    class="scrollbar-none flex min-w-0 items-center gap-1 overflow-x-auto rounded-xl bg-surface-muted/70 p-1"
  >
    <template v-for="(group, groupIdx) in platformGroups" :key="groupIdx">
      <div v-if="groupIdx > 0" class="mx-1 h-4 w-px shrink-0 bg-stroke-divider" />

      <div
        v-for="spec in group"
        :key="spec.id"
        class="dock-item relative inline-flex h-7.5 shrink-0 items-center justify-center rounded-lg text-caption whitespace-nowrap"
        :class="
          activePlatform === spec.id
            ? 'gap-1.5 bg-surface-raised px-2.5 font-medium text-fg-primary shadow-control ring-1 ring-stroke-divider/70'
            : isSelected(spec.id)
              ? 'w-8 bg-surface-control/60 text-fg-primary opacity-95 hover:bg-surface-control-hover'
              : 'w-8 text-fg-tertiary opacity-75 hover:bg-surface-control-hover/80 hover:text-fg-primary hover:opacity-100'
        "
      >
        <button
          type="button"
          role="tab"
          :aria-selected="activePlatform === spec.id"
          :title="t(platformLabelKey(spec.id))"
          class="inline-flex h-full items-center justify-center gap-1.5 outline-none"
          :class="activePlatform === spec.id ? '' : 'w-full'"
          @click="handlePlatformClick(spec.id, $event)"
        >
          <SpacePublishPlatformMark :platform-id="spec.id" class="size-4 shrink-0" />
          <span v-if="activePlatform === spec.id" class="dock-label">
            {{ t(platformLabelKey(spec.id)) }}
          </span>
          <span
            v-if="statusDotClass(spec.id)"
            class="size-1.5 shrink-0 rounded-full"
            :class="[statusDotClass(spec.id), activePlatform === spec.id ? '' : 'absolute top-1 right-1']"
          />
        </button>

        <button
          v-if="activePlatform === spec.id && selected.length > 1"
          type="button"
          class="-mr-1 rounded p-0.5 text-fg-tertiary transition-colors hover:bg-surface-control-hover hover:text-fg-primary"
          :aria-label="t('common.remove')"
          @click.stop="emit('togglePlatform', spec.id)"
        >
          <X class="size-3" :stroke-width="1.75" />
        </button>
      </div>
    </template>
  </nav>
</template>

<style scoped>
.dock-item {
  transition:
    background-color 180ms cubic-bezier(0.22, 1, 0.36, 1),
    color 180ms cubic-bezier(0.22, 1, 0.36, 1),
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

<script setup lang="ts">
import { useRafFn, useResizeObserver } from "@vueuse/core";
import { computed, nextTick, onMounted, shallowRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import UiTooltip from "../../../../shared/ui/UiTooltip.vue";
import { listPlatformsByRegion } from "../destinations/catalog";
import { platformLabelKey } from "../publish-labels";
import SpacePublishPlatformMark from "./SpacePublishPlatformMark.vue";

interface IndicatorMetrics {
  readonly x: number;
  readonly width: number;
}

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
const navRef = useTemplateRef<HTMLElement>("navRef");
const platformGroups = [listPlatformsByRegion("international"), listPlatformsByRegion("china")];
const buttonEls = new Map<SocialPlatformId, HTMLButtonElement>();
const activeMetrics = shallowRef<IndicatorMetrics | null>(null);
const activeReady = shallowRef(false);
const hoveredId = shallowRef<SocialPlatformId | null>(null);
const hoverMetrics = shallowRef<IndicatorMetrics | null>(null);
const hoverVisible = shallowRef(false);
const hoverGliding = shallowRef(false);

const enableHoverGlide = useRafFn(
  () => {
    if (hoveredId.value !== null) hoverGliding.value = true;
  },
  { immediate: false, once: true },
);

const enableActiveGlide = useRafFn(
  () => {
    activeReady.value = true;
  },
  { immediate: false, once: true },
);

function setButtonRef(id: SocialPlatformId, el: unknown) {
  if (el instanceof HTMLButtonElement) buttonEls.set(id, el);
  else buttonEls.delete(id);
}

function measureButton(id: SocialPlatformId): IndicatorMetrics | null {
  const el = buttonEls.get(id);
  return el ? { x: el.offsetLeft, width: el.offsetWidth } : null;
}

function syncActiveIndicator() {
  activeMetrics.value = measureButton(props.activePlatform);
}

useResizeObserver(navRef, syncActiveIndicator);

function handleEnter(id: SocialPlatformId) {
  const wasInside = hoveredId.value !== null;
  hoveredId.value = id;
  const metrics = measureButton(id);
  if (metrics) hoverMetrics.value = metrics;
  hoverVisible.value = id !== props.activePlatform;
  if (wasInside) {
    hoverGliding.value = true;
  } else {
    hoverGliding.value = false;
    enableHoverGlide.resume();
  }
}

function handleLeaveRail() {
  enableHoverGlide.pause();
  hoveredId.value = null;
  hoverVisible.value = false;
  hoverGliding.value = false;
}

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
  hoverVisible.value = false;
}

function handlePlatformContext(id: SocialPlatformId) {
  if (isSelected(id) && props.selected.length > 1) emit("togglePlatform", id);
  else emit("selectPlatform", id);
}

const activePillStyle = computed(() => {
  const m = activeMetrics.value;
  return m ? { left: `${m.x}px`, width: `${m.width}px` } : undefined;
});

const hoverPillStyle = computed(() => {
  const m = hoverMetrics.value;
  return m ? { left: `${m.x}px`, width: `${m.width}px` } : undefined;
});

onMounted(async () => {
  await nextTick();
  syncActiveIndicator();
  enableActiveGlide.resume();
});

watch(
  () => props.activePlatform,
  async () => {
    await nextTick();
    syncActiveIndicator();
    if (hoveredId.value === props.activePlatform) hoverVisible.value = false;
  },
);
</script>

<template>
  <nav
    ref="navRef"
    role="tablist"
    :aria-label="t('spaces.publishing.platforms.title')"
    class="relative scrollbar-none flex min-w-0 items-center gap-0.5 overflow-x-auto py-0.5 select-none"
    @pointerleave="handleLeaveRail"
  >
    <span
      aria-hidden="true"
      class="platform-hover-bg pointer-events-none absolute top-0.5 bottom-0.5 left-0 z-0 rounded-lg"
      :class="[
        hoverVisible && hoverMetrics ? 'bg-surface-control/85' : 'bg-transparent',
        hoverGliding ? 'platform-hover-glide' : '',
      ]"
      :style="hoverPillStyle"
    />

    <span
      aria-hidden="true"
      class="pointer-events-none absolute top-0.5 bottom-0.5 left-0 z-1 rounded-lg"
      :class="[
        activeMetrics ? 'bg-surface-raised shadow-xs ring-1 ring-stroke-default/80 ring-inset' : '',
        activeReady ? 'platform-active-pill' : '',
      ]"
      :style="activePillStyle"
    />

    <template v-for="(group, groupIdx) in platformGroups" :key="groupIdx">
      <span
        v-if="groupIdx > 0"
        aria-hidden="true"
        class="relative z-10 mx-1 h-3.5 w-px shrink-0 bg-stroke-divider"
      />

      <UiTooltip v-for="spec in group" :key="spec.id" :text="t(platformLabelKey(spec.id))" side="bottom">
        <button
          :ref="(el) => setButtonRef(spec.id, el)"
          type="button"
          role="tab"
          :aria-selected="activePlatform === spec.id"
          :aria-label="t(platformLabelKey(spec.id))"
          class="relative z-10 grid size-8 shrink-0 place-items-center rounded-lg text-fg-tertiary/80 outline-none focus-visible:ring-2 focus-visible:ring-stroke-focus"
          @pointerenter="handleEnter(spec.id)"
          @click="handlePlatformClick(spec.id, $event)"
          @contextmenu.prevent="handlePlatformContext(spec.id)"
        >
          <SpacePublishPlatformMark
            :platform-id="spec.id"
            :monochrome="activePlatform !== spec.id && !isSelected(spec.id) && hoveredId !== spec.id"
            class="size-4 shrink-0"
          />

          <span
            v-if="statusDotClass(spec.id)"
            aria-hidden="true"
            class="absolute top-1 right-1 size-1.5 rounded-full"
            :class="statusDotClass(spec.id)"
          />

          <span
            v-if="isSelected(spec.id) && activePlatform !== spec.id"
            aria-hidden="true"
            class="absolute right-1 bottom-1 size-1.5 rounded-full bg-fg-primary/50"
          />
        </button>
      </UiTooltip>
    </template>
  </nav>
</template>

<style scoped>
/* Use left + background-color (no transform / opacity / will-change) so WKWebView never
   triggers GPU compositing-layer overlap promotion that shakes sibling SVG icons. */
.platform-hover-bg {
  transition: background-color 140ms var(--ease-standard);
}

.platform-hover-glide {
  transition:
    left 180ms cubic-bezier(0.22, 1, 0.36, 1),
    background-color 140ms var(--ease-standard);
}

.platform-active-pill {
  transition: left 220ms cubic-bezier(0.22, 1, 0.36, 1);
}

@media (prefers-reduced-motion: reduce) {
  .platform-hover-bg,
  .platform-hover-glide,
  .platform-active-pill {
    transition: none;
  }
}
</style>

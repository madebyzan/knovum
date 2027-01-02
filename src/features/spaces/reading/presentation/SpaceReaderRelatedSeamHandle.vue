<script setup lang="ts">
import { ChevronLeft, ChevronRight } from "@lucide/vue";
import { onBeforeUnmount, shallowRef } from "vue";
import { useI18n } from "vue-i18n";

import UiTooltip from "../../../../shared/ui/UiTooltip.vue";

const MAX_MAGNET_OFFSET_PX = 26;
const MAGNET_DAMPING = 0.14;
const SEAM_EDGE_PADDING_PX = 40;

const props = defineProps<{
  collapsed: boolean;
}>();

const emit = defineEmits<{
  toggle: [];
}>();

const { t } = useI18n();

const engaged = shallowRef(false);
const seamCursorY = shallowRef("50%");
const magnetOffsetY = shallowRef("0px");

let cachedShellRect: DOMRect | undefined;
let pendingClientY: number | undefined;
let magnetFrameId: number | undefined;

function cancelMagnetFrame() {
  if (magnetFrameId === undefined) return;
  cancelAnimationFrame(magnetFrameId);
  magnetFrameId = undefined;
}

function resolveShellRect(target: EventTarget | null): DOMRect | undefined {
  if (cachedShellRect) return cachedShellRect;
  const element = target instanceof HTMLElement ? target.parentElement : null;
  if (!element) return undefined;
  cachedShellRect = element.getBoundingClientRect();
  return cachedShellRect;
}

function flushMagnetPosition() {
  magnetFrameId = undefined;
  if (!cachedShellRect || pendingClientY === undefined) return;
  const relativeY = Math.max(
    SEAM_EDGE_PADDING_PX,
    Math.min(cachedShellRect.height - SEAM_EDGE_PADDING_PX, pendingClientY - cachedShellRect.top),
  );
  seamCursorY.value = `${relativeY.toFixed(1)}px`;
  const centerDelta = relativeY - cachedShellRect.height / 2;
  const damped = Math.max(
    -MAX_MAGNET_OFFSET_PX,
    Math.min(MAX_MAGNET_OFFSET_PX, centerDelta * MAGNET_DAMPING),
  );
  magnetOffsetY.value = `${damped.toFixed(1)}px`;
}

function handleSeamPointerEnter(event: PointerEvent) {
  engaged.value = true;
  cachedShellRect = undefined;
  resolveShellRect(event.currentTarget);
  pendingClientY = event.clientY;
  flushMagnetPosition();
}

function handleSeamPointerMove(event: PointerEvent) {
  if (!engaged.value) return;
  resolveShellRect(event.currentTarget);
  pendingClientY = event.clientY;
  if (magnetFrameId === undefined) {
    magnetFrameId = requestAnimationFrame(flushMagnetPosition);
  }
}

function handleSeamPointerLeave() {
  engaged.value = false;
  cachedShellRect = undefined;
  pendingClientY = undefined;
  cancelMagnetFrame();
  magnetOffsetY.value = "0px";
}

onBeforeUnmount(cancelMagnetFrame);
</script>

<template>
  <!-- Luminous seam trace following pointer height while engaged -->
  <div
    aria-hidden="true"
    class="seam-glow-line pointer-events-none absolute top-0 -right-px z-20 h-full w-0.5"
    :class="engaged ? 'opacity-100' : 'opacity-0'"
    :style="{ '--seam-y': seamCursorY }"
  />

  <!-- Full-height quiet double-click rail along the divider -->
  <div
    aria-hidden="true"
    class="absolute top-0 left-full z-20 h-full w-3.5 -translate-x-1.5 cursor-ew-resize"
    @pointerenter="handleSeamPointerEnter"
    @pointermove="handleSeamPointerMove"
    @pointerleave="handleSeamPointerLeave"
    @dblclick="emit('toggle')"
  />

  <!-- Unified living magnetic seam pill: rides with the drawer edge on open & close -->
  <UiTooltip :text="t('common.collapse')" side="right" :disabled="props.collapsed">
    <button
      type="button"
      class="seam-trigger absolute top-1/2 left-full z-30 flex cursor-pointer items-center bg-transparent py-7 pr-4 pl-1 focus-visible:outline-none"
      :class="props.collapsed ? 'seam-trigger-collapsed' : 'seam-trigger-expanded'"
      :style="{ '--magnet-offset-y': magnetOffsetY }"
      :aria-expanded="!props.collapsed"
      :aria-label="props.collapsed ? t('spaces.knowledge.related.title') : t('common.collapse')"
      @pointerenter="handleSeamPointerEnter"
      @pointermove="handleSeamPointerMove"
      @pointerleave="handleSeamPointerLeave"
      @click="emit('toggle')"
    >
      <span class="seam-capsule inline-flex items-center justify-center overflow-hidden rounded-full">
        <span v-if="!props.collapsed" class="seam-content inline-flex items-center text-fg-secondary">
          <ChevronLeft class="seam-chevron-left size-3.5" :stroke-width="2" />
        </span>
        <span
          v-else
          class="seam-content inline-flex items-center gap-1 text-[11px] font-medium whitespace-nowrap text-fg-primary"
        >
          <span class="size-1.5 shrink-0 rounded-full bg-fg-accent" />
          <span>{{ t("spaces.inspector.reader.contextRelated") }}</span>
          <ChevronRight class="seam-chevron-right size-3 text-fg-tertiary" :stroke-width="2" />
        </span>
      </span>
    </button>
  </UiTooltip>
</template>

<style scoped>
.seam-glow-line {
  background: linear-gradient(
    to bottom,
    transparent calc(var(--seam-y, 50%) - 92px),
    color-mix(in oklch, var(--color-fg-accent) 30%, transparent) var(--seam-y, 50%),
    transparent calc(var(--seam-y, 50%) + 92px)
  );
  transition: opacity 220ms ease;
}

.seam-trigger {
  transform: translateY(calc(-50% + var(--magnet-offset-y, 0px)));
  transition: transform var(--knovum-motion-panel) var(--ease-standard);
}

.seam-capsule {
  width: 4px;
  height: 36px;
  background-color: color-mix(in oklch, var(--color-fg-primary) 18%, transparent);
  border: 1px solid transparent;
  transition:
    width var(--knovum-motion-panel) var(--ease-standard),
    height var(--knovum-motion-panel) var(--ease-standard),
    padding 200ms var(--ease-standard),
    background-color 200ms var(--ease-standard),
    border-color 200ms var(--ease-standard),
    box-shadow var(--knovum-motion-panel) var(--ease-standard),
    scale var(--knovum-motion-base) var(--ease-standard);
}

.seam-trigger-collapsed .seam-capsule {
  width: 4.5px;
  height: 42px;
  background-color: color-mix(in oklch, var(--color-fg-primary) 26%, transparent);
}

.seam-trigger-expanded:hover .seam-capsule,
.seam-trigger-expanded:focus-visible .seam-capsule {
  width: 24px;
  height: 44px;
  background-color: color-mix(in oklch, var(--color-surface-document) 96%, transparent);
  border-color: var(--color-stroke-default);
  box-shadow:
    0 8px 20px -5px color-mix(in oklch, var(--color-fg-primary) 14%, transparent),
    0 1px 3px color-mix(in oklch, var(--color-fg-primary) 6%, transparent);
}

.seam-trigger-collapsed:hover .seam-capsule,
.seam-trigger-collapsed:focus-visible .seam-capsule {
  width: 86px;
  height: 32px;
  padding: 0 10px 0 9px;
  background-color: color-mix(in oklch, var(--color-surface-document) 98%, transparent);
  border-color: var(--color-stroke-default);
  box-shadow:
    0 10px 24px -6px color-mix(in oklch, var(--color-fg-primary) 15%, transparent),
    0 1px 3px color-mix(in oklch, var(--color-fg-primary) 6%, transparent);
}

.seam-trigger:active .seam-capsule {
  scale: 0.93;
}

.seam-content {
  opacity: 0;
  transition: opacity 150ms ease 45ms;
}

.seam-trigger:hover .seam-content,
.seam-trigger:focus-visible .seam-content {
  opacity: 1;
}

.seam-chevron-left,
.seam-chevron-right {
  transition: translate 200ms var(--ease-standard);
}

.seam-trigger:hover .seam-chevron-left {
  translate: -1.5px 0;
}

.seam-trigger:hover .seam-chevron-right {
  translate: 1.5px 0;
}

@media (prefers-reduced-motion: reduce) {
  .seam-glow-line,
  .seam-trigger,
  .seam-capsule,
  .seam-content,
  .seam-chevron-left,
  .seam-chevron-right {
    transition: none;
  }
}
</style>

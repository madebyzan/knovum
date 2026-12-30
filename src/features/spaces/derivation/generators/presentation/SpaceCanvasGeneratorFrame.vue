<script setup lang="ts">
import { CircleAlert } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { runStateLabelKey } from "../../../../../foundation/runs/run-state-label";
import UiActivityMark from "../../../../../shared/ui/UiActivityMark.vue";
import UiShimmerText from "../../../../../shared/ui/UiShimmerText.vue";
import { nodeIcon } from "../../../canvas/host/presentation/node-icon";
import SpaceCanvasWorkEffect from "../../../canvas/host/presentation/nodes/SpaceCanvasWorkEffect.vue";
import { getCanvasEditorSession } from "../../../session/canvas/editor-session";
import { generatorFrame, type CanvasGenerator } from "../canvas-generator";
import { GENERATOR_KINDS } from "../generator-kinds";
import { useCanvasGeneratorStore } from "../generator-store";

/**
 * Where an output will land on the canvas, matching Knovum's native canvas node geometry,
 * surface tokens, and screen-sized borders without triggering WebKit subpixel hover jitter.
 */
const props = defineProps<{ generator: CanvasGenerator; active: boolean }>();
const { t } = useI18n();
const store = useCanvasGeneratorStore();
const editorSession = getCanvasEditorSession();

const frame = computed(() => generatorFrame(props.generator));
const icon = computed(() => nodeIcon(GENERATOR_KINDS[props.generator.kind].output));
const working = computed(() => props.generator.submission !== undefined);
const suspendedState = computed(() =>
  typeof props.generator.submission === "object" ? props.generator.submission.state : undefined,
);
const outputFormat = computed(() => {
  const { kind, aspectRatio, durationSeconds, resolution, outputFormat: docFormat } = props.generator;
  if (kind === "document") return docFormat === "markdown" ? "MD" : docFormat.toUpperCase();
  if (kind === "video") {
    return [aspectRatio, `${durationSeconds}s`, resolution].filter(Boolean).join(" · ");
  }
  return [aspectRatio, resolution].filter(Boolean).join(" · ");
});
let drag: { pointerId: number; x: number; y: number; zoom: number } | undefined;

function press(event: PointerEvent) {
  if (event.button !== 0) return;
  const element = event.currentTarget as HTMLElement;
  editorSession.selectNodes([]);
  store.activate(props.generator.id);
  element.focus({ preventScroll: true });
  if (working.value) return;
  drag = {
    pointerId: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    zoom: editorSession.viewport.value?.zoom ?? 1,
  };
  element.setPointerCapture(event.pointerId);
}

function follow(event: PointerEvent) {
  if (drag?.pointerId !== event.pointerId) return;
  const { x, y } = props.generator;
  store.move(
    props.generator.id,
    x + (event.clientX - drag.x) / drag.zoom,
    y + (event.clientY - drag.y) / drag.zoom,
  );
  drag = { ...drag, x: event.clientX, y: event.clientY };
}

function release(event: PointerEvent) {
  if (drag?.pointerId === event.pointerId) drag = undefined;
}

function remove(event: KeyboardEvent) {
  if (working.value) return;
  event.preventDefault();
  store.discard(props.generator.id);
}
</script>

<template>
  <div
    data-canvas-generator
    class="pointer-events-auto absolute touch-none outline-none"
    :class="working ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'"
    :style="{
      left: `${frame.x}px`,
      top: `${frame.y}px`,
      width: `${frame.width}px`,
      height: `${frame.height}px`,
    }"
    role="group"
    tabindex="-1"
    :aria-label="t(`spaces.creation.generator.kinds.${generator.kind}`)"
    @pointerdown="press"
    @pointermove="follow"
    @pointerup="release"
    @pointercancel="release"
    @lostpointercapture="release"
    @keydown.delete="remove"
    @keydown.escape="store.deactivate()"
    @contextmenu.prevent
  >
    <div
      class="generator-label flex items-center gap-1.5 text-caption"
      :class="active ? 'text-fg-accent' : 'text-fg-secondary'"
    >
      <component :is="icon" class="size-3.5 shrink-0" :stroke-width="1.75" />
      <span class="min-w-0 truncate font-medium">{{
        t(`spaces.creation.generator.kinds.${generator.kind}`)
      }}</span>
      <span
        v-if="outputFormat"
        class="ml-auto shrink-0 font-mono text-caption-sm text-fg-tertiary tabular-nums"
      >
        {{ outputFormat }}
      </span>
    </div>
    <div
      class="generator-frame relative grid size-full place-items-center overflow-hidden"
      :data-kind="generator.kind"
      :data-active="active || undefined"
      :data-working="working || undefined"
    >
      <SpaceCanvasWorkEffect v-if="working && !suspendedState" placement="field" />
      <div
        v-if="suspendedState"
        class="generator-mark relative inline-flex items-center gap-1.5 rounded-full border border-stroke-strong/75 bg-surface-overlay px-3 py-1.5 text-caption font-medium text-fg-secondary shadow-control"
      >
        <CircleAlert class="size-3.5 shrink-0 text-fg-warning" :stroke-width="1.75" />
        <span>{{ t(runStateLabelKey(suspendedState)) }}</span>
      </div>
      <div
        v-else-if="working"
        class="generator-mark relative inline-flex items-center gap-1.5 rounded-full border border-stroke-strong/75 bg-surface-overlay px-3 py-1.5 text-caption font-medium text-fg-primary shadow-control"
      >
        <UiActivityMark variant="spark" size="sm" class="text-fg-accent" />
        <UiShimmerText>{{ t("spaces.creation.generator.generating") }}</UiShimmerText>
      </div>
      <div v-else class="generator-mark grid place-items-center text-fg-tertiary/45">
        <component :is="icon" class="size-5" :stroke-width="1.5" />
      </div>
    </div>
  </div>
</template>

<style scoped>
/* `--canvas-zoom` is published by the camera on the world layer: what is divided by it stays screen-sized. */
/* Transition only `border-color` here: transitioning `box-shadow` or `width/height` inside a CSS-scaled
 * world layer triggers WebKit subpixel re-rasterization jitter on hover. */
.generator-frame {
  background: var(--color-surface-panel);
  border: calc(1px / var(--canvas-zoom)) solid var(--color-stroke-default);
  border-radius: calc(10px / var(--canvas-zoom));
  box-shadow: var(--shadow-panel);
  transition: border-color 120ms var(--ease-standard);
}
.generator-frame[data-kind="document"] {
  background: var(--color-surface-raised);
}
.generator-frame:hover {
  border-color: var(--color-stroke-default-hover);
}
.generator-frame[data-active] {
  border-color: var(--color-stroke-accent);
  box-shadow: 0 0 0 calc(1px / var(--canvas-zoom)) var(--color-stroke-accent);
}
.generator-frame[data-working] {
  border-color: var(--color-stroke-default-hover);
}
.generator-label {
  position: absolute;
  bottom: 100%;
  left: 0;
  width: calc(100% * var(--canvas-zoom));
  padding: 0 2px 6px;
  transform-origin: bottom left;
  transform: scale(calc(1 / var(--canvas-zoom)));
}
.generator-mark {
  transform: scale(calc(1 / var(--canvas-zoom)));
}
</style>

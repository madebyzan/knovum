<script setup lang="ts">
import { Plus, TriangleAlert, X } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import UiSpinner from "../../../../../shared/ui/UiSpinner.vue";
import UiTooltip from "../../../../../shared/ui/UiTooltip.vue";
import { useCanvasGeneratorStore } from "../generator-store";
import type { FramePlace, ReferenceSlot, ReferenceView } from "./use-reference-readings";

/**
 * Media-native reference strip above the generator prompt:
 * - Visual references (images / video frames) render as pure 48x48 thumbnails with inset frame
 *   role captions and a crisp outer-corner 16px dismiss badge on hover so the image stays clean.
 * - Textual references (documents / notes / files) share the exact same 48px height in a single
 *   quiet hairline pill with icon, title, and trailing dismiss control.
 */
const props = defineProps<{ generatorId: string; slots: readonly ReferenceSlot[] }>();
const { t } = useI18n();
const store = useCanvasGeneratorStore();

const PLACE_LABELS: Record<FramePlace, string> = {
  firstFrame: "spaces.creation.generator.frames.first.label",
  lastFrame: "spaces.creation.generator.frames.last.label",
};
const PLACE_ADD_LABELS: Record<FramePlace, string> = {
  firstFrame: "spaces.creation.generator.frames.first.add",
  lastFrame: "spaces.creation.generator.frames.last.add",
};

function statusText(reference: ReferenceView, roleLabel: string | undefined) {
  const base = roleLabel ? `${roleLabel} · ${reference.title}` : reference.title;
  if (reference.state === "preparing")
    return t("spaces.creation.generator.references.preparing", { title: base });
  if (reference.state === "unreadable")
    return t("spaces.creation.generator.references.unreadable", { title: base });
  return base;
}

const places = computed(() =>
  props.slots.map(({ place, reference }) => {
    const label = place ? t(PLACE_LABELS[place]) : undefined;
    return {
      place,
      reference,
      label,
      addLabel: place ? t(PLACE_ADD_LABELS[place]) : undefined,
      statusText: reference ? statusText(reference, label) : "",
      removeLabel: reference
        ? t("spaces.creation.generator.references.remove", { title: reference.title })
        : "",
    };
  }),
);
</script>

<template>
  <ul class="flex flex-wrap items-center gap-1.5 px-3.5 pt-3 pb-0.5" data-generator-references>
    <li v-for="slot in places" :key="slot.reference?.nodeId ?? slot.place" class="min-w-0">
      <UiTooltip v-if="!slot.reference" :text="slot.addLabel ?? ''" side="top">
        <button
          type="button"
          :data-frame-place="slot.place"
          :aria-label="slot.addLabel"
          class="flex size-10 flex-col items-center justify-center gap-0.5 rounded-lg border border-dashed border-stroke-strong bg-surface-canvas/70 text-fg-secondary transition-colors duration-100 ease-standard hover:border-stroke-accent hover:bg-surface-accent-subtle hover:text-fg-accent focus-visible:border-stroke-focus"
          @click="store.startPicking()"
        >
          <Plus class="size-3.5 shrink-0" :stroke-width="1.75" />
          <span v-if="slot.label" class="max-w-9 truncate text-[10px] leading-none font-medium">
            {{ slot.label }}
          </span>
        </button>
      </UiTooltip>

      <div v-else-if="slot.reference.preview" class="group/ref relative size-10">
        <UiTooltip :text="slot.statusText" side="top">
          <div
            class="relative size-10 overflow-hidden rounded-lg border bg-surface-muted transition-colors duration-100 ease-standard focus-visible:ring-1 focus-visible:ring-stroke-focus"
            :class="
              slot.reference.state === 'unreadable'
                ? 'border-stroke-warning'
                : 'border-stroke-default group-hover/ref:border-stroke-default-hover'
            "
            tabindex="0"
            :aria-label="slot.statusText"
          >
            <img
              :src="slot.reference.preview"
              alt=""
              class="size-full object-cover"
              :class="{ 'opacity-40': slot.reference.state !== 'ready' }"
            />
            <span
              v-if="slot.label"
              class="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 via-black/35 to-transparent px-1 pt-2.5 pb-1 text-center text-[10px] leading-none font-medium text-fg-on-image"
            >
              {{ slot.label }}
            </span>
            <span
              v-if="slot.reference.state !== 'ready'"
              class="pointer-events-none absolute inset-0 grid place-items-center bg-surface-raised/55"
            >
              <UiSpinner
                v-if="slot.reference.state === 'preparing'"
                size="md"
                tone="muted"
                decorative
              />
              <TriangleAlert v-else class="size-4 text-fg-warning" :stroke-width="2" />
            </span>
          </div>
        </UiTooltip>
        <button
          type="button"
          class="generator-reference-remove invisible absolute -top-1.5 -right-1.5 z-10 grid size-4 place-items-center rounded-full bg-surface-inverse text-fg-inverse shadow-control ring-2 ring-surface-overlay transition-colors duration-100 ease-standard group-focus-within/ref:visible group-hover/ref:visible hover:bg-surface-inverse-hover focus-visible:visible"
          :aria-label="slot.removeLabel"
          @click="store.removeReference(generatorId, slot.reference.nodeId)"
        >
          <X class="size-2.5" :stroke-width="2" />
        </button>
      </div>

      <div
        v-else
        class="group/ref flex h-7 max-w-44 min-w-0 items-center gap-1.5 rounded-lg pr-1 pl-2 transition-colors duration-150 ease-standard"
        :class="
          slot.reference.state === 'unreadable'
            ? 'bg-surface-warning-subtle hover:bg-surface-warning-subtle-hover'
            : 'bg-surface-control/75 hover:bg-surface-control'
        "
      >
        <UiTooltip :text="slot.statusText" side="top">
          <div
            class="flex min-w-0 flex-1 items-center gap-1.5 rounded-sm outline-none focus-visible:ring-1 focus-visible:ring-stroke-focus"
            tabindex="0"
            :aria-label="slot.statusText"
          >
            <UiSpinner
              v-if="slot.reference.state === 'preparing'"
              size="sm"
              tone="muted"
              decorative
            />
            <TriangleAlert
              v-else-if="slot.reference.state === 'unreadable'"
              class="size-3.5 shrink-0 text-fg-warning"
              :stroke-width="2"
            />
            <component
              :is="slot.reference.icon"
              v-else
              class="size-3.5 shrink-0 text-fg-tertiary"
              :stroke-width="1.6"
            />
            <span class="min-w-0 truncate text-caption font-medium text-fg-primary">
              {{ slot.reference.title }}
            </span>
          </div>
        </UiTooltip>
        <button
          type="button"
          class="grid size-5 shrink-0 place-items-center rounded-md text-fg-tertiary transition-colors duration-150 ease-standard group-hover/ref:text-fg-secondary hover:bg-surface-control-hover hover:text-fg-primary focus-visible:text-fg-primary active:bg-surface-control-pressed"
          :aria-label="slot.removeLabel"
          @click="store.removeReference(generatorId, slot.reference.nodeId)"
        >
          <X class="size-3" :stroke-width="1.75" />
        </button>
      </div>
    </li>
  </ul>
</template>

<style scoped>
/* A pointer-less device cannot hover the thumbnail, so its dismiss badge stays visible. */
@media (hover: none) {
  .generator-reference-remove {
    visibility: visible;
  }
}
</style>

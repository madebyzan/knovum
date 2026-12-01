<script setup lang="ts">
import { LoaderCircle, Plus, TriangleAlert, X } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import UiTooltip from "../../../../../shared/ui/UiTooltip.vue";
import { useCanvasGeneratorStore } from "../generator-store";
import type { FramePlace, ReferenceSlot, ReferenceView } from "./use-reference-readings";

/**
 * What a generator makes from, above its prompt: pictures as thumbnails, anything else by name.
 * Each carries its own state, so a blocked Generate button is never a mystery.
 *
 * A video mode that names frames gets one labelled place per frame, in the order its request
 * carries them, and a place still to fill is the way to fill it.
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

const places = computed(() =>
  props.slots.map(({ place, reference }) => ({
    place,
    reference,
    label: place ? t(PLACE_LABELS[place]) : undefined,
    addLabel: place ? t(PLACE_ADD_LABELS[place]) : undefined,
  })),
);

function status(reference: ReferenceView) {
  if (reference.state === "preparing")
    return t("spaces.creation.generator.references.preparing", { title: reference.title });
  if (reference.state === "unreadable")
    return t("spaces.creation.generator.references.unreadable", { title: reference.title });
  return reference.title;
}

function removeLabel(reference: ReferenceView) {
  return t("spaces.creation.generator.references.remove", { title: reference.title });
}
</script>

<template>
  <ul class="flex flex-wrap items-end gap-2 px-3 pt-3" data-generator-references>
    <li
      v-for="slot in places"
      :key="slot.reference?.nodeId ?? slot.place"
      class="flex min-w-0 flex-col gap-1"
    >
      <span v-if="slot.label" class="pl-0.5 text-caption-sm leading-none text-fg-tertiary">
        {{ slot.label }}
      </span>

      <UiTooltip v-if="!slot.reference" :text="slot.addLabel ?? ''" side="top">
        <button
          type="button"
          :data-frame-place="slot.place"
          :aria-label="slot.addLabel"
          class="grid size-12 place-items-center rounded-lg border border-dashed border-stroke-default bg-surface-control/40 text-fg-tertiary transition-[color,background-color,border-color] duration-100 ease-standard hover:border-stroke-default-hover hover:bg-surface-control hover:text-fg-secondary focus-visible:border-stroke-focus"
          @click="store.startPicking()"
        >
          <Plus class="size-4" :stroke-width="1.7" />
        </button>
      </UiTooltip>

      <div v-else-if="!slot.reference.preview" class="group/ref relative min-w-0">
        <UiTooltip :text="status(slot.reference)" side="top">
          <div
            class="flex h-12 max-w-40 items-center gap-2 overflow-hidden rounded-lg border border-stroke-default bg-surface-control/60 py-1 pr-7 pl-1 transition-colors duration-100 ease-standard hover:bg-surface-control-hover"
            tabindex="0"
            :aria-label="status(slot.reference)"
          >
            <span
              class="grid size-10 shrink-0 place-items-center rounded-md bg-surface-raised text-fg-secondary"
              :class="slot.reference.state === 'unreadable' && 'text-fg-warning'"
            >
              <component :is="slot.reference.icon" class="size-4" :stroke-width="1.6" />
            </span>
            <span class="min-w-0 truncate text-caption text-fg-primary">
              {{ slot.reference.title }}
            </span>
          </div>
        </UiTooltip>
        <span
          v-if="slot.reference.state !== 'ready'"
          class="pointer-events-none absolute top-1/2 left-1 grid size-10 -translate-y-1/2 place-items-center rounded-md bg-surface-raised"
        >
          <LoaderCircle
            v-if="slot.reference.state === 'preparing'"
            class="size-5 animate-spin text-fg-secondary"
            :stroke-width="2"
          />
          <TriangleAlert v-else class="size-4 text-fg-warning" :stroke-width="2" />
        </span>
        <button
          type="button"
          class="generator-reference-remove absolute top-1/2 right-1 grid size-5 -translate-y-1/2 place-items-center rounded-full text-fg-tertiary opacity-60 transition-[opacity,color,background-color] duration-100 ease-standard group-focus-within/ref:opacity-100 group-hover/ref:opacity-100 hover:bg-surface-control-hover hover:text-fg-primary focus-visible:opacity-100 active:bg-surface-control-pressed"
          :aria-label="removeLabel(slot.reference)"
          @click="store.removeReference(generatorId, slot.reference.nodeId)"
        >
          <X class="size-3" :stroke-width="2" />
        </button>
      </div>

      <div v-else class="group/ref relative size-12">
        <UiTooltip :text="status(slot.reference)" side="top">
          <div
            class="size-12 overflow-hidden rounded-lg border bg-surface-muted transition-colors duration-100 ease-standard"
            :class="slot.reference.state === 'unreadable' ? 'border-stroke-warning' : 'border-stroke-default'"
            tabindex="0"
            :aria-label="status(slot.reference)"
          >
            <img
              :src="slot.reference.preview"
              alt=""
              class="size-full object-cover transition-opacity duration-150"
              :class="{ 'opacity-45': slot.reference.state !== 'ready' }"
            />
          </div>
        </UiTooltip>
        <span
          v-if="slot.reference.state !== 'ready'"
          class="pointer-events-none absolute inset-0 grid place-items-center rounded-lg bg-surface-raised/55"
        >
          <LoaderCircle
            v-if="slot.reference.state === 'preparing'"
            class="size-5 animate-spin text-fg-secondary"
            :stroke-width="2"
          />
          <span
            v-else
            class="grid size-6 place-items-center rounded-full bg-surface-raised text-fg-warning shadow-control"
          >
            <TriangleAlert class="size-3.5" :stroke-width="2" />
          </span>
        </span>
        <button
          type="button"
          class="generator-reference-remove absolute top-1 right-1 grid size-5 place-items-center rounded-full border border-stroke-default bg-surface-raised text-fg-secondary opacity-0 shadow-control transition-[opacity,color] duration-100 ease-standard group-focus-within/ref:opacity-100 group-hover/ref:opacity-100 hover:text-fg-primary focus-visible:opacity-100"
          :aria-label="removeLabel(slot.reference)"
          @click="store.removeReference(generatorId, slot.reference.nodeId)"
        >
          <X class="size-3" :stroke-width="2" />
        </button>
      </div>
    </li>
  </ul>
</template>

<style scoped>
/* A pointer-less device cannot hover the chip, so its way to remove one stays in view. */
@media (hover: none) {
  .generator-reference-remove {
    opacity: 1;
  }
}
</style>

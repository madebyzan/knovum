<script setup lang="ts">
import { LayoutGrid, Star } from "@lucide/vue";
import { useI18n } from "vue-i18n";

import UiIconButton from "../../../../../shared/ui/UiIconButton.vue";
import UiInput from "../../../../../shared/ui/UiInput.vue";
import { spaceAssetSource } from "../../../assets/node-preview-source";
import type { Space } from "../../../model/space";

defineProps<{ space: Space; layout: "grid" | "list"; editing: boolean; tabIndex: number }>();
const draftTitle = defineModel<string>("draftTitle", { required: true });
const emit = defineEmits<{ open: []; menu: []; favorite: []; finish: []; cancel: [] }>();
const { d, t } = useI18n();
</script>
<template>
  <article
    class="group relative overflow-hidden"
    :class="
      layout === 'grid'
        ? 'rounded-panel border border-stroke-default bg-surface-muted'
        : 'flex items-center gap-3 rounded-lg px-3 py-2.5 transition-colors duration-150 ease-standard focus-within:bg-surface-muted hover:bg-surface-muted'
    "
    @contextmenu.prevent="emit('menu')"
  >
    <button
      type="button"
      class="absolute inset-0 z-10 outline-none focus-visible:ring-2 focus-visible:ring-stroke-focus focus-visible:ring-inset"
      @click="emit('open')"
      :tabindex="tabIndex"
      :data-library-space-id="space.id"
      :aria-label="space.title"
    />
    <div
      class="shrink-0 overflow-hidden bg-surface-canvas"
      :class="
        layout === 'grid'
          ? 'aspect-video w-full'
          : 'aspect-video w-24 rounded-md border border-stroke-default shadow-control'
      "
    >
      <img
        v-if="space.thumbnailPath"
        :src="spaceAssetSource(space.thumbnailPath)"
        alt=""
        decoding="async"
        class="size-full object-cover"
      />
      <div v-else class="grid size-full place-items-center text-fg-tertiary/40">
        <LayoutGrid class="size-5" :stroke-width="1.5" />
      </div>
    </div>
    <div
      class="relative min-w-0 flex-1"
      :class="layout === 'grid' ? 'border-t border-stroke-divider px-3 py-2.5' : 'pr-9'"
    >
      <UiIconButton
        v-if="space.kind === 'space'"
        class="absolute z-20 group-focus-within:opacity-100 group-hover:opacity-100"
        :class="[
          layout === 'grid' ? 'top-1.5 right-1.5' : 'top-1/2 right-0 -translate-y-1/2',
          space.favorite ? 'opacity-100' : 'opacity-0',
        ]"
        size="sm"
        tooltip
        :active="space.favorite"
        :label="t(space.favorite ? 'spaces.space.unfavorite' : 'spaces.space.favorite')"
        @click="emit('favorite')"
      >
        <Star class="size-3.5" :fill="space.favorite ? 'currentColor' : 'none'" />
      </UiIconButton>
      <UiInput
        v-if="editing"
        v-model="draftTitle"
        data-library-title-editor
        size="sm"
        class="relative z-20 w-full"
        @click.stop
        @blur="emit('finish')"
        @commit.prevent="emit('finish')"
        @cancel.prevent="emit('cancel')"
      />
      <h2
        v-else
        class="truncate text-label font-semibold text-fg-primary"
        :class="{ 'pr-7': layout === 'grid' }"
      >
        {{ space.title }}
      </h2>
      <p class="mt-0.5 text-caption text-fg-tertiary">
        {{ t("spaces.space.nodeCount", { count: space.nodeCount }) }} ·
        {{ d(space.updatedAt, "medium") }}
      </p>
    </div>
  </article>
</template>

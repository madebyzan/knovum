<script setup lang="ts">
import { Columns2, Eye, SquareSplitHorizontal, X } from "@lucide/vue";
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from "reka-ui";
import { shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import { DIALOG_LAYER_CLASSES } from "../../../../shared/ui/ui-classes";
import type { ComparisonMode } from "../comparison/comparison-view";
import SpaceImageComparisonStage from "./SpaceImageComparisonStage.vue";

/**
 * Darkroom studio comparison window: structured header + dedicated viewport + bottom control dock,
 * keeping images cleanly framed away from macOS traffic lights and zoom controls.
 */
const open = defineModel<boolean>("open", { required: true });
const props = defineProps<{ before: string | undefined; after: string; error: unknown }>();
const { t } = useI18n();

const mode = shallowRef<ComparisonMode>("split");
const buttonPeek = shallowRef(false);

watch(open, (isOpen) => {
  if (!isOpen) buttonPeek.value = false;
});
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogContent
        class="fixed inset-0 flex flex-col bg-[#111214] text-white outline-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0"
        :class="DIALOG_LAYER_CLASSES.dialog.content"
      >
        <DialogTitle class="sr-only">{{ t("spaces.media.imageComparison.title") }}</DialogTitle>
        <DialogDescription class="sr-only">{{ t("spaces.media.imageComparison.hint") }}</DialogDescription>

        <header
          class="grid h-13 shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-3 border-b border-white/[0.07] bg-[#141518] pr-4 pl-22 select-none"
        >
          <span class="truncate text-caption font-medium text-white/75">
            {{ t("spaces.media.imageComparison.title") }}
          </span>

          <div
            role="tablist"
            class="inline-flex items-center gap-0.5 rounded-lg bg-white/[0.06] p-0.5 ring-1 ring-white/[0.08]"
          >
            <button
              type="button"
              role="tab"
              data-testid="comparison-mode-split"
              :aria-selected="mode === 'split'"
              class="inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-caption-sm font-medium whitespace-nowrap transition-colors"
              :class="
                mode === 'split' ? 'bg-white/14 text-white shadow-xs' : 'text-white/60 hover:text-white/90'
              "
              @click="mode = 'split'"
            >
              <SquareSplitHorizontal class="size-3.5 shrink-0" :stroke-width="1.75" />
              <span>{{ t("spaces.media.imageComparison.modeSplit") }}</span>
            </button>
            <button
              type="button"
              role="tab"
              data-testid="comparison-mode-side-by-side"
              :aria-selected="mode === 'sideBySide'"
              class="inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-caption-sm font-medium whitespace-nowrap transition-colors"
              :class="
                mode === 'sideBySide'
                  ? 'bg-white/14 text-white shadow-xs'
                  : 'text-white/60 hover:text-white/90'
              "
              @click="mode = 'sideBySide'"
            >
              <Columns2 class="size-3.5 shrink-0" :stroke-width="1.75" />
              <span>{{ t("spaces.media.imageComparison.modeSideBySide") }}</span>
            </button>
          </div>

          <div class="flex items-center justify-end gap-2">
            <button
              v-if="props.before && mode === 'split'"
              type="button"
              data-testid="comparison-hold-original"
              class="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-caption-sm font-medium whitespace-nowrap ring-1 transition-colors"
              :class="
                buttonPeek
                  ? 'bg-white/18 text-white ring-white/25'
                  : 'bg-white/[0.05] text-white/75 ring-white/10 hover:bg-white/10 hover:text-white'
              "
              @pointerdown.prevent="buttonPeek = true"
              @pointerup="buttonPeek = false"
              @pointerleave="buttonPeek = false"
              @pointercancel="buttonPeek = false"
            >
              <Eye class="size-3.5 shrink-0" :stroke-width="1.75" />
              <span>{{ t("spaces.media.imageComparison.holdOriginal") }}</span>
            </button>

            <DialogClose
              :aria-label="t('common.close')"
              class="grid size-8 place-items-center rounded-lg bg-white/[0.05] text-white/75 ring-1 ring-white/10 transition-colors hover:bg-white/12 hover:text-white focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:outline-none"
            >
              <X class="size-4" :stroke-width="1.75" />
            </DialogClose>
          </div>
        </header>

        <SpaceImageComparisonStage
          v-if="props.before"
          :before="props.before"
          :after="props.after"
          :mode="mode"
          :hold-original="buttonPeek"
        />
        <p v-else class="grid flex-1 place-items-center text-caption text-white/60">
          {{ props.error ? getErrorMessage(props.error) : t("spaces.media.imageComparison.preparing") }}
        </p>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

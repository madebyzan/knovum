<script setup lang="ts">
import { FileText } from "@lucide/vue";
import { useI18n } from "vue-i18n";

import UiShimmerText from "../../../../shared/ui/UiShimmerText.vue";
import UiSkeleton from "../../../../shared/ui/UiSkeleton.vue";

const { t } = useI18n();
const TOOLBAR_PLACEHOLDERS = ["w-7", "w-7", "w-11", "w-7", "w-7", "w-7", "w-14"];
const PARAGRAPH_PLACEHOLDERS = ["w-full", "w-11/12", "w-4/5", "w-full", "w-2/3"];
const SECONDARY_PLACEHOLDERS = ["w-full", "w-5/6", "w-3/4"];
</script>

<template>
  <section
    class="absolute inset-0 z-30 flex min-h-0 flex-col bg-surface-canvas"
    aria-live="polite"
    aria-busy="true"
  >
    <header
      class="flex h-toolbar shrink-0 items-center gap-2 border-b border-stroke-divider bg-surface-chrome px-3"
    >
      <FileText class="size-3.5 text-fg-secondary" :stroke-width="1.55" />
      <span class="text-caption font-medium text-fg-secondary">{{ t("spaces.nodeTypes.markdown") }}</span>
      <div class="flex-1" />
      <UiShimmerText indicator class="text-caption">
        {{ t("spaces.editor.loading.message") }}
      </UiShimmerText>
    </header>
    <div
      class="flex h-toolbar shrink-0 items-center gap-2 border-b border-stroke-divider bg-surface-chrome/80 px-3"
    >
      <UiSkeleton
        v-for="(placeholder, index) in TOOLBAR_PLACEHOLDERS"
        :key="index"
        rounded="md"
        :delay-ms="index * 45"
        class="h-5"
        :class="placeholder"
      />
    </div>
    <div class="min-h-0 flex-1 overflow-hidden">
      <article class="mx-auto w-full max-w-3xl px-10 py-12 sm:px-14">
        <UiSkeleton rounded="md" class="h-7 w-3/5" />
        <p class="mt-3 text-caption text-fg-tertiary">{{ t("spaces.editor.loading.hint") }}</p>
        <div class="mt-10 space-y-3">
          <UiSkeleton
            v-for="(placeholder, index) in PARAGRAPH_PLACEHOLDERS"
            :key="index"
            rounded="full"
            :delay-ms="(index + 1) * 65"
            class="h-3"
            :class="placeholder"
          />
        </div>
        <UiSkeleton rounded="md" :delay-ms="420" class="mt-9 h-5 w-1/3" />
        <div class="mt-5 space-y-3">
          <UiSkeleton
            v-for="(placeholder, index) in SECONDARY_PLACEHOLDERS"
            :key="index"
            rounded="full"
            :delay-ms="480 + index * 65"
            class="h-3"
            :class="placeholder"
          />
        </div>
      </article>
    </div>
  </section>
</template>

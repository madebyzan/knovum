<script setup lang="ts">
import { AlertTriangle } from "@lucide/vue";
import { useI18n } from "vue-i18n";

import UiActivityMark from "../../../../shared/ui/UiActivityMark.vue";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiShimmerText from "../../../../shared/ui/UiShimmerText.vue";
import UiSkeleton from "../../../../shared/ui/UiSkeleton.vue";
import type { VideoEditor } from "./use-video-editor";

const props = defineProps<{ editor: VideoEditor }>();
const { t } = useI18n();
const { bootstrap, session } = props.editor;
</script>

<template>
  <div
    v-if="session.obsolete.value || bootstrap.error.value"
    class="grid min-h-0 flex-1 place-content-center justify-items-center gap-3 px-8 text-center"
  >
    <template v-if="session.obsolete.value">
      <AlertTriangle class="size-7 text-fg-warning" />
      <h2 class="text-title-sm font-semibold">
        {{ t("spaces.media.videoEditor.obsolete.title") }}
      </h2>
      <p class="max-w-md text-body text-fg-secondary">
        {{ t("spaces.media.videoEditor.obsolete.description") }}
      </p>
      <UiButton variant="primary" size="sm" @click="bootstrap.reset">
        {{ t("spaces.media.videoEditor.obsolete.action") }}
      </UiButton>
    </template>
    <template v-else>
      <AlertTriangle class="size-7 text-fg-danger" />
      <p class="max-w-md text-body text-fg-danger">{{ bootstrap.error.value }}</p>
      <UiButton size="sm" @click="bootstrap.retry">
        {{ t("spaces.media.videoEditor.preview.retry") }}
      </UiButton>
    </template>
  </div>
  <div v-else class="relative flex min-h-0 flex-1 flex-col gap-3 p-4" aria-busy="true" aria-live="polite">
    <div class="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_17rem]">
      <div
        class="relative flex min-h-0 items-center justify-center overflow-hidden rounded-xl border border-stroke-divider bg-surface-muted/70 p-6"
      >
        <UiSkeleton rounded="lg" class="aspect-video w-full max-w-2xl" />
        <div
          class="absolute inline-flex items-center gap-2 rounded-full border border-stroke-strong/75 bg-surface-overlay/90 px-3.5 py-1.5 text-caption font-medium text-fg-primary shadow-control backdrop-blur-md"
        >
          <UiActivityMark size="sm" class="text-fg-accent" />
          <UiShimmerText>{{ t("spaces.media.videoEditor.loading") }}</UiShimmerText>
        </div>
      </div>
      <div class="hidden flex-col gap-3 rounded-xl border border-stroke-divider bg-surface-panel p-4 lg:flex">
        <UiSkeleton rounded="md" class="h-4 w-24" />
        <UiSkeleton rounded="md" :delay-ms="70" class="h-8 w-full" />
        <UiSkeleton rounded="md" :delay-ms="140" class="h-8 w-full" />
        <UiSkeleton rounded="md" :delay-ms="210" class="mt-2 h-24 w-full" />
      </div>
    </div>
    <div
      class="flex h-36 shrink-0 flex-col gap-2 rounded-xl border border-stroke-divider bg-surface-panel p-3"
    >
      <div class="flex items-center justify-between">
        <UiSkeleton rounded="md" class="h-4 w-28" />
        <UiSkeleton rounded="full" :delay-ms="60" class="h-5 w-20" />
        <UiSkeleton rounded="md" :delay-ms="120" class="h-4 w-24" />
      </div>
      <UiSkeleton rounded="md" :delay-ms="140" class="h-6 w-3/5" />
      <UiSkeleton rounded="md" :delay-ms="200" class="h-10 w-full" />
      <UiSkeleton rounded="md" :delay-ms="260" class="h-6 w-4/5" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ImagePlus, Plus, RefreshCw, Video, X } from "@lucide/vue";
import { computed, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import { toDesktopAssetUrl } from "../../../../foundation/desktop/asset-url";
import type { StagedPublishAsset } from "../../../../shared/contracts/generated/spaces/StagedPublishAsset";
import type { PlatformMediaMode } from "../destinations/destination-spec";
import { isVideoAsset } from "../draft-state";
import type { MediaPickKind } from "../media-staging";
import SpacePublishVideoPlayer from "./SpacePublishVideoPlayer.vue";
import { useSortableDrag } from "./use-sortable-drag";

const props = defineProps<{
  assets: readonly StagedPublishAsset[];
  pickingMedia: boolean;
  mediaMode: PlatformMediaMode;
  requiresMedia: boolean;
  maxVideoCovers: number;
  activeImageIndex?: number | undefined;
  sectionLabel?: string;
  ratioHint?: string;
  maxImages?: number;
}>();

const emit = defineEmits<{
  pickMedia: [kind: MediaPickKind];
  removeAsset: [assetId: string];
  reorderAsset: [fromAssetId: string, toAssetId: string];
  selectImage: [index: number];
}>();

const { t } = useI18n();
const gridRef = useTemplateRef<HTMLElement>("gridRef");

const videoAsset = computed(() => props.assets.find(isVideoAsset) ?? null);
const imageAssets = computed(() => props.assets.filter((a) => !isVideoAsset(a)));
const isVideoActive = computed(() => Boolean(videoAsset.value) || props.mediaMode === "video_required");
const showImageSlot = computed(() => !isVideoActive.value || props.maxVideoCovers > 0);
const effectiveImageLimit = computed(() =>
  isVideoActive.value ? props.maxVideoCovers : (props.maxImages ?? 0),
);
const effectiveHeaderLabel = computed(() => {
  if (props.mediaMode === "video_required") return t("spaces.publishing.media.videoAndCover");
  if (videoAsset.value) {
    return props.maxVideoCovers > 0
      ? t("spaces.publishing.media.videoAndCover")
      : t("spaces.publishing.media.videoOnly");
  }
  return props.sectionLabel ?? "";
});
const emptyPickKind = computed<MediaPickKind>(() => {
  if (props.mediaMode === "images_only") return "image";
  if (props.mediaMode === "video_required") return "video";
  return "all";
});
const tilePickKind = computed<MediaPickKind>(() =>
  isVideoActive.value || props.mediaMode === "images_only" ? "image" : "all",
);
const canAddMoreImages = computed(
  () =>
    showImageSlot.value &&
    (!effectiveImageLimit.value || imageAssets.value.length < effectiveImageLimit.value),
);
const canReplaceCover = computed(
  () => isVideoActive.value && props.maxVideoCovers > 0 && imageAssets.value.length >= props.maxVideoCovers,
);
const canAttachStandaloneVideo = computed(
  () => props.mediaMode !== "images_only" && props.mediaMode !== "video_required" && !videoAsset.value,
);

const gridDrag = useSortableDrag({
  items: imageAssets,
  getKey: (asset) => asset.assetId,
  containerRef: gridRef,
  itemSelector: "[data-asset-id]",
  axis: "both",
  ghostScale: 1.06,
  onCommitReorder(_fromIndex, targetIndex, fromId, toId) {
    emit("reorderAsset", fromId, toId);
    emit("selectImage", targetIndex);
  },
});

const usesContainFit = (asset: StagedPublishAsset) => asset.kind === "rendered_card";
</script>

<template>
  <section class="space-y-2">
    <div v-if="effectiveHeaderLabel || ratioHint" class="flex items-center justify-between gap-2">
      <div class="flex min-w-0 items-center gap-2">
        <span v-if="effectiveHeaderLabel" class="text-caption-sm font-medium text-fg-secondary">
          {{ effectiveHeaderLabel }}
        </span>
        <span v-if="ratioHint" class="truncate text-caption-sm text-fg-tertiary">
          {{ ratioHint }}
        </span>
      </div>
      <span
        v-if="!isVideoActive && effectiveImageLimit > 0 && imageAssets.length > 0"
        class="shrink-0 text-caption-sm tabular-nums"
        :class="imageAssets.length > effectiveImageLimit ? 'font-medium text-fg-danger' : 'text-fg-tertiary'"
      >
        {{ imageAssets.length }}/{{ effectiveImageLimit }}
      </span>
      <span
        v-else-if="mediaMode === 'video_required' && !videoAsset"
        class="shrink-0 text-caption-sm text-fg-danger"
      >
        {{ t("spaces.publishing.validation.videoRequired") }}
      </span>
      <span v-else-if="requiresMedia && assets.length === 0" class="shrink-0 text-caption-sm text-fg-warning">
        {{ t("spaces.publishing.validation.mediaRequired") }}
      </span>
    </div>

    <SpacePublishVideoPlayer
      v-if="videoAsset"
      :video="videoAsset"
      :cover="imageAssets[0]"
      :picking-media="pickingMedia"
      @replace="emit('pickMedia', 'video')"
      @remove="emit('removeAsset', videoAsset.assetId)"
    />

    <div v-else-if="mediaMode === 'video_required'" class="flex items-center gap-2">
      <button
        type="button"
        :disabled="pickingMedia"
        class="inline-flex h-8 items-center gap-1.5 rounded-lg border border-dashed border-stroke-default px-3 text-caption text-fg-secondary transition-colors duration-120 hover:border-stroke-strong hover:bg-surface-control-hover hover:text-fg-primary disabled:opacity-40"
        @click="emit('pickMedia', 'video')"
      >
        <Video class="size-3.5" :stroke-width="1.6" />
        <span>{{ t("spaces.publishing.media.addVideo") }}</span>
      </button>
    </div>

    <template v-if="showImageSlot">
      <div v-if="imageAssets.length > 0" ref="gridRef" class="flex flex-wrap items-center gap-2 select-none">
        <TransitionGroup name="media-tile">
          <div
            v-for="(img, index) in gridDrag.orderedItems.value"
            :key="img.assetId"
            :data-asset-id="img.assetId"
            class="group relative size-16 shrink-0 overflow-hidden rounded-lg border"
            :class="[
              gridDrag.activeKey.value === img.assetId
                ? 'border-dashed border-stroke-accent/60 bg-surface-accent-subtle/35'
                : [
                    usesContainFit(img) ? 'bg-surface-raised p-1' : 'bg-surface-muted',
                    'transition-colors duration-120',
                    activeImageIndex === index
                      ? 'border-stroke-strong ring-1 ring-stroke-strong/50'
                      : 'border-stroke-divider hover:border-stroke-strong',
                  ],
            ]"
            @mousedown="gridDrag.start($event, img.assetId, index)"
          >
            <button
              type="button"
              class="block size-full outline-none focus-visible:ring-2 focus-visible:ring-stroke-focus focus-visible:ring-inset"
              :class="imageAssets.length > 1 ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'"
              :aria-label="img.fileName"
              @click="emit('selectImage', index)"
            >
              <img
                :src="toDesktopAssetUrl(img.assetPath)"
                :alt="img.fileName"
                draggable="false"
                class="pointer-events-none size-full"
                :class="[
                  usesContainFit(img) ? 'object-contain' : 'object-cover',
                  gridDrag.activeKey.value === img.assetId ? 'opacity-0' : '',
                ]"
              />
            </button>
            <span
              v-if="index === 0 && gridDrag.activeKey.value !== img.assetId"
              class="pointer-events-none absolute bottom-0.5 left-0.5 rounded bg-surface-stage/78 px-1 py-px text-[9.5px] leading-tight font-medium text-fg-on-image"
            >
              {{
                isVideoActive ? t("spaces.publishing.media.videoCover") : t("spaces.publishing.media.cover")
              }}
            </span>
            <button
              v-if="!gridDrag.activeKey.value"
              type="button"
              class="absolute top-1 right-1 grid size-4.5 place-items-center rounded-full bg-surface-stage/80 text-fg-on-image opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-surface-stage focus-visible:opacity-100"
              :aria-label="t('common.remove')"
              @mousedown.stop
              @click.stop="emit('removeAsset', img.assetId)"
            >
              <X class="size-2.5" :stroke-width="1.8" />
            </button>
          </div>
        </TransitionGroup>

        <button
          v-if="canAddMoreImages"
          type="button"
          :disabled="pickingMedia"
          class="grid size-16 shrink-0 place-items-center rounded-lg border border-dashed border-stroke-default text-fg-tertiary transition-colors duration-120 hover:border-stroke-strong hover:bg-surface-control-hover hover:text-fg-primary disabled:opacity-40"
          :title="
            isVideoActive ? t('spaces.publishing.media.addCover') : t('spaces.publishing.media.addMedia')
          "
          :aria-label="
            isVideoActive ? t('spaces.publishing.media.addCover') : t('spaces.publishing.media.addMedia')
          "
          @click="emit('pickMedia', tilePickKind)"
        >
          <Plus class="size-4" :stroke-width="1.55" />
        </button>

        <button
          v-else-if="canReplaceCover"
          type="button"
          :disabled="pickingMedia"
          class="inline-flex h-8 items-center gap-1.5 rounded-lg border border-dashed border-stroke-default px-2.5 text-caption-sm text-fg-secondary transition-colors duration-120 hover:border-stroke-strong hover:bg-surface-control-hover hover:text-fg-primary disabled:opacity-40"
          @click="emit('pickMedia', 'image')"
        >
          <RefreshCw class="size-3" :stroke-width="1.65" />
          <span>{{ t("spaces.publishing.media.replaceCover") }}</span>
        </button>

        <button
          v-if="canAttachStandaloneVideo && !canAddMoreImages"
          type="button"
          :disabled="pickingMedia"
          class="inline-flex h-8 items-center gap-1.5 rounded-lg border border-dashed border-stroke-default px-2.5 text-caption-sm text-fg-secondary transition-colors duration-120 hover:border-stroke-strong hover:bg-surface-control-hover hover:text-fg-primary disabled:opacity-40"
          @click="emit('pickMedia', 'video')"
        >
          <Video class="size-3.5" :stroke-width="1.6" />
          <span>{{ t("spaces.publishing.media.addVideo") }}</span>
        </button>
      </div>

      <div v-else-if="isVideoActive" class="flex items-center gap-1.5">
        <button
          type="button"
          :disabled="pickingMedia"
          class="inline-flex h-7 items-center gap-1.5 rounded-md border border-dashed border-stroke-default px-2.5 text-caption text-fg-secondary transition-colors duration-120 hover:border-stroke-strong hover:bg-surface-control-hover hover:text-fg-primary disabled:opacity-40"
          @click="emit('pickMedia', 'image')"
        >
          <ImagePlus class="size-3.5" :stroke-width="1.55" />
          <span>{{ t("spaces.publishing.media.addCover") }}</span>
        </button>
      </div>

      <div v-else class="flex items-center gap-1.5">
        <button
          type="button"
          :disabled="pickingMedia"
          class="inline-flex h-7 items-center gap-1.5 rounded-md border border-dashed border-stroke-default px-2.5 text-caption text-fg-secondary transition-colors duration-120 hover:border-stroke-strong hover:bg-surface-control-hover hover:text-fg-primary disabled:opacity-40"
          @click="emit('pickMedia', emptyPickKind)"
        >
          <ImagePlus class="size-3.5" :stroke-width="1.55" />
          <span>{{ t("spaces.publishing.media.addMedia") }}</span>
        </button>
      </div>
    </template>

    <Teleport to="body">
      <div
        v-if="gridDrag.activeItem.value && gridDrag.ghostStyle.value"
        aria-hidden="true"
        class="pointer-events-none fixed top-0 left-0 z-50 overflow-hidden rounded-lg border border-stroke-strong/70 shadow-popover will-change-transform"
        :class="usesContainFit(gridDrag.activeItem.value) ? 'bg-surface-raised p-1' : 'bg-surface-muted'"
        :style="gridDrag.ghostStyle.value"
      >
        <img
          :src="toDesktopAssetUrl(gridDrag.activeItem.value.assetPath)"
          alt=""
          class="size-full"
          :class="usesContainFit(gridDrag.activeItem.value) ? 'object-contain' : 'object-cover'"
        />
        <span
          v-if="gridDrag.hoverIndex.value === 0"
          class="absolute bottom-0.5 left-0.5 rounded bg-surface-stage/82 px-1 py-px text-[9.5px] leading-tight font-medium text-fg-on-image"
        >
          {{ isVideoActive ? t("spaces.publishing.media.videoCover") : t("spaces.publishing.media.cover") }}
        </span>
      </div>
    </Teleport>
  </section>
</template>

<style scoped>
.media-tile-move {
  transition: transform 200ms cubic-bezier(0.22, 1, 0.36, 1);
}

@media (prefers-reduced-motion: reduce) {
  .media-tile-move {
    transition: none;
  }
}
</style>

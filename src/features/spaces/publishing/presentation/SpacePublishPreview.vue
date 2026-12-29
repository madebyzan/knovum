<script setup lang="ts">
import { Monitor, Smartphone } from "@lucide/vue";
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import type { PublishDispatchPayload } from "../../../../shared/contracts/generated/spaces/PublishDispatchPayload";
import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import type { StagedPublishAsset } from "../../../../shared/contracts/generated/spaces/StagedPublishAsset";
import UiSegmentedControl from "../../../../shared/ui/UiSegmentedControl.vue";
import type { XComposeOptions } from "../destinations/destination-spec";
import PreviewInstagramPost from "./previews/PreviewInstagramPost.vue";
import PreviewLinkedinReddit from "./previews/PreviewLinkedinReddit.vue";
import PreviewShortVideo from "./previews/PreviewShortVideo.vue";
import PreviewTechArticle from "./previews/PreviewTechArticle.vue";
import PreviewVideoWatch from "./previews/PreviewVideoWatch.vue";
import PreviewWechatArticle from "./previews/PreviewWechatArticle.vue";
import PreviewXiaohongshuNote from "./previews/PreviewXiaohongshuNote.vue";
import PreviewXThread from "./previews/PreviewXThread.vue";
import PreviewZhihuArticle from "./previews/PreviewZhihuArticle.vue";

const props = defineProps<{
  platformId: SocialPlatformId;
  payload: PublishDispatchPayload;
  assets: readonly StagedPublishAsset[];
  xOptions?: XComposeOptions;
}>();

const activeSlideIndex = defineModel<number>("activeSlideIndex", { required: true });
const focusedThreadIndex = defineModel<number>("focusedThreadIndex", { required: true });

const { t } = useI18n();
const viewportMode = ref<"mobile" | "desktop">("mobile");

const supportsViewportToggle = computed(
  () =>
    props.platformId === "wechat_official" ||
    props.platformId === "zhihu" ||
    props.platformId === "juejin" ||
    props.platformId === "csdn",
);

const viewportOptions = computed(() => [
  { value: "mobile" as const, label: t("spaces.publishing.preview.mobile"), icon: Smartphone },
  { value: "desktop" as const, label: t("spaces.publishing.preview.desktop"), icon: Monitor },
]);

watch(
  () => props.platformId,
  (id) => {
    viewportMode.value = id === "wechat_official" ? "mobile" : "desktop";
  },
  { immediate: true },
);
</script>

<template>
  <div class="relative flex h-full min-h-0 flex-col bg-surface-canvas">
    <div v-if="supportsViewportToggle" class="absolute top-3 right-4 z-10 flex items-center gap-1.5">
      <UiSegmentedControl
        v-model="viewportMode"
        size="sm"
        icon-only
        :options="viewportOptions"
        :aria-label="t('spaces.publishing.preview.livePreview')"
      />
    </div>

    <div class="preview-stage min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-5 pt-11 pb-6">
      <Transition name="preview-swap" mode="out-in">
        <PreviewWechatArticle
          v-if="platformId === 'wechat_official'"
          :key="`wechat-${viewportMode}`"
          :payload="payload"
          :assets="assets"
          :viewport-mode="viewportMode"
        />

        <PreviewXiaohongshuNote
          v-else-if="platformId === 'xiaohongshu'"
          key="xiaohongshu"
          v-model:active-slide-index="activeSlideIndex"
          :payload="payload"
          :assets="assets"
        />

        <PreviewXThread
          v-else-if="platformId === 'x'"
          key="x"
          v-model:focused-thread-index="focusedThreadIndex"
          :payload="payload"
          :assets="assets"
          :x-options="xOptions"
        />

        <PreviewZhihuArticle
          v-else-if="platformId === 'zhihu'"
          :key="`zhihu-${viewportMode}`"
          :payload="payload"
          :assets="assets"
          :viewport-mode="viewportMode"
        />

        <PreviewTechArticle
          v-else-if="platformId === 'juejin' || platformId === 'csdn'"
          :key="`${platformId}-${viewportMode}`"
          :platform-id="platformId"
          :payload="payload"
          :assets="assets"
          :viewport-mode="viewportMode"
        />

        <PreviewShortVideo
          v-else-if="platformId === 'douyin' || platformId === 'wechat_channels'"
          :key="platformId"
          :platform-id="platformId"
          :payload="payload"
          :assets="assets"
        />

        <PreviewVideoWatch
          v-else-if="platformId === 'youtube' || platformId === 'bilibili'"
          :key="platformId"
          :platform-id="platformId"
          :payload="payload"
          :assets="assets"
        />

        <PreviewInstagramPost
          v-else-if="platformId === 'instagram'"
          key="instagram"
          v-model:active-slide-index="activeSlideIndex"
          :payload="payload"
          :assets="assets"
        />

        <PreviewLinkedinReddit
          v-else
          :key="platformId"
          :platform-id="platformId"
          :payload="payload"
          :assets="assets"
        />
      </Transition>
    </div>
  </div>
</template>

<style scoped>
.preview-stage {
  background-color: var(--color-surface-panel);
  background-image: radial-gradient(
    color-mix(in srgb, var(--color-stroke-default) 65%, transparent) 1px,
    transparent 1px
  );
  background-size: 18px 18px;
}

.preview-swap-enter-active,
.preview-swap-leave-active {
  transition:
    opacity 140ms var(--ease-standard),
    transform 140ms var(--ease-standard);
}

.preview-swap-enter-from,
.preview-swap-leave-to {
  opacity: 0;
  transform: translateY(3px);
}

:deep(.publish-html-preview) {
  font-size: 14.5px;
  line-height: 1.76;
  word-break: break-word;
}
:deep(.publish-html-preview h1),
:deep(.publish-html-preview h2),
:deep(.publish-html-preview h3) {
  font-weight: 600;
  line-height: 1.38;
  letter-spacing: -0.01em;
  margin-top: 1.25em;
  margin-bottom: 0.5em;
}
:deep(.publish-html-preview p) {
  margin-bottom: 0.85em;
}
:deep(.publish-html-preview ul),
:deep(.publish-html-preview ol) {
  padding-left: 1.35em;
  margin-bottom: 0.85em;
}
:deep(.publish-html-preview li) {
  margin-bottom: 0.3em;
}
:deep(.publish-html-preview blockquote) {
  border-left: 2px solid var(--color-stroke-strong);
  padding-left: 0.85em;
  margin: 0.9em 0;
  color: var(--color-fg-secondary);
}
:deep(.publish-html-preview code) {
  font-family: var(--font-mono);
  font-size: 0.88em;
  padding: 0.1em 0.35em;
  border-radius: 0.25rem;
  background-color: var(--color-surface-muted);
}
:deep(.publish-html-preview pre) {
  overflow-x: auto;
  border-radius: 0.625rem;
  padding: 0.85rem 1rem;
  margin: 0.9rem 0;
  background-color: var(--color-surface-muted);
  border: 1px solid var(--color-stroke-divider);
}
:deep(.publish-html-preview pre code) {
  padding: 0;
  background: transparent;
}
:deep(.publish-html-preview img) {
  max-width: 100%;
  border-radius: 0.5rem;
  margin: 0.75rem 0;
}
:deep(.publish-html-preview hr) {
  border: 0;
  border-top: 1px solid var(--color-stroke-divider);
  margin: 1.25rem 0;
}
</style>

<script setup lang="ts">
import { ChevronRight, CircleAlert, CircleCheck, MinusCircle, ZoomIn } from "@lucide/vue";
import { computed, shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { toDesktopAssetUrl } from "../../../../foundation/desktop/asset-url";
import type { PublishFieldDiagnostic } from "../../../../shared/contracts/generated/spaces/PublishFieldDiagnostic";
import type { PublishRecord } from "../../../../shared/contracts/generated/spaces/PublishRecord";
import UiImageLightbox from "../../../../shared/rich-content/UiImageLightbox.vue";
import UiTooltip from "../../../../shared/ui/UiTooltip.vue";

const FIELD_LABEL_KEYS: Record<string, string> = {
  title: "spaces.publishing.fields.title",
  body: "spaces.publishing.fields.body",
  post: "spaces.publishing.fields.post",
  images: "spaces.publishing.fields.images",
  media: "spaces.publishing.fields.media",
  video: "spaces.publishing.fields.video",
  cover: "spaces.publishing.fields.cover",
  digest: "spaces.publishing.fields.digest",
  tags: "spaces.publishing.fields.tags",
  schedule: "spaces.publishing.fields.schedule",
  upload: "spaces.publishing.fields.upload",
};

const UUID_FILENAME_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

const props = defineProps<{
  record: PublishRecord;
}>();

const { t } = useI18n();
const lightboxOpen = shallowRef(false);
const expanded = shallowRef(false);

const hasIssues = computed(
  () =>
    Boolean(props.record.errorMessage) ||
    props.record.diagnostics.some((d) => d.status !== "verified" && d.status !== "skipped"),
);

const verifiedCount = computed(() => props.record.diagnostics.filter((d) => d.status === "verified").length);

const screenshotUrl = computed(() =>
  props.record.screenshotPath ? toDesktopAssetUrl(props.record.screenshotPath) : null,
);

const hasContent = computed(() => props.record.diagnostics.length > 0 || Boolean(screenshotUrl.value));

watch(
  () => props.record.id,
  () => {
    lightboxOpen.value = false;
    expanded.value = hasIssues.value;
  },
  { immediate: true },
);

function fieldLabel(field: string): string {
  const key = FIELD_LABEL_KEYS[field.toLowerCase()];
  return key ? t(key) : field;
}

function diagnosticSummary(item: PublishFieldDiagnostic): string {
  const raw = item.actualSummary || item.expectedSummary || "";
  if (raw && !UUID_FILENAME_RE.test(raw)) return raw;
  return item.status === "verified" ? "✓" : item.status;
}
</script>

<template>
  <section v-if="hasContent" class="border-b border-stroke-divider">
    <div
      class="flex h-11 items-center justify-between gap-2 px-5 transition-colors duration-100 hover:bg-surface-muted/55"
    >
      <button
        type="button"
        :aria-expanded="expanded"
        class="flex h-full min-w-0 flex-1 items-center gap-2 text-left text-caption font-medium text-fg-primary outline-none"
        @click="expanded = !expanded"
      >
        <ChevronRight
          class="size-3.5 shrink-0 text-fg-tertiary transition-transform duration-200 ease-standard"
          :class="expanded && 'rotate-90'"
        />
        <CircleAlert v-if="hasIssues" class="size-3.5 shrink-0 text-fg-warning" />
        <CircleCheck v-else class="size-3.5 shrink-0 text-fg-success" />
        <span class="truncate">{{ t("spaces.publishing.center.diagnostics.title") }}</span>
        <span
          v-if="record.diagnostics.length > 0"
          class="shrink-0 text-caption-sm font-normal text-fg-tertiary tabular-nums"
        >
          {{
            t("spaces.publishing.center.diagnostics.passedSummary", {
              passed: verifiedCount,
              total: record.diagnostics.length,
            })
          }}
        </span>
      </button>

      <UiTooltip v-if="screenshotUrl && !expanded" :text="t('spaces.richtext.image.zoomIn')" side="top">
        <button
          type="button"
          :aria-label="t('spaces.richtext.image.zoomIn')"
          class="group/thumb relative h-6 w-10 shrink-0 cursor-zoom-in overflow-hidden rounded-xs border border-stroke-default bg-surface-muted transition-colors hover:border-stroke-strong"
          @click="lightboxOpen = true"
        >
          <img :src="screenshotUrl" :alt="record.payload.title" class="size-full object-cover object-top" />
          <span
            class="invisible absolute inset-0 grid place-items-center bg-surface-inverse/45 text-fg-inverse group-hover/thumb:visible"
          >
            <ZoomIn class="size-3" />
          </span>
        </button>
      </UiTooltip>
    </div>

    <div
      class="disclosure-body grid transition-[grid-template-rows] duration-200 ease-standard"
      :class="expanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'"
      :aria-hidden="!expanded"
      :inert="!expanded"
    >
      <div class="overflow-hidden">
        <div class="space-y-3 px-5 pb-4">
          <div
            v-if="record.diagnostics.length > 0"
            class="divide-y divide-stroke-divider/70 border-t border-stroke-divider/70"
          >
            <div v-for="item in record.diagnostics" :key="item.field" class="flex items-start gap-2 py-2">
              <CircleCheck
                v-if="item.status === 'verified'"
                class="mt-0.5 size-3.5 shrink-0 text-fg-success"
              />
              <MinusCircle
                v-else-if="item.status === 'skipped'"
                class="mt-0.5 size-3.5 shrink-0 text-fg-tertiary"
              />
              <CircleAlert v-else class="mt-0.5 size-3.5 shrink-0 text-fg-warning" />
              <div class="min-w-0 flex-1">
                <div class="flex items-center justify-between gap-2 text-caption-sm">
                  <span class="font-medium text-fg-primary">{{ fieldLabel(item.field) }}</span>
                  <span class="truncate font-mono text-fg-tertiary tabular-nums">
                    {{ diagnosticSummary(item) }}
                  </span>
                </div>
                <p v-if="item.message" class="mt-0.5 text-caption-sm text-fg-secondary">
                  {{ item.message }}
                </p>
              </div>
            </div>
          </div>

          <button
            v-if="screenshotUrl"
            type="button"
            :aria-label="t('spaces.richtext.image.zoomIn')"
            class="group/shot relative block w-full cursor-zoom-in overflow-hidden rounded-md border border-stroke-divider bg-surface-canvas transition-colors duration-150 hover:border-stroke-strong"
            @click="lightboxOpen = true"
          >
            <img
              :src="screenshotUrl"
              :alt="record.payload.title"
              class="max-h-44 w-full object-cover object-top"
            />
            <span
              class="pointer-events-none invisible absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-full bg-surface-inverse/85 px-2.5 py-1 text-caption-sm font-medium text-fg-inverse shadow-popover backdrop-blur-xs group-hover/shot:visible"
            >
              <ZoomIn class="size-3" />
              <span>{{ t("spaces.richtext.image.zoomIn") }}</span>
            </span>
          </button>
        </div>
      </div>
    </div>

    <UiImageLightbox
      v-if="screenshotUrl"
      :open="lightboxOpen"
      :src="screenshotUrl"
      :caption="record.payload.title"
      @close="lightboxOpen = false"
    />
  </section>
</template>

<style scoped>
@media (prefers-reduced-motion: reduce) {
  .disclosure-body {
    transition-duration: 0.01ms;
  }
}
</style>

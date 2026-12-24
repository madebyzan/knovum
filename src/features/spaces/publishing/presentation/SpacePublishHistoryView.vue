<script setup lang="ts">
import { CheckCircle2, ExternalLink, Link2, Trash2 } from "@lucide/vue";
import { ref } from "vue";
import { useI18n } from "vue-i18n";

import { openExternalUrl } from "../../../../foundation/desktop/opener";
import type { PublishJobUpdate } from "../../../../shared/contracts/generated/spaces/PublishJobUpdate";
import type { PublishRecord } from "../../../../shared/contracts/generated/spaces/PublishRecord";
import UiButton from "../../../../shared/ui/UiButton.vue";
import { PUBLISH_PLATFORM_LABEL_KEYS, PUBLISH_STATUS_LABEL_KEYS } from "../publish-labels";

defineProps<{
  records: readonly PublishRecord[];
  liveUpdates: Record<string, PublishJobUpdate>;
  loading: boolean;
}>();

const emit = defineEmits<{
  markPublished: [recordId: string, externalUrl?: string];
  remove: [recordId: string];
  revealNode: [nodeId: string];
}>();

const { t } = useI18n();
const urlInputs = ref<Record<string, string>>({});

function formatTimestamp(ms: number): string {
  return new Date(ms).toLocaleString();
}

function openUrl(url: string) {
  void openExternalUrl(url);
}
</script>

<template>
  <section class="min-h-0 flex-1 overflow-y-auto p-6">
    <div class="mx-auto max-w-3xl space-y-3">
      <div class="flex items-center justify-between">
        <div>
          <h2 class="text-title-sm font-semibold text-fg-primary">
            {{ t("spaces.publishing.history.title") }}
          </h2>
          <p class="text-caption text-fg-secondary">
            {{ t("spaces.publishing.history.description") }}
          </p>
        </div>
      </div>

      <div
        v-if="!loading && records.length === 0"
        class="rounded-panel border border-stroke-default bg-surface-raised px-6 py-9 text-center text-body text-fg-secondary"
      >
        {{ t("spaces.publishing.history.empty") }}
      </div>

      <article
        v-for="record in records"
        :key="record.id"
        class="space-y-2.5 rounded-panel border border-stroke-default bg-surface-raised p-4"
      >
        <div class="flex flex-wrap items-start justify-between gap-2">
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-2">
              <span
                class="rounded-full bg-surface-accent-subtle px-2 py-0.5 text-caption-sm font-medium text-fg-accent"
              >
                {{ t(PUBLISH_PLATFORM_LABEL_KEYS[record.platformId]) }}
              </span>
              <span class="rounded-full bg-surface-muted px-2 py-0.5 text-caption-sm text-fg-secondary">
                {{ t(PUBLISH_STATUS_LABEL_KEYS[record.status]) }}
              </span>
              <span class="text-caption-sm text-fg-tertiary tabular-nums">
                {{ formatTimestamp(record.createdAt) }}
              </span>
            </div>
            <h3 class="mt-1.5 truncate text-body-lg font-medium text-fg-primary">
              {{ record.payload.title || record.payload.plainText.slice(0, 80) }}
            </h3>
            <p v-if="liveUpdates[record.id]?.stepMessage" class="mt-1 text-caption text-fg-secondary">
              {{ liveUpdates[record.id]?.stepMessage }}
            </p>
            <p v-if="record.errorMessage" class="mt-1 text-caption text-fg-danger">
              {{ record.errorMessage }}
            </p>
          </div>
          <div class="flex items-center gap-1">
            <UiButton
              v-if="record.externalUrl"
              size="sm"
              variant="ghost"
              @click="openUrl(record.externalUrl)"
            >
              <ExternalLink class="size-3.5" />
              <span>{{ t("spaces.publishing.history.openPost") }}</span>
            </UiButton>
            <UiButton size="sm" variant="ghost" @click="emit('remove', record.id)">
              <Trash2 class="size-3.5 text-fg-tertiary" />
            </UiButton>
          </div>
        </div>

        <div v-if="record.sources.length > 0" class="flex flex-wrap items-center gap-1.5">
          <Link2 class="size-3 text-fg-tertiary" />
          <button
            v-for="src in record.sources"
            :key="src.nodeId"
            type="button"
            class="rounded bg-surface-muted px-2 py-0.5 text-caption-sm text-fg-secondary hover:bg-surface-control hover:text-fg-primary"
            @click="emit('revealNode', src.nodeId)"
          >
            {{ src.sourceTitle || src.nodeId }}
          </button>
        </div>

        <div
          v-if="record.status !== 'published'"
          class="flex flex-wrap items-center gap-2 border-t border-stroke-divider pt-2.5"
        >
          <input
            v-model="urlInputs[record.id]"
            type="url"
            class="h-(--knovum-control-height-sm) min-w-52 flex-1 rounded-md border border-stroke-default bg-surface-canvas px-2.5 text-caption text-fg-primary placeholder:text-fg-tertiary focus-visible:outline-2 focus-visible:outline-stroke-focus"
            :placeholder="t('spaces.publishing.history.urlPlaceholder')"
          />
          <UiButton
            size="sm"
            variant="secondary"
            @click="emit('markPublished', record.id, urlInputs[record.id]?.trim() || undefined)"
          >
            <CheckCircle2 class="size-3.5 text-fg-success" />
            <span>{{ t("spaces.publishing.history.markPublished") }}</span>
          </UiButton>
        </div>
      </article>
    </div>
  </section>
</template>

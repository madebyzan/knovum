<script setup lang="ts">
import { X } from "@lucide/vue";
import { useI18n } from "vue-i18n";

import type { PublishMetricsSyncUpdate } from "../../../../shared/contracts/generated/spaces/PublishMetricsSyncUpdate";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import { isSelfNamedPlatformMark, PUBLISH_PLATFORM_LABEL_KEYS } from "../publish-labels";
import SpacePublishPlatformMark from "./SpacePublishPlatformMark.vue";

defineProps<{
  syncState: PublishMetricsSyncUpdate;
}>();

const emit = defineEmits<{
  dismiss: [];
}>();

const { t } = useI18n();
</script>

<template>
  <div
    data-testid="publish-sync-banner"
    class="flex flex-wrap items-center justify-between gap-2 text-caption"
  >
    <div class="flex min-w-0 flex-wrap items-center gap-2">
      <span class="font-medium text-fg-primary">
        {{
          syncState.stepMessage ||
          t("spaces.publishing.center.sync.summary", {
            updated: syncState.updatedCount,
            urls: syncState.backfilledUrlCount,
          })
        }}
      </span>
      <span v-if="syncState.errorMessage" class="text-fg-danger">
        {{ syncState.errorMessage }}
      </span>
      <div v-if="syncState.platformOutcomes.length > 0" class="flex flex-wrap gap-1.5">
        <span
          v-for="item in syncState.platformOutcomes"
          :key="item.platformId"
          class="inline-flex items-center gap-1 rounded-md bg-surface-raised px-2 py-0.5 text-caption-sm text-fg-secondary ring-1 ring-stroke-divider"
        >
          <SpacePublishPlatformMark :platform-id="item.platformId" class="size-3" />
          <span :class="isSelfNamedPlatformMark(item.platformId) && 'sr-only'">{{
            t(PUBLISH_PLATFORM_LABEL_KEYS[item.platformId])
          }}</span>
          <span
            :title="item.message ?? undefined"
            :class="
              item.status === 'synced'
                ? 'text-fg-success'
                : item.status === 'not_logged_in'
                  ? 'text-fg-warning'
                  : item.status === 'failed'
                    ? 'text-fg-danger'
                    : 'text-fg-tertiary'
            "
          >
            {{
              item.status === "synced"
                ? t("spaces.publishing.center.sync.outcomeSynced", { count: item.matchedCount })
                : item.status === "not_logged_in"
                  ? t("spaces.publishing.center.sync.outcomeNotLoggedIn")
                  : item.status === "failed"
                    ? t("spaces.publishing.statuses.failed")
                    : item.status === "unsupported"
                      ? t("spaces.publishing.center.sync.outcomeUnsupported")
                      : t("spaces.publishing.center.sync.outcomeNoMatches")
            }}
          </span>
        </span>
      </div>
    </div>

    <UiIconButton size="sm" :label="t('common.close')" @click="emit('dismiss')">
      <X class="size-3.5" />
    </UiIconButton>
  </div>
</template>

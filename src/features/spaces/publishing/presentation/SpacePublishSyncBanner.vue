<script setup lang="ts">
import { useI18n } from "vue-i18n";

import type { PublishMetricsSyncUpdate } from "../../../../shared/contracts/generated/spaces/PublishMetricsSyncUpdate";
import { PUBLISH_PLATFORM_LABEL_KEYS } from "../publish-labels";
import SpacePublishPlatformMark from "./SpacePublishPlatformMark.vue";

defineProps<{
  syncState: PublishMetricsSyncUpdate;
}>();

const { t } = useI18n();
</script>

<template>
  <div
    data-testid="publish-sync-banner"
    class="rounded-panel border border-stroke-divider bg-surface-muted/60 px-4 py-2.5 text-caption"
  >
    <div class="flex flex-wrap items-center justify-between gap-2">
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
    </div>
    <div v-if="syncState.platformOutcomes.length > 0" class="mt-2 flex flex-wrap gap-1.5">
      <span
        v-for="item in syncState.platformOutcomes"
        :key="item.platformId"
        class="inline-flex items-center gap-1.5 rounded-full bg-surface-raised px-2 py-0.5 text-caption-sm text-fg-secondary ring-1 ring-stroke-divider"
      >
        <SpacePublishPlatformMark :platform-id="item.platformId" class="size-3" />
        <span>{{ t(PUBLISH_PLATFORM_LABEL_KEYS[item.platformId]) }}</span>
        <span
          :class="
            item.status === 'synced'
              ? 'text-fg-success'
              : item.status === 'not_logged_in'
                ? 'text-fg-warning'
                : 'text-fg-tertiary'
          "
        >
          {{
            item.status === "synced"
              ? t("spaces.publishing.center.sync.outcomeSynced", { count: item.matchedCount })
              : item.status === "not_logged_in"
                ? t("spaces.publishing.center.sync.outcomeNotLoggedIn")
                : item.status === "unsupported"
                  ? t("spaces.publishing.center.sync.outcomeUnsupported")
                  : t("spaces.publishing.center.sync.outcomeNoMatches")
          }}
        </span>
      </span>
    </div>
  </div>
</template>

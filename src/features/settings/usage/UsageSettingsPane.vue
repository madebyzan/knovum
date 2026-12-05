<script setup lang="ts">
import { useI18n } from "vue-i18n";

import { getErrorMessage } from "../../../foundation/errors/error-format";
import UiSkeleton from "../../../shared/ui/UiSkeleton.vue";
import SettingsLoadFailure from "../presentation/SettingsLoadFailure.vue";
import TokenActivityCalendar from "./TokenActivityCalendar.vue";
import TokenUsageMetrics from "./TokenUsageMetrics.vue";
import UsageActivityInsights from "./UsageActivityInsights.vue";
import UsagePurposeBreakdown from "./UsagePurposeBreakdown.vue";
import { useTokenUsage } from "./use-token-usage";

const { t } = useI18n();
const usage = useTokenUsage();
</script>

<template>
  <SettingsLoadFailure
    v-if="usage.isError.value"
    :message="getErrorMessage(usage.error.value)"
    :can-reset="false"
    @retry="usage.refetch()"
  />
  <div v-else data-testid="usage-settings-pane" class="grid gap-8" :aria-busy="usage.isPending.value">
    <p class="max-w-2xl text-body text-fg-secondary">{{ t("settings.usage.description") }}</p>
    <template v-if="usage.data.value">
      <TokenUsageMetrics :metrics="usage.data.value.metrics" />
      <TokenActivityCalendar :report="usage.data.value" />
      <div class="grid gap-8 lg:grid-cols-2 lg:gap-10">
        <UsageActivityInsights :metrics="usage.data.value.metrics" />
        <UsagePurposeBreakdown :report="usage.data.value" />
      </div>
    </template>
    <div v-else class="grid gap-6">
      <div class="grid grid-cols-3 gap-4">
        <UiSkeleton v-for="slot in 3" :key="slot" rounded="lg" :delay-ms="(slot - 1) * 70" class="h-20" />
      </div>
      <UiSkeleton rounded="lg" :delay-ms="210" class="h-44 w-full" />
    </div>
  </div>
</template>

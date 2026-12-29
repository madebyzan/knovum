<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import UiSegmentedControl from "../../../../shared/ui/UiSegmentedControl.vue";
import type { XAccountTier, XPostFormat } from "../destinations/destination-spec";
import { X_ACCOUNT_TIER_LABEL_KEYS, X_POST_FORMAT_LABEL_KEYS } from "../publish-labels";

defineProps<{
  tier: XAccountTier;
  format: XPostFormat;
  disabled?: boolean;
}>();

const emit = defineEmits<{
  setTier: [tier: XAccountTier];
  setFormat: [format: XPostFormat];
}>();

const { t } = useI18n();

const tierOptions = computed<Array<{ value: XAccountTier; label: string }>>(() => [
  { value: "standard", label: t(X_ACCOUNT_TIER_LABEL_KEYS.standard) },
  { value: "premium", label: t(X_ACCOUNT_TIER_LABEL_KEYS.premium) },
]);

const formatOptions = computed<Array<{ value: XPostFormat; label: string }>>(() => [
  { value: "single", label: t(X_POST_FORMAT_LABEL_KEYS.single) },
  { value: "thread", label: t(X_POST_FORMAT_LABEL_KEYS.thread) },
]);
</script>

<template>
  <div class="flex items-center justify-between gap-3 select-none">
    <UiSegmentedControl
      :model-value="tier"
      size="sm"
      :disabled="disabled"
      :options="tierOptions"
      :aria-label="t('spaces.publishing.platforms.x')"
      @update:model-value="emit('setTier', $event)"
    />
    <UiSegmentedControl
      :model-value="format"
      size="sm"
      :disabled="disabled"
      :options="formatOptions"
      :aria-label="t('spaces.publishing.thread.title')"
      @update:model-value="emit('setFormat', $event)"
    />
  </div>
</template>

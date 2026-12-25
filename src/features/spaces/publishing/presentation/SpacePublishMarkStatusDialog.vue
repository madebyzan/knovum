<script setup lang="ts">
import { ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import type { PublishDispatchStatus } from "../../../../shared/contracts/generated/spaces/PublishDispatchStatus";
import type { PublishRecord } from "../../../../shared/contracts/generated/spaces/PublishRecord";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiDialog from "../../../../shared/ui/UiDialog.vue";
import UiSegmentedControl from "../../../../shared/ui/UiSegmentedControl.vue";
import { PUBLISH_PLATFORM_LABEL_KEYS } from "../publish-labels";

const open = defineModel<boolean>("open", { required: true });

const props = defineProps<{
  record: PublishRecord | null;
}>();

const emit = defineEmits<{
  confirm: [record: PublishRecord, status: PublishDispatchStatus, externalUrl: string];
}>();

const { t } = useI18n();
const url = ref("");
const targetStatus = ref<"published" | "scheduled">("published");

watch(
  () => [open.value, props.record] as const,
  ([isOpen, rec]) => {
    if (!isOpen || !rec) return;
    url.value = rec.externalUrl ?? "";
    targetStatus.value = rec.scheduledAt && rec.status !== "published" ? "scheduled" : "published";
  },
  { immediate: true },
);

function submit() {
  if (!props.record) return;
  emit("confirm", props.record, targetStatus.value, url.value.trim());
  open.value = false;
}
</script>

<template>
  <UiDialog
    v-model:open="open"
    :title="t('spaces.publishing.center.confirmDialog.title')"
    :description="record ? t(PUBLISH_PLATFORM_LABEL_KEYS[record.platformId]) : undefined"
  >
    <form class="space-y-4" @submit.prevent="submit">
      <div v-if="record?.scheduledAt" class="space-y-1.5">
        <span class="block text-caption font-medium text-fg-secondary">
          {{ t("spaces.publishing.center.confirmDialog.statusLabel") }}
        </span>
        <UiSegmentedControl
          v-model="targetStatus"
          size="sm"
          :options="[
            { value: 'published', label: t('spaces.publishing.statuses.published') },
            { value: 'scheduled', label: t('spaces.publishing.statuses.scheduled') },
          ]"
        />
      </div>

      <label class="block space-y-1.5">
        <span class="block text-caption font-medium text-fg-secondary">
          {{ t("spaces.publishing.center.confirmDialog.urlLabel") }}
        </span>
        <input
          v-model="url"
          type="url"
          autofocus
          class="h-(--knovum-control-height-md) w-full rounded-md border border-stroke-default bg-surface-canvas px-3 text-body text-fg-primary placeholder:text-fg-tertiary focus-visible:outline-2 focus-visible:outline-stroke-focus"
          :placeholder="t('spaces.publishing.history.urlPlaceholder')"
        />
        <p class="text-caption-sm text-fg-tertiary">
          {{ t("spaces.publishing.center.confirmDialog.urlHint") }}
        </p>
      </label>

      <div class="flex justify-end gap-2 pt-1">
        <UiButton type="button" variant="ghost" @click="open = false">
          {{ t("common.cancel") }}
        </UiButton>
        <UiButton type="submit" variant="primary">
          {{ t("common.save") }}
        </UiButton>
      </div>
    </form>
  </UiDialog>
</template>

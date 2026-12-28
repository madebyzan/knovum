<script setup lang="ts">
import { ArrowLeft, Check, Columns2, Copy, History, KeyRound, MoreHorizontal } from "@lucide/vue";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import type { PublishCompanionSnapshot } from "../../../../shared/contracts/generated/spaces/PublishCompanionSnapshot";
import type { PublishDeliveryChannel } from "../../../../shared/contracts/generated/spaces/PublishDeliveryChannel";
import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiExportIcon from "../../../../shared/ui/UiExportIcon.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiPopover from "../../../../shared/ui/UiPopover.vue";
import UiPublishIcon from "../../../../shared/ui/UiPublishIcon.vue";
import UiSegmentedControl from "../../../../shared/ui/UiSegmentedControl.vue";
import { getPlatformSpec } from "../destinations/catalog";
import { platformLabelKey } from "../publish-labels";
import SpacePublishDestinations from "./SpacePublishDestinations.vue";
import SpacePublishSchedulePopover from "./SpacePublishSchedulePopover.vue";

const props = defineProps<{
  selectedPlatforms: readonly SocialPlatformId[];
  activePlatform: SocialPlatformId;
  issueCounts: Record<string, { errors: number; warnings: number }>;
  companion: PublishCompanionSnapshot;
  isNarrowViewport: boolean;
  dispatching: boolean;
  hasErrors: boolean;
  copied: boolean;
  scheduledAt: number | null;
}>();

const showPreview = defineModel<boolean>("showPreview", { required: true });
const showHistory = defineModel<boolean>("showHistory", { required: true });
const narrowPane = defineModel<"edit" | "preview">("narrowPane", { required: true });
const channel = defineModel<PublishDeliveryChannel>("channel", { required: true });

const emit = defineEmits<{
  back: [];
  togglePlatform: [platformId: SocialPlatformId];
  selectPlatform: [platformId: SocialPlatformId];
  selectChannel: [next: PublishDeliveryChannel];
  updateScheduledAt: [value: number | null];
  applyScheduleToAll: [value: number | null];
  openManagedLogin: [];
  copy: [];
  exportBundle: [];
  dispatch: [];
}>();

const { t } = useI18n();
const moreOpen = ref(false);

const narrowPaneOptions = computed(() => [
  { value: "edit" as const, label: t("spaces.publishing.tabs.edit") },
  { value: "preview" as const, label: t("spaces.publishing.tabs.preview") },
]);

const channelOptions = computed<Array<{ value: PublishDeliveryChannel; label: string; ready: boolean }>>(
  () => [
    {
      value: "browser_extension",
      label: t("spaces.publishing.delivery.channels.browserExtension"),
      ready: props.companion.connected,
    },
    {
      value: "managed_chrome_cdp",
      label: t("spaces.publishing.delivery.channels.managedChrome"),
      ready: props.companion.managedChromeAvailable,
    },
  ],
);

const activeChannelReady = computed(() =>
  channel.value === "browser_extension" ? props.companion.connected : props.companion.managedChromeAvailable,
);

const primaryActionLabel = computed(() => {
  const platform = t(platformLabelKey(props.activePlatform));
  const supportsSchedule = Boolean(getPlatformSpec(props.activePlatform).scheduleConstraint);
  if (props.scheduledAt && supportsSchedule) {
    return t("spaces.publishing.delivery.scheduleAction", { platform });
  }
  return t("spaces.publishing.delivery.dispatchAction", { platform });
});

function pickChannel(next: PublishDeliveryChannel) {
  channel.value = next;
  emit("selectChannel", next);
  moreOpen.value = false;
}
</script>

<template>
  <header
    class="grid h-13 min-w-0 shrink-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 border-b border-stroke-divider bg-surface-canvas px-4 select-none"
  >
    <div class="flex items-center gap-1.5">
      <UiIconButton size="sm" :label="t('common.back')" tooltip @click="emit('back')">
        <ArrowLeft class="size-3.5" :stroke-width="1.75" />
      </UiIconButton>
      <UiIconButton
        size="sm"
        :label="t('spaces.publishing.tabs.history')"
        tooltip
        :class="showHistory ? 'bg-surface-control text-fg-primary' : ''"
        @click="showHistory = !showHistory"
      >
        <History class="size-3.5" :stroke-width="1.7" />
      </UiIconButton>
    </div>

    <div class="flex min-w-0 justify-center">
      <SpacePublishDestinations
        :selected="selectedPlatforms"
        :active-platform="activePlatform"
        :issue-counts="issueCounts"
        @toggle-platform="emit('togglePlatform', $event)"
        @select-platform="emit('selectPlatform', $event)"
      />
    </div>

    <div class="flex shrink-0 items-center gap-1.5">
      <UiSegmentedControl
        v-if="isNarrowViewport && !showHistory"
        v-model="narrowPane"
        size="sm"
        :options="narrowPaneOptions"
        :aria-label="t('spaces.publishing.tabs.preview')"
      />

      <UiPopover v-model:open="moreOpen" align="end" class="w-68 p-1.5">
        <template #trigger>
          <button
            type="button"
            class="inline-flex h-7.5 items-center gap-1.5 rounded-lg border border-stroke-divider bg-surface-raised px-2.5 text-caption text-fg-secondary transition-colors hover:bg-surface-control-hover hover:text-fg-primary"
            :title="t('spaces.publishing.delivery.channel')"
          >
            <span
              class="size-1.5 shrink-0 rounded-full"
              :class="activeChannelReady ? 'bg-fg-success' : 'bg-fg-warning'"
            />
            <MoreHorizontal class="size-3.5" :stroke-width="1.7" />
          </button>
        </template>

        <p class="px-2 py-1 text-caption-sm font-medium text-fg-tertiary">
          {{ t("spaces.publishing.delivery.channel") }}
        </p>
        <div class="space-y-0.5">
          <button
            v-for="opt in channelOptions"
            :key="opt.value"
            type="button"
            class="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-caption transition-colors duration-100 hover:bg-surface-control-hover"
            :class="channel === opt.value ? 'font-medium text-fg-primary' : 'text-fg-secondary'"
            @click="pickChannel(opt.value)"
          >
            <span class="flex items-center gap-2 truncate">
              <span
                class="size-1.5 shrink-0 rounded-full"
                :class="opt.ready ? 'bg-fg-success' : 'bg-fg-warning'"
              />
              <span class="truncate">{{ opt.label }}</span>
            </span>
            <Check v-if="channel === opt.value" class="size-3.5 shrink-0 text-fg-accent" :stroke-width="2" />
          </button>
        </div>

        <div class="mt-1.5 space-y-0.5 border-t border-stroke-divider pt-1.5">
          <button
            v-if="channel === 'managed_chrome_cdp' && companion.managedChromeAvailable"
            type="button"
            class="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-caption text-fg-secondary transition-colors duration-100 hover:bg-surface-control-hover hover:text-fg-primary"
            @click="
              moreOpen = false;
              emit('openManagedLogin');
            "
          >
            <KeyRound class="size-3.5" :stroke-width="1.6" />
            <span>{{ t("spaces.publishing.delivery.managedChromeLogin") }}</span>
          </button>

          <button
            v-if="!isNarrowViewport"
            type="button"
            class="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-caption text-fg-secondary transition-colors duration-100 hover:bg-surface-control-hover hover:text-fg-primary"
            @click="
              showPreview = !showPreview;
              moreOpen = false;
            "
          >
            <span class="flex items-center gap-2">
              <Columns2 class="size-3.5" :stroke-width="1.6" />
              <span>{{ t("spaces.publishing.tabs.preview") }}</span>
            </span>
            <Check v-if="showPreview" class="size-3.5 text-fg-accent" :stroke-width="2" />
          </button>

          <button
            type="button"
            class="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-caption text-fg-secondary transition-colors duration-100 hover:bg-surface-control-hover hover:text-fg-primary"
            @click="
              moreOpen = false;
              emit('exportBundle');
            "
          >
            <UiExportIcon class="size-3.5" />
            <span>{{ t("spaces.publishing.actions.exportBundle") }}</span>
          </button>
        </div>
      </UiPopover>

      <SpacePublishSchedulePopover
        v-if="!showHistory"
        :platform-id="activePlatform"
        :scheduled-at="scheduledAt"
        :selected-count="selectedPlatforms.length"
        @update:scheduled-at="emit('updateScheduledAt', $event)"
        @apply-to-all="emit('applyScheduleToAll', $event)"
      />

      <UiButton size="sm" variant="secondary" @click="emit('copy')">
        <Check v-if="copied" class="size-3.5 text-fg-success" :stroke-width="2" />
        <Copy v-else class="size-3.5" :stroke-width="1.65" />
        <span>{{
          copied ? t("spaces.publishing.delivery.copied") : t("spaces.publishing.delivery.copyFormatted")
        }}</span>
      </UiButton>

      <UiButton
        size="sm"
        variant="primary"
        :loading="dispatching"
        :disabled="hasErrors"
        @click="emit('dispatch')"
      >
        <span>{{ primaryActionLabel }}</span>
        <UiPublishIcon class="size-3.5" />
      </UiButton>
    </div>
  </header>
</template>

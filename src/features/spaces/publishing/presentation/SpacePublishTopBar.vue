<script setup lang="ts">
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Columns2,
  Copy,
  History,
  KeyRound,
  Loader2,
  MoreHorizontal,
} from "@lucide/vue";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import type { PublishCompanionSnapshot } from "../../../../shared/contracts/generated/spaces/PublishCompanionSnapshot";
import type { PublishDeliveryChannel } from "../../../../shared/contracts/generated/spaces/PublishDeliveryChannel";
import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiExportIcon from "../../../../shared/ui/UiExportIcon.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiPopover from "../../../../shared/ui/UiPopover.vue";
import UiSegmentedControl from "../../../../shared/ui/UiSegmentedControl.vue";
import { getPlatformSpec } from "../destinations/catalog";
import { platformLabelKey } from "../publish-labels";
import SpacePublishDestinations from "./SpacePublishDestinations.vue";
import SpacePublishSchedulePopover from "./SpacePublishSchedulePopover.vue";

const props = defineProps<{
  channel: PublishDeliveryChannel;
  selectedPlatforms: readonly SocialPlatformId[];
  activePlatform: SocialPlatformId;
  issueCounts: Record<string, { errors: number; warnings: number }>;
  companion: PublishCompanionSnapshot;
  isNarrowViewport: boolean;
  dispatching: boolean;
  hasErrors: boolean;
  copied: boolean;
  copying: boolean;
  scheduledAt: number | null;
}>();

const showPreview = defineModel<boolean>("showPreview", { required: true });
const showHistory = defineModel<boolean>("showHistory", { required: true });
const narrowPane = defineModel<"edit" | "preview">("narrowPane", { required: true });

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
const channelOpen = ref(false);
const moreOpen = ref(false);

const narrowPaneOptions = computed(() => [
  { value: "edit" as const, label: t("spaces.publishing.tabs.edit") },
  { value: "preview" as const, label: t("spaces.publishing.tabs.preview") },
]);

const channelOptions = computed<Array<{ value: PublishDeliveryChannel; label: string }>>(() => [
  {
    value: "browser_extension",
    label: t("spaces.publishing.delivery.channels.browserExtension"),
  },
  {
    value: "managed_chrome_cdp",
    label: t("spaces.publishing.delivery.channels.managedChrome"),
  },
]);

const primaryActionLabel = computed(() => {
  const platform = t(platformLabelKey(props.activePlatform));
  const supportsSchedule = Boolean(getPlatformSpec(props.activePlatform).scheduleConstraint);
  if (props.scheduledAt && supportsSchedule) {
    return t("spaces.publishing.delivery.scheduleAction", { platform });
  }
  return t("spaces.publishing.delivery.dispatchAction", { platform });
});

function pickChannel(next: PublishDeliveryChannel) {
  emit("selectChannel", next);
  channelOpen.value = false;
}
</script>

<template>
  <header
    class="flex h-13 min-w-0 shrink-0 items-center justify-between gap-3 border-b border-stroke-divider bg-surface-canvas px-4 select-none"
  >
    <div class="flex min-w-0 items-center gap-2">
      <div class="flex shrink-0 items-center gap-1">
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

      <span aria-hidden="true" class="h-4 w-px shrink-0 bg-stroke-divider" />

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

      <SpacePublishSchedulePopover
        v-if="!showHistory"
        :platform-id="activePlatform"
        :scheduled-at="scheduledAt"
        :selected-count="selectedPlatforms.length"
        @update:scheduled-at="emit('updateScheduledAt', $event)"
        @apply-to-all="emit('applyScheduleToAll', $event)"
      />

      <UiButton size="sm" variant="secondary" :disabled="copying" @click="emit('copy')">
        <Loader2 v-if="copying" class="size-3.5 animate-spin" :stroke-width="2" />
        <Check v-else-if="copied" class="size-3.5 text-fg-success" :stroke-width="2" />
        <Copy v-else class="size-3.5" :stroke-width="1.65" />
        <span>{{
          copied ? t("spaces.publishing.delivery.copied") : t("spaces.publishing.delivery.copyFormatted")
        }}</span>
      </UiButton>

      <div
        class="inline-flex h-(--knovum-control-height-sm) items-stretch overflow-hidden rounded-md bg-surface-inverse text-fg-inverse"
      >
        <button
          type="button"
          class="inline-flex items-center gap-1.5 px-2.5 text-label font-medium transition-colors duration-100 outline-none hover:bg-surface-inverse-hover focus-visible:ring-2 focus-visible:ring-stroke-focus focus-visible:ring-inset disabled:pointer-events-none disabled:opacity-45"
          :disabled="dispatching || hasErrors"
          @click="emit('dispatch')"
        >
          <Loader2 v-if="dispatching" class="size-3.5 shrink-0 animate-spin" :stroke-width="2" />
          <span>{{ primaryActionLabel }}</span>
        </button>
        <span aria-hidden="true" class="my-1.5 w-px bg-fg-inverse/20" />
        <UiPopover v-model:open="channelOpen" align="end" class="w-48 p-1">
          <template #trigger>
            <button
              type="button"
              class="grid w-6.5 place-items-center transition-colors duration-100 outline-none hover:bg-surface-inverse-hover focus-visible:ring-2 focus-visible:ring-stroke-focus focus-visible:ring-inset"
              :aria-label="t('spaces.publishing.delivery.channel')"
              :title="t('spaces.publishing.delivery.channel')"
            >
              <ChevronDown class="size-3.5" :stroke-width="1.8" />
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
              <span class="truncate">{{ opt.label }}</span>
              <Check
                v-if="channel === opt.value"
                class="size-3.5 shrink-0 text-fg-accent"
                :stroke-width="2"
              />
            </button>
          </div>
          <div
            v-if="channel === 'managed_chrome_cdp' && companion.managedChromeAvailable"
            class="mt-1 border-t border-stroke-divider pt-1"
          >
            <button
              type="button"
              class="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-caption text-fg-secondary transition-colors duration-100 hover:bg-surface-control-hover hover:text-fg-primary"
              @click="
                channelOpen = false;
                emit('openManagedLogin');
              "
            >
              <KeyRound class="size-3.5" :stroke-width="1.6" />
              <span>{{ t("spaces.publishing.delivery.managedChromeLogin") }}</span>
            </button>
          </div>
        </UiPopover>
      </div>

      <UiPopover v-model:open="moreOpen" align="end" class="w-44 p-1">
        <template #trigger>
          <UiIconButton size="sm" :label="t('common.more')" tooltip>
            <MoreHorizontal class="size-3.5" :stroke-width="1.7" />
          </UiIconButton>
        </template>

        <div class="space-y-0.5">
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
    </div>
  </header>
</template>

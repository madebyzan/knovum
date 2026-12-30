<script setup lang="ts">
import { Check, ChevronDown, Columns2, Download, Ellipsis, KeyRound, LoaderCircle } from "@lucide/vue";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import type { PublishCompanionSnapshot } from "../../../../shared/contracts/generated/spaces/PublishCompanionSnapshot";
import type { PublishDeliveryChannel } from "../../../../shared/contracts/generated/spaces/PublishDeliveryChannel";
import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiKbd from "../../../../shared/ui/UiKbd.vue";
import UiPopover from "../../../../shared/ui/UiPopover.vue";
import UiSegmentedControl from "../../../../shared/ui/UiSegmentedControl.vue";
import UiTooltip from "../../../../shared/ui/UiTooltip.vue";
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
  scheduledAt: number | null;
  canSchedule?: boolean;
}>();

const showPreview = defineModel<boolean>("showPreview", { required: true });
const narrowPane = defineModel<"edit" | "preview">("narrowPane", { required: true });

const emit = defineEmits<{
  togglePlatform: [platformId: SocialPlatformId];
  selectPlatform: [platformId: SocialPlatformId];
  selectChannel: [next: PublishDeliveryChannel];
  updateScheduledAt: [value: number | null];
  applyScheduleToAll: [value: number | null];
  openManagedLogin: [];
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
  const supportsSchedule =
    props.canSchedule ?? Boolean(getPlatformSpec(props.activePlatform).scheduleConstraint);
  if (props.scheduledAt && supportsSchedule) {
    return t("spaces.publishing.delivery.scheduleAction", { platform });
  }
  return t("spaces.publishing.delivery.dispatchAction", { platform });
});

const dispatchDisabled = computed(() => props.dispatching || props.hasErrors);

function pickChannel(next: PublishDeliveryChannel) {
  emit("selectChannel", next);
  channelOpen.value = false;
}
</script>

<template>
  <header
    class="flex h-12 min-w-0 shrink-0 items-center justify-between gap-3 border-b border-stroke-divider bg-surface-canvas px-4 select-none"
  >
    <div class="flex min-w-0 items-center gap-2">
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
        v-if="isNarrowViewport"
        v-model="narrowPane"
        size="sm"
        :options="narrowPaneOptions"
        :aria-label="t('spaces.publishing.tabs.preview')"
      />

      <SpacePublishSchedulePopover
        :platform-id="activePlatform"
        :scheduled-at="scheduledAt"
        :selected-count="selectedPlatforms.length"
        @update:scheduled-at="emit('updateScheduledAt', $event)"
        @apply-to-all="emit('applyScheduleToAll', $event)"
      />

      <div
        class="inline-flex h-(--knovum-control-height-sm) items-stretch overflow-hidden rounded-md transition-colors duration-100"
        :class="
          dispatchDisabled
            ? 'border border-stroke-default bg-surface-control'
            : 'bg-surface-inverse text-fg-inverse'
        "
      >
        <button
          type="button"
          class="inline-flex items-center gap-1.5 px-3 text-label font-medium transition-colors duration-100 outline-none focus-visible:ring-2 focus-visible:ring-stroke-focus focus-visible:ring-inset"
          :class="dispatchDisabled ? 'cursor-not-allowed text-fg-tertiary' : 'hover:bg-surface-inverse-hover'"
          :disabled="dispatchDisabled"
          @click="emit('dispatch')"
        >
          <LoaderCircle v-if="dispatching" class="size-3.5 shrink-0 animate-spin" :stroke-width="2" />
          <span>{{ primaryActionLabel }}</span>
        </button>
        <span
          aria-hidden="true"
          class="my-1.5 w-px"
          :class="dispatchDisabled ? 'bg-stroke-divider' : 'bg-fg-inverse/20'"
        />
        <UiPopover v-model:open="channelOpen" align="end" class="w-48 p-1">
          <template #trigger>
            <UiTooltip :text="t('spaces.publishing.delivery.channel')" side="bottom">
              <button
                type="button"
                class="grid w-6.5 place-items-center transition-colors duration-100 outline-none focus-visible:ring-2 focus-visible:ring-stroke-focus focus-visible:ring-inset"
                :class="
                  dispatchDisabled
                    ? 'text-fg-secondary hover:bg-surface-control-hover hover:text-fg-primary'
                    : 'hover:bg-surface-inverse-hover'
                "
                :aria-label="t('spaces.publishing.delivery.channel')"
              >
                <ChevronDown class="size-3.5" :stroke-width="1.75" />
              </button>
            </UiTooltip>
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
                class="size-3.5 shrink-0 text-fg-primary"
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
            <Ellipsis class="size-3.5" :stroke-width="1.6" />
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
            <span class="flex items-center gap-1.5">
              <UiKbd shortcut="$mod+\\" />
              <Check v-if="showPreview" class="size-3.5 text-fg-primary" :stroke-width="2" />
            </span>
          </button>

          <button
            type="button"
            class="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-caption text-fg-secondary transition-colors duration-100 hover:bg-surface-control-hover hover:text-fg-primary"
            @click="
              moreOpen = false;
              emit('exportBundle');
            "
          >
            <Download class="size-3.5" :stroke-width="1.6" />
            <span>{{ t("spaces.publishing.actions.exportBundle") }}</span>
          </button>
        </div>
      </UiPopover>
    </div>
  </header>
</template>

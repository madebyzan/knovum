<script setup lang="ts">
import { Check, ChevronDown, Columns2, Download, Ellipsis, KeyRound, Send } from "@lucide/vue";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import type { PublishCompanionSnapshot } from "../../../../shared/contracts/generated/spaces/PublishCompanionSnapshot";
import type { PublishDeliveryChannel } from "../../../../shared/contracts/generated/spaces/PublishDeliveryChannel";
import type { PublishJobUpdate } from "../../../../shared/contracts/generated/spaces/PublishJobUpdate";
import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiKbd from "../../../../shared/ui/UiKbd.vue";
import UiPopover from "../../../../shared/ui/UiPopover.vue";
import UiSegmentedControl from "../../../../shared/ui/UiSegmentedControl.vue";
import UiSpinner from "../../../../shared/ui/UiSpinner.vue";
import UiTooltip from "../../../../shared/ui/UiTooltip.vue";
import { getPlatformSpec } from "../destinations/catalog";
import { platformLabelKey } from "../publish-labels";
import SpacePublishDestinations from "./SpacePublishDestinations.vue";
import SpacePublishSchedulePopover from "./SpacePublishSchedulePopover.vue";

const props = defineProps<{
  channel: PublishDeliveryChannel;
  selectedPlatforms: readonly SocialPlatformId[];
  activePlatform: SocialPlatformId;
  issueCounts: Partial<Record<SocialPlatformId, { errors: number; warnings: number }>>;
  generatingPlatforms: readonly SocialPlatformId[];
  aiGeneratedPlatforms: readonly SocialPlatformId[];
  liveUpdatesByPlatform: Partial<Record<SocialPlatformId, PublishJobUpdate>>;
  companion: PublishCompanionSnapshot;
  narrowViewport: boolean;
  dispatching: boolean;
  activeHasErrors: boolean;
  readyCount: number;
  blockedCount: number;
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
  dispatchPrimary: [];
  dispatchCurrentOnly: [];
}>();

const { t } = useI18n();
const channelOpen = ref(false);
const moreOpen = ref(false);

const narrowPaneOptions = computed(() => [
  { value: "edit" as const, label: t("spaces.publishing.tabs.edit") },
  { value: "preview" as const, label: t("spaces.publishing.tabs.preview") },
]);

const channelOptions = computed(() => [
  {
    value: "browser_extension" as const,
    label: t("spaces.publishing.delivery.channels.browserExtension"),
    online: props.companion.connected,
  },
  {
    value: "managed_chrome_cdp" as const,
    label: t("spaces.publishing.delivery.channels.managedChrome"),
    online: props.companion.managedChromeAvailable,
  },
]);

const isMultiPlatform = computed(() => props.selectedPlatforms.length > 1);
const activePlatformName = computed(() => t(platformLabelKey(props.activePlatform)));

const primaryActionLabel = computed(() => {
  if (isMultiPlatform.value) {
    if (props.blockedCount > 0 && props.readyCount > 0) {
      return t("spaces.publishing.delivery.dispatchReadyAction", {
        ready: props.readyCount,
        total: props.selectedPlatforms.length,
      });
    }
    return t("spaces.publishing.delivery.dispatchAllAction", { count: props.selectedPlatforms.length });
  }
  const supportsSchedule =
    props.canSchedule ?? Boolean(getPlatformSpec(props.activePlatform).scheduleConstraint);
  if (props.scheduledAt && supportsSchedule) {
    return t("spaces.publishing.delivery.scheduleAction", { platform: activePlatformName.value });
  }
  return t("spaces.publishing.delivery.dispatchAction", { platform: activePlatformName.value });
});

const dispatchDisabled = computed(() =>
  isMultiPlatform.value
    ? props.dispatching || props.readyCount === 0
    : props.dispatching || props.activeHasErrors,
);

const blockedTooltip = computed(() =>
  isMultiPlatform.value && props.blockedCount > 0
    ? t("spaces.publishing.delivery.blockedHint", { count: props.blockedCount })
    : undefined,
);

function pickChannel(next: PublishDeliveryChannel) {
  emit("selectChannel", next);
  channelOpen.value = false;
}
</script>

<template>
  <header
    class="flex h-12 min-w-0 shrink-0 items-center justify-between gap-3 border-b border-stroke-divider bg-surface-canvas px-4 select-none"
  >
    <div class="flex min-w-0 flex-1 items-center gap-2">
      <SpacePublishDestinations
        :selected="selectedPlatforms"
        :active-platform="activePlatform"
        :issue-counts="issueCounts"
        :generating-platforms="generatingPlatforms"
        :ai-generated-platforms="aiGeneratedPlatforms"
        :live-updates-by-platform="liveUpdatesByPlatform"
        @toggle-platform="emit('togglePlatform', $event)"
        @select-platform="emit('selectPlatform', $event)"
      />
    </div>

    <div class="flex shrink-0 items-center gap-1.5">
      <UiSegmentedControl
        v-if="narrowViewport"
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

      <UiTooltip :text="blockedTooltip ?? ''" side="bottom" :disabled="!blockedTooltip">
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
            class="inline-flex items-center gap-1.5 px-3 text-label font-medium whitespace-nowrap transition-colors duration-100 outline-none focus-visible:ring-2 focus-visible:ring-stroke-focus focus-visible:ring-inset"
            :class="
              dispatchDisabled ? 'cursor-not-allowed text-fg-tertiary' : 'hover:bg-surface-inverse-hover'
            "
            :disabled="dispatchDisabled"
            @click="emit('dispatchPrimary')"
          >
            <UiSpinner v-if="dispatching" size="sm" tone="current" decorative />
            <span>{{ primaryActionLabel }}</span>
          </button>
          <span
            aria-hidden="true"
            class="my-1.5 w-px"
            :class="dispatchDisabled ? 'bg-stroke-divider' : 'bg-fg-inverse/20'"
          />
          <UiPopover v-model:open="channelOpen" align="end" class="w-52 p-1">
            <template #trigger>
              <UiTooltip
                :text="t('spaces.publishing.delivery.channel')"
                side="bottom"
                :disabled="channelOpen"
              >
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

            <div v-if="isMultiPlatform" class="mb-1 border-b border-stroke-divider pb-1">
              <button
                type="button"
                :disabled="dispatching || activeHasErrors"
                class="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-caption text-fg-primary transition-colors duration-100 hover:bg-surface-control-hover disabled:cursor-not-allowed disabled:opacity-40"
                @click="
                  channelOpen = false;
                  emit('dispatchCurrentOnly');
                "
              >
                <Send class="size-3.5 shrink-0 text-fg-secondary" :stroke-width="1.6" />
                <span class="truncate">
                  {{ t("spaces.publishing.delivery.dispatchCurrentOnly", { platform: activePlatformName }) }}
                </span>
              </button>
            </div>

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
                <span class="flex min-w-0 items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    class="size-1.5 shrink-0 rounded-full"
                    :class="opt.online ? 'bg-fg-success' : 'bg-fg-tertiary/45'"
                  />
                  <span class="truncate">{{ opt.label }}</span>
                </span>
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
      </UiTooltip>

      <UiPopover v-model:open="moreOpen" align="end" class="w-44 p-1">
        <template #trigger>
          <UiIconButton size="sm" :label="t('common.more')" tooltip>
            <Ellipsis class="size-3.5" :stroke-width="1.6" />
          </UiIconButton>
        </template>

        <div class="space-y-0.5">
          <button
            v-if="!narrowViewport"
            type="button"
            class="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-caption text-fg-secondary transition-colors duration-100 hover:bg-surface-control-hover hover:text-fg-primary"
            @click="((showPreview = !showPreview), (moreOpen = false))"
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
            @click="((moreOpen = false), emit('exportBundle'))"
          >
            <Download class="size-3.5" :stroke-width="1.6" />
            <span>{{ t("spaces.publishing.actions.exportBundle") }}</span>
          </button>
        </div>
      </UiPopover>
    </div>
  </header>
</template>

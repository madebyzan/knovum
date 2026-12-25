<script setup lang="ts">
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  Columns2,
  Copy,
  FolderOpen,
  MoreHorizontal,
} from "@lucide/vue";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import type { PublishDeliveryChannel } from "../../../../shared/contracts/generated/spaces/PublishDeliveryChannel";
import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiPopover from "../../../../shared/ui/UiPopover.vue";
import UiSegmentedControl, { type SegmentedOption } from "../../../../shared/ui/UiSegmentedControl.vue";
import { platformLabelKey } from "../publish-labels";
import SpacePublishDestinations from "./SpacePublishDestinations.vue";

const props = defineProps<{
  selectedPlatforms: readonly SocialPlatformId[];
  activePlatform: SocialPlatformId;
  issueCounts: Record<string, { errors: number; warnings: number }>;
  isNarrowViewport: boolean;
  dispatching: boolean;
  hasErrors: boolean;
  copied: boolean;
}>();

const showPreview = defineModel<boolean>("showPreview", { required: true });
const narrowPane = defineModel<"edit" | "preview">("narrowPane", { required: true });
const channel = defineModel<PublishDeliveryChannel>("channel", { required: true });

const emit = defineEmits<{
  back: [];
  togglePlatform: [platformId: SocialPlatformId];
  selectPlatform: [platformId: SocialPlatformId];
  copy: [];
  exportBundle: [];
  dispatch: [];
}>();

const { t } = useI18n();
const moreOpen = ref(false);

const narrowPaneOptions = computed<SegmentedOption<"edit" | "preview">[]>(() => [
  { value: "edit", label: t("spaces.publishing.tabs.edit") },
  { value: "preview", label: t("spaces.publishing.tabs.preview") },
]);

const channelOptions = computed<{ value: PublishDeliveryChannel; label: string }[]>(() => [
  { value: "clipboard_and_open", label: t("spaces.publishing.delivery.channels.clipboardAndOpen") },
  { value: "builtin_browser", label: t("spaces.publishing.delivery.channels.builtinBrowser") },
  { value: "browser_extension", label: t("spaces.publishing.delivery.channels.browserExtension") },
]);

const primaryActionLabel = computed(() => {
  const platform = t(platformLabelKey(props.activePlatform));
  if (channel.value === "builtin_browser") {
    return t("spaces.publishing.delivery.openInApp", { platform });
  }
  if (channel.value === "browser_extension") {
    return t("spaces.publishing.delivery.sendToExtension", { platform });
  }
  return t("spaces.publishing.delivery.copyAndOpen", { platform });
});

function selectChannel(next: PublishDeliveryChannel) {
  channel.value = next;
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
        v-if="isNarrowViewport"
        v-model="narrowPane"
        size="sm"
        :options="narrowPaneOptions"
        :aria-label="t('spaces.publishing.tabs.preview')"
      />

      <UiPopover v-model:open="moreOpen" align="end" class="w-60 p-1.5">
        <template #trigger>
          <UiIconButton size="sm" :label="t('spaces.publishing.delivery.channel')" tooltip>
            <MoreHorizontal class="size-4" :stroke-width="1.65" />
          </UiIconButton>
        </template>

        <p class="px-2 py-1 text-caption-sm font-medium text-fg-tertiary">
          {{ t("spaces.publishing.delivery.channel") }}
        </p>
        <div class="space-y-0.5">
          <button
            v-for="opt in channelOptions"
            :key="opt.value"
            type="button"
            class="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-caption transition-colors duration-100 hover:bg-surface-control-hover"
            :class="channel === opt.value ? 'font-medium text-fg-primary' : 'text-fg-secondary'"
            @click="selectChannel(opt.value)"
          >
            <span>{{ opt.label }}</span>
            <Check v-if="channel === opt.value" class="size-3.5 text-fg-accent" :stroke-width="2" />
          </button>
        </div>

        <div class="mt-1.5 space-y-0.5 border-t border-stroke-divider pt-1.5">
          <button
            v-if="!isNarrowViewport"
            type="button"
            class="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-caption text-fg-secondary transition-colors duration-100 hover:bg-surface-control-hover hover:text-fg-primary"
            @click="showPreview = !showPreview; moreOpen = false"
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
            @click="moreOpen = false; emit('exportBundle')"
          >
            <FolderOpen class="size-3.5" :stroke-width="1.6" />
            <span>{{ t("spaces.publishing.actions.exportBundle") }}</span>
          </button>
        </div>
      </UiPopover>

      <UiButton size="sm" variant="secondary" @click="emit('copy')">
        <Check v-if="copied" class="size-3.5 text-fg-success" :stroke-width="2" />
        <Copy v-else class="size-3.5" :stroke-width="1.65" />
        <span>{{ copied ? t("spaces.publishing.delivery.copied") : t("spaces.publishing.delivery.copyFormatted") }}</span>
      </UiButton>

      <UiButton
        size="sm"
        variant="primary"
        :loading="dispatching"
        :disabled="hasErrors"
        @click="emit('dispatch')"
      >
        <span>{{ primaryActionLabel }}</span>
        <ArrowUpRight class="size-3.5" :stroke-width="1.8" />
      </UiButton>
    </div>
  </header>
</template>

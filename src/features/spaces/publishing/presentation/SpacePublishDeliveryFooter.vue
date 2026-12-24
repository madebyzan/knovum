<script setup lang="ts">
import { ArrowUpRight, Copy, FolderDown } from "@lucide/vue";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import type { PublishCompanionSnapshot } from "../../../../shared/contracts/generated/spaces/PublishCompanionSnapshot";
import type { PublishDeliveryChannel } from "../../../../shared/contracts/generated/spaces/PublishDeliveryChannel";
import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiKnovumAiIcon from "../../../../shared/ui/UiKnovumAiIcon.vue";
import UiPopover from "../../../../shared/ui/UiPopover.vue";
import UiSelect, { type SelectOption } from "../../../../shared/ui/UiSelect.vue";
import type { PublishConstraintIssue } from "../destinations/validation";
import { PUBLISH_CONSTRAINT_LABEL_KEYS, PUBLISH_PLATFORM_LABEL_KEYS } from "../publish-labels";
import SpacePublishPlatformMark from "./SpacePublishPlatformMark.vue";

const props = defineProps<{
  activePlatform: SocialPlatformId;
  issues: readonly PublishConstraintIssue[];
  hasBlockingErrors: boolean;
  companion: PublishCompanionSnapshot;
  dispatching: boolean;
  generating: boolean;
}>();

const deliveryChannel = defineModel<PublishDeliveryChannel>("deliveryChannel", { required: true });

const emit = defineEmits<{
  dispatch: [];
  copyFormatted: [];
  exportBundle: [];
  openGatewaySettings: [];
  aiAdapt: [];
}>();

const { t } = useI18n();
const issuesOpen = ref(false);

const primaryIssue = computed(() => props.issues[0]);
const hasErrorIssue = computed(() => props.issues.some((issue) => issue.severity === "error"));
const canAiFix = computed(() =>
  props.issues.some((issue) =>
    ["body-too-long", "title-too-long", "thread-segment-too-long", "unsupported-table-formatting"].includes(
      issue.code,
    ),
  ),
);

const channelOptions = computed<SelectOption<PublishDeliveryChannel>[]>(() => [
  {
    value: "builtin_browser",
    label: t("spaces.publishing.delivery.channels.builtinBrowser"),
    description: t("spaces.publishing.delivery.channels.builtinBrowserDesc"),
  },
  {
    value: "browser_extension",
    label: t("spaces.publishing.delivery.channels.browserExtension"),
    description: t("spaces.publishing.delivery.channels.browserExtensionDesc"),
  },
  {
    value: "clipboard_and_open",
    label: t("spaces.publishing.delivery.channels.clipboardAndOpen"),
    description: t("spaces.publishing.delivery.channels.clipboardAndOpenDesc"),
  },
]);

const activePlatformName = computed(() => t(PUBLISH_PLATFORM_LABEL_KEYS[props.activePlatform]));

const ctaLabel = computed(() => {
  if (props.dispatching) return t("spaces.publishing.delivery.dispatching");
  if (deliveryChannel.value === "builtin_browser") {
    return t("spaces.publishing.browser.openAndFillAction", { platform: activePlatformName.value });
  }
  if (deliveryChannel.value === "clipboard_and_open" || !props.companion.connected) {
    return t("spaces.publishing.delivery.fallbackClipboardAction", {
      platform: activePlatformName.value,
    });
  }
  return t("spaces.publishing.delivery.dispatchAction", { platform: activePlatformName.value });
});
</script>

<template>
  <footer class="shrink-0 space-y-2 border-t border-stroke-divider bg-surface-panel/95 px-4 py-2.5 backdrop-blur-md">
    <div v-if="primaryIssue" class="flex items-center justify-between gap-2 text-caption-sm">
      <div class="flex min-w-0 flex-1 items-center gap-1.5">
        <span
          class="size-1.5 shrink-0 rounded-full"
          :class="hasErrorIssue ? 'bg-fg-danger' : 'bg-fg-warning'"
        />
        <span class="min-w-0 truncate text-fg-secondary">
          {{ t(PUBLISH_CONSTRAINT_LABEL_KEYS[primaryIssue.code], primaryIssue.params) }}
        </span>
        <UiPopover v-if="issues.length > 1" v-model:open="issuesOpen" align="start" class="w-80 p-3">
          <template #trigger>
            <button
              type="button"
              class="shrink-0 rounded-md bg-surface-control px-1.5 py-0.5 text-caption-sm font-medium text-fg-secondary tabular-nums hover:text-fg-primary"
            >
              +{{ issues.length - 1 }}
            </button>
          </template>
          <ul class="space-y-1.5">
            <li
              v-for="issue in issues"
              :key="issue.id"
              class="flex items-start gap-2 text-caption-sm text-fg-secondary"
            >
              <span
                class="mt-1.5 size-1.5 shrink-0 rounded-full"
                :class="issue.severity === 'error' ? 'bg-fg-danger' : 'bg-fg-warning'"
              />
              <span>{{ t(PUBLISH_CONSTRAINT_LABEL_KEYS[issue.code], issue.params) }}</span>
            </li>
          </ul>
        </UiPopover>
      </div>

      <button
        v-if="canAiFix"
        type="button"
        :disabled="generating"
        class="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-caption-sm font-medium text-fg-accent transition-colors hover:bg-surface-accent-subtle disabled:opacity-45"
        @click="emit('aiAdapt')"
      >
        <UiKnovumAiIcon class="size-3" />
        <span>{{ t("spaces.publishing.ai.generateCurrent") }}</span>
      </button>
    </div>

    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex min-w-0 flex-1 items-center gap-1.5">
        <div class="max-w-52 min-w-36 flex-1">
          <UiSelect
            v-model="deliveryChannel"
            size="sm"
            :label="t('spaces.publishing.delivery.channelLabel')"
            :options="channelOptions"
          />
        </div>

        <button
          v-if="deliveryChannel === 'browser_extension'"
          type="button"
          class="inline-flex h-(--knovum-control-height-sm) shrink-0 items-center gap-1.5 rounded-md px-2 text-caption-sm font-medium transition-colors"
          :class="
            companion.connected
              ? 'bg-surface-success-subtle text-fg-success'
              : 'bg-surface-muted text-fg-secondary hover:bg-surface-control hover:text-fg-primary'
          "
          :title="t('spaces.publishing.delivery.companionPairCta')"
          @click="emit('openGatewaySettings')"
        >
          <span
            class="size-1.5 rounded-full"
            :class="companion.connected ? 'bg-fg-success' : 'bg-fg-warning'"
          />
          <span class="max-w-28 truncate">
            {{
              companion.connected
                ? t("spaces.publishing.delivery.companionConnected")
                : t("spaces.publishing.delivery.companionFallbackHint")
            }}
          </span>
        </button>

        <UiIconButton
          size="sm"
          :label="t('spaces.publishing.actions.copyFormatted')"
          tooltip
          @click="emit('copyFormatted')"
        >
          <Copy class="size-3.5" :stroke-width="1.55" />
        </UiIconButton>
        <UiIconButton
          size="sm"
          :label="t('spaces.publishing.actions.exportBundle')"
          tooltip
          @click="emit('exportBundle')"
        >
          <FolderDown class="size-3.5" :stroke-width="1.55" />
        </UiIconButton>
      </div>

      <UiButton
        variant="primary"
        size="sm"
        class="shrink-0 px-3"
        :disabled="hasBlockingErrors || dispatching"
        @click="emit('dispatch')"
      >
        <SpacePublishPlatformMark :platform-id="activePlatform" class="size-3.5 shrink-0" />
        <span>{{ ctaLabel }}</span>
        <ArrowUpRight class="size-3.5" :stroke-width="1.7" />
      </UiButton>
    </div>

    <p v-if="!primaryIssue" class="text-caption-sm text-fg-tertiary">
      {{ t("spaces.publishing.delivery.humanFinalStepHint") }}
    </p>
  </footer>
</template>

<script setup lang="ts">
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  Check,
  Copy,
  FolderOpen,
  Sparkles,
} from "@lucide/vue";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import type { PublishDeliveryChannel } from "../../../../shared/contracts/generated/spaces/PublishDeliveryChannel";
import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiPopover from "../../../../shared/ui/UiPopover.vue";
import UiSelect, { type SelectOption } from "../../../../shared/ui/UiSelect.vue";
import type { PublishConstraintIssue } from "../destinations/validation";
import { platformLabelKey } from "../publish-labels";
import SpacePublishPlatformMark from "./SpacePublishPlatformMark.vue";

const props = defineProps<{
  platformId: SocialPlatformId;
  dispatching: boolean;
  hasErrors: boolean;
  copied: boolean;
  issues: readonly PublishConstraintIssue[];
  generating: boolean;
}>();

const channel = defineModel<PublishDeliveryChannel>("channel", { required: true });

const emit = defineEmits<{
  copy: [];
  openFolder: [];
  dispatch: [];
  fixWithAi: [instruction: string];
}>();

const { t } = useI18n();
const issuesOpen = ref(false);

const errorCount = computed(() => props.issues.filter((i) => i.severity === "error").length);
const warningCount = computed(() => props.issues.filter((i) => i.severity === "warning").length);
const primaryIssue = computed(() => props.issues[0] ?? null);

const channelOptions = computed<SelectOption<PublishDeliveryChannel>[]>(() => [
  { value: "in_app_browser", label: t("spaces.publishing.delivery.channels.inAppBrowser") },
  { value: "chrome_extension", label: t("spaces.publishing.delivery.channels.chromeExtension") },
  { value: "clipboard_handoff", label: t("spaces.publishing.delivery.channels.clipboardHandoff") },
]);

const primaryActionLabel = computed(() => {
  const platform = t(platformLabelKey(props.platformId));
  if (channel.value === "in_app_browser") {
    return t("spaces.publishing.delivery.openInApp", { platform });
  }
  if (channel.value === "chrome_extension") {
    return t("spaces.publishing.delivery.sendToExtension", { platform });
  }
  return t("spaces.publishing.delivery.copyAndOpen", { platform });
});

function formatIssue(issue: PublishConstraintIssue): string {
  const keyMap: Record<PublishConstraintIssue["code"], string> = {
    "empty-content": "spaces.publishing.validation.emptyContent",
    "title-too-long": "spaces.publishing.validation.titleTooLong",
    "digest-too-long": "spaces.publishing.validation.digestTooLong",
    "body-too-long": "spaces.publishing.validation.bodyTooLong",
    "thread-segment-too-long": "spaces.publishing.validation.threadSegmentTooLong",
    "too-many-tags": "spaces.publishing.validation.tooManyTags",
    "youtube-tags-too-long": "spaces.publishing.validation.youtubeTagsTooLong",
    "too-many-images": "spaces.publishing.validation.tooManyImages",
    "image-too-large": "spaces.publishing.validation.imageTooLarge",
    "image-aspect-mismatch": "spaces.publishing.validation.imageAspectMismatch",
    "xiaohongshu-needs-image": "spaces.publishing.validation.xiaohongshuNeedsImage",
    "unsupported-table-formatting": "spaces.publishing.validation.unsupportedTableFormatting",
  };
  return t(keyMap[issue.code], issue.params);
}

function triggerAiFix() {
  issuesOpen.value = false;
  const summary = props.issues.map(formatIssue).join("; ");
  emit("fixWithAi", `Fix these platform constraints strictly: ${summary}`);
}
</script>

<template>
  <footer
    class="shrink-0 border-t border-stroke-divider bg-surface-panel/95 px-4 py-2.5 backdrop-blur-md"
  >
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex items-center gap-1.5">
        <UiSelect
          v-model="channel"
          size="sm"
          class="w-44"
          :label="t('spaces.publishing.delivery.channel')"
          :options="channelOptions"
        />

        <UiIconButton
          size="sm"
          :label="copied ? t('spaces.publishing.delivery.copied') : t('spaces.publishing.delivery.copyFormatted')"
          tooltip
          @click="emit('copy')"
        >
          <Check v-if="copied" class="size-3.5 text-fg-success" :stroke-width="2" />
          <Copy v-else class="size-3.5" :stroke-width="1.55" />
        </UiIconButton>

        <UiIconButton
          size="sm"
          :label="t('spaces.publishing.delivery.openMediaFolder')"
          tooltip
          @click="emit('openFolder')"
        >
          <FolderOpen class="size-3.5" :stroke-width="1.55" />
        </UiIconButton>

        <UiPopover v-if="issues.length > 0" v-model:open="issuesOpen" align="start" class="w-80 p-3">
          <template #trigger>
            <button
              type="button"
              class="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-caption transition-colors duration-120 hover:bg-surface-control-hover"
              :class="errorCount > 0 ? 'text-fg-danger' : 'text-fg-warning'"
            >
              <AlertCircle v-if="errorCount > 0" class="size-3.5 shrink-0" :stroke-width="1.7" />
              <AlertTriangle v-else class="size-3.5 shrink-0" :stroke-width="1.7" />
              <span v-if="issues.length === 1 && primaryIssue" class="max-w-44 truncate">
                {{ formatIssue(primaryIssue) }}
              </span>
              <span v-else class="tabular-nums">
                {{ t("spaces.publishing.validation.issueCount", { count: issues.length }) }}
              </span>
            </button>
          </template>

          <div class="space-y-2.5">
            <div class="flex items-center justify-between">
              <p class="text-caption font-medium text-fg-primary">
                {{ t("spaces.publishing.validation.title") }}
              </p>
              <span class="text-caption-sm text-fg-tertiary tabular-nums">
                {{ errorCount > 0 ? `${errorCount}E` : "" }}
                {{ warningCount > 0 ? `${warningCount}W` : "" }}
              </span>
            </div>

            <ul class="space-y-1.5">
              <li
                v-for="issue in issues"
                :key="issue.id"
                class="flex items-start gap-2 text-caption"
                :class="issue.severity === 'error' ? 'text-fg-danger' : 'text-fg-warning'"
              >
                <AlertCircle
                  v-if="issue.severity === 'error'"
                  class="mt-0.5 size-3.5 shrink-0"
                  :stroke-width="1.7"
                />
                <AlertTriangle v-else class="mt-0.5 size-3.5 shrink-0" :stroke-width="1.7" />
                <span class="leading-snug">{{ formatIssue(issue) }}</span>
              </li>
            </ul>

            <button
              type="button"
              :disabled="generating"
              class="inline-flex h-7 w-full items-center justify-center gap-1.5 rounded-md bg-surface-control text-caption font-medium text-fg-primary transition-colors duration-120 hover:bg-surface-control-hover disabled:opacity-40"
              @click="triggerAiFix"
            >
              <Sparkles class="size-3.5 text-fg-accent" :stroke-width="1.65" />
              <span>{{ t("spaces.publishing.validation.fixWithAi") }}</span>
            </button>
          </div>
        </UiPopover>
      </div>

      <UiButton
        size="sm"
        variant="primary"
        :loading="dispatching"
        :disabled="hasErrors"
        @click="emit('dispatch')"
      >
        <SpacePublishPlatformMark :platform-id="platformId" :monochrome="true" class="size-3.5" />
        <span>{{ primaryActionLabel }}</span>
        <ArrowUpRight class="size-3.5" :stroke-width="1.8" />
      </UiButton>
    </div>

    <p class="mt-1.5 text-caption-sm text-fg-tertiary">
      {{ t("spaces.publishing.delivery.humanInLoopHint") }}
    </p>
  </footer>
</template>

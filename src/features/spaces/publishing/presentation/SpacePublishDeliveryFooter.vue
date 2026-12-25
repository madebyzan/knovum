<script setup lang="ts">
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  Check,
  Copy,
  FolderOpen,
  MoreHorizontal,
  Sparkles,
} from "@lucide/vue";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import type { PublishDeliveryChannel } from "../../../../shared/contracts/generated/spaces/PublishDeliveryChannel";
import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiPopover from "../../../../shared/ui/UiPopover.vue";
import type { PublishConstraintIssue } from "../destinations/validation";
import { platformLabelKey, PUBLISH_CONSTRAINT_LABEL_KEYS } from "../publish-labels";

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
  exportBundle: [];
  dispatch: [];
  fixWithAi: [instruction: string];
}>();

const { t } = useI18n();
const issuesOpen = ref(false);
const moreOpen = ref(false);

const errorCount = computed(() => props.issues.filter((i) => i.severity === "error").length);
const primaryIssue = computed(() => props.issues[0] ?? null);

const channelOptions = computed<{ value: PublishDeliveryChannel; label: string }[]>(() => [
  { value: "builtin_browser", label: t("spaces.publishing.delivery.channels.builtinBrowser") },
  { value: "browser_extension", label: t("spaces.publishing.delivery.channels.browserExtension") },
  { value: "clipboard_and_open", label: t("spaces.publishing.delivery.channels.clipboardAndOpen") },
]);

const primaryActionLabel = computed(() => {
  const platform = t(platformLabelKey(props.platformId));
  return t("spaces.publishing.delivery.openInApp", { platform });
});

function formatIssue(issue: PublishConstraintIssue): string {
  return t(PUBLISH_CONSTRAINT_LABEL_KEYS[issue.code], issue.params);
}

function triggerAiFix() {
  issuesOpen.value = false;
  const summary = props.issues.map(formatIssue).join("; ");
  emit("fixWithAi", `Fix these platform constraints strictly: ${summary}`);
}

function selectChannel(next: PublishDeliveryChannel) {
  channel.value = next;
  moreOpen.value = false;
}
</script>

<template>
  <footer class="shrink-0 border-t border-stroke-divider bg-surface-canvas px-6 py-3">
    <div class="mx-auto flex w-full max-w-2xl items-center justify-between gap-3">
      <div class="flex min-w-0 items-center gap-1.5">
        <UiPopover v-model:open="moreOpen" align="start" class="w-60 p-1.5">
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

          <div class="mt-1.5 border-t border-stroke-divider pt-1.5">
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
            <p class="text-caption font-medium text-fg-primary">{{ t("spaces.publishing.validation.title") }}</p>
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

      <div class="flex shrink-0 items-center gap-2">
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
    </div>
  </footer>
</template>

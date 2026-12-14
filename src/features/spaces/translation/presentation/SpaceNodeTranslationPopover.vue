<script setup lang="ts">
import { Languages, Loader2, RotateCcw, X } from "@lucide/vue";
import { storeToRefs } from "pinia";
import { computed, onBeforeUnmount, shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { useAiSettingsStore } from "../../../../foundation/ai/ai-settings-store";
import { getErrorMessage } from "../../../../foundation/errors/error-format";
import type { TaskTarget } from "../../../../shared/contracts/generated/ai/TaskTarget";
import type { DocumentOutputFormat } from "../../../../shared/contracts/generated/spaces/DocumentOutputFormat";
import type { TranslateNodePreviewResponse } from "../../../../shared/contracts/generated/spaces/TranslateNodePreviewResponse";
import { POPOVER_SURFACE_CLASSES } from "../../../../shared/ui/ui-classes";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import type { TranslationTarget } from "../../ai/translation";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import { useSpaceStore } from "../../session/space-store";
import {
  applyInPlaceNodeTranslation,
  cancelNodeTranslationPreview,
  previewNodeTranslation,
  startTranslatedDocumentCopy,
} from "../document-translation-actions";
import {
  classifyTranslationTargetPrivacy,
  detectNodeSourceLanguage,
  suggestTargetLanguage,
  supportsInPlaceTranslationReplace,
} from "../translatable-node";
import SpaceNodeTranslationForm from "./SpaceNodeTranslationForm.vue";
import SpaceNodeTranslationPreview from "./SpaceNodeTranslationPreview.vue";

const props = defineProps<{
  node: SpaceCanvasNode;
  availableWidth?: number | undefined;
  availableHeight?: number | undefined;
}>();

const emit = defineEmits<{ close: [] }>();
const { t, locale } = useI18n();
const spaceStore = useSpaceStore();
const { settings: aiSettings } = storeToRefs(useAiSettingsStore());

const detectedLanguage = computed(() => detectNodeSourceLanguage(props.node));
const canReplaceInPlace = computed(() => supportsInPlaceTranslationReplace(props.node));

const sourceLanguage = shallowRef<TranslationTarget | "auto">("auto");
const targetLanguage = shallowRef<TranslationTarget>(
  suggestTargetLanguage(detectedLanguage.value, locale.value),
);
const mode = shallowRef<"copy" | "replace">("copy");
const outputFormat = shallowRef<DocumentOutputFormat>("markdown");
const preserveMixed = shallowRef(true);
const selectedTarget = shallowRef<TaskTarget>();

const busy = shallowRef(false);
const activeJobId = shallowRef<string>();
const previewProgress = shallowRef<number>();
const errorMessage = shallowRef<string>();
const preview = shallowRef<TranslateNodePreviewResponse>();

watch(
  () => props.node.id,
  () => {
    cancelActivePreview();
    sourceLanguage.value = "auto";
    targetLanguage.value = suggestTargetLanguage(detectedLanguage.value, locale.value);
    mode.value = "copy";
    outputFormat.value = "markdown";
    errorMessage.value = undefined;
    preview.value = undefined;
    previewProgress.value = undefined;
  },
);

const privacy = computed(() => classifyTranslationTargetPrivacy(aiSettings.value, selectedTarget.value));

const panelStyle = computed(() => ({
  maxWidth: props.availableWidth === undefined ? undefined : `${props.availableWidth}px`,
  maxHeight: `${Math.min(props.availableHeight ?? 540, 540)}px`,
}));

function cancelActivePreview() {
  if (!activeJobId.value) return;
  const jobId = activeJobId.value;
  activeJobId.value = undefined;
  void cancelNodeTranslationPreview(jobId);
}

function handleClose() {
  cancelActivePreview();
  emit("close");
}

async function runCopy() {
  busy.value = true;
  try {
    const started = await startTranslatedDocumentCopy({
      node: props.node,
      targetLanguage: targetLanguage.value,
      sourceLanguage: sourceLanguage.value,
      outputFormat: outputFormat.value,
      preserveTargetLanguageSegments: preserveMixed.value,
      target: selectedTarget.value,
    });
    if (started) emit("close");
  } catch (error) {
    errorMessage.value = getErrorMessage(error);
  } finally {
    busy.value = false;
  }
}

async function runPreview() {
  const spaceId = spaceStore.activeSpaceId;
  if (!spaceId) return;
  const jobId = crypto.randomUUID();
  activeJobId.value = jobId;
  busy.value = true;
  preview.value = undefined;
  previewProgress.value = 0;
  try {
    preview.value = await previewNodeTranslation({
      jobId,
      spaceId,
      nodeId: props.node.id,
      targetLanguage: targetLanguage.value,
      sourceLanguage: sourceLanguage.value,
      preserveTargetLanguageSegments: preserveMixed.value,
      target: selectedTarget.value,
      onProgress: (percent) => {
        if (activeJobId.value === jobId) previewProgress.value = percent;
      },
    });
  } catch (error) {
    if (activeJobId.value === jobId) errorMessage.value = getErrorMessage(error);
  } finally {
    if (activeJobId.value === jobId) {
      activeJobId.value = undefined;
      previewProgress.value = undefined;
    }
    busy.value = false;
  }
}

function runTranslation() {
  errorMessage.value = undefined;
  void (mode.value === "copy" ? runCopy() : runPreview());
}

async function confirmReplace() {
  if (!preview.value) return;
  busy.value = true;
  errorMessage.value = undefined;
  try {
    await applyInPlaceNodeTranslation(props.node, preview.value);
    emit("close");
  } catch (error) {
    const message = getErrorMessage(error);
    errorMessage.value = message;
    toast.error(message);
  } finally {
    busy.value = false;
  }
}

onBeforeUnmount(cancelActivePreview);
</script>

<template>
  <section
    tabindex="-1"
    data-testid="node-translation-popover"
    :class="[
      'flex w-[min(23.5rem,calc(100vw-2rem))] flex-col overflow-hidden outline-none',
      POPOVER_SURFACE_CLASSES,
    ]"
    :style="panelStyle"
    :aria-label="t('spaces.translation.title')"
    @keydown.esc.stop="handleClose"
  >
    <header class="flex items-center justify-between gap-2 border-b border-stroke-divider px-3.5 py-2.5">
      <div class="flex min-w-0 items-center gap-2">
        <Languages class="size-3.5 shrink-0 text-fg-accent" :stroke-width="1.8" />
        <h3 class="truncate text-label font-medium text-fg-primary">{{ t("spaces.translation.title") }}</h3>
      </div>
      <UiIconButton
        :label="t('common.close')"
        size="sm"
        class="size-6 rounded-md text-fg-tertiary hover:bg-surface-control-hover hover:text-fg-primary"
        @click="handleClose"
      >
        <X class="size-3.5" />
      </UiIconButton>
    </header>

    <div class="min-h-0 flex-1 space-y-3 overflow-y-auto px-3.5 py-3">
      <SpaceNodeTranslationPreview v-if="preview" :preview="preview" :target-language="targetLanguage" />
      <SpaceNodeTranslationForm
        v-else
        v-model:source-language="sourceLanguage"
        v-model:target-language="targetLanguage"
        v-model:mode="mode"
        v-model:output-format="outputFormat"
        v-model:preserve-mixed="preserveMixed"
        v-model:selected-target="selectedTarget"
        :detected-language="detectedLanguage"
        :can-replace-in-place="canReplaceInPlace"
        :privacy="privacy"
        :busy="busy"
      />

      <div
        v-if="errorMessage"
        class="flex items-start justify-between gap-2 rounded-lg border border-stroke-danger/35 bg-surface-danger-subtle px-2.5 py-2 text-caption-sm text-fg-danger"
      >
        <span class="min-w-0 wrap-break-word">{{ errorMessage }}</span>
        <UiButton size="sm" variant="secondary" class="shrink-0" @click="runTranslation">
          <RotateCcw class="size-3" />
          {{ t("common.retry") }}
        </UiButton>
      </div>
    </div>

    <footer class="flex items-center justify-end gap-2 border-t border-stroke-divider px-3.5 py-2.5">
      <template v-if="preview">
        <UiButton size="sm" variant="ghost" :disabled="busy" @click="preview = undefined">
          {{ t("common.back") }}
        </UiButton>
        <UiButton size="sm" variant="primary" :disabled="busy" @click="confirmReplace">
          <Loader2 v-if="busy" class="size-3.5 animate-spin" />
          {{ t("spaces.translation.replace.confirm") }}
        </UiButton>
      </template>
      <template v-else>
        <UiButton size="sm" variant="ghost" @click="handleClose">
          {{ t("common.cancel") }}
        </UiButton>
        <UiButton size="sm" variant="primary" :disabled="busy" @click="runTranslation">
          <Loader2 v-if="busy" class="size-3.5 animate-spin" />
          {{
            busy && mode === "replace" && previewProgress !== undefined
              ? `${previewProgress}%`
              : mode === "replace"
                ? t("spaces.translation.replace.previewAction")
                : t("spaces.translation.mode.copyAction")
          }}
        </UiButton>
      </template>
    </footer>
  </section>
</template>

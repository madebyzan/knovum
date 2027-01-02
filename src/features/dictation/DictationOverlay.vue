<script setup lang="ts">
import { X } from "@lucide/vue";
import { computed, onMounted, onScopeDispose, watch } from "vue";
import { useI18n } from "vue-i18n";

import { getErrorMessage } from "../../foundation/errors/error-format";
import { formatResourceProgressMessage } from "../../foundation/runtime/resource-progress";
import { toast } from "../../shared/ui/toast";
import { OVERLAY_LAYER_CLASSES, POPOVER_SURFACE_CLASSES } from "../../shared/ui/ui-classes";
import UiButton from "../../shared/ui/UiButton.vue";
import UiDialog from "../../shared/ui/UiDialog.vue";
import UiIconButton from "../../shared/ui/UiIconButton.vue";
import UiShimmerText from "../../shared/ui/UiShimmerText.vue";
import { useDictationSession } from "./use-dictation-session";

const { t } = useI18n();
const session = useDictationSession();
const MESSAGE_KEY_BY_ERROR_CODE: Record<string, string> = {
  microphone_permission_denied: "dictation.errors.microphonePermissionDenied",
  microphone_unavailable: "dictation.errors.microphoneUnavailable",
  recording_limit_reached: "dictation.errors.recordingLimitReached",
  audio_capture_empty: "dictation.errors.audioCaptureEmpty",
  unsupported_audio_format: "dictation.errors.unsupportedAudioFormat",
  unsupported_device: "dictation.errors.unsupportedDevice",
  local_resource_unavailable: "dictation.errors.localResourceUnavailable",
  dictation_audio_cache_failed: "dictation.errors.dictationAudioCacheFailed",
  audio_capture_failed: "dictation.errors.audioCaptureFailed",
  dictation_empty_result: "dictation.errors.dictationEmptyResult",
  dictation_inbox_capture_failed: "dictation.errors.inboxCaptureFailed",
  dictation_failed: "dictation.errors.dictationFailed",
  transcription_failed: "dictation.errors.dictationFailed",
};
const busy = computed(() =>
  ["recording", "preparing_resources", "transcribing"].includes(session.state.value.phase),
);
const hasTranscriptText = computed(() => Boolean(session.state.value.text?.trim()));
const isTranscriptDialogOpen = computed({
  get: () =>
    hasTranscriptText.value &&
    (session.state.value.phase === "failed" ||
      (session.state.value.phase === "result" && session.state.value.outcome !== "saved_to_inbox")),
  set: (open) => {
    if (!open) void dismiss();
  },
});
const status = computed(() => {
  const { phase } = session.state.value;
  if (phase === "recording") return t("dictation.recording");
  return t(phase === "preparing_resources" ? "dictation.preparingResources" : "dictation.transcribing");
});
const resourceProgress = computed(() =>
  session.state.value.resources ? formatResourceProgressMessage(session.state.value.resources) : "",
);
const transcriptDescription = computed(() => {
  const value = session.state.value;
  const key = value.errorCode ? MESSAGE_KEY_BY_ERROR_CODE[value.errorCode] : undefined;
  if (key) return t(key);
  return (value.errorCode && value.errorMessage) || t("dictation.result.description");
});

function buildNotificationKey(snapshot: typeof session.state.value): string {
  return [
    snapshot.sessionId ?? "none",
    snapshot.phase,
    snapshot.outcome ?? "",
    snapshot.errorCode ?? "",
  ].join(":");
}

function isTerminalErrorWithoutText(snapshot: typeof session.state.value): boolean {
  if (snapshot.text?.trim()) return false;
  return (
    snapshot.phase === "failed" || (snapshot.phase === "result" && snapshot.outcome !== "saved_to_inbox")
  );
}

let lastNotifiedKey: string | undefined;
watch(
  () => session.state.value,
  (snapshot) => {
    const key = buildNotificationKey(snapshot);
    if (key === lastNotifiedKey) return;
    if (snapshot.phase === "result" && snapshot.outcome === "saved_to_inbox") {
      lastNotifiedKey = key;
      toast.success(t("dictation.savedToInbox"));
      return;
    }
    if (isTerminalErrorWithoutText(snapshot)) {
      lastNotifiedKey = key;
      toast.error(transcriptDescription.value);
      void dismiss();
    }
  },
);

onMounted(() => {
  void session.start().catch(reportFailure);
});
onScopeDispose(session.stop);

async function copy() {
  try {
    await session.copy();
    toast.success(t("dictation.result.copied"));
  } catch (error) {
    reportFailure(error);
  }
}

async function dismiss() {
  try {
    await session.dismiss();
  } catch (error) {
    reportFailure(error);
  }
}

async function cancel() {
  try {
    await session.cancel();
  } catch (error) {
    reportFailure(error);
  }
}

function reportFailure(error: unknown) {
  toast.error(getErrorMessage(error));
}
</script>

<template>
  <div
    v-if="busy"
    :class="[
      OVERLAY_LAYER_CLASSES.dictation,
      POPOVER_SURFACE_CLASSES,
      'fixed bottom-5 left-1/2 flex max-w-md -translate-x-1/2 items-center gap-2.5 rounded-full py-1.5 pr-1.5 pl-3.5',
    ]"
    role="status"
    aria-live="polite"
  >
    <span
      v-if="session.state.value.phase === 'recording'"
      class="ui-live-breathe size-2 shrink-0 rounded-full bg-surface-danger"
      aria-hidden="true"
    />
    <div class="min-w-0">
      <div class="flex items-center gap-1.5">
        <p
          v-if="session.state.value.phase === 'recording'"
          class="truncate text-label font-medium text-fg-primary"
        >
          {{ status }}
        </p>
        <UiShimmerText v-else indicator="bars" class="text-label font-medium">
          {{ status }}
        </UiShimmerText>
        <span v-if="session.state.value.sourceApplicationName" class="truncate text-caption text-fg-tertiary">
          · {{ session.state.value.sourceApplicationName }}
        </span>
      </div>
      <p
        v-if="resourceProgress"
        data-testid="dictation-resource-progress"
        class="text-caption-sm text-fg-tertiary tabular-nums"
      >
        {{ resourceProgress }}
      </p>
    </div>
    <UiIconButton
      :label="t('common.cancel')"
      tooltip
      tooltip-side="top"
      size="sm"
      class="rounded-full"
      @click="cancel"
    >
      <X class="size-3.5" :stroke-width="1.6" />
    </UiIconButton>
  </div>

  <UiDialog
    v-model:open="isTranscriptDialogOpen"
    :title="t('dictation.result.title')"
    :description="transcriptDescription"
  >
    <textarea
      readonly
      :aria-label="t('dictation.result.title')"
      :value="session.state.value.text ?? ''"
      class="min-h-28 w-full resize-y rounded-lg border border-stroke-default bg-surface-canvas p-3 text-body leading-relaxed text-fg-primary outline-none focus-visible:border-stroke-focus"
    />
    <template #footer>
      <UiButton size="sm" variant="ghost" @click="dismiss">{{ t("common.close") }}</UiButton>
      <UiButton size="sm" variant="primary" @click="copy">{{ t("dictation.result.copy") }}</UiButton>
    </template>
  </UiDialog>
</template>

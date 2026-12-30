<script setup lang="ts">
import { CircleStop, Pause, Play } from "@lucide/vue";
import { computed, onBeforeUnmount, shallowRef, toRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { logDesktopError as logError } from "../../../../foundation/desktop/logger";
import { formatErrorDiagnostic } from "../../../../foundation/errors/error-format";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import type { PersistedAudioSpaceAsset } from "../../session/media/audio-recording";
import { useAudioRecorderController } from "../audio-recording/use-recorder-controller";
import SpaceAudioRecorderHeader from "./SpaceAudioRecorderHeader.vue";
import SpaceAudioRecorderMeter from "./SpaceAudioRecorderMeter.vue";

const open = defineModel<boolean>("open", { required: true });
const props = defineProps<{
  spaceId?: string;
  save: (asset: PersistedAudioSpaceAsset, spaceId: string) => Promise<void>;
}>();
const emit = defineEmits<{ failed: [] }>();
const { t } = useI18n();
const confirmingDiscard = shallowRef(false);
const controller = useAudioRecorderController({
  open,
  spaceId: toRef(props, "spaceId"),
  save: props.save,
  failed: () => emit("failed"),
});
const isCapturing = computed(
  () => controller.status.value === "recording" || controller.status.value === "paused",
);
const isPaused = computed(() => controller.status.value === "paused");
const isRequestingPermission = computed(() => controller.status.value === "requesting_permission");
const isSaving = computed(() => controller.status.value === "saving");
const captureProblemText = computed(() => {
  const problem = controller.captureProblem.value;
  return problem ? t(`spaces.media.recording.problems.${problem}`) : "";
});
const statusText = computed(() => {
  if (isSaving.value) return t("spaces.media.recording.saving");
  if (isRequestingPermission.value) return t("spaces.media.recording.starting");
  if (controller.captureProblem.value) return captureProblemText.value;
  return t(isPaused.value ? "spaces.media.recording.paused" : "spaces.media.recording.active");
});
let transition = Promise.resolve();
let disposed = false;
onBeforeUnmount(() => {
  disposed = true;
});
function reportLifecycleError(error: unknown) {
  void logError(`Audio recording lifecycle failed: ${formatErrorDiagnostic(error)}`);
  emit("failed");
}
function requestClose() {
  if (isCapturing.value && controller.elapsedMs.value >= 2_000 && !confirmingDiscard.value) {
    confirmingDiscard.value = true;
    return;
  }
  confirmingDiscard.value = false;
  open.value = false;
}
function switchDevice(deviceId: string) {
  confirmingDiscard.value = false;
  void controller.switchDevice(deviceId).catch(reportLifecycleError);
}
function retryStart() {
  const spaceId = props.spaceId;
  transition = transition
    .then(() => {
      if (disposed || !open.value || props.spaceId !== spaceId) return undefined;
      return controller.start().catch(reportLifecycleError);
    })
    .catch(reportLifecycleError);
}
watch(
  () => [open.value, props.spaceId] as const,
  ([isOpen, spaceId]) => {
    confirmingDiscard.value = false;
    transition = transition
      .then(async () => {
        await controller.invalidate();
        if (!disposed && isOpen && open.value && props.spaceId === spaceId) {
          return controller.start().catch(reportLifecycleError);
        }
        return undefined;
      })
      .catch(reportLifecycleError);
  },
  { immediate: true },
);
</script>

<template>
  <Transition
    enter-active-class="transition-[opacity,transform] duration-150 ease-standard motion-reduce:transition-none"
    enter-from-class="translate-y-1 opacity-0"
    leave-active-class="transition-[opacity,transform] duration-100 ease-standard motion-reduce:transition-none"
    leave-to-class="translate-y-1 opacity-0"
  >
    <section
      v-if="open"
      class="w-76 overflow-hidden rounded-md border border-stroke-default bg-surface-overlay shadow-none"
      :aria-label="t('spaces.media.recording.note')"
    >
      <SpaceAudioRecorderHeader
        :input-devices="controller.inputDevices.value"
        :selected-device-id="controller.selectedDeviceId.value"
        :is-saving="isSaving"
        @switch-device="switchDevice"
        @close="requestClose"
      />
      <div class="flex h-14 items-center px-2.5">
        <SpaceAudioRecorderMeter
          :loading="isRequestingPermission || isSaving"
          :recording="isCapturing"
          :paused="isPaused"
          :has-problem="Boolean(controller.captureProblem.value)"
          :elapsed-label="controller.elapsedLabel.value"
          :levels="controller.inputLevels.value"
          :status-text="statusText"
        />
        <div class="mx-2 h-6 w-px shrink-0 bg-stroke-divider" />
        <template v-if="isCapturing">
          <UiIconButton
            :label="isPaused ? t('common.resume') : t('common.pause')"
            size="sm"
            tooltip
            class="size-7"
            :disabled="isSaving"
            @click="controller.togglePause"
          >
            <Play v-if="isPaused" class="size-3.5" />
            <Pause v-else class="size-3.5" />
          </UiIconButton>
          <UiButton
            size="sm"
            variant="secondary"
            class="ml-1.5 px-2"
            :disabled="isSaving"
            @click="controller.stop"
          >
            <CircleStop class="size-3.5 text-fg-danger" />{{ t("spaces.media.recording.stopAndSave") }}
          </UiButton>
        </template>
        <UiButton
          v-else-if="controller.captureProblem.value"
          size="sm"
          variant="secondary"
          :disabled="
            isRequestingPermission ||
            isSaving ||
            controller.captureProblem.value === 'unsupported' ||
            !spaceId
          "
          @click="retryStart"
        >
          {{ t("common.retry") }}
        </UiButton>
      </div>
      <div
        v-if="confirmingDiscard"
        class="flex items-center justify-between gap-2 border-t border-stroke-divider bg-surface-control/70 px-2.5 py-1.5"
      >
        <span class="text-caption-sm text-fg-secondary">
          {{ t("spaces.media.recording.discard.prompt") }}
        </span>
        <div class="flex items-center gap-1">
          <UiButton size="sm" variant="ghost" @click="confirmingDiscard = false">{{
            t("spaces.media.recording.discard.keep")
          }}</UiButton>
          <UiButton size="sm" variant="danger" @click="open = false">{{
            t("spaces.media.recording.discard.confirm")
          }}</UiButton>
        </div>
      </div>
      <p
        v-if="controller.captureProblem.value === 'denied'"
        class="border-t border-stroke-divider px-2.5 py-2 text-caption-sm leading-4 text-fg-secondary"
      >
        {{ t("spaces.media.recording.microphone.settingsHint") }}
      </p>
    </section>
  </Transition>
</template>

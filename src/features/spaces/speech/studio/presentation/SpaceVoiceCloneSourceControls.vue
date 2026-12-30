<script setup lang="ts">
import { Check, Pause, Play, Scissors, SlidersHorizontal } from "@lucide/vue";
import { ToolbarButton } from "reka-ui";
import { shallowRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { toDesktopAssetUrl as convertFileSrc } from "../../../../../foundation/desktop/asset-url";
import { formatDurationMs } from "../../../../../foundation/media/format-duration";
import SpeechMediaPlayer from "../../../../../foundation/media/SpeechMediaPlayer.vue";
import VoiceCandidateOptions from "../../../../../foundation/voices/VoiceCandidateOptions.vue";
import VoiceReferenceSelection from "../../../../../foundation/voices/VoiceReferenceSelection.vue";
import UiIconButton from "../../../../../shared/ui/UiIconButton.vue";
import UiPopover from "../../../../../shared/ui/UiPopover.vue";
import UiTooltip from "../../../../../shared/ui/UiTooltip.vue";
import { CANVAS_ACTION_BUTTON_CLASSES } from "../../../canvas/host/presentation/canvas-action-classes";
import {
  NODE_ACTION_LABEL_CLASS,
  nodeActionLabelState,
} from "../../../canvas/host/presentation/selection/node-action-label";
import type { SpeakerReference } from "../speaker-references";
import type { useCanvasVoiceClone } from "./use-canvas-voice-clone";
import VoiceReferenceSpeakers from "./VoiceReferenceSpeakers.vue";

const props = defineProps<{
  form: ReturnType<typeof useCanvasVoiceClone>["form"];
  reference: ReturnType<typeof useCanvasVoiceClone>["reference"];
  speakers: readonly SpeakerReference[];
  compact: boolean;
}>();
const emit = defineEmits<{
  playbackError: [message: string | undefined];
  selectSpeaker: [speaker: SpeakerReference];
}>();
const openPopover = defineModel<"range" | "options" | undefined>("openPopover", { required: true });
const { t } = useI18n();
const player = useTemplateRef("player");
const playing = shallowRef(false);
function setPopover(popover: "range" | "options", open: boolean) {
  openPopover.value = open ? popover : openPopover.value === popover ? undefined : openPopover.value;
}
watch([() => props.reference.start, () => props.reference.end], () => player.value?.pause());
watch([() => props.form.busy, () => props.form.preparingReference], ([busy, preparing]) => {
  if (busy || preparing) player.value?.pause();
});
function auditionSelection() {
  if (playing.value) player.value?.pause();
  else void player.value?.seekTo(Number(props.reference.start) * 1000, Number(props.reference.end) * 1000);
}
</script>

<template>
  <UiPopover
    :open="openPopover === 'options'"
    class="w-80 p-3"
    align="start"
    force-mount
    @update:open="setPopover('options', $event)"
  >
    <template #trigger
      ><ToolbarButton as-child
        ><UiTooltip :text="t('spaces.speech.voice.options')" side="top" :disabled="openPopover === 'options'"
          ><button
            type="button"
            :class="CANVAS_ACTION_BUTTON_CLASSES"
            :aria-label="t('spaces.speech.voice.options')"
            :disabled="form.busy || form.preparingReference"
          >
            <SlidersHorizontal class="size-4.5" :stroke-width="1.6" /></button></UiTooltip></ToolbarButton
    ></template>
    <VoiceCandidateOptions
      v-model:mode="form.mode"
      v-model:model="form.model"
      v-model:initial-model="form.initialModel"
      v-model:available="form.modelAvailable"
      v-model:reference-transcript="form.referenceTranscript"
      v-model:reference-duration="form.referenceDuration"
      v-model:language="form.language"
      v-model:isolate-voice="form.isolateVoice"
      fixed-source
      :disabled="form.busy || form.preparingReference"
      :modes="form.modes"
      :languages="form.languages"
    />
  </UiPopover>
  <UiPopover
    :open="openPopover === 'range'"
    align="start"
    class="w-72 space-y-3 p-3"
    @update:open="setPopover('range', $event)"
  >
    <template #trigger
      ><ToolbarButton as-child
        ><button
          type="button"
          :class="CANVAS_ACTION_BUTTON_CLASSES"
          :disabled="form.busy || form.preparingReference"
          :aria-label="t('spaces.speech.reference.title')"
          :title="t('spaces.speech.reference.title')"
        >
          <component :is="form.reference ? Check : Scissors" class="size-4.5" :stroke-width="1.6" /><span
            class="tabular-nums"
            :class="[NODE_ACTION_LABEL_CLASS, nodeActionLabelState(compact ? 'compact' : 'expanded')]"
            >{{ formatDurationMs(Number(reference.start) * 1000) }}–{{
              formatDurationMs(Number(reference.end) * 1000)
            }}</span
          >
        </button></ToolbarButton
      ></template
    >
    <VoiceReferenceSpeakers
      v-if="speakers.length"
      :speakers="speakers"
      :start="reference.start"
      :end="reference.end"
      :disabled="form.busy || form.preparingReference || reference.durationMs === undefined"
      @select="emit('selectSpeaker', $event)"
    />
    <VoiceReferenceSelection
      v-model:start="reference.start"
      v-model:end="reference.end"
      :duration-ms="reference.durationMs"
      :max-seconds="reference.maxSeconds"
      :disabled="form.busy || form.preparingReference"
      :valid="reference.selectionValid"
    />
  </UiPopover>
  <ToolbarButton as-child
    ><UiIconButton
      :label="playing ? t('common.pause') : t('spaces.speech.reference.play')"
      size="md"
      tooltip
      :disabled="!reference.selectionValid || form.busy"
      @click="auditionSelection"
      ><Pause v-if="playing" class="size-4.5" /><Play v-else class="size-4.5" /></UiIconButton
  ></ToolbarButton>
  <SpeechMediaPlayer
    v-if="reference.path"
    :key="reference.sourceVersion"
    ref="player"
    class="hidden"
    kind="audio"
    :show-controls="false"
    :source="convertFileSrc(reference.path)"
    @loaded="reference.selectionLoaded"
    @error="emit('playbackError', $event)"
    @play="playing = true"
    @pause="playing = false"
    @ended="playing = false"
  />
</template>

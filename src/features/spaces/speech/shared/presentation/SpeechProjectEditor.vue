<script setup lang="ts">
import { computed, shallowRef, useTemplateRef, type CSSProperties, type DeepReadonly } from "vue";
import { useI18n } from "vue-i18n";

import SpeechMediaPlayer from "../../../../../foundation/media/SpeechMediaPlayer.vue";
import type { SaveSpeechProjectRevisionRequest } from "../../../../../shared/contracts/generated/spaces/SaveSpeechProjectRevisionRequest";
import type { SpeechAudioOutput } from "../../../../../shared/contracts/generated/spaces/SpeechAudioOutput";
import type { SpeechGenerationProgress } from "../../../../../shared/contracts/generated/spaces/SpeechGenerationProgress";
import type { SpeechProjectSnapshot } from "../../../../../shared/contracts/generated/spaces/SpeechProjectSnapshot";
import type { VoiceLibraryRevision } from "../../../../../shared/contracts/generated/spaces/VoiceLibraryRevision";
import UiProgress from "../../../../../shared/ui/UiProgress.vue";
import UiScrollArea from "../../../../../shared/ui/UiScrollArea.vue";
import type { SpaceCanvasNode } from "../../../model/nodes/canvas-node";
import AudiobookScriptEditor from "../../audiobook/presentation/AudiobookScriptEditor.vue";
import ShortDubbingEditor from "../../video-dubbing/presentation/ShortDubbingEditor.vue";
import VideoDeliveryExport from "../../video-dubbing/presentation/VideoDeliveryExport.vue";
import VideoDubbingEditor from "../../video-dubbing/presentation/VideoDubbingEditor.vue";
import { narrationText } from "../narration-text";
import type { SpeechDraftRevisionInput, SpeechEditorEmits } from "./speech-editor-contract";
import SpeechProjectActions from "./SpeechProjectActions.vue";
import SpeechSettingsDisclosure from "./SpeechSettingsDisclosure.vue";
import SpeechSignalInspection from "./SpeechSignalInspection.vue";
import SpeechVoiceAvailability from "./SpeechVoiceAvailability.vue";
import { useSpeechEditorViewport } from "./use-speech-editor-viewport";

const props = defineProps<{
  sourceNode: SpaceCanvasNode;
  project: DeepReadonly<SpeechProjectSnapshot>;
  voices: readonly VoiceLibraryRevision[];
  preview?: (SpeechAudioOutput & { source: string }) | undefined;
  output?: SpeechAudioOutput | undefined;
  progress?: SpeechGenerationProgress | undefined;
  /** An audition this editor is running: it is reported and cancelled here. */
  previewing: boolean;
  /** A Run the Task Center is carrying: it is reported and cancelled there. */
  generating: boolean;
  submitting: boolean;
  saving: boolean;
  cancelling: boolean;
  previewListening: boolean;
  /** Persists a draft as a new revision, for operations that run on a saved script. */
  save: (input: Omit<SaveSpeechProjectRevisionRequest, "projectId" | "expectedRevision">) => Promise<boolean>;
}>();
const emit = defineEmits<
  SpeechEditorEmits & {
    generate: [input?: SpeechDraftRevisionInput];
    cancel: [];
    stopListening: [];
  }
>();
const { t } = useI18n();
const scrollerRef = useTemplateRef("scrollerRef");
useSpeechEditorViewport(scrollerRef);
const isDirty = shallowRef(false);
const draftInput = shallowRef<SpeechDraftRevisionInput>();
const isOperationBusy = shallowRef(false);
const hasVideoBackground = computed(
  () =>
    props.project.project.projectType === "video_dubbing" &&
    "background" in props.project.revision.outputConfig &&
    Boolean(props.project.revision.outputConfig.background),
);
const editorDisabled = computed(
  () => props.previewing || props.generating || props.saving || props.submitting || isOperationBusy.value,
);
const canGenerate = computed(
  () =>
    !editorDisabled.value &&
    (Boolean(draftInput.value) || (!isDirty.value && props.project.segments.length > 0)),
);
const hasStatusDock = computed(
  () => props.previewing || props.generating || (Boolean(props.preview) && !isDirty.value),
);
const scrollMaxHeightStyle = computed<CSSProperties>(() => ({
  maxHeight: hasStatusDock.value
    ? "min(19rem, calc(var(--speech-scroll-max-h, 23rem) - 3.5rem))"
    : "min(23rem, var(--speech-scroll-max-h, 23rem))",
}));

function stageLabel(stage: SpeechGenerationProgress["stage"]) {
  if (stage === "preparing") return t("spaces.speech.project.stages.preparing");
  if (stage === "synthesizing") return t("spaces.speech.project.stages.synthesizing");
  if (stage === "rendering") return t("spaces.speech.project.stages.rendering");
  return t("spaces.speech.project.stages.done");
}

/** Commits what the editor is showing, so an operation can work on a saved revision. */
async function saveDraft() {
  const input = draftInput.value;
  if (!input) return !isDirty.value;
  return await props.save(input);
}

function updateDraft(value: boolean, input?: SpeechDraftRevisionInput) {
  isDirty.value = value;
  draftInput.value = input;
  emit("draftState", value, input);
}

function submitOnShortcut(event: KeyboardEvent) {
  if (!(event.metaKey || event.ctrlKey) || event.key !== "Enter" || !canGenerate.value) return;
  event.preventDefault();
  emit("generate", draftInput.value);
}
</script>

<template>
  <section class="flex min-h-0 flex-1 flex-col" @keydown="submitOnShortcut">
    <UiScrollArea
      ref="scrollerRef"
      class="min-h-0 flex-1"
      :style="scrollMaxHeightStyle"
      :viewport-style="scrollMaxHeightStyle"
    >
      <div class="space-y-3 p-3">
        <SpeechVoiceAvailability :voices="voices" />
        <ShortDubbingEditor
          v-if="project.project.projectType === 'short_dubbing'"
          :project="project"
          :source-text="narrationText(sourceNode)"
          :voices="voices"
          :disabled="editorDisabled"
          @busy="isOperationBusy = $event"
          @draft-state="updateDraft"
          @preview="(...args) => emit('preview', ...args)"
        />
        <AudiobookScriptEditor
          v-else-if="project.project.projectType === 'audiobook'"
          :project="project"
          :source-node="sourceNode"
          @busy="isOperationBusy = $event"
          :voices="voices"
          :disabled="editorDisabled"
          @draft-state="updateDraft"
          @preview="(...args) => emit('preview', ...args)"
        />
        <VideoDubbingEditor
          v-else-if="project.project.projectType === 'video_dubbing'"
          :project="project"
          :voices="voices"
          :save="saveDraft"
          :disabled="editorDisabled"
          @draft-state="updateDraft"
          @preview="(...args) => emit('preview', ...args)"
          @busy="isOperationBusy = $event"
        />
        <SpeechSettingsDisclosure
          v-if="project.project.projectType === 'video_dubbing' && project.segments.length && !isDirty"
          :title="t('spaces.speech.videoDubbing.delivery')"
        >
          <VideoDeliveryExport
            :project-id="project.project.id"
            :revision-id="project.revision.id"
            :title="project.project.title"
            :generated="Boolean(output)"
            :has-background="hasVideoBackground"
          />
        </SpeechSettingsDisclosure>
        <SpeechSettingsDisclosure v-if="output && !isDirty" :title="t('spaces.speech.signal.inspect')">
          <SpeechSignalInspection :project-id="project.project.id" :revision-id="project.revision.id" />
        </SpeechSettingsDisclosure>
      </div>
    </UiScrollArea>
    <div v-if="hasStatusDock" class="shrink-0 space-y-2 border-t border-stroke-divider px-3 py-2">
      <div v-if="previewing || generating" class="space-y-1.5" role="status">
        <div class="flex items-center justify-between gap-2 text-caption-sm text-fg-secondary tabular-nums">
          <span>{{
            generating
              ? t("spaces.speech.project.generatingInTasks")
              : progress
                ? stageLabel(progress.stage)
                : t("spaces.speech.preview.preparing")
          }}</span>
          <span v-if="!generating && progress" class="text-fg-tertiary">
            {{ progress.completed }}/{{ progress.total }}
          </span>
        </div>
        <UiProgress
          :value="generating || !progress ? null : progress.completed"
          :max="progress ? Math.max(progress.total, 1) : 100"
        />
      </div>
      <SpeechMediaPlayer
        v-if="preview && !isDirty"
        kind="audio"
        :source="preview.source"
        @play="emit('stopListening')"
      />
    </div>
    <SpeechProjectActions
      :can-generate="canGenerate"
      :project-type="project.project.projectType"
      :is-previewing="previewing"
      :is-generating="generating"
      :is-submitting="submitting"
      :is-saving="saving"
      :is-cancelling="cancelling"
      :is-preview-listening="previewListening"
      @generate="emit('generate', draftInput)"
      @cancel="emit('cancel')"
      @stop-listening="emit('stopListening')"
    />
  </section>
</template>

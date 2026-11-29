<script setup lang="ts">
import { ArrowUp, MousePointerClick, Plus, Upload } from "@lucide/vue";
import { useTextareaAutosize } from "@vueuse/core";
import { computed, onMounted } from "vue";
import { useI18n } from "vue-i18n";

import AiExecutionTargetField from "../../../../../foundation/ai/AiExecutionTargetField.vue";
import AiReadinessNotice from "../../../../../foundation/ai/AiReadinessNotice.vue";
import { isComposing } from "../../../../../foundation/dom/composition";
import UiButton from "../../../../../shared/ui/UiButton.vue";
import UiDropdownMenu from "../../../../../shared/ui/UiDropdownMenu.vue";
import UiIconButton from "../../../../../shared/ui/UiIconButton.vue";
import { usePickerImport } from "../../../assets/use-picker-import";
import { useNodeOperationGate } from "../../../canvas/use-node-operation-gate";
import { canGenerate, generatorFrame, uploadPosition, type CanvasGenerator } from "../canvas-generator";
import { GENERATOR_KINDS } from "../generator-kinds";
import { useCanvasGeneratorStore } from "../generator-store";
import SpaceCanvasGeneratorReferences from "./SpaceCanvasGeneratorReferences.vue";
import SpaceCanvasGeneratorShape from "./SpaceCanvasGeneratorShape.vue";
import { useGeneratorExecution } from "./use-generator-execution";

/**
 * What a generator is asked, written beneath its frame: what it makes from, the prompt, the
 * output's shape, and who makes it. It stays screen-sized under the frame at any zoom.
 */
const props = defineProps<{ generator: CanvasGenerator; refused: string | undefined }>();
const { t } = useI18n();
const store = useCanvasGeneratorStore();
const operations = useNodeOperationGate();
const importFromPicker = usePickerImport();
const { textarea } = useTextareaAutosize();


const kind = computed(() => GENERATOR_KINDS[props.generator.kind]);
const imageReferenceCount = computed(
  () => references.value.filter((reference) => reference.kind === "image").length,
);
const frame = computed(() => generatorFrame(props.generator));
const prompt = computed({
  get: () => props.generator.prompt,
  set: (value: string) => store.update(props.generator.id, { prompt: value }),
});
const target = computed({
  get: () => props.generator.target,
  set: (value) => store.update(props.generator.id, { target: value }),
});
const {
  references,
  sources,
  preparing,
  unreadable,
  imageSpec,
  videoSpec,
  videoInputModes,
  readiness,
  blocked,
  ready,
} = useGeneratorExecution(() => props.generator, () => target.value, () => prompt.value);

async function upload() {
  if (!operations.allows("create")) return;
  const { id } = props.generator;
  const nodes = await importFromPicker({ position: uploadPosition(props.generator), reveal: false });
  store.addReferences(
    id,
    nodes.map((node) => node.id),
  );
}

function submit(event?: KeyboardEvent) {
  if (event && isComposing(event)) return;
  event?.preventDefault();
  if (ready.value && sources.value) void store.generate(props.generator.id, sources.value);
}

onMounted(() => {
  if (store.takePromptFocus(props.generator.id)) textarea.value?.focus({ preventScroll: true });
});
</script>

<template>
  <div
    data-canvas-generator
    class="generator-composer pointer-events-auto absolute"
    :style="{ left: `${frame.x + frame.width / 2}px`, top: `${frame.y + frame.height}px` }"
  >
    <div
      class="w-[30rem] overflow-hidden rounded-panel border bg-surface-raised shadow-popover transition-colors"
      :class="
        store.picking ? 'border-stroke-accent' : 'border-stroke-default focus-within:border-stroke-focus'
      "
    >
      <div
        v-if="store.picking"
        class="flex h-9 items-center gap-2 border-b border-stroke-accent bg-surface-accent-subtle pr-1.5 pl-3 text-caption"
        role="status"
      >
        <MousePointerClick class="size-3.5 shrink-0 text-fg-accent" :stroke-width="1.8" />
        <span class="min-w-0 flex-1 truncate" :class="refused ? 'text-fg-warning' : 'text-fg-accent'">
          {{
            refused
              ? t("spaces.creation.generator.references.refused", { title: refused })
              : t("spaces.creation.generator.references.picking")
          }}
        </span>
        <UiButton size="sm" variant="ghost" @click="store.stopPicking()">
          {{ t("spaces.creation.generator.references.done") }}
        </UiButton>
      </div>
      <SpaceCanvasGeneratorReferences
        v-if="references.length"
        :generator-id="generator.id"
        :references="references"
        :video-input-mode="generator.kind === 'video' ? generator.videoInputMode : undefined"
      />
      <textarea
        ref="textarea"
        v-model="prompt"
        rows="2"
        class="block max-h-48 min-h-16 w-full resize-none overflow-y-auto border-0 bg-transparent px-3.5 pt-3 pb-1 text-body text-fg-primary outline-none placeholder:text-fg-tertiary"
        :aria-label="t(`spaces.creation.generator.placeholder.${generator.kind}`)"
        :placeholder="t(`spaces.creation.generator.placeholder.${generator.kind}`)"
        @focus="store.stopPicking()"
        @keydown.enter.exact="submit"
        @keydown.escape="store.deactivate()"
      />
      <div class="flex min-w-0 items-center gap-1 px-2 pb-2">
        <UiDropdownMenu :items="referenceMenu" side="top" align="start" :side-offset="6">
          <template #trigger>
            <UiIconButton
              :label="t('spaces.creation.generator.references.add')"
              :title="t('spaces.creation.generator.references.add')"
              size="sm"
            >
              <Plus class="size-4" :stroke-width="1.8" />
            </UiIconButton>
          </template>
        </UiDropdownMenu>
        <SpaceCanvasGeneratorShape
          :generator="generator"
          :image-spec="imageSpec"
          :image-reference-count="imageReferenceCount"
          :video-spec="videoSpec"
          :video-input-modes="videoInputModes"
        />
        <AiExecutionTargetField
          v-model="target"
          :purpose="kind.purpose"
          compact
          class="ml-auto max-w-56 min-w-0"
        />
        <UiIconButton
          :label="blocked ? t(blocked) : t('spaces.creation.generator.generate')"
          tooltip
          size="sm"
          tone="primary"
          :disabled="!ready"
          @click="submit()"
        >
          <ArrowUp class="size-4" :stroke-width="2.25" />
        </UiIconButton>
      </div>
      <AiReadinessNotice :readiness="readiness" class="px-3.5 pb-2.5" />
    </div>
  </div>
</template>

<style scoped>
/* Screen-sized beneath the frame: centred on it, a fixed gap below, whatever the zoom. */
.generator-composer {
  transform-origin: 0 0;
  transform: scale(calc(1 / var(--canvas-zoom))) translate(-50%, 12px);
}
</style>

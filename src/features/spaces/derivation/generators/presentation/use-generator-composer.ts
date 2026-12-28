import { MousePointerClick, Upload } from "@lucide/vue";
import { computed, type ComputedRef } from "vue";
import { useI18n } from "vue-i18n";

import { canStartWith } from "../../../../../foundation/ai/ai-readiness";
import { estimateMediaCredits } from "../../../../../foundation/ai/model-credit-pricing";
import { useAiReadiness } from "../../../../../foundation/ai/use-ai-readiness";
import type { VideoInputMode } from "../../../../../shared/contracts/generated/ai/VideoInputMode";
import { MAX_CREATION_SOURCES } from "../../../actions/catalog/creation-source";
import { useNodeOperationGate } from "../../../canvas/host/use-node-operation-gate";
import { usePickerImport } from "../../../session/import/use-picker-import";
import { canGenerate, generatorFrame, uploadPosition, type CanvasGenerator } from "../canvas-generator";
import { GENERATOR_KINDS } from "../generator-kinds";
import type { MovedGeneratorChoice } from "../generator-request-fit";
import { modeAcceptsPictures, pictureBudget, referenceCapacity } from "../generator-spec";
import { useCanvasGeneratorStore } from "../generator-store";
import { useGeneratorSpecFit } from "./use-generator-spec-fit";
import { referenceSlots, useReferenceReadings } from "./use-reference-readings";

const CHOICE_LABELS: Record<MovedGeneratorChoice, string> = {
  inputMode: "spaces.creation.generator.adjustedChoices.inputMode",
  aspectRatio: "spaces.creation.generator.adjustedChoices.aspectRatio",
  durationSeconds: "spaces.creation.generator.adjustedChoices.durationSeconds",
  resolution: "spaces.creation.generator.adjustedChoices.resolution",
  quality: "spaces.creation.generator.adjustedChoices.quality",
  audio: "spaces.creation.generator.adjustedChoices.audio",
};

/** What the attached pictures are asked for, per visual mode, when they are not what that mode carries. */
const PICTURE_REQUIREMENTS: Partial<Record<VideoInputMode, string>> = {
  "image-to-video": "spaces.creation.generator.references.blocked.onePicture",
  "first-last-frame": "spaces.creation.generator.references.blocked.twoPictures",
  "reference-images": "spaces.creation.generator.references.blocked.pictureRange",
};

function effectiveVideoAudio(
  generator: Pick<CanvasGenerator, "kind" | "audio">,
  audioMode: "optional" | "always" | "none" | undefined,
  defaultAudio: boolean | undefined,
): boolean | undefined {
  if (generator.kind !== "video") return undefined;
  if (audioMode === "optional") return generator.audio ?? defaultAudio ?? true;
  if (audioMode === "always") return true;
  if (audioMode === "none") return false;
  return undefined;
}

export function useGeneratorComposer(generator: ComputedRef<CanvasGenerator>) {
  const { t, locale } = useI18n();
  const store = useCanvasGeneratorStore();
  const operations = useNodeOperationGate();
  const importFromPicker = usePickerImport();
  const { references, sources, preparing, unreadable, pictures } = useReferenceReadings(
    () => generator.value,
  );
  const { spec, published, moved } = useGeneratorSpecFit(() => generator.value, pictures);

  /** Live Knovum Cloud credit estimate; always undefined for BYOK models and Desktop Agents. */
  const estimatedCredits = computed(() => {
    if (generator.value.kind === "document") return undefined;
    return estimateMediaCredits(published.value?.pricing, {
      resolution: generator.value.resolution ?? spec.value.defaultResolution,
      quality: generator.value.quality ?? spec.value.defaultQuality,
      durationSeconds: generator.value.kind === "video" ? generator.value.durationSeconds : undefined,
      audio: effectiveVideoAudio(generator.value, spec.value.audioMode, spec.value.defaultAudio),
    });
  });

  const kind = computed(() => GENERATOR_KINDS[generator.value.kind]);
  const frame = computed(() => generatorFrame(generator.value));
  const prompt = computed({
    get: () => generator.value.prompt,
    set: (value: string) => store.update(generator.value.id, { prompt: value }),
  });
  const target = computed({
    get: () => generator.value.target,
    set: (value) => store.update(generator.value.id, { target: value }),
  });
  const readiness = useAiReadiness(() => [
    { kind: "routed", purpose: kind.value.purpose, target: target.value },
  ]);
  const slots = computed(() => referenceSlots(references.value, generator.value.inputMode));
  /** A model that reads no pictures is offered no way to attach one. */
  const canAttach = computed(() => referenceCapacity(generator.value.kind, spec.value) > 0);
  /** How many references the composer takes: the model's own pixel budget where all pictures are sent directly. */
  const referenceLimit = computed(() => {
    const pixelBound =
      spec.value.maxReferenceImages > 0 &&
      (generator.value.kind === "image" ||
        (generator.value.kind === "video" && generator.value.inputMode === "reference-images"));
    return pixelBound ? Math.min(MAX_CREATION_SOURCES, spec.value.maxReferenceImages) : MAX_CREATION_SOURCES;
  });

  async function upload() {
    if (!operations.allows("create") || !canAttach.value) return;
    const { id } = generator.value;
    const nodes = await importFromPicker({ position: uploadPosition(generator.value), reveal: false });
    store.addReferences(
      id,
      nodes.map((node) => node.id),
      referenceLimit.value,
    );
  }

  const referenceMenu = computed(() => [
    {
      id: "canvas",
      label: t("spaces.creation.generator.references.fromCanvas"),
      icon: MousePointerClick,
      onSelect: () => store.startPicking(),
    },
    {
      id: "upload",
      label: t("spaces.creation.generator.references.upload"),
      icon: Upload,
      onSelect: () => void upload(),
    },
  ]);

  /** What the executor change had to move, said where the person can see it. */
  const adjusted = computed(() => {
    if (moved.value.length === 0) return undefined;
    const choices = moved.value.map((choice) => t(CHOICE_LABELS[choice]));
    const listed = new Intl.ListFormat(locale.value, { type: "conjunction" }).format(choices);
    return t("spaces.creation.generator.adjusted", { choices: listed });
  });

  /** Why the attached pictures are not what the executor reads, when they are not. */
  const notice = computed(() => {
    if (generator.value.kind === "image") {
      return spec.value.maxReferenceImages > 0 && pictures.value > spec.value.maxReferenceImages
        ? t("spaces.creation.generator.references.blocked.pictureLimit", {
            count: spec.value.maxReferenceImages,
          })
        : undefined;
    }
    if (generator.value.kind !== "video") return undefined;
    const mode = generator.value.inputMode;
    if (modeAcceptsPictures(mode, spec.value, pictures.value)) return undefined;
    const requirement = PICTURE_REQUIREMENTS[mode];
    if (!requirement) return undefined;
    return mode === "reference-images"
      ? t(requirement, { count: pictureBudget(mode, spec.value) })
      : t(requirement);
  });

  /** Every reason Generate is waiting, including the ones a chip already shows in place. */
  const blocked = computed(() => {
    if (preparing.value) return t("spaces.creation.generator.references.blocked.preparing");
    if (unreadable.value) return t("spaces.creation.generator.references.blocked.unreadable");
    if (notice.value) return notice.value;
    if (!target.value || !canStartWith(readiness.value))
      return t("spaces.creation.generator.blocked.noTarget");
    return prompt.value.trim() ? undefined : t("spaces.creation.generator.blocked.emptyPrompt");
  });

  const ready = computed(
    () =>
      canGenerate(generator.value) &&
      canStartWith(readiness.value) &&
      sources.value !== undefined &&
      notice.value === undefined &&
      operations.allows("derive"),
  );

  function submitGeneration() {
    if (ready.value && sources.value) void store.generate(generator.value.id, sources.value);
  }

  const hasParameterControls = computed(() => {
    if (generator.value.kind === "document") return true;
    const current = spec.value;
    return (
      current.inputModes.length > 0 ||
      current.aspectRatios.length > 1 ||
      current.resolutions.length > 1 ||
      current.qualities.length > 1 ||
      current.durationsSeconds.length > 1 ||
      current.audioMode === "optional"
    );
  });

  return {
    kind,
    frame,
    prompt,
    target,
    readiness,
    slots,
    canAttach,
    referenceMenu,
    adjusted,
    notice,
    blocked,
    ready,
    hasParameterControls,
    estimatedCredits,
    submitGeneration,
  };
}

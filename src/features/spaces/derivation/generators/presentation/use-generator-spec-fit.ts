import { computed, shallowRef, toValue, watch, type MaybeRefOrGetter } from "vue";

import type { CanvasGenerator } from "../canvas-generator";
import type { GeneratorRequest } from "../generator-kinds";
import { fitGeneratorRequest, type MovedGeneratorChoice } from "../generator-request-fit";
import { useCanvasGeneratorStore } from "../generator-store";
import { useGeneratorSpec } from "./use-generator-spec";

type FittedGeneratorChoices = Pick<
  GeneratorRequest,
  "inputMode" | "aspectRatio" | "durationSeconds" | "resolution" | "quality" | "audio"
>;

function pickChoices(source: FittedGeneratorChoices): FittedGeneratorChoices {
  return {
    inputMode: source.inputMode,
    aspectRatio: source.aspectRatio,
    durationSeconds: source.durationSeconds,
    resolution: source.resolution,
    quality: source.quality,
    audio: source.audio,
  };
}

function choicesChanged(before: FittedGeneratorChoices, after: FittedGeneratorChoices): boolean {
  return (
    before.inputMode !== after.inputMode ||
    before.aspectRatio !== after.aspectRatio ||
    before.durationSeconds !== after.durationSeconds ||
    before.resolution !== after.resolution ||
    before.quality !== after.quality ||
    before.audio !== after.audio
  );
}

/**
 * Keeping a generator's request inside what its executor publishes. Choosing another model can
 * leave behind a mode, frame, resolution, quality, audio or length the new one does not have; the
 * nearest published value the attached pictures still satisfy takes its place, the pictures
 * themselves are kept, and `moved` names which choices travelled so the composer says so instead of
 * changing quietly.
 *
 * The notice is about that change of executor, not a standing comment on the request, so a choice
 * the person then makes themselves clears it.
 */
export function useGeneratorSpecFit(
  generator: MaybeRefOrGetter<CanvasGenerator>,
  pictures: MaybeRefOrGetter<number>,
) {
  const store = useCanvasGeneratorStore();
  const { spec, published } = useGeneratorSpec(generator);
  const moved = shallowRef<readonly MovedGeneratorChoice[]>([]);
  /** The choices the fit last wrote, so its own write is not mistaken for the person's. */
  let fitted: FittedGeneratorChoices | undefined;

  watch(
    [published, () => toValue(generator).target?.type],
    ([described]) => {
      const current = toValue(generator);
      if (!described) {
        moved.value = [];
        if (
          current.resolution !== undefined ||
          current.quality !== undefined ||
          current.audio !== undefined
        ) {
          fitted = {
            ...pickChoices(current),
            resolution: undefined,
            quality: undefined,
            audio: undefined,
          };
          store.update(current.id, { resolution: undefined, quality: undefined, audio: undefined });
        }
        return;
      }
      const fit = fitGeneratorRequest(current, spec.value, toValue(pictures));
      const patch = pickChoices(fit.request);
      fitted = patch;
      moved.value = fit.moved;
      if (choicesChanged(current, patch)) store.update(current.id, patch);
    },
    // A spec the catalog already answered with is there on the first pass, and still has to fit.
    { immediate: true },
  );

  watch(
    computed<FittedGeneratorChoices>(() => pickChoices(toValue(generator))),
    (next) => {
      if (!fitted || choicesChanged(fitted, next)) moved.value = [];
    },
  );

  return { spec, published, moved };
}

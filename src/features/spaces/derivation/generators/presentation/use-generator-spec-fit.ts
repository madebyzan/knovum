import { computed, shallowRef, toValue, watch, type MaybeRefOrGetter } from "vue";

import type { CanvasGenerator } from "../canvas-generator";
import type { GeneratorRequest } from "../generator-kinds";
import { fitGeneratorRequest, type MovedGeneratorChoice } from "../generator-request-fit";
import { useCanvasGeneratorStore } from "../generator-store";
import { useGeneratorSpec } from "./use-generator-spec";

/**
 * Keeping a generator's request inside what its executor publishes. Choosing another model can
 * leave behind a mode, frame or length the new one does not have; the nearest published value the
 * attached pictures still satisfy takes its place, the pictures themselves are kept, and `moved`
 * names which choices travelled so the composer says so instead of changing quietly.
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
  let fitted: GeneratorRequest | undefined;

  watch(
    published,
    (described) => {
      if (!described) return;
      const current = toValue(generator);
      const fit = fitGeneratorRequest(current, spec.value, toValue(pictures));
      fitted = fit.request;
      moved.value = fit.moved;
      if (fit.moved.length > 0) store.update(current.id, fit.request);
    },
    // A spec the catalog already answered with is there on the first pass, and still has to fit.
    { immediate: true },
  );

  watch(
    computed(() => {
      const { inputMode, aspectRatio, durationSeconds } = toValue(generator);
      return [inputMode, aspectRatio, durationSeconds] as const;
    }),
    ([inputMode, aspectRatio, durationSeconds]) => {
      const own =
        fitted?.inputMode === inputMode &&
        fitted?.aspectRatio === aspectRatio &&
        fitted?.durationSeconds === durationSeconds;
      if (!own) moved.value = [];
    },
  );

  return { spec, moved };
}

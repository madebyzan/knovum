import { createGlobalState, useEventListener } from "@vueuse/core";
import { computed, shallowRef, watch } from "vue";

import type { StrictOmit } from "../../../../../../shared/contracts/strict-omit";
import type { TiptapJsonNode } from "../../../../model/tiptap-document";

interface TextMeasurementInput {
  content: TiptapJsonNode;
  widthPx: number;
  fontSizePx: number;
  scale: number;
  alignment: string;
}
interface Measurement extends StrictOmit<TextMeasurementInput, "content"> {
  fontEpoch: number;
  height: number;
}
const measurementByContent = new WeakMap<TiptapJsonNode, Measurement>();
const useFontEpoch = createGlobalState(() => {
  const epoch = shallowRef(0);
  useEventListener(document.fonts, "loadingdone", () => epoch.value++);
  return epoch;
});

export function useCanvasTextMeasurement(input: () => TextMeasurementInput) {
  const fontEpoch = useFontEpoch();
  const cachedHeight = shallowRef<number>();
  watch(
    () => ({ ...input(), fontEpoch: fontEpoch.value }),
    (current) => {
      const cached = measurementByContent.get(current.content);
      cachedHeight.value = cached && sameMeasurementInput(cached, current) ? cached.height : undefined;
    },
    { immediate: true },
  );
  return {
    cachedHeight,
    required: computed(() => cachedHeight.value === undefined),
    record(height: number) {
      const { content, ...current } = input();
      measurementByContent.set(content, { ...current, fontEpoch: fontEpoch.value, height });
      cachedHeight.value = height;
    },
  };
}

function sameMeasurementInput(a: Measurement, b: StrictOmit<Measurement, "height">) {
  return (
    a.widthPx === b.widthPx &&
    a.fontSizePx === b.fontSizePx &&
    a.scale === b.scale &&
    a.alignment === b.alignment &&
    a.fontEpoch === b.fontEpoch
  );
}

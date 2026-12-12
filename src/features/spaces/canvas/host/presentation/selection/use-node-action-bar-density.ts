import { useElementSize } from "@vueuse/core";
import { computed, shallowRef, toValue, watch, watchPostEffect, type MaybeRefOrGetter } from "vue";

import { useSurfaceTriggerOpen } from "../use-surface-trigger-open";

export function useNodeActionBarDensity(
  bar: MaybeRefOrGetter<HTMLElement | null>,
  availableWidth: MaybeRefOrGetter<number>,
  contentIdentity: MaybeRefOrGetter<string>,
) {
  const { width } = useElementSize(bar);
  const transientOpen = useSurfaceTriggerOpen(bar);
  const expandedWidth = shallowRef(0);
  const compactWidth = shallowRef(0);
  const frozen = shallowRef<{ compact: boolean; minimal: boolean }>();
  const ready = computed(() => expandedWidth.value > 0);
  const compact = computed(
    () =>
      frozen.value?.compact ??
      (expandedWidth.value > 0 && expandedWidth.value + 16 > toValue(availableWidth)),
  );
  const minimal = computed(
    () => frozen.value?.minimal ?? (compact.value && compactWidth.value > toValue(availableWidth)),
  );

  watch(
    transientOpen,
    (open) => {
      frozen.value = open ? { compact: compact.value, minimal: minimal.value } : undefined;
    },
    { flush: "sync" },
  );

  watch(
    () => toValue(contentIdentity),
    () => {
      expandedWidth.value = 0;
      compactWidth.value = 0;
      frozen.value = undefined;
    },
    { flush: "sync" },
  );
  watchPostEffect(() => {
    if (width.value <= 0) return;
    const measured = toValue(bar)?.firstElementChild?.scrollWidth ?? width.value;
    if (compact.value) {
      if (!minimal.value) compactWidth.value = Math.max(compactWidth.value, measured);
    } else if (measured > 0) expandedWidth.value = Math.max(expandedWidth.value, measured);
  });

  return { compact, minimal, ready };
}

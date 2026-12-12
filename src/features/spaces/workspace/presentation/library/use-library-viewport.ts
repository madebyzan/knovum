import { defaultRangeExtractor, useVirtualizer } from "@tanstack/vue-virtual";
import { useElementSize } from "@vueuse/core";
import { clamp, union } from "es-toolkit";
import { computed, nextTick, shallowRef, toValue, watch, type MaybeRefOrGetter } from "vue";

import type { Space } from "../../../model/space";

interface LibraryViewportOptions {
  spaces: MaybeRefOrGetter<readonly Space[]>;
  layout: MaybeRefOrGetter<"grid" | "list">;
  root: MaybeRefOrGetter<HTMLElement | null>;
  host: MaybeRefOrGetter<HTMLElement | null>;
  scroll: () => HTMLElement | undefined;
  editingId: MaybeRefOrGetter<string | undefined>;
}

export function useLibraryViewport(options: LibraryViewportOptions) {
  const { width } = useElementSize(options.root);
  const columns = computed(() =>
    toValue(options.layout) === "list" ? 1 : Math.max(1, Math.floor((width.value + 20) / 230)),
  );
  const margin = computed(() => toValue(options.host)?.offsetTop ?? 0);
  const focused = shallowRef<string>();
  const focusedId = computed(() => {
    const spaces = toValue(options.spaces);
    return spaces.some(({ id }) => id === focused.value) ? focused.value : spaces[0]?.id;
  });
  const virtualizer = useVirtualizer(
    computed(() => {
      const spaces = toValue(options.spaces);
      const layout = toValue(options.layout);
      const retained = [focusedId.value, toValue(options.editingId)].flatMap((id) => {
        const index = spaces.findIndex((space) => space.id === id);
        return index >= 0 ? [Math.floor(index / columns.value)] : [];
      });
      return {
        count: Math.ceil(spaces.length / columns.value),
        getScrollElement: () => options.scroll() ?? null,
        estimateSize: () =>
          layout === "list"
            ? 78
            : (Math.min(240, (width.value - (columns.value - 1) * 20) / columns.value) * 9) / 16 + 80,
        overscan: 3,
        scrollMargin: margin.value,
        rangeExtractor: (range) => union(defaultRangeExtractor(range), retained).toSorted((a, b) => a - b),
      };
    }),
  );
  async function reveal(spaceId: string) {
    const index = toValue(options.spaces).findIndex((space) => space.id === spaceId);
    if (index < 0) return;
    focused.value = spaceId;
    virtualizer.value.scrollToIndex(Math.floor(index / columns.value), { align: "auto" });
    await nextTick();
  }
  function keydown(event: KeyboardEvent) {
    if (
      event.isComposing ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      !(event.target instanceof HTMLButtonElement) ||
      !event.target.dataset.librarySpaceId
    )
      return;
    const spaces = toValue(options.spaces);
    const currentId = event.target.dataset.librarySpaceId;
    const current = spaces.findIndex((space) => space.id === currentId);
    const offsetByKey: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -columns.value,
      ArrowDown: columns.value,
      Home: -current,
      End: spaces.length - 1 - current,
    };
    const offset = offsetByKey[event.key];
    if (offset === undefined) return;
    event.preventDefault();
    const target = spaces[clamp(current + offset, 0, spaces.length - 1)];
    if (target)
      void reveal(target.id).then(() =>
        toValue(options.root)
          ?.querySelector<HTMLButtonElement>(`[data-library-space-id="${CSS.escape(target.id)}"]`)
          ?.focus({ preventScroll: true }),
      );
  }
  watch([columns, () => toValue(options.layout)], () => virtualizer.value.measure());
  watch(
    () => toValue(options.spaces),
    (spaces) => {
      if (!spaces.some(({ id }) => id === focused.value)) focused.value = undefined;
    },
  );
  return {
    measure: (element: HTMLElement | null) => {
      if (element) virtualizer.value.measureElement(element);
    },
    focus: (spaceId: string) => {
      focused.value = spaceId;
    },
    reset: () => virtualizer.value.scrollToOffset(0),
    columns,
    focusedId,
    margin,
    rows: computed(() => virtualizer.value.getVirtualItems()),
    height: computed(() => virtualizer.value.getTotalSize()),
    reveal,
    keydown,
  };
}

import { computed, type Ref } from "vue";

import { usePointerDrag } from "../../../../shared/ui/use-pointer-drag";

function tileIndexAt(point: { x: number; y: number }): number | undefined {
  const hit = document.elementFromPoint(point.x, point.y)?.closest("[data-image-tile-index]");
  const rawIdx = hit?.getAttribute("data-image-tile-index");
  if (rawIdx === null || rawIdx === undefined) return undefined;
  const parsed = Number(rawIdx);
  return Number.isInteger(parsed) ? parsed : undefined;
}

export function useImageGroupDrag(options: {
  readonly isEditable: Ref<boolean>;
  readonly getCount: () => number;
  readonly onReorder: (from: number, to: number) => void;
}) {
  let activeSourceIndex: number | null = null;

  const { drag, start } = usePointerDrag<number, number>({
    targetAt: (point): number | undefined => {
      const target = tileIndexAt(point);
      return target !== undefined && target !== activeSourceIndex ? target : undefined;
    },
    drop: (from, to) => {
      activeSourceIndex = null;
      if (from !== to) options.onReorder(from, to);
    },
  });

  const dragSourceIndex = computed<number | null>(() => drag.value?.item ?? null);
  const dragTargetIndex = computed<number | null>(() => {
    const active = drag.value;
    if (!active || active.target === undefined || active.target === active.item) return null;
    return active.target;
  });

  function startDrag(index: number, event: MouseEvent) {
    if (!options.isEditable.value || event.button !== 0 || options.getCount() < 2) return;
    activeSourceIndex = index;
    start(event, index);
  }

  return { dragSourceIndex, dragTargetIndex, startDrag };
}

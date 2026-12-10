import type { ComponentPublicInstance } from "vue";

/** What a row measurer needs from a virtualizer, so every row owner can hand over its own instance. */
interface MeasurableRows {
  measureElement: (element: Element | null) => void;
}

/**
 * Turns a `:ref` binding into virtualizer measurement. Vue hands over either the element itself or,
 * for a row component, the public instance, whose `$el` is the node that carries the measured height.
 */
export function createVirtualizedRowMeasurer(
  virtualizer: () => MeasurableRows,
  options: { measureZeroHeightRows?: boolean } = {},
) {
  const measureZeroHeightRows = options.measureZeroHeightRows ?? true;
  return (element: Element | ComponentPublicInstance | null) => {
    const row = element instanceof Element ? element : element?.$el;
    if (!(row instanceof Element)) return;
    if (!measureZeroHeightRows && row instanceof HTMLElement && row.offsetHeight === 0) return;
    virtualizer().measureElement(row);
  };
}

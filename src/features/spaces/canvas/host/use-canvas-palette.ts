import { createSharedComposable, useEventListener, useMutationObserver } from "@vueuse/core";
import { shallowRef } from "vue";

import type { CanvasNodeAppearance, CanvasRelationColor } from "../core/schema/document";

type CanvasFillPreset = NonNullable<CanvasNodeAppearance["fill"]>;

export interface CanvasPalette {
  typography: { fontFamily: string; labelSize: number; captionSize: number };
  accent: string;
  border: string;
  borderStrong: string;
  canvas: string;
  foreground: string;
  foregroundSecondary: string;
  grid: string;
  gridLine: string;
  measurement: string;
  contentFillByPreset: Record<CanvasFillPreset, string>;
  panel: string;
  relationByColor: Record<CanvasRelationColor, string>;
}

export const useCanvasPalette = createSharedComposable(() => {
  const palette = shallowRef(readPalette());
  const refresh = () => {
    const next = readPalette();
    if (!sameCanvasPalette(palette.value, next)) {
      palette.value = next;
    }
  };

  // Deliberately omit `data-window-active`: OS window focus/blur dims shell chrome only and
  // must never invalidate canvas palettes or re-rasterize document tiles.
  useMutationObserver(document.documentElement, refresh, {
    attributes: true,
    attributeFilter: ["data-theme", "data-density", "data-text-size"],
  });
  useEventListener(globalThis.matchMedia("(prefers-contrast: more)"), "change", refresh);
  return palette;
});

function sameCanvasPalette(a: CanvasPalette, b: CanvasPalette): boolean {
  return (
    a.typography.fontFamily === b.typography.fontFamily &&
    a.typography.labelSize === b.typography.labelSize &&
    a.typography.captionSize === b.typography.captionSize &&
    a.accent === b.accent &&
    a.border === b.border &&
    a.borderStrong === b.borderStrong &&
    a.canvas === b.canvas &&
    a.foreground === b.foreground &&
    a.foregroundSecondary === b.foregroundSecondary &&
    a.grid === b.grid &&
    a.gridLine === b.gridLine &&
    a.measurement === b.measurement &&
    a.panel === b.panel &&
    a.contentFillByPreset.yellow === b.contentFillByPreset.yellow &&
    a.contentFillByPreset.green === b.contentFillByPreset.green &&
    a.contentFillByPreset.blue === b.contentFillByPreset.blue &&
    a.contentFillByPreset.pink === b.contentFillByPreset.pink &&
    a.contentFillByPreset.gray === b.contentFillByPreset.gray &&
    a.relationByColor.neutral === b.relationByColor.neutral &&
    a.relationByColor.blue === b.relationByColor.blue &&
    a.relationByColor.green === b.relationByColor.green &&
    a.relationByColor.amber === b.relationByColor.amber &&
    a.relationByColor.red === b.relationByColor.red &&
    a.relationByColor.purple === b.relationByColor.purple
  );
}

function readPalette(): CanvasPalette {
  const styles = getComputedStyle(document.documentElement);
  return {
    typography: {
      fontFamily: value(styles, "--font-sans"),
      labelSize: parseFloat(value(styles, "--text-label")) * parseFloat(styles.fontSize),
      captionSize: parseFloat(value(styles, "--text-caption")) * parseFloat(styles.fontSize),
    },
    accent: value(styles, "--color-stroke-accent"),
    border: value(styles, "--color-stroke-default"),
    borderStrong: value(styles, "--color-stroke-strong"),
    canvas: value(styles, "--color-surface-canvas"),
    foreground: value(styles, "--color-fg-primary"),
    foregroundSecondary: value(styles, "--color-fg-secondary"),
    grid: value(styles, "--knovum-space-grid-color"),
    gridLine: value(styles, "--knovum-space-grid-line-color"),
    measurement: value(styles, "--color-content-amber"),
    contentFillByPreset: {
      yellow: value(styles, "--color-content-yellow-subtle"),
      green: value(styles, "--color-content-green-subtle"),
      blue: value(styles, "--color-content-blue-subtle"),
      pink: value(styles, "--color-content-pink-subtle"),
      gray: value(styles, "--color-content-gray-subtle"),
    },
    panel: value(styles, "--color-surface-panel"),
    relationByColor: {
      neutral: value(styles, "--color-fg-secondary"),
      blue: value(styles, "--color-content-blue"),
      green: value(styles, "--color-content-green"),
      amber: value(styles, "--color-content-amber"),
      red: value(styles, "--color-content-red"),
      purple: value(styles, "--color-content-purple"),
    },
  };
}

function value(styles: CSSStyleDeclaration, name: string) {
  const resolved = styles.getPropertyValue(name).trim();
  if (!resolved) throw new Error(`Canvas color token ${name} is not defined`);
  return resolved;
}

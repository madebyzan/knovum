import { toValue, watch, type MaybeRefOrGetter } from "vue";

import type { CanvasPalette } from "../../host/use-canvas-palette";
import { renderMinimapCanvas } from "../minimap-renderer";
import type { MinimapScene } from "../minimap-scene";
import { MINIMAP_DIMENSIONS, type MinimapTransform } from "../minimap-transform";

export function useMinimapCanvasPaint(options: {
  canvas: MaybeRefOrGetter<HTMLCanvasElement | null>;
  showPanel: () => boolean;
  scene: MaybeRefOrGetter<MinimapScene | undefined>;
  transform: MaybeRefOrGetter<MinimapTransform | undefined>;
  palette: MaybeRefOrGetter<CanvasPalette>;
  pixelRatio: MaybeRefOrGetter<number>;
}) {
  watch(
    [
      () => toValue(options.canvas),
      options.showPanel,
      () => toValue(options.scene),
      () => toValue(options.transform),
      () => toValue(options.palette),
      () => toValue(options.pixelRatio),
    ],
    ([canvas, showPanel, currentScene, currentTransform, currentPalette, dpr]) => {
      if (!canvas || !showPanel || !currentScene || !currentTransform) return;
      const context = canvas.getContext("2d");
      if (!context) return;
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderMinimapCanvas(
        {
          ctx: context,
          transform: currentTransform,
          palette: currentPalette,
          dimensions: MINIMAP_DIMENSIONS,
        },
        currentScene,
      );
    },
    { flush: "post", immediate: true },
  );
}

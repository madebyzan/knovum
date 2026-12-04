import { watch, type Ref } from "vue";

import type { CanvasPalette } from "../../workbench/use-canvas-palette";
import { renderMinimapCanvas } from "../minimap-renderer";
import type { MinimapScene } from "../minimap-scene";
import { MINIMAP_DIMENSIONS, type MinimapTransform } from "../minimap-transform";

export function useMinimapCanvasPaint(options: {
  canvas: Readonly<Ref<HTMLCanvasElement | null>>;
  showPanel: () => boolean;
  scene: Readonly<Ref<MinimapScene | undefined>>;
  transform: Readonly<Ref<MinimapTransform | undefined>>;
  palette: Readonly<Ref<CanvasPalette>>;
  pixelRatio: Readonly<Ref<number>>;
}) {
  watch(
    [
      options.canvas,
      options.showPanel,
      options.scene,
      options.transform,
      options.palette,
      options.pixelRatio,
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

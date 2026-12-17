import type { MaybeRefOrGetter } from "vue";

import type { CanvasSurfaceProps } from "../core/contracts/canvas-surface";
import type { CanvasDocumentModel } from "./document/canvas-document-model";
import { useStageViewport } from "./viewport/use-stage-viewport";

export function useRuntimeViewport(
  props: CanvasSurfaceProps,
  host: MaybeRefOrGetter<HTMLElement | null>,
  model: CanvasDocumentModel,
) {
  const viewport = useStageViewport({
    host,
    renderingEnabled: () => props.renderingEnabled,
    navigationEnabled: () => props.interactionEnabled && props.navigationEnabled,
    initialViewport: model.document.viewport,
    project: (next) => (props.events.onViewportFrame ?? props.events.onViewportChange)(next),
    commit: (next) => {
      model.setViewport(next);
      props.events.onViewportChange(next);
    },
    onReset: (next) => {
      model.setViewport(next);
      props.events.onViewportReset?.(next);
    },
  });
  return viewport;
}

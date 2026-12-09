import type { InjectionKey } from "vue";

import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";

export type SourceReaderNavigateHandler = (target: SpaceCanvasNode) => void;

export const SOURCE_READER_NAVIGATE_KEY: InjectionKey<SourceReaderNavigateHandler> = Symbol(
  "knovum.sourceReaderNavigate",
);

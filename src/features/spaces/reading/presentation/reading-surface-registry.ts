import { defineAsyncComponent, type Component } from "vue";

import type { ReadingSurfaceKey } from "../../model/content-kind-registry";

export const READING_SURFACE_COMPONENTS: Readonly<Record<ReadingSurfaceKey, Component>> = {
  pdf: defineAsyncComponent(() => import("../surfaces/pdf/presentation/SpacePdfReader.vue")),
  word: defineAsyncComponent(() => import("./SpaceWordReadingSurface.vue")),
  slides: defineAsyncComponent(() => import("./SpaceSlidesReadingSurface.vue")),
  markdown: defineAsyncComponent(() => import("./SpaceMarkdownReadingSurface.vue")),
  website: defineAsyncComponent(() => import("./SpaceWebsiteReadingSurface.vue")),
  media: defineAsyncComponent(() => import("./SpaceTranscriptReadingSurface.vue")),
  image: defineAsyncComponent(() => import("./SpaceImageReadingSurface.vue")),
  code: defineAsyncComponent(() => import("./SpaceCodeReadingSurface.vue")),
  object: defineAsyncComponent(() => import("./SpaceObjectReadingSurface.vue")),
  spreadsheet: defineAsyncComponent(() => import("./SpaceSpreadsheetReadingSurface.vue")),
  document: defineAsyncComponent(() => import("./SpaceDocumentReadingSurface.vue")),
};

export const canvasDynamicLocaleKeyGroups = [
  {
    prefix: "spaces.canvas.align.",
    owner: "features/spaces/canvas",
    reason: "Canvas alignment commands select labels from the alignment operation.",
  },
  {
    prefix: "spaces.canvas.distribute.",
    owner: "features/spaces/canvas",
    reason: "Canvas distribution commands select a horizontal or vertical operation label.",
  },
  {
    prefix: "spaces.canvas.noteFills.",
    owner: "features/spaces/canvas",
    reason: "Canvas note fill identifiers are stored as presentation values.",
  },
  {
    prefix: "spaces.canvas.sections.size.presets.",
    owner: "features/spaces/canvas",
    reason: "Section dimensions are selected by a serialized paper or layout preset.",
  },
  {
    prefix: "spaces.canvas.selectionTextColors.",
    owner: "features/spaces/canvas",
    reason: "Canvas selection text colors are selected from the serialized color palette.",
  },
  {
    prefix: "spaces.canvas.textAlignments.",
    owner: "features/spaces/canvas",
    reason: "Canvas text alignment values select the matching alignment label.",
  },
  {
    prefix: "spaces.canvas.textColors.",
    owner: "features/spaces/canvas",
    reason: "Canvas text color identifiers are selected from the serialized color palette.",
  },
  {
    prefix: "spaces.canvas.verticalAlignments.",
    owner: "features/spaces/canvas",
    reason: "Canvas vertical alignment values select the matching alignment label.",
  },
] as const;

export type SpaceSurface =
  | { kind: "canvas" }
  | { kind: "library" }
  | { kind: "publishing" }
  | { kind: "document"; nodeId: string };

export function spaceWorkbenchCapabilities(surface: SpaceSurface, spacePresence: "loaded" | "none") {
  const canvas = spacePresence === "loaded" && surface.kind === "canvas";
  return { canvas, outline: canvas, rightSidebar: canvas };
}

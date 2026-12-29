export type SpaceSurface =
  | { kind: "canvas" }
  | { kind: "library" }
  | { kind: "publishing" }
  | { kind: "document"; nodeId: string }
  | { kind: "publish"; nodeIds: readonly string[] };

export function spaceWorkbenchCapabilities(surface: SpaceSurface, spacePresence: "loaded" | "none") {
  const canvas = spacePresence === "loaded" && surface.kind === "canvas";
  const rightSidebar = canvas || surface.kind === "publish";
  return { canvas, outline: canvas, rightSidebar };
}

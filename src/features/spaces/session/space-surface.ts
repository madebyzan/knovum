export type SpaceSurface =
  | { kind: "uninitialized" }
  | { kind: "canvas" }
  | { kind: "library" }
  | { kind: "publishing" }
  | { kind: "document"; nodeId: string }
  | { kind: "publish"; nodeIds: readonly string[] };

export function isSpaceTabSurface(surface: SpaceSurface): boolean {
  return surface.kind === "canvas" || surface.kind === "document" || surface.kind === "publish";
}

export function spaceWorkbenchCapabilities(surface: SpaceSurface) {
  const ready = surface.kind !== "uninitialized";
  const tabSurface = isSpaceTabSurface(surface);
  const canvas = surface.kind === "canvas";
  return { ready, tabSurface, canvas, outline: canvas, rightSidebar: tabSurface };
}

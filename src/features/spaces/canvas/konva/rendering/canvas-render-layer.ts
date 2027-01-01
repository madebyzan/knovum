import type Konva from "konva";
import { Layer } from "konva/lib/Layer";
import type { Component } from "vue";
import { install, type KonvaNodeConstructor, type Layer as KonvaLayer } from "vue-konva/core";

type LayerSceneCanvas = ReturnType<Layer["getCanvas"]>;

interface ClearBounds {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
}

interface PatchedSceneContext {
  _context?: CanvasRenderingContext2D;
  clear(bounds?: ClearBounds): void;
}

const patchedSceneContexts = new WeakSet<PatchedSceneContext>();

function hasValidDimensions(element: HTMLCanvasElement): boolean {
  return (
    Number.isFinite(element.width) &&
    Number.isFinite(element.height) &&
    element.width > 0 &&
    element.height > 0
  );
}

function hasCopyClearApi(ctx: CanvasRenderingContext2D): boolean {
  return (
    typeof ctx.save === "function" &&
    typeof ctx.setTransform === "function" &&
    typeof ctx.fillRect === "function" &&
    typeof ctx.restore === "function"
  );
}

/**
 * Clears a Konva scene canvas in device-pixel coordinates using `copy` compositing.
 *
 * On macOS WKWebView with GPU-accelerated 2D canvases (Metal / IOSurface), full-canvas
 * `clearRect(0, 0, w, h)` hits WebKit's display-list discard fast path, which can drop
 * clears under multi-webview / high-DPR pressure and stack stale frames. Painting a
 * transparent rect with `globalCompositeOperation = "copy"` under an identity transform
 * forces the GPU compositor to overwrite every pixel without reallocating the backing store.
 */
export function clearSceneCanvasSurface(canvas: LayerSceneCanvas | undefined): boolean {
  const context = canvas?.getContext() as unknown as PatchedSceneContext | undefined;
  const nativeContext = context?._context;
  const element = (canvas as unknown as { _canvas?: HTMLCanvasElement } | undefined)?._canvas;
  if (!nativeContext || !element) return false;
  if (!hasValidDimensions(element) || !hasCopyClearApi(nativeContext)) return false;
  nativeContext.save();
  nativeContext.setTransform(1, 0, 0, 1, 0, 0);
  nativeContext.globalCompositeOperation = "copy";
  nativeContext.fillStyle = "rgba(0, 0, 0, 0)";
  nativeContext.fillRect(0, 0, element.width, element.height);
  nativeContext.restore();
  return true;
}

function installReliableSceneClear(canvas: LayerSceneCanvas | undefined) {
  const context = canvas?.getContext() as unknown as PatchedSceneContext | undefined;
  if (!context || typeof context.clear !== "function" || patchedSceneContexts.has(context)) return;
  const originalClear = context.clear.bind(context);
  context.clear = (bounds?: ClearBounds) => {
    if (bounds || !clearSceneCanvasSurface(canvas)) {
      originalClear(bounds);
    }
  };
  patchedSceneContexts.add(context);
}

/** A layer has one scheduler: Konva while editing, the camera while navigating. */
export class CanvasRenderLayer extends Layer {
  private cameraOwned = false;

  constructor(config?: ConstructorParameters<typeof Layer>[0]) {
    super(config);
    installReliableSceneClear(this.getCanvas());
  }

  setCameraOwned(value: boolean) {
    this.cameraOwned = value;
  }

  override drawScene(can?: LayerSceneCanvas, top?: Konva.Node) {
    if (!can) installReliableSceneClear(this.getCanvas());
    return super.drawScene(can, top);
  }

  override batchDraw() {
    // Transformer explicitly calls batchDraw even when Konva.autoDrawEnabled is false.
    // During camera projection the owner draws this layer synchronously, including the transformer.
    return this.cameraOwned ? this : super.batchDraw();
  }
}

function createKonvaNodeComponent<T extends Component>(
  name: string,
  nodeConstructor: KonvaNodeConstructor,
): T {
  let nodeComponent: T | undefined;
  install(
    {
      component(registeredName: string, component: Component) {
        if (registeredName === `V${name}`) {
          nodeComponent = component as T;
        }
      },
    },
    { customNodes: { [name]: nodeConstructor } },
  );
  if (!nodeComponent) {
    throw new Error(`Failed to create vue-konva component for ${name}`);
  }
  return nodeComponent;
}

/** Vue Konva component backed by `CanvasRenderLayer`. */
export const KonvaCanvasLayer = createKonvaNodeComponent<typeof KonvaLayer>("Layer", CanvasRenderLayer);

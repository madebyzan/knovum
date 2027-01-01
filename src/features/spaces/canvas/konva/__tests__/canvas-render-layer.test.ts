import { mount } from "@vue/test-utils";
import type Konva from "konva";
import { Konva as konvaGlobal } from "konva/lib/Global";
import { Layer } from "konva/lib/Layer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defineComponent, effectScope, shallowRef } from "vue";
import { Stage as KonvaStage } from "vue-konva/core";

import {
  CanvasRenderLayer,
  clearSceneCanvasSurface,
  KonvaCanvasLayer,
} from "../rendering/canvas-render-layer";
import { createCanvasCamera } from "../viewport/canvas-camera";
import { useCameraStage } from "../viewport/use-camera-stage";
import { useTestAnimationFrames } from "./support/animation-frames";

function createMockNativeContext() {
  const calls: string[] = [];
  const context = {
    globalCompositeOperation: "source-over",
    fillStyle: "#000000",
    save: vi.fn<() => void>(() => {
      calls.push("save");
    }),
    setTransform: vi.fn<(...args: number[]) => void>((...args) => {
      calls.push(`setTransform:${args.join(",")}`);
    }),
    fillRect: vi.fn<(x: number, y: number, w: number, h: number) => void>((x, y, w, h) => {
      calls.push(`fillRect:${x},${y},${w},${h}:${context.globalCompositeOperation}:${context.fillStyle}`);
    }),
    clearRect: vi.fn<(x: number, y: number, w: number, h: number) => void>(() => {
      calls.push("clearRect");
    }),
    restore: vi.fn<() => void>(() => {
      calls.push("restore");
    }),
  };
  return { context, calls };
}

describe("canvas render ownership", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    konvaGlobal.autoDrawEnabled = true;
  });

  it("gives explicit vendor batchDraw calls to the camera owner until settlement", () => {
    const scheduled = vi.spyOn(Layer.prototype, "batchDraw").mockReturnThis();
    // No canvas context is needed to test scheduling ownership.
    const layer = Object.create(CanvasRenderLayer.prototype) as CanvasRenderLayer;
    layer.setCameraOwned(false);
    expect(layer.batchDraw()).toBe(layer);
    expect(scheduled).toHaveBeenCalledTimes(1);

    layer.setCameraOwned(true);
    expect(layer.batchDraw()).toBe(layer);
    expect(scheduled).toHaveBeenCalledTimes(1);

    layer.setCameraOwned(false);
    layer.batchDraw();
    expect(scheduled).toHaveBeenCalledTimes(2);
  });

  it("engages layer ownership before stage changes and releases it on settlement", () => {
    const frames = useTestAnimationFrames();
    const scheduled = vi.spyOn(Layer.prototype, "batchDraw").mockReturnThis();
    const layer = Object.create(CanvasRenderLayer.prototype) as CanvasRenderLayer;
    layer.setCameraOwned(false);
    const draw = vi.fn<() => CanvasRenderLayer>().mockReturnValue(layer);
    layer.draw = draw;
    layer.drawScene = draw;
    const stage = {
      getLayers: () => [layer],
      position: () => layer.batchDraw(),
      scale: () => layer.batchDraw(),
      listening: vi.fn<(value: boolean) => void>(),
    } as unknown as Konva.Stage;
    const camera = createCanvasCamera({ x: 0, y: 0, zoom: 1 });
    const scope = effectScope();
    scope.run(() => useCameraStage(camera, shallowRef(stage), shallowRef(false)));
    scheduled.mockClear();
    draw.mockClear();
    camera.set({ x: 20, y: 0, zoom: 1 });
    frames.run();
    expect(scheduled).not.toHaveBeenCalled();
    expect(draw).toHaveBeenCalledTimes(1);
    frames.run();
    expect(scheduled).toHaveBeenCalled();
    scope.stop();
  });

  it("clears scene backing surfaces in device pixels with copy compositing instead of clearRect", () => {
    const { context, calls } = createMockNativeContext();
    const canvasElement = {
      width: 3072,
      height: 2048,
      getContext: () => context,
    } as unknown as HTMLCanvasElement;

    expect(clearSceneCanvasSurface(canvasElement)).toBe(true);
    expect(calls).toEqual([
      "save",
      "setTransform:1,0,0,1,0,0",
      "fillRect:0,0,3072,2048:copy:rgba(0, 0, 0, 0)",
      "restore",
    ]);
    expect(context.clearRect).not.toHaveBeenCalled();
  });

  it("delegates bounded clears to Konva while using reliable copy clear for full-layer clears", () => {
    const { context } = createMockNativeContext();
    const dummyContext = new Proxy(context as unknown as CanvasRenderingContext2D, {
      get(target, prop) {
        if (prop === "canvas") return { width: 200, height: 100 };
        if (prop in target) return target[prop as keyof typeof target];
        return () => {};
      },
      set(target, prop, value) {
        (target as unknown as Record<PropertyKey, unknown>)[prop] = value;
        return true;
      },
    });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(dummyContext);

    const layer = new CanvasRenderLayer({ id: "clear-test" });
    const nativeCanvas = layer.getNativeCanvasElement();
    nativeCanvas.width = 200;
    nativeCanvas.height = 100;
    const sceneCanvas = layer.getCanvas();
    context.fillRect.mockClear();
    context.clearRect.mockClear();

    sceneCanvas.getContext().clear();
    expect(context.fillRect).toHaveBeenCalledTimes(1);
    expect(context.clearRect).not.toHaveBeenCalled();

    sceneCanvas.getContext().clear({ x: 10, y: 10, width: 20, height: 20 });
    expect(context.clearRect).toHaveBeenCalledWith(10, 10, 20, 20);
    layer.destroy();
  });

  it("mounts KonvaCanvasLayer as a CanvasRenderLayer without registering duplicate components on target app", () => {
    const dummyContext = new Proxy({} as CanvasRenderingContext2D, {
      get(_target, prop) {
        if (prop === "canvas") return {};
        return () => {};
      },
      set() {
        return true;
      },
    });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(dummyContext);

    const warnings: string[] = [];
    const wrapper = mount(
      defineComponent({
        components: { KonvaCanvasLayer, KonvaStage },
        template: `
          <KonvaStage :config="{ width: 100, height: 100 }">
            <KonvaCanvasLayer ref="layer" :config="{ id: 'test-layer' }" />
          </KonvaStage>
        `,
      }),
      {
        global: {
          config: {
            warnHandler(msg) {
              warnings.push(msg);
            },
          },
        },
      },
    );

    expect(warnings).toEqual([]);
    const stageVm = wrapper.findComponent(KonvaStage).vm as unknown as { getStage(): Konva.Stage };
    const stage = stageVm.getStage();
    const layers = stage.getLayers();
    expect(layers).toHaveLength(1);
    expect(layers[0]).toBeInstanceOf(CanvasRenderLayer);
    wrapper.unmount();
  });
});

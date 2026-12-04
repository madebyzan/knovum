import { mount } from "@vue/test-utils";
import { expect, it } from "vitest";
import { defineComponent, nextTick, ref, useTemplateRef } from "vue";

import type { CanvasViewport } from "../../canvas/core/contracts/canvas-editor-port";
import {
  canvasOverlayCameraKey,
  type CanvasOverlayCamera,
} from "../../canvas/engine-konva/canvas-overlay-camera";
import { useCanvasScreenAnchor } from "../generators/presentation/use-canvas-screen-anchor";

it("anchors a screen-space surface at integer CSS pixels and tracks camera frames and frame moves", async () => {
  let viewport: CanvasViewport = { x: 40.4, y: 20.6, zoom: 0.75 };
  const observers = new Set<(next: CanvasViewport) => void>();
  const camera: CanvasOverlayCamera = {
    get: () => viewport,
    observeFrames(observer) {
      observers.add(observer);
      return () => observers.delete(observer);
    },
  };
  const anchor = ref({ x: 200, y: 300 });

  const Harness = defineComponent({
    setup() {
      const box = useTemplateRef<HTMLElement>("box");
      useCanvasScreenAnchor(box, () => anchor.value, 12);
      return {};
    },
    template: '<div ref="box" />',
  });

  const wrapper = mount(Harness, { global: { provide: { [canvasOverlayCameraKey]: camera } } });
  const el = wrapper.element as HTMLElement;
  Object.defineProperty(el, "offsetWidth", { value: 512, configurable: true });

  viewport = { x: 40.4, y: 20.6, zoom: 0.75 };
  for (const observer of observers) observer(viewport);
  // x: round(40.4 + 200 * 0.75 - 256) = round(-65.6) = -66
  // y: round(20.6 + 300 * 0.75 + 12) = round(257.6) = 258
  expect(el.style.left).toBe("-66px");
  expect(el.style.top).toBe("258px");
  expect(el.style.transform).toBe("");

  anchor.value = { x: 320, y: 400 };
  await nextTick();
  // x: round(40.4 + 320 * 0.75 - 256) = round(24.4) = 24
  // y: round(20.6 + 400 * 0.75 + 12) = round(332.6) = 333
  expect(el.style.left).toBe("24px");
  expect(el.style.top).toBe("333px");

  wrapper.unmount();
  expect(observers.size).toBe(0);
});

import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { defineComponent, nextTick, shallowRef } from "vue";

import type { EnrichmentJobProjection } from "../../../../shared/contracts/generated/spaces/EnrichmentJobProjection";
import { openStoreSpaceTab } from "../../__tests__/support/session-context";
import { canvasNodeInteraction } from "../../canvas/core/canvas-node-interaction";
import { createSpaceNode } from "../../canvas/core/node";
import { requiresDomContent } from "../../canvas/konva/scene/content-dom-policy";
import { enrichmentProjectionKey } from "../../enrichment/enrichment-projection-key";
import { useSpaceStore } from "../../session/space-store";
import { useCanvasLiveOverlayNodeIds } from "../presentation/use-canvas-live-overlay-node-ids";

function makeJob(
  nodeId: string,
  status: EnrichmentJobProjection["job"]["status"],
  spaceId = "space-1",
): EnrichmentJobProjection {
  return {
    job: {
      id: `job-${nodeId}`,
      spaceId,
      nodeId,
      jobType: "analyze_visual",
      status,
      sourceRevision: "sha256:img",
      attempts: 1,
      executionTarget: null,
      error: null,
      createdAt: 1,
      updatedAt: 2,
    },
    spaceTitle: "Research",
    nodeTitle: "Screenshot",
    nodeKind: "image",
  };
}

describe("useCanvasLiveOverlayNodeIds", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("admits standalone passive images to DOM while enrichment is running/pending/failed, and releases them when idle or awaiting_configuration", async () => {
    const store = useSpaceStore();
    openStoreSpaceTab(store, "space-1");
    const jobs = shallowRef<EnrichmentJobProjection[]>([makeJob("img-1", "running")]);
    let observed: ReturnType<typeof useCanvasLiveOverlayNodeIds> | undefined;

    const Probe = defineComponent({
      setup() {
        observed = useCanvasLiveOverlayNodeIds(() => store.activeSpaceId ?? undefined);
        return () => null;
      },
    });
    mount(Probe, { global: { provide: { [enrichmentProjectionKey]: jobs } } });

    const imageNode = createSpaceNode(
      {
        kind: "image",
        title: "Pasted Screenshot",
        assetPath: "/spaces/pasted.png",
        fileName: "pasted.png",
        sourceRevision: "sha256:img",
      },
      { x: 0, y: 0 },
      "img-1",
    );
    const sceneNode = {
      node: imageNode,
      layout: {
        nodeId: "img-1",
        frame: { x: 0, y: 0, width: 320, height: 220, rotation: 0 },
        sizingMode: "frame" as const,
        zIndex: 0,
      },
      interaction: canvasNodeInteraction(imageNode, false),
      paintOrder: 0,
    };

    expect(observed?.value.has("img-1")).toBe(true);
    expect(requiresDomContent(sceneNode, new Set(), observed?.value)).toBe(true);

    jobs.value = [makeJob("img-1", "failed")];
    await nextTick();
    expect(observed?.value.has("img-1")).toBe(true);
    expect(requiresDomContent(sceneNode, new Set(), observed?.value)).toBe(true);

    jobs.value = [makeJob("img-1", "awaiting_configuration")];
    await nextTick();
    expect(observed?.value.has("img-1")).toBe(false);
    expect(requiresDomContent(sceneNode, new Set(), observed?.value)).toBe(false);

    jobs.value = [];
    await nextTick();
    expect(observed?.value.has("img-1")).toBe(false);
    expect(requiresDomContent(sceneNode, new Set(), observed?.value)).toBe(false);
  });
});

import { describe, expect, it } from "vitest";

import type { SpaceEditSnapshot } from "../../../model/structure/schema/edit-snapshot";
import {
  SECTION_COLLAPSED_HEIGHT,
  SECTION_COLLAPSED_WIDTH,
} from "../../../model/structure/section-dimensions";
import { createSpaceNotePayload } from "../../../model/tiptap-content";
import { createSpaceNode } from "../../core/node";
import { projectMinimapScene } from "../minimap-scene";
import {
  computeMinimapTransform,
  computeMinimapViewport,
  MINIMAP_DIMENSIONS,
  minimapPointToWorld,
  resolveMinimapNavigationTarget,
  viewportCenteredAtWorld,
} from "../minimap-transform";

describe("minimap scene projection and transforms", () => {
  it("projects visible nodes, collapsed section heights, selection, focus, and relation colors", () => {
    const noteA = createSpaceNode(createSpaceNotePayload("Alpha"), { x: 0, y: 0 }, "note-a");
    const noteB = createSpaceNode(createSpaceNotePayload("Beta"), { x: 600, y: 400 }, "note-b");
    const noteHidden = {
      ...createSpaceNode(createSpaceNotePayload("Hidden"), { x: 5000, y: 5000 }, "note-hidden"),
      hidden: true,
    };
    const snapshot: SpaceEditSnapshot = {
      editRevision: 1,
      structure: [
        { id: "sec-1", kind: "section", parentId: null, order: 0, locked: false, title: "Collapsed" },
        { id: "c-a", kind: "content", nodeId: "note-a", parentId: "sec-1", order: 0, locked: false },
        { id: "c-b", kind: "content", nodeId: "note-b", parentId: null, order: 1, locked: false },
        { id: "c-hidden", kind: "content", nodeId: "note-hidden", parentId: null, order: 2, locked: false },
      ],
      layouts: [
        {
          structureNodeId: "sec-1",
          kind: "section",
          position: { x: 0, y: 0 },
          size: { width: 400, height: 500 },
          collapsed: true,
          autoLayout: false,
        },
        {
          structureNodeId: "c-a",
          kind: "content",
          transform: { x: 20, y: 60, rotation: 0, scale: 1 },
          size: { width: 200, height: 140 },
          sizingMode: "content",
        },
        {
          structureNodeId: "c-b",
          kind: "content",
          transform: { x: 600, y: 400, rotation: 15, scale: 1 },
          size: { width: 260, height: 180 },
          sizingMode: "frame",
          appearance: { fill: "blue" },
        },
        {
          structureNodeId: "c-hidden",
          kind: "content",
          transform: { x: 5000, y: 5000, rotation: 0, scale: 1 },
          size: { width: 200, height: 100 },
          sizingMode: "content",
        },
      ],
      relationStyles: [{ relationId: "rel-1", color: "purple" }],
    };

    const scene = projectMinimapScene({
      snapshot,
      nodes: [noteA, noteB, noteHidden],
      relations: [
        {
          id: "rel-1",
          spaceId: "inbox",
          sourceId: "note-a",
          targetId: "note-b",
          kind: "related",
          origin: "asserted",
          rationale: "related notes",
          status: "active",
          actorKind: "human",
          createdAt: 0,
          updatedAt: 0,
        },
      ],
      selectedNodeIds: new Set(["note-b"]),
      selectedStructureNodeIds: new Set(["sec-1"]),
      focusNodeIds: new Set(["note-b"]),
    });

    expect(scene.sections).toHaveLength(1);
    const [projectedSection] = scene.sections;
    expect(projectedSection).toMatchObject({
      collapsed: true,
      selected: true,
      bounds: { right: SECTION_COLLAPSED_WIDTH, bottom: SECTION_COLLAPSED_HEIGHT },
    });

    // note-a is inside a collapsed section and note-hidden is hidden, so only note-b is visible.
    expect(scene.nodes.map((node) => node.id)).toEqual(["note-b"]);
    expect(scene.nodes[0]).toMatchObject({ selected: true, focused: true, fillPreset: "blue" });

    expect(scene.relations).toHaveLength(1);
    expect(scene.relations[0]?.color).toBe("purple");
    expect(scene.contentBounds).toMatchObject({ left: 0, top: 0 });
  });

  it("computes stable world-to-minimap transforms and round-trips coordinates", () => {
    const transform = computeMinimapTransform({ left: 0, top: 0, right: 3000, bottom: 1500 });
    const worldCenter = { x: 1500, y: 750 };
    const mapCenter = {
      x: worldCenter.x * transform.scale + transform.offsetX,
      y: worldCenter.y * transform.scale + transform.offsetY,
    };
    expect(mapCenter.x).toBeCloseTo(MINIMAP_DIMENSIONS.width / 2, 5);
    expect(mapCenter.y).toBeCloseTo(MINIMAP_DIMENSIONS.height / 2, 5);

    const probe = { x: 42, y: 77 };
    const roundTripped = minimapPointToWorld(probe, transform);
    expect(roundTripped.x * transform.scale + transform.offsetX).toBeCloseTo(probe.x, 5);
    expect(roundTripped.y * transform.scale + transform.offsetY).toBeCloseTo(probe.y, 5);
  });

  it("projects viewport rect and provides an offscreen directional indicator when panned away", () => {
    const transform = computeMinimapTransform({ left: 0, top: 0, right: 2000, bottom: 1200 });
    const hostSize = { width: 1000, height: 700 };

    const centered = viewportCenteredAtWorld({ x: 1000, y: 600 }, 1, hostSize);
    const inView = computeMinimapViewport(centered, hostSize, transform);
    expect(inView.intersectsMap).toBe(true);
    expect(inView.offscreenIndicator).toBeUndefined();

    const farAway = viewportCenteredAtWorld({ x: 50000, y: 600 }, 1, hostSize);
    const outOfView = computeMinimapViewport(farAway, hostSize, transform);
    expect(outOfView.intersectsMap).toBe(false);
    expect(outOfView.offscreenIndicator?.x).toBe(MINIMAP_DIMENSIONS.width - 7);
    expect(outOfView.offscreenIndicator?.angleDeg).toBeCloseTo(0, 1);
  });

  it("keeps sparse canvases proportioned around the reference viewport and insets zoomed-out frames", () => {
    const hostSize = { width: 1440, height: 900 };
    const sparseTransform = computeMinimapTransform(
      { left: 0, top: 0, right: 240, bottom: 160 },
      MINIMAP_DIMENSIONS,
      hostSize,
    );
    const atReferenceZoom = viewportCenteredAtWorld({ x: 120, y: 80 }, 0.72, hostSize);
    const sparseProjection = computeMinimapViewport(atReferenceZoom, hostSize, sparseTransform);
    expect(sparseProjection.intersectsMap).toBe(true);
    expect(sparseProjection.rect.width).toBeLessThan(MINIMAP_DIMENSIONS.width * 0.65);
    expect(sparseProjection.rect.height).toBeLessThan(MINIMAP_DIMENSIONS.height * 0.65);

    const zoomedWayOut = viewportCenteredAtWorld({ x: 120, y: 80 }, 0.08, hostSize);
    const insetProjection = computeMinimapViewport(zoomedWayOut, hostSize, sparseTransform);
    expect(insetProjection.rect).toEqual({
      left: 3,
      top: 3,
      width: MINIMAP_DIMENSIONS.width - 6,
      height: MINIMAP_DIMENSIONS.height - 6,
    });
  });

  it("snaps minimap clicks on thin node strips onto content while keeping empty-space clicks free", () => {
    const hostSize = { width: 1000, height: 700 };
    const stripBounds = { left: 0, top: 0, right: 350_000, bottom: 320 };
    const transform = computeMinimapTransform(stripBounds, MINIMAP_DIMENSIONS, hostSize);
    const targets = [
      { left: 0, top: 0, right: 240, bottom: 320 },
      { left: 75_000, top: 0, right: 75_240, bottom: 320 },
      { left: 349_760, top: 0, right: 350_000, bottom: 320 },
    ];
    const targetMapX = 75_120 * transform.scale + transform.offsetX;
    const stripMapY = 160 * transform.scale + transform.offsetY;

    // Clicking 1px below the 2.5px-rendered strip would otherwise land ~3,000 world px below the nodes.
    const snapped = resolveMinimapNavigationTarget({
      point: { x: targetMapX, y: stripMapY + 1 },
      transform,
      zoom: 0.72,
      hostSize,
      targets,
    });
    expect(snapped).toEqual({ x: 75_120, y: 160 });

    // Clicking far from any node (> 8px away) still navigates freely to empty space.
    const emptyClick = { x: targetMapX, y: stripMapY + 25 };
    const unsnapped = resolveMinimapNavigationTarget({
      point: emptyClick,
      transform,
      zoom: 0.72,
      hostSize,
      targets,
    });
    expect(unsnapped).toEqual(minimapPointToWorld(emptyClick, transform));
  });
});

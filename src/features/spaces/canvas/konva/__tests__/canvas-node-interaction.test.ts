import { describe, expect, it } from "vitest";

import type { SpaceCanvasNode } from "../../../model/nodes/canvas-node";
import { createSpaceNotePayload, createSpaceTextPayload } from "../../../model/tiptap-content";
import { canvasNodeInteraction } from "../../core/canvas-node-interaction";
import { createSpaceNode } from "../../core/node";
import { projectSelectionTransformPolicy } from "../selection/selection-transform-policy";

describe("canvas node interaction policy", () => {
  it("distinguishes media controls on selection from embedded editing on activation", () => {
    expect(canvasNodeInteraction(canvasNode("audio", audioContent())).activationMode).toBe(
      "select-to-interact",
    );
    expect(canvasNodeInteraction(canvasNode("video", videoContent())).activationMode).toBe(
      "activate-to-interact",
    );
    expect(canvasNodeInteraction(canvasNode("note", createSpaceNotePayload("Note"))).activationMode).toBe(
      "activate-to-interact",
    );
    expect(canvasNodeInteraction(canvasNode("text", createSpaceTextPayload("Text"))).activationMode).toBe(
      "activate-to-interact",
    );
    expect(
      canvasNodeInteraction(
        canvasNode("website", {
          kind: "website",
          title: "Example",
          url: "https://example.com",
        }),
      ).activationMode,
    ).toBe("activate-to-interact");
    expect(
      canvasNodeInteraction(
        canvasNode("file", {
          kind: "file",
          title: "archive.zip",
          assetPath: "/archive.zip",
          fileName: "archive.zip",
          entries: [{ path: "file.txt", kind: "file" }],
        }),
      ).activationMode,
    ).toBe("select-to-interact");
    expect(
      canvasNodeInteraction(
        canvasNode("file", { kind: "file", title: "doc.pdf", assetPath: "/doc.pdf", fileName: "doc.pdf" }),
      ).activationMode,
    ).toBe("primary");
  });

  it("keeps navigation and secure nodes out of connector creation", () => {
    for (const node of [
      canvasNode("portal", { kind: "portal", title: "Portal", targetSpaceId: "space" }),
      canvasNode("credential", { kind: "credential", title: "Credential", credentialKind: "api-key" }),
    ]) {
      expect(canvasNodeInteraction(node).connectable).toBe(false);
    }
  });

  it("keeps text relations independent from its specialized resize policy", () => {
    expect(canvasNodeInteraction(canvasNode("text", createSpaceTextPayload("Text"))).connectable).toBe(true);
  });

  it("projects fixed nodes as move-only selections", () => {
    const fixed = canvasNode("audio", {
      kind: "audio",
      title: "Audio",
      assetPath: "/audio.wav",
      fileName: "audio.wav",
    });
    expect(canvasNodeInteraction(fixed).transform.resizeMode).toBe("fixed");
  });

  it("uses the selected node's semantic bounds and aspect policy", () => {
    const image = canvasNode("image", {
      kind: "image",
      title: "Image",
      assetPath: "/image.png",
      fileName: "image.png",
      intrinsicWidth: 1200,
      intrinsicHeight: 800,
    });
    const interaction = canvasNodeInteraction(image);
    const policy = projectSelectionTransformPolicy(
      [{ layout: layout("image"), node: image, interaction, paintOrder: 0 }],
      new Set(["image"]),
    );

    expect(policy).toMatchObject({
      nodeIds: ["image"],
      resizeMode: "proportional",
      minWidth: 200,
      minHeight: 164,
      maxWidth: Number.POSITIVE_INFINITY,
      maxHeight: Number.POSITIVE_INFINITY,
    });
  });

  it("gives text width handles and one proportional scale handle", () => {
    const text = canvasNode("text", createSpaceTextPayload("Text"));
    expect(canvasNodeInteraction(text).transform.resizeMode).toBe("width-and-proportional");
  });

  it("does not expose ambiguous resize handles for a mixed multi-selection", () => {
    const left = canvasNode("left", createSpaceNotePayload("Left"));
    const right = canvasNode("right", createSpaceNotePayload("Right"));
    const items = [left, right].map((node, paintOrder) => ({
      layout: layout(node.id),
      node,
      interaction: canvasNodeInteraction(node),
      paintOrder,
    }));

    expect(projectSelectionTransformPolicy(items, new Set(["left", "right"]))).toMatchObject({
      nodeIds: ["left", "right"],
      resizeMode: "fixed",
    });
  });
});

function canvasNode(nodeId: string, data: SpaceCanvasNode["data"]): SpaceCanvasNode {
  return createSpaceNode(data, { x: 0, y: 0 }, nodeId);
}

function audioContent() {
  return { kind: "audio", title: "Audio", assetPath: "/audio.wav", fileName: "audio.wav" } as const;
}

function videoContent() {
  return { kind: "video", title: "Video", assetPath: "/video.mp4", fileName: "video.mp4" } as const;
}

function layout(nodeId: string) {
  return {
    nodeId,
    frame: { x: 0, y: 0, width: 300, height: 220, rotation: 0 },
    sizingMode: "frame" as const,
    zIndex: 0,
  };
}

import { describe, expect, it, vi } from "vitest";

vi.mock("../../../../foundation/desktop/asset-url", () => ({ toDesktopAssetUrl: (path: string) => path }));

import { nodeIcon } from "../../canvas/host/presentation/node-icon";
import { referenceSlots, type ReferenceView } from "../generators/presentation/use-reference-readings";

function picture(nodeId: string): ReferenceView {
  return {
    state: "ready",
    source: { nodeId, title: nodeId, sourceRevision: `asset:${nodeId}`, revisionBasis: "asset" },
    nodeId,
    title: nodeId,
    icon: nodeIcon("image"),
    preview: `/${nodeId}.png`,
    picture: true,
  };
}

function notes(nodeId: string): ReferenceView {
  return { ...picture(nodeId), preview: "", picture: false, icon: nodeIcon("note") };
}

describe("referenceSlots", () => {
  it("gives a mode that names both frames one labelled place each, in request order", () => {
    expect(referenceSlots([picture("dawn"), picture("dusk")], "first-last-frame")).toEqual([
      { place: "firstFrame", reference: picture("dawn") },
      { place: "lastFrame", reference: picture("dusk") },
    ]);
  });

  it("keeps a place the person has not filled yet, so the mode's frames stay visible", () => {
    expect(referenceSlots([picture("dawn")], "first-last-frame")).toEqual([
      { place: "firstFrame", reference: picture("dawn") },
      { place: "lastFrame", reference: undefined },
    ]);
    expect(referenceSlots([], "image-to-video")).toEqual([{ place: "firstFrame", reference: undefined }]);
  });

  it("names no place for a mode that takes a set, or none at all", () => {
    expect(referenceSlots([picture("a"), notes("b")], "reference-images")).toEqual([
      { place: undefined, reference: picture("a") },
      { place: undefined, reference: notes("b") },
    ]);
    expect(referenceSlots([notes("b")], "text-to-video")).toEqual([
      { place: undefined, reference: notes("b") },
    ]);
  });

  it("fills the named places from the pictures first, and keeps everything else as it stands", () => {
    expect(referenceSlots([notes("brief"), picture("dawn"), picture("dusk")], "first-last-frame")).toEqual([
      { place: "firstFrame", reference: picture("dawn") },
      { place: "lastFrame", reference: picture("dusk") },
      { place: undefined, reference: notes("brief") },
    ]);
  });
});

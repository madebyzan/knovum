import { describe, expect, it } from "vitest";
import { nextTick } from "vue";

import { structureGestureFixture as fixture } from "./support/structure-gesture-fixture";

describe("structure gesture handoff", () => {
  it("keeps Section and descendant translation stable through asynchronous commit without double-offsetting", async () => {
    const value = fixture();
    value.gestures.beginPointerMove("section", { x: 0, y: 0 });
    value.gestures.movePointerTo({ x: 120, y: 90 });
    await nextTick();
    expect(value.gestures.dragTranslation.value).toEqual({
      structureNodeIds: new Set(["section", "content"]),
      nodeIds: new Set(["note"]),
      dx: 120,
      dy: 90,
    });
    const finished = value.gestures.finish();
    await value.started.promise;
    expect(value.gestures.dragTranslation.value).toBeDefined();
    await value.gestures.finish();
    expect(value.gestures.directManipulation.value).toBe("drag");
    value.commit.resolve(undefined);
    await finished;
    expect(value.gestures.dragTranslation.value).toBeUndefined();
    expect(value.preview.value).toBeUndefined();
    expect(value.document.value.nodes[0]?.frame).toMatchObject({ x: 160, y: 150 });
    expect(value.commands).toHaveLength(1);
    expect(value.gestures.directManipulation.value).toBeUndefined();
  });

  it("restores the original geometry when persistence rejects the gesture", async () => {
    const value = fixture();
    const before = value.document.value;
    value.gestures.beginPointerMove("section", { x: 0, y: 0 });
    value.gestures.movePointerTo({ x: 120, y: 90 });
    const finished = value.gestures.finish();
    await value.started.promise;
    value.commit.resolve(new Error("edit rejected"));
    await expect(finished).rejects.toThrow("edit rejected");
    expect(value.gestures.dragTranslation.value).toBeUndefined();
    expect(value.preview.value).toBeUndefined();
    expect(value.document.value).toEqual(before);
  });

  it("cancels cleanly so a subsequent finish cannot commit", async () => {
    const value = fixture();
    value.gestures.beginPointerMove("section", { x: 0, y: 0 });
    value.gestures.movePointerTo({ x: 120, y: 90 });
    expect(value.gestures.cancel()).toBe(true);
    await value.gestures.finish();
    expect(value.commands).toEqual([]);
    expect(value.gestures.dragTranslation.value).toBeUndefined();
    expect(value.preview.value).toBeUndefined();
  });

  it("does not persist a drag that ends without a layout change", async () => {
    const value = fixture();
    value.gestures.beginPointerMove("section", { x: 0, y: 0 });
    value.gestures.movePointerTo({ x: 0, y: 0 });
    await value.gestures.finish();
    expect(value.commands).toEqual([]);
    expect(value.gestures.dragTranslation.value).toBeUndefined();
    expect(value.preview.value).toBeUndefined();
  });

  it("nudges the selected Section root instead of requiring selected content ids", async () => {
    const value = fixture();
    value.commit.resolve(undefined);
    await value.gestures.nudge({ x: 1, y: 0 });
    expect(value.commands).toEqual([{ kind: "structure.move", rootIds: ["section"], delta: { x: 1, y: 0 } }]);
    expect(value.document.value.nodes[0]?.frame.x).toBe(41);
  });

  it("derives movement purely from pointer delta relative to grab origin", () => {
    const value = fixture();
    value.gestures.beginPointerMove("section", { x: 20, y: 10 });
    value.gestures.movePointerTo({ x: 140, y: 100 });
    expect(value.gestures.dragTranslation.value).toMatchObject({ dx: 120, dy: 90 });
    value.gestures.cancel();
  });
});

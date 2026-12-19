import { describe, expect, it, vi } from "vitest";

import { isScrollableTarget, scrollChildIntoHorizontalView } from "../scrollable-target";

describe("isScrollableTarget", () => {
  it("returns false for null or non-elements", () => {
    expect(isScrollableTarget(null)).toBe(false);
    expect(isScrollableTarget(undefined as never)).toBe(false);
  });

  it("returns false for canvas elements", () => {
    const canvas = document.createElement("canvas");
    expect(isScrollableTarget(canvas)).toBe(false);
  });

  it("returns true for elements with data-canvas-scrollable or scroll overflow classes", () => {
    const container = document.createElement("div");
    container.setAttribute("data-canvas-scrollable", "");
    const child = document.createElement("span");
    container.appendChild(child);

    expect(isScrollableTarget(container)).toBe(true);
    expect(isScrollableTarget(child)).toBe(true);
  });

  it("returns true for elements with overflow utility classes", () => {
    const container = document.createElement("div");
    container.className = "min-h-0 flex-1 overflow-y-auto";
    const inner = document.createElement("p");
    container.appendChild(inner);

    expect(isScrollableTarget(container)).toBe(true);
    expect(isScrollableTarget(inner)).toBe(true);
  });
});

function mockHorizontalRect(element: HTMLElement, left: number, right: number): void {
  vi.spyOn(element, "getBoundingClientRect").mockReturnValue({
    x: left,
    y: 0,
    left,
    right,
    top: 0,
    bottom: 32,
    width: right - left,
    height: 32,
    toJSON: () => ({}),
  } as DOMRect);
}

describe("scrollChildIntoHorizontalView", () => {
  it("scrolls container right when child overflows right edge without calling scrollIntoView", () => {
    const container = document.createElement("div");
    const child = document.createElement("button");
    container.scrollLeft = 20;
    mockHorizontalRect(container, 100, 300);
    mockHorizontalRect(child, 260, 340);
    const scrollIntoViewSpy = vi.fn<() => void>();
    child.scrollIntoView = scrollIntoViewSpy;

    scrollChildIntoHorizontalView(container, child);

    expect(container.scrollLeft).toBe(60);
    expect(scrollIntoViewSpy).not.toHaveBeenCalled();
  });

  it("scrolls container left when child overflows left edge", () => {
    const container = document.createElement("div");
    const child = document.createElement("button");
    container.scrollLeft = 80;
    mockHorizontalRect(container, 100, 300);
    mockHorizontalRect(child, 70, 140);

    scrollChildIntoHorizontalView(container, child);

    expect(container.scrollLeft).toBe(50);
  });

  it("does not change scrollLeft when child is already fully visible or hidden", () => {
    const container = document.createElement("div");
    const child = document.createElement("button");
    container.scrollLeft = 40;
    mockHorizontalRect(container, 100, 300);
    mockHorizontalRect(child, 120, 220);

    scrollChildIntoHorizontalView(container, child);
    expect(container.scrollLeft).toBe(40);

    mockHorizontalRect(child, 0, 0);
    scrollChildIntoHorizontalView(container, child);
    expect(container.scrollLeft).toBe(40);
  });
});

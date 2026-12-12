import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { installNavigationPolicy } from "../navigation-policy";

let dispose: () => void;

function press(target: EventTarget, init: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

beforeEach(() => {
  document.body.replaceChildren();
  dispose = installNavigationPolicy();
});
afterEach(() => dispose());

describe("navigation policy", () => {
  it("prevents unconsumed browser history shortcuts on non-editable targets", () => {
    const button = document.createElement("button");
    document.body.append(button);

    expect(press(document.body, { key: "Backspace" }).defaultPrevented).toBe(true);
    expect(press(button, { key: "Backspace" }).defaultPrevented).toBe(true);
    expect(press(button, { key: "Backspace", shiftKey: true }).defaultPrevented).toBe(true);
    expect(press(document.body, { key: "ArrowLeft", altKey: true }).defaultPrevented).toBe(true);
    expect(press(document.body, { key: "ArrowRight", altKey: true }).defaultPrevented).toBe(true);
  });

  it("preserves Backspace and Alt+Arrow keys inside editable fields", () => {
    const input = document.createElement("input");
    const textarea = document.createElement("textarea");
    const richText = document.createElement("div");
    richText.setAttribute("contenteditable", "true");
    document.body.append(input, textarea, richText);

    expect(press(input, { key: "Backspace" }).defaultPrevented).toBe(false);
    expect(press(textarea, { key: "Backspace", shiftKey: true }).defaultPrevented).toBe(false);
    expect(press(richText, { key: "ArrowLeft", altKey: true }).defaultPrevented).toBe(false);
  });

  it("ignores unrelated chords, IME composition, and already handled events", () => {
    const host = document.createElement("div");
    document.body.append(host);

    expect(press(host, { key: "Backspace", metaKey: true }).defaultPrevented).toBe(false);
    expect(press(host, { key: "Backspace", altKey: true }).defaultPrevented).toBe(false);
    expect(press(host, { key: "ArrowLeft", altKey: true, shiftKey: true }).defaultPrevented).toBe(false);
    expect(press(host, { key: "Backspace", isComposing: true }).defaultPrevented).toBe(false);

    let handlerSawPrevented = true;
    host.addEventListener("keydown", (event) => {
      handlerSawPrevented = event.defaultPrevented;
      event.preventDefault();
    });
    const handled = press(host, { key: "Backspace" });
    expect(handlerSawPrevented).toBe(false);
    expect(handled.defaultPrevented).toBe(true);
  });
});

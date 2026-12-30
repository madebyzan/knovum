import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";

import UiIconButton from "../UiIconButton.vue";
import UiTooltip from "../UiTooltip.vue";

describe("UiIconButton", () => {
  it("exposes accessible button state without browser title tooltips", () => {
    const wrapper = mount(UiIconButton, {
      props: { label: "Open command palette", active: true },
    });

    const button = wrapper.get("button");
    expect(button.attributes("aria-label")).toBe("Open command palette");
    expect(button.attributes("aria-pressed")).toBe("true");
    expect(button.attributes("title")).toBeUndefined();
    expect(wrapper.getComponent(UiTooltip).props("disabled")).toBe(true);
  });

  it("enables the tooltip automatically when shortcut is provided unless explicitly disabled", () => {
    const withShortcut = mount(UiIconButton, {
      props: { label: "Toggle sidebar", shortcut: "$mod+B" },
    });
    expect(withShortcut.getComponent(UiTooltip).props("disabled")).toBe(false);
    expect(withShortcut.getComponent(UiTooltip).props("shortcut")).toBe("$mod+B");

    const disabledOverride = mount(UiIconButton, {
      props: { label: "Toggle sidebar", shortcut: "$mod+B", tooltip: false },
    });
    expect(disabledOverride.getComponent(UiTooltip).props("disabled")).toBe(true);

    const explicitTooltip = mount(UiIconButton, {
      props: { label: "More", tooltip: true },
    });
    expect(explicitTooltip.getComponent(UiTooltip).props("disabled")).toBe(false);
  });

  it("forwards trigger attributes and DOM events to the button", async () => {
    const onClick = vi.fn<(event: MouseEvent) => void>();
    const wrapper = mount(UiIconButton, {
      props: { label: "More" },
      attrs: { "aria-expanded": "true", onClick },
    });

    const button = wrapper.get("button");
    expect(button.attributes("aria-expanded")).toBe("true");
    await button.trigger("click");
    expect(onClick).toHaveBeenCalledOnce();
  });
});

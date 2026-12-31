import { mount } from "@vue/test-utils";
import { DropdownMenuContent, DropdownMenuRoot } from "reka-ui";
import { describe, expect, it } from "vitest";
import { defineComponent, h } from "vue";

import UiDropdownMenuCheckboxItem from "../UiDropdownMenuCheckboxItem.vue";

const Harness = defineComponent({
  setup(_, { slots }) {
    return () =>
      h(DropdownMenuRoot, { open: true }, () => h(DropdownMenuContent, null, () => slots.default?.()));
  },
});

describe("UiDropdownMenuCheckboxItem", () => {
  it("renders checked state and check indicator when checked is true", () => {
    const wrapper = mount(Harness, {
      attachTo: document.body,
      slots: {
        default: () => h(UiDropdownMenuCheckboxItem, { checked: true }, () => "Show Grid"),
      },
    });
    const item = wrapper.get('[role="menuitemcheckbox"]');
    expect(item.text()).toContain("Show Grid");
    expect(item.attributes("data-state")).toBe("checked");
    expect(item.attributes("aria-checked")).toBe("true");
    expect(item.find("svg").exists()).toBe(true);
    wrapper.unmount();
  });

  it("omits check indicator when checked is false", () => {
    const wrapper = mount(Harness, {
      attachTo: document.body,
      slots: {
        default: () => h(UiDropdownMenuCheckboxItem, { checked: false }, () => "Show Grid"),
      },
    });
    const item = wrapper.get('[role="menuitemcheckbox"]');
    expect(item.attributes("data-state")).toBe("unchecked");
    expect(item.attributes("aria-checked")).toBe("false");
    expect(item.find("svg").exists()).toBe(false);
    wrapper.unmount();
  });
});

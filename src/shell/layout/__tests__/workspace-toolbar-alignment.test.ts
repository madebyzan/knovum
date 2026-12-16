import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { computed, defineComponent, h, markRaw } from "vue";

import { i18n } from "../../../foundation/i18n/instance";
import type { WorkspaceDefinition } from "../../../shared/contracts/workspace-definition";
import WorkspaceToolbar from "../WorkspaceToolbar.vue";

const empty = markRaw(defineComponent({ setup: () => () => h("div") }));
const workspace = {
  id: "spaces",
  toolbar: markRaw(defineComponent({ name: "TabStrip", setup: () => () => h("div", "tabs") })),
  toolbarLeading: empty,
  rightSidebarAvailable: computed(() => true),
} as unknown as WorkspaceDefinition;

function mountToolbar(sidebarPinned: boolean, trailing = 0) {
  return mount(WorkspaceToolbar, {
    props: {
      workspace,
      sidebarPinned,
      rightSidebarOpen: trailing > 0,
      edges: { leading: sidebarPinned ? 240 : 0, sidebar: sidebarPinned ? 240 : 0, trailing },
    },
    global: {
      plugins: [i18n],
      stubs: {
        TaskCenter: true,
        WorkspaceUpdateIndicator: true,
        WorkspaceNavigationControls: true,
        UiIconButton: true,
      },
    },
  });
}

function columns(wrapper: ReturnType<typeof mountToolbar>) {
  return (wrapper.get(".workspace-toolbar-content").element as HTMLElement).style.gridTemplateColumns;
}

describe("workspace toolbar alignment", () => {
  it("ends the leading column where a pinned sidebar ends, forming the left column topbar", () => {
    const wrapper = mountToolbar(true);

    expect(columns(wrapper)).toBe("minmax(auto, 240px) minmax(0, 1fr) auto");
    wrapper.unmount();
  });

  it("collapses leading width to navigation cluster when sidebar is unpinned", () => {
    const wrapper = mountToolbar(false);

    expect(columns(wrapper)).toBe("minmax(auto, 0px) minmax(0, 1fr) auto");
    expect(wrapper.get(".workspace-toolbar-content > div").classes()).toContain("min-w-max");
    wrapper.unmount();
  });

  it("takes both leading and trailing column widths from the panel clock with no transition of its own", async () => {
    const wrapper = mountToolbar(true);
    await wrapper.setProps({ edges: { leading: 117, sidebar: 117, trailing: 0 } });

    expect(columns(wrapper)).toBe("minmax(auto, 117px) minmax(0, 1fr) auto");
    wrapper.unmount();
  });

  it("aligns the trailing topbar column to the right sidebar width when open", () => {
    const wrapper = mountToolbar(true, 380);

    expect(columns(wrapper)).toBe("minmax(auto, 240px) minmax(0, 1fr) 380px");
    wrapper.unmount();
  });
});

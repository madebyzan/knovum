import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { computed, defineComponent, h, markRaw } from "vue";

import { i18n } from "../../../foundation/i18n/instance";
import type { WorkspaceDefinition } from "../../../shared/contracts/workspace-definition";
import WorkspaceLayout from "../WorkspaceLayout.vue";

const empty = markRaw(defineComponent({ setup: () => () => h("div") }));
const workspace = {
  id: "spaces",
  view: markRaw(defineComponent({ name: "WorkspaceView", setup: () => () => h("div", "work area") })),
  sidebar: markRaw(defineComponent({ name: "WorkspaceSidebarView", setup: () => () => h("div", "sidebar") })),
  rightSidebar: markRaw(defineComponent({ name: "WorkspaceRightSidebarView", setup: () => () => h("div", "right") })),
  toolbar: markRaw(defineComponent({ name: "TabStrip", setup: () => () => h("div", "tabs") })),
  toolbarLeading: empty,
  rightSidebarAvailable: computed(() => true),
  rightSidebarLayout: { defaultWidthPx: 420, minWidthPx: 340, maxWidthPx: 640 },
} as unknown as WorkspaceDefinition;

function mountLayout(options: {
  sidebarPinned: boolean;
  sidebarPreview?: boolean;
  rightSidebarOpen?: boolean;
  rightSidebarExpanded?: boolean;
  trailing?: number;
}) {
  const rightOpen = options.rightSidebarOpen ?? (options.trailing ?? 0) > 0;
  const trailing = options.trailing ?? (rightOpen ? 420 : 0);
  const preview = options.sidebarPreview ?? false;
  return mount(WorkspaceLayout, {
    props: {
      workspace,
      sidebarPinned: options.sidebarPinned,
      sidebarWidth: 240,
      sidebarPreview: preview,
      rightSidebarOpen: rightOpen,
      rightSidebarExpanded: options.rightSidebarExpanded ?? false,
      rightSidebarContentMounted: rightOpen,
      rightSidebarWidth: 420,
      edges: {
        leading: options.sidebarPinned ? 240 : 0,
        sidebar: options.sidebarPinned || preview ? 240 : 0,
        trailing,
      },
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

describe("workspace three-column header alignment and fullscreen focus", () => {
  it("curves the main stage leading edge with continuous ring seam when left sidebar is pinned", () => {
    const wrapper = mountLayout({ sidebarPinned: true });

    expect(wrapper.get("main").classes()).toContain("workspace-stage-curved");
    expect(wrapper.findAllComponents({ name: "WorkspaceNavigationControls" })).toHaveLength(1);
    expect(wrapper.get("#spaces-sidebar").findComponent({ name: "WorkspaceNavigationControls" }).exists()).toBe(true);
    expect(wrapper.find(".workspace-unpinned-nav").exists()).toBe(false);
    wrapper.unmount();
  });

  it("renders a single lifted unpinned navigation cluster with previewTrigger above both normal and fullscreen views", () => {
    const wrapper = mountLayout({ sidebarPinned: false, rightSidebarOpen: true, rightSidebarExpanded: true });

    expect(wrapper.get("main").classes()).not.toContain("workspace-stage-curved");
    expect(wrapper.get("#spaces-sidebar").classes()).toContain("rounded-r-xl");
    const unpinnedNav = wrapper.get(".workspace-unpinned-nav").getComponent({ name: "WorkspaceNavigationControls" });
    expect(unpinnedNav.props("previewTrigger")).toBe(true);
    const sidebarNav = wrapper.get("#spaces-sidebar").getComponent({ name: "WorkspaceNavigationControls" });
    expect(sidebarNav.props("previewTrigger")).toBe(false);
    wrapper.unmount();
  });

  it("applies content-visibility closed class only when the right column is fully closed at rest", async () => {
    const wrapper = mountLayout({ sidebarPinned: true, rightSidebarOpen: false, trailing: 0 });
    expect(wrapper.get("#spaces-right-sidebar").classes()).toContain("is-closed");

    await wrapper.setProps({ rightSidebarOpen: false, edges: { leading: 240, sidebar: 240, trailing: 48 } });
    expect(wrapper.get("#spaces-right-sidebar").classes()).not.toContain("is-closed");
    wrapper.unmount();
  });

  it("expands the right column over the stage while preserving left sidebar and exits on Escape", async () => {
    const wrapper = mountLayout({
      sidebarPinned: true,
      rightSidebarOpen: true,
      rightSidebarExpanded: true,
      trailing: 420,
    });

    expect(wrapper.get("#spaces-right-sidebar").classes()).toContain("is-expanded");
    expect(wrapper.get("#spaces-right-sidebar").classes()).toContain("workspace-stage-curved");
    expect(wrapper.get("#spaces-sidebar").attributes("aria-hidden")).toBe("false");
    expect(wrapper.get("main").attributes("aria-hidden")).toBe("true");
    expect(wrapper.get("main").attributes("inert")).toBeDefined();
    // Leading sash stays available while trailing sash hides in expanded mode.
    expect(wrapper.findAllComponents({ name: "WorkspaceSidebarSash" })).toHaveLength(1);

    globalThis.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await wrapper.vm.$nextTick();
    expect(wrapper.emitted("exit-right-sidebar-expanded")).toEqual([[]]);
    wrapper.unmount();
  });
});

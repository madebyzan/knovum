import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import { computed, defineComponent, h, markRaw } from "vue";

import { i18n } from "../../../foundation/i18n/instance";
import type { WorkspaceDefinition } from "../../../shared/contracts/workspace-definition";
import WorkspaceLayout from "../WorkspaceLayout.vue";

const empty = markRaw(defineComponent({ setup: () => () => h("div") }));
const workspace = {
  id: "spaces",
  view: markRaw(defineComponent({ name: "WorkspaceView", setup: () => () => h("div", "work area") })),
  sidebar: markRaw(defineComponent({ name: "WorkspaceSidebarView", setup: () => () => h("div", "sidebar") })),
  rightSidebar: markRaw(
    defineComponent({ name: "WorkspaceRightSidebarView", setup: () => () => h("div", "right") }),
  ),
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
      sidebarWidthPx: 240,
      sidebarPreview: preview,
      rightSidebarOpen: rightOpen,
      rightSidebarExpanded: options.rightSidebarExpanded ?? false,
      rightSidebarContentMounted: rightOpen,
      rightSidebarWidthPx: 420,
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
  it("curves the main stage leading edge and pins a single window-level nav cluster above the sidebar", () => {
    const wrapper = mountLayout({ sidebarPinned: true });

    expect(wrapper.get("main").classes()).toContain("workspace-stage-curved");
    expect(wrapper.findAllComponents({ name: "WorkspaceNavigationControls" })).toHaveLength(1);
    expect(
      wrapper.get("#spaces-sidebar").findComponent({ name: "WorkspaceNavigationControls" }).exists(),
    ).toBe(false);
    const windowNav = wrapper
      .get(".workspace-window-controls")
      .getComponent({ name: "WorkspaceNavigationControls" });
    expect(windowNav.props("previewTrigger")).toBe(false);
    wrapper.unmount();
  });

  it("enables previewTrigger on the single window-pinned nav cluster when unpinned, even in fullscreen", () => {
    const wrapper = mountLayout({ sidebarPinned: false, rightSidebarOpen: true, rightSidebarExpanded: true });

    expect(wrapper.get("main").classes()).not.toContain("workspace-stage-curved");
    expect(wrapper.get("#spaces-sidebar").classes()).toContain("rounded-r-xl");
    expect(wrapper.findAllComponents({ name: "WorkspaceNavigationControls" })).toHaveLength(1);
    const windowNav = wrapper
      .get(".workspace-window-controls")
      .getComponent({ name: "WorkspaceNavigationControls" });
    expect(windowNav.props("previewTrigger")).toBe(true);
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

  it("keeps toolbarLeading controls inside the sidebar preview hover region and closes preview on Escape", async () => {
    const onBack = vi.fn<() => void>();
    const wrapper = mount(WorkspaceLayout, {
      props: {
        workspace: {
          ...workspace,
          toolbarLeading: markRaw(
            defineComponent({
              setup: () => () => h("button", { "data-testid": "history-back", onClick: onBack }, "back"),
            }),
          ),
        } as unknown as WorkspaceDefinition,
        sidebarPinned: false,
        sidebarWidthPx: 240,
        sidebarPreview: true,
        rightSidebarOpen: false,
        rightSidebarExpanded: false,
        rightSidebarContentMounted: false,
        rightSidebarWidthPx: 420,
        edges: { leading: 0, sidebar: 240, trailing: 0 },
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

    expect(wrapper.get(".workspace-shell").classes()).toContain("isolate");

    const controls = wrapper.get(".workspace-toolbar-leading");
    expect((controls.element as HTMLElement).style.transform).toBe("translate3d(0, 0, 0)");

    await controls.trigger("pointerenter");
    await wrapper.get('[data-testid="history-back"]').trigger("click");
    expect(onBack).toHaveBeenCalledTimes(1);
    await controls.trigger("pointerleave");
    expect(wrapper.emitted("enter-sidebar-preview-zone")).toEqual([["controls"]]);
    expect(wrapper.emitted("leave-sidebar-preview-zone")).toEqual([["controls"]]);

    globalThis.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await wrapper.vm.$nextTick();
    expect(wrapper.emitted("close-sidebar-preview")).toEqual([[]]);
    wrapper.unmount();
  });

  it("keeps the trailing header cluster in flex flow and shifts stage tabs in lockstep with the right sidebar", async () => {
    const wrapper = mountLayout({ sidebarPinned: false, rightSidebarOpen: false, trailing: 0 });
    const trailing = wrapper.get(".workspace-header-trailing");
    const stageTabs = wrapper.get(".workspace-stage-tabs").element as HTMLElement;

    expect(trailing.classes()).toContain("shrink-0");
    expect(trailing.classes()).not.toContain("absolute");
    expect(stageTabs.style.paddingRight).toBe("");

    await wrapper.setProps({
      rightSidebarOpen: true,
      rightSidebarContentMounted: true,
      edges: { leading: 0, sidebar: 0, trailing: 420 },
    });
    expect(stageTabs.style.paddingRight).toBe("388px");
    expect((trailing.element as HTMLElement).style.transform).toBe("translate3d(-388px, 0, 0)");
    wrapper.unmount();
  });
});

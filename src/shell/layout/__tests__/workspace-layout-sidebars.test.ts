import { mount } from "@vue/test-utils";
import { createPinia } from "pinia";
import { expect, it, onTestFinished, vi } from "vitest";
import { computed, defineComponent, h, nextTick, shallowRef } from "vue";

import { i18n } from "../../../foundation/i18n/instance";
import type { WorkspaceDefinition } from "../../../shared/contracts/workspace-definition";
import { useShellController } from "../../use-shell-controller";
import WorkspaceLayout from "../WorkspaceLayout.vue";

vi.mock("../../../foundation/preferences/preferences-store", () => ({
  usePreferencesStore: () => ({
    restorePreviousWorkspace: true,
    workbench: {
      sidebarVisible: true,
      sidebarWidthPx: 260,
      rightSidebarVisible: true,
      rightSidebarWidthPx: 380,
    },
    setWorkbenchLayout: async () => {},
  }),
}));

it("hides unavailable panel controls while retaining the user's requested layout", async () => {
  const available = shallowRef(true);
  const Empty = defineComponent(() => () => null);
  const workspace: WorkspaceDefinition = {
    view: Empty,
    sidebar: Empty,
    rightSidebar: Empty,
    toolbar: Empty,
    toolbarLeading: Empty,
    rightSidebarAvailable: computed(() => available.value),
    rightSidebarLayout: { defaultWidthPx: 380, minWidthPx: 300, maxWidthPx: 480 },
    openDefaultRightSidebar: () => {},
    useCommands: () => computed(() => []),
  };
  let controller!: ReturnType<typeof useShellController>;
  const wrapper = mount(
    {
      setup() {
        controller = useShellController(workspace, shallowRef(true), () => {});
        return () =>
          h(WorkspaceLayout, {
            workspace,
            sidebarPinned: true,
            sidebarWidthPx: 260,
            sidebarPreview: false,
            rightSidebarOpen: controller.rightSidebarOpen.value,
            rightSidebarExpanded: controller.rightSidebarExpanded.value,
            rightSidebarContentMounted: controller.rightSidebarContentMounted.value,
            rightSidebarWidthPx: 380,
            edges: { leading: 260, sidebar: 260, trailing: controller.rightSidebarOpen.value ? 380 : 0 },
          });
      },
    },
    {
      global: {
        plugins: [createPinia(), i18n],
        stubs: {
          TaskCenter: true,
          WorkspaceNavigationControls: true,
          WorkspaceUpdateIndicator: true,
          UiIconButton: true,
        },
      },
    },
  );
  onTestFinished(() => wrapper.unmount());

  expect(controller.rightSidebarOpen.value).toBe(true);
  // While the right column is docked open, its collapse toggle lives inside its own Column 3 header.
  expect(wrapper.find("#workspace-right-sidebar-toggle").exists()).toBe(false);

  // Closing the right column surfaces the reopen toggle in the center topbar when available.
  controller.toggleRightSidebar();
  await nextTick();
  expect(controller.rightSidebarOpen.value).toBe(false);
  expect(wrapper.find("#workspace-right-sidebar-toggle").exists()).toBe(true);

  // Reopen, then make the right column unavailable: open state collapses and reopen toggle hides.
  controller.toggleRightSidebar();
  await nextTick();
  expect(controller.rightSidebarOpen.value).toBe(true);
  available.value = false;
  await nextTick();
  expect(controller.rightSidebarOpen.value).toBe(false);
  expect(wrapper.find("#workspace-right-sidebar-toggle").exists()).toBe(false);

  // Becoming available again restores the user's requested open layout.
  available.value = true;
  await nextTick();
  expect(controller.rightSidebarOpen.value).toBe(true);

  // The shell must use overflow-clip rather than overflow-hidden so offscreen translated panels
  // can never be programmatically scrolled into view by WebKit.
  const shell = wrapper.find(".workspace-shell");
  expect(shell.classes()).toContain("overflow-clip");
  expect(shell.classes()).not.toContain("overflow-hidden");
});

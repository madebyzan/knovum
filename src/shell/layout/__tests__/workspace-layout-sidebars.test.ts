import { mount } from "@vue/test-utils";
import { createPinia } from "pinia";
import { expect, it, onTestFinished, vi } from "vitest";
import { computed, defineComponent, h, inject, nextTick, provide, shallowRef, type Ref } from "vue";

import { i18n } from "../../../foundation/i18n/instance";
import { overlayScopeVisibleKey } from "../../../shared/contracts/overlay-scope-visibility";
import type { WorkspaceDefinition } from "../../../shared/contracts/workspace-definition";
import {
  workspaceRightSidebarKey,
  type WorkspaceRightSidebarController,
} from "../../../shared/contracts/workspace-right-sidebar";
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
            sidebarPinned: controller.effectiveSidebarPinned.value,
            sidebarWidthPx: 260,
            sidebarPreview: false,
            rightSidebarOpen: controller.rightSidebarOpen.value,
            rightSidebarExpanded: controller.rightSidebarExpanded.value,
            rightSidebarContentMounted: controller.rightSidebarContentMounted.value,
            rightSidebarWidthPx: 380,
            edges: {
              leading: controller.effectiveSidebarPinned.value ? 260 : 0,
              sidebar: controller.effectiveSidebarPinned.value ? 260 : 0,
              trailing: controller.rightSidebarOpen.value ? 380 : 0,
            },
            onRightSidebarMotionChange: controller.setRightSidebarMotion,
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

it("pauses overlay visibility only inside main when the right sidebar is expanded", async () => {
  const workspaceActive = shallowRef(true);
  let mainVisible!: Readonly<Ref<boolean>>;
  let rightSidebarVisible!: Readonly<Ref<boolean>>;
  let leftSidebarVisible!: Readonly<Ref<boolean>>;
  let rightSidebarController!: WorkspaceRightSidebarController;

  const workspace: WorkspaceDefinition = {
    view: defineComponent(() => {
      mainVisible = inject(overlayScopeVisibleKey)!;
      return () => null;
    }),
    sidebar: defineComponent(() => {
      leftSidebarVisible = inject(overlayScopeVisibleKey)!;
      return () => null;
    }),
    rightSidebar: defineComponent(() => {
      rightSidebarVisible = inject(overlayScopeVisibleKey)!;
      rightSidebarController = inject(workspaceRightSidebarKey)!;
      return () => null;
    }),
    toolbar: defineComponent(() => () => null),
    toolbarLeading: defineComponent(() => () => null),
    rightSidebarAvailable: computed(() => true),
    rightSidebarLayout: { defaultWidthPx: 380, minWidthPx: 300, maxWidthPx: 480 },
    openDefaultRightSidebar: () => {},
    useCommands: () => computed(() => []),
  };

  let controller!: ReturnType<typeof useShellController>;
  const wrapper = mount(
    {
      setup() {
        provide(
          overlayScopeVisibleKey,
          computed(() => workspaceActive.value),
        );
        controller = useShellController(workspace, workspaceActive, () => {});
        return () =>
          h(WorkspaceLayout, {
            workspace,
            sidebarPinned: controller.effectiveSidebarPinned.value,
            sidebarWidthPx: 260,
            sidebarPreview: false,
            rightSidebarOpen: controller.rightSidebarOpen.value,
            rightSidebarExpanded: controller.rightSidebarExpanded.value,
            rightSidebarContentMounted: controller.rightSidebarContentMounted.value,
            rightSidebarWidthPx: 380,
            edges: {
              leading: controller.effectiveSidebarPinned.value ? 260 : 0,
              sidebar: controller.effectiveSidebarPinned.value ? 260 : 0,
              trailing: controller.rightSidebarOpen.value ? 380 : 0,
            },
            onRightSidebarMotionChange: controller.setRightSidebarMotion,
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

  expect(mainVisible.value).toBe(true);
  expect(rightSidebarVisible.value).toBe(true);
  expect(leftSidebarVisible.value).toBe(true);
  expect(rightSidebarController.openState!.value).toBe(true);
  expect(rightSidebarController.panelSliding!.value).toBe(false);
  expect(rightSidebarController.geometryTransitioning!.value).toBe(false);

  // Toggling the docked left sidebar must never mark the right sidebar as sliding or transitioning.
  controller.toggleSidebarFromControl();
  await nextTick();
  expect(rightSidebarController.panelSliding!.value).toBe(false);
  expect(rightSidebarController.geometryTransitioning!.value).toBe(false);
  controller.toggleSidebarFromControl();
  await nextTick();
  expect(rightSidebarController.panelSliding!.value).toBe(false);
  expect(rightSidebarController.geometryTransitioning!.value).toBe(false);

  controller.toggleRightSidebarExpanded();
  await nextTick();
  expect(controller.rightSidebarExpanded.value).toBe(true);
  expect(mainVisible.value).toBe(false);
  expect(rightSidebarVisible.value).toBe(true);
  expect(leftSidebarVisible.value).toBe(true);

  workspaceActive.value = false;
  await nextTick();
  expect(mainVisible.value).toBe(false);
  expect(rightSidebarVisible.value).toBe(false);
  expect(leftSidebarVisible.value).toBe(false);

  workspaceActive.value = true;
  await nextTick();
  controller.closeRightSidebar();
  await nextTick();
  expect(rightSidebarController.openState!.value).toBe(false);
});

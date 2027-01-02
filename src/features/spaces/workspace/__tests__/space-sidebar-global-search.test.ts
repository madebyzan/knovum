import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import { ref } from "vue";

import { i18n } from "../../../../foundation/i18n/instance";
import { workspaceSidebarKey } from "../../../../shared/contracts/workspace-sidebar";
import SpaceSidebar from "../presentation/SpaceSidebar.vue";

const spaceStore = {
  spaces: ref([]),
  activeSpaceId: ref<string | undefined>(undefined),
  surface: ref({ kind: "canvas" as const }),
  libraryScope: ref("all" as const),
  workbench: ref({
    ready: true,
    tabSurface: true,
    canvas: true,
    outline: false,
    rightSidebar: true,
  }),
  globalFindOpen: false,
  openSpace: vi.fn<() => Promise<void>>(),
  showSpaceLibrary: vi.fn<() => Promise<void>>(),
};

vi.mock("../../session/space-store", () => ({
  useSpaceStore: () => spaceStore,
}));

vi.mock("../../../../foundation/updates/update-store", () => ({
  useUpdateStore: () => ({ state: { kind: "idle" } }),
}));

vi.mock("../use-space-context-menu", () => ({
  useSpaceContextMenu: () => ({ show: vi.fn<() => void>() }),
}));

describe("SpaceSidebar global search trigger", () => {
  it("opens global search and dismisses an active floating sidebar preview", async () => {
    spaceStore.workbench.value = {
      ready: true,
      tabSurface: true,
      canvas: true,
      outline: false,
      rightSidebar: true,
    };
    spaceStore.globalFindOpen = false;
    const dismissPreview = vi.fn<() => void>();
    const wrapper = mount(SpaceSidebar, {
      global: {
        plugins: [i18n],
        provide: {
          [workspaceSidebarKey as symbol]: {
            pinned: ref(false),
            reveal: vi.fn<() => void>(),
            collapse: vi.fn<() => void>(),
            dismissPreview,
          },
        },
        stubs: {
          RouterLink: { template: "<a><slot /></a>" },
          SpaceSidebarOutline: true,
          CloudAccountDock: true,
          CloudSidebarSpotlight: true,
        },
      },
    });

    await wrapper.get('[data-testid="sidebar-global-search"]').trigger("click");

    expect(dismissPreview).toHaveBeenCalledTimes(1);
    expect(spaceStore.globalFindOpen).toBe(true);
    wrapper.unmount();
  });

  it("withholds sidebar navigation and global search until the workspace is initialized", () => {
    spaceStore.workbench.value = {
      ready: false,
      tabSurface: false,
      canvas: false,
      outline: false,
      rightSidebar: false,
    };
    const wrapper = mount(SpaceSidebar, {
      global: {
        plugins: [i18n],
        stubs: {
          RouterLink: { template: "<a><slot /></a>" },
          SpaceSidebarOutline: true,
          CloudAccountDock: true,
          CloudSidebarSpotlight: true,
        },
      },
    });

    expect(wrapper.find('[data-testid="sidebar-global-search"]').exists()).toBe(false);
    expect(wrapper.find("nav").exists()).toBe(false);
    wrapper.unmount();
  });
});

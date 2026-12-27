import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, shallowRef } from "vue";

import { i18n } from "../../../../../../foundation/i18n/instance";
import { useTaskStore } from "../../../../../../foundation/tasks/task-store";
import type { EnrichmentJobProjection } from "../../../../../../shared/contracts/generated/spaces/EnrichmentJobProjection";
import { openStoreSpaceTab } from "../../../../__tests__/support/session-context";
import { enrichmentProjectionKey } from "../../../../enrichment/enrichment-projection-key";
import { useSpaceStore } from "../../../../session/space-store";
import SpaceCanvasMediaStatusOverlay from "../SpaceCanvasMediaStatusOverlay.vue";

function makeVisualJob(
  status: EnrichmentJobProjection["job"]["status"],
  error: string | null = null,
): EnrichmentJobProjection {
  return {
    job: {
      id: "job-visual-1",
      spaceId: "space-1",
      nodeId: "image-1",
      jobType: "analyze_visual",
      status,
      sourceRevision: "revision-1",
      attempts: 1,
      executionTarget: null,
      error,
      createdAt: 1,
      updatedAt: 2,
    },
    spaceTitle: "Research",
    nodeTitle: "Cover",
    nodeKind: "image",
  };
}

describe("SpaceCanvasMediaStatusOverlay", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the live pulse dot and top-edge scan filament while running, then morphs briefly to done", async () => {
    const store = useSpaceStore();
    openStoreSpaceTab(store, "space-1");
    const jobs = shallowRef<EnrichmentJobProjection[]>([makeVisualJob("running")]);

    const wrapper = mount(SpaceCanvasMediaStatusOverlay, {
      props: {
        id: "image-1",
        data: { kind: "image", title: "Cover", assetPath: "/spaces/cover.png", fileName: "cover.png" },
        nodeWidth: 320,
        selected: true,
      },
      global: { plugins: [i18n], provide: { [enrichmentProjectionKey]: jobs } },
    });

    expect(wrapper.find(".media-status-dot-pulse").exists()).toBe(true);
    expect(wrapper.find(".media-edge-scan-bar").exists()).toBe(true);

    jobs.value = [makeVisualJob("succeeded")];
    await nextTick();
    expect(wrapper.find(".media-status-strip--done").exists()).toBe(true);
    expect(wrapper.find(".media-edge-scan-bar").exists()).toBe(false);

    vi.advanceTimersByTime(1200);
    await nextTick();
    expect(wrapper.find('[role="status"]').exists()).toBe(false);
  });

  it("wires inline resolve, retry, and cancel actions without falsely flashing done on cancel", async () => {
    const store = useSpaceStore();
    const tasks = useTaskStore();
    openStoreSpaceTab(store, "space-1");

    const cancelSpy = vi.fn<() => Promise<void>>(async () => {});
    const retrySpy = vi.fn<() => Promise<void>>(async () => {});
    const resolveSpy = vi.fn<() => void>();
    const jobs = shallowRef<EnrichmentJobProjection[]>([makeVisualJob("awaiting_configuration")]);

    tasks.reconcileObserved("test", [
      {
        task: {
          id: "job-visual-1",
          title: "Visual",
          status: "attention",
          startedAt: 1,
          subject: { kind: "node", id: "image-1", label: "Cover" },
        },
        resolve: resolveSpy,
      },
    ]);

    const wrapper = mount(SpaceCanvasMediaStatusOverlay, {
      props: {
        id: "image-1",
        data: { kind: "image", title: "Cover", assetPath: "/spaces/cover.png", fileName: "cover.png" },
        nodeWidth: 320,
        selected: true,
      },
      global: { plugins: [i18n], provide: { [enrichmentProjectionKey]: jobs } },
    });

    await wrapper.get('[role="button"]').trigger("click");
    expect(resolveSpy).toHaveBeenCalledOnce();

    tasks.reconcileObserved("test", [
      {
        task: {
          id: "job-visual-1",
          title: "Visual",
          status: "failed",
          startedAt: 1,
          subject: { kind: "node", id: "image-1", label: "Cover" },
        },
        retry: retrySpy,
      },
    ]);
    jobs.value = [makeVisualJob("failed", "Model unavailable")];
    await nextTick();
    await wrapper.get("button").trigger("click");
    expect(retrySpy).toHaveBeenCalledOnce();

    tasks.reconcileObserved("test", [
      {
        task: {
          id: "job-visual-1",
          title: "Visual",
          status: "running",
          startedAt: 1,
          subject: { kind: "node", id: "image-1", label: "Cover" },
        },
        cancel: cancelSpy,
      },
    ]);
    jobs.value = [makeVisualJob("running")];
    await nextTick();
    await wrapper.get("button").trigger("click");
    expect(cancelSpy).toHaveBeenCalledOnce();

    jobs.value = [];
    await nextTick();
    expect(wrapper.find(".media-status-strip--done").exists()).toBe(false);
  });

  it("keeps active status labels visible on medium-narrow cards and collapses only below 120px", async () => {
    const store = useSpaceStore();
    openStoreSpaceTab(store, "space-1");
    const jobs = shallowRef<EnrichmentJobProjection[]>([makeVisualJob("running")]);

    const wrapper = mount(SpaceCanvasMediaStatusOverlay, {
      props: {
        id: "image-1",
        data: { kind: "image", title: "Cover", assetPath: "/spaces/cover.png", fileName: "cover.png" },
        nodeWidth: 140,
      },
      global: { plugins: [i18n], provide: { [enrichmentProjectionKey]: jobs } },
    });

    expect(wrapper.find(".media-status-drawer--open").exists()).toBe(true);

    await wrapper.setProps({ nodeWidth: 108 });
    expect(wrapper.find(".media-status-drawer--open").exists()).toBe(false);

    jobs.value = [makeVisualJob("awaiting_configuration")];
    await wrapper.setProps({ nodeWidth: 320, selected: false });
    await nextTick();
    expect(wrapper.find(".media-status-strip").exists()).toBe(false);

    await wrapper.setProps({ selected: true });
    await nextTick();
    expect(wrapper.find(".media-status-strip--warning").exists()).toBe(true);
    expect(wrapper.find(".media-status-drawer--open").exists()).toBe(true);
  });
});

import { mount, shallowMount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AppTask } from "../../../foundation/tasks/task-model";
import { useTaskStore } from "../../../foundation/tasks/task-store";
import TaskCenter from "../TaskCenter.vue";
import TaskCenterActivity from "../TaskCenterActivity.vue";

vi.mock("vue-i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));

const baseTask: AppTask = {
  id: "job-1",
  title: "Visual analysis",
  status: "failed",
  startedAt: 1,
  scope: { kind: "space", id: "space-1", label: "Research" },
  subject: { kind: "node", id: "node-1", label: "Market map", typeLabel: "Image" },
};

function mountActivity(tasks: AppTask[]) {
  return mount(TaskCenterActivity, {
    props: { tasks },
    global: {
      stubs: {
        UiIconButton: {
          props: ["label"],
          emits: ["click"],
          template: '<button :aria-label="label" @click="$emit(\'click\')"><slot /></button>',
        },
        UiProgress: true,
        UiSpinner: true,
      },
    },
  });
}

describe("TaskCenter", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("keeps a stable entry point and communicates the empty state", () => {
    const wrapper = shallowMount(TaskCenter, {
      global: {
        stubs: {
          UiPopover: { template: "<div><slot name='trigger' /><slot /></div>" },
          UiTooltip: { inheritAttrs: false, template: "<slot />" },
        },
      },
    });

    expect(wrapper.get('button[aria-label="tasks.summary"]').text()).toContain("0");
    expect(wrapper.text()).toContain("tasks.empty");
  });

  it("filters tasks by the current workspace scope", async () => {
    const store = useTaskStore();
    store.tasks.push(baseTask, {
      ...baseTask,
      id: "job-2",
      scope: { kind: "space", id: "space-2", label: "Archive" },
    });
    const wrapper = shallowMount(TaskCenter, {
      props: { currentScope: baseTask.scope },
      global: {
        stubs: {
          UiPopover: { template: "<div><slot name='trigger' /><slot /></div>" },
          UiTooltip: { inheritAttrs: false, template: "<slot />" },
        },
      },
    });

    const currentSpaceButton = wrapper.findAll("button").find((button) => button.text() === "Research");
    await currentSpaceButton?.trigger("click");

    expect(wrapper.getComponent(TaskCenterActivity).props("tasks")).toEqual([baseTask]);
  });

  it("leaves work with its own surface out of the list while it still counts as in flight", () => {
    // A conversation Run is watched in the conversation it answers. It is in the store so an
    // update restart waits for it — being in the store is not a reason to show a row for it.
    const store = useTaskStore();
    store.tasks.push({
      id: "run",
      title: "Compare the notes",
      status: "running",
      startedAt: 1,
      listed: false,
    });
    const wrapper = shallowMount(TaskCenter, {
      global: {
        stubs: {
          UiPopover: { template: "<div><slot name='trigger' /><slot /></div>" },
          UiTooltip: { inheritAttrs: false, template: "<slot />" },
        },
      },
    });

    expect(wrapper.getComponent(TaskCenterActivity).props("tasks")).toEqual([]);
    expect(wrapper.get('button[aria-label="tasks.summary"]').text()).toContain("0");
    expect(wrapper.text()).toContain("tasks.empty");
    expect(store.running).toHaveLength(1);
  });

  it("shows task ownership and keeps durable failures actionable", () => {
    const wrapper = mountActivity([{ ...baseTask, durable: true, retryable: true, dismissible: true }]);

    expect(wrapper.text()).toContain("Visual analysis");
    expect(wrapper.text()).toContain("Research");
    expect(wrapper.text()).toContain("Image");
    expect(wrapper.text()).toContain("Market map");
    expect(wrapper.get("p.truncate").attributes("title")).toBe("Research · Image · Market map");
    expect(wrapper.text()).toContain("tasks.status.failed");
    expect(wrapper.find('[aria-label="common.retry"]').exists()).toBe(true);
    expect(wrapper.find('[aria-label="tasks.dismiss"]').exists()).toBe(true);
  });

  it("retries all retryable tasks in the active scope filter", async () => {
    const store = useTaskStore();
    const firstRetry = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
    const secondRetry = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
    store.restoreFailed({ ...baseTask, id: "job-1", statusMessage: "quota exceeded" }, firstRetry);
    store.restoreFailed(
      {
        ...baseTask,
        id: "job-2",
        statusMessage: "quota exceeded",
        scope: { kind: "space", id: "space-2", label: "Archive" },
      },
      secondRetry,
    );
    const wrapper = mount(TaskCenter, {
      props: { currentScope: baseTask.scope },
      global: {
        stubs: {
          UiPopover: { template: "<div><slot name='trigger' /><slot /></div>" },
          UiTooltip: { inheritAttrs: false, template: "<slot />" },
        },
      },
    });

    const currentSpaceButton = wrapper.findAll("button").find((button) => button.text() === "Research");
    await currentSpaceButton?.trigger("click");
    const retryAllButton = wrapper.findAll("button").find((button) => button.text() === "tasks.retryAll");
    await retryAllButton?.trigger("click");

    expect(firstRetry).toHaveBeenCalledOnce();
    expect(secondRetry).not.toHaveBeenCalled();
  });

  it("preserves valid controls for durable queued and terminal tasks", () => {
    const wrapper = mountActivity([
      { ...baseTask, status: "queued", durable: true, cancellable: true },
      { ...baseTask, id: "job-2", status: "succeeded", durable: true },
    ]);

    expect(wrapper.findAll('[aria-label="tasks.cancel"]')).toHaveLength(1);
    expect(wrapper.findAll('[aria-label="tasks.dismiss"]')).toHaveLength(1);
  });

  it("keeps observation recovery and cancellation available for attention tasks", () => {
    const wrapper = mountActivity([
      {
        ...baseTask,
        status: "attention",
        durable: true,
        openable: true,
        cancellable: true,
        retryable: true,
      },
    ]);

    expect(wrapper.find('[aria-label="tasks.openSubject"]').exists()).toBe(true);
    expect(wrapper.find('[aria-label="tasks.cancel"]').exists()).toBe(true);
    expect(wrapper.find('[aria-label="common.retry"]').exists()).toBe(true);
    expect(wrapper.find('[aria-label="tasks.dismiss"]').exists()).toBe(false);
  });

  it("omits redundant subtitle and status message text that duplicates title or badge", () => {
    const wrapper = mountActivity([
      {
        id: "dup-1",
        title: "Resource task",
        status: "queued",
        statusMessage: "tasks.status.queued",
        startedAt: 1,
        subject: { kind: "node", id: "node-dup", label: "Resource task" },
      },
    ]);

    expect(wrapper.text().match(/Resource task/g)).toHaveLength(1);
    expect(wrapper.text().match(/tasks\.status\.queued/g)).toHaveLength(1);
    expect(wrapper.find("p.truncate").exists()).toBe(false);
  });

  it("caps the trigger badge at 99+ while keeping the exact count in aria-label", () => {
    const store = useTaskStore();
    for (let index = 0; index < 150; index += 1) {
      store.tasks.push({ ...baseTask, id: `job-${index}` });
    }
    const wrapper = shallowMount(TaskCenter, {
      global: {
        stubs: {
          UiPopover: { template: "<div><slot name='trigger' /><slot /></div>" },
          UiTooltip: { inheritAttrs: false, template: "<slot />" },
        },
      },
    });

    expect(wrapper.get('button[aria-label="tasks.summary"]').text()).toContain("99+");
  });

  it("groups and virtualizes 1,569 tasks without mounting unbounded DOM rows", async () => {
    const tasks = Array.from({ length: 1_569 }, (_, index) => ({
      ...baseTask,
      id: `job-${index}`,
      producer: "spaces-enrichment",
      durable: true,
      retryable: true,
      dismissible: true,
      subject: { kind: "node" as const, id: `node-${index}`, label: `Pose ${index}`, typeLabel: "Image" },
    }));
    const wrapper = mountActivity(tasks);

    // Collapsed into a single group row and no aria-live on the scrollable list
    expect(wrapper.attributes("aria-live")).toBeUndefined();
    expect(wrapper.findAll("[data-index]")).toHaveLength(1);
    expect(wrapper.text()).toContain((1_569).toLocaleString());
    expect(wrapper.find('[aria-label="tasks.retryGroup"]').exists()).toBe(true);
    expect(wrapper.find('[aria-label="tasks.dismissGroup"]').exists()).toBe(true);

    // Expanding all 1,569 items still mounts only the visible virtual window
    await wrapper.get('[aria-label="tasks.expandGroup"]').trigger("click");
    const mountedRows = wrapper.findAll("[data-index]").length;
    expect(mountedRows).toBeGreaterThan(1);
    expect(mountedRows).toBeLessThan(30);

    // Group-level dismiss emits one batch event with all 1,569 IDs
    await wrapper.get('[aria-label="tasks.dismissGroup"]').trigger("click");
    const emitted = wrapper.emitted("dismissBatch");
    expect(emitted).toHaveLength(1);
    expect(emitted?.[0]?.[0]).toHaveLength(1_569);
  });
});

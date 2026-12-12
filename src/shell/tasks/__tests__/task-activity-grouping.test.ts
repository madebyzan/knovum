import { describe, expect, it } from "vitest";

import type { AppTask } from "../../../foundation/tasks/task-model";
import { buildTaskActivities, type GroupedTaskActivity } from "../task-activity-grouping";

function makeTask(overrides: Partial<AppTask> & { id: string }): AppTask {
  return {
    title: "Visual analysis",
    status: "failed",
    startedAt: 1,
    producer: "spaces-enrichment",
    durable: true,
    retryable: true,
    dismissible: true,
    scope: { kind: "space", id: "space-1", label: "POSE & CHARACTER" },
    subject: {
      kind: "node",
      id: `node-${overrides.id}`,
      label: `Pose ${overrides.id}`,
      typeLabel: "Image",
    },
    ...overrides,
  };
}

function expectGroupedActivity(
  activity: ReturnType<typeof buildTaskActivities>[number],
): GroupedTaskActivity {
  if (!activity || activity.kind !== "group") {
    throw new Error("Expected a grouped task activity");
  }
  return activity;
}

describe("buildTaskActivities", () => {
  it("keeps distinct singleton tasks ungrouped", () => {
    const tasks = [
      makeTask({ id: "job-1", status: "queued", cancellable: true, retryable: false, dismissible: false }),
      makeTask({ id: "job-2", status: "failed" }),
    ];

    const activities = buildTaskActivities(tasks, new Set());
    expect(activities).toHaveLength(2);
    expect(activities.every((activity) => activity.kind === "single" && !activity.nested)).toBe(true);
  });

  it("collapses large homogeneous queues into a single group summary", () => {
    const tasks = Array.from({ length: 1_569 }, (_, index) =>
      makeTask({ id: `job-${index}`, statusMessage: "Provider not configured" }),
    );

    const activities = buildTaskActivities(tasks, new Set());
    expect(activities).toHaveLength(1);
    const group = expectGroupedActivity(activities[0]!);
    expect(group.tasks).toHaveLength(1_569);
    expect(group.retryableTaskIds).toHaveLength(1_569);
    expect(group.dismissibleTaskIds).toHaveLength(1_569);
    expect(group.statusMessage).toBe("Provider not configured");
    expect(group.expanded).toBe(false);
  });

  it("flattens nested children inline when a group is expanded", () => {
    const tasks = [makeTask({ id: "job-1" }), makeTask({ id: "job-2" })];
    const collapsed = buildTaskActivities(tasks, new Set());
    const group = expectGroupedActivity(collapsed[0]!);
    const rawKey = group.key.replace(/^group:/, "");

    const expanded = buildTaskActivities(tasks, new Set([rawKey]));
    expect(expanded).toHaveLength(3);
    expect(expanded[0]?.kind).toBe("group");
    expect(expanded[1]).toMatchObject({ kind: "single", nested: true, task: { id: "job-1" } });
    expect(expanded[2]).toMatchObject({ kind: "single", nested: true, task: { id: "job-2" } });
  });
});

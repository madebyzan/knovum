import { describe, expect, it } from "vitest";

import type { AppTask } from "../../../foundation/tasks/task-model";
import {
  formatTaskCountBadge,
  taskStatusClass,
  taskStatusIcon,
  taskStatusIconClass,
  taskStatusMessage,
  taskSubtitle,
} from "../task-presentation";

describe("task-presentation", () => {
  it("caps high task counts cleanly for badge display", () => {
    expect(formatTaskCountBadge(0)).toBe("0");
    expect(formatTaskCountBadge(99)).toBe("99");
    expect(formatTaskCountBadge(100)).toBe("99+");
  });

  it("assigns exhaustive status classes and icons", () => {
    expect(taskStatusClass("failed")).toBe("text-fg-danger");
    expect(taskStatusClass("succeeded")).toBe("text-fg-success");
    expect(taskStatusClass("running")).toBe("text-fg-accent");
    expect(taskStatusClass("queued")).toBe("text-fg-tertiary");
    expect(taskStatusClass("attention")).toBe("text-fg-tertiary");
    expect(taskStatusClass("cancelled")).toBe("text-fg-tertiary");

    expect(taskStatusIconClass("succeeded")).toBe("text-fg-success");
    expect(taskStatusIconClass("failed")).toBe("text-fg-danger");
    expect(taskStatusIconClass("attention")).toBe("text-fg-secondary");
    expect(taskStatusIconClass("cancelled")).toBe("text-fg-secondary");
    expect(taskStatusIconClass("queued")).toBe("text-fg-tertiary");

    expect(taskStatusIcon("queued")).toBeDefined();
    expect(taskStatusIcon("attention")).toBeDefined();
    expect(taskStatusIcon("succeeded")).toBeDefined();
    expect(taskStatusIcon("cancelled")).toBeDefined();
    expect(taskStatusIcon("failed")).toBeDefined();
  });

  it("formats task subtitle from scope and subject", () => {
    const fullTask: AppTask = {
      id: "1",
      title: "Dubbing",
      status: "running",
      startedAt: 1,
      scope: { kind: "space", id: "s1", label: "My Space" },
      subject: { kind: "node", id: "n1", label: "interview.mp4", typeLabel: "Video" },
    };
    expect(taskSubtitle(fullTask)).toBe("My Space · Video · interview.mp4");

    const subjectOnlyTask: AppTask = {
      id: "2",
      title: "Audio",
      status: "queued",
      startedAt: 1,
      subject: { kind: "node", id: "n2", label: "podcast.mp3" },
    };
    expect(taskSubtitle(subjectOnlyTask)).toBe("podcast.mp3");

    const scopeOnlyTask: AppTask = {
      id: "3",
      title: "Analysis",
      status: "succeeded",
      startedAt: 1,
      scope: { kind: "space", id: "s1", label: "Workspace" },
    };
    expect(taskSubtitle(scopeOnlyTask)).toBe("Workspace");

    const emptyTask: AppTask = {
      id: "4",
      title: "Global Task",
      status: "running",
      startedAt: 1,
    };
    expect(taskSubtitle(emptyTask)).toBeUndefined();

    const duplicateSubjectTask: AppTask = {
      id: "5",
      title: "Resource task",
      status: "attention",
      startedAt: 1,
      subject: { kind: "node", id: "n5", label: "Resource task" },
    };
    expect(taskSubtitle(duplicateSubjectTask)).toBeUndefined();

    const typedDuplicateSubjectTask: AppTask = {
      id: "6",
      title: "report.pdf",
      status: "running",
      startedAt: 1,
      subject: { kind: "node", id: "n6", label: "report.pdf", typeLabel: "Document" },
    };
    expect(taskSubtitle(typedDuplicateSubjectTask)).toBe("Document");
  });

  it("suppresses status messages that duplicate the status badge or title", () => {
    const queuedTask: AppTask = {
      id: "q1",
      title: "Generate image",
      status: "queued",
      statusMessage: "Queued",
      startedAt: 1,
    };
    expect(taskStatusMessage(queuedTask, "Queued")).toBeUndefined();
    expect(taskStatusMessage({ ...queuedTask, statusMessage: "Generate image" }, "Queued")).toBeUndefined();
    expect(taskStatusMessage({ ...queuedTask, statusMessage: "Waiting for worker" }, "Queued")).toBe(
      "Waiting for worker",
    );
  });
});

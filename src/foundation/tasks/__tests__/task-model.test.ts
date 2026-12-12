import { describe, expect, it } from "vitest";

import {
  isCancellableTask,
  isDismissibleTask,
  isInFlightTaskStatus,
  isResolvableTask,
  isRetryableTask,
  isRetryableTaskStatus,
  isTerminalTaskStatus,
  isUnsettledTaskStatus,
} from "../task-model";

describe("task-model", () => {
  it("classifies task lifecycle status subsets accurately", () => {
    expect(isInFlightTaskStatus("queued")).toBe(true);
    expect(isInFlightTaskStatus("running")).toBe(true);
    expect(isInFlightTaskStatus("attention")).toBe(false);
    expect(isInFlightTaskStatus("failed")).toBe(false);

    expect(isUnsettledTaskStatus("queued")).toBe(true);
    expect(isUnsettledTaskStatus("running")).toBe(true);
    expect(isUnsettledTaskStatus("attention")).toBe(true);
    expect(isUnsettledTaskStatus("failed")).toBe(false);

    expect(isRetryableTaskStatus("failed")).toBe(true);
    expect(isRetryableTaskStatus("attention")).toBe(true);
    expect(isRetryableTaskStatus("running")).toBe(false);

    expect(isTerminalTaskStatus("succeeded")).toBe(true);
    expect(isTerminalTaskStatus("cancelled")).toBe(true);
    expect(isTerminalTaskStatus("failed")).toBe(false);
  });

  it("evaluates domain task capability predicates", () => {
    expect(isCancellableTask({ status: "running", cancellable: true })).toBe(true);
    expect(isCancellableTask({ status: "attention", cancellable: true })).toBe(true);
    expect(isCancellableTask({ status: "failed", cancellable: true })).toBe(false);

    expect(isRetryableTask({ status: "failed", retryable: true })).toBe(true);
    expect(isRetryableTask({ status: "attention", retryable: true })).toBe(true);
    expect(isRetryableTask({ status: "running", retryable: true })).toBe(false);

    expect(isResolvableTask({ status: "attention", resolvable: true })).toBe(true);
    expect(isResolvableTask({ status: "failed", resolvable: true })).toBe(false);

    expect(isDismissibleTask({ status: "running" })).toBe(false);
    expect(isDismissibleTask({ status: "failed" })).toBe(true);
    expect(isDismissibleTask({ status: "failed", durable: true })).toBe(false);
    expect(isDismissibleTask({ status: "failed", durable: true, dismissible: true })).toBe(true);
    expect(isDismissibleTask({ status: "succeeded", durable: true })).toBe(true);
  });
});

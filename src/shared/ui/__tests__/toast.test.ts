import { beforeEach, describe, expect, it, vi } from "vitest";

const sonner = vi.hoisted(() => ({
  success: vi.fn<(...args: unknown[]) => string>(() => "toast-1"),
  info: vi.fn<(...args: unknown[]) => string>(() => "toast-2"),
  warning: vi.fn<(...args: unknown[]) => string>(() => "toast-3"),
  error: vi.fn<(...args: unknown[]) => string>(() => "toast-4"),
  loading: vi.fn<(...args: unknown[]) => string>(() => "toast-5"),
  dismiss: vi.fn<(id?: string | number) => void>(),
}));

vi.mock("vue-sonner", () => ({ toast: sonner }));

import { toast } from "../toast";

describe("shared desktop toast contract", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("applies desktop-calibrated durations per severity and respects explicit overrides", () => {
    toast.success("Copied");
    expect(sonner.success).toHaveBeenCalledWith("Copied", { duration: 2800 });

    toast.info("Update available", { action: { label: "Review", onClick: () => {} } });
    expect(sonner.info).toHaveBeenCalledWith("Update available", expect.objectContaining({ duration: 6000 }));

    toast.loading("Exporting");
    expect(sonner.loading).toHaveBeenCalledWith("Exporting", { duration: Number.POSITIVE_INFINITY });

    toast.error("Sticky error", { duration: Number.POSITIVE_INFINITY });
    expect(sonner.error).toHaveBeenCalledWith(
      "Sticky error",
      expect.objectContaining({ duration: Number.POSITIVE_INFINITY }),
    );
  });

  it("extends dwell time for detailed errors and deduplicates identical errors/warnings automatically", () => {
    toast.error("Network failed");
    expect(sonner.error).toHaveBeenCalledWith("Network failed", {
      id: "error:Network failed:",
      duration: 6000,
    });

    toast.error("Link failed", { description: "No handler" });
    expect(sonner.error).toHaveBeenCalledWith("Link failed", {
      id: "error:Link failed:No handler",
      description: "No handler",
      duration: 8000,
    });

    toast.warning("Model missing", { id: "custom-warning-id" });
    expect(sonner.warning).toHaveBeenCalledWith("Model missing", {
      id: "custom-warning-id",
      duration: 5500,
    });
  });

  it("forwards dismiss cleanly", () => {
    toast.dismiss("toast-1");
    expect(sonner.dismiss).toHaveBeenCalledWith("toast-1");
  });
});

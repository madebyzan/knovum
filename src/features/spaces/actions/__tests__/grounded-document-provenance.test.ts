import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { clearTauriIpcMocks, mockTauriInvoke } from "../../../../foundation/ipc/testing";
import { loadGroundedDocumentProvenance } from "../derivation-provenance";

const ipc = vi.hoisted(() => ({ invoke: vi.fn<(command: string, args?: unknown) => Promise<unknown>>() }));

const provenance = {
  actionKind: "generate-document",
  executionSource: { type: "model", provider: "openai", model: "model" },
  createdAt: 1,
  sources: [],
  citations: [],
};

describe("grounded document provenance boundary", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockTauriInvoke(ipc.invoke);
  });
  afterEach(() => clearTauriIpcMocks());
  it("preserves absent provenance", async () => {
    ipc.invoke.mockResolvedValue(null);
    await expect(loadGroundedDocumentProvenance("node")).resolves.toBeNull();
  });
  it("preserves valid generated provenance and citation projections", async () => {
    ipc.invoke.mockResolvedValue(provenance);
    await expect(loadGroundedDocumentProvenance("node")).resolves.toEqual(provenance);
  });
  it("rejects malformed stored citations", async () => {
    ipc.invoke.mockResolvedValue({ ...provenance, citations: [{ state: "current", index: 1 }] });
    await expect(loadGroundedDocumentProvenance("node")).rejects.toThrow(/chunkId/u);
  });
});

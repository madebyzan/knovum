import { beforeEach, describe, expect, it, vi } from "vitest";

import type { CaptureOutcome } from "../../../shared/contracts/generated/spaces/CaptureOutcome";

const ipc = vi.hoisted(() => ({
  captureQuickContent: vi.fn<(request: unknown) => Promise<CaptureOutcome>>(),
  captureQuickFile: vi.fn<(request: unknown) => Promise<CaptureOutcome>>(),
  captureQuickImageBytes: vi.fn<(request: unknown) => Promise<CaptureOutcome>>(),
  undoQuickCapture: vi.fn<(spaceId: string, editRevision: number) => Promise<void>>(),
}));

vi.mock("../quick-capture-ipc", () => ipc);

import { DEFAULT_CAPTURE_DESTINATION, executeQuickCaptureSubmission } from "../quick-capture-submission";

function makeOutcome(nodeId: string): CaptureOutcome {
  return {
    nodeId,
    spaceId: "space-inbox",
    kind: "file",
    title: "Captured item",
    alreadyExists: false,
    editRevision: 1,
    knowledgeRevision: null,
  };
}

describe("executeQuickCaptureSubmission", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("submits both attached files and a pasted image without dropping the image", async () => {
    ipc.captureQuickFile.mockResolvedValueOnce(makeOutcome("node-file-1"));
    ipc.captureQuickImageBytes.mockResolvedValueOnce(makeOutcome("node-image-1"));

    const receipt = await executeQuickCaptureSubmission({
      inputText: "Release notes #design",
      attachedFiles: [{ filePath: "/tmp/spec.pdf", fileName: "spec.pdf" }],
      attachedImage: {
        base64Data: "data:image/png;base64,AA==",
        contentType: "image/png",
        fileName: "clip.png",
      },
      destination: DEFAULT_CAPTURE_DESTINATION,
      sourceApp: "Preview",
    });

    expect(ipc.captureQuickFile).toHaveBeenCalledTimes(1);
    expect(ipc.captureQuickImageBytes).toHaveBeenCalledTimes(1);
    expect(receipt.outcomes.map((o) => o.nodeId)).toEqual(["node-file-1", "node-image-1"]);

    const fileReq = ipc.captureQuickFile.mock.calls[0]?.[0] as { idempotencyKey: string };
    const imageReq = ipc.captureQuickImageBytes.mock.calls[0]?.[0] as { idempotencyKey: string };
    expect(fileReq.idempotencyKey).toMatch(/^qc-[0-9a-f-]+-file-0$/u);
    expect(imageReq.idempotencyKey).toMatch(/^qc-[0-9a-f-]+-image$/u);
    expect(fileReq.idempotencyKey).not.toBe(imageReq.idempotencyKey);
  });

  it("assigns distinct index-based idempotency keys to files sharing the same basename", async () => {
    ipc.captureQuickFile
      .mockResolvedValueOnce(makeOutcome("node-a"))
      .mockResolvedValueOnce(makeOutcome("node-b"));

    await executeQuickCaptureSubmission({
      inputText: "Quarterly reports",
      attachedFiles: [
        { filePath: "/dir-a/report.pdf", fileName: "report.pdf" },
        { filePath: "/dir-b/report.pdf", fileName: "report.pdf" },
      ],
      attachedImage: undefined,
      destination: DEFAULT_CAPTURE_DESTINATION,
      sourceApp: null,
    });

    expect(ipc.captureQuickFile).toHaveBeenCalledTimes(2);
    const firstReq = ipc.captureQuickFile.mock.calls[0]?.[0] as { idempotencyKey: string } | undefined;
    const secondReq = ipc.captureQuickFile.mock.calls[1]?.[0] as { idempotencyKey: string } | undefined;
    expect(firstReq?.idempotencyKey).toMatch(/^qc-[0-9a-f-]+-file-0$/u);
    expect(secondReq?.idempotencyKey).toMatch(/^qc-[0-9a-f-]+-file-1$/u);
    expect(firstReq?.idempotencyKey).not.toBe(secondReq?.idempotencyKey);
  });

  it("submits text content with a UUID idempotency key when no attachments are present", async () => {
    ipc.captureQuickContent.mockResolvedValueOnce(makeOutcome("node-text-1"));

    const receipt = await executeQuickCaptureSubmission({
      inputText: "Quick note #inbox",
      attachedFiles: [],
      attachedImage: undefined,
      destination: DEFAULT_CAPTURE_DESTINATION,
      sourceApp: "Notes",
    });

    expect(ipc.captureQuickContent).toHaveBeenCalledTimes(1);
    const req = ipc.captureQuickContent.mock.calls[0]?.[0] as { idempotencyKey: string };
    expect(req.idempotencyKey).toMatch(/^qc-[0-9a-f-]+$/u);
    expect(receipt.primaryOutcome.nodeId).toBe("node-text-1");
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, ref } from "vue";

import type { PublishCompanionSnapshot } from "../../../../shared/contracts/generated/spaces/PublishCompanionSnapshot";
import type { PublishJobUpdate } from "../../../../shared/contracts/generated/spaces/PublishJobUpdate";
import type { PublishRecord } from "../../../../shared/contracts/generated/spaces/PublishRecord";
import { createInitialPlatformDraft } from "../draft-state";
import { usePublishDispatch } from "../use-publish-dispatch";

const ipcMocks = vi.hoisted(() => ({
  getPublishCompanionStatus: vi.fn<() => Promise<PublishCompanionSnapshot>>(),
  createPublishDispatch: vi.fn<() => Promise<PublishRecord>>(),
  listenPublishJobUpdates: vi.fn<(handler: (update: PublishJobUpdate) => void) => Promise<() => void>>(),
}));

vi.mock("../publish-ipc", () => ({
  getPublishCompanionStatus: ipcMocks.getPublishCompanionStatus,
  createPublishDispatch: ipcMocks.createPublishDispatch,
  listenPublishJobUpdates: ipcMocks.listenPublishJobUpdates,
  listPublishRecords: vi.fn<() => Promise<PublishRecord[]>>().mockResolvedValue([]),
  deletePublishRecord: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
  openManagedChromeLogin: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
  updatePublishRecordStatus: vi.fn<() => Promise<PublishRecord>>(),
  preparePublishCover: vi.fn<() => Promise<never>>(),
  exportPublishBundle: vi.fn<() => Promise<string>>(),
  hostPublishClipboardPayload: vi.fn<() => Promise<never>>(),
}));

function makeCompanion(overrides: Partial<PublishCompanionSnapshot> = {}): PublishCompanionSnapshot {
  return {
    connected: true,
    lastHeartbeatAt: 1000,
    activeClientName: "Chrome",
    extensionVersion: "1.0.0",
    pendingJobCount: 0,
    managedChromeAvailable: true,
    managedChromePath: "/Applications/Chrome",
    ...overrides,
  };
}

function makeRecord(overrides: Partial<PublishRecord> = {}): PublishRecord {
  return {
    id: "rec-1",
    spaceId: "space-1",
    spaceTitle: "Research",
    platformId: "x",
    deliveryChannel: "browser_extension",
    status: "queued",
    failureCategory: null,
    diagnostics: [],
    screenshotPath: null,
    contentHash: "hash-1",
    scheduledAt: null,
    payload: {
      title: "Launch note",
      subtitle: null,
      digest: null,
      bodyMarkdown: "Body",
      bodyHtml: "",
      plainText: "Body",
      threadItems: [],
      tags: [],
      citations: [],
      themeId: null,
      coverAssetId: null,
      subreddit: null,
      scheduledAt: null,
      postMode: null,
      assetIds: [],
    },
    externalUrl: null,
    errorMessage: null,
    sources: [],
    latestMetrics: null,
    hasSourceDrift: false,
    createdAt: 1000,
    updatedAt: 1000,
    publishedAt: null,
    ...overrides,
  };
}

function makeUpdate(overrides: Partial<PublishJobUpdate> = {}): PublishJobUpdate {
  return {
    recordId: "rec-1",
    spaceId: "space-1",
    platformId: "x",
    deliveryChannel: "browser_extension",
    status: "filling_content",
    failureCategory: null,
    diagnostics: [],
    screenshotPath: null,
    stepMessage: null,
    externalUrl: null,
    errorMessage: null,
    updatedAt: 2000,
    ...overrides,
  };
}

describe("usePublishDispatch", () => {
  let scope: ReturnType<typeof effectScope>;
  let emitJobUpdate: ((update: PublishJobUpdate) => void) | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    emitJobUpdate = undefined;
    ipcMocks.listenPublishJobUpdates.mockImplementation(async (handler) => {
      emitJobUpdate = handler;
      return () => {};
    });
    ipcMocks.getPublishCompanionStatus.mockResolvedValue(makeCompanion());
    scope = effectScope();
  });

  afterEach(() => {
    scope.stop();
  });

  it("applies both pre-resolution buffered updates and post-resolution live updates to history", async () => {
    const dispatch = scope.run(() =>
      usePublishDispatch({
        spaceId: () => "space-1",
        sources: ref([]),
        includeCitations: ref(false),
        citationsHeading: () => "Refs",
      }),
    )!;
    await dispatch.startListeners();

    let resolveCreate!: (record: PublishRecord) => void;
    ipcMocks.createPublishDispatch.mockReturnValueOnce(
      new Promise<PublishRecord>((resolve) => {
        resolveCreate = resolve;
      }),
    );

    const draft = createInitialPlatformDraft("x", []);
    draft.bodyMarkdown = "Hello world";
    const dispatching = dispatch.dispatchDrafts([draft], { channel: "browser_extension" });
    await vi.waitFor(() => expect(ipcMocks.createPublishDispatch).toHaveBeenCalledOnce());

    // Early update arrives before `createPublishDispatch` resolves.
    emitJobUpdate?.(makeUpdate({ status: "filling_content", updatedAt: 2000 }));

    resolveCreate(makeRecord({ id: "rec-1", status: "queued" }));
    await dispatching;

    expect(dispatch.history.value).toHaveLength(1);
    expect(dispatch.history.value[0]?.status).toBe("filling_content");

    // Subsequent live update arrives after the record is in `history`.
    emitJobUpdate?.(
      makeUpdate({
        status: "published",
        externalUrl: "https://x.com/knovum/status/42",
        updatedAt: 3000,
      }),
    );

    expect(dispatch.history.value[0]?.status).toBe("published");
    expect(dispatch.history.value[0]?.externalUrl).toBe("https://x.com/knovum/status/42");
  });

  it("refreshes companion status on demand before rejecting dispatch", async () => {
    ipcMocks.getPublishCompanionStatus
      .mockResolvedValueOnce(
        makeCompanion({
          connected: false,
          extensionVersion: null,
          managedChromeAvailable: false,
          managedChromePath: null,
        }),
      )
      .mockResolvedValueOnce(
        makeCompanion({
          connected: true,
          managedChromeAvailable: false,
          managedChromePath: null,
        }),
      );
    ipcMocks.createPublishDispatch.mockResolvedValueOnce(makeRecord({ id: "rec-fresh" }));

    const dispatch = scope.run(() =>
      usePublishDispatch({
        spaceId: () => "space-1",
        sources: ref([]),
        includeCitations: ref(false),
        citationsHeading: () => "Refs",
      }),
    )!;
    await dispatch.startListeners();
    expect(dispatch.companion.value.connected).toBe(false);

    const draft = createInitialPlatformDraft("x", []);
    draft.bodyMarkdown = "Freshly connected";
    const result = await dispatch.dispatchDrafts([draft], { channel: "browser_extension" });
    expect(result.succeeded).toHaveLength(1);
    expect(dispatch.companion.value.connected).toBe(true);
  });

  it("seeds batch updates immediately in dispatch order and updates per-platform progress", async () => {
    ipcMocks.createPublishDispatch
      .mockResolvedValueOnce(makeRecord({ id: "rec-x", platformId: "x", status: "queued" }))
      .mockResolvedValueOnce(makeRecord({ id: "rec-zhihu", platformId: "zhihu", status: "queued" }));

    const dispatch = scope.run(() =>
      usePublishDispatch({
        spaceId: () => "space-1",
        sources: ref([]),
        includeCitations: ref(false),
        citationsHeading: () => "Refs",
      }),
    )!;
    await dispatch.startListeners();

    const xDraft = createInitialPlatformDraft("x", []);
    xDraft.bodyMarkdown = "Hello X";
    const zhihuDraft = createInitialPlatformDraft("zhihu", []);
    zhihuDraft.title = "Title";
    zhihuDraft.bodyMarkdown = "Hello Zhihu";

    await dispatch.dispatchDrafts([xDraft, zhihuDraft], { channel: "browser_extension" });

    expect(dispatch.batchRecordIds.value).toEqual(["rec-x", "rec-zhihu"]);
    expect(dispatch.batchUpdates.value.map((u) => [u.platformId, u.status])).toEqual([
      ["x", "queued"],
      ["zhihu", "queued"],
    ]);

    emitJobUpdate?.(makeUpdate({ recordId: "rec-x", platformId: "x", status: "ready_to_publish" }));
    expect(dispatch.latestUpdateByPlatform.value.x?.status).toBe("ready_to_publish");
    expect(dispatch.latestUpdateByPlatform.value.zhihu?.status).toBe("queued");

    dispatch.dismissBatch();
    expect(dispatch.batchUpdates.value).toEqual([]);
  });
});

import { beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { effectScope } from "vue";
import type * as VueI18n from "vue-i18n";

import type * as runObservation from "../../../../../foundation/runs/resource-run-observation";
import { deferred } from "../../../../../shared/__tests__/support/deferred";
import type { RunObservation } from "../../../../../shared/contracts/generated/spaces/RunObservation";
import type { TranslateVideoDubbingRequest } from "../../../../../shared/contracts/generated/spaces/TranslateVideoDubbingRequest";
import type { VideoTranslation } from "../../../../../shared/contracts/generated/spaces/VideoTranslation";
import type * as ipc from "../../studio/speech-project-ipc";
import { useVideoTranslationRun } from "../use-video-translation-run";

const mocks = vi.hoisted(() => ({
  cancelResourceRun: vi.fn<typeof runObservation.cancelResourceRun>(),
  loadVideoTranslation: vi.fn<typeof ipc.loadVideoTranslation>(),
  loadVideoTranslationRun: vi.fn<typeof ipc.loadVideoTranslationRun>(),
  observeResourceRun: vi.fn<typeof runObservation.observeResourceRun>(),
  translateVideoDubbing: vi.fn<typeof ipc.translateVideoDubbing>(),
}));
vi.mock("../../studio/speech-project-ipc", () => mocks);
vi.mock("../../../../../foundation/runs/resource-run-observation", () => ({
  cancelResourceRun: mocks.cancelResourceRun,
  observeResourceRun: mocks.observeResourceRun,
}));
vi.mock("vue-i18n", async (original) => ({
  ...(await original<typeof VueI18n>()),
  useI18n: () => ({ t: (key: string) => key }),
}));

const request: TranslateVideoDubbingRequest = {
  jobId: "run",
  projectId: "project",
  expectedRevision: 1,
  targetLanguage: "en",
  executionTarget: { type: "model", connectionId: "connection", modelId: "model", temperature: 0 },
  terms: [],
};
const completed: RunObservation = {
  id: "run",
  scope: { kind: "space", spaceId: "space" },
  parentRunId: null,
  retryOfRunId: null,
  forkOfRunId: null,
  kind: "workflow",
  state: "succeeded",
  stateVersion: 1,
  waitReason: null,
  inputTokens: 0,
  outputTokens: 0,
  totalTokens: 0,
  stepAttempts: 1,
  expandedSteps: 1,
  outputBytes: 0,
  createdAt: 1,
  updatedAt: 1,
  completedAt: 1,
};
function setup() {
  const scope = effectScope();
  const apply = vi.fn<(translation: VideoTranslation) => void>();
  const translation = scope.run(() => useVideoTranslationRun(apply))!;
  onTestFinished(() => scope.stop());
  return { translation, apply };
}
beforeEach(() => {
  vi.resetAllMocks();
  mocks.loadVideoTranslationRun.mockResolvedValue(null);
  mocks.observeResourceRun.mockReturnValue(vi.fn<() => undefined>());
});

it("does not start a duplicate translation while looking up the existing durable run", async () => {
  const lookup = deferred<RunObservation | null>();
  mocks.loadVideoTranslationRun.mockReturnValue(lookup.promise);
  const { translation } = setup();
  const restoring = translation.restore("project", 1);
  await translation.start(request);
  expect(mocks.translateVideoDubbing).not.toHaveBeenCalled();
  lookup.resolve(null);
  await restoring;
  expect(translation.submitting.value).toBe(false);
});

it("clears the old submitting state when the project revision changes during creation", async () => {
  const creation = deferred<RunObservation>();
  mocks.translateVideoDubbing.mockReturnValue(creation.promise);
  const { translation, apply } = setup();
  const starting = translation.start(request);
  await translation.restore("project", 2);
  creation.resolve(completed);
  await starting;
  expect(translation.submitting.value).toBe(false);
  expect(mocks.loadVideoTranslation).not.toHaveBeenCalled();
  expect(apply).not.toHaveBeenCalled();
});

it("keeps the script busy until the completed run's result has arrived", async () => {
  mocks.loadVideoTranslationRun.mockResolvedValueOnce(completed).mockResolvedValueOnce(null);
  const output = deferred<VideoTranslation>();
  mocks.loadVideoTranslation.mockReturnValue(output.promise);
  const { translation } = setup();
  const restoring = translation.restore("project", 1);
  await vi.waitFor(() => expect(mocks.loadVideoTranslation).toHaveBeenCalledWith("run"));
  await translation.start(request);
  expect(mocks.translateVideoDubbing).not.toHaveBeenCalled();
  await translation.restore("other-project", 1);
  output.resolve({
    segments: [],
    provenance: {
      runId: "run",
      targetLanguage: "en",
      provider: "connection",
      model: "model",
    },
  });
  await restoring;
  expect(translation.submitting.value).toBe(false);
});

it("settles cancellation without presenting it as a translation failure", async () => {
  const running = { ...completed, state: "running" as const, completedAt: null };
  mocks.loadVideoTranslationRun.mockResolvedValue(running);
  const { translation } = setup();
  await translation.restore("project", 1);
  mocks.observeResourceRun.mock.calls[0]?.[2]?.({ ...running, state: "cancelled" });
  expect(translation.activeRunId.value).toBeUndefined();
  expect(translation.error.value).toBeUndefined();
});

it("keeps cancellation failures attached to the active translation", async () => {
  const running = { ...completed, state: "running" as const, completedAt: null };
  mocks.loadVideoTranslationRun.mockResolvedValue(running);
  mocks.cancelResourceRun.mockRejectedValue(new Error("Cancellation denied"));
  const { translation } = setup();
  await translation.restore("project", 1);
  await translation.cancel();
  expect(translation.error.value).toBe("Cancellation denied");
  expect(translation.activeRunId.value).toBe("run");
  expect(translation.cancelling.value).toBe(false);
});

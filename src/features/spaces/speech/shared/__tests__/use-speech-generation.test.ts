import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { effectScope, shallowRef } from "vue";

import type { RunObservation } from "../../../../../shared/contracts/generated/spaces/RunObservation";
import type { SpeechProjectSnapshot } from "../../../../../shared/contracts/generated/spaces/SpeechProjectSnapshot";
import type * as speechProjectIpc from "../speech-project-ipc";
import { useSpeechGeneration } from "../use-speech-generation";

const mocks = vi.hoisted(() => ({
  activeSpaceId: "space",
  generateSpeechProject: vi.fn<typeof speechProjectIpc.generateSpeechProject>(),
  cancelSpeechGeneration: vi.fn<() => Promise<boolean>>(),
  cancelResourceRun: vi.fn<() => Promise<void>>(),
  observeResourceRun: vi.fn<(run: RunObservation, title: string) => void>(),
}));
vi.mock("../speech-project-ipc", () => mocks);
vi.mock("../../../../../foundation/voices/voice-ipc", () => mocks);
vi.mock("../../../session/space-store", () => ({ useSpaceStore: () => mocks }));
vi.mock("../../../../../foundation/runs/resource-run-observation", () => mocks);
vi.mock("../../../../../foundation/voices/use-speech-preview", () => ({
  useSpeechPreview: () => ({
    preview: shallowRef(),
    progress: shallowRef(),
    jobId: shallowRef(),
    listening: shallowRef(false),
    error: shallowRef(),
    previewSelection: vi.fn<() => void>(),
    clearPreview: vi.fn<() => void>(),
    reset: vi.fn<() => void>(),
    cancel: vi.fn<() => Promise<void>>(),
    stopListening: vi.fn<() => void>(),
  }),
}));
const run: RunObservation = {
  id: "run",
  scope: { kind: "space", spaceId: "space" },
  parentRunId: null,
  retryOfRunId: null,
  forkOfRunId: null,
  kind: "workflow",
  state: "queued",
  stateVersion: 0,
  waitReason: null,
  inputTokens: 0,
  outputTokens: 0,
  totalTokens: 0,
  stepAttempts: 0,
  expandedSteps: 1,
  outputBytes: 0,
  createdAt: 1,
  updatedAt: 1,
  completedAt: null,
};
const project: SpeechProjectSnapshot = {
  project: {
    id: "project",
    spaceId: "space",
    sourceNodeId: "node",
    projectType: "short_dubbing",
    title: "Speech",
    activeRevisionId: "revision",
    activeRevision: 1,
    segmentCount: 1,
    updatedAt: 1,
  },
  revision: {
    id: "revision",
    projectId: "project",
    revision: 1,
    sourceRevision: "source",
    pronunciationLexicon: {},
    outputConfig: { format: "wav", wavPrecision: "pcm16" },
    createdAt: 1,
  },
  segments: [],
};
const scopes: ReturnType<typeof effectScope>[] = [];
function setup() {
  const selected = shallowRef(project);
  const owner = { project: () => selected.value };
  const scope = effectScope();
  scopes.push(scope);
  const generation = scope.run(() => useSpeechGeneration(owner))!;
  let finish!: (value: RunObservation) => void;
  let fail!: (cause: unknown) => void;
  mocks.generateSpeechProject.mockReturnValue(
    new Promise((resolve, reject) => {
      finish = resolve;
      fail = reject;
    }),
  );
  return { generation, owner, selected, resolve: finish, reject: fail };
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.activeSpaceId = "space";
  mocks.cancelSpeechGeneration.mockResolvedValue(true);
});
afterEach(() => scopes.splice(0).forEach((scope) => scope.stop()));

it("uses the request identity to cancel while first-use resources are being prepared", async () => {
  const { generation, resolve } = setup();
  const pending = generation.generateProject();
  const requestId = mocks.generateSpeechProject.mock.calls[0]![0].requestId;
  expect(generation.previewing.value).toBe(true);
  expect(requestId).toBeTypeOf("string");
  await generation.cancelPreviewJob();
  expect(mocks.cancelSpeechGeneration).toHaveBeenCalledExactlyOnceWith(requestId);
  expect(mocks.cancelResourceRun).not.toHaveBeenCalled();
  resolve(run);
  await pending;
  expect(generation.previewing.value).toBe(false);
});

it("hands every created Run to Task Center and reports the handover to its caller", async () => {
  const { generation, resolve } = setup();
  const pending = generation.generateProject();
  resolve(run);
  await expect(pending).resolves.toBe(true);
  expect(mocks.observeResourceRun).toHaveBeenCalledWith(run, "Speech");
});

it("hands over a Run created after the editor moved on, without reporting a handover", async () => {
  const { generation, resolve, selected } = setup();
  const pending = generation.generateProject();
  selected.value = { ...project, project: { ...project.project, id: "other" } };
  generation.reset();
  resolve(run);
  await pending;
  expect(mocks.observeResourceRun).toHaveBeenCalledWith(run, "Speech");
});

it("leaves a Run that Task Center already carries alone", async () => {
  const { generation, selected } = setup();
  selected.value = { ...project, project: { ...project.project, activeRunId: "run" } };
  expect(generation.generating.value).toBe(true);
  await expect(generation.generateProject()).resolves.toBe(false);
  expect(mocks.generateSpeechProject).not.toHaveBeenCalled();
});

it("treats preparation cancellation as an expected user action", async () => {
  const { generation, reject } = setup();
  const pending = generation.generateProject();
  reject(new Error("Cancelled", { cause: { code: "cancelled", message: "Cancelled" } }));
  await expect(pending).resolves.toBe(false);
  expect(generation.errors.value).toEqual([]);
  expect(generation.submitting.value).toBe(false);
});

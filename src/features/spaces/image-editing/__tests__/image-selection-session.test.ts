import { createPinia, setActivePinia } from "pinia";
import { beforeEach, expect, it, vi } from "vitest";
import { nextTick, reactive } from "vue";

import type { ImageOperationTargetOption } from "../../../../shared/contracts/generated/spaces/ImageOperationTargetOption";
import {
  imageSourceNode,
  imageTargetOption as target,
  localModelAvailability as model,
} from "../../__tests__/support/image-operation-fixtures";
import type * as SelectionDerivationModule from "../image-selection-derivation";

const context = vi.hoisted(() => ({ space: null as null | Record<string, unknown> }));
vi.mock("../../session/space-store", () => ({ useSpaceStore: () => context.space! }));
vi.mock("../../../../foundation/query/query-client", () => ({
  queryClient: {
    fetchQuery: vi
      .fn<() => Promise<unknown>>()
      .mockResolvedValue([
        model("mobileSam", "imageSelection", { selected: true }),
        model("sam2HieraTiny", "imageSelection"),
        model("lama", "imageInpainting", { selected: true }),
      ]),
  },
}));
vi.mock("../../actions/image-operation", () => ({
  selectedImageTarget: (targets: readonly ImageOperationTargetOption[]) =>
    targets.find((option) => option.selected)!.execution,
  loadImageOperationCapabilities: vi.fn<() => Promise<unknown>>().mockResolvedValue({
    targets: [
      {
        capability: "imageSelection",
        selected: true,
        execution: { type: "local", model: "mobileSam", specId: "spec" },
        availability: { state: "ready" },
      },
      target("lama", "imageInpainting", { selected: true }),
      target("lama", "imageInpainting"),
    ],
  }),
}));
vi.mock("../image-selection-derivation", async (importOriginal) => ({
  ...(await importOriginal<typeof SelectionDerivationModule>()),
  deriveImageSelection: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}));
// The preview is still drawing: it never gates the actions.
vi.mock("../use-image-selection-preview", async () => {
  const { shallowRef } = await import("vue");
  return {
    useImageSelectionPreview: () => ({
      maskSource: shallowRef<string>(),
      busy: shallowRef(true),
      error: shallowRef<string>(),
      queue: vi.fn<() => void>(),
      clear: vi.fn<() => void>(),
    }),
  };
});
import { loadImageOperationCapabilities } from "../../actions/image-operation";
import { deriveImageSelection } from "../image-selection-derivation";
import { useImageSelectionSessionStore } from "../image-selection-session-store";
import { imageSelectionModelScenarios } from "./image-selection-model-scenarios";
import { imageSelectionPromptScenarios } from "./image-selection-prompt-scenarios";

beforeEach(() => {
  setActivePinia(createPinia());
  context.space = reactive({ activeSpaceId: "space", nodes: [imageSourceNode()] });
});
it("undoes points, boxes and brush refinements in the order the user made them", async () => {
  const store = useImageSelectionSessionStore();
  expect(store.canUndo).toBe(false);
  await store.begin(imageSourceNode());
  store.addPoint(0.3, 0.4);
  expect(store.canUndo).toBe(true);
  store.setBox({ x: 0.1, y: 0.1, width: 0.6, height: 0.6 });
  store.tool = "brush";
  store.addStroke([0.2, 0.3, 0.4, 0.5]);
  store.tool = "exclude";
  store.addPoint(0.7, 0.8);
  store.undo();
  expect(store.active?.selection).toMatchObject({
    points: [{ x: 0.3, y: 0.4 }],
    strokes: [expect.anything()],
  });
  store.undo();
  expect(store.active?.selection.strokes).toEqual([]);
  expect(store.active?.selection.boxRect).not.toBeNull();
  store.undo();
  expect(store.active?.selection.boxRect).toBeNull();
  expect(store.active?.selection.points).toHaveLength(1);
  store.undo();
  expect(store.active?.selection.points).toEqual([]);
  expect(store.canUndo).toBe(false);
});

it("discards a stale draft after an in-flight derivation fails", async () => {
  const store = useImageSelectionSessionStore();
  const node = imageSourceNode();
  context.space!.nodes = [node];
  await store.begin(node);
  store.addPoint(0.3, 0.4);
  let rejectDerivation!: (cause: Error) => void;
  vi.mocked(deriveImageSelection).mockImplementationOnce(
    () =>
      new Promise((_resolve, reject) => {
        rejectDerivation = reject;
      }),
  );
  const submission = store.submit("extract").catch((cause: unknown) => cause);
  node.data.sourceRevision = "revision-2";
  context.space!.nodes = [node];
  await nextTick();
  rejectDerivation(new Error("Source changed"));
  expect(await submission).toMatchObject({ message: "Source changed" });
  await nextTick();
  expect(store.active).toBeUndefined();
});

it("keeps prompts entered while Settings models load", async () => {
  const store = useImageSelectionSessionStore();
  const capabilities = await loadImageOperationCapabilities();
  let finishLoading!: () => void;
  vi.mocked(loadImageOperationCapabilities).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finishLoading = () => resolve(capabilities);
      }),
  );
  const opening = store.begin(imageSourceNode());
  store.addPoint(0.3, 0.4);
  finishLoading();
  await opening;
  expect(store.active?.execution).toMatchObject({ model: "mobileSam" });
  expect(store.active?.selection.points).toHaveLength(1);
});

it("ignores models returned for a closed session when the same node reopens", async () => {
  const store = useImageSelectionSessionStore();
  const capabilities = structuredClone(await loadImageOperationCapabilities());
  capabilities.targets[0]!.execution = { type: "local", model: "sam2HieraTiny", specId: "old-session" };
  let finishLoading!: () => void;
  vi.mocked(loadImageOperationCapabilities).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finishLoading = () => resolve(capabilities);
      }),
  );
  const opening = store.begin(imageSourceNode());
  store.cancel();
  await store.begin(imageSourceNode());
  finishLoading();
  await opening;
  expect(store.active?.execution).toMatchObject({ model: "mobileSam", specId: "spec" });
});
it("discards the draft and its undo history when the source revision changes", async () => {
  const store = useImageSelectionSessionStore();
  const node = imageSourceNode();
  context.space!.nodes = [node];
  await store.begin(node);
  store.addPoint(0.3, 0.4);
  node.data.sourceRevision = "revision-2";
  context.space!.nodes = [node];
  await nextTick();
  expect(store.active).toBeUndefined();
  await store.begin(node);
  store.undo();
  expect(store.active?.selection.points).toEqual([]);
});

it("repairs with the Settings-selected repair model, drawing the mask with the selection model", async () => {
  const store = useImageSelectionSessionStore();
  const node = imageSourceNode();
  context.space!.nodes = [node];
  await store.begin(node);
  expect(store.active?.repair).toMatchObject({ model: "lama" });
  store.addPoint(0.3, 0.4);
  vi.mocked(deriveImageSelection).mockResolvedValueOnce(undefined);
  await store.submit("repair");
  expect(deriveImageSelection).toHaveBeenLastCalledWith(node, {
    effect: "repair",
    selection: expect.objectContaining({ points: [expect.objectContaining({ x: 0.3 })] }),
    selectionModel: { type: "local", model: "mobileSam", specId: "spec" },
    repairModel: { type: "local", model: "lama", specId: "lama-spec" },
  });
});

imageSelectionModelScenarios();
imageSelectionPromptScenarios();

import { createPinia, setActivePinia } from "pinia";
import { beforeEach, expect, it, vi } from "vitest";
import { reactive } from "vue";

import type { RunObservation } from "../../../../shared/contracts/generated/spaces/RunObservation";
import type { startDerivationAction } from "../../actions/start-action";

const space = vi.hoisted(() => ({
  state: undefined as unknown as { activeSpaceId: string; nodes: { id: string }[] },
}));
const start = vi.hoisted(() => vi.fn<typeof startDerivationAction>());
const admit = vi.hoisted(() => vi.fn<() => Promise<boolean>>().mockResolvedValue(true));
vi.mock("../../session/space-store", () => ({ useSpaceStore: () => space.state }));
vi.mock("../../actions/start-action", () => ({ startDerivationAction: start }));
vi.mock("../../../../foundation/ai/ai-readiness-admission", () => ({ admitAiRequirements: admit }));
vi.mock("../../../../foundation/i18n/instance", () => ({ i18n: { global: { t: (key: string) => key } } }));

import { useCanvasGeneratorStore } from "../generators/generator-store";

const TARGET = { type: "agent", runtimeKind: "codex" } as const;

beforeEach(() => {
  space.state = reactive({ activeSpaceId: "space", nodes: [] });
  setActivePinia(createPinia());
  start.mockReset();
});

it("defaults document outputFormat to markdown and sends user-selected formats to generate-document", async () => {
  start.mockResolvedValue({ id: "run", state: "queued" } as RunObservation);
  const store = useCanvasGeneratorStore();
  store.open("document", { center: { x: 0, y: 0 } });
  const id = store.generators[0]!.id;
  expect(store.generators[0]?.outputFormat).toBe("markdown");

  store.update(id, {
    prompt: "Quarterly review deck\nFocus on margin drivers",
    outputFormat: "pptx",
    target: TARGET,
  });
  await store.generate(id, []);

  expect(start).toHaveBeenCalledWith(
    expect.objectContaining({
      actionId: "generate-document",
      parameters: {
        title: "Quarterly review deck",
        purpose: "Quarterly review deck\nFocus on margin drivers",
        outputFormat: "pptx",
      },
    }),
  );
});

it("tracks waiting and resumed Run states on the document generator frame", async () => {
  let listener: ((next: RunObservation) => void) | undefined;
  start.mockImplementation(async ({ onUpdate }) => {
    listener = onUpdate;
    return { id: "run", state: "queued" } as RunObservation;
  });
  const store = useCanvasGeneratorStore();
  store.open("document", { center: { x: 0, y: 0 } });
  const id = store.generators[0]!.id;
  store.update(id, { prompt: "Summarize video", outputFormat: "pdf", target: TARGET });
  await store.generate(id, []);
  expect(store.generators[0]?.submission).toEqual({ runId: "run" });

  listener?.({ id: "run", state: "waiting" } as RunObservation);
  expect(store.generators[0]?.submission).toEqual({ runId: "run", state: "waiting" });

  listener?.({ id: "run", state: "running" } as RunObservation);
  expect(store.generators[0]?.submission).toEqual({ runId: "run" });
});

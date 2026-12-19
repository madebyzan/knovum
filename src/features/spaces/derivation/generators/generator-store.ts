import { uniq } from "es-toolkit";
import { defineStore } from "pinia";
import { computed, shallowRef, watch } from "vue";

import { admitAiRequirements } from "../../../../foundation/ai/ai-readiness-admission";
import { i18n } from "../../../../foundation/i18n/instance";
import { runOutputNodeId } from "../../../../foundation/runs/run-output";
import type { RunState } from "../../../../shared/contracts/generated/spaces/RunState";
import { MAX_CREATION_SOURCES, type CreationSource } from "../../actions/catalog/creation-source";
import { startDerivationAction } from "../../actions/start-action";
import { useSpaceStore } from "../../session/space-store";
import {
  canGenerate,
  generatorFrame,
  generatorOriginClearOf,
  pristine,
  type CanvasGenerator,
  type GeneratorChanges,
  type GeneratorPlacement,
} from "./canvas-generator";
import { GENERATOR_KINDS, generatorFrameSize, generatorTitle, type GeneratorKind } from "./generator-kinds";

/** A Run that ends in one of these states never publishes into the frame. */
const UNPUBLISHED: ReadonlySet<RunState> = new Set(["failed", "completed_with_errors", "cancelled"]);

export const useCanvasGeneratorStore = defineStore("spaces-canvas-generators", () => {
  const space = useSpaceStore();
  const all = shallowRef<readonly CanvasGenerator[]>([]);
  const activeId = shallowRef<string>();
  /** The active generator is taking its references from what the person clicks on the canvas. */
  const picking = shallowRef(false);
  /**
   * The generator whose prompt takes focus when its composer appears: one just opened is there to
   * be written to, while pressing an existing frame selects it as an object.
   */
  const promptFocus = shallowRef<string>();
  const generators = computed(() => all.value.filter(({ spaceId }) => spaceId === space.activeSpaceId));
  const active = computed(() => generators.value.find(({ id }) => id === activeId.value));

  function find(id: string) {
    return all.value.find((generator) => generator.id === id);
  }

  function patch(id: string, changes: Partial<CanvasGenerator>) {
    all.value = all.value.map((generator) => {
      if (generator.id !== id) return generator;
      const next = { ...generator, ...changes };
      if (changes.aspectRatio !== undefined && changes.aspectRatio !== generator.aspectRatio) {
        // A new frame is a new shape, not a new place: resize around the centre so the composer
        // beneath it does not jump sideways when the person or the chosen model changes the ratio.
        const before = generatorFrameSize(generator.kind, generator.aspectRatio);
        const after = generatorFrameSize(generator.kind, changes.aspectRatio);
        next.x += (before.width - after.width) / 2;
        next.y += (before.height - after.height) / 2;
      }
      return next;
    });
  }

  function open(kind: GeneratorKind, placement: GeneratorPlacement, references: readonly string[] = []) {
    const spaceId = space.activeSpaceId;
    if (!spaceId) return;
    deactivate();
    const openingRequest = GENERATOR_KINDS[kind].openingRequest;
    const size = generatorFrameSize(kind, openingRequest.aspectRatio);
    // A draft that is still here keeps its place: a new one opens beside it rather than on top of it,
    // where the two frames' labels would be printed over each other.
    const origin = generatorOriginClearOf(placement, size, generators.value.map(generatorFrame));
    const generator: CanvasGenerator = {
      id: crypto.randomUUID(),
      spaceId,
      kind,
      ...origin,
      prompt: "",
      ...openingRequest,
      references: uniq(references).slice(0, MAX_CREATION_SOURCES),
      target: undefined,
      submission: undefined,
    };
    all.value = [...all.value, generator];
    activeId.value = generator.id;
    promptFocus.value = generator.id;
  }

  function activate(id: string) {
    if (activeId.value !== id) deactivate();
    activeId.value = id;
  }

  function putAway() {
    activeId.value = undefined;
    picking.value = false;
  }

  /** The person has left the generator: its composer goes away, and an empty one goes with it. */
  function deactivate() {
    const current = activeId.value && find(activeId.value);
    putAway();
    if (current && pristine(current)) discard(current.id);
  }

  /** A press anywhere on the canvas but a generator leaves it — unless it is a press picking a reference. */
  function release(target: EventTarget | null) {
    if (picking.value) return;
    if (!(target instanceof Element && target.closest("[data-canvas-generator]"))) deactivate();
  }

  /** True once, for the composer that should focus its prompt. */
  function takePromptFocus(id: string) {
    const requested = promptFocus.value === id;
    promptFocus.value = undefined;
    return requested;
  }

  function startPicking() {
    if (active.value) picking.value = true;
  }

  function stopPicking() {
    picking.value = false;
  }

  function update(id: string, changes: GeneratorChanges) {
    patch(id, changes);
  }

  function move(id: string, x: number, y: number) {
    patch(id, { x, y });
  }

  /**
   * Adds what is not referenced yet, in order, up to what one Run can pin. `limit` narrows that
   * ceiling where the chosen model carries less: the caller that knows its spec passes it.
   */
  function addReferences(id: string, nodeIds: readonly string[], limit = MAX_CREATION_SOURCES) {
    const generator = find(id);
    if (generator)
      patch(id, {
        references: uniq([...generator.references, ...nodeIds]).slice(0, limit),
      });
  }

  function removeReference(id: string, nodeId: string) {
    const generator = find(id);
    if (generator)
      patch(id, { references: generator.references.filter((reference) => reference !== nodeId) });
  }

  function discard(id: string) {
    all.value = all.value.filter((generator) => generator.id !== id);
    if (activeId.value === id) putAway();
  }

  /** `sources` are the generator's references, pinned by the caller at the moment it was asked. */
  async function generate(id: string, sources: readonly CreationSource[]) {
    const initial = find(id);
    if (!initial || !canGenerate(initial)) return;
    const kind = GENERATOR_KINDS[initial.kind];
    if (!(await admitAiRequirements([{ kind: "routed", purpose: kind.purpose, target: initial.target }])))
      return;
    const current = find(id);
    if (!current || !canGenerate(current)) return;
    patch(id, { submission: "starting" });
    if (activeId.value === id) putAway();
    const run = await startDerivationAction({
      actionId: kind.actionId,
      sources,
      parameters: kind.parameters(generatorTitle(current.prompt), current),
      title: i18n.global.t(`spaces.creation.generator.task.${current.kind}`),
      target: current.target,
      outputFrame: generatorFrame(current),
      onUpdate: ({ id: runId, state }) => {
        const latest = find(id);
        if (!latest) return;
        // The Run ended without publishing: the frame is the person's again, with what they asked.
        if (UNPUBLISHED.has(state)) patch(id, { submission: undefined });
        else if (state === "waiting" || state === "paused") patch(id, { submission: { runId, state } });
        else if (typeof latest.submission === "object" && latest.submission.state)
          patch(id, { submission: { runId } });
      },
    });
    if (find(id)?.submission === "starting") patch(id, { submission: run ? { runId: run.id } : undefined });
  }

  watch(
    () => [space.activeSpaceId, space.nodes] as const,
    ([spaceId, nodes], [previousSpaceId, previous]) => {
      const ids = new Set(nodes.map(({ id }) => id));
      // Only a node that was here and is gone was deleted; a Space that is still loading lost nothing.
      const deleted =
        spaceId === previousSpaceId
          ? new Set(previous.filter(({ id }) => !ids.has(id)).map(({ id }) => id))
          : new Set();
      for (const { id, submission, references } of all.value) {
        // Done once the output it asked for stands in its frame.
        if (typeof submission === "object" && ids.has(runOutputNodeId(submission.runId))) discard(id);
        else if (references.some((reference) => deleted.has(reference)))
          patch(id, { references: references.filter((reference) => !deleted.has(reference)) });
      }
    },
  );
  watch(() => space.activeSpaceId, deactivate);

  return {
    generators,
    active,
    picking,
    open,
    takePromptFocus,
    activate,
    deactivate,
    release,
    startPicking,
    stopPicking,
    update,
    move,
    addReferences,
    removeReference,
    discard,
    generate,
  };
});

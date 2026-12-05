import { useQuery } from "@tanstack/vue-query";
import { storeToRefs } from "pinia";
import { computed, toValue, type MaybeRefOrGetter } from "vue";

import { resolveExecutionTarget } from "../../../../../foundation/ai/ai-execution";
import { useAiSettingsStore } from "../../../../../foundation/ai/ai-settings-store";
import { modelSpecQueryOptions } from "../../../../../foundation/ai/model-spec";
import type { ModelSpec } from "../../../../../shared/contracts/generated/ai/ModelSpec";
import type { CanvasGenerator } from "../canvas-generator";
import { GENERATOR_KINDS } from "../generator-kinds";
import { generatorSpec, type GeneratorSpec } from "../generator-spec";

/**
 * What the executor a generator points at accepts. A chosen target names a connection and one of
 * its models, which the AI settings resolve to a provider and an identifier, and the catalog
 * answers with that model's spec.
 *
 * `published` stays undefined while that spec is unknown — a desktop Agent has none to ask, and a
 * model's arrives once — so `spec` offers the product's whole vocabulary until a model narrows it.
 * No surface invents a list of its own, and nothing is narrowed on a guess.
 */
export function useGeneratorSpec(generator: MaybeRefOrGetter<CanvasGenerator>) {
  const store = useAiSettingsStore();
  const { settings, ready } = storeToRefs(store);
  const executor = computed(() => {
    const { kind, target } = toValue(generator);
    if (!ready.value) return undefined;
    return resolveExecutionTarget(settings.value, GENERATOR_KINDS[kind].purpose, target);
  });
  const described = useQuery(
    modelSpecQueryOptions(
      () => (executor.value?.type === "model" ? executor.value.connection.provider : undefined),
      () => (executor.value?.type === "model" ? executor.value.model.model : undefined),
    ),
  );
  const published = computed<ModelSpec | undefined>(() => described.data.value);
  const spec = computed<GeneratorSpec>(() => generatorSpec(toValue(generator).kind, published.value));
  return { spec, published };
}

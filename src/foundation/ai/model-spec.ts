import { queryOptions } from "@tanstack/vue-query";
import { computed, toValue, type MaybeRefOrGetter } from "vue";

import type { ModelSpec } from "../../shared/contracts/generated/ai/ModelSpec";
import type { ProviderId } from "../../shared/contracts/generated/ai/ProviderId";
import { invokeCommand } from "../ipc/invoke-command";

export function describeModelSpec(provider: ProviderId, model: string): Promise<ModelSpec> {
  return invokeCommand<ModelSpec>("plugin:ai|get_model_spec", { provider, model });
}

export function modelSpecQueryOptions(
  provider: MaybeRefOrGetter<ProviderId | undefined>,
  model: MaybeRefOrGetter<string | undefined>,
) {
  return queryOptions({
    queryKey: computed(() => ["ai", "model-spec", toValue(provider), toValue(model)]),
    queryFn: () => {
      const requestedProvider = toValue(provider);
      const requestedModel = toValue(model)?.trim();
      if (!requestedProvider || !requestedModel) {
        throw new Error("A model spec was requested without a provider and an identifier");
      }
      return describeModelSpec(requestedProvider, requestedModel);
    },
    enabled: computed(() => Boolean(toValue(provider) && toValue(model)?.trim())),
    staleTime: Infinity,
  });
}

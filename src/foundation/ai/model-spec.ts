import { queryOptions } from "@tanstack/vue-query";
import { computed, toValue, type MaybeRefOrGetter } from "vue";
import { z } from "zod";

import type { ImageModelSpec } from "../../shared/contracts/generated/ai/ImageModelSpec";
import type { ModelSpec } from "../../shared/contracts/generated/ai/ModelSpec";
import type { ProviderId } from "../../shared/contracts/generated/ai/ProviderId";
import type { VideoModelSpec } from "../../shared/contracts/generated/ai/VideoModelSpec";
import {
  chatModelTraits,
  imageAspectRatios,
  imageInputModes,
  modelKinds,
  modelSpecProvenances,
  videoAspectRatios,
  videoInputModes,
} from "../../shared/contracts/generated/core/contract-values";
import { invokeCommand } from "../ipc/invoke-command";

const imageModelSpecSchema: z.ZodType<ImageModelSpec> = z
  .object({
    inputModes: z.array(z.enum(imageInputModes)),
    aspectRatios: z.array(z.enum(imageAspectRatios)),
    maxReferenceImages: z.number().int().min(0).max(255),
    maxBytesPerImage: z.number().int().min(0),
  })
  .strict();

const videoModelSpecSchema: z.ZodType<VideoModelSpec> = z
  .object({
    inputModes: z.array(z.enum(videoInputModes)),
    aspectRatios: z.array(z.enum(videoAspectRatios)),
    durationsSeconds: z.array(z.number().int().min(1)).min(1),
    maxReferenceImages: z.number().int().min(0).max(255),
    maxBytesPerImage: z.number().int().min(0),
  })
  .strict();

const modelSpecSchema: z.ZodType<ModelSpec> = z
  .object({
    kind: z.enum(modelKinds),
    traits: z.array(z.enum(chatModelTraits)),
    image: imageModelSpecSchema.nullable(),
    video: videoModelSpecSchema.nullable(),
    provenance: z.enum(modelSpecProvenances),
  })
  .strict();

export async function describeModelSpec(provider: ProviderId, model: string): Promise<ModelSpec> {
  return modelSpecSchema.parse(
    await invokeCommand<ModelSpec>("plugin:ai|get_model_spec", { provider, model }),
  );
}

export function modelSpecQueryOptions(
  provider: MaybeRefOrGetter<ProviderId | undefined>,
  model: MaybeRefOrGetter<string | undefined>,
) {
  return queryOptions({
    queryKey: computed(() => ["ai", "model-spec", toValue(provider), toValue(model)]),
    queryFn: async () => {
      const requested = { provider: toValue(provider), model: toValue(model)?.trim() };
      if (!requested.provider || !requested.model)
        throw new Error("A model spec was requested without a provider and an identifier");
      return describeModelSpec(requested.provider, requested.model);
    },
    enabled: computed(() => Boolean(toValue(provider) && toValue(model)?.trim())),
    staleTime: Infinity,
  });
}

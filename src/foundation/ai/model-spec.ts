import { queryOptions } from "@tanstack/vue-query";
import { computed, toValue, type MaybeRefOrGetter } from "vue";
import { z } from "zod";

import type { ImageModelSpec } from "../../shared/contracts/generated/ai/ImageModelSpec";
import type { ModelSpec } from "../../shared/contracts/generated/ai/ModelSpec";
import type { ProviderKind } from "../../shared/contracts/generated/ai/ProviderKind";
import type { VideoModelSpec } from "../../shared/contracts/generated/ai/VideoModelSpec";
import {
  executionCapabilities,
  imageAspectRatios,
  imageInputModes,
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
    capabilities: z.array(z.enum(executionCapabilities)),
    image: imageModelSpecSchema.nullable(),
    video: videoModelSpecSchema.nullable(),
    provenance: z.enum(modelSpecProvenances),
  })
  .strict();

/**
 * What one model accepts, as the Rust catalog publishes it. The catalog is
 * static for the life of the process, so a spec is asked for once per provider
 * and identifier and never goes stale.
 */
async function describeModelSpec(provider: ProviderKind, model: string): Promise<ModelSpec> {
  return modelSpecSchema.parse(
    await invokeCommand<ModelSpec>("plugin:ai|describe_model_spec", { provider, model }),
  );
}

export function modelSpecQueryOptions(
  provider: MaybeRefOrGetter<ProviderKind | undefined>,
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

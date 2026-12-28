import { describe, expect, it } from "vitest";

import type { AiModelDefinition } from "../../../../../shared/contracts/generated/ai/AiModelDefinition";
import type { ProviderModelOption } from "../../../../../shared/contracts/generated/ai/ProviderModelOption";
import { planSyncedModels, selectSyncCandidates } from "../model-sync";

describe("managed cloud model sync planning", () => {
  it("keeps all managed remote models without 20-item truncation and reconciles drifted kinds, traits, and default names", () => {
    const existing: AiModelDefinition[] = [
      {
        id: "existing-video-id",
        name: "doubao/doubao-seedance-2-5",
        model: "doubao/doubao-seedance-2-5",
        kind: "text",
        traits: [],
      },
      {
        id: "existing-custom-name-id",
        name: "My Custom Flash",
        model: "deepseek/deepseek-flash",
        kind: "text",
        traits: [],
      },
    ];

    const remote: ProviderModelOption[] = [
      {
        id: "doubao/doubao-seedance-2-5",
        displayName: "Doubao Seedance 2.5",
        kind: "video",
      },
      {
        id: "deepseek/deepseek-flash",
        displayName: "DeepSeek V4.1 Flash",
        kind: "text",
        traits: ["tools", "reasoning"],
      },
      {
        id: "grok/grok-imagine-image",
        displayName: "Grok Imagine Image",
        kind: "image",
      },
      ...Array.from({ length: 23 }, (_, i) => ({
        id: `provider/chat-${i}`,
        displayName: `Chat ${i}`,
        kind: "text" as const,
        traits: ["tools" as const, "vision" as const],
      })),
    ];

    const { candidates, truncatedCount } = selectSyncCandidates({
      remoteModels: remote,
      existingModels: existing,
      managed: true,
    });
    expect(candidates).toHaveLength(26);
    expect(truncatedCount).toBe(0);

    const plan = planSyncedModels({
      candidates,
      specs: candidates.map(() => undefined),
      existingModels: existing,
      allowedKinds: ["text", "image", "video"],
      managed: true,
      truncatedCount,
    });

    expect(plan.additions).toHaveLength(24);
    expect(plan.additions.find((m) => m.model === "grok/grok-imagine-image")).toMatchObject({
      name: "Grok Imagine Image",
      kind: "image",
      traits: [],
    });
    expect(plan.updates).toEqual([
      {
        id: "existing-video-id",
        name: "Doubao Seedance 2.5",
        model: "doubao/doubao-seedance-2-5",
        kind: "video",
        traits: [],
      },
      {
        id: "existing-custom-name-id",
        name: "My Custom Flash",
        model: "deepseek/deepseek-flash",
        kind: "text",
        traits: ["tools", "reasoning"],
      },
    ]);
    expect(plan.skippedCount).toBe(0);
    expect(plan.truncatedCount).toBe(0);
  });
});

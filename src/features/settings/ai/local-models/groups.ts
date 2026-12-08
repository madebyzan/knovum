import { groupBy } from "es-toolkit";

import type { LocalModelAvailability } from "../../../../shared/contracts/generated/ai/LocalModelAvailability";
import type { LocalModelCapability } from "../../../../shared/contracts/generated/ai/LocalModelCapability";
import type { LocalModelGroup } from "../../../../shared/contracts/generated/ai/LocalModelGroup";

const GROUP_ORDER: readonly LocalModelGroup[] = ["knowledge", "audio", "images"];

export function buildLocalModelGroups(models: readonly LocalModelAvailability[]) {
  return GROUP_ORDER.flatMap((id) => {
    const groupModels = models.filter((model) => model.group === id);
    if (!groupModels.length) return [];
    const capabilities = Object.entries(groupBy(groupModels, (model) => model.capability)).map(
      ([capability, capabilityModels]) => ({
        id: capability as LocalModelCapability,
        models: capabilityModels,
      }),
    );
    return [{ id, capabilities }];
  });
}

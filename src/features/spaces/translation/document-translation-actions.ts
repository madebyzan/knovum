import { admitAiRequirements } from "../../../foundation/ai/ai-readiness-admission";
import { i18n } from "../../../foundation/i18n/instance";
import type { TaskTarget } from "../../../shared/contracts/generated/ai/TaskTarget";
import { toast } from "../../../shared/ui/toast";
import { creationSources } from "../actions/catalog/creation-source";
import { startDerivationAction } from "../actions/start-action";
import type { TranslationTarget } from "../ai/translation";
import type { SpaceCanvasNode } from "../model/nodes/canvas-node";

/** Starts a durable `translate-document` derivation in the source node's original format. */
export async function startDocumentTranslation(
  node: SpaceCanvasNode,
  targetLanguage: TranslationTarget,
  executionTarget?: TaskTarget,
) {
  const admitted = await admitAiRequirements([
    { kind: "routed", purpose: "translation", target: executionTarget },
  ]);
  if (!admitted) return undefined;
  const sources = creationSources([node]);
  if (!sources.length) {
    toast.error(i18n.global.t("spaces.translation.errors.noContent"));
    return undefined;
  }
  const title = i18n.global.t("spaces.translation.runTitle", { title: node.data.title });
  return startDerivationAction({
    actionId: "translate-document",
    sources,
    parameters: { targetLanguage },
    title,
    target: executionTarget,
  });
}

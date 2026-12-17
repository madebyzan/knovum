import { invokeCommand } from "../../../../foundation/ipc/invoke-command";
import type { DerivationComparisonInput } from "../../../../shared/contracts/generated/spaces/DerivationComparisonInput";

export function isDerivationComparable(nodeId: string) {
  return invokeCommand<boolean>("plugin:spaces|check_derivation_comparable", { nodeId });
}

export function prepareDerivationComparison(nodeId: string) {
  return invokeCommand<DerivationComparisonInput>("plugin:spaces|prepare_derivation_comparison", { nodeId });
}

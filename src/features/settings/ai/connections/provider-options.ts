import type { ProviderDescriptor } from "../../../../shared/contracts/generated/ai/ProviderDescriptor";
import type { ProviderKind } from "../../../../shared/contracts/generated/ai/ProviderKind";

export interface AiProviderOption {
  readonly value: ProviderKind;
  readonly label: string;
}

export function providerOptions(providers: readonly ProviderDescriptor[]): readonly AiProviderOption[] {
  return providers.map(({ id, displayName }) => ({ value: id, label: displayName }));
}

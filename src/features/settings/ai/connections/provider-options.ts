import type { ProviderDescriptor } from "../../../../shared/contracts/generated/ai/ProviderDescriptor";
import type { ProviderId } from "../../../../shared/contracts/generated/ai/ProviderId";

interface AiProviderOption {
  readonly value: ProviderId;
  readonly label: string;
}

export function providerOptions(providers: readonly ProviderDescriptor[]): readonly AiProviderOption[] {
  return providers.map(({ id, displayName }) => ({ value: id, label: displayName }));
}

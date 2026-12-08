import { gatewayConfig } from "../../../shared/contracts/generated/settings/contract-values";

export const DEFAULT_GATEWAY_PORT = gatewayConfig.defaultPort;
export const MAX_EXTENSION_IDS = gatewayConfig.maxExtensionIds;
export const MAX_CLIENT_NAME_LENGTH = gatewayConfig.maxClientNameLength;

const EXTENSION_ID_PATTERN = /^[A-Za-z0-9_.@{}-]+$/u;

export function buildGatewayEndpoints(port: number): { mcpUrl: string; bridgeUrl: string } {
  const origin = `http://${gatewayConfig.host}:${port}`;
  return {
    mcpUrl: `${origin}${gatewayConfig.mcpPath}`,
    bridgeUrl: `${origin}${gatewayConfig.bridgePath}`,
  };
}

export function validateGatewayPort(
  raw: string,
): { valid: true; port: number } | { valid: false; errorKey: string } {
  const trimmed = raw.trim();
  if (!/^\d+$/u.test(trimmed)) {
    return { valid: false, errorKey: "settings.localGateway.validation.portInvalid" };
  }
  const port = Number(trimmed);
  if (!Number.isInteger(port) || port < gatewayConfig.minPort || port > gatewayConfig.maxPort) {
    return { valid: false, errorKey: "settings.localGateway.validation.portRange" };
  }
  return { valid: true, port };
}

export function validateExtensionId(
  raw: string,
  existing: readonly string[],
): { valid: true; id: string } | { valid: false; errorKey: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, errorKey: "settings.localGateway.validation.extensionIdRequired" };
  }
  if (existing.length >= gatewayConfig.maxExtensionIds) {
    return { valid: false, errorKey: "settings.localGateway.validation.extensionIdLimit" };
  }
  if (trimmed.length > gatewayConfig.maxExtensionIdLength || !EXTENSION_ID_PATTERN.test(trimmed)) {
    return { valid: false, errorKey: "settings.localGateway.validation.extensionIdInvalid" };
  }
  if (existing.some((entry) => entry.toLowerCase() === trimmed.toLowerCase())) {
    return { valid: false, errorKey: "settings.localGateway.validation.extensionIdDuplicate" };
  }
  return { valid: true, id: trimmed };
}

export function validateClientName(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return "settings.localGateway.validation.nameRequired";
  if (trimmed.length > gatewayConfig.maxClientNameLength) {
    return "settings.localGateway.validation.nameTooLong";
  }
  return undefined;
}

export function validateSpaceScope(selected: readonly string[] | null): string | undefined {
  if (selected !== null && selected.length === 0) {
    return "settings.localGateway.validation.spaceScopeRequired";
  }
  return undefined;
}

import type { GatewayAccessLevel } from "../../../shared/contracts/generated/settings/GatewayAccessLevel";
import type { GatewayAuditOperation } from "../../../shared/contracts/generated/settings/GatewayAuditOperation";
import type { GatewayAuditOutcome } from "../../../shared/contracts/generated/settings/GatewayAuditOutcome";
import type { GatewayClientSurface } from "../../../shared/contracts/generated/settings/GatewayClientSurface";
import type { LocalGatewayStatus } from "../../../shared/contracts/generated/settings/LocalGatewayStatus";
import type { SelectOption } from "../../../shared/ui/UiSelect.vue";

interface GatewayStatusPresentation {
  pillClass: string;
  dotClass: string;
  label: string;
}

export function resolveGatewayStatusPresentation(
  status: LocalGatewayStatus,
  translate: (key: string, params?: Record<string, unknown>) => string,
): GatewayStatusPresentation {
  if (status.lastError) {
    return {
      pillClass: "bg-surface-danger-subtle text-fg-danger",
      dotClass: "bg-fg-danger",
      label: translate("settings.localGateway.service.statusError"),
    };
  }
  if (status.running) {
    return {
      pillClass: "bg-surface-success-subtle text-fg-success",
      dotClass: "bg-fg-success",
      label: translate("settings.localGateway.service.statusRunning", {
        port: status.boundPort ?? status.port,
      }),
    };
  }
  return {
    pillClass: "bg-surface-control text-fg-secondary",
    dotClass: "bg-fg-tertiary",
    label: translate("settings.localGateway.service.statusStopped"),
  };
}

export const GATEWAY_SURFACE_LABEL_KEYS: Record<GatewayClientSurface, string> = {
  external_mcp: "settings.localGateway.surfaces.externalMcp",
  local_bridge: "settings.localGateway.surfaces.localBridge",
};

export const GATEWAY_SURFACE_DESCRIPTION_KEYS: Record<GatewayClientSurface, string> = {
  external_mcp: "settings.localGateway.surfaces.externalMcpDescription",
  local_bridge: "settings.localGateway.surfaces.localBridgeDescription",
};

export const GATEWAY_ACCESS_LEVEL_LABEL_KEYS: Record<GatewayAccessLevel, string> = {
  read_only: "settings.localGateway.accessLevels.readOnly",
  capture: "settings.localGateway.accessLevels.capture",
  read_write: "settings.localGateway.accessLevels.readWrite",
};

export const GATEWAY_ACCESS_LEVEL_DESCRIPTION_KEYS: Record<GatewayAccessLevel, string> = {
  read_only: "settings.localGateway.accessLevels.readOnlyDescription",
  capture: "settings.localGateway.accessLevels.captureDescription",
  read_write: "settings.localGateway.accessLevels.readWriteDescription",
};

export const GATEWAY_AUDIT_OPERATION_KEYS: Record<GatewayAuditOperation, string> = {
  pair_exchange: "settings.localGateway.audit.operations.pairExchange",
  capture: "settings.localGateway.audit.operations.capture",
  knowledge_match: "settings.localGateway.audit.operations.knowledgeMatch",
  bridge_auth: "settings.localGateway.audit.operations.bridgeAuth",
  mcp_auth: "settings.localGateway.audit.operations.mcpAuth",
  mcp_rpc: "settings.localGateway.audit.operations.mcpRpc",
  oauth_authorize: "settings.localGateway.audit.operations.oauthAuthorize",
  oauth_token: "settings.localGateway.audit.operations.oauthToken",
  publish_dispatch: "settings.localGateway.audit.operations.publishDispatch",
};

export const GATEWAY_AUDIT_OUTCOME_KEYS: Record<GatewayAuditOutcome, string> = {
  ok: "settings.localGateway.audit.outcomes.ok",
  deduplicated: "settings.localGateway.audit.outcomes.deduplicated",
  denied: "settings.localGateway.audit.outcomes.denied",
  error: "settings.localGateway.audit.outcomes.error",
};

export const GATEWAY_SYSTEM_ACTOR_KEYS: Record<string, string> = {
  unauthenticated: "settings.localGateway.audit.actors.unauthenticated",
  pairing: "settings.localGateway.audit.actors.pairing",
};

export function buildGatewaySurfaceOptions(
  translate: (key: string) => string,
): SelectOption<GatewayClientSurface>[] {
  return [
    {
      value: "external_mcp",
      label: translate(GATEWAY_SURFACE_LABEL_KEYS.external_mcp),
      description: translate(GATEWAY_SURFACE_DESCRIPTION_KEYS.external_mcp),
    },
    {
      value: "local_bridge",
      label: translate(GATEWAY_SURFACE_LABEL_KEYS.local_bridge),
      description: translate(GATEWAY_SURFACE_DESCRIPTION_KEYS.local_bridge),
    },
  ];
}

export function buildGatewayAccessLevelOptions(
  translate: (key: string) => string,
): SelectOption<GatewayAccessLevel>[] {
  return [
    {
      value: "read_only",
      label: translate(GATEWAY_ACCESS_LEVEL_LABEL_KEYS.read_only),
      description: translate(GATEWAY_ACCESS_LEVEL_DESCRIPTION_KEYS.read_only),
    },
    {
      value: "capture",
      label: translate(GATEWAY_ACCESS_LEVEL_LABEL_KEYS.capture),
      description: translate(GATEWAY_ACCESS_LEVEL_DESCRIPTION_KEYS.capture),
    },
    {
      value: "read_write",
      label: translate(GATEWAY_ACCESS_LEVEL_LABEL_KEYS.read_write),
      description: translate(GATEWAY_ACCESS_LEVEL_DESCRIPTION_KEYS.read_write),
    },
  ];
}

import { invokeCommand } from "../../foundation/ipc/invoke-command";
import type { CompanionExtensionStatus } from "../../shared/contracts/generated/settings/CompanionExtensionStatus";
import type { CreateGatewayClientRequest } from "../../shared/contracts/generated/settings/CreateGatewayClientRequest";
import type { CreatePairingChallengeRequest } from "../../shared/contracts/generated/settings/CreatePairingChallengeRequest";
import type { DecideCompanionApprovalRequest } from "../../shared/contracts/generated/settings/DecideCompanionApprovalRequest";
import type { DecideOAuthAuthorizationRequest } from "../../shared/contracts/generated/settings/DecideOAuthAuthorizationRequest";
import type { GatewayAuditEvent } from "../../shared/contracts/generated/settings/GatewayAuditEvent";
import type { GatewayClient } from "../../shared/contracts/generated/settings/GatewayClient";
import type { IssuedGatewayClient } from "../../shared/contracts/generated/settings/IssuedGatewayClient";
import type { LocalGatewayStatus } from "../../shared/contracts/generated/settings/LocalGatewayStatus";
import type { PairingChallenge } from "../../shared/contracts/generated/settings/PairingChallenge";
import type { PendingCompanionApproval } from "../../shared/contracts/generated/settings/PendingCompanionApproval";
import type { PendingOAuthAuthorization } from "../../shared/contracts/generated/settings/PendingOAuthAuthorization";
import type { UpdateGatewayClientRequest } from "../../shared/contracts/generated/settings/UpdateGatewayClientRequest";
import type { UpdateGatewaySettingsRequest } from "../../shared/contracts/generated/settings/UpdateGatewaySettingsRequest";

export interface GatewaySpaceOption {
  readonly id: string;
  readonly kind: string;
  readonly title: string;
  readonly archivedAt?: number | null;
}

export const LOCAL_GATEWAY_QUERY_KEYS = {
  status: ["settings", "localGateway", "status"] as const,
  companionExtension: ["settings", "localGateway", "companionExtension"] as const,
  clients: ["settings", "localGateway", "clients"] as const,
  pairing: ["settings", "localGateway", "pairing"] as const,
  auditLog: ["settings", "localGateway", "auditLog"] as const,
  spaces: ["settings", "localGateway", "spaces"] as const,
};

export function loadLocalGatewayStatus(): Promise<LocalGatewayStatus> {
  return invokeCommand<LocalGatewayStatus>("plugin:local-gateway|get_status");
}

export function updateLocalGatewaySettings(
  request: UpdateGatewaySettingsRequest,
): Promise<LocalGatewayStatus> {
  return invokeCommand<LocalGatewayStatus>("plugin:local-gateway|update_settings", { request });
}

export function listGatewayClients(): Promise<GatewayClient[]> {
  return invokeCommand<GatewayClient[]>("plugin:local-gateway|list_clients");
}

export function createGatewayClient(request: CreateGatewayClientRequest): Promise<IssuedGatewayClient> {
  return invokeCommand<IssuedGatewayClient>("plugin:local-gateway|create_client", { request });
}

export function updateGatewayClient(request: UpdateGatewayClientRequest): Promise<GatewayClient> {
  return invokeCommand<GatewayClient>("plugin:local-gateway|update_client", { request });
}

export function rotateGatewayClientToken(clientId: string): Promise<IssuedGatewayClient> {
  return invokeCommand<IssuedGatewayClient>("plugin:local-gateway|rotate_client_token", {
    clientId,
  });
}

export function revokeGatewayClient(clientId: string): Promise<void> {
  return invokeCommand<void>("plugin:local-gateway|revoke_client", { clientId });
}

export function createGatewayPairingChallenge(
  request: CreatePairingChallengeRequest,
): Promise<PairingChallenge> {
  return invokeCommand<PairingChallenge>("plugin:local-gateway|create_pairing_challenge", {
    request,
  });
}

export function loadGatewayPairingChallenge(): Promise<PairingChallenge | null> {
  return invokeCommand<PairingChallenge | null>("plugin:local-gateway|get_pairing_challenge");
}

export function cancelGatewayPairingChallenge(): Promise<void> {
  return invokeCommand<void>("plugin:local-gateway|cancel_pairing_challenge");
}

export function listGatewayAuditLog(limit = 50): Promise<GatewayAuditEvent[]> {
  return invokeCommand<GatewayAuditEvent[]>("plugin:local-gateway|list_audit_events", { limit });
}

export function clearGatewayAuditLog(): Promise<void> {
  return invokeCommand<void>("plugin:local-gateway|clear_audit_log");
}

export function loadPendingOAuthAuthorization(): Promise<PendingOAuthAuthorization | null> {
  return invokeCommand<PendingOAuthAuthorization | null>(
    "plugin:local-gateway|get_pending_oauth_authorization",
  );
}

export function decideOAuthAuthorization(
  request: DecideOAuthAuthorizationRequest,
): Promise<PendingOAuthAuthorization | null> {
  return invokeCommand<PendingOAuthAuthorization | null>("plugin:local-gateway|decide_oauth_authorization", {
    request,
  });
}

export function loadPendingCompanionApproval(): Promise<PendingCompanionApproval | null> {
  return invokeCommand<PendingCompanionApproval | null>(
    "plugin:local-gateway|get_pending_companion_approval",
  );
}

export function decideCompanionApproval(
  request: DecideCompanionApprovalRequest,
): Promise<PendingCompanionApproval | null> {
  return invokeCommand<PendingCompanionApproval | null>("plugin:local-gateway|decide_companion_approval", {
    request,
  });
}

export function loadCompanionExtensionStatus(): Promise<CompanionExtensionStatus> {
  return invokeCommand<CompanionExtensionStatus>("plugin:local-gateway|get_companion_extension_status");
}

export function openCompanionExtensionDir(): Promise<CompanionExtensionStatus> {
  return invokeCommand<CompanionExtensionStatus>("plugin:local-gateway|open_companion_extension_dir");
}

export async function listSelectableGatewaySpaces(): Promise<GatewaySpaceOption[]> {
  const spaces = await invokeCommand<GatewaySpaceOption[]>("plugin:spaces|list_spaces");
  return spaces.filter((space) => space.archivedAt === undefined || space.archivedAt === null);
}

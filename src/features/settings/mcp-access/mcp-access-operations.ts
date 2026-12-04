import { invokeCommand } from "../../../foundation/ipc/invoke-command";
import type { McpClientAccess } from "../contracts/generated/McpClientAccess";
import type { McpClientConsent } from "../contracts/generated/McpClientConsent";
import type { McpClientConsentDecision } from "../contracts/generated/McpClientConsentDecision";

export const CONSENT_EVENT = "knovum://mcp-client-consent";
export const CONSENT_CLOSED_EVENT = "knovum://mcp-client-consent-closed";

export function getMcpClientAccess() {
  return invokeCommand<McpClientAccess>("plugin:spaces|get_mcp_client_access");
}

export function updateMcpClientAccess(enabled: boolean, port: number) {
  return invokeCommand<McpClientAccess>("plugin:spaces|update_mcp_client_access", { enabled, port });
}

export function revokeMcpClient(authorizationId: string) {
  return invokeCommand<void>("plugin:spaces|revoke_mcp_client", { authorizationId });
}

export function listMcpClientConsents() {
  return invokeCommand<McpClientConsent[]>("plugin:spaces|list_mcp_client_consents");
}

export function decideMcpClientConsent(consentId: string, decision: McpClientConsentDecision) {
  return invokeCommand<void>("plugin:spaces|decide_mcp_client_consent", { consentId, decision });
}

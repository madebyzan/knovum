import { toast } from "vue-sonner";

import { confirmAction } from "../../../foundation/confirm-action/confirm-action";
import { getErrorMessage } from "../../../foundation/errors/error-format";
import type { CreateGatewayClientRequest } from "../../../shared/contracts/generated/settings/CreateGatewayClientRequest";
import type { CreatePairingChallengeRequest } from "../../../shared/contracts/generated/settings/CreatePairingChallengeRequest";
import type { GatewayClient } from "../../../shared/contracts/generated/settings/GatewayClient";
import type { IssuedGatewayClient } from "../../../shared/contracts/generated/settings/IssuedGatewayClient";
import type { UpdateGatewayClientRequest } from "../../../shared/contracts/generated/settings/UpdateGatewayClientRequest";
import type { UpdateGatewaySettingsRequest } from "../../../shared/contracts/generated/settings/UpdateGatewaySettingsRequest";
import type { useLocalGateway } from "./use-local-gateway";

export function createLocalGatewayActions(
  gateway: ReturnType<typeof useLocalGateway>,
  translate: (key: string, params?: Record<string, unknown>) => string,
) {
  async function saveSettings(request: UpdateGatewaySettingsRequest): Promise<boolean> {
    try {
      const nextStatus = await gateway.updateSettingsMutation.mutateAsync(request);
      if (nextStatus.lastError) {
        toast.error(nextStatus.lastError);
        return false;
      }
      toast.success(translate("settings.localGateway.toasts.settingsSaved"));
      return true;
    } catch (error) {
      toast.error(getErrorMessage(error));
      return false;
    }
  }

  async function createClient(request: CreateGatewayClientRequest): Promise<IssuedGatewayClient | null> {
    try {
      const issued = await gateway.createClientMutation.mutateAsync(request);
      toast.success(translate("settings.localGateway.toasts.clientCreated"));
      return issued;
    } catch (error) {
      toast.error(getErrorMessage(error));
      return null;
    }
  }

  async function updateClient(request: UpdateGatewayClientRequest): Promise<boolean> {
    try {
      await gateway.updateClientMutation.mutateAsync(request);
      toast.success(translate("settings.localGateway.toasts.clientUpdated"));
      return true;
    } catch (error) {
      toast.error(getErrorMessage(error));
      return false;
    }
  }

  async function rotateClientToken(client: GatewayClient): Promise<IssuedGatewayClient | null> {
    const confirmed = await confirmAction({
      title: translate("settings.localGateway.confirm.rotateTitle"),
      description: translate("settings.localGateway.confirm.rotateDescription", {
        name: client.name,
      }),
      confirmLabel: translate("settings.localGateway.clients.rotateAction"),
      danger: true,
    });
    if (!confirmed) return null;
    try {
      const issued = await gateway.rotateTokenMutation.mutateAsync(client.id);
      toast.success(translate("settings.localGateway.toasts.tokenRotated"));
      return issued;
    } catch (error) {
      toast.error(getErrorMessage(error));
      return null;
    }
  }

  async function revokeClient(client: GatewayClient): Promise<void> {
    const confirmed = await confirmAction({
      title: translate("settings.localGateway.confirm.revokeTitle"),
      description: translate("settings.localGateway.confirm.revokeDescription", {
        name: client.name,
      }),
      confirmLabel: translate("settings.localGateway.clients.revokeAction"),
      danger: true,
    });
    if (!confirmed) return;
    try {
      await gateway.revokeClientMutation.mutateAsync(client.id);
      toast.success(translate("settings.localGateway.toasts.clientRevoked"));
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  }

  async function generatePairing(request: CreatePairingChallengeRequest): Promise<void> {
    try {
      await gateway.createPairingMutation.mutateAsync(request);
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  }

  async function cancelPairing(): Promise<void> {
    try {
      await gateway.cancelPairingMutation.mutateAsync();
      toast.success(translate("settings.localGateway.toasts.pairingCancelled"));
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  }

  async function clearAudit(): Promise<void> {
    const confirmed = await confirmAction({
      title: translate("settings.localGateway.confirm.clearAuditTitle"),
      description: translate("settings.localGateway.confirm.clearAuditDescription"),
      confirmLabel: translate("settings.localGateway.audit.clearAction"),
      danger: true,
    });
    if (!confirmed) return;
    try {
      await gateway.clearAuditMutation.mutateAsync();
      toast.success(translate("settings.localGateway.toasts.auditCleared"));
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  }

  return {
    saveSettings,
    createClient,
    updateClient,
    rotateClientToken,
    revokeClient,
    generatePairing,
    cancelPairing,
    clearAudit,
  };
}

import { useMutation, useQuery, useQueryClient } from "@tanstack/vue-query";
import { computed, onScopeDispose, ref } from "vue";

import { logDesktopError } from "../../foundation/desktop/logger";
import { formatErrorDiagnostic } from "../../foundation/errors/error-format";
import { listenEvent } from "../../foundation/ipc/listen-event";
import { createAsyncDisposer } from "../../foundation/lifecycle/async-disposer";
import { tauriEvents } from "../../shared/contracts/generated/core/tauri-events";
import type { CreateGatewayClientRequest } from "../../shared/contracts/generated/settings/CreateGatewayClientRequest";
import type { CreatePairingChallengeRequest } from "../../shared/contracts/generated/settings/CreatePairingChallengeRequest";
import type { UpdateGatewayClientRequest } from "../../shared/contracts/generated/settings/UpdateGatewayClientRequest";
import type { UpdateGatewaySettingsRequest } from "../../shared/contracts/generated/settings/UpdateGatewaySettingsRequest";
import {
  cancelGatewayPairingChallenge,
  clearGatewayAuditLog,
  createGatewayClient,
  createGatewayPairingChallenge,
  loadCompanionExtensionStatus,
  loadGatewayPairingChallenge,
  loadLocalGatewayStatus,
  listGatewayAuditLog,
  listGatewayClients,
  listSelectableGatewaySpaces,
  LOCAL_GATEWAY_QUERY_KEYS,
  openCompanionExtensionDir,
  revokeGatewayClient,
  rotateGatewayClientToken,
  updateGatewayClient,
  updateLocalGatewaySettings,
} from "./local-gateway-operations";

export function useLocalGateway() {
  const queryClient = useQueryClient();
  const lastPairedClientName = ref<string | null>(null);

  const statusQuery = useQuery({
    queryKey: LOCAL_GATEWAY_QUERY_KEYS.status,
    queryFn: loadLocalGatewayStatus,
  });

  const companionExtensionQuery = useQuery({
    queryKey: LOCAL_GATEWAY_QUERY_KEYS.companionExtension,
    queryFn: loadCompanionExtensionStatus,
  });

  const clientsQuery = useQuery({
    queryKey: LOCAL_GATEWAY_QUERY_KEYS.clients,
    queryFn: listGatewayClients,
  });

  const pairingQuery = useQuery({
    queryKey: LOCAL_GATEWAY_QUERY_KEYS.pairing,
    queryFn: loadGatewayPairingChallenge,
  });

  const auditLogQuery = useQuery({
    queryKey: LOCAL_GATEWAY_QUERY_KEYS.auditLog,
    queryFn: () => listGatewayAuditLog(50),
  });

  const spacesQuery = useQuery({
    queryKey: LOCAL_GATEWAY_QUERY_KEYS.spaces,
    queryFn: listSelectableGatewaySpaces,
  });

  const gatewaySubscription = createAsyncDisposer();
  void gatewaySubscription
    .attach(
      listenEvent(tauriEvents.localGatewayChanged, (event) => {
        if (event.kind === "pairing") {
          if (event.clientName) {
            lastPairedClientName.value = event.clientName;
          }
          void Promise.all([
            queryClient.invalidateQueries({ queryKey: LOCAL_GATEWAY_QUERY_KEYS.pairing }),
            queryClient.invalidateQueries({ queryKey: LOCAL_GATEWAY_QUERY_KEYS.clients }),
            queryClient.invalidateQueries({ queryKey: LOCAL_GATEWAY_QUERY_KEYS.auditLog }),
          ]);
          return;
        }
        if (event.kind === "clients") {
          void Promise.all([
            queryClient.invalidateQueries({ queryKey: LOCAL_GATEWAY_QUERY_KEYS.clients }),
            queryClient.invalidateQueries({ queryKey: LOCAL_GATEWAY_QUERY_KEYS.auditLog }),
          ]);
          return;
        }
        if (event.kind === "audit") {
          void queryClient.invalidateQueries({ queryKey: LOCAL_GATEWAY_QUERY_KEYS.auditLog });
        }
      }),
    )
    .catch((cause) => {
      void logDesktopError(`Local gateway event subscription failed: ${formatErrorDiagnostic(cause)}`);
    });
  onScopeDispose(() => {
    gatewaySubscription.dispose();
  });

  const updateSettingsMutation = useMutation({
    mutationFn: (request: UpdateGatewaySettingsRequest) => updateLocalGatewaySettings(request),
    onSuccess: async (nextStatus) => {
      queryClient.setQueryData(LOCAL_GATEWAY_QUERY_KEYS.status, nextStatus);
      if (!nextStatus.enabled) {
        await queryClient.invalidateQueries({ queryKey: LOCAL_GATEWAY_QUERY_KEYS.pairing });
      }
    },
  });

  const createClientMutation = useMutation({
    mutationFn: (request: CreateGatewayClientRequest) => createGatewayClient(request),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: LOCAL_GATEWAY_QUERY_KEYS.clients });
    },
  });

  const updateClientMutation = useMutation({
    mutationFn: (request: UpdateGatewayClientRequest) => updateGatewayClient(request),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: LOCAL_GATEWAY_QUERY_KEYS.clients });
    },
  });

  const rotateTokenMutation = useMutation({
    mutationFn: (clientId: string) => rotateGatewayClientToken(clientId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: LOCAL_GATEWAY_QUERY_KEYS.clients });
    },
  });

  const revokeClientMutation = useMutation({
    mutationFn: (clientId: string) => revokeGatewayClient(clientId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: LOCAL_GATEWAY_QUERY_KEYS.clients }),
        queryClient.invalidateQueries({ queryKey: LOCAL_GATEWAY_QUERY_KEYS.auditLog }),
      ]);
    },
  });

  const createPairingMutation = useMutation({
    mutationFn: (request: CreatePairingChallengeRequest) => createGatewayPairingChallenge(request),
    onSuccess: (challenge) => {
      lastPairedClientName.value = null;
      queryClient.setQueryData(LOCAL_GATEWAY_QUERY_KEYS.pairing, challenge);
    },
  });

  const cancelPairingMutation = useMutation({
    mutationFn: () => cancelGatewayPairingChallenge(),
    onSuccess: () => {
      queryClient.setQueryData(LOCAL_GATEWAY_QUERY_KEYS.pairing, null);
    },
  });

  const clearAuditMutation = useMutation({
    mutationFn: () => clearGatewayAuditLog(),
    onSuccess: () => {
      queryClient.setQueryData(LOCAL_GATEWAY_QUERY_KEYS.auditLog, []);
    },
  });

  const openCompanionExtensionMutation = useMutation({
    mutationFn: () => openCompanionExtensionDir(),
    onSuccess: (nextStatus) => {
      queryClient.setQueryData(LOCAL_GATEWAY_QUERY_KEYS.companionExtension, nextStatus);
    },
  });

  const savingSettings = computed(() => updateSettingsMutation.isPending.value);
  const openingCompanionExtension = computed(() => openCompanionExtensionMutation.isPending.value);
  const mutatingClient = computed(
    () =>
      createClientMutation.isPending.value ||
      updateClientMutation.isPending.value ||
      rotateTokenMutation.isPending.value ||
      revokeClientMutation.isPending.value,
  );
  const mutatingPairing = computed(
    () => createPairingMutation.isPending.value || cancelPairingMutation.isPending.value,
  );
  const clearingAudit = computed(() => clearAuditMutation.isPending.value);
  const refreshingAudit = computed(() => auditLogQuery.isFetching.value);

  function clearLastPairedClient() {
    lastPairedClientName.value = null;
  }

  function clearExpiredPairing() {
    queryClient.setQueryData(LOCAL_GATEWAY_QUERY_KEYS.pairing, null);
  }

  return {
    statusQuery,
    companionExtensionQuery,
    clientsQuery,
    pairingQuery,
    auditLogQuery,
    spacesQuery,
    lastPairedClientName,
    clearLastPairedClient,
    clearExpiredPairing,
    updateSettingsMutation,
    openCompanionExtensionMutation,
    createClientMutation,
    updateClientMutation,
    rotateTokenMutation,
    revokeClientMutation,
    createPairingMutation,
    cancelPairingMutation,
    clearAuditMutation,
    savingSettings,
    openingCompanionExtension,
    mutatingClient,
    mutatingPairing,
    clearingAudit,
    refreshingAudit,
  };
}

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import GatewayGrantApprovalDialog, {
  type GatewayGrantApprovalView,
} from "./presentation/GatewayGrantApprovalDialog.vue";
import {
  type GatewayGrantApprovePayload,
  useLocalGatewayCompanionApproval,
  useLocalGatewayOAuth,
} from "./use-local-gateway-approvals";

const { t } = useI18n();
const oauth = useLocalGatewayOAuth();
const companion = useLocalGatewayCompanionApproval();

const activeKind = computed<"oauth" | "companion" | null>(() => {
  if (oauth.pending.value) return "oauth";
  if (companion.pending.value) return "companion";
  return null;
});

const activeView = computed<GatewayGrantApprovalView | null>(() => {
  const oauthRequest = oauth.pending.value;
  if (oauthRequest) {
    return {
      requestId: oauthRequest.requestId,
      clientName: oauthRequest.clientName,
      initialName: oauthRequest.existingClientName ?? oauthRequest.clientName,
      suggestedAccessLevel: oauthRequest.suggestedAccessLevel,
      initialAllowedSpaceIds: oauthRequest.existingAllowedSpaceIds ?? null,
      expiresAt: oauthRequest.expiresAt,
      title: oauthRequest.existingClientId
        ? t("settings.localGateway.oauth.reauthTitle")
        : t("settings.localGateway.oauth.title"),
      description: t("settings.localGateway.oauth.description"),
      badge: t("settings.localGateway.oauth.protocolBadge"),
      sourceUri: oauthRequest.redirectUri,
      sourceUriTestId: "gateway-oauth-redirect-uri",
      ...(oauthRequest.pendingCount > 1
        ? {
            queuePositionText: t("settings.localGateway.oauth.queuePosition", {
              total: oauthRequest.pendingCount,
            }),
          }
        : {}),
      approveLabel: t("settings.localGateway.oauth.approveAction"),
      denyLabel: t("settings.localGateway.oauth.denyAction"),
      dialogTestId: "gateway-oauth-consent-dialog",
      testIdPrefix: "gateway-oauth",
    };
  }
  const companionRequest = companion.pending.value;
  if (!companionRequest) return null;
  return {
    requestId: companionRequest.requestId,
    clientName: companionRequest.clientName,
    initialName: companionRequest.clientName,
    suggestedAccessLevel: companionRequest.suggestedAccessLevel,
    initialAllowedSpaceIds: null,
    expiresAt: companionRequest.expiresAt,
    title: t("settings.localGateway.companionApproval.title"),
    description: t("settings.localGateway.companionApproval.description"),
    badge: t("settings.localGateway.companionApproval.badge"),
    sourceUri: `chrome-extension://${companionRequest.extensionId}`,
    approveLabel: t("settings.localGateway.companionApproval.approveAction"),
    denyLabel: t("settings.localGateway.companionApproval.denyAction"),
    dialogTestId: "gateway-companion-approval-dialog",
    testIdPrefix: "gateway-companion-approval",
  };
});

const activeSpaces = computed(() =>
  activeKind.value === "oauth" ? oauth.spaces.value : companion.spaces.value,
);
const activeBusy = computed(() => (activeKind.value === "oauth" ? oauth.busy.value : companion.busy.value));

function handleApprove(payload: GatewayGrantApprovePayload) {
  if (activeKind.value === "oauth") void oauth.approve(payload);
  else if (activeKind.value === "companion") void companion.approve(payload);
}

function handleDeny(requestId: string) {
  if (activeKind.value === "oauth") void oauth.deny(requestId);
  else if (activeKind.value === "companion") void companion.deny(requestId);
}

function handleExpired() {
  if (activeKind.value === "oauth") void oauth.refreshPending();
  else if (activeKind.value === "companion") void companion.refreshPending();
}
</script>

<template>
  <GatewayGrantApprovalDialog
    :request="activeView"
    :spaces="activeSpaces"
    :busy="activeBusy"
    @approve="handleApprove"
    @deny="handleDeny"
    @expired="handleExpired"
  />
</template>

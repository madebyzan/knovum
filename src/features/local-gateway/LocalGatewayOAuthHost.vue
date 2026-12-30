<script setup lang="ts">
import GatewayOAuthConsentDialog from "./presentation/GatewayOAuthConsentDialog.vue";
import { useLocalGatewayOAuth } from "./use-local-gateway-oauth";

const { pending, spaces, busy, approve, deny, refreshPending } = useLocalGatewayOAuth();
</script>

<template>
  <GatewayOAuthConsentDialog
    :request="pending"
    :spaces="spaces"
    :busy="busy"
    @approve="approve"
    @deny="deny"
    @expired="refreshPending"
  />
</template>

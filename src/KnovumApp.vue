<script setup lang="ts">
import { storeToRefs } from "pinia";
import { TooltipProvider } from "reka-ui";
import { computed, nextTick, onScopeDispose, provide, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { toast, Toaster } from "vue-sonner";

import AgentApprovalHost from "./app/AgentApprovalHost.vue";
import ApplicationUpdates from "./app/ApplicationUpdates.vue";

// oxlint-disable-next-line import/no-unassigned-import
import "vue-sonner/style.css";

import DictationOverlay from "./features/dictation/DictationOverlay.vue";
import { showBackupMaintenanceNotice } from "./features/settings/backup-maintenance-notice";
import LocalGatewayOAuthHost from "./features/settings/LocalGatewayOAuthHost.vue";
import { registerSpacesRunHost } from "./features/spaces/space-startup";
import { useSpaceArchiveSettings } from "./features/spaces/use-space-archive-settings";
import { useSpacesWorkspace } from "./features/spaces/use-spaces-workspace";
import { useCloudAccountStore } from "./foundation/cloud-account/cloud-account-store";
import { useCloudCampaignsStore } from "./foundation/cloud-account/cloud-campaigns-store";
import CloudAuthDialog from "./foundation/cloud-account/CloudAuthDialog.vue";
import CloudCampaignDialog from "./foundation/cloud-account/CloudCampaignDialog.vue";
import { useBootstrapStore } from "./foundation/desktop/bootstrap-store";
import { getHostArch as arch, getHostPlatform as platform } from "./foundation/desktop/host-platform";
import { getErrorMessage } from "./foundation/errors/error-format";
import { usePreferencesStore } from "./foundation/preferences/preferences-store";
import {
  registerVoiceLibraryRunNavigation,
  restoreResourceRuns,
} from "./foundation/runs/resource-run-observation";
import { archiveSettingsKey } from "./shared/contracts/archive-settings";
import AppShell from "./shell/AppShell.vue";
import BootstrapScreen from "./shell/BootstrapScreen.vue";
import UiConfirmAction from "./shell/UiConfirmAction.vue";

const bootstrap = useBootstrapStore();
const preferences = usePreferencesStore();
const cloudAccount = useCloudAccountStore();
const cloudCampaigns = useCloudCampaignsStore();
const { status, failure } = storeToRefs(bootstrap);
const { theme } = storeToRefs(preferences);
const workspace = useSpacesWorkspace();
const router = useRouter();
const route = useRoute();
const workspaceActive = computed(() => route.name === "spaces");
onScopeDispose(registerSpacesRunHost());
onScopeDispose(
  registerVoiceLibraryRunNavigation(async () => {
    await router.push({ path: "/settings", query: { pane: "voices" } });
  }),
);
const dictationSupported =
  (platform() === "macos" && (arch() === "aarch64" || arch() === "x86_64")) ||
  (platform() === "windows" && arch() === "x86_64");
provide(archiveSettingsKey, useSpaceArchiveSettings());
let hasInitializedReadyServices = false;
watch(
  status,
  async (currentStatus) => {
    if (currentStatus !== "ready" || hasInitializedReadyServices) return;
    hasInitializedReadyServices = true;
    await nextTick();
    void restoreResourceRuns().catch((cause: unknown) => toast.error(getErrorMessage(cause)));
    void cloudAccount.ensureLoaded().catch(() => undefined);
    await showBackupMaintenanceNotice();
  },
  { immediate: true },
);
watch([() => cloudAccount.loaded, () => cloudAccount.entitlements?.tier], ([loaded, tier]) => {
  if (!hasInitializedReadyServices || !loaded) return;
  void cloudCampaigns.refresh(tier);
});
</script>

<template>
  <div class="relative h-full min-h-0 w-full min-w-0 overflow-hidden bg-surface-chrome">
    <TooltipProvider
      v-if="status === 'ready'"
      :delay-duration="550"
      :skip-delay-duration="120"
      :ignore-non-keyboard-focus="true"
      :disable-hoverable-content="true"
    >
      <AppShell
        :workspace="workspace"
        :workspace-active="workspaceActive"
        @open-settings="(pane) => router.push(pane ? { path: '/settings', query: { pane } } : '/settings')"
        @open-publishing="router.push('/publishing')"
      />
      <ApplicationUpdates />
      <DictationOverlay v-if="dictationSupported" />
      <AgentApprovalHost />
      <LocalGatewayOAuthHost />
      <CloudAuthDialog />
      <CloudCampaignDialog :active="workspaceActive" />
      <UiConfirmAction />
      <Toaster :theme="theme" position="bottom-right" :visible-toasts="4" close-button />
    </TooltipProvider>

    <Transition name="bootstrap-fade">
      <BootstrapScreen
        v-if="status !== 'ready'"
        class="absolute inset-0 z-50"
        :failure="status === 'failed' ? failure : undefined"
      />
    </Transition>
  </div>
</template>

<style scoped>
.bootstrap-fade-leave-active {
  transition: opacity 220ms var(--ease-standard);
  pointer-events: none;
}
.bootstrap-fade-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .bootstrap-fade-leave-active {
    transition-duration: 0.01ms;
  }
}
</style>

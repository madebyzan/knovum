<script setup lang="ts">
import { CircleCheck, ExternalLink, Laptop, LogOut, ShieldAlert, Trash2 } from "@lucide/vue";
import { storeToRefs } from "pinia";
import { computed, shallowRef } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { useCloudAccountStore } from "../../../../foundation/cloud-account/cloud-account-store";
import {
  formatCloudTimestamp,
  openSafeExternalUrl,
  signOutWithToast,
} from "../../../../foundation/cloud-account/cloud-presentation";
import CloudAvatar from "../../../../foundation/cloud-account/CloudAvatar.vue";
import { confirmAction } from "../../../../foundation/confirm-action/confirm-action";
import { getErrorMessage } from "../../../../foundation/errors/error-format";
import type { CloudAccountSnapshot } from "../../../../shared/contracts/generated/settings/CloudAccountSnapshot";
import UiBadge from "../../../../shared/ui/UiBadge.vue";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiSettingsSection from "../../../../shared/ui/UiSettingsSection.vue";

const props = defineProps<{ snapshot: CloudAccountSnapshot }>();
const { t, n, d } = useI18n();
const cloudAccount = useCloudAccountStore();
const { signingOut } = storeToRefs(cloudAccount);

const revokingId = shallowRef<string>();

const user = computed(() => props.snapshot.user!);
const entitlements = computed(() => props.snapshot.entitlements);
const wallet = computed(() => entitlements.value?.wallet);
const tierLabel = computed(() => entitlements.value?.tierLabel || entitlements.value?.tier || "");

async function handleRevokeDevice(deviceId: string, deviceName: string) {
  if (revokingId.value) return;
  const confirmed = await confirmAction({
    title: t("settings.account.devices.revokeTitle"),
    description: t("settings.account.devices.revokeConfirm", { name: deviceName }),
    confirmLabel: t("settings.account.devices.revokeAction"),
    danger: true,
  });
  if (!confirmed) return;
  revokingId.value = deviceId;
  try {
    await cloudAccount.revokeDevice(deviceId);
    toast.success(t("settings.account.devices.revokedToast"));
  } catch (cause) {
    toast.error(getErrorMessage(cause));
  } finally {
    revokingId.value = undefined;
  }
}

function handleSignOut() {
  void signOutWithToast(() => cloudAccount.signOut(), t("settings.account.profile.signedOutToast"));
}

function formatDeviceSeenAt(raw: string): string | null {
  return formatCloudTimestamp(raw, (date) => d(date, "short"));
}
</script>

<template>
  <div id="settings-account-overview" class="space-y-6">
    <UiSettingsSection>
      <div
        v-if="!user.emailVerified"
        role="status"
        class="flex items-center gap-2 border-b border-stroke-divider bg-surface-warning-subtle px-4 py-2.5 text-caption text-fg-warning"
      >
        <ShieldAlert class="size-3.5 shrink-0" />
        <span>{{ t("settings.account.profile.unverifiedNotice") }}</span>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-4 px-4 py-4">
        <div class="flex min-w-0 items-center gap-3.5">
          <CloudAvatar :name="user.name" :email="user.email" :image="user.image" size="lg" />
          <div class="min-w-0">
            <div class="flex items-center gap-2">
              <span class="truncate text-body-lg font-semibold text-fg-primary">
                {{ user.name || user.email }}
              </span>
              <UiBadge v-if="tierLabel" size="sm" variant="accent">{{ tierLabel }}</UiBadge>
            </div>
            <div class="mt-0.5 flex items-center gap-1.5 text-caption text-fg-secondary">
              <span class="truncate">{{ user.email }}</span>
              <CircleCheck
                v-if="user.emailVerified"
                class="size-3.5 shrink-0 text-fg-success"
                :aria-label="t('settings.account.profile.verified')"
              />
            </div>
          </div>
        </div>
        <div class="flex shrink-0 items-center gap-2">
          <UiButton size="sm" variant="secondary" @click="openSafeExternalUrl(props.snapshot.webAccountUrl)">
            <ExternalLink class="size-3.5" />
            {{ t("settings.account.profile.manageWeb") }}
          </UiButton>
          <UiButton size="sm" variant="ghost" :disabled="signingOut" @click="handleSignOut">
            <LogOut class="size-3.5" />
            {{ t("settings.account.profile.signOut") }}
          </UiButton>
        </div>
      </div>

      <div
        v-if="wallet"
        class="grid grid-cols-2 divide-y divide-stroke-divider border-t border-stroke-divider bg-surface-muted/45 sm:grid-cols-4 sm:divide-x sm:divide-y-0"
      >
        <div class="px-4 py-3">
          <div class="text-caption-sm text-fg-tertiary">{{ t("settings.account.credits.total") }}</div>
          <div class="mt-0.5 font-mono text-title-sm font-semibold text-fg-primary tabular-nums">
            {{ n(wallet.totalAvailableCredits) }}
          </div>
        </div>
        <div class="px-4 py-3">
          <div class="text-caption-sm text-fg-tertiary">{{ t("settings.account.credits.monthly") }}</div>
          <div class="mt-0.5 font-mono text-label font-medium text-fg-primary tabular-nums">
            {{ n(wallet.monthlyRemainingCredits) }}
          </div>
        </div>
        <div class="px-4 py-3">
          <div class="text-caption-sm text-fg-tertiary">{{ t("settings.account.credits.bonus") }}</div>
          <div class="mt-0.5 font-mono text-label font-medium text-fg-primary tabular-nums">
            {{ n(wallet.bonusRemainingCredits) }}
          </div>
        </div>
        <div class="px-4 py-3">
          <div class="text-caption-sm text-fg-tertiary">{{ t("settings.account.credits.topup") }}</div>
          <div class="mt-0.5 font-mono text-label font-medium text-fg-primary tabular-nums">
            {{ n(wallet.topupRemainingCredits) }}
          </div>
        </div>
      </div>
    </UiSettingsSection>

    <UiSettingsSection
      :title="t('settings.account.devices.title')"
      :description="t('settings.account.devices.description')"
    >
      <div v-if="snapshot.devices.length" class="divide-y divide-stroke-divider">
        <div
          v-for="device in snapshot.devices"
          :key="device.id"
          class="flex items-center justify-between gap-3 px-4 py-3"
        >
          <div class="flex min-w-0 items-center gap-3">
            <Laptop class="size-4 shrink-0 text-fg-tertiary" :stroke-width="1.6" />
            <div class="min-w-0">
              <div class="flex items-center gap-2">
                <span class="truncate text-label font-medium text-fg-primary">
                  {{ device.deviceName }}
                </span>
                <UiBadge v-if="device.id === snapshot.currentDeviceId" size="sm" variant="neutral">
                  {{ t("settings.account.devices.thisDevice") }}
                </UiBadge>
              </div>
              <p class="mt-0.5 truncate font-mono text-caption-sm text-fg-tertiary tabular-nums">
                {{ device.platform }} · v{{ device.appVersion }}
                <template v-if="formatDeviceSeenAt(device.lastSeenAt)">
                  · {{ formatDeviceSeenAt(device.lastSeenAt) }}
                </template>
              </p>
            </div>
          </div>
          <UiIconButton
            size="sm"
            tooltip
            :label="t('settings.account.devices.revokeAction')"
            :disabled="revokingId === device.id"
            class="hover:text-fg-danger"
            @click="handleRevokeDevice(device.id, device.deviceName)"
          >
            <Trash2 class="size-3.5" />
          </UiIconButton>
        </div>
      </div>
      <p v-else class="px-4 py-4 text-caption text-fg-tertiary">
        {{ t("settings.account.devices.empty") }}
      </p>
    </UiSettingsSection>
  </div>
</template>

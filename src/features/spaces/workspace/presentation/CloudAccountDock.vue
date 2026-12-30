<script setup lang="ts">
import {
  ArrowUpCircle,
  ChevronsUpDown,
  ExternalLink,
  Gift,
  LifeBuoy,
  LogOut,
  Settings,
  ShieldAlert,
  User,
  UserRound,
} from "@lucide/vue";
import { storeToRefs } from "pinia";
import { computed, onMounted, shallowRef } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";

import { useCloudAccountStore } from "../../../../foundation/cloud-account/cloud-account-store";
import {
  DEFAULT_CLOUD_ACCOUNT_URL,
  DEFAULT_CLOUD_SUPPORT_URL,
  openSafeExternalUrl,
  signOutWithToast,
} from "../../../../foundation/cloud-account/cloud-presentation";
import CloudAvatar from "../../../../foundation/cloud-account/CloudAvatar.vue";
import { loadAppVersion } from "../../../../foundation/desktop/app-version";
import { getUpdateAttentionVersion } from "../../../../foundation/updates/update-presentation";
import { useUpdateStore } from "../../../../foundation/updates/update-store";
import UiBadge from "../../../../shared/ui/UiBadge.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiKbd from "../../../../shared/ui/UiKbd.vue";
import UiPopover from "../../../../shared/ui/UiPopover.vue";
import UiSeparator from "../../../../shared/ui/UiSeparator.vue";

const emit = defineEmits<{ interact: [] }>();
const { t, n } = useI18n();
const router = useRouter();
const cloudAccount = useCloudAccountStore();
const updates = useUpdateStore();
const { snapshot, signedIn, user, entitlements, signingOut } = storeToRefs(cloudAccount);

const popoverOpen = shallowRef(false);
const appVersion = shallowRef<string>();

onMounted(async () => {
  try {
    appVersion.value = await loadAppVersion();
  } catch {
    appVersion.value = undefined;
  }
});

function formatVersionLabel(raw?: string | null): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  return /^v/i.test(trimmed) ? trimmed : `v${trimmed}`;
}

const updateBadgeVersion = computed(() => getUpdateAttentionVersion(updates.state));
const formattedUpdateVersion = computed(() => formatVersionLabel(updateBadgeVersion.value));
const formattedAppVersion = computed(() => formatVersionLabel(appVersion.value));
const availableCredits = computed(() => entitlements.value?.wallet.totalAvailableCredits ?? 0);
const tierLabel = computed(() => entitlements.value?.tierLabel || entitlements.value?.tier || "");

const MENU_ITEM_CLASS =
  "flex h-(--knovum-control-height-sm) w-full items-center gap-2 rounded-md px-2 text-left text-label text-fg-primary transition-colors hover:bg-surface-control focus-visible:bg-surface-control focus-visible:outline-none";

function openSignIn() {
  emit("interact");
  cloudAccount.openAuthDialog();
}

function goToSettings(pane?: string) {
  popoverOpen.value = false;
  emit("interact");
  void router.push(pane ? { name: "settings", query: { pane } } : { name: "settings" });
}

function openExternal(url: string) {
  popoverOpen.value = false;
  emit("interact");
  void openSafeExternalUrl(url);
}

async function handleSignOut() {
  const signedOut = await signOutWithToast(
    () => cloudAccount.signOut(),
    t("settings.account.profile.signedOutToast"),
  );
  if (signedOut) popoverOpen.value = false;
}
</script>

<template>
  <footer class="shrink-0 border-t border-stroke-divider px-2.5 py-2">
    <div class="flex items-center gap-1">
      <UiPopover
        v-if="signedIn && user"
        v-model:open="popoverOpen"
        side="top"
        align="start"
        :side-offset="6"
        class="w-(--reka-popover-trigger-width) min-w-52 rounded-xl p-0"
        @open-auto-focus.prevent
      >
        <template #trigger>
          <button
            type="button"
            data-testid="sidebar-account-trigger"
            class="flex h-(--knovum-control-height-lg) min-w-0 flex-1 items-center gap-2 rounded-md px-2 text-left transition-colors hover:bg-(--knovum-sidebar-item-bg-hover) data-[state=open]:bg-(--knovum-sidebar-item-bg-selected)"
          >
            <CloudAvatar :name="user.name" :email="user.email" :image="user.image" size="sm" />
            <span class="min-w-0 flex-1 truncate text-label font-medium text-fg-primary">
              {{ user.name || user.email }}
            </span>
            <span
              v-if="updateBadgeVersion"
              data-testid="sidebar-settings-update-badge"
              :title="updateBadgeVersion"
              class="size-1.5 shrink-0 rounded-full bg-surface-accent"
            />
            <ChevronsUpDown class="size-3.5 shrink-0 text-fg-tertiary" :stroke-width="1.6" />
          </button>
        </template>

        <div class="flex flex-col">
          <div class="flex items-center gap-2.5 px-3 pt-3 pb-2.5">
            <CloudAvatar :name="user.name" :email="user.email" :image="user.image" size="md" />
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-1.5">
                <span class="truncate text-label font-semibold text-fg-primary">
                  {{ user.name || user.email }}
                </span>
                <UiBadge v-if="tierLabel" size="sm" variant="accent" class="shrink-0">
                  {{ tierLabel }}
                </UiBadge>
              </div>
              <p class="mt-0.5 truncate text-caption-sm text-fg-secondary">{{ user.email }}</p>
            </div>
          </div>

          <div
            v-if="!user.emailVerified"
            class="mx-2 mb-2 flex items-center gap-1.5 rounded-md bg-surface-warning-subtle px-2 py-1.5 text-caption-sm text-fg-warning"
          >
            <ShieldAlert class="size-3.5 shrink-0" />
            <span class="truncate">{{ t("settings.account.profile.unverifiedNotice") }}</span>
          </div>

          <div
            v-if="entitlements"
            class="mx-2 mb-2 flex items-center justify-between gap-2 rounded-lg border border-stroke-divider bg-surface-muted/80 px-2.5 py-2"
          >
            <div class="min-w-0">
              <div class="text-caption-sm text-fg-tertiary">
                {{ t("settings.account.credits.total") }}
              </div>
              <div class="font-mono text-body font-semibold text-fg-primary tabular-nums">
                {{ n(availableCredits) }}
              </div>
            </div>
            <button
              type="button"
              class="inline-flex h-6 shrink-0 items-center gap-1 rounded-md border border-stroke-default bg-surface-raised px-2 text-caption-sm font-medium text-fg-primary transition-colors outline-none hover:bg-surface-control focus-visible:ring-2 focus-visible:ring-stroke-focus"
              @click="openExternal(snapshot?.webAccountUrl ?? DEFAULT_CLOUD_ACCOUNT_URL)"
            >
              <span>{{ t("settings.account.profile.manageWeb") }}</span>
              <ExternalLink class="size-3 shrink-0 text-fg-tertiary" />
            </button>
          </div>

          <UiSeparator />

          <div class="space-y-0.5 p-1">
            <button type="button" :class="MENU_ITEM_CLASS" @click="goToSettings('account')">
              <UserRound class="size-3.5 shrink-0 text-fg-secondary" :stroke-width="1.6" />
              <span class="min-w-0 flex-1 truncate">{{ t("settings.account.dock.accountMenu") }}</span>
            </button>

            <button
              v-if="snapshot?.flags.referralsEnabled"
              type="button"
              :class="MENU_ITEM_CLASS"
              @click="openExternal(`${snapshot.webAccountUrl}?section=referrals`)"
            >
              <Gift class="size-3.5 shrink-0 text-fg-secondary" :stroke-width="1.6" />
              <span class="min-w-0 flex-1 truncate">{{ t("settings.account.dock.referrals") }}</span>
              <ExternalLink class="size-3 shrink-0 text-fg-tertiary" />
            </button>

            <button type="button" :class="MENU_ITEM_CLASS" @click="goToSettings()">
              <Settings class="size-3.5 shrink-0 text-fg-secondary" :stroke-width="1.6" />
              <span class="min-w-0 flex-1 truncate">{{ t("common.settings") }}</span>
              <UiKbd shortcut="$mod+," class="min-w-0 justify-end px-0 text-right tabular-nums" />
            </button>

            <button
              type="button"
              :class="MENU_ITEM_CLASS"
              @click="openExternal(snapshot?.webSupportUrl ?? DEFAULT_CLOUD_SUPPORT_URL)"
            >
              <LifeBuoy class="size-3.5 shrink-0 text-fg-secondary" :stroke-width="1.6" />
              <span class="min-w-0 flex-1 truncate">{{ t("settings.account.supportLink") }}</span>
              <ExternalLink class="size-3 shrink-0 text-fg-tertiary" />
            </button>

            <button type="button" :class="MENU_ITEM_CLASS" @click="goToSettings('about')">
              <ArrowUpCircle class="size-3.5 shrink-0 text-fg-secondary" :stroke-width="1.6" />
              <span class="min-w-0 flex-1 truncate">{{ t("settings.account.dock.checkUpdates") }}</span>
              <span
                v-if="formattedUpdateVersion"
                class="inline-flex shrink-0 items-center gap-1 font-mono text-caption-sm font-medium text-fg-accent tabular-nums"
              >
                <span aria-hidden="true" class="size-1.5 rounded-full bg-surface-accent" />
                {{ formattedUpdateVersion }}
              </span>
              <span
                v-else-if="formattedAppVersion"
                class="shrink-0 font-mono text-caption-sm text-fg-tertiary tabular-nums"
              >
                {{ formattedAppVersion }}
              </span>
            </button>
          </div>

          <UiSeparator />

          <div class="p-1">
            <button
              type="button"
              :disabled="signingOut"
              class="flex h-(--knovum-control-height-sm) w-full items-center gap-2 rounded-md px-2 text-left text-label text-fg-secondary transition-colors hover:bg-surface-danger-subtle hover:text-fg-danger disabled:opacity-40"
              @click="handleSignOut"
            >
              <LogOut class="size-3.5 shrink-0" :stroke-width="1.6" />
              <span class="min-w-0 flex-1 truncate">{{ t("settings.account.profile.signOut") }}</span>
            </button>
          </div>
        </div>
      </UiPopover>

      <button
        v-else
        type="button"
        data-testid="sidebar-signin-trigger"
        class="flex h-(--knovum-control-height-lg) min-w-0 flex-1 items-center gap-2 rounded-md px-2 text-left transition-colors hover:bg-(--knovum-sidebar-item-bg-hover)"
        @click="openSignIn"
      >
        <span
          aria-hidden="true"
          class="flex size-6 shrink-0 items-center justify-center rounded-full border border-stroke-strong bg-surface-control text-fg-secondary"
        >
          <User class="size-3.5" :stroke-width="1.6" />
        </span>
        <span class="min-w-0 flex-1 truncate text-label font-medium text-fg-primary">
          {{ t("settings.account.dock.signIn") }}
        </span>
      </button>

      <div v-if="!signedIn || !user" class="relative shrink-0">
        <UiIconButton
          data-testid="sidebar-settings-trigger"
          :label="t('common.settings')"
          shortcut="$mod+,"
          size="sm"
          @click="goToSettings()"
        >
          <Settings class="size-3.5" :stroke-width="1.6" />
        </UiIconButton>
        <span
          v-if="updateBadgeVersion"
          data-testid="sidebar-settings-update-badge"
          :title="updateBadgeVersion"
          class="pointer-events-none absolute top-1 right-1 size-1.5 rounded-full bg-surface-accent"
        />
      </div>
    </div>
  </footer>
</template>

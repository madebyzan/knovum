import { getActivePinia } from "pinia";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { useCloudAccountStore } from "../../../../../foundation/cloud-account/cloud-account-store";

export function usePreviewAuthor() {
  const { t } = useI18n();
  const account = getActivePinia() ? useCloudAccountStore() : null;
  if (account) void account.ensureLoaded();

  const signedInUser = computed(() => (account?.signedIn ? account.user : undefined));

  const name = computed(() => {
    const user = signedInUser.value;
    const rawName = user?.name?.trim();
    if (rawName) return rawName;
    const emailLocal = user?.email?.split("@")[0]?.trim();
    if (emailLocal) return emailLocal;
    return t("spaces.publishing.preview.authorName");
  });

  const handle = computed(() => {
    const user = signedInUser.value;
    const source = user?.email?.split("@")[0] ?? user?.name ?? "";
    const slug = source
      .toLowerCase()
      .replaceAll(/[^a-z0-9_]/gu, "")
      .slice(0, 20);
    return slug || "knovum";
  });

  const avatarUrl = computed(() => {
    const url = signedInUser.value?.image?.trim();
    return url && /^https?:\/\//iu.test(url) ? url : null;
  });

  const initial = computed(() => {
    const first = Array.from(name.value.trim())[0];
    return first ? first.toUpperCase() : "K";
  });

  return { name, handle, avatarUrl, initial };
}

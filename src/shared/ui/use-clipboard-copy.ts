import { useTimeoutFn } from "@vueuse/core";
import { writeText } from "tauri-plugin-clipboard-api";
import { shallowRef } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

const COPY_FLASH_MS = 1500;

function describeFailure(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Owns the one clipboard path the product has: `navigator.clipboard` is not reachable from the
 * custom-protocol WebView, so every copy goes through the Tauri clipboard plugin, flashes a
 * confirmed state for the lifetime of the gesture, and surfaces its own failure as a toast.
 */
export function useClipboardCopy() {
  const { t } = useI18n();
  const copied = shallowRef(false);
  const { start: resetCopied } = useTimeoutFn(() => (copied.value = false), COPY_FLASH_MS, {
    immediate: false,
  });

  async function copy(text: string, failureTitle?: string): Promise<boolean> {
    if (!text) return false;
    try {
      await writeText(text);
      copied.value = true;
      resetCopied();
      return true;
    } catch (error) {
      copied.value = false;
      toast.error(failureTitle ?? t("common.copy"), { description: describeFailure(error) });
      return false;
    }
  }

  return { copied, copy };
}

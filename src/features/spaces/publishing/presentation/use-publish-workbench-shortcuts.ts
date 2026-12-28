import { tinykeys } from "tinykeys";
import { onBeforeUnmount, onMounted } from "vue";

import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import { isEditableTarget } from "../../../../shared/dom/editable-target";
import { SOCIAL_PLATFORM_CATALOG } from "../destinations/catalog";

function hasActiveDialog(): boolean {
  return Boolean(document.querySelector('[role="dialog"], [role="alertdialog"]'));
}

function hasTextSelection(target: EventTarget | null): boolean {
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
    return (target.selectionEnd ?? 0) > (target.selectionStart ?? 0);
  }
  return Boolean(globalThis.getSelection()?.toString());
}

export function usePublishWorkbenchShortcuts(options: {
  onTogglePreview: () => void;
  onCopyFormatted: () => void;
  onSelectPlatform: (platformId: SocialPlatformId) => void;
}) {
  let unbindKeys: (() => void) | null = null;

  onMounted(() => {
    const keymap: Record<string, (e: KeyboardEvent) => void> = {
      "$mod+Backslash": (e) => {
        if (hasActiveDialog()) return;
        e.preventDefault();
        options.onTogglePreview();
      },
      "$mod+Shift+KeyC": (e) => {
        if (hasActiveDialog() || (isEditableTarget(e.target) && hasTextSelection(e.target))) return;
        e.preventDefault();
        options.onCopyFormatted();
      },
    };
    for (let i = 0; i < Math.min(9, SOCIAL_PLATFORM_CATALOG.length); i++) {
      const target = SOCIAL_PLATFORM_CATALOG[i]!.id;
      keymap[`$mod+Digit${i + 1}`] = (e) => {
        if (hasActiveDialog() || isEditableTarget(e.target)) return;
        e.preventDefault();
        options.onSelectPlatform(target);
      };
    }
    unbindKeys = tinykeys(globalThis as unknown as Window, keymap);
  });

  onBeforeUnmount(() => {
    unbindKeys?.();
    unbindKeys = null;
  });
}

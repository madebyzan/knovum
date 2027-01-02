import { useEventListener } from "@vueuse/core";

import { openExternalUrl } from "../foundation/desktop/opener";
import { getErrorMessage } from "../foundation/errors/error-format";
import { i18n } from "../foundation/i18n/instance";
import { linkDestination, parseKnovumNodeHref } from "../shared/contracts/link-destination";
import { toast } from "../shared/ui/toast";

interface LinkPolicyOptions {
  /** Handles internal `knovum-node://<nodeId>` links in-app instead of dropping clicks. */
  readonly onNodeLink?: ((nodeId: string) => void | Promise<void>) | undefined;
}

/**
 * The window shows the app and nothing else, so following a link never navigates it: an external
 * link opens in the system's handler, an internal `knovum-node://` link navigates in-app, and any
 * other destination goes nowhere. A surface that can follow a local link — a conversation —
 * handles the click and prevents its default first; a link inside editable text is the editor's
 * to place the caret in.
 */
export function installLinkPolicy(options: LinkPolicyOptions = {}): () => void {
  function follow(event: MouseEvent): void {
    const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
    if (!(link instanceof HTMLAnchorElement) || event.defaultPrevented || link.isContentEditable) return;
    event.preventDefault();
    const href = link.getAttribute("href") ?? "";
    const destination = linkDestination(href);
    if (destination === "node") {
      const nodeId = parseKnovumNodeHref(href);
      if (nodeId && options.onNodeLink) {
        Promise.resolve(options.onNodeLink(nodeId)).catch((error: unknown) =>
          toast.error(i18n.global.t("common.linkOpenFailed"), { description: getErrorMessage(error) }),
        );
      }
      return;
    }
    if (destination !== "external") return;
    openExternalUrl(href).catch((error: unknown) =>
      toast.error(i18n.global.t("common.linkOpenFailed"), { description: getErrorMessage(error) }),
    );
  }

  // `click` covers modified clicks; a middle click arrives only as `auxclick`.
  return useEventListener(document, ["click", "auxclick"], follow);
}

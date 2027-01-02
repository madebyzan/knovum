import { onScopeDispose, ref } from "vue";

import { logDesktopError } from "../../foundation/desktop/logger";
import { formatErrorDiagnostic, getErrorMessage } from "../../foundation/errors/error-format";
import { listenEvent } from "../../foundation/ipc/listen-event";
import { createAsyncDisposer } from "../../foundation/lifecycle/async-disposer";
import { tauriEvents } from "../../shared/contracts/generated/core/tauri-events";
import type { GatewayAccessLevel } from "../../shared/contracts/generated/settings/GatewayAccessLevel";
import type { PendingOAuthAuthorization } from "../../shared/contracts/generated/settings/PendingOAuthAuthorization";
import { toast } from "../../shared/ui/toast";
import {
  decideOAuthAuthorization,
  type GatewaySpaceOption,
  loadPendingOAuthAuthorization,
  listSelectableGatewaySpaces,
} from "./local-gateway-operations";

export interface OAuthApprovePayload {
  requestId: string;
  name: string;
  accessLevel: GatewayAccessLevel;
  allowedSpaceIds: string[] | null;
}

export function useLocalGatewayOAuth() {
  const pending = ref<PendingOAuthAuthorization | null>(null);
  const spaces = ref<GatewaySpaceOption[]>([]);
  const busy = ref(false);
  let disposed = false;

  async function refreshPending() {
    try {
      const next = await loadPendingOAuthAuthorization();
      if (disposed) return;
      if (next) {
        const list = await listSelectableGatewaySpaces().catch(() => spaces.value);
        if (disposed) return;
        spaces.value = list;
      }
      pending.value = next;
    } catch {
      // Ignore startup race before gateway state is initialized.
    }
  }

  async function approve(payload: OAuthApprovePayload) {
    if (busy.value) return;
    busy.value = true;
    try {
      const next = await decideOAuthAuthorization({
        requestId: payload.requestId,
        decision: {
          kind: "approve",
          name: payload.name,
          accessLevel: payload.accessLevel,
          allowedSpaceIds: payload.allowedSpaceIds,
        },
      });
      if (!disposed) pending.value = next;
    } catch (cause) {
      toast.error(getErrorMessage(cause));
      await refreshPending();
    } finally {
      if (!disposed) busy.value = false;
    }
  }

  async function deny(requestId: string) {
    if (busy.value) return;
    busy.value = true;
    try {
      const next = await decideOAuthAuthorization({
        requestId,
        decision: { kind: "deny" },
      });
      if (!disposed) pending.value = next;
    } catch (cause) {
      toast.error(getErrorMessage(cause));
      await refreshPending();
    } finally {
      if (!disposed) busy.value = false;
    }
  }

  void refreshPending();
  const subscription = createAsyncDisposer();
  void subscription
    .attach(
      listenEvent(tauriEvents.localGatewayChanged, (event) => {
        if (event.kind === "oauth_pending") {
          void refreshPending();
        }
      }),
    )
    .catch((cause) => {
      void logDesktopError(`Local gateway OAuth event subscription failed: ${formatErrorDiagnostic(cause)}`);
    });

  onScopeDispose(() => {
    disposed = true;
    subscription.dispose();
  });

  return {
    pending,
    spaces,
    busy,
    approve,
    deny,
    refreshPending,
  };
}

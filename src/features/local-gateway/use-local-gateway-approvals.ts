import { onScopeDispose, ref, type Ref } from "vue";

import { logDesktopError } from "../../foundation/desktop/logger";
import { formatErrorDiagnostic, getErrorMessage } from "../../foundation/errors/error-format";
import { listenEvent } from "../../foundation/ipc/listen-event";
import { createAsyncDisposer } from "../../foundation/lifecycle/async-disposer";
import { tauriEvents } from "../../shared/contracts/generated/core/tauri-events";
import type { GatewayAccessLevel } from "../../shared/contracts/generated/settings/GatewayAccessLevel";
import type { LocalGatewayChangeKind } from "../../shared/contracts/generated/settings/LocalGatewayChangeKind";
import type { PendingCompanionApproval } from "../../shared/contracts/generated/settings/PendingCompanionApproval";
import type { PendingOAuthAuthorization } from "../../shared/contracts/generated/settings/PendingOAuthAuthorization";
import { toast } from "../../shared/ui/toast";
import {
  decideCompanionApproval,
  decideOAuthAuthorization,
  type GatewaySpaceOption,
  listSelectableGatewaySpaces,
  loadPendingCompanionApproval,
  loadPendingOAuthAuthorization,
} from "./local-gateway-operations";

export interface GatewayGrantApprovePayload {
  requestId: string;
  name: string;
  accessLevel: GatewayAccessLevel;
  allowedSpaceIds: string[] | null;
}

type GatewayGrantDecision =
  | {
      kind: "approve";
      name: string;
      accessLevel: GatewayAccessLevel;
      allowedSpaceIds: string[] | null;
    }
  | { kind: "deny" };

interface GatewayGrantApprovalOptions<TPending> {
  readonly eventKind: LocalGatewayChangeKind;
  readonly logLabel: string;
  readonly loadPending: () => Promise<TPending | null>;
  readonly decide: (request: {
    requestId: string;
    decision: GatewayGrantDecision;
  }) => Promise<TPending | null>;
}

function useGatewayGrantApproval<TPending>(options: GatewayGrantApprovalOptions<TPending>) {
  const pending = ref<TPending | null>(null) as Ref<TPending | null>;
  const spaces = ref<GatewaySpaceOption[]>([]);
  const busy = ref(false);
  let disposed = false;

  async function refreshPending() {
    try {
      const next = await options.loadPending();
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

  async function submitDecision(requestId: string, decision: GatewayGrantDecision) {
    if (busy.value) return;
    busy.value = true;
    try {
      const next = await options.decide({ requestId, decision });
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
        if (event.kind === options.eventKind) void refreshPending();
      }),
    )
    .catch((cause) => {
      void logDesktopError(`${options.logLabel} event subscription failed: ${formatErrorDiagnostic(cause)}`);
    });

  onScopeDispose(() => {
    disposed = true;
    subscription.dispose();
  });

  return {
    pending,
    spaces,
    busy,
    approve: (payload: GatewayGrantApprovePayload) =>
      submitDecision(payload.requestId, {
        kind: "approve",
        name: payload.name,
        accessLevel: payload.accessLevel,
        allowedSpaceIds: payload.allowedSpaceIds,
      }),
    deny: (requestId: string) => submitDecision(requestId, { kind: "deny" }),
    refreshPending,
  };
}

export function useLocalGatewayOAuth() {
  return useGatewayGrantApproval<PendingOAuthAuthorization>({
    eventKind: "oauth_pending",
    logLabel: "Local gateway OAuth",
    loadPending: loadPendingOAuthAuthorization,
    decide: decideOAuthAuthorization,
  });
}

export function useLocalGatewayCompanionApproval() {
  return useGatewayGrantApproval<PendingCompanionApproval>({
    eventKind: "companion_approval_pending",
    logLabel: "Local gateway companion approval",
    loadPending: loadPendingCompanionApproval,
    decide: decideCompanionApproval,
  });
}

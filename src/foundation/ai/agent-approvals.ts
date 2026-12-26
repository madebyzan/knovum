import type { AgentApprovalDecision } from "../../shared/contracts/generated/ai/AgentApprovalDecision";
import type { AgentApprovalRequest } from "../../shared/contracts/generated/ai/AgentApprovalRequest";
import { tauriEvents } from "../../shared/contracts/generated/core/tauri-events";
import { invokeCommand } from "../ipc/invoke-command";
import { listenEvent } from "../ipc/listen-event";

export function respondAgentApproval(requestId: string, decision: AgentApprovalDecision): Promise<void> {
  return invokeCommand("plugin:ai|respond_agent_approval", { requestId, decision });
}

export async function subscribeAgentApprovals(handlers: {
  onRequested: (payload: AgentApprovalRequest) => void;
  onResolved: (requestId: string) => void;
}): Promise<() => void> {
  const [stopRequested, stopResolved] = await Promise.all([
    listenEvent(tauriEvents.agentApprovalRequested, handlers.onRequested),
    listenEvent(tauriEvents.agentApprovalResolved, handlers.onResolved),
  ]);
  return () => {
    stopRequested();
    stopResolved();
  };
}

import { invokeCommand } from "../../../foundation/ipc/invoke-command";
import type { KnowledgeMatchRequest } from "../../../shared/contracts/generated/spaces/KnowledgeMatchRequest";
import type { KnowledgeMatchResponse } from "../../../shared/contracts/generated/spaces/KnowledgeMatchResponse";
import type { QuickCaptureDestination } from "../../../shared/contracts/generated/spaces/QuickCaptureDestination";

export function loadInboxTriageDestinations(): Promise<QuickCaptureDestination[]> {
  return invokeCommand<QuickCaptureDestination[]>("plugin:spaces|list_quick_capture_destinations");
}

export function matchInboxTriageKnowledge(request: KnowledgeMatchRequest): Promise<KnowledgeMatchResponse> {
  return invokeCommand<KnowledgeMatchResponse>("plugin:spaces|match_quick_capture_knowledge", {
    request,
  });
}

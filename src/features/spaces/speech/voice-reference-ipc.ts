import { invokeCommand } from "../../../foundation/ipc/invoke-command";
import type { PreparedVoiceReference } from "../../../shared/contracts/generated/spaces/PreparedVoiceReference";
import type { PrepareVoiceReferenceRequest } from "../../../shared/contracts/generated/spaces/PrepareVoiceReferenceRequest";

export function authorizeVoiceReferenceSource(sourcePath: string) {
  return invokeCommand<string>("plugin:spaces|authorize_voice_reference_source", { sourcePath });
}
export function prepareVoiceReference(request: PrepareVoiceReferenceRequest) {
  return invokeCommand<PreparedVoiceReference>("plugin:spaces|prepare_voice_reference", { request });
}

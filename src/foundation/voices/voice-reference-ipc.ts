import type { PreparedVoiceReference } from "../../shared/contracts/generated/spaces/PreparedVoiceReference";
import type { PrepareVoiceReferenceRequest } from "../../shared/contracts/generated/spaces/PrepareVoiceReferenceRequest";
import { invokeCommand } from "../ipc/invoke-command";

export function authorizeVoiceReferenceSource(sourcePath: string) {
  return invokeCommand<string>("plugin:voices|authorize_voice_reference_source", { sourcePath });
}
export function prepareVoiceReference(request: PrepareVoiceReferenceRequest) {
  return invokeCommand<PreparedVoiceReference>("plugin:voices|prepare_voice_reference", { request });
}

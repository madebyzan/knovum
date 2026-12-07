import type { Ref, ShallowRef } from "vue";

import type { TaskTarget } from "../../../shared/contracts/generated/ai/TaskTarget";
import type { AgentExtensionSelection } from "../../../shared/contracts/generated/extensions/AgentExtensionSelection";
import type { Conversation } from "../../../shared/contracts/generated/spaces/Conversation";
import type { ConversationAttachment } from "../../../shared/contracts/generated/spaces/ConversationAttachment";
import type { ConversationMessage } from "../../../shared/contracts/generated/spaces/ConversationMessage";
import type { RunObservation } from "../../../shared/contracts/generated/spaces/RunObservation";
import type { SubmitConversationTaskRequest } from "../../../shared/contracts/generated/spaces/SubmitConversationTaskRequest";
import type { VisibleConversationAttachment } from "./conversation-pending-message";
import type { LiveTranscript } from "./conversation-transcript";

export interface ConversationSubmissionState {
  activeRun: ShallowRef<RunObservation | undefined>;
  activeRunId: ShallowRef<string | undefined>;
  activeConversationId: ShallowRef<string>;
  activeSpaceId: ShallowRef<string | undefined>;
  taskState: ShallowRef<string | undefined>;
  loading: ShallowRef<boolean>;
  error: ShallowRef<string | undefined>;
  live: ShallowRef<LiveTranscript | undefined>;
  activityRevision: ShallowRef<number>;
}
export interface ConversationSubmissionInput {
  extensions: Ref<AgentExtensionSelection>;
  spaceId: Ref<string | undefined>;
  selectedConversationId: Ref<string>;
  conversation: Ref<Conversation | undefined>;
  prompt: Ref<string>;
  target: Ref<TaskTarget | undefined>;
  attachments: Ref<ConversationAttachment[]>;
  visibleAttachments: Ref<readonly VisibleConversationAttachment[]>;
  hasUnresolvedFileReferences: Ref<boolean>;
  messages: ShallowRef<ConversationMessage[]>;
  ensureSpacePersisted: () => Promise<void>;
  clearDraft: (request: SubmitConversationTaskRequest) => Promise<void>;
  restoreDraft: (request: SubmitConversationTaskRequest) => Promise<void>;
}

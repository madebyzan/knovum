mod context;
mod conversations;
mod drafts;
mod message_branches;
mod message_contract;
mod messages;
mod tasks;

pub use context::build as build_context;
pub(in crate::spaces::conversations) use context::load_history_in_transaction;
pub use conversations::{
    archive, delete, ensure_branch_idle, ensure_conversation, list_conversations, rename,
    unarchive, ConversationArchiveScope,
};
pub use drafts::{load_draft, remove_draft, save_draft};
pub use message_branches::{
    activate as activate_branch, branch, list as list_branches, BranchBoundary,
};
pub use message_contract::{
    ConversationMessage, ConversationMessageAttachment, ConversationMessageContent,
    ConversationMessageOutput, ConversationMessageRole,
};
pub use messages::{all_messages, append_message_in_transaction, list_messages};
pub(in crate::spaces::conversations) use tasks::{
    insert_task, recoverable_task, recoverable_tasks, RecoverableTask,
};

#[cfg(test)]
mod tests;

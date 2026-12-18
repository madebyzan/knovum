pub(crate) mod completion;
pub mod editor;
pub mod narration;
pub(crate) mod stream;
mod target;
pub(crate) mod text;
pub mod translation;

pub use target::{ExecutionSource, TaskExecutionTarget, TaskTarget, TaskTargetSelection};

use std::sync::Arc;

use knovum_foundation_core::app_error::AppResult;

pub type EventSink<T> = Arc<dyn Fn(T) -> AppResult<()> + Send + Sync>;

pub(crate) fn send_channel_event<T>(channel: &EventSink<T>, event: T) -> AppResult<()> {
    channel(event)
}

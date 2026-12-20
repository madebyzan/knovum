pub mod intent;
pub mod job;
pub mod recognition_source;
pub mod revision;

use tokio::sync::Notify;

static WAKE_SCHEDULER: Notify = Notify::const_new();

pub fn wake() {
    WAKE_SCHEDULER.notify_one();
}

pub fn wake_signal() -> &'static Notify {
    &WAKE_SCHEDULER
}

pub(crate) mod intent;
pub(crate) mod job;
pub(crate) mod recognition_source;
pub(crate) mod revision;

use tokio::sync::Notify;

static WAKE_SCHEDULER: Notify = Notify::const_new();

pub(crate) fn wake() {
    WAKE_SCHEDULER.notify_one();
}

pub(crate) fn wake_signal() -> &'static Notify {
    &WAKE_SCHEDULER
}

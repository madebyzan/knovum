use std::sync::LazyLock;

use tokio::sync::watch;

fn changes() -> &'static watch::Sender<u64> {
    static CHANGES: LazyLock<watch::Sender<u64>> = LazyLock::new(|| watch::channel(0).0);
    &CHANGES
}

pub(super) fn announce() {
    changes().send_modify(|revision| *revision = revision.wrapping_add(1));
}

pub(crate) fn subscribe() -> watch::Receiver<u64> {
    changes().subscribe()
}

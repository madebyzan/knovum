use std::sync::LazyLock;

use tokio::sync::watch;

static CHANGES: LazyLock<watch::Sender<u64>> = LazyLock::new(|| watch::channel(0).0);

pub(crate) fn subscribe() -> watch::Receiver<u64> {
    channel().subscribe()
}

pub(crate) fn announce() {
    channel().send_modify(|version| *version = version.wrapping_add(1));
}

fn channel() -> &'static watch::Sender<u64> {
    &CHANGES
}

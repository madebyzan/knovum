use std::sync::atomic::{AtomicBool, Ordering};

use tauri::{AppHandle, Manager, Runtime};
use tokio::sync::watch;

pub(crate) struct MaintenanceState {
    started: AtomicBool,
    running: AtomicBool,
    outcome: watch::Sender<Option<Result<(), String>>>,
}

impl Default for MaintenanceState {
    fn default() -> Self {
        let (outcome, _) = watch::channel(None);
        Self {
            started: AtomicBool::new(false),
            running: AtomicBool::new(false),
            outcome,
        }
    }
}

pub(crate) fn install<R: Runtime>(app: &AppHandle<R>) {
    app.manage(MaintenanceState::default());
}

pub(crate) fn begin<R: Runtime>(app: &AppHandle<R>, has_work: bool) -> bool {
    let state = app.state::<MaintenanceState>();
    if state.started.swap(true, Ordering::AcqRel) {
        return false;
    }
    state.running.store(has_work, Ordering::Release);
    true
}

pub(crate) fn finish<R: Runtime>(app: &AppHandle<R>, outcome: Result<(), String>) {
    let state = app.state::<MaintenanceState>();
    state.outcome.send_replace(Some(outcome));
    state.running.store(false, Ordering::Release);
}

pub(crate) async fn ready<R: Runtime>(app: &AppHandle<R>) -> Result<(), String> {
    let mut outcome = app.state::<MaintenanceState>().outcome.subscribe();
    loop {
        if let Some(completion) = outcome.borrow_and_update().clone() {
            return completion;
        }
        outcome
            .changed()
            .await
            .map_err(|_| "Data maintenance state closed unexpectedly".to_owned())?;
    }
}

pub(crate) fn is_running<R: Runtime>(app: &AppHandle<R>) -> bool {
    app.state::<MaintenanceState>()
        .running
        .load(Ordering::Acquire)
}

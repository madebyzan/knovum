use std::{
    collections::HashMap,
    sync::{Arc, Mutex, OnceLock},
};

use serde::Serialize;
use tauri::ipc::Channel;
use ts_rs::TS;

const MAX_ACTIVITY_CHARS: usize = 96;

#[derive(Clone, Debug, Eq, PartialEq, Serialize, TS)]
#[serde(tag = "kind", rename_all = "camelCase")]
#[ts(export_to = "../../../features/spaces/contracts/generated/RunActivity.ts")]
pub enum RunActivity {
    Stage {
        stage: String,
        #[ts(optional)]
        #[serde(default, skip_serializing_if = "Option::is_none")]
        progress: Option<u8>,
    },
    Message {
        message: String,
    },
}

fn store() -> &'static Mutex<HashMap<String, RunActivity>> {
    static ACTIVITIES: OnceLock<Mutex<HashMap<String, RunActivity>>> = OnceLock::new();
    ACTIVITIES.get_or_init(|| Mutex::new(HashMap::new()))
}

/// Clears a run's transient activity automatically when execution settles or is dropped.
pub(crate) struct LiveActivityGuard(String);

impl Drop for LiveActivityGuard {
    fn drop(&mut self) {
        clear(&self.0);
    }
}

pub(crate) fn track(run_id: &str) -> LiveActivityGuard {
    LiveActivityGuard(run_id.to_owned())
}

pub(crate) fn get(run_id: &str) -> Option<RunActivity> {
    store().lock().ok().and_then(|map| map.get(run_id).cloned())
}

pub(crate) fn set_stage(run_id: &str, stage: &str, progress: Option<u8>) {
    let trimmed = stage.trim();
    if trimmed.is_empty() {
        return;
    }
    update(
        run_id,
        RunActivity::Stage {
            stage: trimmed.to_owned(),
            progress: progress.map(|value| value.min(100)),
        },
    );
}

pub(crate) fn set_message(run_id: &str, message: &str) {
    let compact = compact_label(message);
    if compact.is_empty() {
        return;
    }
    update(run_id, RunActivity::Message { message: compact });
}

pub(crate) fn clear(run_id: &str) {
    let removed = store()
        .lock()
        .ok()
        .and_then(|mut map| map.remove(run_id))
        .is_some();
    if removed {
        super::announce_change();
    }
}

pub(crate) fn progress_callback(run_id: String) -> crate::external_agents::task::ProgressCallback {
    Arc::new(move |message: String| set_message(&run_id, &message))
}

pub(crate) fn stage_channel(run_id: String) -> Channel<String> {
    Channel::new(move |body| {
        if let tauri::ipc::InvokeResponseBody::Json(raw) = body {
            if let Ok(stage) = serde_json::from_str::<String>(&raw) {
                set_stage(&run_id, &stage, None);
            }
        }
        Ok(())
    })
}

fn update(run_id: &str, next: RunActivity) {
    let changed = store().lock().ok().is_some_and(|mut map| {
        if map.get(run_id) == Some(&next) {
            return false;
        }
        map.insert(run_id.to_owned(), next);
        true
    });
    if changed {
        super::announce_change();
    }
}

fn compact_label(message: &str) -> String {
    let normalized = message.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut chars = normalized.chars();
    let compact: String = chars.by_ref().take(MAX_ACTIVITY_CHARS).collect();
    if chars.next().is_some() {
        format!("{compact}…")
    } else {
        compact
    }
}

#[cfg(test)]
#[path = "tests/live_activity.rs"]
mod tests;

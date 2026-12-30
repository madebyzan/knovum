use std::sync::{Mutex, OnceLock};

use clipboard_rs::{Clipboard, ClipboardContent, ClipboardContext};

struct ClipboardStash {
    job_id: String,
    previous_text: String,
}

static CLIPBOARD_STASH: OnceLock<Mutex<Option<ClipboardStash>>> = OnceLock::new();

fn stash_lock() -> &'static Mutex<Option<ClipboardStash>> {
    CLIPBOARD_STASH.get_or_init(|| Mutex::new(None))
}

/// Atomically writes HTML + plain text to the host OS clipboard so CDP `commands: ["paste"]`
/// delivers a 100% `isTrusted` native paste event regardless of page focus or Permissions-Policy.
/// The saved user clipboard is scoped to `job_id` so a crashed job cannot overwrite clipboard state
/// during a later job.
pub(crate) fn stage_rich_clipboard(
    job_id: &str,
    html: Option<&str>,
    plain_text: &str,
) -> Result<(), String> {
    let mut stash = stash_lock()
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    let ctx = ClipboardContext::new().map_err(|error| error.to_string())?;
    let already_stashed_for_job = stash.as_ref().is_some_and(|entry| entry.job_id == job_id);
    if !already_stashed_for_job {
        *stash = ctx.get_text().ok().map(|previous_text| ClipboardStash {
            job_id: job_id.to_owned(),
            previous_text,
        });
    }
    let mut contents = Vec::with_capacity(2);
    if let Some(rich) = html.map(str::trim).filter(|s| !s.is_empty()) {
        contents.push(ClipboardContent::Html(rich.to_owned()));
    }
    contents.push(ClipboardContent::Text(plain_text.to_owned()));
    ctx.set(contents).map_err(|error| error.to_string())
}

/// Restores the user's previous plain-text clipboard after a CDP paste completes for `job_id`.
pub(crate) fn restore_previous_clipboard(job_id: &str) -> Result<(), String> {
    let mut stash = stash_lock()
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    if !stash.as_ref().is_some_and(|entry| entry.job_id == job_id) {
        return Ok(());
    }
    let Some(entry) = stash.take() else {
        return Ok(());
    };
    let ctx = ClipboardContext::new().map_err(|error| error.to_string())?;
    ctx.set_text(entry.previous_text)
        .map_err(|error| error.to_string())
}

/// Clears any saved clipboard stash owned by `job_id` when a job terminates or is deleted.
pub(crate) fn clear_job_stash(job_id: &str) {
    let mut stash = stash_lock()
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    if stash.as_ref().is_some_and(|entry| entry.job_id == job_id) {
        *stash = None;
    }
}

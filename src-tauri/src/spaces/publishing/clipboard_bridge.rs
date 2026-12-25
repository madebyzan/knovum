use std::sync::{Mutex, OnceLock};

use clipboard_rs::{Clipboard, ClipboardContent, ClipboardContext};

static CLIPBOARD_STASH: OnceLock<Mutex<Option<String>>> = OnceLock::new();

fn stash_lock() -> &'static Mutex<Option<String>> {
    CLIPBOARD_STASH.get_or_init(|| Mutex::new(None))
}

/// Atomically writes HTML + plain text to the host OS clipboard so CDP `commands: ["paste"]`
/// delivers a 100% `isTrusted` native paste event regardless of page focus or Permissions-Policy.
pub(crate) fn stage_rich_clipboard(html: Option<&str>, plain_text: &str) -> Result<(), String> {
    let mut stash = stash_lock()
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    let ctx = ClipboardContext::new().map_err(|error| error.to_string())?;
    if stash.is_none() {
        if let Ok(existing) = ctx.get_text() {
            *stash = Some(existing);
        }
    }
    let mut contents = Vec::with_capacity(2);
    if let Some(rich) = html.map(str::trim).filter(|s| !s.is_empty()) {
        contents.push(ClipboardContent::Html(rich.to_owned()));
    }
    contents.push(ClipboardContent::Text(plain_text.to_owned()));
    ctx.set(contents).map_err(|error| error.to_string())
}

/// Restores the user's previous plain-text clipboard after a CDP paste completes.
pub(crate) fn restore_previous_clipboard() -> Result<(), String> {
    let mut stash = stash_lock()
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    let Some(previous) = stash.take() else {
        return Ok(());
    };
    let ctx = ClipboardContext::new().map_err(|error| error.to_string())?;
    ctx.set_text(previous).map_err(|error| error.to_string())
}

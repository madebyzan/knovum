use std::process::Command;

use super::PasteError;

#[derive(Clone)]
pub(crate) struct InsertionTarget {
    identity: String,
    display_name: String,
    backend: Backend,
}

#[derive(Clone, Copy)]
enum Backend {
    X11,
    Wayland,
}

impl InsertionTarget {
    pub(crate) fn display_name(&self) -> &str {
        &self.display_name
    }
}

pub(super) fn capture_target() -> Result<InsertionTarget, String> {
    if std::env::var_os("WAYLAND_DISPLAY").is_some() {
        return Ok(InsertionTarget {
            identity: std::env::var("WAYLAND_DISPLAY").unwrap_or_else(|_| "wayland".into()),
            display_name: "Wayland application".into(),
            backend: Backend::Wayland,
        });
    }
    let window_id = run_text("xdotool", &["getactivewindow"])?;
    let display_name = run_text("xdotool", &["getactivewindow", "getwindowname"])
        .unwrap_or_else(|_| format!("Window {window_id}"));
    Ok(InsertionTarget {
        identity: window_id,
        display_name,
        backend: Backend::X11,
    })
}

pub(super) fn is_focused(expected: &InsertionTarget) -> bool {
    match expected.backend {
        Backend::Wayland => false,
        Backend::X11 => run_text("xdotool", &["getactivewindow"])
            .is_ok_and(|window_id| window_id == expected.identity),
    }
}

pub(super) fn direct_paste_available() -> bool {
    std::env::var_os("WAYLAND_DISPLAY").is_none() && command_available("xdotool")
}

pub(super) fn clipboard_only_message() -> &'static str {
    if std::env::var_os("WAYLAND_DISPLAY").is_some() {
        "Wayland does not expose a reliable focused-window input API for dictation; the text was copied to the clipboard for manual paste"
    } else {
        "xdotool is unavailable for direct dictation insertion; the text was copied to the clipboard for manual paste"
    }
}

pub(super) fn has_permission() -> bool {
    command_available("xdotool")
}

pub(super) fn permission_message() -> &'static str {
    "Knovum needs xdotool installed to insert text on X11"
}

pub(super) fn paste() -> Result<(), PasteError> {
    let result = Command::new("xdotool")
        .args(["key", "--clearmodifiers", "ctrl+v"])
        .status();
    match result {
        Ok(status) if status.success() => Ok(()),
        Ok(status) => Err(PasteError::failed(format!(
            "Text insertion command exited with {status}"
        ))),
        Err(error) => Err(PasteError::failed(format!(
            "Text insertion command failed: {error}"
        ))),
    }
}

fn command_available(command: &str) -> bool {
    Command::new("sh")
        .args(["-lc", &format!("command -v {command} >/dev/null 2>&1")])
        .status()
        .is_ok_and(|status| status.success())
}

fn run_text(command: &str, args: &[&str]) -> Result<String, String> {
    let output = Command::new(command)
        .args(args)
        .output()
        .map_err(|error| format!("{command} is unavailable: {error}"))?;
    if !output.status.success() {
        return Err(format!("{command} failed with status {}", output.status));
    }
    let value = String::from_utf8_lossy(&output.stdout).trim().to_string();
    (!value.is_empty())
        .then_some(value)
        .ok_or_else(|| format!("{command} returned no active window"))
}

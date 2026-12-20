use serde::{Deserialize, Serialize};
use ts_rs::TS;

pub(crate) const DEFAULT_DICTATION_SHORTCUT: &str = "CommandOrControl+Shift+Space";
pub(crate) const DEFAULT_VOICE_TO_INBOX_SHORTCUT: &str = "CommandOrControl+Shift+I";
pub(crate) const DEFAULT_QUICK_CAPTURE_SHORTCUT: &str = "CommandOrControl+Shift+K";

#[derive(Clone, Copy, Debug, Eq, Ord, PartialEq, PartialOrd, Serialize, Deserialize, TS)]
#[serde(rename_all = "kebab-case")]
#[ts(export_to = "core/")]
pub(crate) enum GlobalShortcutAction {
    Dictation,
    VoiceToInbox,
    QuickCapture,
}

impl GlobalShortcutAction {
    pub(crate) const ALL: [Self; 3] = [Self::Dictation, Self::VoiceToInbox, Self::QuickCapture];

    pub(crate) const fn default_shortcut(self) -> &'static str {
        match self {
            Self::Dictation => DEFAULT_DICTATION_SHORTCUT,
            Self::VoiceToInbox => DEFAULT_VOICE_TO_INBOX_SHORTCUT,
            Self::QuickCapture => DEFAULT_QUICK_CAPTURE_SHORTCUT,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "core/")]
pub(crate) struct GlobalShortcutStatus {
    pub(crate) action: GlobalShortcutAction,
    pub(crate) shortcut: String,
    pub(crate) registered: bool,
    pub(crate) error: Option<String>,
}

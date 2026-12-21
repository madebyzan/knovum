use serde::{Deserialize, Serialize};
use ts_rs::TS;

pub(crate) const DEFAULT_DICTATION_SHORTCUT: &str = "CommandOrControl+Shift+Space";
pub(crate) const DEFAULT_QUICK_CAPTURE_SHORTCUT: &str = "CommandOrControl+Shift+K";

#[derive(Clone, Copy, Debug, Eq, Ord, PartialEq, PartialOrd, Serialize, Deserialize, TS)]
#[serde(rename_all = "kebab-case")]
#[ts(export_to = "core/")]
pub(crate) enum GlobalShortcutAction {
    Dictation,
    QuickCapture,
}

impl GlobalShortcutAction {
    pub(crate) const ALL: [Self; 2] = [Self::Dictation, Self::QuickCapture];

    pub(crate) const fn default_shortcut(self) -> &'static str {
        match self {
            Self::Dictation => DEFAULT_DICTATION_SHORTCUT,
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

use crate::desktop::global_shortcuts::{
    contracts::{
        DEFAULT_DICTATION_SHORTCUT, DEFAULT_QUICK_CAPTURE_SHORTCUT, DEFAULT_VOICE_TO_INBOX_SHORTCUT,
    },
    GlobalShortcutAction, GlobalShortcutRouter,
};

#[test]
fn router_initializes_all_global_actions_with_defaults_and_unregistered_state() {
    let router = GlobalShortcutRouter::new();
    let statuses = router.list_statuses();
    assert_eq!(statuses.len(), GlobalShortcutAction::ALL.len());

    let dictation = statuses
        .iter()
        .find(|status| status.action == GlobalShortcutAction::Dictation)
        .expect("dictation status");
    assert_eq!(dictation.shortcut, DEFAULT_DICTATION_SHORTCUT);
    assert!(!dictation.registered);
    assert!(dictation.error.is_none());

    let voice_to_inbox = statuses
        .iter()
        .find(|status| status.action == GlobalShortcutAction::VoiceToInbox)
        .expect("voice-to-inbox status");
    assert_eq!(voice_to_inbox.shortcut, DEFAULT_VOICE_TO_INBOX_SHORTCUT);
    assert!(!voice_to_inbox.registered);
    assert!(voice_to_inbox.error.is_none());

    let quick_capture = statuses
        .iter()
        .find(|status| status.action == GlobalShortcutAction::QuickCapture)
        .expect("quick-capture status");
    assert_eq!(quick_capture.shortcut, DEFAULT_QUICK_CAPTURE_SHORTCUT);
    assert!(!quick_capture.registered);
    assert!(quick_capture.error.is_none());
}

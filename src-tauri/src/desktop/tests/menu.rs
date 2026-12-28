use super::*;

#[test]
fn routes_menu_commands_to_quick_capture_only_when_visible_and_focused() {
    assert_eq!(command_target_label(true, true), QUICK_CAPTURE_WINDOW_LABEL);
    assert_eq!(
        command_target_label(false, true),
        super::super::MAIN_WINDOW_LABEL
    );
    assert_eq!(
        command_target_label(true, false),
        super::super::MAIN_WINDOW_LABEL
    );
    assert_eq!(
        command_target_label(false, false),
        super::super::MAIN_WINDOW_LABEL
    );
}
